/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET/PUT /nomina-coaches/montos — nómina individual por coach y sede.
 * Rubros: sueldo + sueldoExtra + viaticos = monto (total).
 */

export const NOMINA_COACHES_MONTOS_ENDPOINT = '/nomina-coaches/montos';
export const NOMINA_COACHES_REGISTRAR_ENDPOINT = '/nomina-coaches/registrar';

export interface NominaCoachMonto {
  entrenadorId: string;
  nombre: string;
  email: string;
  activo: boolean;
  sedeAsignadaId: string | null;
  sedeAsignadaNombre: string | null;
  /** Total = sueldo + sueldoExtra + viaticos. */
  monto: number | null;
  sueldo: number | null;
  sueldoExtra: number | null;
  viaticos: number | null;
  notas: string | null;
  configuradoPor: string | null;
  updatedAt: string | null;
  enCatalogo?: boolean;
}

export interface NominaCoachDisponible {
  entrenadorId: string;
  nombre: string;
  email: string;
  sedeAsignadaId: string | null;
  sedeAsignadaNombre: string | null;
}

export interface NominaCoachesMontosResponse {
  sedeId: string;
  montos: NominaCoachMonto[];
  catalogo: NominaCoachMonto[];
  disponibles: NominaCoachDisponible[];
}

export interface UpsertNominaCoachesMontosPayload {
  sedeId?: string;
  montos: Array<{
    entrenadorId: string;
    sueldo: number;
    sueldoExtra: number;
    viaticos: number;
    monto: number;
    nombre?: string;
    notas?: string | null;
  }>;
}

export interface RegistrarCoachNominaPayload {
  sedeId?: string;
  nombre: string;
  email: string;
  password?: string;
  sueldo: number;
  sueldoExtra?: number;
  viaticos?: number;
  /** @deprecated Preferir rubros; se envía como total. */
  monto?: number;
  notas?: string | null;
}

