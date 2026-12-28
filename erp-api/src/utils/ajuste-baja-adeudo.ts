/**
 * Meses que no se cobran porque el alumno estaba de baja.
 * El mes de la baja y el de la reactivación sí se cobran: la deuda previa continúa.
 */

import { isoMes, iterMeses, mesAnterior } from './adeudos-alumno.js';

export type EventoEstadoAlumno = {
  accion: string;
  createdAt: Date;
};

export type AjusteBajaAdeudo = {
  mesHasta: string;
  mesesSinCargo: string[];
};

function mesSiguiente(mes: string): string {
  const [y, m] = mes.split('-').map(Number) as [number, number];
  if (m === 12) return `${y + 1}-01`;
  return `${y}-${String(m + 1).padStart(2, '0')}`;
}

export function ajusteMesesPorBaja(input: {
  activo: boolean;
  fechaDesactivacion: Date | null;
  eventos: EventoEstadoAlumno[];
  mesHastaRef: string;
}): AjusteBajaAdeudo {
  const eventos = [...input.eventos]
    .filter((e) => e.accion === 'BAJA' || e.accion === 'ACTIVACION')
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  const meses = new Set<string>();
  let bajaAbierta: Date | null = null;

  for (const evento of eventos) {
    if (evento.accion === 'BAJA') {
      if (!bajaAbierta) bajaAbierta = evento.createdAt;
      continue;
    }
    if (!bajaAbierta) continue;
    const desde = mesSiguiente(isoMes(bajaAbierta));
    const hasta = mesAnterior(isoMes(evento.createdAt));
    if (desde <= hasta) {
      for (const mes of iterMeses(desde, hasta)) meses.add(mes);
    }
    bajaAbierta = null;
  }

  if (!input.activo && !bajaAbierta && input.fechaDesactivacion) {
    bajaAbierta = input.fechaDesactivacion;
  }

  let mesHasta = input.mesHastaRef;
  if (!input.activo && bajaAbierta) {
    const mesBaja = isoMes(bajaAbierta);
    if (mesBaja < mesHasta) mesHasta = mesBaja;
  }

  return { mesHasta, mesesSinCargo: [...meses].sort() };
}
