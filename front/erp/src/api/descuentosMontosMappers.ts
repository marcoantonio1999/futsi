/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET/PUT /descuentos/montos, GET /descuentos/tipos — Swagger Filial PostgreSQL API
 * http://74.208.219.66:3000/api-docs/
 */

import { CONCEPTOS_DESCUENTO } from '../constants/pagos';
import type { RegistroBajaCatalogo } from '../types';
import { parseBajaRegistro } from '../utils/activoEstado';

export const DESCUENTOS_MONTOS_ENDPOINT = '/descuentos/montos';
export const DESCUENTOS_TIPOS_ENDPOINT = '/descuentos/tipos';

/** MONTO = valor fijo ($); PORCENTAJE = % sobre el cargo (0–100). */
export type ModoDescuento = 'MONTO' | 'PORCENTAJE';

export interface TipoDescuento {
  id: string;
  codigo: string;
  descripcion: string;
  bajaRegistro?: RegistroBajaCatalogo | null;
  activo?: boolean;
}

export interface DescuentoMonto {
  tipoDescuentoId: string;
  codigo?: string;
  descripcion?: string;
  modoDescuento: ModoDescuento;
  monto: number;
}

export interface DescuentoMontoInput {
  tipoDescuentoId: string;
  modoDescuento?: ModoDescuento;
  monto: number;
}

export interface MontosDescuentoInforme {
  sedeId?: string;
  montos: DescuentoMonto[];
}