export interface RegistrarCoachNominaResponse extends NominaCoachesMontosResponse {
  entrenadorId: string;
  passwordTemporal?: string;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function num(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Normaliza rubros y calcula el total. */
export function totalRubrosNominaCoach(opts: {
  sueldo?: number | null;
  sueldoExtra?: number | null;
  viaticos?: number | null;
  monto?: number | null;
}): { sueldo: number; sueldoExtra: number; viaticos: number; monto: number } {
  const tieneRubros =
    opts.sueldo != null || opts.sueldoExtra != null || opts.viaticos != null;
  const sueldo = Math.max(
    0,
    Math.round((tieneRubros ? Number(opts.sueldo) || 0 : Number(opts.monto) || 0) * 100) / 100
  );
  const sueldoExtra = Math.max(
    0,
    Math.round((tieneRubros ? Number(opts.sueldoExtra) || 0 : 0) * 100) / 100
  );
  const viaticos = Math.max(
    0,
    Math.round((tieneRubros ? Number(opts.viaticos) || 0 : 0) * 100) / 100
  );
  return {
    sueldo,
    sueldoExtra,
    viaticos,
    monto: Math.round((sueldo + sueldoExtra + viaticos) * 100) / 100,
  };
}

export function parseNominaCoachMonto(raw: unknown): NominaCoachMonto | null {
  const o = asRecord(raw);
  if (!o || o.entrenadorId == null) return null;
  const montoLegacy = num(o.monto);
  const rubros = totalRubrosNominaCoach({
    sueldo: num(o.sueldo),
    sueldoExtra: num(o.sueldoExtra),
    viaticos: num(o.viaticos),
    monto: montoLegacy,
  });
  const enCatalogo =
    o.enCatalogo === true ||
    (montoLegacy != null && o.enCatalogo !== false) ||
    (rubros.monto > 0 && o.enCatalogo !== false);
  // Si el API no mandó rubros y solo hay monto, sueldo = monto.
  const sinRubrosApi = o.sueldo == null && o.sueldoExtra == null && o.viaticos == null;
  return {
    entrenadorId: String(o.entrenadorId),
    nombre: o.nombre != null ? String(o.nombre) : '',
    email: o.email != null ? String(o.email) : '',
    activo: o.activo !== false,
    sedeAsignadaId: o.sedeAsignadaId != null ? String(o.sedeAsignadaId) : null,
    sedeAsignadaNombre: o.sedeAsignadaNombre != null ? String(o.sedeAsignadaNombre) : null,
    monto: montoLegacy != null || enCatalogo ? (sinRubrosApi ? montoLegacy : rubros.monto) : null,
    sueldo: sinRubrosApi
      ? montoLegacy
      : o.sueldo != null || enCatalogo
        ? rubros.sueldo
        : null,
    sueldoExtra: sinRubrosApi ? (montoLegacy != null ? 0 : null) : rubros.sueldoExtra,
    viaticos: sinRubrosApi ? (montoLegacy != null ? 0 : null) : rubros.viaticos,
    notas: o.notas != null ? String(o.notas) : null,
    configuradoPor: o.configuradoPor != null ? String(o.configuradoPor) : null,
    updatedAt: o.updatedAt != null ? String(o.updatedAt) : null,
    enCatalogo,
  };
}

function parseDisponible(raw: unknown): NominaCoachDisponible | null {
  const o = asRecord(raw);
  if (!o || o.entrenadorId == null) return null;
  return {
    entrenadorId: String(o.entrenadorId),
    nombre: o.nombre != null ? String(o.nombre) : '',
    email: o.email != null ? String(o.email) : '',
    sedeAsignadaId: o.sedeAsignadaId != null ? String(o.sedeAsignadaId) : null,
    sedeAsignadaNombre: o.sedeAsignadaNombre != null ? String(o.sedeAsignadaNombre) : null,
  };
}

export function parseNominaCoachesMontosResponse(raw: unknown): NominaCoachesMontosResponse {
  const o = asRecord(raw);
  const data = asRecord(o?.data) ?? o;
  const sedeId = data?.sedeId != null ? String(data.sedeId) : '';
  const list = Array.isArray(data?.montos) ? data!.montos : [];
  const montos = list.map(parseNominaCoachMonto).filter((m): m is NominaCoachMonto => m != null);

  const catalogoRaw = Array.isArray(data?.catalogo) ? data!.catalogo : null;
  const catalogo = catalogoRaw
    ? catalogoRaw.map(parseNominaCoachMonto).filter((m): m is NominaCoachMonto => m != null)
    : montos.filter((m) => m.enCatalogo || m.monto != null);

  const disponiblesRaw = Array.isArray(data?.disponibles) ? data!.disponibles : null;
  const disponibles = disponiblesRaw
    ? disponiblesRaw.map(parseDisponible).filter((d): d is NominaCoachDisponible => d != null)
    : montos
        .filter((m) => !m.enCatalogo && m.monto == null)
        .map((m) => ({
          entrenadorId: m.entrenadorId,
          nombre: m.nombre,
          email: m.email,
          sedeAsignadaId: m.sedeAsignadaId,
          sedeAsignadaNombre: m.sedeAsignadaNombre,
        }));

  return { sedeId, montos, catalogo, disponibles };
}

export function buildUpsertNominaCoachesMontosPayload(
  montos: Array<{
    entrenadorId: string;
    sueldo?: number;
    sueldoExtra?: number;
    viaticos?: number;
    monto?: number;
    nombre?: string;
    notas?: string | null;
  }>,
  sedeId?: string
): UpsertNominaCoachesMontosPayload {
  return {
    ...(sedeId ? { sedeId } : {}),
    montos: montos.map((m) => {
      const rubros = totalRubrosNominaCoach(m);
      return {
        entrenadorId: m.entrenadorId,
        sueldo: rubros.sueldo,
        sueldoExtra: rubros.sueldoExtra,
        viaticos: rubros.viaticos,
        monto: rubros.monto,
        ...(m.nombre?.trim() ? { nombre: m.nombre.trim() } : {}),
        ...(m.notas != null && String(m.notas).trim()
          ? { notas: String(m.notas).trim() }
          : { notas: null }),
      };
    }),
  };
}

export function parseRegistrarCoachNominaResponse(
  raw: unknown
): RegistrarCoachNominaResponse {
  const base = parseNominaCoachesMontosResponse(raw);
  const o = asRecord(raw);
  const data = asRecord(o?.data) ?? o;
  const passwordTemporal =
    data?.passwordTemporal != null ? String(data.passwordTemporal) : undefined;
  const entrenadorId =
    data?.entrenadorId != null
      ? String(data.entrenadorId)
      : base.catalogo[0]?.entrenadorId || '';
  return {
    ...base,
    entrenadorId,
    ...(passwordTemporal ? { passwordTemporal } : {}),
  };
}
