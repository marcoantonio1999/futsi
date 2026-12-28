import type { Prisma, TipoMovimientoFinanciero, MetodoPago } from '@prisma/client';
import db from '../config/database.js';
import {
  CATEGORIAS_EGRESO,
  CATEGORIAS_INGRESO,
  TIPOS_MOVIMIENTO,
  inferirCategoria,
  mapTipoFrontendToPrisma,
  type TipoMovimientoFrontend,
} from '../constants/movimientos-categorias.js';
import { ClavesIngresoService } from './claves-ingreso.service.js';
import { ClavesEgresoService } from './claves-egreso.service.js';

const TIPOS_CON_CLAVE_INGRESO = [
  'ingreso',
  'pago',
  'mensualidad',
  'inscripcion',
  'descuento',
  'aportacion',
] as const;

const TIPOS_CON_CLAVE_EGRESO = ['egreso', 'gasto', 'nomina', 'retiro'] as const;
import type { AuthUser } from '../types/auth.types.js';
import { mesDesdeTextoConcepto } from '../utils/adeudos-alumno.js';
import { AdeudosAlumnoService } from './adeudos-alumno.service.js';
import { sincronizarEstatusAdeudoAlumno } from './adeudos-sync.service.js';
import { promoverAlumnoPruebaSiPagosFrecuentes } from './alumno-prueba-promocion.service.js';
import {
  cargarNotasResumenPorMovimientoIds,
  crearNotaDesdeMovimientoAcademia,
  crearNotaDesdeMovimientoEgreso,
  construirConceptoDetalleNota,
  esTipoMovimientoConNota,
  esTipoMovimientoConNotaEgreso,
  notaPagoResumenSelect,
  recargarNotaPagoEnTx,
  serializarNotaPago,
  serializarNotaPagoResumen,
} from './nota-pago.service.js';
import {
  aplicarDescuentoGrupoEnTx,
  obtenerGrupoCobroActivo,
  registrarAbonoGrupoEnTx,
} from './grupo-cobro.service.js';
import { money } from '../utils/money.js';
import { mapConceptoEnum } from '../schema/movimiento.schema.js';
import { httpError } from '../utils/httpError.js';
import { conciliadoDesdeMetodo } from '../utils/metodo-pago.js';
import { assertSedeAccess, resolveSedeIdFilter } from '../utils/sedeAccess.js';
import {
  formatFechaHoraCdmx,
  isoLocalCdmx,
  normalizarFechaPagoRegistro,
} from '../utils/zona-horaria.js';
import { esInscripcionTardiaAcademia } from '../utils/inscripcion-tardia.js';
import { ClavesAutorizacionService } from './claves-autorizacion.service.js';
import { Permiso } from '../constants/permisos.js';
import { Rol } from '../constants/roles.js';
import {
  crearVerificacionDescuentoEnTx,
  esTipoJustificacionCobro,
} from './verificacion-descuento.service.js';

const movimientoSelect = {
  id: true,
  tipo: true,
  categoria: true,
  concepto: true,
  clave: true,
  nombre: true,
  monto: true,
  fecha: true,
  metodoPago: true,
  recibo: true,
  responsable: true,
  conciliado: true,
  sedeId: true,
  grupoId: true,
  jugadorId: true,
  registradoPor: true,
  createdAt: true,
  sede: { select: { id: true, nombre: true } },
  grupo: { select: { id: true, nombre: true } },
  jugador: { select: { id: true, nombre: true, apellido: true } },
  usuario: { select: { nombre: true } },
  pagoVinculado: { select: { mesAplicado: true, montoDescuento: true } },
} satisfies Prisma.MovimientoFinancieroSelect;

type MovimientoDb = Prisma.MovimientoFinancieroGetPayload<{ select: typeof movimientoSelect }>;

