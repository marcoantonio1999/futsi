import { semanaIsoDeFecha } from './semana-iso.js';

/** Detecta ticket de nómina coaches a partir del comprobante. */
export function esNotaEgresoNominaCoaches(opts: {
  tipoComprobante?: string | null;
  concepto?: string | null;
  conceptoDetalle?: string | null;
}): boolean {
  if (opts.tipoComprobante !== 'EGRESO') return false;
  if (/clave\s+coa\b/i.test(opts.conceptoDetalle ?? '')) return true;
  return /^n[oó]mina\b/i.test((opts.concepto ?? '').trim());
}

/**
 * Etiqueta de semana pagada: prioriza «Semana YYYY-Www (…)» en conceptoDetalle;
 * si no hay, usa la semana ISO de la fecha de pago.
 */
export function etiquetaSemanaNominaDesdeNota(
  conceptoDetalle?: string | null,
  fechaPago?: Date | string | null
): string | null {
  const m = (conceptoDetalle ?? '').match(/Semana\s+(\d{4}-W\d{2})(?:\s*\(([^)]+)\))?/i);
  if (m) {
    return m[2] ? `Semana ${m[1]} (${m[2]})` : `Semana ${m[1]}`;
  }
  if (!fechaPago) return null;
  const d = typeof fechaPago === 'string' ? new Date(fechaPago) : fechaPago;
  if (Number.isNaN(d.getTime())) return null;
  return `Semana ${semanaIsoDeFecha(d)}`;
}
