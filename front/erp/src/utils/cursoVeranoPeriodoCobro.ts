/**
 * Periodos de cobro curso de verano: semanas (días hábiles lun–vie)
 * y rangos diarios; preview según monto (incl. medias unidades).
 */

import {
  dateASemanaISO,
  rangoSemanaISO,
  sumarSemanasISO,
  semanasEnRango,
} from './semanaISO';

const MESES_CORTO = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

/** Parse YYYY-MM-DD en calendario local (evita desfase UTC). */
export function parseFechaLocal(iso: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return new Date(`${iso.slice(0, 10)}T12:00:00`);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}

export function formatFechaISOLocal(d: Date): string {
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${mo}-${day}`;
}

export function formatDiaMes(iso: string): string {
  const d = parseFechaLocal(iso);
  return `${d.getDate()} ${MESES_CORTO[d.getMonth()]}`;
}

/** Lunes–viernes de la semana ISO (días hábiles del curso). */
export function rangoDiasHabilesSemana(semana: string): { desde: string; hasta: string } {
  const { desde } = rangoSemanaISO(semana);
  const lun = parseFechaLocal(desde);
  const vie = new Date(lun);
  vie.setDate(lun.getDate() + 4);
  return { desde: formatFechaISOLocal(lun), hasta: formatFechaISOLocal(vie) };
}

/** Etiqueta corta: «del 24 al 29 ago» o «del 28 ago al 2 sep». */
export function etiquetaRangoDias(desde: string, hasta: string): string {
  if (!desde) return '';
  if (!hasta || hasta === desde) return formatDiaMes(desde);
  const a = parseFechaLocal(desde);
  const b = parseFechaLocal(hasta);
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) {
    return `del ${a.getDate()} al ${b.getDate()} ${MESES_CORTO[a.getMonth()]}`;
  }
  return `del ${formatDiaMes(desde)} al ${formatDiaMes(hasta)}`;
}

export function etiquetaSemanaHabil(semana: string): string {
  const r = rangoDiasHabilesSemana(semana);
  return `${etiquetaRangoDias(r.desde, r.hasta)} (${semana})`;
}

/** Suma días calendario a YYYY-MM-DD. */
export function sumarDiasISO(fecha: string, dias: number): string {
  const d = parseFechaLocal(fecha);
  d.setDate(d.getDate() + dias);
  return formatFechaISOLocal(d);
}

export function diasEntreInclusive(desde: string, hasta: string): number {
  if (!desde || !hasta || hasta < desde) return 1;
  const a = parseFechaLocal(desde).getTime();
  const b = parseFechaLocal(hasta).getTime();
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
}

/** Unidades exactas que cubre un monto (p. ej. 1.5 = semana y media). */
export function unidadesDesdeMonto(monto: number, tarifa: number): number {
  if (tarifa <= 0 || monto <= 0) return 0;
  return Math.round((monto / tarifa) * 1000) / 1000;
}

/** Cantidad entera a enviar al API (ceil de unidades; mín. 1). */
export function cantidadDesdeMonto(monto: number, tarifa: number): number {
  const u = unidadesDesdeMonto(monto, tarifa);
  if (u <= 0) return 1;
  return Math.max(1, Math.ceil(u - 1e-9));
}

export function formatearUnidades(unidades: number, esDiario: boolean): string {
  const unidad = esDiario ? 'día' : 'semana';
  const plural = esDiario ? 'días' : 'semanas';
  if (unidades <= 0) return `0 ${plural}`;
  if (Math.abs(unidades - 0.5) < 0.05) return `½ ${unidad}`;
  if (Math.abs(unidades - 1.5) < 0.05) return `1½ ${plural}`;
  if (Math.abs(unidades - Math.round(unidades)) < 0.05) {
    const n = Math.round(unidades);
    return `${n} ${n === 1 ? unidad : plural}`;
  }
  const txt = Number.isInteger(unidades) ? String(unidades) : unidades.toFixed(1);
  return `${txt} ${plural}`;
}

export function periodoCubiertoSemanal(
  semanaInicio: string,
  cantidadEntera: number,
  unidadesExactas?: number
): { desde: string; hasta: string; etiqueta: string; detalleUnidades: string } {
  const n = Math.max(1, cantidadEntera);
  const primera = rangoDiasHabilesSemana(semanaInicio);
  const ultimaSemana = n <= 1 ? semanaInicio : sumarSemanasISO(semanaInicio, n - 1);
  const ultima = rangoDiasHabilesSemana(ultimaSemana);
  const desde = primera.desde;
  const hasta = ultima.hasta;
  const u = unidadesExactas ?? n;
  const detalleUnidades = formatearUnidades(u, false);
  const etiqueta =
    n <= 1 && u < 1
      ? `${detalleUnidades} · ${etiquetaRangoDias(desde, hasta)}`
      : `${detalleUnidades} · ${etiquetaRangoDias(desde, hasta)}`;
  return { desde, hasta, etiqueta, detalleUnidades };
}

export function periodoCubiertoDiario(
  fechaInicio: string,
  cantidadEntera: number,
  unidadesExactas?: number
): { desde: string; hasta: string; etiqueta: string; detalleUnidades: string } {
  const n = Math.max(1, cantidadEntera);
  const desde = fechaInicio.slice(0, 10);
  const u = unidadesExactas ?? n;
  // Media unidad: el “hasta” es el mismo día de inicio.
  const diasCalendario =
    u < 1 ? 1 : Math.max(1, Math.ceil(u - 1e-9));
  const hasta = sumarDiasISO(desde, diasCalendario - 1);
  const detalleUnidades = formatearUnidades(u, true);
  const etiqueta =
    hasta === desde
      ? `${detalleUnidades} · ${formatDiaMes(desde)}`
      : `${detalleUnidades} · ${etiquetaRangoDias(desde, hasta)}`;
  return { desde, hasta, etiqueta, detalleUnidades };
}

/** Semanas del curso para el selector (con etiqueta de días hábiles). */
export function semanasOpcionesCurso(curso: {
  fechaInicio?: string | null;
  fechaFin?: string | null;
}): { value: string; label: string }[] {
  const desde = curso.fechaInicio?.slice(0, 10);
  const hasta = curso.fechaFin?.slice(0, 10);
  const semanas =
    desde && hasta
      ? semanasEnRango(desde, hasta)
      : [dateASemanaISO(new Date())];
  const actual = dateASemanaISO(new Date());
  const set = new Set(semanas);
  if (!set.has(actual)) {
    semanas.push(actual);
    semanas.sort();
  }
  return semanas.map((s) => ({
    value: s,
    label: etiquetaSemanaHabil(s),
  }));
}

/** Texto para historial / concepto de cobro. */
export function etiquetaPeriodoPagoHistorial(opts: {
  concepto: string;
  cantidad?: number | null;
  semana?: string | null;
  fechaInicio?: string | null;
  monto?: number;
  montoBruto?: number;
  tarifaRef?: number;
}): string | null {
  const concepto = String(opts.concepto || '').toUpperCase();
  const cant = Math.max(1, opts.cantidad ?? 1);
  const credito = opts.montoBruto ?? opts.monto ?? 0;
  const tarifa = opts.tarifaRef ?? 0;
  const unidades =
    tarifa > 0 && credito > 0 ? unidadesDesdeMonto(credito, tarifa) : cant;

  if (concepto === 'SEMANAL' && opts.semana) {
    return periodoCubiertoSemanal(opts.semana, cant, unidades).etiqueta;
  }
  if (concepto === 'DIARIO' && opts.fechaInicio) {
    return periodoCubiertoDiario(opts.fechaInicio, cant, unidades).etiqueta;
  }
  return null;
}
