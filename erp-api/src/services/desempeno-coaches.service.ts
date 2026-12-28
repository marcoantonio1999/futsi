import {
  EstatusInscripcion,
  MomentoSnapshotTemporada,
  Rol,
  TipoCompeticion,
} from '@prisma/client';
import db from '../config/database.js';
import type { CompararDesempenoQuery } from '../schema/desempeno-coaches.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';
import { assertSedeAccess, resolveSedeIdFilter } from '../utils/sedeAccess.js';

type GrupoResumen = { id: string; nombre: string; sedeId: string; sedeNombre: string };

type CoachDesempeno = {
  entrenadorId: string;
  nombre: string;
  email: string;
  sedeId: string | null;
  grupos: GrupoResumen[];
  alumnosInicio: number;
  alumnosCierre: number;
  variacion: number;
  variacionPct: number | null;
  permanenciaPct: number | null;
  competiciones: { ligas: number; copas: number; torneos: number };
  titulos: number;
  logros: Array<{
    id: string;
    nombre: string;
    tipoCompeticion: TipoCompeticion;
    posicion: number;
    esTitulo: boolean;
  }>;
};

function pct(parte: number, total: number): number | null {
  if (total === 0) return null;
  return Math.round((parte / total) * 1000) / 10;
}

export class DesempenoCoachesService {
  private async resolverTemporada(temporadaId?: string) {
    if (temporadaId) {
      const t = await db.temporada.findUnique({ where: { id: temporadaId } });
      if (!t) throw httpError('Temporada no encontrada.', 404);
      return t;
    }

    const activa = await db.temporada.findFirst({
      where: { activa: true },
      orderBy: { fechaInicio: 'desc' },
    });
    if (!activa) throw httpError('Indica temporadaId o activa una temporada.', 400);
    return activa;
  }

  private contarInscritosSnapshots(
    snapshots: Array<{ alumnoId: string; grupoId: string; estatusInscripcion: EstatusInscripcion }>,
    grupoIds: string[]
  ) {
    const setGrupos = new Set(grupoIds);
    return snapshots.filter(
      (s) => setGrupos.has(s.grupoId) && s.estatusInscripcion === EstatusInscripcion.INSCRITO
    ).length;
  }

  private calcularPermanencia(
    inicio: Array<{ alumnoId: string; grupoId: string; estatusInscripcion: EstatusInscripcion }>,
    cierre: Array<{ alumnoId: string; grupoId: string; estatusInscripcion: EstatusInscripcion }>,
    grupoIds: string[]
  ): number | null {
    const setGrupos = new Set(grupoIds);
    const idsInicio = new Set(
      inicio
        .filter((s) => setGrupos.has(s.grupoId) && s.estatusInscripcion === EstatusInscripcion.INSCRITO)
        .map((s) => s.alumnoId)
    );
    if (idsInicio.size === 0) return null;

    const idsPermanecen = cierre.filter(
      (s) =>
        setGrupos.has(s.grupoId) &&
        s.estatusInscripcion === EstatusInscripcion.INSCRITO &&
        idsInicio.has(s.alumnoId)
    ).length;

    return pct(idsPermanecen, idsInicio.size);
  }

  private async contarAlumnosActuales(grupoIds: string[]) {
    return db.alumno.count({
      where: {
        grupoId: { in: grupoIds },
        esPrueba: false,
        estatusInscripcion: EstatusInscripcion.INSCRITO,
      },
    });
  }

  private async contarCompeticiones(
    grupoIds: string[],
    fechaInicio: Date,
    fechaFin: Date
  ): Promise<{ ligas: number; copas: number; torneos: number }> {
    const torneosParticipados = await db.torneo.findMany({
      where: {
        activo: true,
        OR: [
          { fechaInicio: { gte: fechaInicio, lte: fechaFin } },
          { fechaFin: { gte: fechaInicio, lte: fechaFin } },
          {
            AND: [
              { fechaInicio: { lte: fechaInicio } },
              { fechaFin: { gte: fechaFin } },
            ],
          },
        ],
        equipos: {
          some: {
            activo: true,
            alumnos: {
              some: {
                activo: true,
                alumno: { grupoId: { in: grupoIds } },
              },
            },
          },
        },
      },
      select: { id: true, tipoCompeticion: true },
      distinct: ['id'],
    });

    const conteo = { ligas: 0, copas: 0, torneos: 0 };
    for (const t of torneosParticipados) {
      if (t.tipoCompeticion === TipoCompeticion.LIGA) conteo.ligas += 1;
      else if (t.tipoCompeticion === TipoCompeticion.COPA) conteo.copas += 1;
      else conteo.torneos += 1;
    }
    return conteo;
  }

