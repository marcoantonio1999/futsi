/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Inscripción / alta tardía: habilita descuento con llave de autorización.
 */

export const DIA_INSCRIPCION_TARDIA_ACADEMIA = 20;

/** Día del mes (1–31) en America/Mexico_City. */
export function diaDelMesCdmx(fecha: string | Date): number {
  const d = typeof fecha === 'string' ? new Date(fecha.includes('T') ? fecha : `${fecha}T12:00:00`) : fecha;
  if (Number.isNaN(d.getTime())) return 0;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    day: 'numeric',
  }).formatToParts(d);
  const day = parts.find((p) => p.type === 'day')?.value;
  return day ? Number(day) : d.getUTCDate();
}

export function esInscripcionTardiaAcademia(
  fechaCobro: string | Date,
  umbralDia = DIA_INSCRIPCION_TARDIA_ACADEMIA
): boolean {
  return diaDelMesCdmx(fechaCobro) >= umbralDia;
}

function isoDiaCdmx(fecha: string | Date): string {
  const d = typeof fecha === 'string' ? new Date(fecha.includes('T') ? fecha : `${fecha}T12:00:00`) : fecha;
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return y && m && day ? `${y}-${m}-${day}` : '';
}

/** Torneo completo ya iniciado → alta tardía. */
export function esAltaTardiaTorneoCompleto(
  fechaInicioTorneo: string | null | undefined,
  tipoPago?: string | null
): boolean {
  if (!fechaInicioTorneo) return false;
  const tipo = String(tipoPago ?? '').toUpperCase();
  if (tipo && tipo !== 'TORNEO_COMPLETO' && tipo !== 'COMPLETO') return false;
  const inicio = isoDiaCdmx(fechaInicioTorneo);
  const hoy = isoDiaCdmx(new Date());
  return Boolean(inicio && hoy && inicio < hoy);
}

/** Cajero necesita llave si hay descuento y aplica regla de inscripción/alta tardía. */
export function requiereLlaveDescuentoTardio(opts: {
  montoDescuento: number;
  /** Academia: fecha del cobro. */
  fechaCobro?: string | Date | null;
  /** Torneo: fecha de inicio + tipo. */
  torneoFechaInicio?: string | null;
  torneoTipoPago?: string | null;
  /** Si el usuario puede generar llaves (admin/coord), no se le exige. */
  puedeGenerarLlaves?: boolean;
}): boolean {
  if (!(opts.montoDescuento > 0.009)) return false;
  if (opts.puedeGenerarLlaves) return false;
  if (opts.fechaCobro && esInscripcionTardiaAcademia(opts.fechaCobro)) return true;
  if (esAltaTardiaTorneoCompleto(opts.torneoFechaInicio, opts.torneoTipoPago)) return true;
  return false;
}