export interface MontosDescuentoPayload {
  sedeId?: string;
  montos: Array<{
    tipoDescuentoId: string;
    modoDescuento: ModoDescuento;
    monto: number;
  }>;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

export function parseModoDescuento(raw: unknown): ModoDescuento {
  const s = String(raw ?? 'MONTO').toUpperCase();
  return s === 'PORCENTAJE' ? 'PORCENTAJE' : 'MONTO';
}

export function formatValorDescuento(modo: ModoDescuento, monto: number): string {
  if (modo === 'PORCENTAJE') {
    return `${monto}%`;
  }
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(monto);
}

export function parseTipoDescuento(raw: unknown): TipoDescuento | null {
  const o = asRecord(raw);
  if (!o) return null;
  const id = String(o.id ?? '');
  if (!id) return null;
  return {
    id,
    codigo: o.codigo != null ? String(o.codigo) : '',
    descripcion: o.descripcion != null ? String(o.descripcion) : '',
    activo: o.activo !== false,
    bajaRegistro: parseBajaRegistro(o.bajaRegistro),
  };
}

export function parseTiposDescuentoResponse(raw: unknown): TipoDescuento[] {
  if (Array.isArray(raw)) {
    return raw.map(parseTipoDescuento).filter((t): t is TipoDescuento => t !== null);
  }
  const o = asRecord(raw);
  if (!o) return [];
  const list = o.tipos ?? o.items ?? o.data;
  if (Array.isArray(list)) {
    return list.map(parseTipoDescuento).filter((t): t is TipoDescuento => t !== null);
  }
  const nested = asRecord(o.data);
  if (nested) return parseTiposDescuentoResponse(nested);
  return [];
}

function parseDescuentoMontoItem(raw: unknown): DescuentoMonto | null {
  const o = asRecord(raw);
  if (!o) return null;

  const tipoDescuento = asRecord(o.tipoDescuento);
  if (tipoDescuento) {
    const id = String(tipoDescuento.id ?? '');
    if (!id) return null;
    const montoRaw = o.monto;
    const monto =
      montoRaw == null || montoRaw === '' ? 0 : Number(montoRaw);
    if (!Number.isFinite(monto) || monto < 0) return null;
    return {
      tipoDescuentoId: id,
      codigo: tipoDescuento.codigo != null ? String(tipoDescuento.codigo) : undefined,
      descripcion:
        tipoDescuento.descripcion != null ? String(tipoDescuento.descripcion) : undefined,
      modoDescuento: parseModoDescuento(o.modoDescuento),
      monto,
    };
  }

  const id = String(o.tipoDescuentoId ?? o.id ?? '');
  if (!id) return null;
  const monto = Number(o.monto);
  if (!Number.isFinite(monto) || monto < 0) return null;
  return {
    tipoDescuentoId: id,
    codigo: o.codigo != null ? String(o.codigo) : undefined,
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

/** Normaliza GET/PUT /descuentos/montos (MontosDescuentoResponse). */
export function parseDescuentosMontosResponse(raw: unknown): MontosDescuentoInforme {
  if (Array.isArray(raw)) {
    return {
      montos: raw
        .map(parseDescuentoMontoItem)
        .filter((m): m is DescuentoMonto => m !== null),
    };
  }

  const o = asRecord(raw);
  if (!o) return { montos: [] };

  const list = o.montos ?? o.items;
  if (Array.isArray(list)) {
    return {
      sedeId: o.sedeId != null ? String(o.sedeId) : undefined,
      montos: list
        .map(parseDescuentoMontoItem)
        .filter((m): m is DescuentoMonto => m !== null),
    };
  }

  const nested = asRecord(o.data);
  if (nested) return parseDescuentosMontosResponse(nested);

  return { montos: [] };
}

export function buildDescuentosMontosUpdatePayload(
  montos: DescuentoMontoInput[],
  sedeId?: string
): MontosDescuentoPayload {
  return {
    ...(sedeId ? { sedeId } : {}),
    montos: montos
      .filter((m) => m.tipoDescuentoId && Number.isFinite(m.monto) && m.monto >= 0)
      .map((m) => {
        const modo = m.modoDescuento ?? 'MONTO';
        const valor =
          modo === 'PORCENTAJE'
            ? Math.min(100, Math.max(0, Math.round(m.monto * 10) / 10))
            : Math.round(m.monto);
        return { tipoDescuentoId: m.tipoDescuentoId, modoDescuento: modo, monto: valor };
      }),
  };
}

const CODIGOS_MOCK: Record<string, string> = {
  hermanos: 'HER',
  'beca-parcial': 'BEC_P',
  'beca-completa': 'BEC_C',
  referido: 'REF',
  promocion: 'PRO',
  cortesia: 'COR',
  'otro-descuento': 'OTR',
};

export function mockTiposDescuentoIniciales(): TipoDescuento[] {
  return CONCEPTOS_DESCUENTO.map((c) => ({
    id: `mock-tipo-${c.id}`,
    codigo: CODIGOS_MOCK[c.id] ?? c.id.slice(0, 3).toUpperCase(),
    descripcion: c.label,
    activo: true,
  }));
}

export function mockDescuentosMontosIniciales(): DescuentoMonto[] {
  return mockTiposDescuentoIniciales().map((t) => ({
    tipoDescuentoId: t.id,
    codigo: t.codigo,
    descripcion: t.descripcion,
    modoDescuento: t.codigo === 'HER' ? 'PORCENTAJE' : 'MONTO',
    monto:
      t.codigo === 'HER'
        ? 10
        : t.codigo === 'BEC_P'
          ? 220
          : t.codigo === 'BEC_C'
            ? 875
            : t.codigo === 'REF'
              ? 100
              : 0,
  }));
}

export function mockMontosDescuentoResponse(sedeId?: string): MontosDescuentoInforme {
  return {
    sedeId: sedeId || 'mock-sede-cdmx',
    montos: mockDescuentosMontosIniciales(),
  };
}

export function mockMontosDescuentoResponseFromFlat(
  montos: DescuentoMonto[],
  sedeId?: string
): Record<string, unknown> {
  return {
    sedeId: sedeId || 'mock-sede-cdmx',
    montos: montos.map((m) => ({
      tipoDescuento: {
        id: m.tipoDescuentoId,
        codigo: m.codigo,
        descripcion: m.descripcion,
        activo: true,
      },
      modoDescuento: m.modoDescuento,
      monto: m.monto,
    })),
  };
}
