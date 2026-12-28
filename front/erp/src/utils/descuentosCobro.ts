/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Varios descuentos en un mismo cobro (academia / curso de verano).
 */

export interface ItemDescuentoCobro {
  id: string;
  tipoDescuentoId: string;
  motivo: string;
  monto: number;
  /** En cobro múltiple: línea/concepto al que aplica. */
  lineaId: string | null;
}

export function nuevoItemDescuentoCobro(
  partial?: Partial<ItemDescuentoCobro>
): ItemDescuentoCobro {
  return {
    id: partial?.id ?? `desc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    tipoDescuentoId: partial?.tipoDescuentoId ?? '',
    motivo: partial?.motivo ?? '',
    monto: Math.max(0, Number(partial?.monto) || 0),
    lineaId: partial?.lineaId ?? null,
  };
}

export function itemsDescuentoValidos(items: ItemDescuentoCobro[]): ItemDescuentoCobro[] {
  return items.filter((d) => d.monto > 0 && (d.motivo.trim() || d.tipoDescuentoId));
}

export function totalDescuentosCobro(items: ItemDescuentoCobro[]): number {
  return itemsDescuentoValidos(items).reduce((s, d) => s + Math.max(0, Number(d.monto) || 0), 0);
}

export function motivoDescuentosCombinado(
  items: ItemDescuentoCobro[],
  fallback = 'Pago en efectivo'
): string {
  const motivos = itemsDescuentoValidos(items)
    .map((d) => d.motivo.trim() || fallback)
    .filter(Boolean);
  if (motivos.length === 0) return fallback;
  return [...new Set(motivos)].join(' · ');
}

function resolverLineaDescuento(
  d: ItemDescuentoCobro,
  idsLinea: Set<string>,
  fallback: string | null,
  opts?: { cobroMultiple?: boolean; usarLineaId?: boolean }
): string | null {
  if (opts?.usarLineaId && d.lineaId && idsLinea.has(d.lineaId)) return d.lineaId;
  if (!opts?.cobroMultiple) return fallback;
  if (d.lineaId && idsLinea.has(d.lineaId)) return d.lineaId;
  return fallback;
}

/**
 * Agrupa montos de descuento por id de línea de cobro.
 * Si no hay cobro múltiple, todo va a `fallbackLineaId` (p. ej. `unica`).
 */
export function descuentosPorLineaMap(
  items: ItemDescuentoCobro[],
  lineas: { id: string }[],
  opts?: {
    cobroMultiple?: boolean;
    fallbackLineaId?: string | null;
    usarLineaId?: boolean;
  }
): Record<string, number> {
  const validos = itemsDescuentoValidos(items);
  const porLinea: Record<string, number> = {};
  if (validos.length === 0) return porLinea;

  const idsLinea = new Set(lineas.map((l) => l.id));
  const fallback =
    opts?.fallbackLineaId && idsLinea.has(opts.fallbackLineaId)
      ? opts.fallbackLineaId
      : lineas[0]?.id ?? null;

  for (const d of validos) {
    const target = resolverLineaDescuento(d, idsLinea, fallback, opts);
    if (!target) continue;
    porLinea[target] = Math.round(((porLinea[target] || 0) + d.monto) * 100) / 100;
  }
  return porLinea;
}

/** Descuentos que caen en una línea concreta (mismo criterio que el mapa). */
export function itemsDescuentoEnLinea(
  items: ItemDescuentoCobro[],
  lineaId: string,
  lineas: { id: string }[],
  opts?: {
    cobroMultiple?: boolean;
    fallbackLineaId?: string | null;
    usarLineaId?: boolean;
  }
): ItemDescuentoCobro[] {
  const validos = itemsDescuentoValidos(items);
  const idsLinea = new Set(lineas.map((l) => l.id));
  const fallback =
    opts?.fallbackLineaId && idsLinea.has(opts.fallbackLineaId)
      ? opts.fallbackLineaId
      : lineas[0]?.id ?? null;
  return validos.filter(
    (d) => resolverLineaDescuento(d, idsLinea, fallback, opts) === lineaId
  );
}

export function esUuidTipoDescuento(id: string | null | undefined): boolean {
  if (!id) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

/** Primer tipo de descuento del catálogo (UUID). Ignora presets locales como «otro-descuento». */
export function primerTipoDescuentoId(items: ItemDescuentoCobro[]): string | undefined {
  const id = itemsDescuentoValidos(items).find((d) => esUuidTipoDescuento(d.tipoDescuentoId))
    ?.tipoDescuentoId;
  return id || undefined;
}
