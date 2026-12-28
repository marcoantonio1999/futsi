import { MomentoSnapshotTemporada, Prisma, Rol, TipoCompeticion } from '@prisma/client';
import db from '../config/database.js';
import type {
  CreateLogroCompeticionInput,
  ResultadoEquipoTorneoInput,
  UpdateLogroCompeticionInput,
} from '../schema/logro-competicion.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';
import { assertSedeAccess } from '../utils/sedeAccess.js';

const logroSelect = {
  id: true,
  temporadaId: true,
  entrenadorId: true,
  grupoId: true,
  torneoId: true,
  equipoTorneoId: true,
  tipoCompeticion: true,
  nombre: true,
  posicion: true,
  fecha: true,
  createdAt: true,
  updatedAt: true,
  entrenador: { select: { id: true, nombre: true } },
  grupo: { select: { id: true, nombre: true, sedeId: true } },
  torneo: { select: { id: true, nombre: true, tipoCompeticion: true } },
  equipoTorneo: { select: { id: true, nombre: true } },
} satisfies Prisma.LogroCompeticionSelect;

function formatLogro(l: Prisma.LogroCompeticionGetPayload<{ select: typeof logroSelect }>) {
  return {
    id: l.id,
    temporadaId: l.temporadaId,
    entrenadorId: l.entrenadorId,
    entrenadorNombre: l.entrenador.nombre,
    grupoId: l.grupoId,
    grupoNombre: l.grupo?.nombre ?? null,
    torneoId: l.torneoId,
    torneoNombre: l.torneo?.nombre ?? null,
    equipoTorneoId: l.equipoTorneoId,
    equipoNombre: l.equipoTorneo?.nombre ?? null,
    tipoCompeticion: l.tipoCompeticion,
    nombre: l.nombre,
    posicion: l.posicion,
    esTitulo: l.posicion === 1,
    fecha: l.fecha ? l.fecha.toISOString().slice(0, 10) : null,
    createdAt: l.createdAt.toISOString(),
    updatedAt: l.updatedAt.toISOString(),
  };
}

export class LogrosCompeticionService {
  private async validarEntrenador(entrenadorId: string) {
    const entrenador = await db.usuario.findFirst({
      where: { id: entrenadorId, rol: Rol.ENTRENADOR, activo: true },
      select: { id: true },
    });
    if (!entrenador) throw httpError('Entrenador no válido.', 400);
    return entrenador;
  }

  async listar(
    user: AuthUser,
    filters: { temporadaId: string; entrenadorId?: string | undefined; sedeId?: string | undefined }
  ) {
    const logros = await db.logroCompeticion.findMany({
      where: {
        temporadaId: filters.temporadaId,
        ...(filters.entrenadorId && { entrenadorId: filters.entrenadorId }),
        ...(filters.sedeId && { grupo: { sedeId: filters.sedeId } }),
      },
      select: logroSelect,
      orderBy: [{ posicion: 'asc' }, { fecha: 'desc' }, { nombre: 'asc' }],
    });

    return logros
      .filter((l) => {
        if (!l.grupo?.sedeId) return true;
        try {
          assertSedeAccess(user, l.grupo.sedeId);
          return true;
        } catch {
          return false;
        }
      })
      .map(formatLogro);
  }

  async crear(data: CreateLogroCompeticionInput, user: AuthUser) {
    await this.validarEntrenador(data.entrenadorId);

    const temporada = await db.temporada.findUnique({ where: { id: data.temporadaId } });
    if (!temporada) throw httpError('Temporada no encontrada.', 404);

    if (data.grupoId) {
      const grupo = await db.grupo.findUnique({
        where: { id: data.grupoId },
        select: { sedeId: true },
      });
      if (!grupo) throw httpError('Grupo no encontrado.', 404);
      assertSedeAccess(user, grupo.sedeId);
    }

    const logro = await db.logroCompeticion.create({
      data: {
        temporadaId: data.temporadaId,
        entrenadorId: data.entrenadorId,
        grupoId: data.grupoId ?? null,
        torneoId: data.torneoId ?? null,
        equipoTorneoId: data.equipoTorneoId ?? null,
        tipoCompeticion: data.tipoCompeticion,
        nombre: data.nombre,
        posicion: data.posicion ?? 1,
        fecha: data.fecha ?? null,
      },
      select: logroSelect,
    });

    return formatLogro(logro);
  }

  async actualizar(id: string, data: UpdateLogroCompeticionInput, user: AuthUser) {
    const actual = await db.logroCompeticion.findUnique({
      where: { id },
      include: { grupo: { select: { sedeId: true } } },
    });
    if (!actual) throw httpError('Logro no encontrado.', 404);
    if (actual.grupo?.sedeId) assertSedeAccess(user, actual.grupo.sedeId);

    if (data.entrenadorId) await this.validarEntrenador(data.entrenadorId);

    const logro = await db.logroCompeticion.update({
      where: { id },
      data: {
        ...(data.entrenadorId !== undefined && { entrenadorId: data.entrenadorId }),
        ...(data.grupoId !== undefined && { grupoId: data.grupoId }),
        ...(data.torneoId !== undefined && { torneoId: data.torneoId }),
        ...(data.equipoTorneoId !== undefined && { equipoTorneoId: data.equipoTorneoId }),
        ...(data.tipoCompeticion !== undefined && { tipoCompeticion: data.tipoCompeticion }),
        ...(data.nombre !== undefined && { nombre: data.nombre }),
        ...(data.posicion !== undefined && { posicion: data.posicion }),
        ...(data.fecha !== undefined && { fecha: data.fecha }),
      },
      select: logroSelect,
    });

    return formatLogro(logro);
  }

