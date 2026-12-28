/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Horarios de entrenamiento — ventana de edición del pase de lista.
 * http://74.208.219.66:3000/api-docs/#/Horarios%20de%20entrenamiento
 */

import type { RegistroBajaCatalogo } from '../types';
import { parseBajaRegistro } from '../utils/activoEstado';

export const HORARIOS_ENTRENAMIENTO_ENDPOINT = '/horarios-entrenamiento';

export type DiaSemana =
  | 'LUNES'
  | 'MARTES'
  | 'MIERCOLES'
  | 'JUEVES'
  | 'VIERNES'
  | 'SABADO'
  | 'DOMINGO';

export interface HorarioEntrenamientoSlot {
  id?: string;
  sedeId?: string | null;
  grupoId?: string | null;
  diaSemana: DiaSemana;
  horaInicio: string;
  horaFin: string;
  activo?: boolean;
}

export interface HorariosEntrenamientoConsulta {
  horarios: HorarioEntrenamientoSlot[];
  /** true cuando la consulta fue por grupo y el grupo tiene horarios propios. */
  usaHorarioGrupo?: boolean;
  sedeId?: string | null;
  grupoId?: string | null;
  bajasRecientes?: Array<RegistroBajaCatalogo & { nombre: string }>;
}

export interface HorarioEntrenamientoPayload {
  diaSemana: DiaSemana;
  horaInicio: string;
  horaFin: string;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function unwrap(raw: unknown): unknown {
  const root = asRecord(raw);
  if (root && 'data' in root) return root.data;
  return raw;
}

const DIAS_VALIDOS = new Set<string>([
  'LUNES',
  'MARTES',
  'MIERCOLES',
  'JUEVES',
  'VIERNES',
  'SABADO',
  'DOMINGO',
]);

function normDia(v: unknown): DiaSemana {
  const s = v != null ? String(v).toUpperCase() : 'LUNES';
  return DIAS_VALIDOS.has(s) ? (s as DiaSemana) : 'LUNES';
}

function parseSlot(raw: unknown): HorarioEntrenamientoSlot {
  const o = asRecord(raw) ?? {};
  return {
    id: o.id != null ? String(o.id) : undefined,
    sedeId: o.sedeId != null ? String(o.sedeId) : null,
    grupoId: o.grupoId != null ? String(o.grupoId) : null,
    diaSemana: normDia(o.diaSemana),
    horaInicio: o.horaInicio != null ? String(o.horaInicio).slice(0, 5) : '18:00',
    horaFin: o.horaFin != null ? String(o.horaFin).slice(0, 5) : '20:00',
    activo: o.activo !== false,
  };
}

export function parseHorariosEntrenamiento(raw: unknown): HorariosEntrenamientoConsulta {
  const data = unwrap(raw);
  if (Array.isArray(data)) {
    return { horarios: data.map(parseSlot) };
  }
  const o = asRecord(data) ?? {};
  const lista = Array.isArray(o.horarios) ? (o.horarios as unknown[]) : [];
  const bajasRaw = Array.isArray(o.bajasRecientes) ? o.bajasRecientes : [];
  const bajasRecientes = bajasRaw
    .map((item) => {
      const row = asRecord(item);
      const baja = parseBajaRegistro(row);
      if (!baja || !row) return null;
      const nombre = row.nombre != null ? String(row.nombre) : '';
      return nombre ? { ...baja, nombre } : null;
    })
    .filter((item): item is RegistroBajaCatalogo & { nombre: string } => item !== null);
  return {
    horarios: lista.map(parseSlot),
    usaHorarioGrupo: o.usaHorarioGrupo === true,
    sedeId: o.sedeId != null ? String(o.sedeId) : null,
    grupoId: o.grupoId != null ? String(o.grupoId) : null,
    bajasRecientes,
  };
}