export type RegistrarMovimientoInput = {
  tipo: TipoMovimientoFrontend;
  categoria?: string | undefined;
  concepto: string;
  monto: number;
  fecha: Date;
  sedeId?: string | undefined;
  grupoId?: string | undefined;
  jugadorId?: string | undefined;
  clave?: string | undefined;
  nombre?: string | undefined;
  recibo?: string | undefined;
  responsable?: string | undefined;
  registradoPorLabel?: string | undefined;
  metodoPago?: 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA' | undefined;
  montoDescuento?: number | undefined;
  motivoDescuento?: string | undefined;
  /** Llave admin/coord para aprobar descuento (inscripción tardía). */
  claveAutorizacion?: string | undefined;
  /** Forzar exigencia de llave aunque el día no sea ≥ 20. */
  requiereAutorizacionDescuento?: boolean | undefined;
  /** Mes de adeudo dirigido (YYYY-MM). Null/omitido = cascada por monto. */
  mesAplicado?: string | null | undefined;
  /** Cobro contra deuda persistida previamente (deudas-cobro). */
  grupoCobroId?: string | undefined;
  /** Origen del comprobante (egresos por módulo). */
  origen?: 'ACADEMIA' | 'TORNEO' | 'CURSO_VERANO' | undefined;
  /** Lesión, permiso o ingreso tardío al justificar el descuento en caja. */
  tipoJustificacion?: 'PERMISO' | 'LESION' | 'INGRESO_TARDIO' | undefined;
  comentariosJustificacion?: string | undefined;
  /** Detalle libre para nota de egreso (p. ej. semana de nómina coaches). */
  conceptoDetalle?: string | undefined;
};

const pagoSelect = {
  id: true,
  alumnoId: true,
  monto: true,
  metodoPago: true,
  concepto: true,
  descuentoAplicado: true,
  montoDescuento: true,
  motivoDescuento: true,
  mesAplicado: true,
  fechaPago: true,
  conciliado: true,
  registradoPor: true,
  usuario: { select: { nombre: true } },
  alumno: {
    select: {
      id: true,
      nombre: true,
      apellido: true,
      grupoId: true,
      grupo: { select: { id: true, nombre: true, sedeId: true } },
    },
  },
} satisfies Prisma.PagoSelect;

type MovimientoResponse = {
  id: string;
  tipo: string;
  categoria: string;
  concepto: string;
  clave: string | null;
  nombre: string | null;
  monto: number;
  /** Fecha/hora local CDMX: YYYY-MM-DDTHH:mm:ss */
  fecha: string;
  fechaTexto: string;
  /** Folio del comprobante (NotaPago / recibo del movimiento). */
  folio: string | null;
  metodoPago: MetodoPago;
  recibo: string | null;
  responsable: string | null;
  conciliado: boolean;
  sedeId: string;
  grupoId: string | null;
  jugadorId: string | null;
  registradoPor: string;
  flujo: string;
  origen?: string;
  mesAplicado?: string | null;
  montoDescuento?: number;
  notaPago?:
    | ReturnType<typeof serializarNotaPago>
    | ReturnType<typeof serializarNotaPagoResumen>
    | null;
  sede: { id: string; nombre: string } | null;
  grupo: { id: string; nombre: string } | null;
  jugador: { id: string; nombre: string } | null;
};

export class MovimientosService {
  private clavesIngresoService = new ClavesIngresoService();
  private clavesEgresoService = new ClavesEgresoService();

  async obtenerCatalogos() {
    const [clavesIngreso, clavesEgreso] = await Promise.all([
      this.clavesIngresoService.listar({ activo: true }),
      this.clavesEgresoService.listar({ activo: true }),
    ]);
    return {
      tipos: TIPOS_MOVIMIENTO,
      categoriasIngreso: CATEGORIAS_INGRESO,
      categoriasEgreso: CATEGORIAS_EGRESO,
      clavesIngreso,
      clavesEgreso,
      metodosPago: ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'],
    };
  }

