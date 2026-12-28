/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { SeccionContable, TipoMovimiento } from '../types';
import {
  conceptosPagoTarifasOperativas,
  descuentosAcademiaOperativos,
} from '../utils/academiaTarifasOperativas';

export interface ConceptoPreset {
  id: string;
  label: string;
  clave?: string;
  montoSugerido?: number;
  porcentajeMensualidad?: number;
  requiereNotas?: boolean;
  /** Si true, al elegir el concepto se usa siempre montoSugerido (no el adeudo total). */
  montoFijo?: boolean;
  /** Al seleccionar el concepto, fija el método de pago del formulario. */
  forzarMetodoPago?: 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA';
  /** Indica cuántos meses cubre el cobro (p. ej. bimestre = 2). */
  cantidadMeses?: number;
  /** Descuento operativo enlazado (tarifas academia). */
  descuentoId?: string;
  clasificacionId?: string;
  clasificacionNombre?: string;
}

/** Catálogo oficial de claves de ingreso (control financiero). */
export interface ClaveIngreso {
  clave: string;
  id: string;
  label: string;
  montoSugerido?: number;
  porcentajeMensualidad?: number;
  clasificacionId?: string;
  clasificacionNombre?: string;
}

export const CLAVES_INGRESO: ClaveIngreso[] = [
  { clave: 'ACA', id: 'aca', label: 'Mensualidad', porcentajeMensualidad: 100 },
  { clave: 'LIG', id: 'lig', label: 'Liga Local', montoSugerido: 500 },
  { clave: 'UNI', id: 'uni', label: 'Uniformes', montoSugerido: 1200 },
  { clave: 'CUI', id: 'cui', label: 'Cur. Intensivo', montoSugerido: 1500 },
  { clave: 'CUV', id: 'cuv', label: 'Cur. Verano', montoSugerido: 2000 },
  { clave: 'FIE', id: 'fie', label: 'Fiestas', montoSugerido: 300 },
  { clave: 'TIN', id: 'tin', label: 'Torneos Internacionales', montoSugerido: 3500 },
  { clave: 'INT', id: 'int', label: 'Con. Internas', montoSugerido: 800 },
  { clave: 'REN', id: 'ren', label: 'Renta Cancha', montoSugerido: 800 },
  { clave: 'ARB', id: 'arb', label: 'Pago de Arbitrajes', montoSugerido: 300 },
  { clave: 'ANT', id: 'ant', label: 'Anticipo de Arbitraje', montoSugerido: 150 },
  { clave: 'DEU', id: 'deu', label: 'Pago de adeudo' },
  { clave: 'PER', id: 'per', label: 'Permisos', montoSugerido: 150 },
  { clave: 'DEP', id: 'dep', label: 'Art. Deportivos', montoSugerido: 450 },
  { clave: 'HR', id: 'hr', label: 'Pago de Horario', montoSugerido: 400 },
  { clave: 'REG', id: 'reg', label: 'Registros', montoSugerido: 3500 },
  { clave: 'SAN', id: 'san', label: 'Sancionados', montoSugerido: 200 },
  { clave: 'RNP', id: 'rnp', label: 'Rival no se presentó', montoSugerido: 0 },
  { clave: 'CAM', id: 'cam', label: 'Campeón del torneo', montoSugerido: 0 },
];

function claveToPreset(item: ClaveIngreso): ConceptoPreset {
  return {
    id: item.id,
    clave: item.clave,
    label: item.label,
    montoSugerido: item.montoSugerido,
    porcentajeMensualidad: item.porcentajeMensualidad,
  };
}

export function getClaveIngreso(clave: string): ClaveIngreso | undefined {
  return CLAVES_INGRESO.find((c) => c.clave === clave);
}

export function getClaveIngresoPorPresetId(presetId: string): ClaveIngreso | undefined {
  return CLAVES_INGRESO.find((c) => c.id === presetId);
}

