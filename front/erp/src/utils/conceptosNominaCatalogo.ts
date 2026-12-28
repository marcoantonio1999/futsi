/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Convierte el catálogo de nómina (coaches / admin) en presets de egreso
 * con sueldo predefinido por sede.
 */

import type { NominaAdminMonto } from '../api/nominaAdminMontosMappers';
import type { NominaCoachMonto } from '../api/nominaCoachesMontosMappers';
import {
  CLAVE_EGRESO_NOMINA_ADMIN,
  CLAVE_EGRESO_NOMINA_COACHES,
  type ConceptoPreset,
  conceptoNominaAdmin,
  conceptoNominaCoach,
  formatMonto,
  presetIdNominaAdmin,
  presetIdNominaCoach,
} from '../constants/pagos';

export function presetsDesdeCatalogoCoaches(
  catalogo: NominaCoachMonto[]
): ConceptoPreset[] {
  return catalogo
    .filter((c) => c.entrenadorId && (c.monto ?? 0) >= 0)
    .map((c) => {
      const monto = Number(c.monto) || 0;
      return {
        id: presetIdNominaCoach(c.entrenadorId),
        clave: CLAVE_EGRESO_NOMINA_COACHES,
        label: conceptoNominaCoach(c.nombre),
        montoSugerido: monto,
        montoFijo: true,
        clasificacionNombre: 'Nómina coaches',
      };
    });
}

export function presetsDesdeCatalogoAdmin(
  catalogo: NominaAdminMonto[]
): ConceptoPreset[] {
  return catalogo.map((c) => {
    const monto = Number(c.monto) || 0;
    return {
      id: presetIdNominaAdmin(c.id),
      clave: CLAVE_EGRESO_NOMINA_ADMIN,
      label: conceptoNominaAdmin(c.nombre),
      montoSugerido: monto,
      montoFijo: true,
      clasificacionNombre: 'Nómina administrativa',
    };
  });
}

/** Inserta conceptos de personal al inicio; conserva genéricos COA/ADM al final. */
export function fusionarConceptosConNominaCatalogo(
  base: ConceptoPreset[],
  coaches: NominaCoachMonto[],
  admin: NominaAdminMonto[]
): ConceptoPreset[] {
  const personales = [
    ...presetsDesdeCatalogoCoaches(coaches),
    ...presetsDesdeCatalogoAdmin(admin),
  ];
  if (!personales.length) return base;

  const personalIds = new Set(personales.map((p) => p.id));
  const resto = base.filter((p) => !personalIds.has(p.id));

  // Etiqueta de genéricos para distinguirlos de los personales.
  const restoEtiquetado = resto.map((p) => {
    if (p.id === 'coa' || p.clave === CLAVE_EGRESO_NOMINA_COACHES) {
      return { ...p, label: p.label.includes('otra') ? p.label : `${p.label} (otra)` };
    }
    if (p.id === 'adm' || p.clave === CLAVE_EGRESO_NOMINA_ADMIN) {
      return { ...p, label: p.label.includes('otra') ? p.label : `${p.label} (otra)` };
    }
    return p;
  });

  return [...personales, ...restoEtiquetado];
}

export function detalleMontoNomina(monto?: number | null): string {
  if (monto == null || !(monto >= 0)) return '';
  return formatMonto(monto);
}