  private formatMovimientoDb(
    m: MovimientoDb,
    registradoPorLabel?: string,
    notaPago?: ReturnType<typeof serializarNotaPagoResumen> | ReturnType<typeof serializarNotaPago> | null
  ): MovimientoResponse {
    const esEgreso = ['EGRESO', 'GASTO', 'NOMINA', 'RETIRO'].includes(m.tipo);
    const folio = m.recibo ?? (notaPago && 'folio' in notaPago ? notaPago.folio : null) ?? null;
    const mesAplicado = m.pagoVinculado?.mesAplicado ?? null;
    const montoDescuento = m.pagoVinculado ? Number(m.pagoVinculado.montoDescuento) : 0;
    return {
      id: m.id,
      tipo: m.tipo.toLowerCase(),
      categoria: m.categoria,
      concepto: m.concepto,
      clave: m.clave,
      nombre: m.nombre,
      monto: Number(m.monto),
      fecha: isoLocalCdmx(m.fecha),
      fechaTexto: formatFechaHoraCdmx(m.fecha),
      folio,
      metodoPago: m.metodoPago,
      recibo: m.recibo,
      responsable: m.responsable,
      conciliado: m.conciliado,
      sedeId: m.sedeId,
      grupoId: m.grupoId,
      jugadorId: m.jugadorId,
      registradoPor: registradoPorLabel ?? m.usuario.nombre,
      flujo: esEgreso ? 'egreso' : 'ingreso',
      ...(mesAplicado ? { mesAplicado } : {}),
      ...(montoDescuento > 0 ? { montoDescuento } : {}),
      ...(notaPago
        ? {
            notaPago,
            ...('origen' in notaPago && notaPago.origen
              ? { origen: notaPago.origen as string }
              : {}),
          }
        : {}),
      sede: m.sede,
      grupo: m.grupo,
      jugador: m.jugador
        ? { id: m.jugador.id, nombre: `${m.jugador.nombre} ${m.jugador.apellido}`.trim() }
        : null,
    };
  }

  private formatPagoLegacy(
    pago: Prisma.PagoGetPayload<{ select: typeof pagoSelect }>,
    notaPago?: ReturnType<typeof serializarNotaPagoResumen> | null
  ): MovimientoResponse {
    const tipo = pago.descuentoAplicado
      ? 'descuento'
      : pago.concepto === 'MENSUALIDAD'
        ? 'mensualidad'
        : 'pago';

    const folio = notaPago?.folio ?? null;

    return {
      id: pago.id,
      tipo,
      categoria: pago.descuentoAplicado ? 'BECAS' : pago.concepto,
      concepto: pago.motivoDescuento ?? pago.concepto,
      clave: null,
      nombre: `${pago.alumno.nombre} ${pago.alumno.apellido}`.trim(),
      monto: pago.descuentoAplicado ? Number(pago.montoDescuento) : Number(pago.monto),
      fecha: isoLocalCdmx(pago.fechaPago),
      fechaTexto: formatFechaHoraCdmx(pago.fechaPago),
      folio,
      metodoPago: pago.metodoPago,
      recibo: folio,
      responsable: null,
      conciliado: pago.conciliado,
      sedeId: pago.alumno.grupo.sedeId,
      grupoId: pago.alumno.grupoId,
      jugadorId: pago.alumnoId,
      registradoPor: pago.usuario.nombre,
      flujo: pago.descuentoAplicado ? 'descuento' : 'ingreso',
      ...(pago.mesAplicado ? { mesAplicado: pago.mesAplicado } : {}),
      ...(Number(pago.montoDescuento) > 0
        ? { montoDescuento: Number(pago.montoDescuento) }
        : {}),
      ...(notaPago ? { notaPago } : {}),
      sede: { id: pago.alumno.grupo.sedeId, nombre: '' },
      grupo: pago.alumno.grupo,
      jugador: { id: pago.alumno.id, nombre: `${pago.alumno.nombre} ${pago.alumno.apellido}`.trim() },
    };
  }

  private async resolverCategoriaDesdeClave(
    tipo: TipoMovimientoFrontend,
    clave?: string
  ): Promise<string | undefined> {
    if (!clave) return undefined;

    const claveNorm = clave.toUpperCase().trim();

    if ((TIPOS_CON_CLAVE_INGRESO as readonly string[]).includes(tipo)) {
      const resuelta = await this.clavesIngresoService.resolverPorClave(claveNorm);
      if (!resuelta) {
        throw httpError(
          `Clave de ingreso "${clave}" no válida o inactiva. Ver GET /claves-ingreso`,
          400
        );
      }
      return resuelta.categoria;
    }

    if ((TIPOS_CON_CLAVE_EGRESO as readonly string[]).includes(tipo)) {
      const resuelta = await this.clavesEgresoService.resolverPorClave(claveNorm);
      if (!resuelta) {
        throw httpError(
          `Clave de egreso "${clave}" no válida o inactiva. Ver GET /claves-egreso`,
          400
        );
      }
      return resuelta.categoria;
    }

    return undefined;
  }

