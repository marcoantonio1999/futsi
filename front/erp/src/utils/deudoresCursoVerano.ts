/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { InscripcionCursoVerano } from '../api/cursosVeranoMappers';
import type { PagoCursoVerano } from '../api/cursoVeranoExtrasMappers';

export function mesActualIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Rango de meses YYYY-MM y fechas ISO desde/hasta (inclusive). */
export function rangoMesesDeudores(
  mesHasta: string,
  meses: number
): { mesDesde: string; mesHasta: string; desde: string; hasta: string } {
  const cant = Math.min(6, Math.max(1, meses));
  const [yFin, mFin] = mesHasta.split('-').map(Number);
  const finMes = new Date(yFin, mFin - 1, 1);
  const inicioMes = new Date(finMes.getFullYear(), finMes.getMonth() - (cant - 1), 1);
  const mesDesde = `${inicioMes.getFullYear()}-${String(inicioMes.getMonth() + 1).padStart(2, '0')}`;
  const ultimoDia = new Date(yFin, mFin, 0).getDate();
  const hasta = `${mesHasta}-${String(ultimoDia).padStart(2, '0')}`;
  const desde = `${mesDesde}-01`;
  return { mesDesde, mesHasta, desde, hasta };
}

export function fechaEnRango(fecha: string | undefined | null, desde: string, hasta: string): boolean {
  if (!fecha) return false;
  const f = fecha.slice(0, 10);
  return f >= desde && f <= hasta;
}

/** Inscripción con actividad o vigencia en el periodo seleccionado. */
export function inscripcionEnPeriodo(
  insc: InscripcionCursoVerano,
  pagos: PagoCursoVerano[],
  desde: string,
  hasta: string
): boolean {
  if (fechaEnRango(insc.createdAt, desde, hasta)) return true;
  if (fechaEnRango(insc.updatedAt, desde, hasta)) return true;
  return pagos.some((p) => p.inscripcionId === insc.id && fechaEnRango(p.fecha, desde, hasta));
}

export const PERIODOS_DEUDORES_CV: { value: number; label: string }[] = [
  { value: 1, label: 'Mes actual' },
  { value: 2, label: 'Últimos 2 meses' },
  { value: 3, label: 'Últimos 3 meses' },
  { value: 4, label: 'Últimos 4 meses' },
  { value: 5, label: 'Últimos 5 meses' },
  { value: 6, label: 'Últimos 6 meses' },
];
