/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Formato de fechas ISO (YYYY-MM-DD) para UI.
 */

/** YYYY-MM-DD (o datetime ISO) → DD/MM/YYYY */
export function formatFechaISO(fecha: string): string {
  const day = String(fecha ?? '').trim().slice(0, 10);
  const [y, m, d] = day.split('-');
  return y && m && d && y.length === 4 ? `${d}/${m}/${y}` : fecha;
}

/** ISO datetime → HH:MM (es-MX). Sin valor válido → "—". */
export function formatHoraISO(iso?: string | null): string {
  if (!iso) return '—';
  const raw = String(iso).trim();
  if (!raw) return '—';
  const d = new Date(raw);
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  }
  const soloHora = raw.match(/(\d{1,2}):(\d{2})(?::\d{2})?/);
  if (soloHora) {
    return `${soloHora[1].padStart(2, '0')}:${soloHora[2]}`;
  }
  return '—';
}