  private async resolverSedeId(input: RegistrarMovimientoInput, user: AuthUser): Promise<string> {
    if (input.sedeId) {
      const sede = await db.sede.findFirst({ where: { id: input.sedeId, activo: true } });
      if (!sede) throw httpError('Sede no encontrada o inactiva.', 404);
      assertSedeAccess(user, sede.id);
      return sede.id;
    }

    if (input.grupoId) {
      const grupo = await db.grupo.findFirst({
        where: { id: input.grupoId },
        select: { sedeId: true },
      });
      if (!grupo) throw httpError('Grupo no encontrado.', 404);
      assertSedeAccess(user, grupo.sedeId);
      return grupo.sedeId;
    }

    if (input.jugadorId) {
      const alumno = await db.alumno.findUnique({
        where: { id: input.jugadorId },
        select: { grupo: { select: { sedeId: true, activo: true } } },
      });
      if (!alumno) throw httpError('Jugador no encontrado.', 404);
      assertSedeAccess(user, alumno.grupo.sedeId);
      return alumno.grupo.sedeId;
    }

    if (user.sedeId) return user.sedeId;
    throw httpError('sedeId es obligatorio para este movimiento.', 400);
  }

  async listar(
    user: AuthUser,
    filters: {
      jugadorId?: string | undefined;
      grupoId?: string | undefined;
      sedeId?: string | undefined;
      tipo?: TipoMovimientoFrontend | undefined;
      fechaDesde?: Date | undefined;
      fechaHasta?: Date | undefined;
    }
  ) {
    const where: Prisma.MovimientoFinancieroWhereInput = {};

    if (filters.jugadorId) where.jugadorId = filters.jugadorId;
    // Historial por alumno: no AND con grupoId. Tras cambio de grupo, los
    // movimientos antiguos conservan el grupo previo y desaparecerían del listado.
    if (filters.grupoId && !filters.jugadorId) where.grupoId = filters.grupoId;

    const sedeId = resolveSedeIdFilter(user, filters.sedeId);
    if (sedeId) where.sedeId = sedeId;

    if (filters.tipo) {
      where.tipo = mapTipoFrontendToPrisma(filters.tipo) as TipoMovimientoFinanciero;
    }

    if (filters.fechaDesde || filters.fechaHasta) {
      where.fecha = {};
      if (filters.fechaDesde) where.fecha.gte = filters.fechaDesde;
      if (filters.fechaHasta) where.fecha.lte = filters.fechaHasta;
    }

    const movimientos = await db.movimientoFinanciero.findMany({
      where,
      select: movimientoSelect,
      orderBy: { fecha: 'desc' },
    });

    const notasPorMovimiento = await cargarNotasResumenPorMovimientoIds(movimientos.map((m) => m.id));

    const resultados: MovimientoResponse[] = movimientos.map((m) => {
      const nota = notasPorMovimiento.get(m.id) ?? null;
      return this.formatMovimientoDb(m, undefined, nota);
    });

    if (filters.jugadorId || filters.grupoId) {
      // Solo pagos operativos (sin movimiento espejo) para no duplicar: los
      // pagos con movimientoId ya están representados por su MovimientoFinanciero.
      const pagoWhere: Prisma.PagoWhereInput = { movimientoId: null };
      if (filters.jugadorId) pagoWhere.alumnoId = filters.jugadorId;
      else if (filters.grupoId) {
        pagoWhere.alumno = { grupoId: filters.grupoId };
      }

      const pagosLegacy = await db.pago.findMany({
        where: pagoWhere,
        select: pagoSelect,
        orderBy: { fechaPago: 'desc' },
      });

      const notasLegacy =
        pagosLegacy.length > 0
          ? await db.notaPago.findMany({
              where: { pagoId: { in: pagosLegacy.map((p) => p.id) } },
              select: notaPagoResumenSelect,
            })
          : [];
      const notaPorPagoId = new Map(
        notasLegacy
          .filter((n) => n.pagoId)
          .map((n) => [n.pagoId as string, serializarNotaPagoResumen(n)])
      );

      for (const pago of pagosLegacy) {
        resultados.push(this.formatPagoLegacy(pago, notaPorPagoId.get(pago.id) ?? null));
      }
    }

    return resultados.sort((a, b) => b.fecha.localeCompare(a.fecha));
  }

