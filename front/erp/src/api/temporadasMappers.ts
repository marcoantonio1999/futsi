/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET /temporadas · GET /temporadas/activa
 * http://74.208.219.66:3000/api-docs/#/Temporadas
 */

export const TEMPORADAS_ENDPOINT = '/temporadas';

export interface Temporada {
  id: string;
  nombre: string;
  fechaInicio: string;
  fechaFin: string;
  activa: boolean;
  asignaciones?: number;
  logros?: number;
  snapshots?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateTemporadaPayload {
  nombre: string;
  fechaInicio: string;
  fechaFin: string;
  activa?: boolean;
}

export type UpdateTemporadaPayload = Partial<CreateTemporadaPayload>;

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function isoDateOnly(v: unknown): string {
  return v != null ? String(v).slice(0, 10) : '';
}

export function parseTemporada(raw: unknown): Temporada {
  const o = asRecord(raw) ?? {};
  return {
    id: o.id != null ? String(o.id) : '',
    nombre: o.nombre != null ? String(o.nombre) : 'Temporada',
    fechaInicio: isoDateOnly(o.fechaInicio),
    fechaFin: isoDateOnly(o.fechaFin),
    activa: o.activa === true,
    asignaciones: o.asignaciones != null ? Number(o.asignaciones) : undefined,
    logros: o.logros != null ? Number(o.logros) : undefined,
    snapshots: o.snapshots != null ? Number(o.snapshots) : undefined,
    createdAt: o.createdAt != null ? String(o.createdAt) : undefined,
    updatedAt: o.updatedAt != null ? String(o.updatedAt) : undefined,
  };
}

export function parseTemporadas(raw: unknown): Temporada[] {
  const root = asRecord(raw);
  const data = root && 'data' in root ? root.data : raw;
  const lista = Array.isArray(data) ? data : [];
  return lista.map(parseTemporada);
}
