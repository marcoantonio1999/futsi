/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Derivados de estado de cuenta para el portal de padres:
 * vencidos, próximo pago y días restantes.
 */

import type { AdeudoMensualAlumno, ResumenAdeudosAlumno } from './adeudosAlumno';
import { getLocalTodayISO } from '../constants/pagos';
import { formatFechaISO } from './fecha';

/** Día del mes en que vence la mensualidad (política academia). */
export const DIA_VENCIMIENTO_MENSUALIDAD = 5;

export interface ProximoPagoPortal {
  mes: string;
  mesLabel: string;
  monto: number;
  fechaVencimiento: string;
  diasRestantes: number;
  vencido: boolean;
  estado: AdeudoMensualAlumno['estado'];
}

export interface MesCalendarioPago {
  mes: string;
  mesLabel: string;
  fechaVencimiento: string;
  monto: number;
  montoPagado: number;
  estado: AdeudoMensualAlumno['estado'];
  vencido: boolean;
  diasRestantes: number;
}

function fechaVencimientoMes(mes: string, dia = DIA_VENCIMIENTO_MENSUALIDAD): string {
  const [y, m] = mes.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  const d = Math.min(Math.max(1, dia), last);
  return `${mes}-${String(d).padStart(2, '0')}`;
}

function diffDias(desdeISO: string, hastaISO: string): number {
  const a = new Date(`${desdeISO}T12:00:00`);
  const b = new Date(`${hastaISO}T12:00:00`);
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

export function mesesPendientes(resumen: ResumenAdeudosAlumno | null | undefined): AdeudoMensualAlumno[] {
  if (!resumen?.meses?.length) return [];
  return resumen.meses.filter((m) => m.estado === 'adeudo' || m.estado === 'parcial');
}

export function pagosVencidos(
  resumen: ResumenAdeudosAlumno | null | undefined,
  hoy = getLocalTodayISO()
): MesCalendarioPago[] {
  return mesesPendientes(resumen)
    .map((m) => aMesCalendario(m, hoy))
    .filter((m) => m.vencido)
    .sort((a, b) => a.mes.localeCompare(b.mes));
}

export function proximoPago(
  resumen: ResumenAdeudosAlumno | null | undefined,
  hoy = getLocalTodayISO()
): ProximoPagoPortal | null {
  const pendientes = mesesPendientes(resumen).sort((a, b) => a.mes.localeCompare(b.mes));
  if (!pendientes.length) return null;
  const m = pendientes[0]!;
  const fechaVencimiento = fechaVencimientoMes(m.mes);
  const dias = diffDias(hoy, fechaVencimiento);
  return {
    mes: m.mes,
    mesLabel: m.mesLabel,
    monto: m.montoExigible > 0 ? m.montoExigible : m.montoAdeudado,
    fechaVencimiento,
    diasRestantes: dias,
    vencido: dias < 0,
    estado: m.estado,
  };
}

export function calendarioPagos(
  resumen: ResumenAdeudosAlumno | null | undefined,
  hoy = getLocalTodayISO()
): MesCalendarioPago[] {
  if (!resumen?.meses?.length) return [];
  return [...resumen.meses]
    .sort((a, b) => a.mes.localeCompare(b.mes))
    .map((m) => aMesCalendario(m, hoy));
}

function aMesCalendario(m: AdeudoMensualAlumno, hoy: string): MesCalendarioPago {
  const fechaVencimiento = fechaVencimientoMes(m.mes);
  const dias = diffDias(hoy, fechaVencimiento);
  const pendiente = m.estado === 'adeudo' || m.estado === 'parcial';
  return {
    mes: m.mes,
    mesLabel: m.mesLabel,
    fechaVencimiento,
    monto: m.montoAPagar,
    montoPagado: m.montoPagado,
    estado: m.estado,
    vencido: pendiente && dias < 0,
    diasRestantes: dias,
  };
}

export function formatFechaCorta(iso: string): string {
  return formatFechaISO(iso);
}

export function etiquetaDiasRestantes(dias: number): string {
  if (dias < 0) {
    const n = Math.abs(dias);
    return n === 1 ? 'Vencido hace 1 día' : `Vencido hace ${n} días`;
  }
  if (dias === 0) return 'Vence hoy';
  if (dias === 1) return '1 día restante';
  return `${dias} días restantes`;
}
