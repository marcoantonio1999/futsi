/**
 * Preferencia de egreso habitual por sede + origen (localStorage).
 * Si el cajero registra el mismo gasto varias veces, se autocompleta.
 */

import type { MetodoPago } from '../types';
import type { OrigenNotaPago } from '../api/notasPagoMappers';

const STORAGE_PREFIX = 'betis_habito_egreso_v1:';

export type HabitoEgresoSede = {
  sedeId: string;
  origen: OrigenNotaPago | string;
  concepto: string;
  conceptoPresetId: string;
  clave: string;
  monto: number;
  metodoPago: MetodoPago;
  rachas: number;
  actualizadoEn: string;
};

function key(sedeId: string, origen: string): string {
  return `${STORAGE_PREFIX}${origen}:${sedeId}`;
}

export function leerHabitoEgresoSede(
  sedeId: string,
  origen: string
): HabitoEgresoSede | null {
  if (!sedeId || !origen) return null;
  try {
    const raw = localStorage.getItem(key(sedeId, origen));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<HabitoEgresoSede>;
    if (
      typeof parsed.sedeId !== 'string' ||
      parsed.sedeId !== sedeId ||
      typeof parsed.concepto !== 'string' ||
      typeof parsed.monto !== 'number' ||
      !(parsed.monto > 0) ||
      (parsed.metodoPago !== 'EFECTIVO' &&
        parsed.metodoPago !== 'TRANSFERENCIA' &&
        parsed.metodoPago !== 'TARJETA')
    ) {
      return null;
    }
    return {
      sedeId,
      origen: String(parsed.origen ?? origen),
      concepto: parsed.concepto,
      conceptoPresetId: typeof parsed.conceptoPresetId === 'string' ? parsed.conceptoPresetId : '',
      clave: typeof parsed.clave === 'string' ? parsed.clave : '',
      monto: Math.round(parsed.monto * 100) / 100,
      metodoPago: parsed.metodoPago,
      rachas: typeof parsed.rachas === 'number' && parsed.rachas > 0 ? parsed.rachas : 1,
      actualizadoEn:
        typeof parsed.actualizadoEn === 'string' ? parsed.actualizadoEn : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function habitoEgresoConfiable(habito: HabitoEgresoSede | null | undefined): boolean {
  return Boolean(habito && habito.rachas >= 2 && habito.monto > 0.009);
}

export function guardarHabitoEgresoSede(input: {
  sedeId: string;
  origen: string;
  concepto: string;
  conceptoPresetId?: string;
  clave?: string;
  monto: number;
  metodoPago: MetodoPago;
}): HabitoEgresoSede | null {
  const sedeId = input.sedeId?.trim();
  const origen = input.origen?.trim();
  const concepto = input.concepto?.trim();
  const monto = Math.round((Number(input.monto) || 0) * 100) / 100;
  const metodoPago = input.metodoPago;
  if (!sedeId || !origen || !concepto || monto <= 0.009) return null;
  if (
    metodoPago !== 'EFECTIVO' &&
    metodoPago !== 'TRANSFERENCIA' &&
    metodoPago !== 'TARJETA'
  ) {
    return null;
  }

  const prev = leerHabitoEgresoSede(sedeId, origen);
  const mismo =
    prev &&
    prev.concepto === concepto &&
    Math.abs(prev.monto - monto) < 0.02 &&
    prev.metodoPago === metodoPago;

  const next: HabitoEgresoSede = {
    sedeId,
    origen,
    concepto,
    conceptoPresetId: input.conceptoPresetId?.trim() || prev?.conceptoPresetId || '',
    clave: input.clave?.trim() || prev?.clave || '',
    monto,
    metodoPago,
    rachas: mismo ? prev.rachas + 1 : 1,
    actualizadoEn: new Date().toISOString(),
  };
  try {
    localStorage.setItem(key(sedeId, origen), JSON.stringify(next));
  } catch {
    /* ignore quota */
  }
  return next;
}
