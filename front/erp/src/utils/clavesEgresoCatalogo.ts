/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Catálogo runtime de claves de egreso creadas en Gerencia (API).
 * Se fusiona con el seed estático de cada módulo (academia / torneo / CV)
 * para que una clave nueva aparezca en los tres sin duplicar catálogos.
 */

import {
  CLAVES_EGRESO,
  conceptosEgresoPorIds,
  type ConceptoPreset,
} from '../constants/pagos';

export type ClaveEgresoExtra = {
  clave: string;
  label: string;
  id?: string;
};

type Listener = () => void;

type ClaveEgresoApiLike = {
  clave: string;
  descripcion?: string;
  id?: string;
  activo?: boolean;
  bajaRegistro?: unknown;
};

const extrasByClave = new Map<string, ClaveEgresoExtra>();
const listeners = new Set<Listener>();

function notify(): void {
  listeners.forEach((fn) => fn());
}

function esClaveEstatica(clave: string): boolean {
  return CLAVES_EGRESO.some((c) => c.clave === clave);
}

function normalizeClave(raw: string): string {
  return raw.trim().toUpperCase();
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

/** Normaliza un ítem del API (acepta alias de campos). */
export function coerceClaveEgresoItem(raw: unknown): ClaveEgresoApiLike | null {
  const o = asRecord(raw);
  if (!o) return null;
  const claveRaw = o.clave ?? o.codigo ?? o.code;
  if (claveRaw == null || String(claveRaw).trim() === '') return null;
  const desc = o.descripcion ?? o.descripción ?? o.label ?? o.nombre ?? o.name;
  return {
    id: o.id != null ? String(o.id) : undefined,
    clave: String(claveRaw),
    descripcion: desc != null ? String(desc) : undefined,
    activo: o.activo !== false && o.active !== false,
    bajaRegistro: o.bajaRegistro,
  };
}

/**
 * Normaliza la respuesta de GET /claves-egreso.
 * `null` = payload inválido (no se debe vaciar el catálogo en memoria).
 */
export function coerceClaveEgresoList(raw: unknown): ClaveEgresoApiLike[] | null {
  if (raw == null) return [];
  if (Array.isArray(raw)) {
    return raw.map(coerceClaveEgresoItem).filter((x): x is ClaveEgresoApiLike => x !== null);
  }
  const o = asRecord(raw);
  if (!o) return null;
  const nested = o.claves ?? o.items ?? o.data ?? o.results;
  if (Array.isArray(nested)) {
    return nested.map(coerceClaveEgresoItem).filter((x): x is ClaveEgresoApiLike => x !== null);
  }
  return null;
}

function toExtra(input: {
  clave: string;
  descripcion?: string;
  id?: string;
}): ClaveEgresoExtra | null {
  const clave = normalizeClave(input.clave);
  if (!clave || esClaveEstatica(clave)) return null;
  return {
    clave,
    label: input.descripcion?.trim() || clave,
    id: input.id,
  };
}

/** Suscripción para que los formularios reaccionen al crear/sync claves. */
export function subscribeClavesEgresoCatalogo(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function snapshotClavesEgresoExtra(): ClaveEgresoExtra[] {
  return [...extrasByClave.values()];
}

/** Registra una clave nueva (p. ej. tras POST /claves-egreso). */
export function registrarClaveEgresoExtra(
  input: string | { clave: string; descripcion?: string; id?: string }
): void {
  const extra =
    typeof input === 'string'
      ? toExtra({ clave: input })
      : toExtra(input);
  if (!extra) return;

  const prev = extrasByClave.get(extra.clave);
  if (prev && prev.label === extra.label && prev.id === extra.id) return;

  extrasByClave.set(extra.clave, extra);
  notify();
}

/**
 * Upsert de claves API no estáticas. No vacía el catálogo si el payload es inválido
 * o viene vacío (evita borrar una clave recién creada por un GET stale).
 */
export function syncClavesEgresoExtraDesdeApi(list: unknown): void {
  const items = coerceClaveEgresoList(list);
  if (items === null) return;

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
    if (!prev || prev.label !== extra.label || prev.id !== extra.id) {
      extrasByClave.set(extra.clave, extra);
      changed = true;
    }
  }

  // Upsert / baja por activo=false. No podamos claves ausentes del response:
  // un GET stale no debe borrar una clave recién creada en memoria.
  if (changed) notify();
}

/** Validación de formularios: estáticas ∪ creadas en Gerencia. */
export function esClaveEgresoPermitida(clave: string): boolean {
  const c = normalizeClave(clave);
  if (!c) return false;
  if (CLAVES_EGRESO.some((x) => x.clave === c)) return true;
  return extrasByClave.has(c);
}

function extraToPreset(extra: ClaveEgresoExtra): ConceptoPreset {
  return {
    id: extra.id ?? `egr-extra-${extra.clave.toLowerCase()}`,
    clave: extra.clave,
    label: extra.label,
  };
}

/**
 * Conceptos del módulo = presets seed (IDS_EGRESO_*) ∪ claves API nuevas.
 * Misma regla para academia, torneo y curso de verano.
 */
export function conceptosEgresoModulo(seedIds: readonly string[]): ConceptoPreset[] {
  const seed = conceptosEgresoPorIds(seedIds);
  const seedClaves = new Set(seed.map((p) => p.clave).filter(Boolean));
  const extras = snapshotClavesEgresoExtra()
    .filter((e) => !seedClaves.has(e.clave))
    .map(extraToPreset)
    .sort((a, b) => (a.clave ?? '').localeCompare(b.clave ?? ''));
  return [...seed, ...extras];
}
