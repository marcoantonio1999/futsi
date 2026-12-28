/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Semanas ISO (YYYY-Www) para filtros de curso de verano / reportes.
 */

export function dateASemanaISO(d: Date): string {
  const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Lunes y domingo de la semana ISO (fechas YYYY-MM-DD). */
export function rangoSemanaISO(semana: string): { desde: string; hasta: string } {
  const m = /^(\d{4})-W(\d{2})$/.exec(semana);
  if (!m) {
    const hoy = new Date().toISOString().slice(0, 10);
    return { desde: hoy, hasta: hoy };
  }
  const year = Number(m[1]);
  const week = Number(m[2]);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const day = jan4.getUTCDay() || 7;
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - day + 1 + (week - 1) * 7);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  const fmt = (dt: Date) => dt.toISOString().slice(0, 10);
  return { desde: fmt(monday), hasta: fmt(sunday) };
}

export function semanaActualISO(): string {
  return dateASemanaISO(new Date());
}

/** Semanas ISO únicas entre dos fechas (inclusive), ordenadas. */
export function semanasEnRango(desde: string, hasta: string): string[] {
  const inicio = desde.slice(0, 10);
  const fin = hasta.slice(0, 10);
  if (!inicio || !fin || inicio > fin) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  const d = new Date(`${inicio}T12:00:00`);
  const end = new Date(`${fin}T12:00:00`);
  while (d <= end) {
    const sem = dateASemanaISO(d);
    if (!seen.has(sem)) {
      seen.add(sem);
      out.push(sem);
    }
    d.setDate(d.getDate() + 7);
  }
  return out;
}

/** Semana por defecto dentro de un listado (actual si aplica, si no la más reciente del curso). */
export function semanaPorDefectoEnLista(semanas: string[]): string {
  if (semanas.length === 0) return semanaActualISO();
  const actual = semanaActualISO();
  if (semanas.includes(actual)) return actual;
  if (actual < semanas[0]!) return semanas[0]!;
  return semanas[semanas.length - 1]!;
}

/** Etiqueta legible para una semana ISO. */
export function etiquetaSemana(semana: string): string {
  const r = rangoSemanaISO(semana);
  return `${semana} (${r.desde} → ${r.hasta})`;
}

/** Texto para conceptoDetalle de nómina coaches. */
export function detalleSemanaNomina(semana: string): string {
  return `Semana ${etiquetaSemana(semana)}`;
}

/** Semanas ISO alrededor de una base (p. ej. selector de nómina). */
export function opcionesSemanasCercanas(
  centro: string = semanaActualISO(),
  atras = 4,
  adelante = 1
): string[] {
  const out: string[] = [];
  for (let i = -atras; i <= adelante; i++) {
    out.push(sumarSemanasISO(centro, i));
  }
  return out;
}

/** Suma n semanas a una semana ISO `YYYY-Www`. */
export function sumarSemanasISO(semana: string, cantidad: number): string {
  const { desde } = rangoSemanaISO(semana);
  const d = new Date(`${desde}T12:00:00`);
  d.setDate(d.getDate() + cantidad * 7);
  return dateASemanaISO(d);
}
