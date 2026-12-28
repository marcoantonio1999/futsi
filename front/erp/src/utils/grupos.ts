/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Grupo } from '../types';

export function isGrupoActivo(g: Grupo): boolean {
  return g.activo !== false;
}

export function filterGruposActivos(grupos: Grupo[]): Grupo[] {
  return grupos.filter(isGrupoActivo);
}

export function resolveDefaultGrupoId(grupos: Grupo[]): string {
  return filterGruposActivos(grupos)[0]?.id ?? '';
}
