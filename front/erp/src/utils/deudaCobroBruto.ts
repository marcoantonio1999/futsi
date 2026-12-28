/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Monto bruto al persistir deuda según el concepto elegido (no el adeudo global).
 */

import {
  calcularMontoSugerido,
  type ConceptoPreset,
  type ConceptoPagoCursoVeranoApi,
} from '../constants/pagos';
import {
  brutoParaTarifaOperativa,
  esTarifaOperativaConceptoId,
  tarifaOperativaPorConceptoId,
} from './academiaTarifasOperativas';

function redondearMonto(m: number): number {
  return Math.round(m * 100) / 100;
}

export function esMensualidadAcademia(preset: ConceptoPreset | undefined): boolean {
  if (!preset) return true;
  const clave = preset.clave?.toUpperCase();
  if (clave === 'ACA' || preset.id === 'aca') return true;
  return esTarifaOperativaConceptoId(preset.id);
}

/** Monto de un mes concreto elegido (no el adeudo acumulado). */
export function montoMesAcademiaSeleccionado(opts: {
  mesAPagar: string | null;
  mesRowExigible?: number | null;
  tarifaAlumno: number;
}): number | null {
  if (!opts.mesAPagar) return null;
  if (opts.mesRowExigible != null && opts.mesRowExigible > 0) {
    return redondearMonto(opts.mesRowExigible);
  }
  if (opts.tarifaAlumno > 0) return opts.tarifaAlumno;
  return null;
}

/** Bruto de deuda en cobro simple de academia. */
export function montoBrutoDeudaAcademia(opts: {
  preset: ConceptoPreset | undefined;
  tarifaAlumno: number;
  brutoReferenciaAdeudo: number;
  mesMontoExigible?: number | null;
  /** true si el cajero eligió un mes concreto (no usar adeudo total). */
  mesDirigido?: boolean;
  montoDescuento?: number;
}): number {
  const {
    preset,
    tarifaAlumno,
    brutoReferenciaAdeudo,
    mesMontoExigible,
    mesDirigido,
    montoDescuento = 0,
  } = opts;

  const tarifaOp = tarifaOperativaPorConceptoId(preset?.id);
  if (tarifaOp) {
    return brutoParaTarifaOperativa({
      tarifa: tarifaOp,
      tarifaAlumno,
      adeudoBase: brutoReferenciaAdeudo,
      montoMesSeleccionado: mesDirigido ? mesMontoExigible : null,
    });
  }

  if (esMensualidadAcademia(preset)) {
    if (mesMontoExigible != null && mesMontoExigible > 0) {
      return redondearMonto(mesMontoExigible);
    }
    if (mesDirigido && tarifaAlumno > 0) return tarifaAlumno;
    if (brutoReferenciaAdeudo > 0) return brutoReferenciaAdeudo;
    if (tarifaAlumno > 0) return tarifaAlumno;
    const sugerido = preset ? calcularMontoSugerido(preset, tarifaAlumno) : undefined;
    if (sugerido != null && sugerido > 0) return sugerido;
    if (montoDescuento > 0) return montoDescuento;
    return 0;
  }

  const sugerido = calcularMontoSugerido(preset!, tarifaAlumno);
  if (sugerido != null && sugerido > 0) return sugerido;
  if (preset!.montoSugerido != null && preset!.montoSugerido > 0) return preset!.montoSugerido;
  return 0;
}

/** Bruto de deuda en cobro simple de curso de verano (precio del concepto, no adeudo acumulado). */
export function montoBrutoDeudaCursoVerano(opts: {
  conceptoApi: ConceptoPagoCursoVeranoApi;
  tarifaRef: number;
  adelantoSemanasCompletas: boolean;
  cantidad: number;
  aplicarDescuento: boolean;
  montoDescuento: number;
}): number {
  const {
    conceptoApi,
    tarifaRef,
    adelantoSemanasCompletas,
    cantidad,
    aplicarDescuento,
    montoDescuento,
  } = opts;

  let base = tarifaRef > 0 ? tarifaRef : 0;

  if (conceptoApi === 'SEMANAL' || conceptoApi === 'DIARIO') {
    if (adelantoSemanasCompletas && tarifaRef > 0) {
      base = tarifaRef * Math.max(1, cantidad);
    } else if (
      aplicarDescuento &&
      montoDescuento > base + 0.009 &&
      tarifaRef > 0
    ) {
      base = tarifaRef * Math.max(1, Math.ceil(montoDescuento / tarifaRef));
    }
  }

  return redondearMonto(base);
}

export type TipoConceptoDeudaTorneo = 'cuota' | 'pendiente' | 'partido';

/** Bruto de deuda en cobro simple de torneo (cuota/partido elegido, no adeudo total por defecto). */
export function montoBrutoDeudaTorneo(opts: {
  tipoConcepto: TipoConceptoDeudaTorneo;
  tarifaCuota: number;
  adeudoBase: number;
  montoPartido?: number;
  /** Falta de la semana en curso (ya descontado adelanto previo). */
  adeudoSemanaActual?: number;
  aplicarDescuento: boolean;
  montoDescuento: number;
}): number {
  const {
    tipoConcepto,
    tarifaCuota,
    adeudoBase,
    montoPartido,
    adeudoSemanaActual,
    aplicarDescuento,
    montoDescuento,
  } = opts;

  let base = 0;
  if (tipoConcepto === 'pendiente') {
    base = adeudoBase > 0 ? adeudoBase : tarifaCuota;
  } else if (tipoConcepto === 'partido' && montoPartido != null && montoPartido > 0) {
    base = montoPartido;
  } else if ((adeudoSemanaActual ?? 0) > 0.009) {
    base = adeudoSemanaActual!;
  } else {
    base = tarifaCuota > 0 ? tarifaCuota : adeudoBase;
  }

  if (aplicarDescuento && montoDescuento > base + 0.009 && tarifaCuota > 0) {
    base = tarifaCuota * Math.max(1, Math.ceil(montoDescuento / tarifaCuota));
  }

  return redondearMonto(base);
}

export function netoDeudaDesdeBruto(bruto: number, montoDescuento = 0): number {
  return Math.max(0, redondearMonto(bruto - Math.max(0, montoDescuento)));
}
