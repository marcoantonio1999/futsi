/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET /usuarios/coaches — listar usuarios con rol ENTRENADOR.
 * http://74.208.219.66:3000/api-docs/#/Usuarios
 */

export const USUARIOS_COACHES_ENDPOINT = '/usuarios/coaches';

export interface UsuarioCoach {
  id: string;
  email: string;
  nombre: string;
  rol: string;
  sedeId: string | null;
  sedeNombre?: string | null;
  activo: boolean;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

export function parseUsuarioCoach(raw: unknown): UsuarioCoach | null {
  const o = asRecord(raw);
  if (!o || o.id == null) return null;
  const sede = asRecord(o.sede);
  return {
    id: String(o.id),
    email: o.email != null ? String(o.email) : '',
    nombre: o.nombre != null ? String(o.nombre) : '',
    rol: o.rol != null ? String(o.rol) : 'ENTRENADOR',
    sedeId: o.sedeId != null ? String(o.sedeId) : null,
    sedeNombre: sede?.nombre != null ? String(sede.nombre) : null,
    activo: o.activo !== false,
  };
}

export function parseUsuariosCoachesResponse(raw: unknown): UsuarioCoach[] {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(asRecord(raw)?.data)
      ? (asRecord(raw)!.data as unknown[])
      : [];
  return list.map(parseUsuarioCoach).filter((c): c is UsuarioCoach => c != null);
}
