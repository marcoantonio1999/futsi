/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET/PATCH /api/v1/auth/me — perfil del usuario autenticado
 * http://74.208.219.66:3000/api-docs/
 */

import {
  parseUsuarioAdmin,
  type UsuarioAdmin,
} from './adminUsuariosMappers';

export const AUTH_ME_ENDPOINT = '/api/v1/auth/me';

export interface MiPerfilSede {
  id: string;
  nombre: string;
}

export interface MiPerfil extends UsuarioAdmin {
  sede?: MiPerfilSede | null;
}

/** PATCH /api/v1/auth/me — UpdateMiPasswordRequest */
export interface UpdateMiPasswordPayload {
  passwordActual: string;
  passwordNuevo: string;
  passwordNuevoConfirmacion: string;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

export function parseMiPerfil(raw: unknown): MiPerfil | null {
  const o = asRecord(raw);
  if (!o) return null;
  const base = parseUsuarioAdmin(o);
  if (!base) return null;

  const sedeObj = asRecord(o.sede);
  const sede: MiPerfilSede | null = sedeObj?.id
    ? { id: String(sedeObj.id), nombre: String(sedeObj.nombre ?? '') }
    : null;

  return { ...base, sede };
}

export function validateUpdatePasswordPayload(
  payload: UpdateMiPasswordPayload
): string | null {
  if (!payload.passwordActual.trim()) {
    return 'Indica tu contraseña actual.';
  }
  if (payload.passwordNuevo.length < 8) {
    return 'La nueva contraseña debe tener al menos 8 caracteres.';
  }
  if (payload.passwordNuevo !== payload.passwordNuevoConfirmacion) {
    return 'La confirmación no coincide con la nueva contraseña.';
  }
  if (payload.passwordActual === payload.passwordNuevo) {
    return 'La nueva contraseña debe ser distinta a la actual.';
  }
  return null;
}
