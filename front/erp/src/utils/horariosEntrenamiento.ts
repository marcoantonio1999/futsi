/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { VentanaEdicionAsistencia } from '../types';
import type { DiaSemana, HorarioEntrenamientoSlot } from '../api/horariosEntrenamientoMappers';

export const DIAS_SEMANA: { id: DiaSemana; label: string; jsDay: number }[] = [
  { id: 'DOMINGO', label: 'Domingo', jsDay: 0 },
  { id: 'LUNES', label: 'Lunes', jsDay: 1 },
  { id: 'MARTES', label: 'Martes', jsDay: 2 },
  { id: 'MIERCOLES', label: 'Miércoles', jsDay: 3 },
  { id: 'JUEVES', label: 'Jueves', jsDay: 4 },
  { id: 'VIERNES', label: 'Viernes', jsDay: 5 },
  { id: 'SABADO', label: 'Sábado', jsDay: 6 },
];

export function diaSemanaDesdeFecha(fecha: string): DiaSemana {
  return diaSemanaDeFechaCalendario(fecha);
}

const MAPA_DIA_CORTO: Record<string, DiaSemana> = {
  Sun: 'DOMINGO',
  Mon: 'LUNES',
  Tue: 'MARTES',
  Wed: 'MIERCOLES',
  Thu: 'JUEVES',
  Fri: 'VIERNES',
  Sat: 'SABADO',
};

/** Día de la semana para una fecha civil YYYY-MM-DD (zona Ciudad de México). */
export function diaSemanaDeFechaCalendario(
  fecha: string,
  timeZone = 'America/Mexico_City'
): DiaSemana {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  if (!m) return 'LUNES';
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ref = new Date(Date.UTC(y, mo - 1, d, 18, 0, 0));
  const wd = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(ref);
  return MAPA_DIA_CORTO[wd] ?? 'LUNES';
}

export function etiquetaDiaSemana(dia: DiaSemana): string {
  return DIAS_SEMANA.find((d) => d.id === dia)?.label ?? dia;
}

function hoyMexicoISO(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function minutosMexico(): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Mexico_City',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}

function parseHoraMinutos(hora: string): number {
  const [h, m] = hora.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** Minutos de margen antes del inicio y después del cierre para el pase de lista. */
export const MARGEN_PASE_LISTA_MINUTOS = 10;

/** Calcula ventana de edición en modo mock (America/Mexico_City). */
export function calcularVentanaMock(
  fecha: string,
  horarios: HorarioEntrenamientoSlot[],
  bloqueado: boolean,
  opts: { usaHorarioGrupo?: boolean; puedeGestionar?: boolean } = {}
): VentanaEdicionAsistencia {
  const dia = diaSemanaDesdeFecha(fecha);
  const slots = horarios.filter((h) => h.diaSemana === dia && h.activo !== false);
  const esHoy = fecha === hoyMexicoISO();
  const ahora = minutosMexico();

  let horarioDelDia: VentanaEdicionAsistencia['horarioDelDia'] = null;
  let enHorario = false;

  for (const slot of slots) {
    const ini = parseHoraMinutos(slot.horaInicio) - MARGEN_PASE_LISTA_MINUTOS;
    const fin = parseHoraMinutos(slot.horaFin) + MARGEN_PASE_LISTA_MINUTOS;
    if (!horarioDelDia) {
      horarioDelDia = { horaInicio: slot.horaInicio, horaFin: slot.horaFin };
    }
    if (esHoy && ahora >= ini && ahora <= fin) {
      enHorario = true;
      horarioDelDia = { horaInicio: slot.horaInicio, horaFin: slot.horaFin };
      break;
    }
  }

  const editable = esHoy && enHorario && !bloqueado;
  // Dentro del horario (± margen), si está bloqueado se puede desbloquear vía PATCH
  const puedeDesbloquear = esHoy && enHorario && bloqueado;

  return {
    enHorarioEntrenamiento: esHoy && enHorario,
    editable,
    puedeDesbloquear,
    usaHorarioGrupo: opts.usaHorarioGrupo === true,
    horarioDelDia: slots.length > 0 ? horarioDelDia : null,
  };
}

export function mensajeVentanaAsistencia(ventana: VentanaEdicionAsistencia | null): string | null {
  if (!ventana) return null;
  if (ventana.enHorarioEntrenamiento && ventana.editable) return null;
  if (!ventana.horarioDelDia) {
    return 'No hay horario de entrenamiento configurado para este día.';
  }
  const { horaInicio, horaFin } = ventana.horarioDelDia;
  if (!ventana.enHorarioEntrenamiento) {
    return `Fuera de la ventana de pase de lista (${horaInicio} – ${horaFin}, ±${MARGEN_PASE_LISTA_MINUTOS} min, zona Ciudad de México). No se puede editar.`;
  }
  if (!ventana.editable) {
    return 'El pase de lista está bloqueado. Desbloquéalo durante la ventana de entrenamiento para editar.';
  }
  return null;
}
