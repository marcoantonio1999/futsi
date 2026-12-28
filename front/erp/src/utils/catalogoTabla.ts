/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Paginación y filtros de columna para catálogos (jugadores, equipos).
 */

export const CATALOGO_PAGE_SIZES = [10, 20, 50, 100] as const;
export type CatalogoPageSize = (typeof CATALOGO_PAGE_SIZES)[number];

export function normalizarTextoCatalogo(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function textoContiene(haystack: string | null | undefined, needle: string): boolean {
  const n = normalizarTextoCatalogo(needle);
  if (!n) return true;
  return normalizarTextoCatalogo(haystack ?? '').includes(n);
}

/** YYYY-MM-DD desde ISO o fecha local. */
export function fechaIsoDia(value: string | null | undefined): string | null {
  if (!value) return null;
  const s = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fechaEnRango(
  value: string | null | undefined,
  desde: string,
  hasta: string
): boolean {
  if (!desde.trim() && !hasta.trim()) return true;
  const dia = fechaIsoDia(value);
  if (!dia) return false;
  if (desde.trim() && dia < desde.trim()) return false;
  if (hasta.trim() && dia > hasta.trim()) return false;
  return true;
}

export function paginarCatalogo<T>(
  items: readonly T[],
  page: number,
  pageSize: number
): { pageItems: T[]; totalPages: number; page: number } {
  const size = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(items.length / size));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * size;
  return {
    pageItems: items.slice(start, start + size) as T[],
    totalPages,
    page: safePage,
  };
}

export function etiquetaFiltroActivo(v: '' | 'activo' | 'inactivo'): string {
  if (v === 'activo') return 'Activos';
  if (v === 'inactivo') return 'Inactivos';
  return 'Todos';
}