/** Catálogo oficial de claves de egreso (control financiero). */
export interface ClaveEgreso {
  clave: string;
  id: string;
  label: string;
  montoSugerido?: number;
  requiereNotas?: boolean;
}

/**
 * Catálogo de conceptos de egreso operativo (academia / curso de verano).
 * Los listados se separan por `origen` del registro/nota, no solo por clave.
 */
export const IDS_EGRESO_ACADEMIA_Y_CURSO_VERANO = [
  'adm',
  'bon',
  'coa',
  'man',
  'mej',
  'otr',
  'pap',
  'pub',
  'rem',
  'ser',
  'ins',
  'dep-egr',
  'tra',
] as const;

/** Conceptos disponibles al registrar egresos de academia. */
export const IDS_EGRESO_ACADEMIA = IDS_EGRESO_ACADEMIA_Y_CURSO_VERANO;

/** Conceptos disponibles al registrar egresos de torneos. */
export const IDS_EGRESO_TORNEO = ['tor', 'arb-egr', 'can', 'tra', 'dep-egr', 'pre'] as const;

/** Conceptos disponibles al registrar egresos de curso de verano. */
export const IDS_EGRESO_CURSO_VERANO = IDS_EGRESO_ACADEMIA_Y_CURSO_VERANO;

/** True si el registro pertenece al módulo de egresos indicado. */
export function registroPerteneceOrigenEgreso(
  r: { origen?: 'ACADEMIA' | 'CURSO_VERANO' | 'TORNEO' | 'RENTA_CANCHA' },
  origen: 'ACADEMIA' | 'CURSO_VERANO' | 'TORNEO' | 'RENTA_CANCHA'
): boolean {
  if (origen === 'ACADEMIA') {
    return !r.origen || r.origen === 'ACADEMIA';
  }
  return r.origen === origen;
}

/** Clave de egreso «Nómina coaches» — habilita selector de coach. */
export const CLAVE_EGRESO_NOMINA_COACHES = 'COA';
export const PRESET_EGRESO_NOMINA_COACHES = 'coa';
/** Prefijo de preset por coach del catálogo de sede: `coa:{entrenadorId}`. */
export const PRESET_PREFIX_NOMINA_COACH = 'coa:';
/** Clave de egreso «Nómina administrativa». */
export const CLAVE_EGRESO_NOMINA_ADMIN = 'ADM';
export const PRESET_EGRESO_NOMINA_ADMIN = 'adm';
/** Prefijo de preset por personal admin del catálogo: `adm:{id}`. */
export const PRESET_PREFIX_NOMINA_ADMIN = 'adm:';
/** Concepto que se rellena al elegir un coach en nómina. */
export const CONCEPTO_NOMINA_COACH = 'Nomina';
export const CONCEPTO_NOMINA_ADMIN = 'Nomina administrativa';

/** Concepto de nota: «Nomina {coach}». */
export function conceptoNominaCoach(nombreCoach?: string | null): string {
  const n = nombreCoach?.trim() || '';
  return n ? `${CONCEPTO_NOMINA_COACH} ${n}` : CONCEPTO_NOMINA_COACH;
}

export function conceptoNominaAdmin(nombre?: string | null): string {
  const n = nombre?.trim() || '';
  return n ? `${CONCEPTO_NOMINA_ADMIN} ${n}` : CONCEPTO_NOMINA_ADMIN;
}

export function presetIdNominaCoach(entrenadorId: string): string {
  return `${PRESET_PREFIX_NOMINA_COACH}${entrenadorId}`;
}

export function presetIdNominaAdmin(id: string): string {
  return `${PRESET_PREFIX_NOMINA_ADMIN}${id}`;
}

export function entrenadorIdDesdePresetNomina(presetId?: string | null): string | null {
  if (!presetId?.startsWith(PRESET_PREFIX_NOMINA_COACH)) return null;
  const id = presetId.slice(PRESET_PREFIX_NOMINA_COACH.length).trim();
  return id || null;
}

