/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Jugador, MovimientoAlumno, TipoMovimiento } from '../types';
import { getLocalTodayISO } from '../constants/pagos';

export const ESTATUS_PAGO_AL_CORRIENTE = 'AL_CORRIENTE';
export const ESTATUS_PAGO_DEUDOR = 'DEUDOR';
const ESTATUS_EXCLUIDOS = new Set(['PAUSA_AUTORIZADA', 'BAJA', 'INACTIVO']);

/**
 * Estatus mostrado según adeudos reales del API.
 * Si hay adeudo exigible neto pendiente → DEUDOR, aunque el registro diga AL_CORRIENTE.
 */
export function estatusPagoEfectivo(
  estatusRegistrado: string | undefined,
  totalAdeudoPendiente: number | null | undefined,
  saldoAFavor?: number | null
): string | undefined {
  if (estatusRegistrado && ESTATUS_EXCLUIDOS.has(estatusRegistrado)) {
    return estatusRegistrado;
  }
  if (totalAdeudoPendiente != null) {
    const neto = Math.max(
      0,
      Math.round((totalAdeudoPendiente - Math.max(0, Number(saldoAFavor) || 0)) * 100) / 100
    );
    return neto > 0 ? ESTATUS_PAGO_DEUDOR : ESTATUS_PAGO_AL_CORRIENTE;
  }
  return estatusRegistrado;
}

export function clasesBadgeEstatusPago(estatus?: string): string {
  switch (estatus) {
    case ESTATUS_PAGO_AL_CORRIENTE:
      return 'bg-emerald-100 text-emerald-900';
    case ESTATUS_PAGO_DEUDOR:
      return 'bg-red-100 text-red-900';
    case 'PAUSA_AUTORIZADA':
      return 'bg-sky-100 text-sky-900';
    default:
      return 'bg-gray-100 text-gray-700';
  }
}

export function labelEstatusPago(estatus?: string): string {
  switch (estatus) {
    case 'AL_CORRIENTE':
      return 'Al corriente';
    case 'DEUDOR':
      return 'Deudor';
    case 'PAUSA_AUTORIZADA':
      return 'Pausa autorizada';
    case 'INACTIVO':
    case 'BAJA':
      return 'Baja';
    default:
      return estatus ? estatus.replace(/_/g, ' ').toLowerCase() : 'Sin estatus';
  }
}

export function resumenMovimientosMes(
  jugadorId: string,
  historial: MovimientoAlumno[],
  mes: string
): { totalPagos: number; totalDescuentos: number; neto: number } {
  let totalPagos = 0;
  let totalDescuentos = 0;

  for (const m of historial) {
    if (m.jugadorId !== jugadorId) continue;

    if (m.tipo === 'descuento') {
      const mesDir = m.mesAplicado?.trim();
      const mesDesc =
        mesDir && /^\d{4}-(0[1-9]|1[0-2])$/.test(mesDir) ? mesDir : m.fecha.slice(0, 7);
      if (mesDesc === mes) totalDescuentos += m.monto;
      continue;
    }

    if (m.tipo !== 'pago') continue;

    const mesDir = m.mesAplicado?.trim();
    if (mesDir && /^\d{4}-(0[1-9]|1[0-2])$/.test(mesDir)) {
      if (mesDir === mes) {
        totalPagos += m.monto;
        if (m.montoDescuento && m.montoDescuento > 0) totalDescuentos += m.montoDescuento;
      }
      continue;
    }

    if (m.fecha.startsWith(mes)) {
      totalPagos += m.monto;
      if (m.montoDescuento && m.montoDescuento > 0) totalDescuentos += m.montoDescuento;
    }
  }

  return { totalPagos, totalDescuentos, neto: totalPagos - totalDescuentos };
}

/**
 * El alumno cubrió la mensualidad del mes si sus pagos alcanzan
 * la tarifa menos los descuentos aplicados en el mismo periodo.
 */
export function cumpleObligacionMensual(
  jugadorId: string,
  historial: MovimientoAlumno[],
  mes: string,
  tarifaMensual: number
): boolean {
  const { totalPagos, totalDescuentos } = resumenMovimientosMes(jugadorId, historial, mes);
  const montoRequerido = Math.max(0, tarifaMensual - totalDescuentos);
  return totalPagos >= montoRequerido;
}

export function resumenObligacionMensual(
  jugadorId: string,
  historial: MovimientoAlumno[],
  mes: string,
  tarifaMensual: number
): {
  montoAPagar: number;
  montoPagado: number;
  montoAdeudado: number;
  totalDescuentos: number;
  saldoAFavor: number;
} {
  const { totalPagos, totalDescuentos } = resumenMovimientosMes(jugadorId, historial, mes);
  const montoAPagar = Math.max(0, tarifaMensual - totalDescuentos);
  const montoAdeudado = Math.max(0, montoAPagar - totalPagos);
  return {
    montoAPagar,
    montoPagado: totalPagos,
    montoAdeudado,
    totalDescuentos,
    saldoAFavor: 0,
  };
}

/** Alumno que debe mensualidad o tiene estatus de deuda. */
export function alumnoPendientePago(
  jugador: Jugador,
  historial: MovimientoAlumno[],
  mes: string = getLocalTodayISO().slice(0, 7),
  tarifaMensual?: number
): boolean {
  if (jugador.estatusPago && ESTATUS_EXCLUIDOS.has(jugador.estatusPago)) return false;

  if (tarifaMensual && tarifaMensual > 0) {
    if (cumpleObligacionMensual(jugador.id, historial, mes, tarifaMensual)) {
      return false;
    }
  } else {
    const { totalPagos } = resumenMovimientosMes(jugador.id, historial, mes);
    if (totalPagos > 0) return false;
  }

  if (jugador.estatusPago === ESTATUS_PAGO_AL_CORRIENTE) return false;
  return true;
}

/** Tras registrar un pago o descuento, el alumno deudor debe quedar al corriente de inmediato. */
export function debeMarcarAlCorrienteTrasPago(
  jugador: Jugador | undefined,
  tipo: TipoMovimiento,
  eraPendienteDePago: boolean
): boolean {
  if (!jugador || (tipo !== 'pago' && tipo !== 'descuento')) return false;
  if (jugador.estatusPago && ESTATUS_EXCLUIDOS.has(jugador.estatusPago)) return false;
  if (jugador.estatusPago === ESTATUS_PAGO_AL_CORRIENTE && !eraPendienteDePago) return false;
  return jugador.estatusPago === ESTATUS_PAGO_DEUDOR || eraPendienteDePago;
}
