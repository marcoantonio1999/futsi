import { httpError } from './httpError.js';

/** Convierte una fecha a semana ISO `YYYY-Www`. */
export function semanaIsoDeFecha(fecha: Date): string {
  const d = new Date(Date.UTC(fecha.getFullYear(), fecha.getMonth(), fecha.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Rango [inicio, fin] inclusive de una semana ISO. */
export function rangoSemanaIso(semana: string): { desde: Date; hasta: Date; semana: string } {
  const match = semana.match(/^(\d{4})-W(\d{2})$/i);
  if (!match) throw httpError('semana debe tener formato YYYY-Www (ej. 2026-W27).', 400);

  const year = Number(match[1]);
  const week = Number(match[2]);
  if (week < 1 || week > 53) throw httpError('Número de semana inválido.', 400);

  const simple = new Date(Date.UTC(year, 0, 1 + (week - 1) * 7));
  const dow = simple.getUTCDay();
  const diff = dow <= 4 ? dow - 1 : dow - 8;
  const desde = new Date(simple);
  desde.setUTCDate(simple.getUTCDate() - diff);
  desde.setUTCHours(0, 0, 0, 0);

  const hasta = new Date(desde);
  hasta.setUTCDate(desde.getUTCDate() + 6);
  hasta.setUTCHours(23, 59, 59, 999);

  return { desde, hasta, semana: `${year}-W${String(week).padStart(2, '0')}` };
}

/** Suma n semanas a una semana ISO. */
export function sumarSemanasIso(semana: string, cantidad: number): string {
  const { desde } = rangoSemanaIso(semana);
  const d = new Date(desde);
  d.setUTCDate(d.getUTCDate() + cantidad * 7);
  return semanaIsoDeFecha(d);
}

/** Suma días a una fecha (UTC midnight). */
export function sumarDias(fecha: Date, dias: number): Date {
  const d = new Date(Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth(), fecha.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + dias);
  return d;
}