export function adminIdDesdePresetNomina(presetId?: string | null): string | null {
  if (!presetId?.startsWith(PRESET_PREFIX_NOMINA_ADMIN)) return null;
  const id = presetId.slice(PRESET_PREFIX_NOMINA_ADMIN.length).trim();
  return id || null;
}

export function esEgresoNominaCoaches(
  clave?: string | null,
  presetId?: string | null
): boolean {
  return (
    clave === CLAVE_EGRESO_NOMINA_COACHES ||
    presetId === PRESET_EGRESO_NOMINA_COACHES ||
    Boolean(presetId?.startsWith(PRESET_PREFIX_NOMINA_COACH))
  );
}

export function esEgresoNominaAdmin(
  clave?: string | null,
  presetId?: string | null
): boolean {
  return (
    clave === CLAVE_EGRESO_NOMINA_ADMIN ||
    presetId === PRESET_EGRESO_NOMINA_ADMIN ||
    Boolean(presetId?.startsWith(PRESET_PREFIX_NOMINA_ADMIN))
  );
}

export const CLAVES_EGRESO: ClaveEgreso[] = [
  { clave: 'ADM', id: 'adm', label: 'Nómina Administrativa', montoSugerido: 8000 },
  { clave: 'BON', id: 'bon', label: 'Bonos Administrativo', montoSugerido: 2000 },
  { clave: 'COA', id: 'coa', label: 'Nomina Coaches', montoSugerido: 12000 },
  { clave: 'ARB', id: 'arb-egr', label: 'Servicio Arbitraje', montoSugerido: 1500 },
  { clave: 'CAN', id: 'can', label: 'Rentar de Canchas', montoSugerido: 5000 },
  { clave: 'TOR', id: 'tor', label: 'Torneos y Copas Externos', montoSugerido: 4000 },
  { clave: 'TRA', id: 'tra', label: 'Traslados', montoSugerido: 1500 },
  { clave: 'DEP', id: 'dep-egr', label: 'Articulos Deportivos', montoSugerido: 2000 },
  { clave: 'MAN', id: 'man', label: 'Mantenimiento y Limpieza', montoSugerido: 1800 },
  { clave: 'MEJ', id: 'mej', label: 'Mejoras', montoSugerido: 3000 },
  { clave: 'OTR', id: 'otr', label: 'Gastos no segmentados' },
  { clave: 'PAP', id: 'pap', label: 'Papeleria', montoSugerido: 350 },
  { clave: 'PRE', id: 'pre', label: 'Premiaciones', montoSugerido: 1000 },
  { clave: 'PUB', id: 'pub', label: 'Publicidad', montoSugerido: 2500 },
  { clave: 'REM', id: 'rem', label: 'Rembolso', requiereNotas: true },
  { clave: 'SER', id: 'ser', label: 'Servicios Publicos', montoSugerido: 2200 },
  { clave: 'INS', id: 'ins', label: 'Renta de Instalación', montoSugerido: 10000 },
];

