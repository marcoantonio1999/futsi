/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Deudores del curso de verano — GET /cursos-verano/deudores (cuando exista en API).
 */

import type { AdeudosInscritoCursoVerano } from './cursoVeranoExtrasMappers';

export interface DeudorCursoVerano {
  inscripcionId: string;
  cursoVeranoId: string;
  cursoNombre: string;
  nombre: string;
  apellido: string;
  nombreCompleto: string;
  telefono?: string | null;
  padreTutor?: string | null;
  modalidadLabel: string;
  estatusPago?: string;
  esAlumnoAcademia: boolean;
  adeudoInscripcion: number;
  adeudoCuota: number;
  /** Adeudo bruto antes de descuentos. */
  totalAdeudoBruto?: number;
  totalDescuentos?: number;
  totalAdeudoPendiente: number;
  saldoAFavor?: number;
  conceptosPendientes: string[];
}

export interface DeudoresCursoVeranoResult {
  mesDesde: string;
  mesHasta: string;
  meses: number;
  sedeId: string;
  cursoVeranoId?: string | null;
  totalDeudores: number;
  totalAdeudoPendiente: number;
  deudores: DeudorCursoVerano[];
}

export interface DeudoresCursoVeranoQuery {
  sedeId: string;
  cursoVeranoId?: string;
  mesHasta?: string;
  meses?: number;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function totalAdeudoInscritoCurso(adeudos: AdeudosInscritoCursoVerano): {
  inscripcion: number;
  cuota: number;
  total: number;
  totalBruto: number;
  totalDescuentos: number;
  conceptos: string[];
} {
  const conceptos: string[] = [];
  let inscripcion = 0;
  let cuota = 0;
  let totalBruto = 0;
  let totalDescuentos = 0;

  const addLinea = (linea: AdeudosInscritoCursoVerano['inscripcion'], label: string) => {
    const neto = linea?.montoAPagar ?? linea?.pendiente ?? 0;
    if (!linea || neto <= 0) return;
    const bruto = linea.pendiente > 0 ? linea.pendiente : Math.max(0, linea.precio - linea.pagado);
    const desc = linea.descuentos ?? Math.max(0, bruto - neto);
    conceptos.push(label);
    totalBruto += bruto > 0 ? bruto : neto;
    totalDescuentos += desc;
    if (label === 'INSCRIPCION') inscripcion += neto;
    else cuota += neto;
  };

  if (adeudos.lineas?.length) {
    for (const l of adeudos.lineas) {
      if (l.pendiente > 0) {
        addLinea(l, String(l.concepto));
      }
    }
  } else {
    addLinea(adeudos.inscripcion, 'INSCRIPCION');
    addLinea(adeudos.cuotaActual, String(adeudos.cuotaActual?.concepto ?? 'CUOTA'));
  }

  const total =
    adeudos.montoAPagar ??
    (totalBruto > 0 ? Math.max(0, totalBruto - (adeudos.totalDescuentos ?? totalDescuentos)) : inscripcion + cuota);

  return {
    inscripcion,
    cuota,
    total,
    totalBruto: adeudos.totalFalta ?? totalBruto,
    totalDescuentos: adeudos.totalDescuentos ?? totalDescuentos,
    conceptos,
  };
}

function parseDeudor(raw: unknown): DeudorCursoVerano | null {
  const o = asRecord(raw);
  if (!o) return null;
  const inscripcionId = String(o.inscripcionId ?? o.id ?? '');
  const cursoVeranoId = String(o.cursoVeranoId ?? '');
  if (!inscripcionId || !cursoVeranoId) return null;
  const nombre = String(o.nombre ?? '');
  const apellido = String(o.apellido ?? '');
  return {
    inscripcionId,
    cursoVeranoId,
    cursoNombre: String(o.cursoNombre ?? ''),
    nombre,
    apellido,
    nombreCompleto:
      o.nombreCompleto != null
        ? String(o.nombreCompleto)
        : [nombre, apellido].filter(Boolean).join(' '),
    telefono: o.telefono != null ? String(o.telefono) : null,
    padreTutor: o.padreTutor != null ? String(o.padreTutor) : null,
    modalidadLabel: String(o.modalidadLabel ?? ''),
    estatusPago: o.estatusPago != null ? String(o.estatusPago) : undefined,
    esAlumnoAcademia: o.esAlumnoAcademia === true,
    adeudoInscripcion: num(o.adeudoInscripcion),
    adeudoCuota: num(o.adeudoCuota),
    totalAdeudoPendiente: num(o.totalAdeudoPendiente),
    saldoAFavor: num(o.saldoAFavor) > 0 ? num(o.saldoAFavor) : undefined,
    conceptosPendientes: Array.isArray(o.conceptosPendientes)
      ? o.conceptosPendientes.map(String)
      : [],
  };
}

export function parseDeudoresCursoVerano(raw: unknown): DeudoresCursoVeranoResult {
  let o = asRecord(raw);
  if (o && 'data' in o && asRecord(o.data)) o = asRecord(o.data);
  const deudores = o && Array.isArray(o.deudores)
    ? o.deudores.map(parseDeudor).filter((d): d is DeudorCursoVerano => d !== null)
    : [];
  return {
    mesDesde: o?.mesDesde != null ? String(o.mesDesde) : '',
    mesHasta: o?.mesHasta != null ? String(o.mesHasta) : '',
    meses: num(o?.meses) || 1,
    sedeId: o?.sedeId != null ? String(o.sedeId) : '',
    cursoVeranoId: o?.cursoVeranoId != null ? String(o.cursoVeranoId) : null,
    totalDeudores: o?.totalDeudores != null ? num(o.totalDeudores) : deudores.length,
    totalAdeudoPendiente: num(o?.totalAdeudoPendiente),
    deudores,
  };
}
