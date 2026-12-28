/**
 * Reglas de inscripción / alta tardía que habilitan descuento con llave de autorización.
 */

/** Día del mes a partir del cual se considera inscripción tardía en academia (CDMX). */
export const DIA_INSCRIPCION_TARDIA_ACADEMIA = 20;

/** Fecha local YYYY-MM-DD o Date → día del mes (1–31) en zona America/Mexico_City. */
export function diaDelMesCdmx(fecha: Date | string): number {
  const d = typeof fecha === 'string' ? new Date(fecha) : fecha;
  if (Number.isNaN(d.getTime())) return 0;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    day: 'numeric',
  }).formatToParts(d);
  const day = parts.find((p) => p.type === 'day')?.value;
  return day ? Number(day) : d.getDate();
}

/** Academia: cobro en los últimos días del mes (día ≥ umbral). */
export function esInscripcionTardiaAcademia(
  fechaCobro: Date | string,
  umbralDia = DIA_INSCRIPCION_TARDIA_ACADEMIA
): boolean {
  const dia = diaDelMesCdmx(fechaCobro);
  return dia >= umbralDia;
}

/** Torneo completo: el torneo ya inició (fechaInicio estrictamente anterior a hoy CDMX). */
export function esAltaTardiaTorneoCompleto(
  fechaInicioTorneo: Date | string | null | undefined,
  tipoPago?: string | null,
  ahora: Date = new Date()
): boolean {
  if (!fechaInicioTorneo) return false;
  const tipo = String(tipoPago ?? '').toUpperCase();
  if (tipo && tipo !== 'TORNEO_COMPLETO' && tipo !== 'COMPLETO') return false;

  const inicio = typeof fechaInicioTorneo === 'string' ? new Date(fechaInicioTorneo) : fechaInicioTorneo;
  if (Number.isNaN(inicio.getTime())) return false;

  const hoyParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(ahora);
  const y = hoyParts.find((p) => p.type === 'year')?.value;
  const m = hoyParts.find((p) => p.type === 'month')?.value;
  const d = hoyParts.find((p) => p.type === 'day')?.value;
  const hoyIso = y && m && d ? `${y}-${m}-${d}` : ahora.toISOString().slice(0, 10);

  const iniParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(inicio);
  const yi = iniParts.find((p) => p.type === 'year')?.value;
  const mi = iniParts.find((p) => p.type === 'month')?.value;
  const di = iniParts.find((p) => p.type === 'day')?.value;
  const inicioIso = yi && mi && di ? `${yi}-${mi}-${di}` : inicio.toISOString().slice(0, 10);

  return inicioIso < hoyIso;
}