  async eliminar(id: string, user: AuthUser) {
    const actual = await db.logroCompeticion.findUnique({
      where: { id },
      include: { grupo: { select: { sedeId: true } } },
    });
    if (!actual) throw httpError('Logro no encontrado.', 404);
    if (actual.grupo?.sedeId) assertSedeAccess(user, actual.grupo.sedeId);

    await db.logroCompeticion.delete({ where: { id } });
    return { id, eliminado: true };
  }

  /** Resuelve entrenador predominante de un equipo según alumnos inscritos y asignaciones. */
  async inferirEntrenadorEquipo(
    equipoTorneoId: string,
    temporadaId: string
  ): Promise<{ entrenadorId: string; grupoId: string } | null> {
    const alumnosEquipo = await db.alumnoEquipo.findMany({
      where: { equipoTorneoId, activo: true },
      select: { alumno: { select: { grupoId: true } } },
    });

    if (alumnosEquipo.length === 0) return null;

    const conteoGrupos = new Map<string, number>();
    for (const ae of alumnosEquipo) {
      const gid = ae.alumno.grupoId;
      conteoGrupos.set(gid, (conteoGrupos.get(gid) ?? 0) + 1);
    }

    const grupoId = [...conteoGrupos.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!grupoId) return null;

    const asignacion = await db.asignacionEntrenador.findFirst({
      where: { temporadaId, grupoId },
      select: { entrenadorId: true, grupoId: true },
    });

    return asignacion ?? null;
  }

  async registrarResultadoEquipo(
    equipoId: string,
    data: ResultadoEquipoTorneoInput,
    user: AuthUser
  ) {
    const equipo = await db.equipoTorneo.findUnique({
      where: { id: equipoId },
      include: {
        torneo: { select: { id: true, nombre: true, tipoCompeticion: true, sedeId: true } },
      },
    });
    if (!equipo) throw httpError('Equipo no encontrado.', 404);
    if (equipo.torneo.sedeId) assertSedeAccess(user, equipo.torneo.sedeId);

    const campeon = data.campeon ?? equipo.campeon;
    const posicionFinal = data.posicionFinal !== undefined ? data.posicionFinal : equipo.posicionFinal;

    const equipoActualizado = await db.equipoTorneo.update({
      where: { id: equipoId },
      data: {
        ...(data.campeon !== undefined && { campeon: data.campeon }),
        ...(data.posicionFinal !== undefined && { posicionFinal: data.posicionFinal }),
      },
      include: { torneo: { select: { id: true, nombre: true, tipoCompeticion: true } } },
    });

    let logroSincronizado = null;

    if (data.sincronizarLogro !== false && (campeon || posicionFinal === 1)) {
      const temporada =
        data.temporadaId
          ? await db.temporada.findUnique({ where: { id: data.temporadaId } })
          : await db.temporada.findFirst({ where: { activa: true } });

      if (temporada) {
        let entrenadorId = data.entrenadorId;
        let grupoId = data.grupoId;

        if (!entrenadorId || !grupoId) {
          const inferido = await this.inferirEntrenadorEquipo(equipoId, temporada.id);
          entrenadorId = entrenadorId ?? inferido?.entrenadorId;
          grupoId = grupoId ?? inferido?.grupoId;
        }

        if (entrenadorId) {
          const posicion = posicionFinal ?? (campeon ? 1 : 1);
          const existente = await db.logroCompeticion.findFirst({
            where: { temporadaId: temporada.id, equipoTorneoId: equipoId },
          });

          if (existente) {
            const actualizado = await db.logroCompeticion.update({
              where: { id: existente.id },
              data: {
                posicion,
                nombre: equipo.torneo.nombre,
                tipoCompeticion: equipo.torneo.tipoCompeticion as TipoCompeticion,
                ...(grupoId && { grupoId }),
                entrenadorId,
              },
              select: logroSelect,
            });
            logroSincronizado = formatLogro(actualizado);
          } else {
            const creado = await db.logroCompeticion.create({
              data: {
                temporadaId: temporada.id,
                entrenadorId,
                grupoId: grupoId ?? null,
                torneoId: equipo.torneo.id,
                equipoTorneoId: equipoId,
                tipoCompeticion: equipo.torneo.tipoCompeticion,
                nombre: equipo.torneo.nombre,
                posicion,
                fecha: new Date(),
              },
              select: logroSelect,
            });
            logroSincronizado = formatLogro(creado);
          }
        }
      }
    }

    return {
      id: equipoActualizado.id,
      campeon: equipoActualizado.campeon,
      posicionFinal: equipoActualizado.posicionFinal,
      torneo: equipoActualizado.torneo,
      logroSincronizado,
    };
  }
}