/** Claves oficiales para POST /egresos-corporativos (Swagger API). */
export const CLAVES_EGRESO_CORPORATIVO_IDS = [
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

/** Subconjunto del catálogo de egreso usado como egreso corporativo en la API. */
export const CLAVES_EGRESO_CORPORATIVO: ClaveEgreso[] = CLAVES_EGRESO.filter((c) =>
  (CLAVES_EGRESO_CORPORATIVO_IDS as readonly string[]).includes(c.clave)
);

/** Resuelve preset id desde clave API (p. ej. ADM → adm) para historiales. */
export function inferPresetIdDesdeClave(clave?: string): string | undefined {
  if (!clave) return undefined;
  const egreso = CLAVES_EGRESO.find((c) => c.clave === clave);
  if (egreso) return egreso.id;
  const ingreso = CLAVES_INGRESO.find((c) => c.clave === clave);
  return ingreso?.id;
}

/** Conceptos de egreso operativo filtrados por ids de preset. */
export function conceptosEgresoPorIds(ids: readonly string[]): ConceptoPreset[] {
  const permitidos = new Set(ids);
  return CONCEPTOS_EGRESO_OPERATIVO.filter((p) => permitidos.has(p.id));
}

/** Filtra registros que correspondan a los conceptos permitidos. */
export function registroCoincidePresets(
  r: { conceptoPresetId?: string; clave?: string; concepto: string },
  presets: ConceptoPreset[]
): boolean {
  if (!presets.length) return true;
  const ids = new Set(presets.map((p) => p.id));
  const claves = new Set(presets.map((p) => p.clave).filter(Boolean));
  if (r.conceptoPresetId && ids.has(r.conceptoPresetId)) return true;
  if (r.clave && claves.has(r.clave)) return true;
  const conceptoNorm = r.concepto.trim().toLowerCase();
  return presets.some((p) => p.label.trim().toLowerCase() === conceptoNorm);
}

function claveEgresoToPreset(item: ClaveEgreso): ConceptoPreset {
  return {
    id: item.id,
    clave: item.clave,
    label: item.label,
    montoSugerido: item.montoSugerido,
    requiereNotas: item.requiereNotas,
  };
}

export function getClaveEgreso(clave: string): ClaveEgreso | undefined {
  return CLAVES_EGRESO.find((c) => c.clave === clave);
}

export function getClaveEgresoPorPresetId(presetId: string): ClaveEgreso | undefined {
  return CLAVES_EGRESO.find((c) => c.id === presetId);
}

export function getClaveEgresoCorporativo(clave: string): ClaveEgreso | undefined {
  return CLAVES_EGRESO_CORPORATIVO.find((c) => c.clave === clave);
}

export function getClaveEgresoCorporativoPorPresetId(presetId: string): ClaveEgreso | undefined {
  return CLAVES_EGRESO_CORPORATIVO.find((c) => c.id === presetId);
}

export function getClaveEgresoCualquiera(clave: string): ClaveEgreso | undefined {
  return getClaveEgreso(clave) ?? getClaveEgresoCorporativo(clave);
}

export interface SeccionContableConfig {
  id: SeccionContable;
  titulo: string;
  descripcion: string;
  esIngreso: boolean;
  campos: {
    clave: boolean;
    nombre: boolean;
    recibo: boolean;
    responsable: boolean;
    metodoPago: boolean;
  };
  conceptos: ConceptoPreset[];
}

/** Tarifa mensual base por categoría de grupo (MXN). */
export const TARIFAS_MENSUALES: Record<string, number> = {
  infantil: 1800,
  juvenilB: 2200,
  juvenilA: 2500,
  femenil: 2000,
  default: 2000,
};

export const CONCEPTOS_PAGO: ConceptoPreset[] = [
  claveToPreset(CLAVES_INGRESO[0]), // ACA — Mensualidad
  ...conceptosPagoTarifasOperativas(),
  { id: 'inscripcion', clave: 'REG', label: 'Inscripción / Registro', montoSugerido: 3500 },
  claveToPreset(CLAVES_INGRESO.find((c) => c.clave === 'UNI')!),
  claveToPreset(CLAVES_INGRESO.find((c) => c.clave === 'TIN')!),
  claveToPreset(CLAVES_INGRESO.find((c) => c.clave === 'DEP')!),
  claveToPreset(CLAVES_INGRESO.find((c) => c.clave === 'LIG')!),
  { id: 'otro-pago', label: 'Otro concepto de pago', clasificacionNombre: 'Otros ingresos' },
];

/** Claves de ingreso que no deben ofrecerse al cobrar en academia. */
export const CLAVES_INGRESO_EXCLUIDAS_ACADEMIA = new Set(['APO']);

/** Preset ids de otros módulos que no aplican al cobro academia. */
export const IDS_CONCEPTO_PAGO_EXCLUIDOS_ACADEMIA = new Set(['cuv-diario']);

const LABELS_CONCEPTO_PAGO_EXCLUIDOS_ACADEMIA = [
  'aporte del dueno',
  'convenio torneo',
  'curso de verano por dia',
  'pago por hidratacion',
] as const;

function normalizarLabelConcepto(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/** Conceptos de pago que no deben mostrarse al registrar cobros de academia. */
export function esConceptoPagoExcluidoAcademia(preset: ConceptoPreset): boolean {
  const clave = preset.clave?.trim().toUpperCase();
  if (clave && CLAVES_INGRESO_EXCLUIDAS_ACADEMIA.has(clave)) return true;
  if (IDS_CONCEPTO_PAGO_EXCLUIDOS_ACADEMIA.has(preset.id)) return true;

  const norm = normalizarLabelConcepto(preset.label);
  return LABELS_CONCEPTO_PAGO_EXCLUIDOS_ACADEMIA.some((excl) => norm === excl);
}

export function filtrarConceptosPagoAcademia(conceptos: ConceptoPreset[]): ConceptoPreset[] {
  return conceptos.filter((c) => !esConceptoPagoExcluidoAcademia(c));
}

export const CONCEPTOS_DESCUENTO: ConceptoPreset[] = [
  ...descuentosAcademiaOperativos(),
  { id: 'hermanos', label: 'Descuento hermanos', porcentajeMensualidad: 15 },
  { id: 'beca-parcial', label: 'Beca parcial', porcentajeMensualidad: 25, requiereNotas: true },
  { id: 'beca-completa', label: 'Beca completa', porcentajeMensualidad: 100, requiereNotas: true },
  { id: 'referido', label: 'Referido familia', porcentajeMensualidad: 10 },
  { id: 'promocion', label: 'Promoción temporada', porcentajeMensualidad: 20 },
  { id: 'cortesia', label: 'Cortesía institucional', requiereNotas: true },
  { id: 'otro-descuento', label: 'Otro descuento' },
];

/** Claves de ingreso de torneos (GET /descuentos-torneos/claves — TIN, LIG, INT, etc.). */
export const CLAVES_INGRESO_TORNEO: ClaveIngreso[] = CLAVES_INGRESO.filter((c) =>
  ['TIN', 'LIG', 'INT', 'PER', 'REG', 'SAN', 'RNP', 'CAM'].includes(c.clave)
);

/** Catálogo mock legacy (descuentos por tipo; ya no usado por el API de torneos). */
export const CONCEPTOS_DESCUENTO_TORNEO: Array<ConceptoPreset & { codigo: string }> = [
  { id: 'rival-no-presentado', codigo: 'RNP', label: 'Rival no se presentó' },
  { id: 'campeon-torneo', codigo: 'CAM', label: 'Campeón del torneo' },
  { id: 'hermanos-torneo', codigo: 'HER-T', label: 'Descuento hermanos (torneo)', porcentajeMensualidad: 15 },
  { id: 'early-bird', codigo: 'EARLY', label: 'Inscripción anticipada', porcentajeMensualidad: 10 },
  { id: 'referido-torneo', codigo: 'REF-T', label: 'Referido equipo', montoSugerido: 200 },
  { id: 'cortesia-torneo', codigo: 'COR-T', label: 'Cortesía torneo', requiereNotas: true },
  { id: 'otro-torneo', codigo: 'OTR-T', label: 'Otro descuento torneo' },
];

/** Conceptos de ingreso (hoja mensual — catálogo oficial con claves). */
export const CONCEPTOS_INGRESO_OPERATIVO: ConceptoPreset[] = CLAVES_INGRESO.map(claveToPreset);

/** Conceptos de egreso (hoja mensual — catálogo oficial con claves). */
export const CONCEPTOS_EGRESO_OPERATIVO: ConceptoPreset[] = CLAVES_EGRESO.map(claveEgresoToPreset);

/** Conceptos de egreso corporativo (oficina central, prorrateables en ventas). */
export const CONCEPTOS_EGRESO_CORPORATIVO: ConceptoPreset[] =
  CLAVES_EGRESO_CORPORATIVO.map(claveEgresoToPreset);

export const CONCEPTOS_APORTACION: ConceptoPreset[] = [
  { id: 'aporte-dueno', label: 'Aporte Dueño', montoSugerido: 5000 },
  { id: 'aporte-familiar', label: 'Aporte Familiar', montoSugerido: 1000 },
  { id: 'venta-extra', label: 'Venta Extra', montoSugerido: 500 },
  { id: 'utilidad-deportiva', label: 'Utilidad Deportiva' },
  { id: 'otra-aportacion', label: 'Otra aportación' },
];

export const CONCEPTOS_RETIRO: ConceptoPreset[] = [
  { id: 'salida-caja', label: 'Salida de Caja', requiereNotas: true },
  { id: 'retiro-banco', label: 'Retiro Bancario', requiereNotas: true },
  { id: 'gasto-menor', label: 'Gasto Menor', montoSugerido: 500 },
  { id: 'otro-retiro', label: 'Otro retiro' },
];

export const SECCIONES_CONTABLES: Record<SeccionContable, SeccionContableConfig> = {
  nomina: {
    id: 'nomina',
    titulo: 'Nómina / Ingresos',
    descripcion: 'Colegiaturas, inscripciones y demás ingresos por alumno.',
    esIngreso: true,
    campos: { clave: true, nombre: true, recibo: false, responsable: true, metodoPago: true },
    conceptos: CONCEPTOS_INGRESO_OPERATIVO,
  },
  gasto: {
    id: 'gasto',
    titulo: 'Egresos operativos',
    descripcion: 'Nóminas, rentas, insumos y demás egresos de la sede.',
    esIngreso: false,
    campos: { clave: true, nombre: false, recibo: true, responsable: true, metodoPago: false },
    conceptos: CONCEPTOS_EGRESO_OPERATIVO,
  },
  gasto_corporativo: {
    id: 'gasto_corporativo',
    titulo: 'Egresos corporativos',
    descripcion: 'Gastos de oficina central asignados a la sede (legal, TI, marketing, etc.).',
    esIngreso: false,
    campos: { clave: true, nombre: false, recibo: true, responsable: true, metodoPago: false },
    conceptos: CONCEPTOS_EGRESO_CORPORATIVO,
  },
  aportacion: {
    id: 'aportacion',
    titulo: 'Aportaciones',
    descripcion: 'Entradas de efectivo adicionales a la operación.',
    esIngreso: true,
    campos: { clave: true, nombre: true, recibo: false, responsable: true, metodoPago: true },
    conceptos: CONCEPTOS_APORTACION,
  },
  retiro_efectivo: {
    id: 'retiro_efectivo',
    titulo: 'Retiros de Efectivo',
    descripcion: 'Salidas de caja y retiros bancarios.',
    esIngreso: false,
    campos: { clave: true, nombre: true, recibo: false, responsable: true, metodoPago: false },
    conceptos: CONCEPTOS_RETIRO,
  },
};

export const METODOS_PAGO = [
  { id: 'EFECTIVO' as const, label: 'Efectivo' },
  { id: 'TRANSFERENCIA' as const, label: 'Transferencia' },
  { id: 'TARJETA' as const, label: 'Tarjeta' },
];

const CATEGORIA_KEYWORDS: Array<{ match: RegExp; key: keyof typeof TARIFAS_MENSUALES }> = [
  { match: /femenil/i, key: 'femenil' },
  { match: /sub-1[0-2]|infantil/i, key: 'infantil' },
  { match: /sub-1[4-5]|juvenil b/i, key: 'juvenilB' },
  { match: /sub-1[6-9]|juvenil a/i, key: 'juvenilA' },
];

export function inferTarifaMensual(categoria: string): number {
  const match = CATEGORIA_KEYWORDS.find(({ match: re }) => re.test(categoria));
  const key = match?.key ?? 'default';
  return TARIFAS_MENSUALES[key];
}

export function getConceptosPorTipo(tipo: TipoMovimiento): ConceptoPreset[] {
  return tipo === 'pago' ? CONCEPTOS_PAGO : CONCEPTOS_DESCUENTO;
}

/** Conceptos de pago del curso de verano (claves del catálogo + concepto API). */
export type ConceptoPagoCursoVeranoApi = 'INSCRIPCION' | 'SEMANAL' | 'DIARIO' | 'OTRO';

export interface ConceptoCursoVeranoPreset extends ConceptoPreset {
  conceptoApi: ConceptoPagoCursoVeranoApi;
}

export function conceptosPagoCursoVerano(tarifas: {
  precioInscripcion: number;
  precioSemanal: number;
  precioDiario: number;
}): ConceptoCursoVeranoPreset[] {
  const cuv = CLAVES_INGRESO.find((c) => c.clave === 'CUV')!;
  return [
    {
      ...claveToPreset(cuv),
      id: 'cuv-semanal',
      conceptoApi: 'SEMANAL',
      label: 'Cuota semanal',
      montoSugerido: tarifas.precioSemanal || cuv.montoSugerido,
      clasificacionNombre: 'Cursos',
    },
    {
      ...claveToPreset(cuv),
      id: 'cuv-diario',
      conceptoApi: 'DIARIO',
      label: 'Curso de verano por día',
      montoSugerido: tarifas.precioDiario || cuv.montoSugerido,
      clasificacionNombre: 'Cursos',
    },
    {
      id: 'otro-cuv',
      clave: 'CUV',
      conceptoApi: 'OTRO',
      label: 'Otro concepto',
      montoSugerido: 0,
      clasificacionNombre: 'Cursos',
    },
  ];
}

/** Tarifa de referencia según concepto de pago del curso. */
export function tarifaReferenciaCursoVerano(
  conceptoApi: ConceptoPagoCursoVeranoApi,
  tarifas: { precioInscripcion: number; precioSemanal: number; precioDiario: number },
  precioInscrito?: number | null
): number {
  if (conceptoApi === 'INSCRIPCION') return tarifas.precioInscripcion;
  if (conceptoApi === 'DIARIO') return precioInscrito ?? tarifas.precioDiario;
  if (conceptoApi === 'SEMANAL') return precioInscrito ?? tarifas.precioSemanal;
  return tarifas.precioSemanal;
}

export function calcularMontoSugerido(
  preset: ConceptoPreset,
  tarifaMensual: number
): number | undefined {
  if (preset.montoSugerido !== undefined) return preset.montoSugerido;
  if (preset.porcentajeMensualidad !== undefined) {
    return Math.round((tarifaMensual * preset.porcentajeMensualidad) / 100);
  }
  return undefined;
}

/** Campos autocompletados al elegir un preset (incluye clave oficial). */
export function camposDesdePreset(
  preset: ConceptoPreset,
  tarifaMensual: number
): Pick<ConceptoPreset, 'id' | 'label' | 'clave'> & { monto?: number } {
  return {
    id: preset.id,
    label: preset.label,
    clave: preset.clave,
    monto: calcularMontoSugerido(preset, tarifaMensual),
  };
}

export function calcularSaldo(movimientos: { tipo: TipoMovimiento; monto: number }[]): number {
  return movimientos.reduce((acc, m) => {
    return m.tipo === 'pago' ? acc + m.monto : acc - m.monto;
  }, 0);
}

export function calcularTotalRegistros(
  registros: { seccion: SeccionContable; monto: number }[],
  secciones: SeccionContable[]
): number {
  return registros
    .filter((r) => secciones.includes(r.seccion))
    .reduce((acc, r) => {
      const esIngreso = SECCIONES_CONTABLES[r.seccion].esIngreso;
      return esIngreso ? acc + r.monto : acc - r.monto;
    }, 0);
}

export function formatDia(fecha: string): string {
  const parts = fecha.split('-');
  return parts.length === 3 ? parts[2] : fecha;
}

export function formatMonto(monto: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(monto);
}

/** Día calendario operativo (America/Mexico_City), formato YYYY-MM-DD. */
export function getLocalTodayISO(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
