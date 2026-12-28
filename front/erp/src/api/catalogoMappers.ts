/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Catálogos Gerencia — sedes, torneos, claves (Swagger Filial PostgreSQL API)
 */

import type { RegistroBajaCatalogo, TipoPagoTorneo } from '../types';
import { parseBajaRegistro } from '../utils/activoEstado';

export interface TorneoCatalogo {
  id: string;
  nombre: string;
  descripcion?: string;
  tipoPago: TipoPagoTorneo;
  montoInscripcion: number;
  montoPartido?: number | null;
  sedeId?: string | null;
  sedeNombre?: string;
  fechaInicio?: string;
  fechaFin?: string;
  activo?: boolean;
  bajaRegistro?: RegistroBajaCatalogo | null;
}

export interface CreateTorneoPayload {
  nombre: string;
  descripcion?: string;
  tipoPago: TipoPagoTorneo;
  montoInscripcion: number;
  montoPartido?: number;
  sedeId?: string;
  fechaInicio?: string;
  fechaFin?: string;
  activo?: boolean;
}

export type UpdateTorneoPayload = Partial<CreateTorneoPayload>;

export type AmbitoClaveIngreso = 'ACADEMIA' | 'TORNEO' | 'AMBOS';

export interface CreateClavePayload {
  clave: string;
  categoria: string;
  descripcion: string;
  ambito?: AmbitoClaveIngreso;
  activo?: boolean;
  sedeId?: string;
  clasificacionId?: string;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function isoDateOnly(v: unknown): string | undefined {
  if (v == null || v === '') return undefined;
  const s = String(v);
  return s.includes('T') ? s.slice(0, 10) : s;
}

export function parseTorneoCatalogo(raw: unknown): TorneoCatalogo | null {
  const o = asRecord(raw);
  if (!o) return null;
  const id = String(o.id ?? '');
  if (!id) return null;
  const tipoPago = o.tipoPago === 'SEMANAL' ? 'SEMANAL' : 'TORNEO_COMPLETO';
  const sede = asRecord(o.sede);
  return {
    id,
    nombre: String(o.nombre ?? ''),
    descripcion: o.descripcion != null ? String(o.descripcion) : undefined,
    tipoPago,
    montoInscripcion: Number(o.montoInscripcion ?? 0),
    montoPartido: o.montoPartido != null ? Number(o.montoPartido) : null,
    sedeId: o.sedeId != null ? String(o.sedeId) : sede?.id != null ? String(sede.id) : null,
    sedeNombre: sede?.nombre != null ? String(sede.nombre) : undefined,
    fechaInicio: isoDateOnly(o.fechaInicio),
    fechaFin: isoDateOnly(o.fechaFin),
    activo: o.activo !== false,
    bajaRegistro: parseBajaRegistro(o.bajaRegistro),
  };
}

export function parseTorneosListResponse(raw: unknown): TorneoCatalogo[] {
  if (Array.isArray(raw)) {
    return raw.map(parseTorneoCatalogo).filter((t): t is TorneoCatalogo => t !== null);
  }
  const o = asRecord(raw);
  if (!o) return [];
  const list = o.data ?? o.items ?? o.torneos;
  if (Array.isArray(list)) return parseTorneosListResponse(list);
  return [];
}
