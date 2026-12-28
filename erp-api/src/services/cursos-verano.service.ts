import { AccionCatalogo, EntidadCatalogo, Prisma } from '@prisma/client';
import db from '../config/database.js';
import { adjuntarBaja, registrarBajaCatalogo } from './registro-baja-catalogo.service.js';
import type {
  AltaAcademiaDesdeInscripcionInput,
  CopiarAlumnosInput,
  CreateCursoVeranoInput,
  CreateGastoCursoInput,
  CreateInscripcionInput,
  CreateIngresoCursoInput,
  ListInscripcionesQuery,
  MovimientosCursoQuery,
  UpdateCursoVeranoInput,
  UpdateInscripcionInput,
} from '../schema/curso-verano.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { CLAVE_INGRESO_CURSO_VERANO } from '../constants/curso-verano-pagos.js';
import { generarNumeroClienteUnico } from '../utils/generar-numero-cliente.js';
import { httpError } from '../utils/httpError.js';
import { conciliadoDesdeMetodo } from '../utils/metodo-pago.js';
import { money } from '../utils/money.js';
import { normalizeOptionalText, omitEmptyFields } from '../utils/omit-empty.js';
import { assertSedeAccess, resolveSedeIdFilter, resolverSedeObligatoria } from '../utils/sedeAccess.js';
import { rangoSemanaIso } from '../utils/semana-iso.js';
import { asegurarInputsPredefinidosCurso, sincronizarPreciosEnInputs } from '../utils/curso-verano-inputs-seed.js';
import { calcularAdeudosCursoVerano, mapPagosCursoVeranoRows, type PagoCursoVeranoRow } from '../utils/curso-verano-adeudos.js';
import { AlumnosService } from './alumnos.service.js';
import {
  cargarNotasResumenPorMovimientoIds,
  crearNotaDesdeMovimientoEgreso,
  serializarNotaPago,
  serializarNotaPagoResumen,
} from './nota-pago.service.js';
import {
  formatFechaHoraCdmx,
  isoLocalCdmx,
  normalizarFechaPagoRegistro,
} from '../utils/zona-horaria.js';

const TIPOS_EGRESO = ['EGRESO', 'GASTO', 'NOMINA', 'RETIRO'] as const;

const movimientoCursoSelect = {
  id: true,
  tipo: true,
  categoria: true,
  clave: true,
  concepto: true,
  nombre: true,
  responsable: true,
  recibo: true,
  monto: true,
  fecha: true,
  metodoPago: true,
  conciliado: true,
  inscripcionCursoVeranoId: true,
  createdAt: true,
} satisfies Prisma.MovimientoFinancieroSelect;

type MovimientoCursoDb = Prisma.MovimientoFinancieroGetPayload<{ select: typeof movimientoCursoSelect }>;

function esEgresoCurso(tipo: string): boolean {
  return (TIPOS_EGRESO as readonly string[]).includes(tipo);
}

function formatMovimientoCursoListItem(
  m: MovimientoCursoDb,
  notaPago?: ReturnType<typeof serializarNotaPagoResumen>
) {
  const egreso = esEgresoCurso(m.tipo);
  const folio = m.recibo ?? notaPago?.folio ?? null;
  return {
    id: m.id,
    tipo: m.tipo,
    tipoLabel: m.tipo.toLowerCase(),
    flujo: egreso ? 'egreso' : 'ingreso',
    categoria: m.categoria,
    clave: m.clave,
    concepto: m.concepto,
    nombre: m.nombre,
    responsable: m.responsable,
    recibo: m.recibo,
    folio,
    monto: money(m.monto),
    fecha: isoLocalCdmx(m.fecha),
    fechaTexto: formatFechaHoraCdmx(m.fecha),
    metodoPago: m.metodoPago,
    conciliado: m.conciliado,
    inscripcionId: m.inscripcionCursoVeranoId,
    createdAt: m.createdAt.toISOString(),
    notaPago: notaPago ?? null,
  };
}

function buildMovimientosCursoWhere(
  cursoId: string,
  query: MovimientosCursoQuery
): Prisma.MovimientoFinancieroWhereInput {
  const where: Prisma.MovimientoFinancieroWhereInput = { cursoVeranoId: cursoId };

  if (query.tipo === 'EGRESO') {
    where.tipo = { in: [...TIPOS_EGRESO] };
  } else if (query.tipo === 'INGRESO') {
    where.tipo = 'INGRESO';
  }

  if (query.clave) where.clave = query.clave.toUpperCase();
  if (query.metodoPago) where.metodoPago = query.metodoPago;
  if (query.inscripcionId) where.inscripcionCursoVeranoId = query.inscripcionId;

  let desde = query.desde;
  let hasta = query.hasta;
  if (query.semana) {
    const rango = rangoSemanaIso(query.semana);
    desde = rango.desde;
    hasta = rango.hasta;
  }
  if (desde || hasta) {
    where.fecha = {
      ...(desde ? { gte: desde } : {}),
      ...(hasta ? { lte: hasta } : {}),
    };
  }
  if (query.q) {
    where.OR = [
      { concepto: { contains: query.q, mode: 'insensitive' } },
      { nombre: { contains: query.q, mode: 'insensitive' } },
      { responsable: { contains: query.q, mode: 'insensitive' } },
      { recibo: { contains: query.q, mode: 'insensitive' } },
    ];
  }

  return where;
}

async function fetchMovimientosCurso(cursoId: string, query: MovimientosCursoQuery) {
  const movimientos = await db.movimientoFinanciero.findMany({
    where: buildMovimientosCursoWhere(cursoId, query),
    select: movimientoCursoSelect,
    orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
  });

  const notasPorMovimiento = await cargarNotasResumenPorMovimientoIds(movimientos.map((m) => m.id));
  const items = movimientos.map((m) => formatMovimientoCursoListItem(m, notasPorMovimiento.get(m.id)));

  let totalIngresos = 0;
  let totalEgresos = 0;
  for (const m of movimientos) {
    if (m.tipo === 'INGRESO') totalIngresos += Number(m.monto);
    else if (esEgresoCurso(m.tipo)) totalEgresos += Number(m.monto);
  }

  return {
    totalIngresos: money(totalIngresos),
    totalEgresos: money(totalEgresos),
    neto: money(totalIngresos - totalEgresos),
    cantidad: items.length,
    movimientos: items,
    items,
  };
}

const cursoSelect = {
  id: true,
  nombre: true,
  sedeId: true,
  precioInscripcion: true,
  precioSemanal: true,
  precioDiario: true,
  fechaInicio: true,
  fechaFin: true,
  activo: true,
  createdAt: true,
  updatedAt: true,
  sede: { select: { id: true, nombre: true } },
  _count: { select: { inscripciones: true } },
} satisfies Prisma.CursoVeranoSelect;

type CursoDb = Prisma.CursoVeranoGetPayload<{ select: typeof cursoSelect }>;

type ConteoModalidad = { semanal: number; diario: number };

