/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Sedes con flujo precarga → confirmación (pagos verificados).
 */

/** Misma regla que el backend (`sede-precarga-pagos.ts`). */
export function sedePermitePrecargaPagos(nombre?: string | null): boolean {
  return /naval/i.test((nombre ?? '').trim());
}
