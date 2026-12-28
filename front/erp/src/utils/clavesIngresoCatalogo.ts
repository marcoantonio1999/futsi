/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Catálogo runtime de claves de ingreso creadas en Gerencia (API).
 * Se fusiona con los presets de academia, torneo y curso de verano
 * para que una clave nueva aparezca en los tres sin duplicar catálogos.
 */

import { clasificacionEstatica } from '../constants/clasificacionesConcepto';
import {
  CLAVES_INGRESO,
  type ClaveIngreso,
  type ConceptoPreset,
  type ConceptoCursoVeranoPreset,
} from '../constants/pagos';

export type AmbitoClaveIngreso = 'ACADEMIA' | 'TORNEO' | 'AMBOS';

export type ClaveIngresoExtra = {
  clave: string;
  label: string;
  id?: string;
  montoSugerido?: number;
  ambito?: AmbitoClaveIngreso;
  clasificacionId?: string;
  clasificacionNombre?: string;
};

export function ambitoAplicaAModulo(
  ambito: AmbitoClaveIngreso | undefined,
  modulo: 'ACADEMIA' | 'TORNEO'
): boolean {
  const a = ambito ?? 'AMBOS';
  return a === 'AMBOS' || a === modulo;
}

type Listener = () => void;

type ClaveIngresoApiLike = {
  clave: string;
  descripcion?: string;
  id?: string;
  activo?: boolean;
  montoSugerido?: number;
  ambito?: AmbitoClaveIngreso;
  clasificacionId?: string;
  clasificacionNombre?: string;
  bajaRegistro?: unknown;
};

const extrasByClave = new Map<string, ClaveIngresoExtra>();
/** Clasificación confirmada por la API, también para claves del catálogo base. */
const clasificacionByClave = new Map<string, { id?: string; nombre: string }>();
/** Montos por sede (Gerencia → Montos). Clave canónica → monto MXN. */
const montosByClave = new Map<string, number>();
const listeners = new Set<Listener>();

function notify(): void {
  listeners.forEach((fn) => fn());
}

function mapsIguales(a: Map<string, number>, b: Map<string, number>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) {
    if (b.get(k) !== v) return false;
  }
  return true;
}

/** Aplica monto de Gerencia al preset (fijo; sustituye porcentaje de mensualidad). */
export function clasificacionDeClave(clave?: string | null): string {
  if (!clave) return 'Otros ingresos';
  const desdeApi = clasificacionByClave.get(normalizeClave(clave));
  if (desdeApi?.nombre) return desdeApi.nombre;
  return clasificacionEstatica(clave);
}

function conClasificacion(preset: ConceptoPreset): ConceptoPreset {
  if (preset.clasificacionNombre) return preset;
  return {
    ...preset,
    clasificacionNombre: preset.clave ? clasificacionDeClave(preset.clave) : 'Otros ingresos',
  };
}

function conMontoSede(preset: ConceptoPreset): ConceptoPreset {
  const base = conClasificacion(preset);
  if (!base.clave) return base;
  // Tarifas operativas fijas (Pago efectivo, Cat, Hermanos, Bimestre) no se pisan.
  if (base.montoFijo) return base;
  const monto = montosByClave.get(normalizeClave(base.clave));
  if (monto == null || !(monto > 0)) return base;
  return {
    ...base,
    montoSugerido: monto,
    porcentajeMensualidad: undefined,
  };
}

function esClaveEstatica(clave: string): boolean {
  return CLAVES_INGRESO.some((c) => c.clave === clave);
}

