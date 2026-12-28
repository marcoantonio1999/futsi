/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cursos de verano. http://74.208.219.66:3000/api-docs/#/Cursos%20de%20verano
 */

import type { MetodoPago, RegistroBajaCatalogo } from '../types';
import { parseBajaRegistro } from '../utils/activoEstado';
import type { NotaPagoResumen } from './notasPagoMappers';
import { parseNotaPagoResumen } from './notasPagoMappers';

export const CURSOS_VERANO_ENDPOINT = '/cursos-verano';

export type ModalidadAsistenciaVerano = 'SEMANAL' | 'DIARIO';

export type EstatusInscripcionCurso =
  | 'AL_CORRIENTE'
  | 'DEUDOR'
  | 'INACTIVO'
  | 'PAUSA_AUTORIZADA';

export interface CursoVerano {
  id: string;
  nombre: string;
  sedeId: string | null;
  sedeNombre: string | null;
  precioSemanal: number;
  precioInscripcion: number;
  precioDiario: number;
  fechaInicio: string | null;
  fechaFin: string | null;
  inscritos: number;
  inscritosSemanal: number;
  inscritosDiario: number;
  activo: boolean;
  createdAt?: string;
  updatedAt?: string;
  bajaRegistro?: RegistroBajaCatalogo | null;
}

export interface InscripcionCursoVerano {
  id: string;
  cursoVeranoId: string;
  alumnoId: string | null;
  esAlumnoAcademia: boolean;
  nombre: string;
  apellido: string;
  fechaNac: string | null;
  telefono: string | null;
  padreTutor: string | null;
  padreTutor2: string | null;
  padreTutor2Telefono: string | null;
  modalidadAsistencia: ModalidadAsistenciaVerano;
  modalidadLabel: string;
  precioReferencia: number | null;
  estatusPago: EstatusInscripcionCurso;
  kitBienvenidaEntregado: boolean;
  kitBienvenidaLabel: string;
  activo: boolean;
  createdAt?: string;
  updatedAt?: string;
  bajaRegistro?: RegistroBajaCatalogo | null;
}

export interface InscripcionesCursoResumen {
  total: number;
  semanal: number;
  diario: number;
  precioSemanal: number;
  precioDiario: number;
  kitBienvenida: {
    entregados: number;
    pendientes: number;
  };
}

export interface InscripcionesCursoResult {
  resumen: InscripcionesCursoResumen;
  inscripciones: InscripcionCursoVerano[];
}

/** Resultado de búsqueda de inscrito en un curso concreto (p. ej. todos los cursos de la sede). */
export interface InscripcionCursoVeranoBusqueda {
  inscripcion: InscripcionCursoVerano;
  cursoId: string;
  cursoNombre: string;
}

export interface MovimientoCursoVerano {
  id: string;
  esEgreso: boolean;
  flujo?: 'ingreso' | 'egreso';
  tipo?: string;
  clave: string | null;
  categoria: string | null;
  concepto: string;
  nombre: string | null;
  responsable?: string | null;
  registradoPor?: string | null;
  recibo?: string | null;
  monto: number;
  fecha: string;
  metodoPago?: MetodoPago;
  esDescuento?: boolean;
  inscripcionId?: string | null;
  notaPago?: NotaPagoResumen | null;
  createdAt?: string;
}

export interface MovimientosCursoResult {
  totalIngresos: number;
  totalEgresos: number;
  neto: number;
  cantidad: number;
  movimientos: MovimientoCursoVerano[];
  items: MovimientoCursoVerano[];
  ingresos: MovimientoCursoVerano[];
  gastos: MovimientoCursoVerano[];
}

export interface GastosCursoResult {
  total: number;
  cantidad: number;
  gastos: MovimientoCursoVerano[];
  movimientos: MovimientoCursoVerano[];
  items: MovimientoCursoVerano[];
}

export interface IngresosCursoResult {
  total: number;
  cantidad: number;
  ingresos: MovimientoCursoVerano[];
  movimientos: MovimientoCursoVerano[];
  items: MovimientoCursoVerano[];
}

export type MovimientosCursoQueryParams = {
  tipo?: 'ingreso' | 'egreso' | 'gasto' | 'EGRESO' | 'INGRESO';
  flujo?: 'ingreso' | 'egreso';
  desde?: string;
  hasta?: string;
  semana?: string;
  clave?: string;
  metodoPago?: MetodoPago;
  inscripcionId?: string;
  q?: string;
};

