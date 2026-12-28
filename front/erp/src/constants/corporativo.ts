/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Entidad virtual "Corporativo" — egresos de oficina central (aparte de sedes operativas).
 */

import { Sede, User } from '../types';
import { filterSedesForUser } from '../utils/roles';

/** Id reservado en UI; no es una sede física del catálogo API. */
export const ENTIDAD_CORPORATIVO_ID = '__entidad_corporativo__';

export const ENTIDAD_CORPORATIVO: Sede = {
  id: ENTIDAD_CORPORATIVO_ID,
  nombre: 'Corporativo',
  ciudad: 'Oficina central',
  direccion: 'Egresos corporativos (OTR, PAP, SER, MAN, …)',
};

export function isEntidadCorporativo(sedeId: string): boolean {
  return sedeId === ENTIDAD_CORPORATIVO_ID;
}

/** Sedes reales del API para imputar el gasto corporativo. */
export function sedesImputacionCorporativo(user: User, sedes: Sede[]): Sede[] {
  const reales = sedes.filter((s) => !isEntidadCorporativo(s.id));
  if (user.rol === 'administrador') return reales;
  return filterSedesForUser(user, reales);
}

export function resolveSedeImputacionInicial(user: User, sedes: Sede[]): string {
  const allowed = sedesImputacionCorporativo(user, sedes);
  if (user.sedeId && allowed.some((s) => s.id === user.sedeId)) {
    return user.sedeId;
  }
  return allowed[0]?.id || '';
}