function normalizeClave(raw: string): string {
  return raw.trim().toUpperCase();
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

export function coerceClaveIngresoItem(raw: unknown): ClaveIngresoApiLike | null {
  const o = asRecord(raw);
  if (!o) return null;
  const claveRaw = o.clave ?? o.codigo ?? o.code;
  if (claveRaw == null || String(claveRaw).trim() === '') return null;
  const desc = o.descripcion ?? o.descripción ?? o.label ?? o.nombre ?? o.name;
  const monto = o.montoSugerido ?? o.monto;
  const ambitoRaw = o.ambito != null ? String(o.ambito).toUpperCase() : '';
  return {
    id: o.id != null ? String(o.id) : undefined,
    clave: String(claveRaw),
    descripcion: desc != null ? String(desc) : undefined,
    activo: o.activo !== false && o.active !== false,
    montoSugerido: monto != null && Number.isFinite(Number(monto)) ? Number(monto) : undefined,
    ambito:
      ambitoRaw === 'ACADEMIA' || ambitoRaw === 'TORNEO' || ambitoRaw === 'AMBOS'
        ? ambitoRaw
        : undefined,
    clasificacionId: leerClasificacion(o).id,
    clasificacionNombre: leerClasificacion(o).nombre,
    bajaRegistro: o.bajaRegistro,
  };
}

function leerClasificacion(o: Record<string, unknown>): { id?: string; nombre?: string } {
  const anidada =
    o.clasificacion && typeof o.clasificacion === 'object'
      ? (o.clasificacion as Record<string, unknown>)
      : null;
  const id =
    o.clasificacionId != null
      ? String(o.clasificacionId)
      : anidada?.id != null
        ? String(anidada.id)
        : undefined;
  const nombreRaw = anidada?.nombre ?? o.clasificacionNombre;
  const nombre = nombreRaw != null && String(nombreRaw).trim() ? String(nombreRaw).trim() : undefined;
  return { id, nombre };
}

export function coerceClaveIngresoList(raw: unknown): ClaveIngresoApiLike[] | null {
  if (raw == null) return [];
  if (Array.isArray(raw)) {
    return raw.map(coerceClaveIngresoItem).filter((x): x is ClaveIngresoApiLike => x !== null);
  }
  const o = asRecord(raw);
  if (!o) return null;
  const nested = o.claves ?? o.items ?? o.data ?? o.results;
  if (Array.isArray(nested)) {
    return nested.map(coerceClaveIngresoItem).filter((x): x is ClaveIngresoApiLike => x !== null);
  }
  return null;
}

function recordarClasificacion(item: {
  clave: string;
  clasificacionId?: string;
  clasificacionNombre?: string;
}): boolean {
  const clave = normalizeClave(item.clave);
  if (!clave || !item.clasificacionNombre) return false;
  const prev = clasificacionByClave.get(clave);
  if (prev?.nombre === item.clasificacionNombre && prev.id === item.clasificacionId) return false;
  clasificacionByClave.set(clave, { id: item.clasificacionId, nombre: item.clasificacionNombre });
  return true;
}

function toExtra(input: {
  clave: string;
  descripcion?: string;
  id?: string;
  montoSugerido?: number;
  ambito?: AmbitoClaveIngreso;
  clasificacionId?: string;
  clasificacionNombre?: string;
}): ClaveIngresoExtra | null {
  const clave = normalizeClave(input.clave);
  if (!clave || esClaveEstatica(clave)) return null;
  return {
    clave,
    label: input.descripcion?.trim() || clave,
    id: input.id,
    montoSugerido: input.montoSugerido,
    ambito: input.ambito ?? 'AMBOS',
    clasificacionId: input.clasificacionId,
    clasificacionNombre: input.clasificacionNombre || clasificacionDeClave(clave),
  };
}

function extraIgual(prev: ClaveIngresoExtra | undefined, extra: ClaveIngresoExtra): boolean {
  return Boolean(
    prev &&
      prev.label === extra.label &&
      prev.id === extra.id &&
      prev.montoSugerido === extra.montoSugerido &&
      (prev.ambito ?? 'AMBOS') === (extra.ambito ?? 'AMBOS') &&
      prev.clasificacionId === extra.clasificacionId &&
      prev.clasificacionNombre === extra.clasificacionNombre
  );
}

export function subscribeClavesIngresoCatalogo(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function snapshotClavesIngresoExtra(): ClaveIngresoExtra[] {
  return [...extrasByClave.values()];
}

/**
 * Sincroniza montos de GET /claves-ingreso/montos?sedeId= para academia/cobros.
 * Reemplaza el mapa completo (por sede); notifica a los hooks del catálogo.
 */
export function syncMontosClaveIngresoDesdeApi(
  montos: ReadonlyArray<{ clave?: string | null; monto: number }>
): void {
  const next = new Map<string, number>();
  for (const m of montos) {
    if (m.clave == null || String(m.clave).trim() === '') continue;
    const clave = normalizeClave(String(m.clave));
    if (!clave || !Number.isFinite(m.monto) || m.monto < 0) continue;
    next.set(clave, m.monto);
  }
  if (mapsIguales(montosByClave, next)) return;
  montosByClave.clear();
  next.forEach((v, k) => montosByClave.set(k, v));
  notify();
}

/** Mensualidad ACA configurada en Gerencia (null si no hay monto > 0). */
export function tarifaMensualDesdeMontosCatalogo(): number | null {
  const monto = montosByClave.get('ACA');
  return monto != null && monto > 0 ? monto : null;
}

export function snapshotMontosClaveIngreso(): ReadonlyMap<string, number> {
  return montosByClave;
}

export function registrarClaveIngresoExtra(
  input:
    | string
    | {
        clave: string;
        descripcion?: string;
        id?: string;
        montoSugerido?: number;
        ambito?: AmbitoClaveIngreso;
        clasificacionId?: string;
        clasificacionNombre?: string;
      }
): void {
  const clasificacionCambio = typeof input !== 'string' && recordarClasificacion(input);
  const extra =
    typeof input === 'string' ? toExtra({ clave: input }) : toExtra(input);
  if (!extra) {
    if (clasificacionCambio) notify();
    return;
  }

  const prev = extrasByClave.get(extra.clave);
  if (extraIgual(prev, extra)) return;

  extrasByClave.set(extra.clave, extra);
  notify();
}

/**
 * Upsert de claves API no estáticas.
 * Con `reemplazar`, el mapa queda solo con las claves de esta respuesta
 * (catálogo de una sede: no arrastra conceptos de otras sedes).
 */
export function syncClavesIngresoExtraDesdeApi(
  list: unknown,
  opts?: { reemplazar?: boolean }
): void {
  const items = coerceClaveIngresoList(list);
  if (items === null) return;

  let clasificacionCambio = false;
  for (const item of items) {
    if (item.activo === false) continue;
    if (recordarClasificacion(item)) clasificacionCambio = true;
  }

  if (opts?.reemplazar) {
    const next = new Map<string, ClaveIngresoExtra>();
    for (const item of items) {
      if (item.activo === false) continue;
      const extra = toExtra(item);
      if (extra) next.set(extra.clave, extra);
    }
    const igual =
      !clasificacionCambio &&
      next.size === extrasByClave.size &&
      [...next.entries()].every(([clave, extra]) => extraIgual(extrasByClave.get(clave), extra));
    if (igual) return;
    extrasByClave.clear();
    next.forEach((extra, clave) => extrasByClave.set(clave, extra));
    notify();
    return;
  }

  let changed = false;

  for (const item of items) {
    const clave = normalizeClave(item.clave);
    if (!clave) continue;

    if (item.activo === false) {
      if (extrasByClave.delete(clave)) changed = true;
      continue;
    }

    const extra = toExtra(item);
    if (!extra) continue;
    const prev = extrasByClave.get(extra.clave);
    if (!extraIgual(prev, extra)) {
      extrasByClave.set(extra.clave, extra);
      changed = true;
    }
  }

  if (changed || clasificacionCambio) notify();
}

export function esClaveIngresoPermitida(clave: string): boolean {
  const c = normalizeClave(clave);
  if (!c) return false;
  if (CLAVES_INGRESO.some((x) => x.clave === c)) return true;
  return extrasByClave.has(c);
}

function extraToPreset(extra: ClaveIngresoExtra): ConceptoPreset {
  const conMonto = conMontoSede({
    id: extra.id ?? `ing-extra-${extra.clave.toLowerCase()}`,
    clave: extra.clave,
    label: extra.label,
    montoSugerido: extra.montoSugerido,
    clasificacionId: extra.clasificacionId,
    clasificacionNombre: extra.clasificacionNombre,
  });
  return conMonto;
}

function extraToClaveIngreso(extra: ClaveIngresoExtra): ClaveIngreso {
  const montoSede = montosByClave.get(normalizeClave(extra.clave));
  return {
    id: extra.id ?? extra.clave.toLowerCase(),
    clave: extra.clave,
    label: extra.label,
    clasificacionId: extra.clasificacionId,
    clasificacionNombre: extra.clasificacionNombre || clasificacionDeClave(extra.clave),
    montoSugerido:
      montoSede != null && montoSede > 0 ? montoSede : extra.montoSugerido,
  };
}

/**
 * Presets del módulo (academia / genérico) ∪ claves API nuevas.
 * Los conceptos sin clave (p. ej. «Otro») quedan al final.
 */
export function conceptosIngresoModulo(
  seed: readonly ConceptoPreset[],
  opts?: { modulo?: 'ACADEMIA' | 'TORNEO' }
): ConceptoPreset[] {
  const modulo = opts?.modulo ?? 'ACADEMIA';
  const seedClaves = new Set(
    seed.map((p) => p.clave).filter((c): c is string => Boolean(c))
  );
  const extras = snapshotClavesIngresoExtra()
    .filter((e) => !seedClaves.has(e.clave) && ambitoAplicaAModulo(e.ambito, modulo))
    .map((e) => extraToPreset(e))
    .sort((a, b) => (a.clave ?? '').localeCompare(b.clave ?? ''));

  const conClave = seed.filter((p) => p.clave).map(conMontoSede);
  const sinClave = seed.filter((p) => !p.clave);
  return [...conClave, ...extras, ...sinClave];
}

/** Claves de ingreso para torneos: catálogo estático filtrado ∪ extras API (+ montos sede). */
export function clavesIngresoModulo(
  excluidas: ReadonlySet<string> = new Set(),
  opts?: { modulo?: 'ACADEMIA' | 'TORNEO' }
): ClaveIngreso[] {
  const modulo = opts?.modulo ?? 'TORNEO';
  const seed = CLAVES_INGRESO.filter((c) => !excluidas.has(c.clave)).map((c) => {
    const conClasificacion: ClaveIngreso = {
      ...c,
      clasificacionNombre: c.clasificacionNombre || clasificacionDeClave(c.clave),
    };
    const montoSede = montosByClave.get(normalizeClave(c.clave));
    if (montoSede != null && montoSede > 0) {
      return { ...conClasificacion, montoSugerido: montoSede, porcentajeMensualidad: undefined };
    }
    return conClasificacion;
  });
  const seedClaves = new Set(seed.map((c) => c.clave));
  const extras = snapshotClavesIngresoExtra()
    .filter(
      (e) =>
        !excluidas.has(e.clave) &&
        !seedClaves.has(e.clave) &&
        ambitoAplicaAModulo(e.ambito, modulo)
    )
    .map(extraToClaveIngreso)
    .sort((a, b) => a.clave.localeCompare(b.clave));
  return [...seed, ...extras];
}

/** Conceptos de pago CV ∪ claves API nuevas (como OTRO). */
export function conceptosCursoVeranoConExtras(
  seed: ConceptoCursoVeranoPreset[]
): ConceptoCursoVeranoPreset[] {
  const seedClaves = new Set(
    seed.map((p) => p.clave).filter((c): c is string => Boolean(c))
  );
  const extras: ConceptoCursoVeranoPreset[] = snapshotClavesIngresoExtra()
    .filter((e) => !seedClaves.has(e.clave))
    .map((e) => ({
      id: e.id ?? `ing-extra-${e.clave.toLowerCase()}`,
      clave: e.clave,
      label: e.label,
      montoSugerido: e.montoSugerido,
      clasificacionId: e.clasificacionId,
      clasificacionNombre: e.clasificacionNombre || clasificacionDeClave(e.clave),
      conceptoApi: 'OTRO' as const,
    }))
    .sort((a, b) => (a.clave ?? '').localeCompare(b.clave ?? ''));

  const otro = seed.filter((p) => p.id === 'otro-cuv');
  const rest = seed.filter((p) => p.id !== 'otro-cuv');
  return [...rest, ...extras, ...otro];
}