export interface CopiarAlumnosResult {
  copiados: number;
  omitidosYaInscritos: number;
  totalCandidatos: number;
  /** Alumnos recién copiados / reactivados (para abrir cobro). */
  alumnoIds: string[];
}

export function etiquetaModalidadVerano(m: ModalidadAsistenciaVerano): string {
  return m === 'DIARIO' ? 'Por día' : 'Por semana';
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function num(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Number(v) || 0;
  return 0;
}

function strOrNull(v: unknown): string | null {
  return v != null && v !== '' ? String(v) : null;
}

function isoDateOnly(v: unknown): string {
  const s = v != null ? String(v) : '';
  return s.slice(0, 10);
}

function normEstatus(v: unknown): EstatusInscripcionCurso {
  const s = v != null ? String(v).toUpperCase() : '';
  if (s === 'DEUDOR' || s === 'INACTIVO' || s === 'PAUSA_AUTORIZADA') return s;
  return 'AL_CORRIENTE';
}

function normModalidad(v: unknown): ModalidadAsistenciaVerano {
  return v != null && String(v).toUpperCase() === 'DIARIO' ? 'DIARIO' : 'SEMANAL';
}

function kitBienvenidaLabelDe(entregado: boolean): string {
  return entregado ? 'Entregado' : 'Pendiente';
}

function parseKitBienvenidaResumen(
  res: Record<string, unknown>,
  inscripciones: InscripcionCursoVerano[]
): InscripcionesCursoResumen['kitBienvenida'] {
  const kit = asRecord(res.kitBienvenida);
  if (kit) {
    return {
      entregados: num(kit.entregados),
      pendientes: num(kit.pendientes),
    };
  }
  const entregados = inscripciones.filter((i) => i.kitBienvenidaEntregado).length;
  return {
    entregados,
    pendientes: inscripciones.length - entregados,
  };
}

function unwrap(raw: unknown): unknown {
  const root = asRecord(raw);
  if (root && 'data' in root) return root.data;
  return raw;
}

export function parseCursoVerano(raw: unknown): CursoVerano {
  const o = asRecord(raw) ?? {};
  const precioSemanal = num(o.precioSemanal) || num(o.costo);
  const precioDiario = num(o.precioDiario);
  const precioInscripcion = num(o.precioInscripcion);
  return {
    id: o.id != null ? String(o.id) : '',
    nombre: o.nombre != null ? String(o.nombre) : 'Curso de verano',
    sedeId: strOrNull(o.sedeId),
    sedeNombre: strOrNull(o.sedeNombre),
    precioSemanal,
    precioInscripcion,
    precioDiario,
    fechaInicio: o.fechaInicio != null ? isoDateOnly(o.fechaInicio) : null,
    fechaFin: o.fechaFin != null ? isoDateOnly(o.fechaFin) : null,
    inscritos: num(o.inscritos),
    inscritosSemanal: num(o.inscritosSemanal),
    inscritosDiario: num(o.inscritosDiario),
    activo: o.activo !== false,
    createdAt: o.createdAt != null ? String(o.createdAt) : undefined,
    updatedAt: o.updatedAt != null ? String(o.updatedAt) : undefined,
    bajaRegistro: parseBajaRegistro(o.bajaRegistro),
  };
}

export function parseCursosVerano(raw: unknown): CursoVerano[] {
  const data = unwrap(raw);
  const lista = Array.isArray(data) ? data : [];
  return lista.map(parseCursoVerano);
}

export function parseInscripcionCurso(raw: unknown): InscripcionCursoVerano {
  const o = asRecord(raw) ?? {};
  const modalidad = normModalidad(o.modalidadAsistencia);
  const kitEntregado = o.kitBienvenidaEntregado === true;
  return {
    id: o.id != null ? String(o.id) : '',
    cursoVeranoId: o.cursoVeranoId != null ? String(o.cursoVeranoId) : '',
    alumnoId: strOrNull(o.alumnoId),
    esAlumnoAcademia: o.esAlumnoAcademia === true || o.alumnoId != null,
    nombre: o.nombre != null ? String(o.nombre) : '',
    apellido: o.apellido != null ? String(o.apellido) : '',
    fechaNac: strOrNull(o.fechaNac),
    telefono: strOrNull(o.telefono),
    padreTutor: strOrNull(o.padreTutor),
    padreTutor2: strOrNull(o.padreTutor2),
    padreTutor2Telefono: strOrNull(o.padreTutor2Telefono),
    modalidadAsistencia: modalidad,
    modalidadLabel:
      o.modalidadLabel != null
        ? String(o.modalidadLabel)
        : etiquetaModalidadVerano(modalidad),
    precioReferencia: o.precioReferencia != null ? num(o.precioReferencia) : null,
    estatusPago: normEstatus(o.estatusPago),
    kitBienvenidaEntregado: kitEntregado,
    kitBienvenidaLabel:
      o.kitBienvenidaLabel != null
        ? String(o.kitBienvenidaLabel)
        : kitBienvenidaLabelDe(kitEntregado),
    activo: o.activo !== false,
    createdAt: o.createdAt != null ? String(o.createdAt) : undefined,
    updatedAt: o.updatedAt != null ? String(o.updatedAt) : undefined,
    bajaRegistro: parseBajaRegistro(o.bajaRegistro),
  };
}

export function parseInscripcionesCursoResult(raw: unknown): InscripcionesCursoResult {
  const data = unwrap(raw);
  if (Array.isArray(data)) {
    const inscripciones = data.map(parseInscripcionCurso);
    const semanal = inscripciones.filter((i) => i.modalidadAsistencia === 'SEMANAL').length;
    const diario = inscripciones.filter((i) => i.modalidadAsistencia === 'DIARIO').length;
    return {
      resumen: {
        total: inscripciones.length,
        semanal,
        diario,
        precioSemanal: 0,
        precioDiario: 0,
        kitBienvenida: parseKitBienvenidaResumen({}, inscripciones),
      },
      inscripciones,
    };
  }
  const o = asRecord(data) ?? {};
  const res = asRecord(o.resumen) ?? {};
  const lista = Array.isArray(o.inscripciones) ? (o.inscripciones as unknown[]) : [];
  const inscripciones = lista.map(parseInscripcionCurso);
  return {
    resumen: {
      total: num(res.total) || inscripciones.length,
      semanal: num(res.semanal),
      diario: num(res.diario),
      precioSemanal: num(res.precioSemanal),
      precioDiario: num(res.precioDiario),
      kitBienvenida: parseKitBienvenidaResumen(res, inscripciones),
    },
    inscripciones,
  };
}

function listaMovimientosCruda(data: Record<string, unknown>): unknown[] {
  if (Array.isArray(data.movimientos)) return data.movimientos as unknown[];
  if (Array.isArray(data.gastos)) return data.gastos as unknown[];
  if (Array.isArray(data.ingresos)) return data.ingresos as unknown[];
  if (Array.isArray(data.items)) return data.items as unknown[];
  return [];
}

function ordenarMovimientos(items: MovimientoCursoVerano[]): MovimientoCursoVerano[] {
  return [...items].sort(
    (a, b) =>
      b.fecha.localeCompare(a.fecha) ||
      (b.createdAt ?? '').localeCompare(a.createdAt ?? '') ||
      b.id.localeCompare(a.id)
  );
}

export function parseMovimientoCurso(raw: unknown): MovimientoCursoVerano {
  const o = asRecord(raw) ?? {};
  const tipo = o.tipo != null ? String(o.tipo) : '';
  const flujoRaw = o.flujo != null ? String(o.flujo).toLowerCase() : '';
  const metodo = o.metodoPago != null ? String(o.metodoPago) : undefined;
  const esDescuento =
    o.esDescuento === true || /descuento/i.test(tipo) || /descuento/i.test(String(o.clave ?? ''));
  const esEgreso =
    flujoRaw === 'egreso' ||
    (/egreso|gasto|nomina|retiro/i.test(tipo) && !esDescuento);
  const notaPago = parseNotaPagoResumen(o.notaPago);
  const recibo = notaPago?.folio ?? strOrNull(o.recibo);
  return {
    id: o.id != null ? String(o.id) : `mov-${Math.random().toString(36).slice(2)}`,
    esEgreso,
    flujo: esEgreso ? 'egreso' : 'ingreso',
    tipo: tipo || undefined,
    esDescuento,
    clave: strOrNull(o.clave),
    categoria: strOrNull(o.categoria),
    concepto: o.concepto != null ? String(o.concepto) : '',
    nombre: strOrNull(o.nombre),
    responsable: strOrNull(o.responsable),
    registradoPor: strOrNull(o.registradoPor),
    recibo,
    monto: num(o.monto),
    fecha: isoDateOnly(o.fecha),
    metodoPago: (metodo as MetodoPago) || undefined,
    inscripcionId: strOrNull(o.inscripcionId ?? o.inscripcionCursoVeranoId),
    notaPago,
    createdAt: o.createdAt != null ? String(o.createdAt) : undefined,
  };
}

export function parseMovimientosCurso(raw: unknown): MovimientosCursoResult {
  const data = asRecord(unwrap(raw)) ?? {};
  const movimientos = ordenarMovimientos(listaMovimientosCruda(data).map(parseMovimientoCurso));
  const ingresos = Array.isArray(data.ingresos)
    ? ordenarMovimientos((data.ingresos as unknown[]).map(parseMovimientoCurso))
    : movimientos.filter((m) => !m.esEgreso);
  const gastos = Array.isArray(data.gastos)
    ? ordenarMovimientos((data.gastos as unknown[]).map(parseMovimientoCurso))
    : movimientos.filter((m) => m.esEgreso);
  const items = Array.isArray(data.items)
    ? ordenarMovimientos((data.items as unknown[]).map(parseMovimientoCurso))
    : movimientos;
  const totalIngresos =
    num(data.totalIngresos) ||
    ingresos.reduce((acc, m) => acc + m.monto, 0);
  const totalEgresos =
    num(data.totalEgresos) ||
    gastos.reduce((acc, m) => acc + m.monto, 0);
  return {
    totalIngresos,
    totalEgresos,
    neto: num(data.neto) || num(data.total) || totalIngresos - totalEgresos,
    cantidad: num(data.cantidad) || movimientos.length || items.length,
    movimientos: movimientos.length ? movimientos : items,
    items: items.length ? items : movimientos,
    ingresos,
    gastos,
  };
}

export function parseGastosCurso(raw: unknown): GastosCursoResult {
  const data = asRecord(unwrap(raw)) ?? {};
  const gastos = ordenarMovimientos(listaMovimientosCruda(data).map(parseMovimientoCurso));
  const total =
    num(data.total) ||
    num(data.totalEgresos) ||
    gastos.reduce((acc, m) => acc + m.monto, 0);
  return {
    total,
    cantidad: num(data.cantidad) || gastos.length,
    gastos,
    movimientos: gastos,
    items: gastos,
  };
}

export function parseIngresosCurso(raw: unknown): IngresosCursoResult {
  const data = asRecord(unwrap(raw)) ?? {};
  const ingresos = ordenarMovimientos(listaMovimientosCruda(data).map(parseMovimientoCurso));
  const total =
    num(data.total) ||
    num(data.totalIngresos) ||
    ingresos.reduce((acc, m) => acc + m.monto, 0);
  return {
    total,
    cantidad: num(data.cantidad) || ingresos.length,
    ingresos,
    movimientos: ingresos,
    items: ingresos,
  };
}

/** Fila para HistorialPagosTabla a partir de un movimiento del curso. */
export function filaHistorialMovimientoCurso(m: MovimientoCursoVerano) {
  const etiqueta = [m.clave, m.concepto].filter(Boolean).join(' · ') || m.concepto || '—';
  const extra = m.responsable ? ` (${m.responsable})` : '';
  return {
    id: m.id,
    monto: m.monto,
    fecha: m.fecha,
    metodoPago: m.metodoPago,
    concepto: `${etiqueta}${extra}`,
    realizadoPor: m.registradoPor?.trim() || undefined,
    recibo: m.recibo ?? undefined,
    notaPagoId: m.notaPago?.id,
    notaUnificadaId: m.notaPago?.notaUnificada?.id,
    notaUnificadaFolio: m.notaPago?.notaUnificada?.folio,
  };
}

export function parseCopiarAlumnosResult(raw: unknown): CopiarAlumnosResult {
  const o = asRecord(unwrap(raw)) ?? {};
  const inscRaw = Array.isArray(o.inscripciones) ? o.inscripciones : [];
  const alumnoIds = [
    ...new Set(
      inscRaw
        .map((item) => {
          const r = asRecord(item);
          return r?.alumnoId != null ? String(r.alumnoId) : '';
        })
        .filter(Boolean)
    ),
  ];
  if (alumnoIds.length === 0 && Array.isArray(o.alumnoIds)) {
    for (const id of o.alumnoIds) {
      if (id != null && String(id)) alumnoIds.push(String(id));
    }
  }
  return {
    copiados: num(o.copiados),
    omitidosYaInscritos: num(o.omitidosYaInscritos),
    totalCandidatos: num(o.totalCandidatos),
    alumnoIds,
  };
}
