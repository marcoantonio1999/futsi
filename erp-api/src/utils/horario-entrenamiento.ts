import type { DiaSemana, Prisma } from '@prisma/client';
import db from '../config/database.js';
import { HORARIOS_ENTRENAMIENTO_DEFECTO } from '../constants/horarios-defecto.js';
import { httpError } from './httpError.js';
import { esSoloFechaUtc } from './zona-horaria.js';

/** Zona horaria de operación de las filiales (Mérida / CDMX, UTC-6). */
export const ZONA_HORARIA_OPERACION = 'America/Mexico_City';

const horarioSelect = {
  id: true,
  sedeId: true,
  grupoId: true,
  diaSemana: true,
  horaInicio: true,
  horaFin: true,
  activo: true,
  updatedAt: true,
} satisfies Prisma.HorarioEntrenamientoSelect;

export type HorarioEntrenamientoSlot = Prisma.HorarioEntrenamientoGetPayload<{
  select: typeof horarioSelect;
}>;

const MAPA_DIA_JS_A_ENUM: Record<number, DiaSemana> = {
  0: 'DOMINGO',
  1: 'LUNES',
  2: 'MARTES',
  3: 'MIERCOLES',
  4: 'JUEVES',
  5: 'VIERNES',
  6: 'SABADO',
};

const MAPA_WEEKDAY_EN: Record<string, DiaSemana> = {
  Sun: 'DOMINGO',
  Mon: 'LUNES',
  Tue: 'MARTES',
  Wed: 'MIERCOLES',
  Thu: 'JUEVES',
  Fri: 'VIERNES',
  Sat: 'SABADO',
};

type PartesFechaLocal = {
  fecha: string; // YYYY-MM-DD
  hora: number;
  minuto: number;
  diaSemana: DiaSemana;
  horaActual: string; // HH:mm
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function partesEnZona(date: Date, timeZone = ZONA_HORARIA_OPERACION): PartesFechaLocal {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });

  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  const year = get('year');
  const month = get('month');
  const day = get('day');
  let hour = Number(get('hour'));
  const minute = Number(get('minute'));
  const weekday = get('weekday');

  // Algunos motores reportan medianoche como 24.
  if (hour === 24) hour = 0;

  return {
    fecha: `${year}-${month}-${day}`,
    hora: hour,
    minuto: minute,
    diaSemana: MAPA_WEEKDAY_EN[weekday] ?? MAPA_DIA_JS_A_ENUM[date.getUTCDay()]!,
    horaActual: `${pad2(hour)}:${pad2(minute)}`,
  };
}

/**
 * Fecha calendario del pase de lista.
 * Fechas "solo día" (00:00 UTC) se toman por su Y-M-D UTC; el resto en zona de operación.
 */
export function fechaCalendarioClase(fechaClase: Date, timeZone = ZONA_HORARIA_OPERACION): string {
  if (esSoloFechaUtc(fechaClase)) {
    return fechaClase.toISOString().slice(0, 10);
  }
  return partesEnZona(fechaClase, timeZone).fecha;
}

function parseHoraMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (h === undefined || m === undefined || Number.isNaN(h) || Number.isNaN(m)) {
    throw httpError(`Hora inválida "${hhmm}" (use HH:mm).`, 400);
  }
  if (h < 0 || h > 23 || m < 0 || m > 59) {
    throw httpError(`Hora inválida "${hhmm}".`, 400);
  }
  return h * 60 + m;
}

export function validarRangoHorario(horaInicio: string, horaFin: string): void {
  const inicio = parseHoraMinutos(horaInicio);
  const fin = parseHoraMinutos(horaFin);
  if (fin <= inicio) {
    throw httpError('horaFin debe ser posterior a horaInicio.', 400);
  }
}

/** Sede como base; el grupo solo gana el día si su override es igual o más reciente que la sede. */
export function fusionarHorariosPorDia(
  horariosGrupo: HorarioEntrenamientoSlot[],
  horariosSede: HorarioEntrenamientoSlot[]
): { horarios: HorarioEntrenamientoSlot[]; usaHorarioGrupo: boolean } {
  const sedePorDia = new Map<DiaSemana, HorarioEntrenamientoSlot>();
  for (const h of horariosSede) sedePorDia.set(h.diaSemana, h);

  const grupoPorDia = new Map<DiaSemana, HorarioEntrenamientoSlot>();
  for (const h of horariosGrupo) grupoPorDia.set(h.diaSemana, h);

  const dias = new Set<DiaSemana>([...sedePorDia.keys(), ...grupoPorDia.keys()]);
  const horarios: HorarioEntrenamientoSlot[] = [];
  let usaHorarioGrupo = false;

  for (const dia of dias) {
    const sede = sedePorDia.get(dia);
    const grupo = grupoPorDia.get(dia);

    if (grupo && sede) {
      // Copia vieja del grupo cede ante un horario de sede más reciente.
      if (grupo.updatedAt.getTime() >= sede.updatedAt.getTime()) {
        horarios.push(grupo);
        usaHorarioGrupo = true;
      } else {
        horarios.push(sede);
      }
    } else if (grupo) {
      horarios.push(grupo);
      usaHorarioGrupo = true;
    } else if (sede) {
      horarios.push(sede);
    }
  }

  return { horarios, usaHorarioGrupo };
}

