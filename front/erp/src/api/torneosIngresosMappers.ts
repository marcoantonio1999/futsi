/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET /torneos/ingresos — historial de otros ingresos de torneo (distintos a la
 * cuota/mensualidad). http://74.208.219.66:3000/api-docs/#/Torneos/get_torneos_ingresos
 */

import type { MetodoPago } from '../types';

export const TORNEOS_INGRESOS_ENDPOINT = '/torneos/ingresos';

export interface IngresoTorneoHistorial {
  id: string;
  clave: string | null;
  categoria: string | null;
  concepto: string;
  nombre: string | null;
  monto: number;
  /** Fecha en formato YYYY-MM-DD. */
  fecha: string;
  metodoPago?: MetodoPago;
  conciliado: boolean;
  equipoId: string | null;
  equipoNombre: string | null;
  torneoId: string | null;
  torneoNombre: string | null;
  /** Folio / recibo de nota de pago. */
  folio?: string | null;
  notaPagoId?: string | null;
  notaUnificadaId?: string | null;
  notaUnificadaFolio?: string | null;
  createdAt?: string;
}

export interface IngresosTorneoResult {
  /** Suma total de los montos. */
  total: number;
  /** Número de ingresos. */
  cantidad: number;
  ingresos: IngresoTorneoHistorial[];
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function num(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Number(v) || 0;
  return 0;
}

function strOrNull(v: unknown): string | null {
  return v != null && v !== '' ? String(v) : null;
}

function isoDateOnly(v: unknown): string {
  const s = v != null ? String(v) : '';
  return s.slice(0, 10);
}

function parseIngreso(raw: unknown): IngresoTorneoHistorial {
  const o = asRecord(raw) ?? {};
  const metodo = o.metodoPago != null ? String(o.metodoPago) : undefined;
  const nota = asRecord(o.notaPago);
  const folioNota = nota?.folio != null ? String(nota.folio) : null;
  const uni = asRecord(nota?.notaUnificada);
  const folioUni = uni?.folio != null ? String(uni.folio) : null;
  return {
    id: o.id != null ? String(o.id) : `ing-${Math.random().toString(36).slice(2)}`,
    clave: strOrNull(o.clave),
    categoria: strOrNull(o.categoria),
    concepto: o.concepto != null ? String(o.concepto) : '',
    nombre: strOrNull(o.nombre),
    monto: num(o.monto),
    fecha: isoDateOnly(o.fecha),
    metodoPago: (metodo as MetodoPago) || undefined,
    conciliado: o.conciliado === true,
    equipoId: strOrNull(o.equipoId ?? o.equipoTorneoId),
    equipoNombre: strOrNull(o.equipoNombre),
    torneoId: strOrNull(o.torneoId),
    torneoNombre: strOrNull(o.torneoNombre),
    folio:
      strOrNull(folioUni) ||
      folioNota ||
      strOrNull(o.folio) ||
      strOrNull(o.recibo),
    notaPagoId: strOrNull(nota?.id),
    notaUnificadaId: strOrNull(uni?.id),
    notaUnificadaFolio: strOrNull(folioUni),
    createdAt: o.createdAt != null ? String(o.createdAt) : undefined,
  };
}

export function parseIngresosTorneo(raw: unknown): IngresosTorneoResult {
  const root = asRecord(raw);
  const d = asRecord(root?.data) ?? root ?? {};
  const lista = Array.isArray(d.ingresos) ? (d.ingresos as unknown[]) : [];
  const ingresos = lista.map(parseIngreso);
  return {
    total: num(d.total) || ingresos.reduce((s, i) => s + i.monto, 0),
    cantidad: num(d.totalIngresos) || ingresos.length,
    ingresos,
  };
}