  async comparar(user: AuthUser, query: CompararDesempenoQuery) {
    const temporada = await this.resolverTemporada(query.temporadaId);
    const sedeFilter = resolveSedeIdFilter(user, query.sedeId);

    const asignaciones = await db.asignacionEntrenador.findMany({
      where: {
        temporadaId: temporada.id,
        ...(query.entrenadorId && { entrenadorId: query.entrenadorId }),
        ...(sedeFilter && { grupo: { sedeId: sedeFilter } }),
        entrenador: { rol: Rol.ENTRENADOR, activo: true },
      },
      select: {
        entrenadorId: true,
        grupoId: true,
        entrenador: { select: { id: true, nombre: true, email: true, sedeId: true } },
        grupo: {
          select: {
            id: true,
            nombre: true,
            sedeId: true,
            sede: { select: { nombre: true } },
          },
        },
      },
      orderBy: [{ entrenador: { nombre: 'asc' } }, { grupo: { nombre: 'asc' } }],
    });

    const asignacionesAccesibles = asignaciones.filter((a) => {
      try {
        assertSedeAccess(user, a.grupo.sedeId);
        return true;
      } catch {
        return false;
      }
    });

    const porCoach = new Map<
      string,
      {
        entrenador: (typeof asignacionesAccesibles)[0]['entrenador'];
        grupos: GrupoResumen[];
        grupoIds: string[];
      }
    >();

    for (const a of asignacionesAccesibles) {
      const entry = porCoach.get(a.entrenadorId) ?? {
        entrenador: a.entrenador,
        grupos: [],
        grupoIds: [],
      };
      entry.grupos.push({
        id: a.grupo.id,
        nombre: a.grupo.nombre,
        sedeId: a.grupo.sedeId,
        sedeNombre: a.grupo.sede.nombre,
      });
      entry.grupoIds.push(a.grupoId);
      porCoach.set(a.entrenadorId, entry);
    }

    const [snapshotsInicio, snapshotsCierre, logros] = await Promise.all([
      db.alumnoTemporadaSnapshot.findMany({
        where: { temporadaId: temporada.id, momento: MomentoSnapshotTemporada.INICIO },
        select: { alumnoId: true, grupoId: true, estatusInscripcion: true },
      }),
      db.alumnoTemporadaSnapshot.findMany({
        where: { temporadaId: temporada.id, momento: MomentoSnapshotTemporada.CIERRE },
        select: { alumnoId: true, grupoId: true, estatusInscripcion: true },
      }),
      db.logroCompeticion.findMany({
        where: { temporadaId: temporada.id },
        select: {
          id: true,
          entrenadorId: true,
          nombre: true,
          tipoCompeticion: true,
          posicion: true,
          grupo: { select: { sedeId: true } },
        },
        orderBy: [{ posicion: 'asc' }, { nombre: 'asc' }],
      }),
    ]);

    const tieneSnapshotInicio = snapshotsInicio.length > 0;
    const tieneSnapshotCierre = snapshotsCierre.length > 0;

    const coaches: CoachDesempeno[] = [];

    for (const [, data] of porCoach) {
      const grupoIds = data.grupoIds;

      let alumnosInicio: number;
      let alumnosCierre: number;
      let permanenciaPct: number | null;

      if (tieneSnapshotInicio) {
        alumnosInicio = this.contarInscritosSnapshots(snapshotsInicio, grupoIds);
      } else {
        alumnosInicio = await db.alumno.count({
          where: {
            grupoId: { in: grupoIds },
            esPrueba: false,
            createdAt: { lte: temporada.fechaInicio },
            estatusInscripcion: EstatusInscripcion.INSCRITO,
          },
        });
      }

      if (tieneSnapshotCierre) {
        alumnosCierre = this.contarInscritosSnapshots(snapshotsCierre, grupoIds);
      } else {
        alumnosCierre = await this.contarAlumnosActuales(grupoIds);
      }

      if (tieneSnapshotInicio && tieneSnapshotCierre) {
        permanenciaPct = this.calcularPermanencia(snapshotsInicio, snapshotsCierre, grupoIds);
      } else {
        permanenciaPct = null;
      }

      const variacion = alumnosCierre - alumnosInicio;

      const logrosCoach = logros
        .filter((l) => {
          if (l.entrenadorId !== data.entrenador.id) return false;
          if (l.grupo?.sedeId) {
            try {
              assertSedeAccess(user, l.grupo.sedeId);
            } catch {
              return false;
            }
          }
          return true;
        })
        .map((l) => ({
          id: l.id,
          nombre: l.nombre,
          tipoCompeticion: l.tipoCompeticion,
          posicion: l.posicion,
          esTitulo: l.posicion === 1,
        }));

      const competiciones = await this.contarCompeticiones(
        grupoIds,
        temporada.fechaInicio,
        temporada.fechaFin
      );

      coaches.push({
        entrenadorId: data.entrenador.id,
        nombre: data.entrenador.nombre,
        email: data.entrenador.email,
        sedeId: data.entrenador.sedeId,
        grupos: data.grupos,
        alumnosInicio,
        alumnosCierre,
        variacion,
        variacionPct: pct(variacion, alumnosInicio),
        permanenciaPct,
        competiciones,
        titulos: logrosCoach.filter((l) => l.esTitulo).length,
        logros: logrosCoach,
      });
    }

    coaches.sort((a, b) => b.titulos - a.titulos || b.alumnosCierre - a.alumnosCierre);

    return {
      temporada: {
        id: temporada.id,
        nombre: temporada.nombre,
        fechaInicio: temporada.fechaInicio.toISOString().slice(0, 10),
        fechaFin: temporada.fechaFin.toISOString().slice(0, 10),
        activa: temporada.activa,
      },
      snapshots: {
        inicio: tieneSnapshotInicio,
        cierre: tieneSnapshotCierre,
        nota:
          !tieneSnapshotInicio || !tieneSnapshotCierre
            ? 'Genera snapshots de inicio/cierre para retención precisa (POST /temporadas/:id/snapshot/inicio|cierre).'
            : null,
      },
      totalCoaches: coaches.length,
      coaches,
    };
  }

  async detalleCoach(user: AuthUser, entrenadorId: string, temporadaId?: string) {
    return this.comparar(user, { temporadaId, entrenadorId });
  }
}
