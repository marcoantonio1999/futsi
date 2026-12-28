/**
 * Preferencia de cobro habitual por alumno (localStorage).
 * Si el cajero cobra lo mismo varias veces, se autocompleta método/concepto/monto.
 */

import type { MetodoPago } from '../types';

const STORAGE_PREFIX = 'betis_habito_cobro_v1:';

export type HabitoCobroAlumno = {
  jugadorId: string;
  concepto: string;
  monto: number;
  metodoPago: MetodoPago;
  /** Veces consecutivas (o iguales) que se cobró este patrón. */
  rachas: number;
  actualizadoEn: string;
};

function key(jugadorId: string): string {
  return `${STORAGE_PREFIX}${jugadorId}`;
}

export function leerHabitoCobroAlumno(jugadorId: string): HabitoCobroAlumno | null {
  if (!jugadorId) return null;
  try {
    const raw = localStorage.getItem(key(jugadorId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<HabitoCobroAlumno>;
    if (
      typeof parsed.jugadorId !== 'string' ||
      parsed.jugadorId !== jugadorId ||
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
      jugadorId,
      concepto: parsed.concepto,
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

/** True si hay al menos 2 cobros iguales → conviene autocompletar por defecto. */
export function habitoCobroConfiable(habito: HabitoCobroAlumno | null | undefined): boolean {
  return Boolean(habito && habito.rachas >= 2 && habito.monto > 0.009);
}

export function guardarHabitoCobroAlumno(input: {
  jugadorId: string;
  concepto: string;
  monto: number;
  metodoPago: MetodoPago;
}): HabitoCobroAlumno | null {
  const jugadorId = input.jugadorId?.trim();
  const concepto = input.concepto?.trim();
  const monto = Math.round((Number(input.monto) || 0) * 100) / 100;
  const metodoPago = input.metodoPago;
  if (!jugadorId || !concepto || monto <= 0.009) return null;
  if (
    metodoPago !== 'EFECTIVO' &&
    metodoPago !== 'TRANSFERENCIA' &&
    metodoPago !== 'TARJETA'
  ) {
    return null;
  }

  const prev = leerHabitoCobroAlumno(jugadorId);
  const mismo =
    prev &&
    prev.concepto.toLowerCase() === concepto.toLowerCase() &&
    Math.abs(prev.monto - monto) < 0.02 &&
    prev.metodoPago === metodoPago;

  const next: HabitoCobroAlumno = {
    jugadorId,
    concepto,
    monto,
    metodoPago,
    rachas: mismo ? prev.rachas + 1 : 1,
    actualizadoEn: new Date().toISOString(),
  };
  try {
    localStorage.setItem(key(jugadorId), JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}
