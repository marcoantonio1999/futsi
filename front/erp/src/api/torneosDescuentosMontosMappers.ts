/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET /descuentos-torneos/claves, GET/PUT /descuentos-torneos/montos
 * http://74.208.219.66:3000/api-docs/ — tag "Descuentos torneos"
 */

import { CLAVES_INGRESO_TORNEO } from '../constants/pagos';
import type { RegistroBajaCatalogo } from '../types';
import { parseBajaRegistro } from '../utils/activoEstado';
import {
  formatValorDescuento,
  ModoDescuento,
  parseModoDescuento,
} from './descuentosMontosMappers';

export { formatValorDescuento, type ModoDescuento };

export const DESCUENTOS_TORNEOS_CLAVES_ENDPOINT = '/descuentos-torneos/claves';
export const DESCUENTOS_TORNEOS_MONTOS_ENDPOINT = '/descuentos-torneos/montos';

export interface ClaveIngresoTorneo {
  id: string;
  clave: string;
  descripcion: string;
  activo?: boolean;
  bajaRegistro?: RegistroBajaCatalogo | null;
}

export interface TorneoDescuentoMonto {
  claveIngresoId: string;
  clave?: string;
  descripcion?: string;
  modoDescuento: ModoDescuento;
  monto: number;
}

export interface TorneoDescuentoMontoInput {
  claveIngresoId: string;
  modoDescuento?: ModoDescuento;
  monto: number;
}

export interface MontosTorneoDescuentoInforme {
  sedeId?: string;
  montos: TorneoDescuentoMonto[];
}

export interface MontosTorneoDescuentoPayload {
  sedeId?: string;
  montos: Array<{
    claveIngresoId: string;
    modoDescuento: ModoDescuento;
    monto: number;
  }>;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

export function parseClaveIngresoTorneo(raw: unknown): ClaveIngresoTorneo | null {
  const o = asRecord(raw);
  if (!o) return null;
  const id = String(o.id ?? '');
  if (!id) return null;
  return {
    id,
    clave: o.clave != null ? String(o.clave) : '',
    descripcion: o.descripcion != null ? String(o.descripcion) : '',
    activo: o.activo !== false,
    bajaRegistro: parseBajaRegistro(o.bajaRegistro),
  };
}

export function parseClavesDescuentoTorneoResponse(raw: unknown): ClaveIngresoTorneo[] {
  if (Array.isArray(raw)) {
    return raw.map(parseClaveIngresoTorneo).filter((c): c is ClaveIngresoTorneo => c !== null);
  }
  const o = asRecord(raw);
  if (!o) return [];
  const list = o.claves ?? o.items ?? o.data;
  if (Array.isArray(list)) return parseClavesDescuentoTorneoResponse(list);
  const nested = asRecord(o.data);
  if (nested) return parseClavesDescuentoTorneoResponse(nested);
  return [];
}

function parseTorneoDescuentoMontoItem(raw: unknown): TorneoDescuentoMonto | null {
  const o = asRecord(raw);
  if (!o) return null;

  const claveIngreso = asRecord(o.claveIngreso);
  if (claveIngreso) {
    const id = String(claveIngreso.id ?? '');
    if (!id) return null;
    const montoRaw = o.monto;
    const monto = montoRaw == null || montoRaw === '' ? 0 : Number(montoRaw);
    if (!Number.isFinite(monto) || monto < 0) return null;
    return {
      claveIngresoId: id,
      clave: claveIngreso.clave != null ? String(claveIngreso.clave) : undefined,
      descripcion:
        claveIngreso.descripcion != null ? String(claveIngreso.descripcion) : undefined,
      modoDescuento: parseModoDescuento(o.modoDescuento),
      monto,
    };
  }

  const id = String(o.claveIngresoId ?? o.id ?? '');
  if (!id) return null;
  const monto = Number(o.monto);
  if (!Number.isFinite(monto) || monto < 0) return null;
  return {
    claveIngresoId: id,
    clave: o.clave != null ? String(o.clave) : undefined,
    descripcion:
      o.descripcion != null
        ? String(o.descripcion)
        : o.label != null
          ? String(o.label)
          : undefined,
    modoDescuento: parseModoDescuento(o.modoDescuento),
    monto,
  };
}

export function parseTorneosDescuentosMontosResponse(
  raw: unknown
): MontosTorneoDescuentoInforme {
  const o = asRecord(raw);
  const sedeId = o?.sedeId != null ? String(o.sedeId) : undefined;

  if (Array.isArray(raw)) {
    return {
      montos: raw
        .map(parseTorneoDescuentoMontoItem)
        .filter((m): m is TorneoDescuentoMonto => m !== null),
    };
  }

  if (!o) return { montos: [] };

  const list = o.montos ?? o.items;
  if (Array.isArray(list)) {
    return {
      sedeId,
      montos: list
        .map(parseTorneoDescuentoMontoItem)
        .filter((m): m is TorneoDescuentoMonto => m !== null),
    };
  }

  const nested = asRecord(o.data);
  if (nested) return parseTorneosDescuentosMontosResponse(nested);

  return { montos: [] };
}

export function buildTorneosDescuentosMontosUpdatePayload(
  montos: TorneoDescuentoMontoInput[],
  sedeId?: string
): MontosTorneoDescuentoPayload {
  return {
    ...(sedeId ? { sedeId } : {}),
    montos: montos
      .filter((m) => m.claveIngresoId && Number.isFinite(m.monto) && m.monto >= 0)
      .map((m) => {
        const modo = m.modoDescuento ?? 'MONTO';
        const valor =
          modo === 'PORCENTAJE'
            ? Math.min(100, Math.max(0, Math.round(m.monto * 10) / 10))
            : Math.round(m.monto);
        return { claveIngresoId: m.claveIngresoId, modoDescuento: modo, monto: valor };
      }),
  };
}

export function mockClavesDescuentoTorneoIniciales(): ClaveIngresoTorneo[] {
  return CLAVES_INGRESO_TORNEO.map((c) => ({
    id: `mock-cit-${c.id}`,
    clave: c.clave,
    descripcion: c.label,
    activo: true,
  }));
}

export function mockTorneosDescuentosMontosIniciales(): TorneoDescuentoMonto[] {
  return mockClavesDescuentoTorneoIniciales().map((c) => ({
    claveIngresoId: c.id,
    clave: c.clave,
    descripcion: c.descripcion,
    modoDescuento:
      c.clave === 'LIG' || c.clave === 'RNP' || c.clave === 'CAM'
        ? 'PORCENTAJE'
        : 'MONTO',
    monto:
      c.clave === 'LIG' || c.clave === 'RNP' || c.clave === 'CAM'
        ? 100
        : c.clave === 'TIN'
          ? 500
          : 0,
  }));
}

export function mockMontosTorneoDescuentoResponse(
  sedeId?: string
): MontosTorneoDescuentoInforme {
  return {
    sedeId: sedeId || 'mock-sede-cdmx',
    montos: mockTorneosDescuentosMontosIniciales(),
  };
}

export function mockMontosTorneoDescuentoResponseFromFlat(
  montos: TorneoDescuentoMonto[],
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
      modoDescuento: m.modoDescuento,
      monto: m.monto,
    })),
  };
}
