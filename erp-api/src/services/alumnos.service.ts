import { AccionCatalogo, EntidadCatalogo, type Prisma } from '@prisma/client';
import { requiereSedeAsignada, tieneAccesoMultiSede, Rol } from '../constants/roles.js';
import db from '../config/database.js';
import type { CreateAlumnoBody, UpdateAlumnoBody } from '../schema/alumno.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';
import { normalizeOptionalText, omitEmptyFields } from '../utils/omit-empty.js';
import { parseAlumnosExcelBuffer } from '../utils/parseAlumnosExcel.js';
import { extraerImagenesPorFila } from '../utils/extractExcelImagenes.js';
import {
  deleteFotoFile,
  fotoPublicPath,
  guardarFotoAlumnoBuffer,
} from '../middleware/uploadFotoAlumno.middleware.js';
import { sincronizarEstatusAdeudoAlumno } from './adeudos-sync.service.js';
import {
  asegurarDeudaLigaLocalAlumno,
  cancelarDeudasLigaLocalSinPago,
} from './deuda-liga-local.service.js';
import { generarNumeroClienteUnico as generarNumeroClienteUnicoGlobal } from '../utils/generar-numero-cliente.js';
import { isoMes } from '../utils/adeudos-alumno.js';
import { resetJustificacionesVencidas } from '../utils/justificacion-alumno.js';
import {
  adjuntarBaja,
  listarHistorialActivoCatalogo,
  registrarBajaCatalogo,
} from './registro-baja-catalogo.service.js';
import {
  marcarDeudaBajaReactivada,
  registrarHistorialDeudaBaja,
} from './historial-deuda-baja.service.js';

type CreateAlumnoInput = Omit<CreateAlumnoBody, 'padreTutor' | 'telefono'> & {
  padreTutor?: string | undefined;
  telefono?: string | undefined;
  esPrueba?: boolean | undefined;
  numeroCliente?: string | undefined;
};
type UpdateAlumnoInput = UpdateAlumnoBody;

const alumnoSelect = {
  id: true,
  numero: true,
  numeroCliente: true,
  numeroUsuario: true,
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
  activo: true,
  fechaActivacion: true,
  fechaDesactivacion: true,
  estatusPago: true,
  estatusInscripcion: true,
  justificacion: true,
  justificacionVigenteMes: true,
  ingresoTardio: true,
  ligaLocalPerdonada: true,
  grupoId: true,
  createdAt: true,
  updatedAt: true,
  grupo: {
    select: {
      id: true,
      nombre: true,
      sedeId: true,
      sede: { select: { id: true, nombre: true } },
    },
  },
  justificacionesPago: {
    orderBy: { createdAt: 'desc' as const },
    take: 1,
    select: {
      id: true,
      mes: true,
      tipo: true,
      comentarios: true,
      porcentajeDescuento: true,
      monto: true,
      createdAt: true,
      usuario: { select: { id: true, nombre: true } },
    },
  },
  verificacionesDescuento: {
    orderBy: { createdAt: 'desc' as const },
    take: 1,
    select: {
      id: true,
      tipoJustificacion: true,
      comentarios: true,
      montoDescuento: true,
      createdAt: true,
      solicitante: { select: { nombre: true } },
    },
  },
} satisfies Prisma.AlumnoSelect;

type AlumnoDb = Prisma.AlumnoGetPayload<{ select: typeof alumnoSelect }>;

type AlumnoSerializado = Record<string, unknown> & { id: string };

function serializarAlumno(alumno: AlumnoDb): AlumnoSerializado {
  const ultima = alumno.justificacionesPago?.[0];
  const verificacion = alumno.verificacionesDescuento?.[0];
  const { justificacionesPago: _jp, verificacionesDescuento: _vd, ...rest } = alumno;
  const base = omitEmptyFields(rest as unknown as Record<string, unknown>) as AlumnoSerializado;
  base.justificacion = alumno.justificacion ?? 'NO_APLICA';
  base.ingresoTardio = alumno.ingresoTardio === true;
  base.ligaLocalPerdonada = alumno.ligaLocalPerdonada === true;
  if (alumno.fechaNac instanceof Date && !Number.isNaN(alumno.fechaNac.getTime())) {
    base.fechaNac = alumno.fechaNac.toISOString().slice(0, 10);
  }
  if (alumno.justificacionVigenteMes) {
    base.justificacionVigenteMes = alumno.justificacionVigenteMes;
  }
  const pagoMasReciente =
    ultima &&
    (!verificacion || ultima.createdAt.getTime() >= verificacion.createdAt.getTime());
  if (pagoMasReciente && ultima) {
    base.ultimaJustificacionPago = {
      id: ultima.id,
      mes: ultima.mes,
      tipo: ultima.tipo,
      comentarios: ultima.comentarios,
      porcentajeDescuento: ultima.porcentajeDescuento,
      monto: Number(ultima.monto),
      justificadoPor: ultima.usuario?.nombre ?? null,
      justificadoEn: ultima.createdAt.toISOString(),
    };
  } else if (verificacion) {
    base.ultimaJustificacionPago = {
      id: verificacion.id,
      mes: verificacion.createdAt.toISOString().slice(0, 7),
      tipo: verificacion.tipoJustificacion,
      comentarios: verificacion.comentarios,
      monto: Number(verificacion.montoDescuento),
      justificadoPor: verificacion.solicitante?.nombre ?? null,
      justificadoEn: verificacion.createdAt.toISOString(),
    };
  }
  return base;
}