function formatCurso(c: CursoDb, conteo?: ConteoModalidad) {
  return {
    id: c.id,
    nombre: c.nombre,
    sedeId: c.sedeId,
    sedeNombre: c.sede.nombre,
    precioInscripcion: money(c.precioInscripcion),
    precioSemanal: money(c.precioSemanal),
    precioDiario: money(c.precioDiario),
    fechaInicio: c.fechaInicio ? c.fechaInicio.toISOString().slice(0, 10) : null,
    fechaFin: c.fechaFin ? c.fechaFin.toISOString().slice(0, 10) : null,
    inscritos: c._count.inscripciones,
    inscritosSemanal: conteo?.semanal ?? null,
    inscritosDiario: conteo?.diario ?? null,
    activo: c.activo,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

const inscripcionSelect = {
  id: true,
  cursoVeranoId: true,
  alumnoId: true,
  numero: true,
  numeroCliente: true,
  nombre: true,
  apellido: true,
  fechaNac: true,
  tipoMiembro: true,
  padreTutor: true,
  padreTutorEmail: true,
  padreTutor2: true,
  padreTutor2Telefono: true,
  padreTutor2Email: true,
  telefono: true,
  clasificacionEP: true,
  fotoUrl: true,
  esPrueba: true,
  modalidadAsistencia: true,
  estatusPago: true,
  estatusInscripcion: true,
  kitBienvenidaEntregado: true,
  activo: true,
  fechaActivacion: true,
  fechaDesactivacion: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.InscripcionCursoVeranoSelect;

/** Perfil de Alumno que se copia a una inscripción de CV. */
const perfilAlumnoSelect = {
  id: true,
  numero: true,
  numeroCliente: true,
  nombre: true,
  apellido: true,
  fechaNac: true,
  tipoMiembro: true,
  padreTutor: true,
  padreTutorEmail: true,
  padreTutor2: true,
  padreTutor2Telefono: true,
  padreTutor2Email: true,
  telefono: true,
  clasificacionEP: true,
  fotoUrl: true,
  esPrueba: true,
  estatusInscripcion: true,
  grupo: { select: { sedeId: true } },
} satisfies Prisma.AlumnoSelect;

type PerfilAlumnoDb = Prisma.AlumnoGetPayload<{ select: typeof perfilAlumnoSelect }>;

type InscripcionDb = Prisma.InscripcionCursoVeranoGetPayload<{ select: typeof inscripcionSelect }>;

/** Reutiliza numeroCliente del alumno si no está ocupado en otra inscripción. */
async function resolverNumeroClienteInscripcion(preferido?: string | null): Promise<string> {
  if (preferido) {
    const ocupado = await db.inscripcionCursoVerano.findUnique({
      where: { numeroCliente: preferido },
      select: { id: true },
    });
    if (!ocupado) return preferido;
  }
  return generarNumeroClienteUnico();
}

function precioPorModalidad(
  curso: Pick<CursoDb, 'precioSemanal' | 'precioDiario'>,
  modalidad: InscripcionDb['modalidadAsistencia']
) {
  return modalidad === 'DIARIO' ? money(curso.precioDiario) : money(curso.precioSemanal);
}

function formatInscripcion(
  i: InscripcionDb,
  curso?: Pick<CursoDb, 'precioInscripcion' | 'precioSemanal' | 'precioDiario'>,
  adeudos?: ReturnType<typeof calcularAdeudosCursoVerano>
) {
  return omitEmptyFields({
    id: i.id,
    cursoVeranoId: i.cursoVeranoId,
    alumnoId: i.alumnoId,
    esAlumnoAcademia: i.alumnoId !== null,
    numero: i.numero,
    numeroCliente: i.numeroCliente,
    nombre: i.nombre,
    apellido: i.apellido,
    fechaNac: i.fechaNac ? i.fechaNac.toISOString().slice(0, 10) : null,
    tipoMiembro: i.tipoMiembro,
    padreTutor: i.padreTutor,
    padreTutorEmail: i.padreTutorEmail,
    padreTutor2: i.padreTutor2,
    padreTutor2Telefono: i.padreTutor2Telefono,
    padreTutor2Email: i.padreTutor2Email,
    telefono: i.telefono,
    clasificacionEP: i.clasificacionEP,
    fotoUrl: i.fotoUrl,
    esPrueba: i.esPrueba,
    modalidadAsistencia: i.modalidadAsistencia,
    modalidadLabel: i.modalidadAsistencia === 'DIARIO' ? 'Por día' : 'Por semana',
    precioInscripcion: curso ? money(curso.precioInscripcion) : null,
    precioReferencia: curso ? precioPorModalidad(curso, i.modalidadAsistencia) : null,
    estatusPago: i.estatusPago,
    estatusInscripcion: i.estatusInscripcion,
    kitBienvenidaEntregado: i.kitBienvenidaEntregado,
    kitBienvenidaLabel: i.kitBienvenidaEntregado ? 'Entregado' : 'Pendiente',
    activo: i.activo,
    fechaActivacion: i.fechaActivacion ? i.fechaActivacion.toISOString() : null,
    fechaDesactivacion: i.fechaDesactivacion ? i.fechaDesactivacion.toISOString() : null,
    adeudos: adeudos
      ? {
          totalFalta: adeudos.totalFalta,
          inscripcion: adeudos.inscripcion,
          cuotaActual: adeudos.cuota.actual,
          adelantado: adeudos.cuota.adelantado,
        }
      : undefined,
    createdAt: i.createdAt.toISOString(),
    updatedAt: i.updatedAt.toISOString(),
  });
}

async function conteoModalidadPorCurso(
  cursoIds: string[],
  soloActivos = true
): Promise<Map<string, ConteoModalidad>> {
  const map = new Map<string, ConteoModalidad>(
    cursoIds.map((id) => [id, { semanal: 0, diario: 0 }])
  );
  if (cursoIds.length === 0) return map;

  const filas = await db.inscripcionCursoVerano.groupBy({
    by: ['cursoVeranoId', 'modalidadAsistencia'],
    where: {
      cursoVeranoId: { in: cursoIds },
      ...(soloActivos ? { activo: true } : {}),
    },
    _count: { id: true },
  });

  for (const fila of filas) {
    const prev = map.get(fila.cursoVeranoId) ?? { semanal: 0, diario: 0 };
    if (fila.modalidadAsistencia === 'DIARIO') prev.diario = fila._count.id;
    else prev.semanal = fila._count.id;
    map.set(fila.cursoVeranoId, prev);
  }

  return map;
}

export class CursosVeranoService {
  private readonly alumnosService = new AlumnosService();
  private async getCursoConAcceso(id: string, user: AuthUser): Promise<CursoDb> {
    const curso = await db.cursoVerano.findUnique({ where: { id }, select: cursoSelect });
    if (!curso) throw httpError('Curso de verano no encontrado.', 404);
    assertSedeAccess(user, curso.sedeId);
    return curso;
  }

  async listar(user: AuthUser, sedeId?: string, incluirInactivos = false) {
    const sedeFiltro = resolveSedeIdFilter(user, sedeId);
    const cursos = await db.cursoVerano.findMany({
      where: {
        ...(sedeFiltro ? { sedeId: sedeFiltro } : {}),
        ...(incluirInactivos ? {} : { activo: true }),
      },
      select: cursoSelect,
      orderBy: [{ activo: 'desc' }, { createdAt: 'desc' }],
    });

    const conteos = await conteoModalidadPorCurso(
      cursos.map((c) => c.id),
      !incluirInactivos
    );

    return adjuntarBaja(
      EntidadCatalogo.CURSO_VERANO,
      cursos.map((c) => formatCurso(c, conteos.get(c.id)))
    );
  }

  async obtener(user: AuthUser, id: string) {
    const curso = await this.getCursoConAcceso(id, user);
    const conteos = await conteoModalidadPorCurso([curso.id]);
    return formatCurso(curso, conteos.get(curso.id));
  }

  async crear(user: AuthUser, data: CreateCursoVeranoInput) {
    const sede = resolverSedeObligatoria(user, data.sedeId);
    assertSedeAccess(user, sede);

    const existeSede = await db.sede.findUnique({
      where: { id: sede },
      select: {
        id: true,
        precioInscripcionCv: true,
        precioSemanalCv: true,
        precioDiarioCv: true,
      },
    });
    if (!existeSede) throw httpError('Sede no encontrada.', 404);

    const existente = await db.cursoVerano.findUnique({
      where: { sedeId: sede },
      select: { id: true },
    });
    if (existente) {
      // Un solo curso por sede: editar / reactivar en lugar de crear otro.
      return this.actualizar(user, existente.id, {
        nombre: data.nombre,
        precioInscripcion: data.precioInscripcion,
        precioSemanal: data.precioSemanal,
        precioDiario: data.precioDiario,
        fechaInicio: data.fechaInicio,
        fechaFin: data.fechaFin,
        activo: true,
      });
    }

    const precioInscripcion = data.precioInscripcion;
    const precioSemanal = data.precioSemanal;
    const precioDiario = data.precioDiario;

    const curso = await db.$transaction(async (tx) => {
      await tx.sede.update({
        where: { id: sede },
        data: {
          precioInscripcionCv: precioInscripcion,
          precioSemanalCv: precioSemanal,
          precioDiarioCv: precioDiario,
        },
      });
      const creado = await tx.cursoVerano.create({
        data: {
          nombre: data.nombre,
          sedeId: sede,
          precioInscripcion,
          precioSemanal,
          precioDiario,
          ...(data.fechaInicio ? { fechaInicio: data.fechaInicio } : {}),
          ...(data.fechaFin ? { fechaFin: data.fechaFin } : {}),
        },
        select: cursoSelect,
      });
      await asegurarInputsPredefinidosCurso(tx, creado.id, {
        precioInscripcion,
        precioSemanal,
        precioDiario,
      });
      return creado;
    });
    return formatCurso(curso, { semanal: 0, diario: 0 });
  }

  async actualizar(user: AuthUser, id: string, data: UpdateCursoVeranoInput) {
    const prev = await this.getCursoConAcceso(id, user);

    const update: Prisma.CursoVeranoUpdateInput = {};
    if (data.nombre !== undefined) update.nombre = data.nombre;
    if (data.precioInscripcion !== undefined) update.precioInscripcion = data.precioInscripcion;
    if (data.precioSemanal !== undefined) update.precioSemanal = data.precioSemanal;
    if (data.precioDiario !== undefined) update.precioDiario = data.precioDiario;
    if (data.fechaInicio !== undefined) update.fechaInicio = data.fechaInicio;
    if (data.fechaFin !== undefined) update.fechaFin = data.fechaFin;
    if (data.activo !== undefined) update.activo = data.activo;

    const curso = await db.cursoVerano.update({ where: { id }, data: update, select: cursoSelect });

    if (
      data.precioInscripcion !== undefined ||
      data.precioSemanal !== undefined ||
      data.precioDiario !== undefined
    ) {
      await db.sede.update({
        where: { id: prev.sedeId },
        data: {
          ...(data.precioInscripcion !== undefined
            ? { precioInscripcionCv: data.precioInscripcion }
            : {}),
          ...(data.precioSemanal !== undefined ? { precioSemanalCv: data.precioSemanal } : {}),
          ...(data.precioDiario !== undefined ? { precioDiarioCv: data.precioDiario } : {}),
        },
      });
      await sincronizarPreciosEnInputs(db, id, {
        precioInscripcion: money(curso.precioInscripcion),
        precioSemanal: money(curso.precioSemanal),
        precioDiario: money(curso.precioDiario),
      });
    }

    const conteos = await conteoModalidadPorCurso([curso.id]);
    const formateado = formatCurso(curso, conteos.get(curso.id));
    if (data.activo === false && prev.activo) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.CURSO_VERANO,
        entidadId: id,
        accion: AccionCatalogo.BAJA,
        nombre: formateado.nombre,
        realizadoPor: user.id,
      });
    }
    return formateado;
  }

  /** Baja lógica del curso (no se elimina para conservar movimientos e inscritos). */
  async eliminar(user: AuthUser, id: string) {
    const previo = await this.getCursoConAcceso(id, user);
    const curso = await db.cursoVerano.update({
      where: { id },
      data: { activo: false },
      select: cursoSelect,
    });
    if (previo.activo) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.CURSO_VERANO,
        entidadId: id,
        accion: AccionCatalogo.BAJA,
        nombre: curso.nombre,
        realizadoPor: user.id,
      });
    }
    const conteos = await conteoModalidadPorCurso([curso.id], false);
    return formatCurso(curso, conteos.get(curso.id));
  }

  // ── Inscripciones ──────────────────────────────────────────────

  async obtenerInscripcion(user: AuthUser, cursoId: string, inscripcionId: string) {
    const curso = await this.getCursoConAcceso(cursoId, user);
    const inscripcion = await db.inscripcionCursoVerano.findFirst({
      where: { id: inscripcionId, cursoVeranoId: cursoId },
      select: inscripcionSelect,
    });
    if (!inscripcion) throw httpError('Inscripción no encontrada en este curso.', 404);

    const pagosDb = await db.pagoCursoVerano.findMany({
      where: { inscripcionId },
      select: {
        concepto: true,
        monto: true,
        montoDescuento: true,
        semana: true,
        cantidad: true,
        fechaInicio: true,
        fechaPago: true,
      },
      orderBy: { fechaPago: 'asc' },
    });
    const adeudos = calcularAdeudosCursoVerano({
      pagos: mapPagosCursoVeranoRows(pagosDb),
      precioInscripcion: money(curso.precioInscripcion),
      precioSemanal: money(curso.precioSemanal),
      precioDiario: money(curso.precioDiario),
      modalidad: inscripcion.modalidadAsistencia,
    });

    return formatInscripcion(inscripcion, curso, adeudos);
  }

  async listarInscripciones(user: AuthUser, cursoId: string, query?: ListInscripcionesQuery) {
    const curso = await this.getCursoConAcceso(cursoId, user);
    const incluirInactivos = query?.incluirInactivos ?? false;

    const inscripciones = await db.inscripcionCursoVerano.findMany({
      where: {
        cursoVeranoId: cursoId,
        ...(incluirInactivos ? {} : { activo: true }),
        ...(query?.modalidadAsistencia
          ? { modalidadAsistencia: query.modalidadAsistencia }
          : {}),
        ...(query?.estatusPago ? { estatusPago: query.estatusPago } : {}),
        ...(query?.kitBienvenidaEntregado !== undefined
          ? { kitBienvenidaEntregado: query.kitBienvenidaEntregado }
          : {}),
        ...(query?.q
          ? {
              OR: [
                { nombre: { contains: query.q, mode: 'insensitive' } },
                { apellido: { contains: query.q, mode: 'insensitive' } },
                { telefono: { contains: query.q, mode: 'insensitive' } },
                { padreTutor: { contains: query.q, mode: 'insensitive' } },
                { padreTutor2: { contains: query.q, mode: 'insensitive' } },
                { padreTutorEmail: { contains: query.q, mode: 'insensitive' } },
                { numeroCliente: { contains: query.q, mode: 'insensitive' } },
                ...(Number.isFinite(Number(query.q)) ? [{ numero: Number(query.q) }] : []),
              ],
            }
          : {}),
      },
      select: inscripcionSelect,
      orderBy: [
        { modalidadAsistencia: 'asc' },
        { activo: 'desc' },
        { apellido: 'asc' },
        { nombre: 'asc' },
      ],
    });

    const todasActivas = await db.inscripcionCursoVerano.groupBy({
      by: ['modalidadAsistencia'],
      where: { cursoVeranoId: cursoId, activo: true },
      _count: { id: true },
    });

    let semanal = 0;
    let diario = 0;
    for (const fila of todasActivas) {
      if (fila.modalidadAsistencia === 'DIARIO') diario = fila._count.id;
      else semanal = fila._count.id;
    }

    const [kitEntregados, kitPendientes] = await Promise.all([
      db.inscripcionCursoVerano.count({
        where: { cursoVeranoId: cursoId, activo: true, kitBienvenidaEntregado: true },
      }),
      db.inscripcionCursoVerano.count({
        where: { cursoVeranoId: cursoId, activo: true, kitBienvenidaEntregado: false },
      }),
    ]);

    const inscripcionIds = inscripciones.map((i) => i.id);
    const pagosPorInscripcion = new Map<string, PagoCursoVeranoRow[]>();

    if (inscripcionIds.length > 0) {
      const pagos = await db.pagoCursoVerano.findMany({
        where: { inscripcionId: { in: inscripcionIds } },
        select: {
          inscripcionId: true,
          concepto: true,
          monto: true,
          montoDescuento: true,
          semana: true,
          cantidad: true,
          fechaInicio: true,
          fechaPago: true,
        },
        orderBy: { fechaPago: 'asc' },
      });

      for (const p of pagos) {
        const lista = pagosPorInscripcion.get(p.inscripcionId) ?? [];
        lista.push({
          concepto: p.concepto,
          monto: money(p.monto),
          montoDescuento: money(p.montoDescuento),
          semana: p.semana,
          cantidad: p.cantidad,
          fechaInicio: p.fechaInicio,
          fechaPago: p.fechaPago,
        });
        pagosPorInscripcion.set(p.inscripcionId, lista);
      }
    }

    const inscripcionesFormateadas = inscripciones.map((i) => {
      const adeudos = calcularAdeudosCursoVerano({
        pagos: pagosPorInscripcion.get(i.id) ?? [],
        precioInscripcion: money(curso.precioInscripcion),
        precioSemanal: money(curso.precioSemanal),
        precioDiario: money(curso.precioDiario),
        modalidad: i.modalidadAsistencia,
      });
      return formatInscripcion(i, curso, adeudos);
    });

    return {
      resumen: {
        total: semanal + diario,
        semanal,
        diario,
        precioInscripcion: money(curso.precioInscripcion),
        precioSemanal: money(curso.precioSemanal),
        precioDiario: money(curso.precioDiario),
        kitBienvenida: {
          entregados: kitEntregados,
          pendientes: kitPendientes,
        },
      },
      inscripciones: await adjuntarBaja(
        EntidadCatalogo.INSCRIPCION_CURSO_VERANO,
        inscripcionesFormateadas.flatMap((item) =>
          item.id ? [{ ...item, id: item.id }] : []
        )
      ),
    };
  }

  async agregarInscripcion(user: AuthUser, cursoId: string, data: CreateInscripcionInput) {
    const curso = await this.getCursoConAcceso(cursoId, user);

    let perfil: Partial<PerfilAlumnoDb> | null = null;

    if (data.alumnoId) {
      const alumno = await db.alumno.findUnique({
        where: { id: data.alumnoId },
        select: perfilAlumnoSelect,
      });
      if (!alumno) throw httpError('Alumno no encontrado.', 404);
      assertSedeAccess(user, alumno.grupo.sedeId);

      const yaInscrito = await db.inscripcionCursoVerano.findFirst({
        where: {
          alumnoId: data.alumnoId,
          cursoVerano: { sedeId: curso.sedeId },
        },
        select: { id: true },
      });
      if (yaInscrito) {
        throw httpError('El alumno ya está inscrito en el curso de verano de esta sede.', 409);
      }

      perfil = alumno;
    }

    const nombre = data.nombre ?? perfil?.nombre;
    const apellido = data.apellido ?? perfil?.apellido;
    if (!nombre || !apellido) {
      throw httpError('Indica un alumnoId o bien nombre y apellido del participante.', 400);
    }

    const createData: Prisma.InscripcionCursoVeranoUncheckedCreateInput = {
      cursoVeranoId: cursoId,
      alumnoId: data.alumnoId ?? null,
      nombre,
      apellido,
      numeroCliente: await resolverNumeroClienteInscripcion(perfil?.numeroCliente),
      modalidadAsistencia: data.modalidadAsistencia,
      estatusPago: 'DEUDOR',
      activo: true,
      fechaActivacion: new Date(),
      numero: data.numero ?? perfil?.numero ?? null,
      fechaNac: data.fechaNac ?? perfil?.fechaNac ?? null,
      tipoMiembro: data.tipoMiembro ?? perfil?.tipoMiembro ?? null,
      esPrueba: data.esPrueba ?? perfil?.esPrueba ?? false,
      estatusInscripcion: data.estatusInscripcion ?? perfil?.estatusInscripcion ?? 'INSCRITO',
      clasificacionEP:
        data.clasificacionEP !== undefined
          ? (normalizeOptionalText(data.clasificacionEP) ?? null)
          : (perfil?.clasificacionEP ?? null),
      fotoUrl:
        data.fotoUrl !== undefined
          ? (normalizeOptionalText(data.fotoUrl) ?? null)
          : (perfil?.fotoUrl ?? null),
      telefono:
        data.telefono !== undefined
          ? (normalizeOptionalText(data.telefono) ?? null)
          : (perfil?.telefono ?? null),
      padreTutor:
        data.padreTutor !== undefined
          ? (normalizeOptionalText(data.padreTutor) ?? null)
          : (perfil?.padreTutor ?? null),
      padreTutorEmail:
        data.padreTutorEmail !== undefined
          ? (normalizeOptionalText(data.padreTutorEmail) ?? null)
          : (perfil?.padreTutorEmail ?? null),
      padreTutor2:
        data.padreTutor2 !== undefined
          ? (normalizeOptionalText(data.padreTutor2) ?? null)
          : (perfil?.padreTutor2 ?? null),
      padreTutor2Telefono:
        data.padreTutor2Telefono !== undefined
          ? (normalizeOptionalText(data.padreTutor2Telefono) ?? null)
          : (perfil?.padreTutor2Telefono ?? null),
      padreTutor2Email:
        data.padreTutor2Email !== undefined
          ? (normalizeOptionalText(data.padreTutor2Email) ?? null)
          : (perfil?.padreTutor2Email ?? null),
    };

    const inscripcion = await db.inscripcionCursoVerano.create({
      data: createData,
      select: inscripcionSelect,
    });
    const adeudos = calcularAdeudosCursoVerano({
      pagos: [],
      precioInscripcion: money(curso.precioInscripcion),
      precioSemanal: money(curso.precioSemanal),
      precioDiario: money(curso.precioDiario),
      modalidad: inscripcion.modalidadAsistencia,
    });
    return formatInscripcion(inscripcion, curso, adeudos);
  }

  /** Busca alumnos de academia (multisede) para copiar individualmente al curso. */
  async buscarAlumnosAcademia(
    user: AuthUser,
    cursoId: string,
    query: {
      q: string;
      sedeId?: string | undefined;
      grupoId?: string | undefined;
      limit: number;
      excluirInscritos: boolean;
    }
  ) {
    await this.getCursoConAcceso(cursoId, user);
    const term = query.q.trim();
    const sedeFiltro = resolveSedeIdFilter(user, query.sedeId);

    const inscritosIds = query.excluirInscritos
      ? new Set(
          (
            await db.inscripcionCursoVerano.findMany({
              where: { cursoVeranoId: cursoId, alumnoId: { not: null } },
              select: { alumnoId: true },
            })
          )
            .map((i) => i.alumnoId)
            .filter(Boolean) as string[]
        )
      : new Set<string>();

    const alumnos = await db.alumno.findMany({
      where: {
        ...(sedeFiltro ? { grupo: { sedeId: sedeFiltro } } : {}),
        ...(query.grupoId ? { grupoId: query.grupoId } : {}),
        OR: [
          { nombre: { contains: term, mode: 'insensitive' } },
          { apellido: { contains: term, mode: 'insensitive' } },
          { telefono: { contains: term, mode: 'insensitive' } },
          { padreTutor: { contains: term, mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        numero: true,
        numeroCliente: true,
        nombre: true,
        apellido: true,
        telefono: true,
        padreTutor: true,
        padreTutorEmail: true,
        fotoUrl: true,
        estatusInscripcion: true,
        grupo: {
          select: {
            id: true,
            nombre: true,
            sedeId: true,
            sede: { select: { id: true, nombre: true } },
          },
        },
      },
      take: query.limit,
      orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
    });

    return alumnos.map((a) =>
      omitEmptyFields({
        alumnoId: a.id,
        numero: a.numero,
        numeroCliente: a.numeroCliente,
        nombre: a.nombre,
        apellido: a.apellido,
        nombreCompleto: `${a.nombre} ${a.apellido}`.trim(),
        telefono: a.telefono,
        padreTutor: a.padreTutor,
        padreTutorEmail: a.padreTutorEmail,
        fotoUrl: a.fotoUrl,
        estatusInscripcion: a.estatusInscripcion,
        grupo: a.grupo,
        sede: a.grupo.sede,
        yaInscritoEnCurso: inscritosIds.has(a.id),
      })
    );
  }

  /** Copia alumnos de academia (multisede) al curso, evitando duplicados. */
  async copiarAlumnos(user: AuthUser, cursoId: string, data: CopiarAlumnosInput) {
    const curso = await this.getCursoConAcceso(cursoId, user);

    const modalidadPorAlumno = new Map<string, 'SEMANAL' | 'DIARIO'>();
    const idsExplicitos = new Set<string>();

    if (data.alumnos) {
      for (const item of data.alumnos) {
        idsExplicitos.add(item.alumnoId);
        modalidadPorAlumno.set(item.alumnoId, item.modalidadAsistencia ?? data.modalidadAsistencia);
      }
    }
    if (data.alumnoIds) {
      for (const id of data.alumnoIds) {
        idsExplicitos.add(id);
        if (!modalidadPorAlumno.has(id)) {
          modalidadPorAlumno.set(id, data.modalidadAsistencia);
        }
      }
    }

    const porId = new Map<string, PerfilAlumnoDb>();

    if (idsExplicitos.size > 0) {
      const encontrados = await db.alumno.findMany({
        where: { id: { in: [...idsExplicitos] } },
        select: perfilAlumnoSelect,
      });
      for (const a of encontrados) {
        assertSedeAccess(user, a.grupo.sedeId);
        porId.set(a.id, a);
      }
    }

    if (data.grupoId) {
      const grupo = await db.grupo.findUnique({
        where: { id: data.grupoId },
        select: { sedeId: true },
      });
      if (!grupo) throw httpError('Grupo no encontrado.', 404);
      assertSedeAccess(user, grupo.sedeId);

      const delGrupo = await db.alumno.findMany({
        where: { grupoId: data.grupoId },
        select: perfilAlumnoSelect,
      });
      for (const a of delGrupo) {
        porId.set(a.id, a);
      }
    }

    const alumnos = [...porId.values()];

    if (alumnos.length === 0) {
      throw httpError('No se encontraron alumnos con los criterios indicados.', 404);
    }

    const inscripcionesExistentes = await db.inscripcionCursoVerano.findMany({
      where: {
        alumnoId: { in: alumnos.map((a) => a.id) },
        cursoVerano: { sedeId: curso.sedeId },
      },
      select: { id: true, alumnoId: true, activo: true },
    });

    const activosSet = new Set(
      inscripcionesExistentes.filter((i) => i.activo && i.alumnoId).map((i) => i.alumnoId as string)
    );
    const inactivas = inscripcionesExistentes.filter((i) => !i.activo && i.alumnoId);

    let reactivados = 0;
    for (const ins of inactivas) {
      if (!ins.alumnoId) continue;
      await db.inscripcionCursoVerano.update({
        where: { id: ins.id },
        data: {
          activo: true,
          fechaActivacion: new Date(),
          fechaDesactivacion: null,
          modalidadAsistencia: modalidadPorAlumno.get(ins.alumnoId) ?? data.modalidadAsistencia,
          estatusPago: 'DEUDOR',
        },
      });
      reactivados++;
    }

    const nuevos = alumnos.filter((a) => !activosSet.has(a.id) && !inactivas.some((i) => i.alumnoId === a.id));

    if (nuevos.length > 0) {
      const ahora = new Date();
      const filas: Prisma.InscripcionCursoVeranoCreateManyInput[] = [];
      for (const a of nuevos) {
        filas.push({
          cursoVeranoId: cursoId,
          alumnoId: a.id,
          numero: a.numero,
          numeroCliente: await resolverNumeroClienteInscripcion(a.numeroCliente),
          nombre: a.nombre,
          apellido: a.apellido,
          fechaNac: a.fechaNac,
          tipoMiembro: a.tipoMiembro,
          padreTutor: a.padreTutor,
          padreTutorEmail: a.padreTutorEmail,
          padreTutor2: a.padreTutor2,
          padreTutor2Telefono: a.padreTutor2Telefono,
          padreTutor2Email: a.padreTutor2Email,
          telefono: a.telefono,
          clasificacionEP: a.clasificacionEP,
          fotoUrl: a.fotoUrl,
          esPrueba: a.esPrueba,
          estatusInscripcion: a.estatusInscripcion,
          modalidadAsistencia: modalidadPorAlumno.get(a.id) ?? data.modalidadAsistencia,
          estatusPago: 'DEUDOR',
          activo: true,
          fechaActivacion: ahora,
        });
      }
      await db.inscripcionCursoVerano.createMany({
        data: filas,
        skipDuplicates: true,
      });
    }

    return {
      copiados: nuevos.length + reactivados,
      omitidosYaInscritos: alumnos.length - nuevos.length - reactivados,
      reactivados,
      totalCandidatos: alumnos.length,
      inscripciones: nuevos.map((a) => ({
        alumnoId: a.id,
        nombre: a.nombre,
        apellido: a.apellido,
        modalidadAsistencia: modalidadPorAlumno.get(a.id) ?? data.modalidadAsistencia,
      })),
    };
  }

  async actualizarInscripcion(
    user: AuthUser,
    cursoId: string,
    inscripcionId: string,
    data: UpdateInscripcionInput
  ) {
    const curso = await this.getCursoConAcceso(cursoId, user);
    const existente = await db.inscripcionCursoVerano.findFirst({
      where: { id: inscripcionId, cursoVeranoId: cursoId },
      select: { id: true, activo: true },
    });
    if (!existente) throw httpError('Inscripción no encontrada en este curso.', 404);

    const update: Prisma.InscripcionCursoVeranoUpdateInput = {};
    if (data.nombre !== undefined) update.nombre = data.nombre;
    if (data.apellido !== undefined) update.apellido = data.apellido;
    if (data.numero !== undefined) update.numero = data.numero;
    if (data.fechaNac !== undefined) update.fechaNac = data.fechaNac;
    if (data.tipoMiembro !== undefined) update.tipoMiembro = data.tipoMiembro;
    if (data.esPrueba !== undefined) update.esPrueba = data.esPrueba;
    if (data.estatusInscripcion !== undefined) update.estatusInscripcion = data.estatusInscripcion;
    if (data.clasificacionEP !== undefined) {
      update.clasificacionEP = normalizeOptionalText(data.clasificacionEP) ?? null;
    }
    if (data.fotoUrl !== undefined) update.fotoUrl = normalizeOptionalText(data.fotoUrl) ?? null;
    if (data.telefono !== undefined) update.telefono = normalizeOptionalText(data.telefono) ?? null;
    if (data.padreTutor !== undefined) {
      update.padreTutor = normalizeOptionalText(data.padreTutor) ?? null;
    }
    if (data.padreTutorEmail !== undefined) {
      update.padreTutorEmail = normalizeOptionalText(data.padreTutorEmail) ?? null;
    }
    if (data.padreTutor2 !== undefined) {
      update.padreTutor2 = normalizeOptionalText(data.padreTutor2) ?? null;
    }
    if (data.padreTutor2Telefono !== undefined) {
      update.padreTutor2Telefono = normalizeOptionalText(data.padreTutor2Telefono) ?? null;
    }
    if (data.padreTutor2Email !== undefined) {
      update.padreTutor2Email = normalizeOptionalText(data.padreTutor2Email) ?? null;
    }
    if (data.modalidadAsistencia !== undefined) update.modalidadAsistencia = data.modalidadAsistencia;
    if (data.estatusPago !== undefined) update.estatusPago = data.estatusPago;
    if (data.kitBienvenidaEntregado !== undefined) {
      update.kitBienvenidaEntregado = data.kitBienvenidaEntregado;
    }
    if (data.activo !== undefined && data.activo !== existente.activo) {
      const ahora = new Date();
      if (data.activo) {
        update.activo = true;
        update.fechaActivacion = ahora;
        update.fechaDesactivacion = null;
      } else {
        update.activo = false;
        update.fechaDesactivacion = ahora;
      }
    }

    const inscripcion = await db.inscripcionCursoVerano.update({
      where: { id: inscripcionId },
      data: update,
      select: inscripcionSelect,
    });
    if (data.activo === false && existente.activo) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.INSCRIPCION_CURSO_VERANO,
        entidadId: inscripcionId,
        accion: AccionCatalogo.BAJA,
        nombre: `${inscripcion.nombre} ${inscripcion.apellido}`.trim(),
        realizadoPor: user.id,
      });
    }
    return formatInscripcion(inscripcion, curso);
  }

  /**
   * Pasa un inscrito de CV a academia: crea Alumno con datos de la inscripción
   * o vincula uno existente, y opcionalmente enlaza notas de pago CV.
   */
  async altaAcademiaDesdeInscripcion(
    user: AuthUser,
    cursoId: string,
    inscripcionId: string,
    data: AltaAcademiaDesdeInscripcionInput
  ) {
    const curso = await this.getCursoConAcceso(cursoId, user);
    const inscripcion = await db.inscripcionCursoVerano.findFirst({
      where: { id: inscripcionId, cursoVeranoId: cursoId },
      select: inscripcionSelect,
    });
    if (!inscripcion) throw httpError('Inscripción no encontrada en este curso.', 404);
    if (inscripcion.alumnoId) {
      throw httpError('Esta inscripción ya está vinculada a un alumno de academia.', 409);
    }

    let alumnoId: string;
    let creado = false;

    if (data.alumnoId) {
      const alumno = await db.alumno.findUnique({
        where: { id: data.alumnoId },
        select: {
          id: true,
          grupo: { select: { sedeId: true } },
        },
      });
      if (!alumno) throw httpError('Alumno no encontrado.', 404);
      assertSedeAccess(user, alumno.grupo.sedeId);

      const yaEnCurso = await db.inscripcionCursoVerano.findUnique({
        where: {
          cursoVeranoId_alumnoId: { cursoVeranoId: cursoId, alumnoId: data.alumnoId },
        },
        select: { id: true },
      });
      if (yaEnCurso) {
        throw httpError('Ese alumno ya está inscrito en este curso de verano.', 409);
      }

      alumnoId = alumno.id;
    } else {
      if (!data.grupoId) {
        throw httpError('grupoId es obligatorio para crear el alumno en academia.', 400);
      }

      const pickText = (override: string | undefined, actual: string | null) => {
        if (override !== undefined) return override;
        return actual ?? undefined;
      };

      const ncOcupado = await db.alumno.findUnique({
        where: { numeroCliente: inscripcion.numeroCliente },
        select: { id: true },
      });

      const creadoAlumno = await this.alumnosService.crear(
        {
          nombre: data.nombre?.trim() || inscripcion.nombre,
          apellido: data.apellido?.trim() || inscripcion.apellido,
          grupoId: data.grupoId,
          estatusPago: 'DEUDOR',
          ...(ncOcupado ? {} : { numeroCliente: inscripcion.numeroCliente }),
          ...(data.numero !== undefined
            ? { numero: data.numero }
            : inscripcion.numero != null
              ? { numero: inscripcion.numero }
              : {}),
          ...(data.fechaNac !== undefined
            ? { fechaNac: data.fechaNac }
            : inscripcion.fechaNac
              ? { fechaNac: inscripcion.fechaNac }
              : {}),
          ...(data.tipoMiembro !== undefined
            ? { tipoMiembro: data.tipoMiembro }
            : inscripcion.tipoMiembro
              ? { tipoMiembro: inscripcion.tipoMiembro }
              : {}),
          ...(data.esPrueba !== undefined
            ? { esPrueba: data.esPrueba }
            : { esPrueba: inscripcion.esPrueba }),
          ...(data.estatusInscripcion !== undefined
            ? { estatusInscripcion: data.estatusInscripcion }
            : { estatusInscripcion: inscripcion.estatusInscripcion }),
          ...(pickText(data.telefono, inscripcion.telefono) !== undefined
            ? { telefono: pickText(data.telefono, inscripcion.telefono) }
            : {}),
          ...(pickText(data.padreTutor, inscripcion.padreTutor) !== undefined
            ? { padreTutor: pickText(data.padreTutor, inscripcion.padreTutor) }
            : {}),
          ...(pickText(data.padreTutorEmail, inscripcion.padreTutorEmail) !== undefined
            ? { padreTutorEmail: pickText(data.padreTutorEmail, inscripcion.padreTutorEmail) }
            : {}),
          ...(pickText(data.padreTutor2, inscripcion.padreTutor2) !== undefined
            ? { padreTutor2: pickText(data.padreTutor2, inscripcion.padreTutor2) }
            : {}),
          ...(pickText(data.padreTutor2Telefono, inscripcion.padreTutor2Telefono) !== undefined
            ? {
                padreTutor2Telefono: pickText(
                  data.padreTutor2Telefono,
                  inscripcion.padreTutor2Telefono
                ),
              }
            : {}),
          ...(pickText(data.padreTutor2Email, inscripcion.padreTutor2Email) !== undefined
            ? { padreTutor2Email: pickText(data.padreTutor2Email, inscripcion.padreTutor2Email) }
            : {}),
          ...(pickText(data.clasificacionEP, inscripcion.clasificacionEP) !== undefined
            ? { clasificacionEP: pickText(data.clasificacionEP, inscripcion.clasificacionEP) }
            : {}),
          ...(pickText(data.fotoUrl, inscripcion.fotoUrl) !== undefined
            ? { fotoUrl: pickText(data.fotoUrl, inscripcion.fotoUrl) }
            : {}),
        },
        user
      );
      alumnoId = creadoAlumno.id as string;
      creado = true;
    }

    const vincularNotas = data.vincularNotas !== false;

    const resultado = await db.$transaction(async (tx) => {
      const patch: Prisma.InscripcionCursoVeranoUncheckedUpdateInput = { alumnoId };
      if (data.nombre !== undefined) patch.nombre = data.nombre;
      if (data.apellido !== undefined) patch.apellido = data.apellido;
      if (data.numero !== undefined) patch.numero = data.numero;
      if (data.fechaNac !== undefined) patch.fechaNac = data.fechaNac;
      if (data.tipoMiembro !== undefined) patch.tipoMiembro = data.tipoMiembro;
      if (data.esPrueba !== undefined) patch.esPrueba = data.esPrueba;
      if (data.estatusInscripcion !== undefined) patch.estatusInscripcion = data.estatusInscripcion;
      if (data.telefono !== undefined) {
        patch.telefono = normalizeOptionalText(data.telefono) ?? null;
      }
      if (data.padreTutor !== undefined) {
        patch.padreTutor = normalizeOptionalText(data.padreTutor) ?? null;
      }
      if (data.padreTutorEmail !== undefined) {
        patch.padreTutorEmail = normalizeOptionalText(data.padreTutorEmail) ?? null;
      }
      if (data.padreTutor2 !== undefined) {
        patch.padreTutor2 = normalizeOptionalText(data.padreTutor2) ?? null;
      }
      if (data.padreTutor2Telefono !== undefined) {
        patch.padreTutor2Telefono = normalizeOptionalText(data.padreTutor2Telefono) ?? null;
      }
      if (data.padreTutor2Email !== undefined) {
        patch.padreTutor2Email = normalizeOptionalText(data.padreTutor2Email) ?? null;
      }
      if (data.clasificacionEP !== undefined) {
        patch.clasificacionEP = normalizeOptionalText(data.clasificacionEP) ?? null;
      }
      if (data.fotoUrl !== undefined) {
        patch.fotoUrl = normalizeOptionalText(data.fotoUrl) ?? null;
      }

      const actualizada = await tx.inscripcionCursoVerano.update({
        where: { id: inscripcion.id },
        data: patch,
        select: inscripcionSelect,
      });

      let notasVinculadas = 0;
      let notasUnificadasVinculadas = 0;
      if (vincularNotas) {
        const notas = await tx.notaPago.updateMany({
          where: { inscripcionCursoVeranoId: inscripcion.id, alumnoId: null },
          data: { alumnoId },
        });
        const unificadas = await tx.notaPagoUnificada.updateMany({
          where: { inscripcionCursoVeranoId: inscripcion.id, alumnoId: null },
          data: { alumnoId },
        });
        notasVinculadas = notas.count;
        notasUnificadasVinculadas = unificadas.count;
      }

      return { actualizada, notasVinculadas, notasUnificadasVinculadas };
    });

    const alumno = await db.alumno.findUniqueOrThrow({
      where: { id: alumnoId },
      select: {
        id: true,
        numero: true,
        numeroCliente: true,
        nombre: true,
        apellido: true,
        fechaNac: true,
        tipoMiembro: true,
        telefono: true,
        padreTutor: true,
        padreTutorEmail: true,
        padreTutor2: true,
        padreTutor2Telefono: true,
        padreTutor2Email: true,
        clasificacionEP: true,
        fotoUrl: true,
        esPrueba: true,
        grupoId: true,
        estatusPago: true,
        estatusInscripcion: true,
        grupo: {
          select: {
            id: true,
            nombre: true,
            sedeId: true,
            sede: { select: { id: true, nombre: true } },
          },
        },
      },
    });

    return {
      creado,
      alumno: omitEmptyFields(alumno as unknown as Record<string, unknown>),
      inscripcion: formatInscripcion(resultado.actualizada, curso),
      notasVinculadas: resultado.notasVinculadas,
      notasUnificadasVinculadas: resultado.notasUnificadasVinculadas,
    };
  }

  async eliminarInscripcion(user: AuthUser, cursoId: string, inscripcionId: string) {
    await this.getCursoConAcceso(cursoId, user);
    const existente = await db.inscripcionCursoVerano.findFirst({
      where: { id: inscripcionId, cursoVeranoId: cursoId },
      select: { id: true, nombre: true, apellido: true, activo: true },
    });
    if (!existente) throw httpError('Inscripción no encontrada en este curso.', 404);

    if (existente.activo) {
      await db.inscripcionCursoVerano.update({
        where: { id: inscripcionId },
        data: { activo: false, fechaDesactivacion: new Date() },
      });
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.INSCRIPCION_CURSO_VERANO,
        entidadId: inscripcionId,
        accion: AccionCatalogo.BAJA,
        nombre: `${existente.nombre} ${existente.apellido}`.trim(),
        realizadoPor: user.id,
      });
    }
    return { id: inscripcionId, activo: false };
  }

  // ── Ingresos y gastos (se reflejan en caja y ventas vía MovimientoFinanciero) ──

  async registrarIngreso(user: AuthUser, cursoId: string, data: CreateIngresoCursoInput) {
    const curso = await this.getCursoConAcceso(cursoId, user);

    let monto = data.monto;
    let nombrePagador = data.nombre;
    let conceptoExtra = '';

    if (data.inscripcionId) {
      const inscripcion = await db.inscripcionCursoVerano.findFirst({
        where: { id: data.inscripcionId, cursoVeranoId: cursoId, activo: true },
        select: inscripcionSelect,
      });
      if (!inscripcion) {
        throw httpError('Inscripción no encontrada en este curso.', 404);
      }

      const precio = precioPorModalidad(curso, inscripcion.modalidadAsistencia);
      if (monto === undefined) monto = precio;
      if (!nombrePagador) nombrePagador = `${inscripcion.nombre} ${inscripcion.apellido}`.trim();
      conceptoExtra =
        inscripcion.modalidadAsistencia === 'DIARIO'
          ? ' (asistencia por día)'
          : ' (asistencia por semana)';
    }

    if (monto === undefined || monto <= 0) {
      throw httpError(
        'Indica el monto o proporciona inscripcionId para usar el precio configurado.',
        400
      );
    }

    const montoFinal = monto;

    const claveCodigo = (data.clave ?? CLAVE_INGRESO_CURSO_VERANO).toUpperCase();
    const { resolverClaveIngresoPorCodigo } = await import('../utils/claveIngresoLookup.js');
    const clave = await resolverClaveIngresoPorCodigo(claveCodigo, curso.sedeId);
    if (!clave || !clave.activo) {
      throw httpError(`La clave de ingreso "${claveCodigo}" no existe o está inactiva.`, 400);
    }

    const metodoPago = data.metodoPago ?? 'EFECTIVO';
    const conciliado = conciliadoDesdeMetodo(metodoPago);

    const movimiento = await db.movimientoFinanciero.create({
      data: {
        tipo: 'INGRESO',
        categoria: clave.categoria,
        clave: clave.clave,
        concepto: data.concepto ?? `${clave.descripcion} - ${curso.nombre}${conceptoExtra}`,
        ...(nombrePagador ? { nombre: nombrePagador } : {}),
        ...(data.responsable ? { responsable: data.responsable } : {}),
        ...(data.recibo ? { recibo: data.recibo } : {}),
        monto: montoFinal,
        fecha: normalizarFechaPagoRegistro(data.fecha),
        metodoPago,
        conciliado,
        sedeId: curso.sedeId,
        cursoVeranoId: cursoId,
        registradoPor: user.id,
      },
    });
    return this.formatMovimiento(movimiento);
  }

  async registrarGasto(user: AuthUser, cursoId: string, data: CreateGastoCursoInput) {
    const curso = await this.getCursoConAcceso(cursoId, user);

    const claveCodigo = data.clave.toUpperCase();
    const clave = await db.claveEgreso.findUnique({
      where: { clave: claveCodigo },
      select: { clave: true, categoria: true, descripcion: true, activo: true },
    });
    if (!clave || !clave.activo) {
      throw httpError(`La clave de egreso "${claveCodigo}" no existe o está inactiva.`, 400);
    }

    const metodoPago = data.metodoPago ?? 'EFECTIVO';
    const conciliado = conciliadoDesdeMetodo(metodoPago);

    const resultado = await db.$transaction(async (tx) => {
      const movimiento = await tx.movimientoFinanciero.create({
        data: {
          tipo: 'EGRESO',
          categoria: clave.categoria,
          clave: clave.clave,
          concepto: data.concepto ?? `${clave.descripcion} - ${curso.nombre}`,
          ...(data.nombre ? { nombre: data.nombre } : {}),
          ...(data.responsable ? { responsable: data.responsable } : {}),
          ...(data.recibo ? { recibo: data.recibo } : {}),
          monto: data.monto,
          fecha: normalizarFechaPagoRegistro(data.fecha),
          metodoPago,
          conciliado,
          sedeId: curso.sedeId,
          cursoVeranoId: cursoId,
          registradoPor: user.id,
        },
      });

      const nota = await crearNotaDesdeMovimientoEgreso(
        tx,
        {
          id: movimiento.id,
          sedeId: movimiento.sedeId,
          concepto: movimiento.concepto,
          monto: movimiento.monto,
          fecha: movimiento.fecha,
          metodoPago: movimiento.metodoPago,
          nombre: movimiento.nombre,
          responsable: movimiento.responsable,
          clave: movimiento.clave,
          categoria: clave.categoria,
        },
        user.id,
        {
          origen: 'CURSO_VERANO',
          cursoVeranoId: cursoId,
          cursoVeranoNombre: curso.nombre,
          concepto: data.concepto ?? `${clave.descripcion} - ${curso.nombre}`,
          ...(data.concepto ? { conceptoAgregado: data.concepto } : {}),
          ...(data.conceptoDetalle?.trim()
            ? { conceptoDetalle: data.conceptoDetalle.trim() }
            : {}),
        }
      );

      return { movimiento, nota };
    });

    const { movimiento, nota } = resultado;
    return {
      ...this.formatMovimiento(movimiento),
      folio: nota.folio,
      notaPago: serializarNotaPago(nota),
    };
  }

  async listarMovimientos(user: AuthUser, cursoId: string, query: MovimientosCursoQuery) {
    await this.getCursoConAcceso(cursoId, user);
    const data = await fetchMovimientosCurso(cursoId, query);
    const ingresos = data.items.filter((m) => m.flujo === 'ingreso');
    const gastos = data.items.filter((m) => m.flujo === 'egreso');

    return {
      ...data,
      ingresos,
      gastos,
      total: data.neto,
    };
  }

  async listarGastos(user: AuthUser, cursoId: string, query: MovimientosCursoQuery) {
    await this.getCursoConAcceso(cursoId, user);
    const data = await fetchMovimientosCurso(cursoId, { ...query, tipo: 'EGRESO' });
    return {
      total: data.totalEgresos,
      cantidad: data.cantidad,
      gastos: data.items,
      movimientos: data.items,
      items: data.items,
    };
  }

  async listarIngresosMovimientos(user: AuthUser, cursoId: string, query: MovimientosCursoQuery) {
    await this.getCursoConAcceso(cursoId, user);
    const data = await fetchMovimientosCurso(cursoId, { ...query, tipo: 'INGRESO' });
    return {
      total: data.totalIngresos,
      cantidad: data.cantidad,
      ingresos: data.items,
      movimientos: data.items,
      items: data.items,
    };
  }

  private formatMovimiento(m: {
    id: string;
    tipo: string;
    categoria: string;
    clave: string | null;
    concepto: string;
    nombre: string | null;
    monto: Prisma.Decimal;
    fecha: Date;
    metodoPago: string;
    conciliado: boolean;
    cursoVeranoId: string | null;
    recibo?: string | null;
  }) {
    return {
      id: m.id,
      tipo: m.tipo,
      categoria: m.categoria,
      clave: m.clave,
      concepto: m.concepto,
      nombre: m.nombre,
      monto: money(m.monto),
      fecha: isoLocalCdmx(m.fecha),
      fechaTexto: formatFechaHoraCdmx(m.fecha),
      folio: m.recibo ?? null,
      recibo: m.recibo ?? null,
      metodoPago: m.metodoPago,
      conciliado: m.conciliado,
      cursoVeranoId: m.cursoVeranoId,
    };
  }
}
