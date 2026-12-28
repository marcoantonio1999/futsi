/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Eventos globales para refrescar en vivo los catálogos de descuentos
 * (academia y torneos) cuando se crea un nuevo tipo desde Gerencia → Catálogos.
 * Permite que los formularios de cobro muestren automáticamente los nuevos
 * descuentos sin recargar la página.
 */

export const EVENTO_DESCUENTOS_ACADEMIA = 'descuentos-academia:actualizados';
export const EVENTO_DESCUENTOS_TORNEO = 'descuentos-torneo:actualizados';

export function emitirDescuentosAcademiaActualizados(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(EVENTO_DESCUENTOS_ACADEMIA));
}

export function emitirDescuentosTorneoActualizados(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(EVENTO_DESCUENTOS_TORNEO));
}

export function suscribirDescuentosAcademia(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(EVENTO_DESCUENTOS_ACADEMIA, handler);
  return () => window.removeEventListener(EVENTO_DESCUENTOS_ACADEMIA, handler);
}

export function suscribirDescuentosTorneo(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(EVENTO_DESCUENTOS_TORNEO, handler);
  return () => window.removeEventListener(EVENTO_DESCUENTOS_TORNEO, handler);
}
