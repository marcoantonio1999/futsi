/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Deudores de la academia. Swagger Filial PostgreSQL API
 * http://74.208.219.66:3000/api-docs/ — GET /api/v1/alumnos/deudores
 * (esquema DeudoresAcademiaResponse / DeudorAcademiaItem).
 */

export interface DeudorMesAdeudo {
  mes: string;
  mesLabel: string;
  montoExigible: number;
}

export interface DeudorAcademia {
  alumnoId: string;
  nombre: string;
  apellido: string;
  nombreCompleto: string;
  telefono?: string | null;
  /** False si el alumno está inactivo o de baja. */
  activo?: boolean;
  estatusPago?: string;
  grupo?: { id: string; nombre: string; sedeId: string } | null;
  tarifaMensual: number;
  totalAdeudoPendiente: number;
  totalMesesConAdeudo: number;
  mesesAdeudo: DeudorMesAdeudo[];
  /** True si es jugador de clase muestra (prueba). */
  esPrueba?: boolean;
}

export interface DeudoresAcademiaResult {
  mesDesde: string;
  mesHasta: string;
  meses: number;
  sedeId?: string | null;
  grupoId?: string | null;
  /** Filtro aplicado: solo adeudo de este mes (YYYY-MM). */
  mesAdeudo?: string | null;
  /** Filtro aplicado: solo deuda de Liga Local. */
  soloLiga?: boolean;
  totalDeudores: number;
  totalAdeudoPendiente: number;
  deudores: DeudorAcademia[];
  temporada?: {
    id: string;
    nombre: string;
    fechaInicio: string;
    fechaFin: string;
    mesDesde: string;
    mesHasta: string;
  } | null;
}

export interface DeudoresAcademiaQuery {
  sedeId?: string;
  grupoId?: string;
  mesHasta?: string;
  meses?: number;
  /** Solo quienes deben mensualidad de este mes (YYYY-MM). */
  mesAdeudo?: string;
  /** Solo quienes deben Liga Local. */
  soloLiga?: boolean;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function parseDeudor(raw: unknown): DeudorAcademia | null {
  const o = asRecord(raw);
  if (!o) return null;
  const alumnoId = String(o.alumnoId ?? o.id ?? '');
  if (!alumnoId) return null;
  const nombre = String(o.nombre ?? '');
  const apellido = String(o.apellido ?? '');
  const grupo = asRecord(o.grupo);
  const mesesAdeudo = Array.isArray(o.mesesAdeudo)
    ? o.mesesAdeudo
        .map((m) => {
          const mo = asRecord(m);
          if (!mo) return null;
          return {
            mes: String(mo.mes ?? ''),
            mesLabel: String(mo.mesLabel ?? mo.mes ?? ''),
            montoExigible: num(mo.montoExigible),
          };
        })
        .filter((m): m is DeudorMesAdeudo => m !== null)
    : [];
  return {
    alumnoId,
    nombre,
    apellido,
    nombreCompleto:
      o.nombreCompleto != null
        ? String(o.nombreCompleto)
        : [nombre, apellido].filter(Boolean).join(' '),
    telefono: o.telefono != null ? String(o.telefono) : null,
    activo: o.activo !== false && String(o.estatusPago ?? '') !== 'INACTIVO',
    estatusPago: o.estatusPago != null ? String(o.estatusPago) : undefined,
    grupo: grupo
      ? {
          id: String(grupo.id ?? ''),
          nombre: String(grupo.nombre ?? ''),
          sedeId: String(grupo.sedeId ?? ''),
        }
      : null,
    tarifaMensual: num(o.tarifaMensual),
    totalAdeudoPendiente: num(o.totalAdeudoPendiente),
    totalMesesConAdeudo: num(o.totalMesesConAdeudo),
    mesesAdeudo,
    esPrueba: o.esPrueba === true,
  };
}

/** Acepta la respuesta cruda (envuelta en {data} o no) y la normaliza. */
export function parseDeudoresAcademia(raw: unknown): DeudoresAcademiaResult {
  let o = asRecord(raw);
  if (o && 'data' in o && asRecord(o.data)) o = asRecord(o.data);
  const deudores = o && Array.isArray(o.deudores)
    ? o.deudores.map(parseDeudor).filter((d): d is DeudorAcademia => d !== null)
    : [];
  return {
    mesDesde: o?.mesDesde != null ? String(o.mesDesde) : '',
    mesHasta: o?.mesHasta != null ? String(o.mesHasta) : '',
    meses: num(o?.meses),
    sedeId: o?.sedeId != null ? String(o.sedeId) : null,
    grupoId: o?.grupoId != null ? String(o.grupoId) : null,
    mesAdeudo:
      o?.mesAdeudo != null && String(o.mesAdeudo).trim() ? String(o.mesAdeudo).trim() : null,
    soloLiga: o?.soloLiga === true,
    totalDeudores: o?.totalDeudores != null ? num(o.totalDeudores) : deudores.length,
    totalAdeudoPendiente: num(o?.totalAdeudoPendiente),
    deudores,
    temporada: (() => {
      const t = asRecord(o?.temporada);
      if (!t?.id) return o?.temporada === null ? null : undefined;
      return {
        id: String(t.id),
        nombre: String(t.nombre ?? ''),
        fechaInicio: String(t.fechaInicio ?? '').slice(0, 10),
        fechaFin: String(t.fechaFin ?? '').slice(0, 10),
        mesDesde: String(t.mesDesde ?? t.fechaInicio ?? '').slice(0, 7),
        mesHasta: String(t.mesHasta ?? t.fechaFin ?? '').slice(0, 7),
      };
    })(),
  };
}
