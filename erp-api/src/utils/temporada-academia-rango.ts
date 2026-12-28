/**
 * Rango de meses de academia acotado a la temporada activa.
 * Si no hay temporada activa, retorna null y los servicios usan la lógica histórica.
 */

import db from '../config/database.js';

export type TemporadaAcademiaRango = {
  id: string;
  nombre: string;
  fechaInicio: string;
  fechaFin: string;
  mesDesde: string;
  mesHasta: string;
};

export function fechaToIsoMes(value: Date | string): string {
  if (typeof value === 'string') return value.slice(0, 7);
  return value.toISOString().slice(0, 7);
}

export function maxMes(a: string, b: string): string {
  return a >= b ? a : b;
}

export function minMes(a: string, b: string): string {
  return a <= b ? a : b;
}

export async function cargarTemporadaAcademiaActiva(): Promise<TemporadaAcademiaRango | null> {
  const t = await db.temporada.findFirst({
    where: { activa: true },
    orderBy: { fechaInicio: 'desc' },
    select: { id: true, nombre: true, fechaInicio: true, fechaFin: true },
  });
  if (!t) return null;
  return {
    id: t.id,
    nombre: t.nombre,
    fechaInicio: t.fechaInicio.toISOString().slice(0, 10),
    fechaFin: t.fechaFin.toISOString().slice(0, 10),
    mesDesde: fechaToIsoMes(t.fechaInicio),
    mesHasta: fechaToIsoMes(t.fechaFin),
  };
}

/**
 * Resuelve el calendario cobrable del alumno dentro de la temporada activa.
 * - mesDesde: max(alta cobrable, inicio temporada)
 * - mesHasta: min(referencia/now, fin temporada)
 * Sin temporada: aplica lookback `mesesMaximos` desde la referencia.
 */
export function resolverRangoMesesAcademia(opts: {
  mesDesdeAlta: string;
  mesHastaRef: string;
  temporada: TemporadaAcademiaRango | null;
  mesesMaximos?: number;
}): {
  mesDesde: string;
  mesHasta: string;
  mesActual: string;
} {
  const mesActual = opts.mesHastaRef;

  if (opts.temporada) {
    const mesDesde = maxMes(opts.mesDesdeAlta, opts.temporada.mesDesde);
    const mesHasta = minMes(opts.mesHastaRef, opts.temporada.mesHasta);
    return { mesDesde, mesHasta, mesActual };
  }

  const mesesMax = opts.mesesMaximos ?? 24;
  const [y, m] = opts.mesHastaRef.split('-').map(Number) as [number, number];
  let ny = y;
  let nm = m - (mesesMax - 1);
  while (nm < 1) {
    nm += 12;
    ny -= 1;
  }
  const limite = `${ny}-${String(nm).padStart(2, '0')}`;
  let mesDesde = opts.mesDesdeAlta < limite ? limite : opts.mesDesdeAlta;
  let mesHasta = opts.mesHastaRef;
  if (mesDesde > mesHasta) mesHasta = mesDesde;
  return { mesDesde, mesHasta, mesActual };
}

/** Tope de anticipos / meses futuros: fin de temporada o +N meses. */
export function topeAnticiposAcademia(
  mesHastaRef: string,
  temporada: TemporadaAcademiaRango | null,
  mesesAdelanteSinTemporada = 18
): string {
  if (temporada) return temporada.mesHasta;
  const [y, m] = mesHastaRef.split('-').map(Number) as [number, number];
  let ny = y;
  let nm = m + mesesAdelanteSinTemporada;
  while (nm > 12) {
    nm -= 12;
    ny += 1;
  }
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

export function metaTemporadaRespuesta(temporada: TemporadaAcademiaRango | null) {
  if (!temporada) return null;
  return {
    id: temporada.id,
    nombre: temporada.nombre,
    fechaInicio: temporada.fechaInicio,
    fechaFin: temporada.fechaFin,
    mesDesde: temporada.mesDesde,
    mesHasta: temporada.mesHasta,
  };
}
