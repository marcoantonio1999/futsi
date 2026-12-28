/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET/PUT /claves-ingreso/montos — Swagger Filial PostgreSQL API
 * http://74.208.219.66:3000/api-docs/
 */

import { CLAVES_INGRESO } from '../constants/pagos';

export const CLAVES_INGRESO_MONTOS_ENDPOINT = '/claves-ingreso/montos';

export interface ClaveIngresoMonto {
  claveIngresoId: string;
  clave?: string;
  descripcion?: string;
  ambito?: 'ACADEMIA' | 'TORNEO' | 'AMBOS';
  monto: number;
}

export interface MontosClaveIngresoInforme {
  sedeId?: string;
  montos: ClaveIngresoMonto[];
}

export interface MontosClaveIngresoPayload {
  sedeId?: string;
  montos: Array<{ claveIngresoId: string; monto: number }>;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function parseMontoItem(raw: unknown): ClaveIngresoMonto | null {
  const o = asRecord(raw);
  if (!o) return null;

  const claveIngreso = asRecord(o.claveIngreso);
  if (claveIngreso) {
    const id = String(claveIngreso.id ?? '');
    if (!id) return null;
    const montoRaw = o.monto;
    const monto =
      montoRaw == null || montoRaw === '' ? 0 : Number(montoRaw);
    if (!Number.isFinite(monto) || monto < 0) return null;
    const ambitoRaw = claveIngreso.ambito != null ? String(claveIngreso.ambito).toUpperCase() : '';
    return {
      claveIngresoId: id,
      clave: claveIngreso.clave != null ? String(claveIngreso.clave) : undefined,
      descripcion:
        claveIngreso.descripcion != null ? String(claveIngreso.descripcion) : undefined,
      ambito:
        ambitoRaw === 'ACADEMIA' || ambitoRaw === 'TORNEO' || ambitoRaw === 'AMBOS'
          ? ambitoRaw
          : undefined,
      monto,
    };
  }

  const id = String(o.claveIngresoId ?? o.id ?? '');
  if (!id) return null;
  const monto = Number(o.monto);
  if (!Number.isFinite(monto) || monto < 0) return null;
  const ambitoRaw = o.ambito != null ? String(o.ambito).toUpperCase() : '';
  return {
    claveIngresoId: id,
    clave: o.clave != null ? String(o.clave) : undefined,
    descripcion:
      o.descripcion != null
        ? String(o.descripcion)
        : o.label != null
          ? String(o.label)
          : undefined,
    ambito:
      ambitoRaw === 'ACADEMIA' || ambitoRaw === 'TORNEO' || ambitoRaw === 'AMBOS'
        ? ambitoRaw
        : undefined,
    monto,
  };
}

/** Normaliza GET/PUT /claves-ingreso/montos (MontosClaveIngresoResponse). */
export function parseClavesIngresoMontosResponse(raw: unknown): MontosClaveIngresoInforme {
  if (Array.isArray(raw)) {
    return {
      montos: raw.map(parseMontoItem).filter((m): m is ClaveIngresoMonto => m !== null),
    };
  }

  const o = asRecord(raw);
  if (!o) return { montos: [] };

  const list = o.montos ?? o.items;
  if (Array.isArray(list)) {
    return {
      sedeId: o.sedeId != null ? String(o.sedeId) : undefined,
      montos: list.map(parseMontoItem).filter((m): m is ClaveIngresoMonto => m !== null),
    };
  }

  const nested = asRecord(o.data);
  if (nested) {
    return parseClavesIngresoMontosResponse(nested);
  }

  return { montos: [] };
}

export function buildMontosUpdatePayload(
  montos: Array<{ claveIngresoId: string; monto: number }>,
  sedeId?: string
): MontosClaveIngresoPayload {
  return {
    ...(sedeId ? { sedeId } : {}),
    montos: montos
      .filter((m) => m.claveIngresoId && Number.isFinite(m.monto) && m.monto >= 0)
      .map((m) => ({ claveIngresoId: m.claveIngresoId, monto: Math.round(m.monto) })),
  };
}

/** Valores iniciales para modo mock. */
export function mockClavesIngresoMontosIniciales(): ClaveIngresoMonto[] {
  return CLAVES_INGRESO.map((c) => ({
    claveIngresoId: `mock-clave-${c.clave.toLowerCase()}`,
    clave: c.clave,
    descripcion: c.label,
    monto:
      c.clave === 'ACA'
        ? 875
        : c.clave === 'LIG'
          ? 350
          : (c.montoSugerido ?? 0),
  }));
}

/** Respuesta mock con forma MontosClaveIngresoResponse. */
export function mockMontosClaveIngresoResponse(sedeId?: string): MontosClaveIngresoInforme {
  const montos = mockClavesIngresoMontosIniciales();
  return {
    sedeId: sedeId || 'mock-sede-cdmx',
    montos,
  };
}

export function mockMontosClaveIngresoResponseFromFlat(
  montos: ClaveIngresoMonto[],
  sedeId?: string
): Record<string, unknown> {
  return {
    sedeId: sedeId || 'mock-sede-cdmx',
    montos: montos.map((m) => ({
      claveIngreso: {
        id: m.claveIngresoId,
        clave: m.clave,
        descripcion: m.descripcion,
        activo: true,
      },
      monto: m.monto,
    })),
  };
}
