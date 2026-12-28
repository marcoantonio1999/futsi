import {
  requiereSedeAsignada,
  tieneAccesoMultiSede,
} from '../constants/roles.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from './httpError.js';

/** Catálogo base (sedeId null) visible en todas las sedes; el resto solo en la sede donde se creó. */
export function filtroVisibleEnSede(sedeId: string): {
  OR: [{ sedeId: null }, { sedeId: string }];
} {
  return { OR: [{ sedeId: null }, { sedeId }] };
}

export function assertConceptoDeSede(user: AuthUser, sedeId: string | null | undefined): void {
  if (!sedeId) return;
  assertSedeAccess(user, sedeId);
}

export function assertSedeAccess(user: AuthUser, sedeId: string): void {
  if (tieneAccesoMultiSede(user.rol)) return;

  if (requiereSedeAsignada(user.rol)) {
    if (!user.sedeId) {
      throw httpError('El usuario no tiene una sede asignada.', 403);
    }
    if (user.sedeId !== sedeId) {
      throw httpError('No tienes acceso a esta sede.', 403);
    }
    return;
  }

  throw httpError('No tienes permisos para esta operación.', 403);
}

/**
 * Resuelve la sede concreta para operaciones que requieren una sede obligatoria.
 * - Roles de sede fijada: usan su sede asignada (rechaza si se pide otra).
 * - Roles multi-sede: deben indicar `sedeId`.
 */
export function resolverSedeObligatoria(user: AuthUser, sedeId?: string | undefined): string {
  if (requiereSedeAsignada(user.rol)) {
    if (!user.sedeId) throw httpError('El usuario no tiene una sede asignada.', 403);
    if (sedeId && sedeId !== user.sedeId) {
      throw httpError('No puedes gestionar recursos de otra sede.', 403);
    }
    return user.sedeId;
  }

  if (tieneAccesoMultiSede(user.rol)) {
    if (!sedeId) throw httpError('Debes indicar la sede (sedeId).', 400);
    return sedeId;
  }

  throw httpError('No tienes permisos para esta operación.', 403);
}

export function resolveSedeIdFilter(
  user: AuthUser,
  sedeId?: string | undefined
): string | undefined {
  if (requiereSedeAsignada(user.rol)) {
    if (!user.sedeId) {
      throw httpError('El usuario no tiene una sede asignada.', 403);
    }
    if (sedeId && sedeId !== user.sedeId) {
      throw httpError('No puedes consultar otra sede.', 403);
    }
    return user.sedeId;
  }

  return sedeId;
}
