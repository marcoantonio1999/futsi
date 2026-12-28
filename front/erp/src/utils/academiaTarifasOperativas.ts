/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Tarifas operativas de academia: concepto de cobro + descuento enlazados.
 * El montoNeto es lo que paga el cliente; el descuento = bruto − neto.
 */

import type { ConceptoPreset } from '../constants/pagos';

export type TarifaAcademiaOperativa = {
  conceptoId: string;
  descuentoId: string;
  label: string;
  /** Monto neto a pagar por el cliente. */
  montoNeto: number;
  forzarMetodoPago?: 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA';
  cantidadMeses?: number;
};

export const TARIFAS_ACADEMIA_OPERATIVAS: readonly TarifaAcademiaOperativa[] = [
  {
    conceptoId: 'pago-efectivo',
    descuentoId: 'desc-pago-efectivo',
    label: 'Pago efectivo',
    montoNeto: 2750,
    forzarMetodoPago: 'EFECTIVO',
  },
  {
    conceptoId: 'cat-2021-2022',
    descuentoId: 'desc-cat-2021-2022',
    label: 'Cat 2021 y 2022',
    montoNeto: 1950,
  },
  {
    conceptoId: 'hermanos-tarifa',
    descuentoId: 'desc-hermanos-tarifa',
    label: 'Hermanos',
    montoNeto: 2550,
  },
  {
    conceptoId: 'bimestre',
    descuentoId: 'desc-bimestre',
    label: 'Bimestre',
    montoNeto: 5350,
    cantidadMeses: 2,
  },
] as const;

const byConceptoId = new Map(TARIFAS_ACADEMIA_OPERATIVAS.map((t) => [t.conceptoId, t]));
const byDescuentoId = new Map(TARIFAS_ACADEMIA_OPERATIVAS.map((t) => [t.descuentoId, t]));

export function tarifaOperativaPorConceptoId(
  id: string | null | undefined
): TarifaAcademiaOperativa | undefined {
  if (!id) return undefined;
  return byConceptoId.get(id);
}

export function tarifaOperativaPorDescuentoId(
  id: string | null | undefined
): TarifaAcademiaOperativa | undefined {
  if (!id) return undefined;
  return byDescuentoId.get(id);
}

export function esTarifaOperativaConceptoId(id: string | null | undefined): boolean {
  return Boolean(tarifaOperativaPorConceptoId(id));
}

export function esDescuentoTarifaOperativa(preset: ConceptoPreset | undefined): boolean {
  if (!preset) return false;
  return Boolean(tarifaOperativaPorDescuentoId(preset.id));
}

/** Presets de cobro derivados de las tarifas operativas. */
export function conceptosPagoTarifasOperativas(): ConceptoPreset[] {
  return TARIFAS_ACADEMIA_OPERATIVAS.map((t) => ({
    id: t.conceptoId,
    clave: 'ACA',
    label: t.label,
    montoSugerido: t.montoNeto,
    montoFijo: true,
    forzarMetodoPago: t.forzarMetodoPago,
    cantidadMeses: t.cantidadMeses,
    descuentoId: t.descuentoId,
    clasificacionNombre: 'Mensualidad',
  }));
}

/** Presets de descuento (mismo monto neto de referencia). */
export function descuentosAcademiaOperativos(): ConceptoPreset[] {
  return TARIFAS_ACADEMIA_OPERATIVAS.map((t) => ({
    id: t.descuentoId,
    label: t.label,
    montoSugerido: t.montoNeto,
    montoFijo: true,
    cantidadMeses: t.cantidadMeses,
  }));
}

function redondear(m: number): number {
  return Math.round(m * 100) / 100;
}

/**
 * Bruto de la deuda al aplicar una tarifa operativa.
 * Base = tarifa mensual × meses (o mes dirigido); nunca menor al neto.
 */
export function brutoParaTarifaOperativa(opts: {
  tarifa: TarifaAcademiaOperativa;
  tarifaAlumno: number;
  adeudoBase?: number;
  montoMesSeleccionado?: number | null;
}): number {
  const meses = Math.max(1, opts.tarifa.cantidadMeses ?? 1);
  const unit =
    opts.montoMesSeleccionado != null && opts.montoMesSeleccionado > 0.009
      ? opts.montoMesSeleccionado
      : opts.tarifaAlumno > 0.009
        ? opts.tarifaAlumno
        : opts.tarifa.montoNeto;

  let bruto = redondear(unit * meses);
  if (bruto < opts.tarifa.montoNeto) {
    bruto = opts.tarifa.montoNeto;
  }
  return bruto;
}

export function descuentoParaTarifaOperativa(bruto: number, montoNeto: number): number {
  return Math.max(0, redondear(bruto - montoNeto));
}
