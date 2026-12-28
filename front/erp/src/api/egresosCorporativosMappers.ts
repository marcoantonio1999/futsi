/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Mapeo para GET/POST /egresos-corporativos (Swagger Filial PostgreSQL API).
 * Documentación: http://74.208.219.66:3000/api-docs/
 */

import { RegistroFinanciero } from '../types';
import { ApiMovimiento, isoDateOnly } from './mappers';
import { ETIQUETAS_EGRESO_CORPORATIVO } from '../constants/estadoResultados';
import { getClaveEgresoCorporativo } from '../constants/pagos';

/** Claves permitidas en POST /egresos-corporativos (OpenAPI). */
export const CLAVES_EGRESO_CORPORATIVO_API = [
  'OTR',
  'PAP',
  'SER',
  'MAN',
  'MEJ',
  'TRA',
  'PRE',
  'REM',
  'TOR',
  'DEP',
] as const;

export type ClaveEgresoCorporativoApi = (typeof CLAVES_EGRESO_CORPORATIVO_API)[number];

export interface ClaveCorporativaCatalogo {
  clave: string;
  label: string;
  montoSugerido?: number;
}

export interface ApiEgresosCorporativosResumen {
  total: number;
  transacciones: number;
  porClave: Record<string, number>;
}

export interface EgresoCorporativoPorSede {
  sedeId: string;
  sedeNombre: string;
  total: number;
  transacciones: number;
  porClave: Record<string, number>;
}

/** Respuesta de GET /egresos-corporativos/resumen */
export interface EgresosCorporativosResumenInforme {
  periodo: { desde: string; hasta: string };
  clavesPermitidas: string[];
  sedes: EgresoCorporativoPorSede[];
  totales: ApiEgresosCorporativosResumen;
}

export interface ApiEgresoCorporativoItem {
  id: string;
  clave?: string | null;
  categoria?: string | null;
  concepto: string;
  monto: number;
  fecha: string;
  metodoPago?: string | null;
  sedeId?: string | null;
  sedeNombre?: string | null;
  registradoPor?: string | null;
  recibo?: string | null;
  responsable?: string | null;
  createdAt?: string | null;
}

export interface PostEgresoCorporativoPayload {
  clave: string;
  concepto: string;
  monto: number;
  fecha: string;
  sedeId: string;
  metodoPago?: string;
  recibo?: string;
  responsable?: string;
  registradoPor?: string;
}

export function labelClaveCorporativa(clave: string): string {
  return (
    ETIQUETAS_EGRESO_CORPORATIVO[clave] ||
    getClaveEgresoCorporativo(clave)?.label ||
    clave
  );
}

/** GET /egresos-corporativos/claves → { claves: string[] } */
export function parseClavesCorporativasResponse(raw: unknown): ClaveCorporativaCatalogo[] {
  let claves: string[] = [];
  if (Array.isArray(raw)) {
    claves = raw.map(String);
  } else if (typeof raw === 'object' && raw !== null) {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.claves)) {
      claves = obj.claves.map(String);
    } else if (Array.isArray(obj.data)) {
      claves = obj.data.map(String);
    }
  }
  if (claves.length === 0) {
    claves = [...CLAVES_EGRESO_CORPORATIVO_API];
  }
  return claves.map((clave) => {
    const local = getClaveEgresoCorporativo(clave);
    return {
      clave,
      label: labelClaveCorporativa(clave),
      montoSugerido: local?.montoSugerido,
    };
  });
}

function parseResumenTotales(raw: unknown): ApiEgresosCorporativosResumen {
  if (typeof raw !== 'object' || raw === null) {
    return { total: 0, transacciones: 0, porClave: {} };
  }
  const o = raw as Record<string, unknown>;
  return {
    total: Number(o.total) || 0,
    transacciones: Number(o.transacciones) || 0,
    porClave: (o.porClave as Record<string, number>) || {},
  };
}

/** GET /egresos-corporativos/resumen */
export function parseEgresosCorporativosResumen(raw: unknown): EgresosCorporativosResumenInforme {
  const empty: EgresosCorporativosResumenInforme = {
    periodo: { desde: '', hasta: '' },
    clavesPermitidas: [...CLAVES_EGRESO_CORPORATIVO_API],
    sedes: [],
    totales: { total: 0, transacciones: 0, porClave: {} },
  };
  if (typeof raw !== 'object' || raw === null) return empty;

  const data = raw as Record<string, unknown>;
  const periodo = (data.periodo as { desde?: string; hasta?: string }) || {};
  const sedesRaw = Array.isArray(data.sedes) ? data.sedes : [];
  const sedes: EgresoCorporativoPorSede[] = sedesRaw.map((s) => {
    const row = s as Record<string, unknown>;
    return {
      sedeId: String(row.sedeId || ''),
      sedeNombre: String(row.sedeNombre || 'Sede'),
      total: Number(row.total) || 0,
      transacciones: Number(row.transacciones) || 0,
      porClave: (row.porClave as Record<string, number>) || {},
    };
  });

  return {
    periodo: {
      desde: String(periodo.desde || ''),
      hasta: String(periodo.hasta || ''),
    },
    clavesPermitidas: Array.isArray(data.clavesPermitidas)
      ? data.clavesPermitidas.map(String)
      : [...CLAVES_EGRESO_CORPORATIVO_API],
    sedes,
    totales: parseResumenTotales(data.totales ?? data),
  };
}

export function mapApiEgresoCorporativoItemToRegistro(
  m: ApiEgresoCorporativoItem | ApiMovimiento
): RegistroFinanciero {
  const fecha = isoDateOnly(
    typeof m.fecha === 'string' ? m.fecha : (m as ApiMovimiento).fecha
  );
  return {
    id: m.id,
    sedeId: m.sedeId || '',
    seccion: 'gasto_corporativo',
    fecha,
    clave: m.clave || undefined,
    nombre: 'sedeNombre' in m ? m.sedeNombre || undefined : (m as ApiMovimiento).nombre || undefined,
    concepto: m.concepto,
    monto: m.monto,
    recibo: m.recibo || undefined,
    responsable: m.responsable || undefined,
    metodoPago: (m.metodoPago as RegistroFinanciero['metodoPago']) || undefined,
    registradoPor: m.registradoPor || 'Sistema',
    creadoEn:
      ('createdAt' in m && m.createdAt) ||
      ('createdAt' in (m as ApiMovimiento) && (m as ApiMovimiento).createdAt) ||
      `${fecha}T12:00:00.000Z`,
  };
}

export function mapApiEgresoCorporativoToRegistro(m: ApiMovimiento): RegistroFinanciero {
  return mapApiEgresoCorporativoItemToRegistro(m as ApiEgresoCorporativoItem);
}

export function mapRegistroToEgresoCorporativoPayload(
  registro: Omit<RegistroFinanciero, 'id' | 'creadoEn'>
): PostEgresoCorporativoPayload {
  const payload: PostEgresoCorporativoPayload = {
    clave: (registro.clave || 'OTR').toUpperCase(),
    concepto: registro.concepto,
    monto: registro.monto,
    fecha: registro.fecha,
    sedeId: registro.sedeId,
    registradoPor: registro.registradoPor,
  };
  if (registro.responsable) payload.responsable = registro.responsable;
  if (registro.recibo) payload.recibo = registro.recibo;
  if (registro.metodoPago) payload.metodoPago = registro.metodoPago;
  return payload;
}
