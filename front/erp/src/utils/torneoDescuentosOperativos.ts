/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Descuentos operativos fijos en cobros de torneo (siempre visibles en caja).
 */

export type ModoDescuentoTorneoPreset = 'MONTO' | 'PORCENTAJE';

export interface DescuentoTorneoPreset {
  id: string;
  label: string;
  modo: ModoDescuentoTorneoPreset;
  valor: number;
  /** Descuento = una cuota de partido (rival no se presentó). */
  unaCuotaPartido?: boolean;
  /** Descuento = adeudo pendiente completo (campeón). */
  adeudoCompleto?: boolean;
}

export const DESCUENTOS_TORNEO_OPERATIVOS: DescuentoTorneoPreset[] = [
  {
    id: 'torneo-desc-rival-no-presentado',
    label: 'Rival no se presentó',
    modo: 'MONTO',
    valor: 0,
    unaCuotaPartido: true,
  },
  {
    id: 'torneo-desc-campeon',
    label: 'Campeón del torneo',
    modo: 'MONTO',
    valor: 0,
    adeudoCompleto: true,
  },
];

const CLAVES_OPERATIVAS = new Set(['RNP', 'CAM']);

export function esClaveDescuentoTorneoOperativa(clave?: string | null): boolean {
  return Boolean(clave && CLAVES_OPERATIVAS.has(clave.trim().toUpperCase()));
}

/** Monto sugerido al elegir un preset de descuento en la hoja del equipo. */
export function montoDescuentoDesdePresetTorneo(
  preset: DescuentoTorneoPreset,
  opts: { adeudoBase: number; tarifaCuota: number; montoPartido?: number }
): number {
  const { adeudoBase, tarifaCuota, montoPartido } = opts;
  const cuotaPartido =
    montoPartido != null && montoPartido > 0 ? montoPartido : tarifaCuota;
  if (preset.unaCuotaPartido && cuotaPartido > 0) {
    return Math.round(cuotaPartido * 100) / 100;
  }
  if (preset.adeudoCompleto) {
    const ref = adeudoBase > 0 ? adeudoBase : tarifaCuota;
    return Math.max(0, Math.round(ref * 100) / 100);
  }
  if (preset.valor <= 0) return 0;
  const ref = adeudoBase > 0 ? adeudoBase : tarifaCuota;
  if (preset.modo === 'PORCENTAJE') {
    return Math.round(((ref * preset.valor) / 100) * 100) / 100;
  }
  return Math.round(preset.valor * 100) / 100;
}