function serializarAlumnos(alumnos: AlumnoDb[]): AlumnoSerializado[] {
  return alumnos.map(serializarAlumno);
}

function nombreAlumno(alumno: { nombre: string; apellido: string }): string {
  return `${alumno.nombre} ${alumno.apellido}`.trim();
}

async function conBaja(alumno: AlumnoSerializado) {
  const [marcado] = await adjuntarBaja(EntidadCatalogo.ALUMNO, [alumno]);
  return marcado ?? { ...alumno, bajaRegistro: null };
}

function applyOptionalText(
  target: Record<string, unknown>,
  key: string,
  value: string | undefined
): void {
  const normalized = normalizeOptionalText(value);
  if (normalized !== undefined) target[key] = normalized;
}

export class AlumnosService {
  private async getGrupoActivo(grupoId: string) {
    const grupo = await db.grupo.findFirst({
      where: { id: grupoId, activo: true },
      select: { id: true, sedeId: true, nombre: true },
    });

    if (!grupo) {
      throw httpError('El grupo seleccionado no existe o está inactivo.', 404);
    }

    return grupo;
  }

  private assertAccesoGrupo(user: AuthUser, sedeIdGrupo: string): void {
    if (tieneAccesoMultiSede(user.rol)) return;

    if (requiereSedeAsignada(user.rol)) {
      if (!user.sedeId) {
        throw httpError('El usuario no tiene una sede asignada.', 403);
      }
      if (user.sedeId !== sedeIdGrupo) {
        throw httpError('No puedes gestionar alumnos de otra sede.', 403);
      }
      return;
    }

    throw httpError('No tienes permisos para gestionar alumnos.', 403);
  }

  private buildListWhere(
    user: AuthUser,
    filters: {
      grupoId?: string | undefined;
      sedeId?: string | undefined;
      esPrueba?: boolean | undefined;
      activo?: boolean | undefined;
    }
  ): Prisma.AlumnoWhereInput {
    const where: Prisma.AlumnoWhereInput = {};

    if (filters.grupoId) {
      where.grupoId = filters.grupoId;
    }

    if (filters.esPrueba !== undefined) {
      where.esPrueba = filters.esPrueba;
    }

    if (filters.activo !== undefined) {
      where.activo = filters.activo;
    }

    if (requiereSedeAsignada(user.rol)) {
      if (!user.sedeId) {
        throw httpError('El usuario no tiene una sede asignada.', 403);
      }
      where.grupo = { sedeId: user.sedeId };
    } else if (filters.sedeId) {
      where.grupo = { sedeId: filters.sedeId };
    }

    return where;
  }

  private async assertNumeroDisponible(
    numero: number,
    sedeId: string,
    excludeId?: string
  ): Promise<void> {
    const existente = await db.alumno.findFirst({
      where: {
        numero,
        grupo: { sedeId },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        grupo: { select: { nombre: true } },
      },
    });

    if (existente) {
      throw httpError(
        `El número de lista ${numero} ya está asignado a ${existente.nombre} ${existente.apellido}` +
          ` (${existente.grupo.nombre}) en esta sede.`,
        409
      );
    }
  }

  /** Otra ficha con el mismo nombre en una categoría activa de la sede. */
  private async assertSinOtraFichaActiva(
    alumnoId: string,
    nombre: string,
    apellido: string,
    sedeId: string
  ): Promise<void> {
    const clave = AlumnosService.claveAlumno('_', nombre, apellido);
    const otros = await db.alumno.findMany({
      where: { id: { not: alumnoId }, grupo: { sedeId, activo: true } },
      select: { nombre: true, apellido: true, grupo: { select: { nombre: true } } },
    });
    const choque = otros.find(
      (a) => AlumnosService.claveAlumno('_', a.nombre, a.apellido) === clave
    );
    if (!choque) return;
    const label = `${nombre} ${apellido}`.trim();
    throw httpError(
      `${label} ya está en la categoría ${choque.grupo.nombre}.`,
      409
    );
  }

  /** Evita re-alta del mismo nombre/apellido en la sede (incluye inactivos). */
  private async assertNombreDisponibleEnSede(
    nombre: string,
    apellido: string,
    sedeId: string
  ): Promise<void> {
    const candidatos = await db.alumno.findMany({
      where: { grupo: { sedeId } },
      select: { id: true, nombre: true, apellido: true, activo: true },
    });
    const claveNueva = AlumnosService.claveAlumno('_', nombre, apellido);
    const existente = candidatos.find(
      (a) => AlumnosService.claveAlumno('_', a.nombre, a.apellido) === claveNueva
    );
    if (!existente) return;
    const label = `${existente.nombre} ${existente.apellido}`.trim();
    if (!existente.activo) {
      throw httpError(
        `${label} ya existe pero está de baja. Búscalo en Pagos, edítalo y actívalo desde Catálogos.`,
        409
      );
    }
    throw httpError(
      `${label} ya existe en la sede. Búscalo en Pagos en lugar de registrarlo de nuevo.`,
      409
    );
  }

