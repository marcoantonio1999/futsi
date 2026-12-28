/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET /desempeno-coaches · GET /desempeno-coaches/{entrenadorId}
 * http://74.208.219.66:3000/api-docs/#/Desempe%C3%B1o%20coaches
 */

import { parseTemporada, type Temporada } from './temporadasMappers';

export const DESEMPENO_COACHES_ENDPOINT = '/desempeno-coaches';

export type TipoCompeticionCoach = 'LIGA' | 'COPA' | 'TORNEO';

export interface GrupoCoachDesempeno {
  id: string;
  nombre: string;
  sedeId: string;
  sedeNombre: string;
}

export interface CompeticionesCoach {
  ligas: number;
  copas: number;
  torneos: number;
}

export interface LogroCoach {
  id: string;
  nombre: string;
  tipoCompeticion: TipoCompeticionCoach;
  posicion: number;
  esTitulo: boolean;
}

export interface DesempenoCoachItem {
  entrenadorId: string;
  nombre: string;
  email: string;
  sedeId: string | null;
  grupos: GrupoCoachDesempeno[];
  alumnosInicio: number;
  alumnosCierre: number;
  variacion: number;
  variacionPct: number | null;
  permanenciaPct: number | null;
  competiciones: CompeticionesCoach;
  titulos: number;
  logros: LogroCoach[];
}

export interface SnapshotsDesempeno {
  inicio: boolean;
  cierre: boolean;
  nota: string | null;
}

export interface DesempenoCoachesResult {
  temporada: Temporada | null;
  snapshots: SnapshotsDesempeno;
  totalCoaches: number;
  coaches: DesempenoCoachItem[];
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function num(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Number(v) || 0;
  return 0;
}

function numOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normTipoCompeticion(v: unknown): TipoCompeticionCoach {
  const s = v != null ? String(v).toUpperCase() : '';
  if (s === 'COPA' || s === 'TORNEO') return s;
  return 'LIGA';
}

function parseGrupoCoach(raw: unknown): GrupoCoachDesempeno {
  const o = asRecord(raw) ?? {};
  return {
    id: o.id != null ? String(o.id) : '',
    nombre: o.nombre != null ? String(o.nombre) : '',
    sedeId: o.sedeId != null ? String(o.sedeId) : '',
    sedeNombre: o.sedeNombre != null ? String(o.sedeNombre) : '',
  };
}

function parseLogro(raw: unknown): LogroCoach {
  const o = asRecord(raw) ?? {};
  return {
    id: o.id != null ? String(o.id) : '',
    nombre: o.nombre != null ? String(o.nombre) : '',
    tipoCompeticion: normTipoCompeticion(o.tipoCompeticion),
    posicion: num(o.posicion),
    esTitulo: o.esTitulo === true,
  };
}

export function parseDesempenoCoachItem(raw: unknown): DesempenoCoachItem {
  const o = asRecord(raw) ?? {};
  const comp = asRecord(o.competiciones) ?? {};
  const grupos = Array.isArray(o.grupos) ? (o.grupos as unknown[]).map(parseGrupoCoach) : [];
  const logros = Array.isArray(o.logros) ? (o.logros as unknown[]).map(parseLogro) : [];
  return {
    entrenadorId: o.entrenadorId != null ? String(o.entrenadorId) : '',
    nombre: o.nombre != null ? String(o.nombre) : '',
    email: o.email != null ? String(o.email) : '',
    sedeId: o.sedeId != null ? String(o.sedeId) : null,
    grupos,
    alumnosInicio: num(o.alumnosInicio),
    alumnosCierre: num(o.alumnosCierre),
    variacion: num(o.variacion),
    variacionPct: numOrNull(o.variacionPct),
    permanenciaPct: numOrNull(o.permanenciaPct),
    competiciones: {
      ligas: num(comp.ligas),
      copas: num(comp.copas),
      torneos: num(comp.torneos),
    },
    titulos: num(o.titulos),
    logros,
  };
}

export function parseDesempenoCoachesResult(raw: unknown): DesempenoCoachesResult {
  const root = asRecord(raw);
  const data = root && 'data' in root ? asRecord(root.data) ?? root : root ?? {};
  const snaps = asRecord(data.snapshots) ?? {};
  const coachesRaw = Array.isArray(data.coaches) ? (data.coaches as unknown[]) : [];
  const coaches = coachesRaw.map(parseDesempenoCoachItem);
  return {
    temporada: data.temporada ? parseTemporada(data.temporada) : null,
    snapshots: {
      inicio: snaps.inicio === true,
      cierre: snaps.cierre === true,
      nota: snaps.nota != null ? String(snaps.nota) : null,
    },
    totalCoaches: num(data.totalCoaches) || coaches.length,
    coaches,
  };
}