/** Horarios efectivos del grupo: override por día sobre la sede. */
export async function obtenerHorariosEfectivosGrupo(
  grupoId: string
): Promise<HorarioEntrenamientoSlot[]> {
  const grupo = await db.grupo.findUnique({
    where: { id: grupoId },
    select: { sedeId: true },
  });
  if (!grupo) throw httpError('Grupo no encontrado.', 404);

  const [horariosGrupo, horariosSede] = await Promise.all([
    db.horarioEntrenamiento.findMany({
      where: { grupoId, activo: true },
      select: horarioSelect,
      orderBy: { diaSemana: 'asc' },
    }),
    db.horarioEntrenamiento.findMany({
      where: { sedeId: grupo.sedeId, activo: true },
      select: horarioSelect,
      orderBy: { diaSemana: 'asc' },
    }),
  ]);

  return fusionarHorariosPorDia(horariosGrupo, horariosSede).horarios;
}

export type MotivoVentanaAsistencia =
  | 'ok'
  | 'otro_dia'
  | 'sin_horario'
  | 'fuera_de_horario'
  | 'bloqueada';

export type VentanaEdicionAsistencia = {
  enHorarioEntrenamiento: boolean;
  editable: boolean;
  puedeDesbloquear: boolean;
  horarioDelDia: { horaInicio: string; horaFin: string } | null;
  usaHorarioGrupo: boolean;
  mismoDia: boolean;
  fechaClase: string;
  fechaHoy: string;
  horaActual: string;
  motivo: MotivoVentanaAsistencia;
};

function diaSemanaDeFechaCalendario(fecha: string, timeZone = ZONA_HORARIA_OPERACION): DiaSemana {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  if (!m) return 'LUNES';
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  // Mediodía UTC ≈ mediodía CDMX: evita bordes de día al resolver el weekday.
  const ref = new Date(Date.UTC(y, mo - 1, d, 18, 0, 0));
  const wd = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(ref);
  return MAPA_WEEKDAY_EN[wd] ?? 'LUNES';
}

/** Minutos de margen antes del inicio y después del cierre para el pase de lista. */
export const MARGEN_PASE_LISTA_MINUTOS = 10;

/**
 * Determina si el pase de lista de una fecha puede editarse/desbloquearse.
 * Solo aplica el mismo día calendario (zona operación) y dentro del horario
 * configurado ± {@link MARGEN_PASE_LISTA_MINUTOS} minutos.
 */
export function evaluarVentanaEdicion(
  horarios: HorarioEntrenamientoSlot[],
  fechaClase: Date,
  bloqueada: boolean,
  now = new Date(),
  usaHorarioGrupo = false
): VentanaEdicionAsistencia {
  const ahora = partesEnZona(now);
  const fechaClaseStr = fechaCalendarioClase(fechaClase);
  const diaSemanaClase = diaSemanaDeFechaCalendario(fechaClaseStr);

  const horarioDelDia = horarios.find((h) => h.diaSemana === diaSemanaClase) ?? null;
  const mismoDia = ahora.fecha === fechaClaseStr;

  let enHorario = false;
  let motivo: MotivoVentanaAsistencia = 'ok';

  if (!mismoDia) {
    motivo = 'otro_dia';
  } else if (!horarioDelDia) {
    motivo = 'sin_horario';
  } else {
    const minutosAhora = ahora.hora * 60 + ahora.minuto;
    const inicio = parseHoraMinutos(horarioDelDia.horaInicio) - MARGEN_PASE_LISTA_MINUTOS;
    const fin = parseHoraMinutos(horarioDelDia.horaFin) + MARGEN_PASE_LISTA_MINUTOS;
    enHorario = minutosAhora >= inicio && minutosAhora <= fin;
    if (!enHorario) motivo = 'fuera_de_horario';
    else if (bloqueada) motivo = 'bloqueada';
  }

  return {
    enHorarioEntrenamiento: enHorario,
    editable: enHorario && !bloqueada,
    puedeDesbloquear: enHorario && bloqueada,
    horarioDelDia: horarioDelDia
      ? { horaInicio: horarioDelDia.horaInicio, horaFin: horarioDelDia.horaFin }
      : null,
    usaHorarioGrupo,
    mismoDia,
    fechaClase: fechaClaseStr,
    fechaHoy: ahora.fecha,
    horaActual: ahora.horaActual,
    motivo: enHorario && !bloqueada ? 'ok' : motivo,
  };
}