  /** Genera un número de cliente de 8 dígitos que no exista en BD. */
  private async generarNumeroClienteUnico(intentos = 25): Promise<string> {
    return generarNumeroClienteUnicoGlobal(intentos);
  }

  /** Siguiente número de usuario de la sede. El incremento es atómico. */
  private async asignarNumeroUsuario(sedeId: string): Promise<number> {
    const sede = await db.sede.update({
      where: { id: sedeId },
      data: { ultimoNumeroUsuario: { increment: 1 } },
      select: { ultimoNumeroUsuario: true },
    });
    return sede.ultimoNumeroUsuario;
  }

  private async getAlumnoConAcceso(id: string, user: AuthUser) {
    const alumno = await db.alumno.findUnique({
      where: { id },
      select: alumnoSelect,
    });

    if (!alumno) {
      throw httpError('Alumno no encontrado.', 404);
    }

    this.assertAccesoGrupo(user, alumno.grupo.sedeId);
    return alumno;
  }

  async listar(
    user: AuthUser,
    filters: {
      grupoId?: string | undefined;
      sedeId?: string | undefined;
      esPrueba?: boolean | undefined;
      activo?: boolean | undefined;
    } = {}
  ) {
    const sedeIds = new Set<string>();
    if (filters.sedeId) sedeIds.add(filters.sedeId);
    if (filters.grupoId) {
      const grupo = await db.grupo.findFirst({
        where: { id: filters.grupoId },
        select: { sedeId: true },
      });
      if (!grupo) throw httpError('El grupo seleccionado no existe.', 404);
      this.assertAccesoGrupo(user, grupo.sedeId);
      sedeIds.add(grupo.sedeId);
    }

    if (requiereSedeAsignada(user.rol) && filters.sedeId && filters.sedeId !== user.sedeId) {
      throw httpError('No puedes consultar alumnos de otra sede.', 403);
    }
    if (requiereSedeAsignada(user.rol) && user.sedeId) sedeIds.add(user.sedeId);

    const where = this.buildListWhere(user, filters);
    const ids = (
      await db.alumno.findMany({ where, select: { id: true } })
    ).map((a) => a.id);
    if (ids.length > 0) {
      await resetJustificacionesVencidas(ids);
    }

    const filas = await db.alumno.findMany({
      where,
      select: alumnoSelect,
      orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
    });
    if (sedeIds.size === 0) {
      for (const fila of filas) sedeIds.add(fila.grupo.sedeId);
    }
    const ocultos = await this.idsCopiasEnGrupoInactivo([...sedeIds]);
    const visibles = ocultos.size === 0 ? filas : filas.filter((fila) => !ocultos.has(fila.id));

    return adjuntarBaja(EntidadCatalogo.ALUMNO, serializarAlumnos(visibles));
  }

