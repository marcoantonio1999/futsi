import { MomentoSnapshotTemporada, Prisma, Rol } from '@prisma/client';
import db from '../config/database.js';
import type {
  CreateTemporadaInput,
  UpdateTemporadaInput,
  UpsertAsignacionesInput,
} from '../schema/temporada.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';
import { assertSedeAccess } from '../utils/sedeAccess.js';

const temporadaSelect = {
  id: true,
  nombre: true,
  fechaInicio: true,
  fechaFin: true,
  activa: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { asignaciones: true, logros: true, snapshots: true } },
} satisfies Prisma.TemporadaSelect;

function formatTemporada(t: Prisma.TemporadaGetPayload<{ select: typeof temporadaSelect }>) {
  return {
    id: t.id,
    nombre: t.nombre,
    fechaInicio: t.fechaInicio.toISOString().slice(0, 10),
    fechaFin: t.fechaFin.toISOString().slice(0, 10),
    activa: t.activa,
    asignaciones: t._count.asignaciones,
    logros: t._count.logros,
    snapshots: t._count.snapshots,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

const asignacionSelect = {
  id: true,
  temporadaId: true,
  entrenadorId: true,
  grupoId: true,
  createdAt: true,
  updatedAt: true,
  entrenador: { select: { id: true, nombre: true, email: true, sedeId: true } },
  grupo: { select: { id: true, nombre: true, sedeId: true, sede: { select: { id: true, nombre: true } } } },
} satisfies Prisma.AsignacionEntrenadorSelect;

export class TemporadasService {
  async listar(filters: { activa?: boolean | undefined } = {}) {
    const where: Prisma.TemporadaWhereInput = {};
    if (filters.activa !== undefined) where.activa = filters.activa;

    const temporadas = await db.temporada.findMany({
      where,
      orderBy: [{ activa: 'desc' }, { fechaInicio: 'desc' }],
      select: temporadaSelect,
    });

    return temporadas.map(formatTemporada);
  }

  async obtenerPorId(id: string) {
    const temporada = await db.temporada.findUnique({ where: { id }, select: temporadaSelect });
    if (!temporada) throw httpError('Temporada no encontrada.', 404);
    return formatTemporada(temporada);
  }

  async obtenerActiva() {
    const temporada = await db.temporada.findFirst({
      where: { activa: true },
      orderBy: { fechaInicio: 'desc' },
      select: temporadaSelect,
    });
    if (!temporada) throw httpError('No hay temporada activa.', 404);
    return formatTemporada(temporada);
  }

  private async validarEntrenador(entrenadorId: string) {
    const entrenador = await db.usuario.findFirst({
      where: { id: entrenadorId, rol: Rol.ENTRENADOR, activo: true },
      select: { id: true, sedeId: true },
    });
    if (!entrenador) throw httpError('El entrenador no existe o no tiene rol ENTRENADOR activo.', 400);
    return entrenador;
  }

  private async validarGrupo(grupoId: string, user: AuthUser) {
    const grupo = await db.grupo.findFirst({
      where: { id: grupoId, activo: true },
      select: { id: true, sedeId: true, nombre: true },
    });
    if (!grupo) throw httpError(`Grupo ${grupoId} no encontrado o inactivo.`, 400);
    assertSedeAccess(user, grupo.sedeId);
    return grupo;
  }

  async crear(data: CreateTemporadaInput) {
    const existente = await db.temporada.findUnique({ where: { nombre: data.nombre } });
    if (existente) throw httpError('Ya existe una temporada con ese nombre.', 409);

    return db.$transaction(async (tx) => {
      if (data.activa) {
        await tx.temporada.updateMany({ where: { activa: true }, data: { activa: false } });
      }

      const temporada = await tx.temporada.create({
        data: {
          nombre: data.nombre,
          fechaInicio: data.fechaInicio,
          fechaFin: data.fechaFin,
          activa: data.activa ?? false,
        },
        select: temporadaSelect,
      });

      return formatTemporada(temporada);
    });
  }

  async actualizar(id: string, data: UpdateTemporadaInput) {
    const actual = await db.temporada.findUnique({ where: { id } });
    if (!actual) throw httpError('Temporada no encontrada.', 404);

    if (data.nombre && data.nombre !== actual.nombre) {
      const dup = await db.temporada.findUnique({ where: { nombre: data.nombre } });
      if (dup) throw httpError('Ya existe una temporada con ese nombre.', 409);
    }

    const fechaInicio = data.fechaInicio ?? actual.fechaInicio;
    const fechaFin = data.fechaFin ?? actual.fechaFin;
    if (fechaFin < fechaInicio) {
      throw httpError('fechaFin debe ser posterior o igual a fechaInicio.', 400);
    }

    return db.$transaction(async (tx) => {
      if (data.activa === true) {
        await tx.temporada.updateMany({ where: { activa: true, id: { not: id } }, data: { activa: false } });
      }

      const temporada = await tx.temporada.update({
        where: { id },
        data: {
          ...(data.nombre !== undefined && { nombre: data.nombre }),
          ...(data.fechaInicio !== undefined && { fechaInicio: data.fechaInicio }),
          ...(data.fechaFin !== undefined && { fechaFin: data.fechaFin }),
          ...(data.activa !== undefined && { activa: data.activa }),
        },
        select: temporadaSelect,
      });

      return formatTemporada(temporada);
    });
  }

  async listarAsignaciones(temporadaId: string, user: AuthUser, sedeId?: string) {
    await this.obtenerPorId(temporadaId);

    const asignaciones = await db.asignacionEntrenador.findMany({
      where: {
        temporadaId,
        ...(sedeId && { grupo: { sedeId } }),
      },
      select: asignacionSelect,
      orderBy: [{ grupo: { sede: { nombre: 'asc' } } }, { grupo: { nombre: 'asc' } }],
    });

    return asignaciones
      .filter((a) => {
        try {
          assertSedeAccess(user, a.grupo.sedeId);
          return true;
        } catch {
          return false;
        }
      })
      .map((a) => ({
        id: a.id,
        temporadaId: a.temporadaId,
        entrenador: a.entrenador,
        grupo: {
          id: a.grupo.id,
          nombre: a.grupo.nombre,
          sedeId: a.grupo.sedeId,
          sedeNombre: a.grupo.sede.nombre,
        },
        createdAt: a.createdAt.toISOString(),
        updatedAt: a.updatedAt.toISOString(),
      }));
  }

  async reemplazarAsignaciones(temporadaId: string, data: UpsertAsignacionesInput, user: AuthUser) {
    await this.obtenerPorId(temporadaId);

    const grupoIds = new Set<string>();
    for (const item of data.asignaciones) {
      if (grupoIds.has(item.grupoId)) {
        throw httpError('Un grupo no puede asignarse a más de un entrenador en la misma petición.', 400);
      }
      grupoIds.add(item.grupoId);

      const entrenador = await this.validarEntrenador(item.entrenadorId);
      const grupo = await this.validarGrupo(item.grupoId, user);

      if (entrenador.sedeId && entrenador.sedeId !== grupo.sedeId) {
        throw httpError(
          `El entrenador ${entrenador.id} no pertenece a la sede del grupo ${grupo.nombre}.`,
          400
        );
      }
    }

    return db.$transaction(async (tx) => {
      await tx.asignacionEntrenador.deleteMany({ where: { temporadaId } });

      await tx.asignacionEntrenador.createMany({
        data: data.asignaciones.map((a) => ({
          temporadaId,
          entrenadorId: a.entrenadorId,
          grupoId: a.grupoId,
        })),
      });

      return tx.asignacionEntrenador.findMany({
        where: { temporadaId },
        select: asignacionSelect,
        orderBy: [{ grupo: { nombre: 'asc' } }],
      });
    });
  }

  async generarSnapshot(temporadaId: string, momento: 'inicio' | 'cierre', user: AuthUser) {
    const temporada = await db.temporada.findUnique({ where: { id: temporadaId } });
    if (!temporada) throw httpError('Temporada no encontrada.', 404);

    const momentoDb =
      momento === 'inicio' ? MomentoSnapshotTemporada.INICIO : MomentoSnapshotTemporada.CIERRE;

    const asignaciones = await db.asignacionEntrenador.findMany({
      where: { temporadaId },
      select: { grupoId: true, grupo: { select: { sedeId: true } } },
    });

    const grupoIds = asignaciones
      .filter((a) => {
        try {
          assertSedeAccess(user, a.grupo.sedeId);
          return true;
        } catch {
          return false;
        }
      })
      .map((a) => a.grupoId);

    if (grupoIds.length === 0) {
      throw httpError('No hay grupos asignados accesibles para generar el snapshot.', 400);
    }

    const alumnos = await db.alumno.findMany({
      where: {
        grupoId: { in: grupoIds },
        esPrueba: false,
      },
      select: { id: true, grupoId: true, estatusInscripcion: true },
    });

    return db.$transaction(async (tx) => {
      await tx.alumnoTemporadaSnapshot.deleteMany({
        where: { temporadaId, momento: momentoDb },
      });

      if (alumnos.length > 0) {
        await tx.alumnoTemporadaSnapshot.createMany({
          data: alumnos.map((a) => ({
            temporadaId,
            alumnoId: a.id,
            grupoId: a.grupoId,
            momento: momentoDb,
            estatusInscripcion: a.estatusInscripcion,
          })),
        });
      }

      return {
        temporadaId,
        momento,
        totalAlumnos: alumnos.length,
        inscritos: alumnos.filter((a) => a.estatusInscripcion === 'INSCRITO').length,
      };
    });
  }
}
