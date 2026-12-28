/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET/PUT/DELETE /nomina-admin/montos — personal administrativo por sede.
 */

export const NOMINA_ADMIN_MONTOS_ENDPOINT = '/nomina-admin/montos';

export interface NominaAdminMonto {
  id: string;
  usuarioId: string | null;
  nombre: string;
  email: string | null;
  rol: string | null;
  monto: number;
  notas: string | null;
  configuradoPor: string | null;
  updatedAt: string;
}

export interface NominaAdminDisponible {
  usuarioId: string;
  nombre: string;
  email: string;
  rol: string;
}

export interface NominaAdminMontosResponse {
  sedeId: string;
  catalogo: NominaAdminMonto[];
  disponibles: NominaAdminDisponible[];
}

export interface UpsertNominaAdminMontosPayload {
  sedeId?: string;
  montos: Array<{
    id?: string;
    usuarioId?: string | null;
    nombre: string;
    monto: number;
    notas?: string | null;
  }>;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function parseNominaAdminMonto(raw: unknown): NominaAdminMonto | null {
  const o = asRecord(raw);
  if (!o || o.id == null || o.nombre == null) return null;
  return {
    id: String(o.id),
    usuarioId: o.usuarioId != null ? String(o.usuarioId) : null,
    nombre: String(o.nombre),
    email: o.email != null ? String(o.email) : null,
    rol: o.rol != null ? String(o.rol) : null,
    monto: num(o.monto),
    notas: o.notas != null ? String(o.notas) : null,
    configuradoPor: o.configuradoPor != null ? String(o.configuradoPor) : null,
    updatedAt: o.updatedAt != null ? String(o.updatedAt) : '',
  };
}

function parseDisponible(raw: unknown): NominaAdminDisponible | null {
  const o = asRecord(raw);
  if (!o || o.usuarioId == null) return null;
  return {
    usuarioId: String(o.usuarioId),
    nombre: o.nombre != null ? String(o.nombre) : '',
    email: o.email != null ? String(o.email) : '',
    rol: o.rol != null ? String(o.rol) : '',
  };
}

export function parseNominaAdminMontosResponse(raw: unknown): NominaAdminMontosResponse {
  const o = asRecord(raw);
  const data = asRecord(o?.data) ?? o;
  const sedeId = data?.sedeId != null ? String(data.sedeId) : '';
  const catalogoRaw = Array.isArray(data?.catalogo) ? data!.catalogo : [];
  const disponiblesRaw = Array.isArray(data?.disponibles) ? data!.disponibles : [];
  return {
    sedeId,
    catalogo: catalogoRaw.map(parseNominaAdminMonto).filter((m): m is NominaAdminMonto => m != null),
    disponibles: disponiblesRaw
      .map(parseDisponible)
      .filter((d): d is NominaAdminDisponible => d != null),
  };
}

export function buildUpsertNominaAdminMontosPayload(
  montos: Array<{
    id?: string;
    usuarioId?: string | null;
    nombre: string;
    monto: number;
    notas?: string | null;
  }>,
  sedeId?: string
): UpsertNominaAdminMontosPayload {
  return {
    ...(sedeId ? { sedeId } : {}),
    montos: montos.map((m) => ({
      ...(m.id ? { id: m.id } : {}),
      ...(m.usuarioId ? { usuarioId: m.usuarioId } : { usuarioId: null }),
      nombre: m.nombre.trim(),
      monto: Math.max(0, Number(m.monto) || 0),
      ...(m.notas != null && String(m.notas).trim()
        ? { notas: String(m.notas).trim() }
        : { notas: null }),
    })),
  };
}