  /**
   * Misma persona (nombre y apellido en la sede) registrada también en un grupo
   * activo: la copia del grupo inactivo no se lista. Quien solo existe en un
   * grupo inactivo sigue visible.
   */
  private async idsCopiasEnGrupoInactivo(sedeIds: string[]): Promise<Set<string>> {
    if (sedeIds.length === 0) return new Set();
    const rows = await db.alumno.findMany({
      where: { grupo: { sedeId: { in: sedeIds } } },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        grupo: { select: { sedeId: true, activo: true } },
      },
    });
    const porPersona = new Map<string, typeof rows>();
    for (const row of rows) {
      const clave = `${row.grupo.sedeId}::${AlumnosService.claveAlumno('_', row.nombre, row.apellido)}`;
      const lista = porPersona.get(clave) ?? [];
      lista.push(row);
      porPersona.set(clave, lista);
    }
    const ocultos = new Set<string>();
    for (const lista of porPersona.values()) {
      if (lista.length < 2) continue;
      if (!lista.some((row) => row.grupo.activo)) continue;
      for (const row of lista) {
        if (!row.grupo.activo) ocultos.add(row.id);
      }
    }
    return ocultos;
  }

  async obtenerPorId(id: string, user: AuthUser) {
    await resetJustificacionesVencidas([id]);
    return conBaja(serializarAlumno(await this.getAlumnoConAcceso(id, user)));
  }

  async crear(data: CreateAlumnoInput, user: AuthUser) {
    if (!data.esPrueba) {
      if (!data.padreTutor?.trim()) throw httpError('El tutor es obligatorio.', 400);
      if (!data.telefono?.trim()) {
        throw httpError('El teléfono del tutor es obligatorio.', 400);
      }
    }

    const grupo = await this.getGrupoActivo(data.grupoId);
    this.assertAccesoGrupo(user, grupo.sedeId);

    await this.assertNombreDisponibleEnSede(data.nombre, data.apellido, grupo.sedeId);

    const createData: Prisma.AlumnoUncheckedCreateInput = {
      nombre: data.nombre,
      apellido: data.apellido,
      grupoId: data.grupoId,
      numeroCliente: data.numeroCliente ?? (await this.generarNumeroClienteUnico()),
      numeroUsuario: await this.asignarNumeroUsuario(grupo.sedeId),
      activo: true,
      fechaActivacion: new Date(),
    };

    if (data.fechaNac !== undefined) createData.fechaNac = data.fechaNac;
    if (data.numero !== undefined) {
      await this.assertNumeroDisponible(data.numero, grupo.sedeId);
      createData.numero = data.numero;
    }
    if (data.tipoMiembro !== undefined) createData.tipoMiembro = data.tipoMiembro;
    applyOptionalText(createData, 'padreTutor', data.padreTutor);
    applyOptionalText(createData, 'padreTutorEmail', data.padreTutorEmail);
    applyOptionalText(createData, 'padreTutor2', data.padreTutor2);
    applyOptionalText(createData, 'padreTutor2Telefono', data.padreTutor2Telefono);
    applyOptionalText(createData, 'padreTutor2Email', data.padreTutor2Email);
    applyOptionalText(createData, 'telefono', data.telefono);
    applyOptionalText(createData, 'clasificacionEP', data.clasificacionEP);
    applyOptionalText(createData, 'fotoUrl', data.fotoUrl);
    const esPrueba = data.esPrueba === true;
    createData.esPrueba = esPrueba;
    if (data.estatusPago !== undefined) createData.estatusPago = data.estatusPago;
    if (data.estatusInscripcion !== undefined) {
      createData.estatusInscripcion = data.estatusInscripcion;
    } else if (esPrueba) {
      createData.estatusInscripcion = 'NA';
    } else {
      createData.estatusInscripcion = 'INSCRITO';
    }
    if (data.justificacion !== undefined) {
      createData.justificacion = data.justificacion;
      if (data.justificacion === 'INGRESO_TARDIO') {
        createData.justificacionVigenteMes = null;
        createData.ingresoTardio = true;
      } else {
        createData.justificacionVigenteMes =
          data.justificacion === 'NO_APLICA' ? null : isoMes(new Date());
      }
    }
    if (data.ligaLocalPerdonada !== undefined) {
      createData.ligaLocalPerdonada = data.ligaLocalPerdonada === true;
    }

    const alumno = await db.alumno.create({
      data: createData,
      select: alumnoSelect,
    });

    if (!esPrueba) {
      if (alumno.ligaLocalPerdonada) {
        // Ya marcado perdonado: no generar deuda.
      } else {
        await asegurarDeudaLigaLocalAlumno(alumno.id, user.id);
      }
    }

    // Un alumno nuevo arranca como DEUDOR si su grupo tiene tarifa y aún no
    // registra el pago del mes de alta. Se omite para jugadores de prueba o
    // cuando se fijó un estatus de pago explícito.
    if (!esPrueba && data.estatusPago === undefined) {
      await sincronizarEstatusAdeudoAlumno(alumno.id);
      return serializarAlumno(
        await db.alumno.findUniqueOrThrow({ where: { id: alumno.id }, select: alumnoSelect })
      );
    }

    return serializarAlumno(alumno);
  }

  async actualizar(id: string, data: UpdateAlumnoInput, user: AuthUser) {
    const alumno = await this.getAlumnoConAcceso(id, user);

    let sedeNumeroId = alumno.grupo.sedeId;
    if (data.grupoId) {
      const mismoGrupo = data.grupoId === alumno.grupoId;
      const grupo = mismoGrupo
        ? await db.grupo.findFirst({
            where: { id: data.grupoId },
            select: { id: true, sedeId: true },
          })
        : await this.getGrupoActivo(data.grupoId);
      if (!grupo) throw httpError('El grupo seleccionado no existe.', 404);
      this.assertAccesoGrupo(user, grupo.sedeId);
      sedeNumeroId = grupo.sedeId;
      if (!mismoGrupo) {
        await this.assertSinOtraFichaActiva(
          alumno.id,
          alumno.nombre,
          alumno.apellido,
          grupo.sedeId
        );
      }
    }

    const updateData: Prisma.AlumnoUncheckedUpdateInput = {};

    if (data.numero !== undefined) {
      await this.assertNumeroDisponible(data.numero, sedeNumeroId, id);
      updateData.numero = data.numero;
    }
    if (data.nombre !== undefined) updateData.nombre = data.nombre;
    if (data.apellido !== undefined) updateData.apellido = data.apellido;
    if (data.fechaNac !== undefined) updateData.fechaNac = data.fechaNac;
    if (data.tipoMiembro !== undefined) updateData.tipoMiembro = data.tipoMiembro;
    applyOptionalText(updateData, 'padreTutor', data.padreTutor);
    applyOptionalText(updateData, 'padreTutorEmail', data.padreTutorEmail);
    applyOptionalText(updateData, 'padreTutor2', data.padreTutor2);
    applyOptionalText(updateData, 'padreTutor2Telefono', data.padreTutor2Telefono);
    applyOptionalText(updateData, 'padreTutor2Email', data.padreTutor2Email);
    applyOptionalText(updateData, 'telefono', data.telefono);
    applyOptionalText(updateData, 'clasificacionEP', data.clasificacionEP);
    applyOptionalText(updateData, 'fotoUrl', data.fotoUrl);
    if (data.grupoId !== undefined) updateData.grupoId = data.grupoId;
    if (data.grupoId && sedeNumeroId !== alumno.grupo.sedeId) {
      updateData.numeroUsuario = await this.asignarNumeroUsuario(sedeNumeroId);
    }
    if (data.estatusPago !== undefined) updateData.estatusPago = data.estatusPago;
    if (data.estatusInscripcion !== undefined) updateData.estatusInscripcion = data.estatusInscripcion;
    if (data.esPrueba !== undefined) {
      updateData.esPrueba = data.esPrueba;
      if (data.esPrueba === false && data.estatusInscripcion === undefined) {
        updateData.estatusInscripcion = 'INSCRITO';
      }
    }
    if (data.justificacion !== undefined) {
      updateData.justificacion = data.justificacion;
      if (data.justificacion === 'INGRESO_TARDIO') {
        updateData.justificacionVigenteMes = null;
        updateData.ingresoTardio = true;
      } else {
        updateData.justificacionVigenteMes =
          data.justificacion === 'NO_APLICA' ? null : isoMes(new Date());
      }
    }
    const cambiaPerdonLiga =
      data.ligaLocalPerdonada !== undefined &&
      data.ligaLocalPerdonada !== alumno.ligaLocalPerdonada;
    if (data.ligaLocalPerdonada !== undefined) {
      updateData.ligaLocalPerdonada = data.ligaLocalPerdonada === true;
    }

    const actualizado = await db.alumno.update({
      where: { id },
      data: updateData,
      select: alumnoSelect,
    });

    if (cambiaPerdonLiga) {
      if (actualizado.ligaLocalPerdonada) {
        await cancelarDeudasLigaLocalSinPago(actualizado.id);
        await sincronizarEstatusAdeudoAlumno(actualizado.id);
      } else {
        await asegurarDeudaLigaLocalAlumno(actualizado.id, user.id);
      }
      return serializarAlumno(
        await db.alumno.findUniqueOrThrow({ where: { id }, select: alumnoSelect })
      );
    }

    const pasaAInscrito =
      (data.esPrueba === false && alumno.esPrueba) ||
      (data.estatusInscripcion === 'INSCRITO' && alumno.estatusInscripcion !== 'INSCRITO');
    if (pasaAInscrito || (data.esPrueba === false && !actualizado.esPrueba)) {
      await asegurarDeudaLigaLocalAlumno(actualizado.id, user.id);
    }

    return serializarAlumno(actualizado);
  }

  async eliminar(id: string, user: AuthUser) {
    const alumno = await this.getAlumnoConAcceso(id, user);

    const actualizado = await db.alumno.update({
      where: { id },
      data: {
        estatusPago: 'INACTIVO',
        activo: false,
        fechaDesactivacion: new Date(),
      },
      select: alumnoSelect,
    });
    const bajaRegistro = await registrarBajaCatalogo({
      entidad: EntidadCatalogo.ALUMNO,
      entidadId: id,
      accion: AccionCatalogo.BAJA,
      nombre: nombreAlumno(alumno),
      realizadoPor: user.id,
    });
    return { ...serializarAlumno(actualizado), bajaRegistro };
  }

  /**
   * Activa o inactiva un alumno/jugador, registra fecha y deja historial
   * (ACTIVACION / BAJA) con comentarios. Al desactivar, comentarios es obligatorio.
   */
  async setActivo(
    id: string,
    activo: boolean,
    user: AuthUser,
    comentarios?: string | null
  ) {
    const alumno = await this.getAlumnoConAcceso(id, user);

    if (!activo && user.rol === Rol.CAJERO) {
      throw httpError('El cajero no puede desactivar jugadores.', 403);
    }

    if (alumno.activo === activo) {
      return conBaja(serializarAlumno(alumno));
    }

    const comentarioTrim =
      comentarios != null && String(comentarios).trim()
        ? String(comentarios).trim()
        : '';
    if (!activo && !comentarioTrim) {
      throw httpError('Indica el motivo de la desactivación.', 400);
    }

    const ahora = new Date();
    const deudaBajaRegistrada = !activo
      ? await registrarHistorialDeudaBaja({
          alumnoId: id,
          sedeId: alumno.grupo.sedeId,
          motivo: comentarioTrim,
          user,
        })
      : null;
    const actualizado = await db.alumno.update({
      where: { id },
      data: activo
        ? { activo: true, fechaActivacion: ahora, fechaDesactivacion: null }
        : { activo: false, fechaDesactivacion: ahora },
      select: alumnoSelect,
    });
    if (activo) await marcarDeudaBajaReactivada(id, ahora);
    const serializado = serializarAlumno(actualizado);
    const registro = await registrarBajaCatalogo({
      entidad: EntidadCatalogo.ALUMNO,
      entidadId: id,
      accion: activo ? AccionCatalogo.ACTIVACION : AccionCatalogo.BAJA,
      nombre: nombreAlumno(alumno),
      realizadoPor: user.id,
      comentarios: comentarioTrim || null,
    });
    return {
      ...serializado,
      bajaRegistro: activo ? null : registro,
      deudaBajaRegistrada,
    };
  }

  /** Historial de activaciones / desactivaciones / comentarios del alumno. */
  async listarHistorialActivo(id: string, user: AuthUser) {
    await this.getAlumnoConAcceso(id, user);
    return listarHistorialActivoCatalogo(EntidadCatalogo.ALUMNO, id);
  }

  /** Registra un jugador de academia de clase muestra (prueba). */
  async crearPrueba(data: CreateAlumnoInput, user: AuthUser) {
    return this.crear({ ...data, esPrueba: true }, user);
  }

  /** Lista los jugadores de clase muestra (prueba) por sede/grupo. */
  async listarPrueba(
    user: AuthUser,
    filters: { grupoId?: string | undefined; sedeId?: string | undefined; activo?: boolean | undefined } = {}
  ) {
    return this.listar(user, { ...filters, esPrueba: true });
  }

  private async getAlumnoPruebaConAcceso(id: string, user: AuthUser) {
    const alumno = await this.getAlumnoConAcceso(id, user);
    if (!alumno.esPrueba) {
      throw httpError('El jugador no es de clase muestra (prueba).', 400);
    }
    return alumno;
  }

  /** Da de baja un jugador de prueba (estatus de inscripción = BAJA). */
  async darDeBajaPrueba(id: string, user: AuthUser) {
    const alumno = await this.getAlumnoPruebaConAcceso(id, user);

    const actualizado = await db.alumno.update({
      where: { id },
      data: { estatusInscripcion: 'BAJA' },
      select: alumnoSelect,
    });
    const bajaRegistro = await registrarBajaCatalogo({
      entidad: EntidadCatalogo.ALUMNO,
      entidadId: id,
      accion: AccionCatalogo.BAJA,
      nombre: nombreAlumno(alumno),
      realizadoPor: user.id,
    });
    return { ...serializarAlumno(actualizado), bajaRegistro };
  }

  /** Da de baja un jugador de prueba. El registro se conserva. */
  async eliminarPrueba(id: string, user: AuthUser) {
    await this.getAlumnoPruebaConAcceso(id, user);
    return this.setActivo(id, false, user, 'Baja de jugador de clase muestra (prueba).');
  }

  async subirFoto(id: string, filename: string, user: AuthUser) {
    await this.getAlumnoConAcceso(id, user);

    const anterior = await db.alumno.findUnique({
      where: { id },
      select: { fotoUrl: true },
    });

    const fotoUrl = fotoPublicPath(filename);
    if (anterior?.fotoUrl && anterior.fotoUrl !== fotoUrl) {
      await deleteFotoFile(anterior.fotoUrl);
    }

    return serializarAlumno(
      await db.alumno.update({
        where: { id },
        data: { fotoUrl },
        select: alumnoSelect,
      })
    );
  }

  async eliminarFoto(id: string, user: AuthUser) {
    await this.getAlumnoConAcceso(id, user);

    const anterior = await db.alumno.findUnique({
      where: { id },
      select: { fotoUrl: true },
    });

    if (anterior?.fotoUrl) {
      await deleteFotoFile(anterior.fotoUrl);
    }

    return serializarAlumno(
      await db.alumno.update({
        where: { id },
        data: { fotoUrl: null },
        select: alumnoSelect,
      })
    );
  }

  private static normalizarNombreGrupo(value: string): string {
    return value
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/\s+/g, ' ');
  }

  /** Carga los grupos activos accesibles y los indexa por nombre normalizado. */
  private async cargarGruposPorNombre(
    user: AuthUser,
    defaultGrupoId?: string
  ): Promise<Map<string, { id: string; ambiguo: boolean }>> {
    const where: Prisma.GrupoWhereInput = { activo: true };

    if (requiereSedeAsignada(user.rol)) {
      if (!user.sedeId) throw httpError('El usuario no tiene una sede asignada.', 403);
      where.sedeId = user.sedeId;
    } else if (defaultGrupoId) {
      // Para roles multi-sede, acotar la búsqueda por nombre a la sede del grupo indicado.
      const grupoBase = await db.grupo.findUnique({
        where: { id: defaultGrupoId },
        select: { sedeId: true },
      });
      if (grupoBase) where.sedeId = grupoBase.sedeId;
    }

    const grupos = await db.grupo.findMany({
      where,
      select: { id: true, nombre: true },
    });

    const mapa = new Map<string, { id: string; ambiguo: boolean }>();
    for (const grupo of grupos) {
      const key = AlumnosService.normalizarNombreGrupo(grupo.nombre);
      const existente = mapa.get(key);
      if (existente) existente.ambiguo = true;
      else mapa.set(key, { id: grupo.id, ambiguo: false });
    }
    return mapa;
  }

  /** Resuelve el grupoId final de una fila: por id explícito, por nombre o por defecto. */
  private resolverGrupoId(
    fila: { grupoId?: string; grupoNombre?: string },
    gruposPorNombre: Map<string, { id: string; ambiguo: boolean }>,
    defaultGrupoId?: string
  ): string {
    if (fila.grupoId) return fila.grupoId;

    if (fila.grupoNombre) {
      const hit = gruposPorNombre.get(AlumnosService.normalizarNombreGrupo(fila.grupoNombre));
      if (!hit) {
        throw httpError(`El grupo "${fila.grupoNombre}" no existe o está inactivo en la sede.`, 400);
      }
      if (hit.ambiguo) {
        throw httpError(
          `El grupo "${fila.grupoNombre}" coincide con varios grupos; especifique el grupo en el formulario.`,
          400
        );
      }
      return hit.id;
    }

    if (defaultGrupoId) return defaultGrupoId;

    throw httpError('No se pudo determinar el grupo de la fila.', 400);
  }

  async importarDesdeExcel(
    buffer: Buffer,
    user: AuthUser,
    defaultGrupoId?: string
  ) {
    const { filas, errores: erroresParseo, fotoColIndex } = parseAlumnosExcelBuffer(
      buffer,
      defaultGrupoId
    );

    if (filas.length === 0 && erroresParseo.length > 0) {
      return {
        insertados: 0,
        fallidos: erroresParseo.length,
        totalFilas: 0,
        errores: erroresParseo,
        alumnos: [] as Awaited<ReturnType<AlumnosService['crear']>>[],
      };
    }

    const insertados: Awaited<ReturnType<AlumnosService['crear']>>[] = [];
    const errores = [...erroresParseo];
    let duplicados = 0;
    let fotosAgregadas = 0;

    // Imágenes incrustadas en el Excel (columna "foto"), indexadas por fila 0-based de la hoja.
    const imagenes = await extraerImagenesPorFila(buffer, fotoColIndex);

    // Mapa de nombre de grupo (categoría) -> grupoId, acotado a la sede accesible.
    const gruposPorNombre = await this.cargarGruposPorNombre(user, defaultGrupoId);

    // 1) Resolver grupo de cada fila y construir la clave de identidad (grupo + nombre completo).
    type FilaResuelta = { fila: typeof filas[number]; grupoId: string; clave: string };
    const resueltas: FilaResuelta[] = [];
    const gruposReferidos = new Set<string>();

    for (const fila of filas) {
      try {
        const grupoId = this.resolverGrupoId(fila, gruposPorNombre, defaultGrupoId);
        resueltas.push({
          fila,
          grupoId,
          clave: AlumnosService.claveAlumno(grupoId, fila.nombre, fila.apellido),
        });
        gruposReferidos.add(grupoId);
      } catch (error) {
        const mensaje = error instanceof Error ? error.message : 'Error al resolver el grupo.';
        errores.push({ fila: fila.fila, mensaje });
      }
    }

    // 2) Precargar alumnos existentes en las sedes involucradas (id + foto).
    //    La unicidad de nombre es por SEDE (no solo por grupo): evita crear
    //    una segunda ficha al mover de categoría / importar a otro grupo.
    const existentesPorClave = new Map<string, { id: string; fotoUrl: string | null }>();
    const numerosUsados = new Set<string>();
    const sedePorGrupo = new Map<string, string>();
    if (gruposReferidos.size > 0) {
      const gruposSede = await db.grupo.findMany({
        where: { id: { in: [...gruposReferidos] } },
        select: { id: true, sedeId: true },
      });
      for (const g of gruposSede) sedePorGrupo.set(g.id, g.sedeId);
    }
    const sedesInvolucradas = [...new Set(sedePorGrupo.values())];
    if (sedesInvolucradas.length > 0) {
      const alumnosBd = await db.alumno.findMany({
        where: { grupo: { sedeId: { in: sedesInvolucradas } } },
        select: {
          id: true,
          nombre: true,
          apellido: true,
          fotoUrl: true,
          grupo: { select: { sedeId: true, nombre: true } },
        },
      });
      for (const a of alumnosBd) {
        existentesPorClave.set(
          AlumnosService.claveAlumno(a.grupo.sedeId, a.nombre, a.apellido),
          { id: a.id, fotoUrl: a.fotoUrl }
        );
      }
    }

    const numerosEnArchivo = [
      ...new Set(resueltas.map(({ fila }) => fila.numero).filter((n): n is number => n !== undefined)),
    ];
    if (numerosEnArchivo.length > 0 && sedePorGrupo.size > 0) {
      const conNumero = await db.alumno.findMany({
        where: {
          numero: { in: numerosEnArchivo },
          grupo: { sedeId: { in: [...new Set(sedePorGrupo.values())] } },
        },
        select: { numero: true, grupo: { select: { sedeId: true } } },
      });
      for (const a of conNumero) {
        if (a.numero != null) numerosUsados.add(`${a.grupo.sedeId}:${a.numero}`);
      }
    }

    // 3) Crear, omitiendo duplicados. A los duplicados sin foto se les agrega solo la foto.
    const vistosEnArchivo = new Set<string>();
    const numerosVistosEnArchivo = new Set<string>();

    for (const { fila, grupoId } of resueltas) {
      const imagen = imagenes.get(fila.fila - 1);
      const sedeIdFila = sedePorGrupo.get(grupoId) ?? grupoId;
      const claveSede = AlumnosService.claveAlumno(sedeIdFila, fila.nombre, fila.apellido);
      const existente = existentesPorClave.get(claveSede);

      if (existente || vistosEnArchivo.has(claveSede)) {
        // Si ya existe pero no tiene foto y el Excel trae una, se agrega solo la foto.
        if (existente && !existente.fotoUrl && imagen) {
          try {
            const fotoUrl = await guardarFotoAlumnoBuffer(existente.id, imagen.buffer, imagen.ext);
            await db.alumno.update({ where: { id: existente.id }, data: { fotoUrl } });
            existente.fotoUrl = fotoUrl;
            fotosAgregadas += 1;
            continue;
          } catch {
            // Si falla guardar la foto, se reporta como duplicado normal.
          }
        }
        duplicados += 1;
        errores.push({
          fila: fila.fila,
          mensaje: `Duplicado omitido: "${fila.nombre} ${fila.apellido}" ya existe en la sede. Usa la ficha existente o fusiónalos.`,
        });
        continue;
      }

      if (fila.numero !== undefined) {
        const sedeId = sedePorGrupo.get(grupoId) ?? grupoId;
        const claveNumero = `${sedeId}:${fila.numero}`;
        if (numerosUsados.has(claveNumero) || numerosVistosEnArchivo.has(claveNumero)) {
          errores.push({
            fila: fila.fila,
            mensaje:
              `Número de lista ${fila.numero} duplicado: ya existe en esta sede.`,
          });
          continue;
        }
      }

      try {
        const datos: CreateAlumnoInput = {
          nombre: fila.nombre,
          apellido: fila.apellido,
          grupoId,
          estatusPago: fila.estatusPago,
        };
        if (fila.numero !== undefined) datos.numero = fila.numero;
        if (fila.fechaNac !== undefined) datos.fechaNac = fila.fechaNac;
        if (fila.tipoMiembro !== undefined) datos.tipoMiembro = fila.tipoMiembro;
        if (fila.padreTutor !== undefined) datos.padreTutor = fila.padreTutor;
        if (fila.padreTutorEmail !== undefined) datos.padreTutorEmail = fila.padreTutorEmail;
        if (fila.padreTutor2 !== undefined) datos.padreTutor2 = fila.padreTutor2;
        if (fila.padreTutor2Telefono !== undefined) datos.padreTutor2Telefono = fila.padreTutor2Telefono;
        if (fila.padreTutor2Email !== undefined) datos.padreTutor2Email = fila.padreTutor2Email;
        if (fila.telefono !== undefined) datos.telefono = fila.telefono;
        if (fila.clasificacionEP !== undefined) datos.clasificacionEP = fila.clasificacionEP;
        if (fila.estatusInscripcion !== undefined) datos.estatusInscripcion = fila.estatusInscripcion;

        let alumno = await this.crear(datos, user);

        if (fila.numero !== undefined) {
          const sedeId = sedePorGrupo.get(grupoId) ?? grupoId;
          const claveNumero = `${sedeId}:${fila.numero}`;
          numerosUsados.add(claveNumero);
          numerosVistosEnArchivo.add(claveNumero);
        }

        // Si la fila trae foto incrustada, se guarda y se asocia al alumno recién creado.
        if (imagen) {
          try {
            const fotoUrl = await guardarFotoAlumnoBuffer(alumno.id, imagen.buffer, imagen.ext);
            alumno = serializarAlumno(
              await db.alumno.update({
                where: { id: alumno.id },
                data: { fotoUrl },
                select: alumnoSelect,
              })
            );
            fotosAgregadas += 1;
          } catch {
            // El alumno queda creado aunque falle la foto.
          }
        }

        insertados.push(alumno);
        vistosEnArchivo.add(claveSede);
        const fotoUrl =
          typeof alumno.fotoUrl === 'string' ? alumno.fotoUrl : null;
        existentesPorClave.set(claveSede, { id: alumno.id, fotoUrl });
      } catch (error) {
        const mensaje = error instanceof Error ? error.message : 'Error al insertar la fila.';
        errores.push({ fila: fila.fila, mensaje });
      }
    }

    return {
      insertados: insertados.length,
      duplicados,
      fotosAgregadas,
      fallidos: errores.length,
      totalFilas: filas.length + erroresParseo.length,
      errores,
      alumnos: insertados,
    };
  }

  /** Clave de identidad (grupo o sede) + nombre normalizado para detectar duplicados. */
  private static claveAlumno(grupoOSedeId: string, nombre: string, apellido: string): string {
    const norm = (v: string) =>
      v
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/\s+/g, ' ');
    return `${grupoOSedeId}::${norm(nombre)} ${norm(apellido)}`;
  }
}
