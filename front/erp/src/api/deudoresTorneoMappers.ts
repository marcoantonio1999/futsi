/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Deudores de torneos. Swagger Filial PostgreSQL API
 * http://74.208.219.66:3000/api-docs/ — GET /torneos/deudores
 * (esquema DeudoresTorneoResponse / DeudorTorneoItem).
 */

export interface DeudorTorneo {
  equipoId: string;
  nombreEquipo: string;
  representanteNombre?: string | null;
  representanteTelefono?: string | null;
  torneo: {
    id: string;
    nombre: string;
    tipoPago: 'SEMANAL' | 'TORNEO_COMPLETO';
  };
  montoExigible: number;
  montoPagado: number;
  montoAdeudado: number;
  saldoAFavor?: number;
  totalAdeudoBruto?: number;
}

export interface DeudoresTorneoResult {
  mesDesde: string;
  mesHasta: string;
  meses: number;
  torneoId?: string | null;
  equipoId?: string | null;
  totalDeudores: number;
  totalAdeudoPendiente: number;
  deudores: DeudorTorneo[];
}

export interface DeudoresTorneoQuery {
  torneoId?: string;
  equipoId?: string;
  sedeId?: string;
  mesHasta?: string;
  meses?: number;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function parseDeudor(raw: unknown): DeudorTorneo | null {
  const o = asRecord(raw);
  if (!o) return null;
  const equipoId = String(o.equipoId ?? o.id ?? '');
  if (!equipoId) return null;
  const torneo = asRecord(o.torneo);
  return {
    equipoId,
    nombreEquipo: String(o.nombreEquipo ?? o.nombre ?? ''),
    representanteNombre: o.representanteNombre != null ? String(o.representanteNombre) : null,
    representanteTelefono: o.representanteTelefono != null ? String(o.representanteTelefono) : null,
    torneo: {
      id: String(torneo?.id ?? ''),
      nombre: String(torneo?.nombre ?? ''),
      tipoPago: torneo?.tipoPago === 'SEMANAL' ? 'SEMANAL' : 'TORNEO_COMPLETO',
    },
    montoExigible: num(o.montoExigible),
    montoPagado: num(o.montoPagado),
    montoAdeudado: num(o.montoAdeudado),
    saldoAFavor: num(o.saldoAFavor) > 0 ? num(o.saldoAFavor) : undefined,
    totalAdeudoBruto: num(o.totalAdeudoBruto) > 0 ? num(o.totalAdeudoBruto) : undefined,
  };
}

/** Acepta la respuesta cruda (envuelta en {data} o no) y la normaliza. */
export function parseDeudoresTorneo(raw: unknown): DeudoresTorneoResult {
  let o = asRecord(raw);
  if (o && 'data' in o && asRecord(o.data)) o = asRecord(o.data);
  const deudores = o && Array.isArray(o.deudores)
    ? o.deudores.map(parseDeudor).filter((d): d is DeudorTorneo => d !== null)
    : [];
  return {
    mesDesde: o?.mesDesde != null ? String(o.mesDesde) : '',
    mesHasta: o?.mesHasta != null ? String(o.mesHasta) : '',
    meses: num(o?.meses),
    torneoId: o?.torneoId != null ? String(o.torneoId) : null,
    equipoId: o?.equipoId != null ? String(o.equipoId) : null,
    totalDeudores: o?.totalDeudores != null ? num(o.totalDeudores) : deudores.length,
    totalAdeudoPendiente: num(o?.totalAdeudoPendiente),
    deudores,
  };
}