function mensajeFueraDeVentana(
  accion: 'crear' | 'editar' | 'desbloquear' | 'eliminar',
  ventana: VentanaEdicionAsistencia,
  bloqueada: boolean
): string {
  const rango = ventana.horarioDelDia
    ? `${ventana.horarioDelDia.horaInicio}–${ventana.horarioDelDia.horaFin}`
    : null;

  if (accion === 'editar' && bloqueada) {
    return 'El pase de lista está bloqueado. Desbloquéelo durante el horario de entrenamiento para editarlo.';
  }

  const verbo =
    accion === 'crear'
      ? 'registrarse'
      : accion === 'editar'
        ? 'editarse'
        : accion === 'desbloquear'
          ? 'desbloquearse'
          : 'eliminarse';

  if (ventana.motivo === 'otro_dia') {
    return `Solo puede ${verbo} el pase de lista el mismo día (${ventana.fechaClase}). Hoy es ${ventana.fechaHoy}.`;
  }
  if (ventana.motivo === 'sin_horario') {
    return `No hay horario de entrenamiento configurado para este día. No puede ${verbo} el pase de lista.`;
  }
  if (rango) {
    return `Solo puede ${verbo} el pase de lista desde ${MARGEN_PASE_LISTA_MINUTOS} min antes hasta ${MARGEN_PASE_LISTA_MINUTOS} min después del horario (${rango}). Hora actual: ${ventana.horaActual}.`;
  }
  return `Solo puede ${verbo} el pase de lista durante el horario de entrenamiento del grupo (±${MARGEN_PASE_LISTA_MINUTOS} min).`;
}

export async function assertEdicionPaseListaPermitida(
  grupoId: string,
  fechaClase: Date,
  bloqueada: boolean,
  accion: 'crear' | 'editar' | 'desbloquear' | 'eliminar'
): Promise<VentanaEdicionAsistencia> {
  const grupo = await db.grupo.findUnique({
    where: { id: grupoId },
    select: { sedeId: true },
  });
  if (!grupo) throw httpError('Grupo no encontrado.', 404);

  const [horariosGrupo, horariosSede] = await Promise.all([
    db.horarioEntrenamiento.findMany({
      where: { grupoId, activo: true },
      select: horarioSelect,
    }),
    db.horarioEntrenamiento.findMany({
      where: { sedeId: grupo.sedeId, activo: true },
      select: horarioSelect,
    }),
  ]);

  const { horarios, usaHorarioGrupo } = fusionarHorariosPorDia(horariosGrupo, horariosSede);
  const ventana = evaluarVentanaEdicion(horarios, fechaClase, bloqueada, new Date(), usaHorarioGrupo);

  if (accion === 'desbloquear') {
    if (!ventana.puedeDesbloquear) {
      throw httpError(mensajeFueraDeVentana(accion, ventana, bloqueada), 403);
    }
    return ventana;
  }

  if (!ventana.enHorarioEntrenamiento || bloqueada) {
    throw httpError(mensajeFueraDeVentana(accion, ventana, bloqueada), 403);
  }

  return ventana;
}

export async function crearHorariosDefecto(
  tx: Prisma.TransactionClient,
  target: { sedeId: string } | { grupoId: string },
  slots: { diaSemana: DiaSemana; horaInicio: string; horaFin: string }[]
) {
  const data = slots.map((s) =>
    'sedeId' in target
      ? {
          sedeId: target.sedeId,
          diaSemana: s.diaSemana,
          horaInicio: s.horaInicio,
          horaFin: s.horaFin,
        }
      : {
          grupoId: target.grupoId,
          diaSemana: s.diaSemana,
          horaInicio: s.horaInicio,
          horaFin: s.horaFin,
        }
  );

  await tx.horarioEntrenamiento.createMany({ data, skipDuplicates: true });
}

export async function copiarHorariosSedeAGrupo(
  tx: Prisma.TransactionClient,
  sedeId: string,
  grupoId: string
) {
  const horariosSede = await tx.horarioEntrenamiento.findMany({
    where: { sedeId, activo: true },
    select: { diaSemana: true, horaInicio: true, horaFin: true },
  });

  const slots = horariosSede.length > 0 ? horariosSede : HORARIOS_ENTRENAMIENTO_DEFECTO;
  await crearHorariosDefecto(tx, { grupoId }, slots);
}
