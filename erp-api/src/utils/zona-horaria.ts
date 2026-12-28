/** Zona horaria de operación (Ciudad de México / Mérida). */
export const ZONA_HORARIA_CDMX = 'America/Mexico_City';

export type PartesFechaHoraCdmx = {
  fecha: string;
  hora: number;
  minuto: number;
  segundo: number;
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function partesFechaHoraCdmx(date: Date, timeZone = ZONA_HORARIA_CDMX): PartesFechaHoraCdmx {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  const hora = Number(get('hour'));
  return {
    fecha: `${get('year')}-${get('month')}-${get('day')}`,
    hora: hora === 24 ? 0 : hora,
    minuto: Number(get('minute')),
    segundo: Number(get('second')),
  };
}

export function anioCalendarioCdmx(date: Date): number {
  return Number(partesFechaHoraCdmx(date).fecha.slice(0, 4));
}

export function formatFechaCdmx(date: Date | string, timeZone = ZONA_HORARIA_CDMX): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleDateString('es-MX', {
    timeZone,
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function formatFechaHoraCdmx(date: Date | string, timeZone = ZONA_HORARIA_CDMX): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleString('es-MX', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

/** ISO local CDMX: YYYY-MM-DDTHH:mm:ss (sin offset; interpretar en America/Mexico_City). */
export function isoLocalCdmx(date: Date | string, timeZone = ZONA_HORARIA_CDMX): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const p = partesFechaHoraCdmx(d, timeZone);
  return `${p.fecha}T${pad2(p.hora)}:${pad2(p.minuto)}:${pad2(p.segundo)}`;
}

/** Serialización estándar de fecha/hora de pago para APIs. */
export function serializarFechaHoraPago(date: Date | string, timeZone = ZONA_HORARIA_CDMX) {
  const d = typeof date === 'string' ? new Date(date) : date;
  return {
    fecha: isoLocalCdmx(d, timeZone),
    fechaTexto: formatFechaHoraCdmx(d, timeZone),
  };
}

/**
 * Instante en CDMX para un día calendario con hora/minuto/segundo dados.
 * Prueba horas UTC hasta coincidir con el reloj local solicitado.
 */
export function instanteConHoraCdmx(
  anio: number,
  mes: number,
  dia: number,
  hora: number,
  minuto = 0,
  segundo = 0
): Date {
  const fechaObjetivo = `${anio}-${pad2(mes)}-${pad2(dia)}`;
  for (let h = 0; h < 48; h++) {
    const probe = new Date(Date.UTC(anio, mes - 1, dia, h, minuto, segundo));
    const p = partesFechaHoraCdmx(probe);
    if (p.fecha === fechaObjetivo && p.hora === hora && p.minuto === minuto && p.segundo === segundo) {
      return probe;
    }
  }
  // Fallback aproximado (UTC-6)
  return new Date(Date.UTC(anio, mes - 1, dia, hora + 6, minuto, segundo));
}

/**
 * Fecha de registro de pago:
 * - sin fecha → ahora
 * - con hora real → se conserva
 * - solo día (00:00 UTC) → ese día calendario con la hora actual CDMX
 */
export function normalizarFechaPagoRegistro(fecha?: Date | null): Date {
  if (!fecha) return new Date();
  if (!esSoloFechaUtc(fecha)) return fecha;
  const ahora = partesFechaHoraCdmx(new Date());
  return instanteConHoraCdmx(
    fecha.getUTCFullYear(),
    fecha.getUTCMonth() + 1,
    fecha.getUTCDate(),
    ahora.hora,
    ahora.minuto,
    ahora.segundo
  );
}

export function esSoloFechaUtc(date: Date): boolean {
  return (
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0
  );
}

/** Mediodía (12:00) en CDMX para una fecha calendario YYYY-MM-DD. */
export function instanteMediodiaCdmx(anio: number, mes: number, dia: number): Date {
  const fechaObjetivo = `${anio}-${pad2(mes)}-${pad2(dia)}`;
  for (let h = 0; h < 24; h++) {
    const probe = new Date(Date.UTC(anio, mes - 1, dia, h, 0, 0));
    const p = partesFechaHoraCdmx(probe);
    if (p.fecha === fechaObjetivo && p.hora === 12 && p.minuto === 0) return probe;
  }
  return new Date(Date.UTC(anio, mes - 1, dia, 18, 0, 0));
}

/**
 * Fechas ingresadas solo como día (00:00 UTC) se interpretan como ese día calendario
 * a mediodía en CDMX. Timestamps reales se conservan.
 */
export function normalizarFechaNota(fecha: Date): Date {
  if (esSoloFechaUtc(fecha)) {
    return instanteMediodiaCdmx(
      fecha.getUTCFullYear(),
      fecha.getUTCMonth() + 1,
      fecha.getUTCDate()
    );
  }
  return fecha;
}

/**
 * Extrae el día calendario operativo (YYYY-MM-DD) de un `Date` o string.
 * - `YYYY-MM-DD` / medianoche UTC → ese día literal (query de corte).
 * - timestamp real → día en America/Mexico_City.
 */
export function fechaCalendarioOperativa(fecha: Date | string): string {
  if (typeof fecha === 'string') {
    const m = fecha.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  }
  const d = typeof fecha === 'string' ? new Date(fecha) : fecha;
  if (Number.isNaN(d.getTime())) return partesFechaHoraCdmx(new Date()).fecha;
  if (esSoloFechaUtc(d)) {
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  }
  return partesFechaHoraCdmx(d).fecha;
}

/** Inicio del día operativo (00:00:00.000 America/Mexico_City). */
export function inicioDiaOperativo(fecha: Date | string): Date {
  const iso = fechaCalendarioOperativa(fecha);
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return instanteConHoraCdmx(y, m, d, 0, 0, 0);
}

/** Fin del día operativo (23:59:59.999 America/Mexico_City). */
export function finDiaOperativo(fecha: Date | string): Date {
  const iso = fechaCalendarioOperativa(fecha);
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const fin = instanteConHoraCdmx(y, m, d, 23, 59, 59);
  fin.setMilliseconds(999);
  return fin;
}