  /**
   * Mensualidad dirigida:
   * - Si trae mes (o se deduce del concepto) → se respeta siempre.
   * - Sin mes → mes calendario actual si tiene adeudo; si no, el más antiguo abierto.
   * La repartición del excedente la hace el front en movimientos separados.
   */
  private async aplicarMesAdeudoMasAntiguo(
    input: RegistrarMovimientoInput,
    user: AuthUser
  ): Promise<RegistrarMovimientoInput> {
    if (!input.jugadorId || input.tipo === 'descuento' || input.tipo === 'inscripcion') {
      return input;
    }
    const concepto =
      input.tipo === 'mensualidad' ? 'MENSUALIDAD' : mapConceptoEnum(input.concepto);
    if (concepto !== 'MENSUALIDAD') return input;

    const pedido = input.mesAplicado?.trim() || mesDesdeTextoConcepto(input.concepto) || '';
    if (pedido) return input;

    let masAntiguo: string | null = null;
    let mesActualAbierto: string | null = null;
    try {
      const resumen = await new AdeudosAlumnoService().obtenerAdeudosMensuales(
        input.jugadorId,
        user,
        {},
        { sincronizarEstatus: false }
      );
      const abiertos = [...resumen.meses].filter((m) => m.montoExigible > 0.009);
      masAntiguo = abiertos.sort((a, b) => a.mes.localeCompare(b.mes))[0]?.mes ?? null;
      const ahora = new Date();
      const mesActual = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}`;
      mesActualAbierto = abiertos.find((m) => m.mes === mesActual)?.mes ?? null;
    } catch {
      return input;
    }
    const destino = mesActualAbierto || masAntiguo;
    if (!destino) return input;
    return { ...input, mesAplicado: destino };
  }

  async registrar(input: RegistrarMovimientoInput, user: AuthUser) {
    // Si hay alumno, el grupo efectivo es el suyo actual (fuente de verdad).
    // Evita 404 cuando el front manda el grupo del filtro de la UI en vez del del jugador.
    let inputEfectivo = input;
    if (input.jugadorId) {
      const alumno = await db.alumno.findUnique({
        where: { id: input.jugadorId },
        select: {
          id: true,
          grupoId: true,
          grupo: { select: { sedeId: true } },
        },
      });
      if (!alumno) throw httpError('El jugador no existe.', 404);
      inputEfectivo = { ...input, grupoId: alumno.grupoId };
    } else if (input.grupoId) {
      const grupo = await db.grupo.findFirst({
        where: { id: input.grupoId },
        select: { activo: true },
      });
      if (!grupo) throw httpError('El grupo no existe.', 404);
      if (!grupo.activo) throw httpError('El grupo está inactivo.', 400);
    }

    if (inputEfectivo.jugadorId) {
      inputEfectivo = await this.aplicarMesAdeudoMasAntiguo(inputEfectivo, user);
    }

    const sedeId = await this.resolverSedeId(inputEfectivo, user);
    const categoriaDesdeClave = await this.resolverCategoriaDesdeClave(
      inputEfectivo.tipo,
      inputEfectivo.clave
    );
    const fecha = normalizarFechaPagoRegistro(inputEfectivo.fecha);
    const categoria = inferirCategoria(
      inputEfectivo.tipo,
      inputEfectivo.concepto,
      inputEfectivo.categoria,
      categoriaDesdeClave
    );
    const tipoPrisma = mapTipoFrontendToPrisma(inputEfectivo.tipo) as TipoMovimientoFinanciero;
    const metodoPago = inputEfectivo.metodoPago ?? 'EFECTIVO';
    const conciliado = conciliadoDesdeMetodo(metodoPago);

    const registradoPorLabel =
      inputEfectivo.registradoPorLabel ??
      (await db.usuario.findUnique({ where: { id: user.id }, select: { nombre: true } }))?.nombre ??
      'Usuario del sistema';

    let alumnoInfo: { id: string; nombre: string; apellido: string; padreTutor: string | null } | undefined;
    if (inputEfectivo.jugadorId) {
      const alumno = await db.alumno.findUnique({
        where: { id: inputEfectivo.jugadorId },
        select: { id: true, nombre: true, apellido: true, padreTutor: true },
      });
      if (alumno) alumnoInfo = alumno;
    }

    const montoDesc =
      inputEfectivo.tipo === 'descuento'
        ? Number(inputEfectivo.monto)
        : Number(inputEfectivo.montoDescuento ?? 0);
    const esCajero = user.rol === Rol.CAJERO;
    const tipoJustificacion = inputEfectivo.tipoJustificacion;
    const comentariosJustificacion = (inputEfectivo.comentariosJustificacion ?? '').trim();
    if (montoDesc > 0.009 && esCajero) {
      if (!esTipoJustificacionCobro(tipoJustificacion)) {
        throw httpError(
          'Selecciona si el descuento es por lesión, permiso o ingreso tardío.',
          400
        );
      }
      if (comentariosJustificacion.length < 3) {
        throw httpError('Indica los comentarios de la justificación del descuento.', 400);
      }
    }
    const exigeLlaveDescuento =
      montoDesc > 0.009 &&
      !esCajero &&
      (inputEfectivo.requiereAutorizacionDescuento === true ||
        esInscripcionTardiaAcademia(fecha));
    const puedeGenerarLlaves = (user.permisos ?? []).includes(Permiso.CLAVES_GENERAR);

    const resultado = await db.$transaction(async (tx) => {
      if (exigeLlaveDescuento && !puedeGenerarLlaves) {
        const clave = (inputEfectivo.claveAutorizacion ?? '').trim();
        if (!clave) {
          throw httpError(
            'Se requiere una llave de autorización del administrador o coordinador para aplicar el descuento por inscripción tardía.',
            403
          );
        }
        await new ClavesAutorizacionService().verificarYConsumir(
          tx,
          clave,
          user.id,
          'DESCUENTO_COBRO'
        );
      } else if (exigeLlaveDescuento && (inputEfectivo.claveAutorizacion ?? '').trim()) {
        // Admin/coord puede enviar llave opcionalmente; si la manda, se consume.
        await new ClavesAutorizacionService().verificarYConsumir(
          tx,
          (inputEfectivo.claveAutorizacion ?? '').trim(),
          user.id,
          'DESCUENTO_COBRO'
        );
      }

      let abonoGrupo: Awaited<ReturnType<typeof registrarAbonoGrupoEnTx>> | null = null;
      let grupoDeuda: Awaited<ReturnType<typeof obtenerGrupoCobroActivo>> | null = null;

      if (inputEfectivo.grupoCobroId) {
        if (!inputEfectivo.jugadorId) {
          throw httpError('jugadorId es obligatorio al cobrar una deuda de academia.', 400);
        }
        grupoDeuda = await obtenerGrupoCobroActivo(tx, inputEfectivo.grupoCobroId);
        if (grupoDeuda.origen !== 'ACADEMIA') {
          throw httpError('La deuda no corresponde a academia.', 400);
        }
        if (grupoDeuda.alumnoId !== inputEfectivo.jugadorId) {
          throw httpError('La deuda no pertenece al alumno indicado.', 400);
        }
        const descPago = money(inputEfectivo.montoDescuento ?? 0);
        if (
          descPago > 0.009 &&
          Math.abs(descPago - money(grupoDeuda.montoDescuento)) > 0.009 &&
          money(grupoDeuda.montoPagado) <= 0.009
        ) {
          grupoDeuda = await aplicarDescuentoGrupoEnTx(tx, grupoDeuda.id, {
            montoDescuento: descPago,
            motivoDescuento:
              inputEfectivo.motivoDescuento ?? grupoDeuda.motivoDescuento,
          });
        }
        abonoGrupo = await registrarAbonoGrupoEnTx(tx, grupoDeuda, inputEfectivo.monto);
        grupoDeuda = abonoGrupo.grupo;
      }

      const createData: Prisma.MovimientoFinancieroUncheckedCreateInput = {
        tipo: tipoPrisma,
        categoria,
        concepto: inputEfectivo.concepto,
        monto: inputEfectivo.monto,
        fecha,
        metodoPago,
        conciliado,
        sedeId,
        registradoPor: user.id,
      };

      if (inputEfectivo.clave !== undefined) {
        createData.clave = inputEfectivo.clave.toUpperCase().trim();
      }
      if (inputEfectivo.nombre !== undefined) createData.nombre = inputEfectivo.nombre;
      if (inputEfectivo.recibo !== undefined) createData.recibo = inputEfectivo.recibo;
      if (inputEfectivo.responsable !== undefined) createData.responsable = inputEfectivo.responsable;
      if (inputEfectivo.grupoId !== undefined) createData.grupoId = inputEfectivo.grupoId;
      if (inputEfectivo.jugadorId !== undefined) createData.jugadorId = inputEfectivo.jugadorId;

      const nuevo = await tx.movimientoFinanciero.create({
        data: createData,
        select: movimientoSelect,
      });

      let pagoId: string | undefined;
      if (inputEfectivo.jugadorId && inputEfectivo.grupoId) {
        const descuentoInput = Math.max(0, inputEfectivo.montoDescuento ?? 0);
        const montoDescuentoCobro = abonoGrupo
          ? Math.max(abonoGrupo.montoDescuentoEnPago, descuentoInput)
          : descuentoInput;
        const pago = await this.syncPagoJugador(
          tx,
          inputEfectivo,
          user.id,
          metodoPago,
          conciliado,
          nuevo.id,
          fecha,
          {
            montoDescuentoCobro,
            grupoCobroId: grupoDeuda?.id ?? null,
            numeroAbono: abonoGrupo?.numeroAbono ?? null,
            ...(grupoDeuda?.conceptoAcademia
              ? { conceptoAcademia: grupoDeuda.conceptoAcademia }
              : {}),
            // Preferir el mes elegido en el cobro; solo usar el del GrupoCobro si no vino.
            ...(() => {
              const mes =
                inputEfectivo.mesAplicado?.trim() ||
                grupoDeuda?.mesAplicado?.trim() ||
                null;
              return mes ? { mesAplicado: mes } : {};
            })(),
          }
        );
        pagoId = pago.id;
      }

      let nota;
      let montoDescNota = 0;
      if (esTipoMovimientoConNota(inputEfectivo.tipo)) {
        const descuentoInputNota = Math.max(0, inputEfectivo.montoDescuento ?? 0);
        const montoDescuentoCobro = abonoGrupo
          ? Math.max(abonoGrupo.montoDescuentoEnPago, descuentoInputNota)
          : descuentoInputNota;
        montoDescNota = montoDescuentoCobro;
        const conceptoDetalle =
          montoDescuentoCobro > 0
            ? construirConceptoDetalleNota({
                motivoDescuento:
                  grupoDeuda?.motivoDescuento ?? inputEfectivo.motivoDescuento ?? null,
                montoDescuento: montoDescuentoCobro,
              })
            : undefined;
        nota = await crearNotaDesdeMovimientoAcademia(tx, nuevo, user.id, {
          ...(pagoId ? { pagoId } : {}),
          ...(alumnoInfo ? { alumno: alumnoInfo } : {}),
          ...(montoDescuentoCobro > 0
            ? {
                montoDescuento: montoDescuentoCobro,
                montoNeto: inputEfectivo.monto,
                ...(conceptoDetalle !== undefined ? { conceptoDetalle } : {}),
              }
            : {}),
          ...(grupoDeuda
            ? {
                concepto: grupoDeuda.conceptoTexto ?? inputEfectivo.concepto,
                grupoCobroId: grupoDeuda.id,
                numeroAbono: abonoGrupo?.numeroAbono ?? null,
              }
            : {}),
        });
      } else if (inputEfectivo.tipo === 'descuento' && alumnoInfo) {
        const montoDescuento = Number(nuevo.monto);
        montoDescNota = montoDescuento;
        const conceptoDetalle = construirConceptoDetalleNota({
          motivoDescuento: nuevo.concepto,
          montoDescuento,
        });
        nota = await crearNotaDesdeMovimientoAcademia(tx, nuevo, user.id, {
          ...(pagoId ? { pagoId } : {}),
          alumno: alumnoInfo,
          montoDescuento,
          montoNeto: 0,
          concepto: 'Descuento',
          ...(conceptoDetalle !== undefined ? { conceptoDetalle } : {}),
        });
      } else if (esTipoMovimientoConNotaEgreso(inputEfectivo.tipo)) {
        const conceptoDetalleEgreso = inputEfectivo.conceptoDetalle?.trim() || undefined;
        nota = await crearNotaDesdeMovimientoEgreso(
          tx,
          {
            id: nuevo.id,
            sedeId: nuevo.sedeId,
            concepto: nuevo.concepto,
            monto: nuevo.monto,
            fecha: nuevo.fecha,
            metodoPago: nuevo.metodoPago,
            nombre: nuevo.nombre,
            responsable: inputEfectivo.responsable ?? null,
            clave: nuevo.clave,
            categoria: nuevo.categoria,
            jugadorId: nuevo.jugadorId,
          },
          user.id,
          {
            origen: inputEfectivo.origen ?? 'ACADEMIA',
            ...(alumnoInfo ? { alumnoId: alumnoInfo.id } : {}),
            ...(inputEfectivo.concepto ? { conceptoAgregado: inputEfectivo.concepto } : {}),
            ...(conceptoDetalleEgreso ? { conceptoDetalle: conceptoDetalleEgreso } : {}),
          }
        );
      }

      if (
        nota &&
        montoDescNota > 0.009 &&
        esTipoJustificacionCobro(tipoJustificacion) &&
        comentariosJustificacion.length >= 3 &&
        (esCajero || user.rol === Rol.ADMIN || user.rol === Rol.COORDINADOR)
      ) {
        await crearVerificacionDescuentoEnTx(tx, {
          estado: esCajero ? 'PENDIENTE' : 'AUTORIZADO',
          tipoJustificacion,
          comentarios: comentariosJustificacion,
          montoDescuento: montoDescNota,
          alumnoId: inputEfectivo.jugadorId ?? null,
          notaPagoId: nota.id,
          movimientoId: nuevo.id,
          sedeId,
          solicitadoPor: user.id,
          autorizadoPor: esCajero ? null : user.id,
        });
        const fresh = await recargarNotaPagoEnTx(tx, nota.id);
        if (fresh) nota = fresh;
      }

      return { movimiento: nuevo, nota };
    });

    const { movimiento, nota } = resultado;

    if (
      inputEfectivo.jugadorId &&
      (inputEfectivo.tipo === 'mensualidad' ||
        inputEfectivo.tipo === 'pago' ||
        inputEfectivo.tipo === 'ingreso')
    ) {
      await sincronizarEstatusAdeudoAlumno(inputEfectivo.jugadorId);
      await promoverAlumnoPruebaSiPagosFrecuentes(inputEfectivo.jugadorId);
    }

    const response = this.formatMovimientoDb(
      movimiento,
      registradoPorLabel,
      nota ? serializarNotaPago(nota) : null
    );
    return response;
  }

  private async syncPagoJugador(
    tx: Prisma.TransactionClient,
    input: RegistrarMovimientoInput,
    userId: string,
    metodoPago: 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA',
    conciliado: boolean,
    movimientoId: string,
    fechaPago: Date,
    opts?: {
      montoDescuentoCobro?: number;
      grupoCobroId?: string | null;
      numeroAbono?: number | null;
      conceptoAcademia?: 'MENSUALIDAD' | 'INSCRIPCION' | 'UNIFORME' | 'SANCION' | 'OTRO';
      mesAplicado?: string | null;
    }
  ) {
    const esDescuento = input.tipo === 'descuento';
    const montoDescuentoCobro = esDescuento
      ? input.monto
      : (opts?.montoDescuentoCobro ?? Math.max(0, input.montoDescuento ?? 0));
    const conceptoEnum =
      opts?.conceptoAcademia ??
      (input.tipo === 'mensualidad'
        ? 'MENSUALIDAD'
        : input.tipo === 'inscripcion'
          ? 'INSCRIPCION'
          : mapConceptoEnum(input.concepto));
    const mesAplicado =
      (input.mesAplicado ? input.mesAplicado : undefined) ??
      opts?.mesAplicado ??
      mesDesdeTextoConcepto(input.concepto) ??
      undefined;

    return tx.pago.create({
      data: {
        alumnoId: input.jugadorId!,
        monto: esDescuento ? 0 : input.monto,
        metodoPago,
        concepto: esDescuento ? 'OTRO' : conceptoEnum,
        descuentoAplicado: esDescuento || montoDescuentoCobro > 0,
        montoDescuento: montoDescuentoCobro,
        motivoDescuento: esDescuento
          ? input.concepto
          : montoDescuentoCobro > 0
            ? (input.motivoDescuento ?? null)
            : null,
        registradoPor: userId,
        fechaPago,
        conciliado,
        movimientoId,
        ...(mesAplicado ? { mesAplicado } : {}),
        ...(opts?.grupoCobroId ? { grupoCobroId: opts.grupoCobroId } : {}),
        ...(opts?.numeroAbono != null ? { numeroAbono: opts.numeroAbono } : {}),
      },
    });
  }
}
