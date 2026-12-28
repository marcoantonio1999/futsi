/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET/PUT /torneos/montos, GET /torneos/tipos — Swagger Filial PostgreSQL API
 * http://74.208.219.66:3000/api-docs/
 */

import type { CategoriaTipoTorneo, TipoPagoTorneo } from '../types';

export const TORNEOS_MONTOS_ENDPOINT = '/torneos/montos';
export const TORNEOS_TIPOS_ENDPOINT = '/torneos/tipos';

export const CATEGORIAS_TIPO_TORNEO: CategoriaTipoTorneo[] = [
  'TORNEO',
  'SANCION',
  'PERMISO',
  'REGISTRO',
];

export interface TipoTorneoCatalogo {
  id: string;
  codigo: string;
  descripcion: string;
  categoria: CategoriaTipoTorneo;
  tipoPago?: TipoPagoTorneo;
  activo?: boolean;
}

export interface TorneoMonto {
  tipoTorneoId: string;
  codigo?: string;
  descripcion?: string;
  categoria: CategoriaTipoTorneo;
  tipoPago?: TipoPagoTorneo;
  monto: number;
}

export interface MontosTorneoInforme {
  sedeId?: string;
  montos: TorneoMonto[];
}

export interface MontosTorneoPayload {
  sedeId?: string;
  montos: Array<{ tipoTorneoId: string; monto: number }>;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function parseTipoPago(raw: unknown): TipoPagoTorneo | undefined {
  if (raw === 'SEMANAL') return 'SEMANAL';
  if (raw === 'TORNEO_COMPLETO') return 'TORNEO_COMPLETO';
  return undefined;
}

export function parseCategoriaTipoTorneo(raw: unknown): CategoriaTipoTorneo {
  const s = String(raw ?? 'TORNEO').toUpperCase();
  if (s === 'SANCION' || s === 'PERMISO' || s === 'REGISTRO') return s;
  return 'TORNEO';
}

export function parseTipoTorneoCatalogo(raw: unknown): TipoTorneoCatalogo | null {
  const o = asRecord(raw);
  if (!o) return null;
  const id = String(o.id ?? '');
  if (!id) return null;
  const categoria = parseCategoriaTipoTorneo(o.categoria);
  const tipoPago = parseTipoPago(o.tipoPago);
  return {
    id,
    codigo: o.codigo != null ? String(o.codigo) : '',
    descripcion: o.descripcion != null ? String(o.descripcion) : '',
    categoria,
    tipoPago: categoria === 'TORNEO' ? (tipoPago ?? 'TORNEO_COMPLETO') : tipoPago,
    activo: o.activo !== false,
  };
}

export function parseTiposTorneoResponse(raw: unknown): TipoTorneoCatalogo[] {
  if (Array.isArray(raw)) {
    return raw
      .map(parseTipoTorneoCatalogo)
      .filter((t): t is TipoTorneoCatalogo => t !== null);
  }
  const o = asRecord(raw);
  if (!o) return [];
  const list = o.tipos ?? o.items ?? o.data;
  if (Array.isArray(list)) {
    return list
      .map(parseTipoTorneoCatalogo)
      .filter((t): t is TipoTorneoCatalogo => t !== null);
  }
  const nested = asRecord(o.data);
  if (nested) return parseTiposTorneoResponse(nested);
  return [];
}

function parseTorneoMontoItem(raw: unknown): TorneoMonto | null {
  const o = asRecord(raw);
  if (!o) return null;

  const tipoTorneo = asRecord(o.tipoTorneo);
  if (tipoTorneo) {
    const id = String(tipoTorneo.id ?? '');
    if (!id) return null;
    const montoRaw = o.monto;
    const monto =
      montoRaw == null || montoRaw === '' ? 0 : Number(montoRaw);
    if (!Number.isFinite(monto) || monto < 0) return null;
    const categoria = parseCategoriaTipoTorneo(tipoTorneo.categoria);
    const tipoPago = parseTipoPago(tipoTorneo.tipoPago);
    return {
      tipoTorneoId: id,
      codigo: tipoTorneo.codigo != null ? String(tipoTorneo.codigo) : undefined,
      descripcion:
        tipoTorneo.descripcion != null ? String(tipoTorneo.descripcion) : undefined,
      categoria,
      tipoPago: categoria === 'TORNEO' ? (tipoPago ?? 'TORNEO_COMPLETO') : tipoPago,
      monto,
    };
  }

  const id = String(o.tipoTorneoId ?? o.id ?? '');
  if (!id) return null;
  const monto = Number(o.monto);
  if (!Number.isFinite(monto) || monto < 0) return null;
  const categoria = parseCategoriaTipoTorneo(o.categoria);
  const tipoPago = parseTipoPago(o.tipoPago);
  return {
    tipoTorneoId: id,
    codigo: o.codigo != null ? String(o.codigo) : undefined,
    descripcion:
      o.descripcion != null
        ? String(o.descripcion)
        : o.label != null
          ? String(o.label)
          : undefined,
    categoria,
    tipoPago: categoria === 'TORNEO' ? tipoPago : tipoPago,
    monto,
  };
}

/** Normaliza GET/PUT /torneos/montos (MontosTipoTorneoResponse). */
export function parseTorneosMontosResponse(raw: unknown): MontosTorneoInforme {
  if (Array.isArray(raw)) {
    return {
      montos: raw
        .map(parseTorneoMontoItem)
        .filter((m): m is TorneoMonto => m !== null),
    };
  }

  const o = asRecord(raw);
  if (!o) return { montos: [] };

  const list = o.montos ?? o.items;
  if (Array.isArray(list)) {
    return {
      sedeId: o.sedeId != null ? String(o.sedeId) : undefined,
      montos: list
        .map(parseTorneoMontoItem)
        .filter((m): m is TorneoMonto => m !== null),
    };
  }

  const nested = asRecord(o.data);
  if (nested) return parseTorneosMontosResponse(nested);

  return { montos: [] };
}

export function buildTorneosMontosUpdatePayload(
  montos: Array<{ tipoTorneoId: string; monto: number }>,
  sedeId?: string
): MontosTorneoPayload {
  return {
    ...(sedeId ? { sedeId } : {}),
    montos: montos
      .filter((m) => m.tipoTorneoId && Number.isFinite(m.monto) && m.monto >= 0)
      .map((m) => ({ tipoTorneoId: m.tipoTorneoId, monto: Math.round(m.monto) })),
  };
}

export function labelTipoPagoTorneo(tipoPago?: TipoPagoTorneo): string {
  if (tipoPago === 'SEMANAL') return 'Por partido';
  if (tipoPago === 'TORNEO_COMPLETO') return 'Inscripción completa';
  return '—';
}

export function labelCategoriaTipoTorneo(categoria: CategoriaTipoTorneo): string {
  switch (categoria) {
    case 'TORNEO':
      return 'Torneos';
    case 'SANCION':
      return 'Sanciones';
    case 'PERMISO':
      return 'Permisos';
    case 'REGISTRO':
      return 'Registros';
    default:
      return categoria;
  }
}

export function mockTiposTorneoIniciales(): TipoTorneoCatalogo[] {
  return [
    {
      id: 'mock-tipo-lig-com',
      codigo: 'LIG-COM',
      descripcion: 'Liga inscripción completa',
      categoria: 'TORNEO',
      tipoPago: 'TORNEO_COMPLETO',
      activo: true,
    },
    {
      id: 'mock-tipo-lig-sem',
      codigo: 'LIG-SEM',
      descripcion: 'Liga cobro semanal / arbitraje por partido',
      categoria: 'TORNEO',
      tipoPago: 'SEMANAL',
      activo: true,
    },
    {
      id: 'mock-tipo-cop-com',
      codigo: 'COP-COM',
      descripcion: 'Copa inscripción completa',
      categoria: 'TORNEO',
      tipoPago: 'TORNEO_COMPLETO',
      activo: true,
    },
    {
      id: 'mock-tipo-int-sem',
      codigo: 'INT-SEM',
      descripcion: 'Torneo internacional por partido',
      categoria: 'TORNEO',
      tipoPago: 'SEMANAL',
      activo: true,
    },
    {
      id: 'mock-tipo-san-ama',
      codigo: 'SAN-AMA',
      descripcion: 'Sanción tarjeta amarilla',
      categoria: 'SANCION',
      activo: true,
    },
    {
      id: 'mock-tipo-san-roj',
      codigo: 'SAN-ROJ',
      descripcion: 'Sanción tarjeta roja',
      categoria: 'SANCION',
      activo: true,
    },
    {
      id: 'mock-tipo-san-mul',
      codigo: 'SAN-MUL',
      descripcion: 'Multa disciplinaria',
      categoria: 'SANCION',
      activo: true,
    },
    {
      id: 'mock-tipo-per-equ',
      codigo: 'PER-EQU',
      descripcion: 'Permiso de equipo',
      categoria: 'PERMISO',
      activo: true,
    },
    {
      id: 'mock-tipo-per-jug',
      codigo: 'PER-JUG',
      descripcion: 'Permiso de jugador',
      categoria: 'PERMISO',
      activo: true,
    },
    {
      id: 'mock-tipo-reg-equ',
      codigo: 'REG-EQU',
      descripcion: 'Registro de equipo',
      categoria: 'REGISTRO',
      activo: true,
    },
    {
      id: 'mock-tipo-reg-jug',
      codigo: 'REG-JUG',
      descripcion: 'Registro de jugador',
      categoria: 'REGISTRO',
      activo: true,
    },
  ];
}

export function mockTorneosMontosIniciales(): TorneoMonto[] {
  const montosPorCodigo: Record<string, number> = {
    'LIG-COM': 8500,
    'LIG-SEM': 450,
    'COP-COM': 12000,
    'INT-SEM': 500,
    'SAN-AMA': 150,
    'SAN-ROJ': 350,
    'SAN-MUL': 500,
    'PER-EQU': 200,
    'PER-JUG': 100,
    'REG-EQU': 800,
    'REG-JUG': 250,
  };
  return mockTiposTorneoIniciales().map((t) => ({
    tipoTorneoId: t.id,
    codigo: t.codigo,
    descripcion: t.descripcion,
    categoria: t.categoria,
    tipoPago: t.tipoPago,
    monto: montosPorCodigo[t.codigo] ?? 0,
  }));
}

export function mockMontosTorneoResponse(sedeId?: string): MontosTorneoInforme {
  return {
    sedeId: sedeId || 'mock-sede-cdmx',
    montos: mockTorneosMontosIniciales(),
  };
}

export function mockMontosTorneoResponseFromFlat(
  montos: TorneoMonto[],
  sedeId?: string
): Record<string, unknown> {
  return {
    sedeId: sedeId || 'mock-sede-cdmx',
    montos: montos.map((m) => ({
      tipoTorneo: {
        id: m.tipoTorneoId,
        codigo: m.codigo,
        descripcion: m.descripcion,
        categoria: m.categoria,
        ...(m.categoria === 'TORNEO' && m.tipoPago
          ? { tipoPago: m.tipoPago }
          : {}),
        activo: true,
      },
      monto: m.monto,
    })),
  };
}
