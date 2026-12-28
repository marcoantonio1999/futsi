import type { EstadoAsistencia, RegistroAsistencia } from '../types';

export type EstadoBinario = 'presente' | 'ausente';

const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

/** Normaliza estados legacy (retardo, justificado, falta) a presente o ausente. */
export function normalizarEstadoBinario(estado: EstadoAsistencia | string): EstadoBinario {
  if (estado === 'presente' || estado === 'justificado') return 'presente';
  if (estado === 'falta' || estado === 'ausente' || estado === 'retardo') return 'ausente';
  return 'ausente';
}

export function formatFechaColumna(fechaStr: string): string {
  const parts = fechaStr.split('-');
  if (parts.length !== 3) return fechaStr;
  return `${parts[2]}/${parts[1]}`;
}

export function mesLabelFromFecha(fechaStr: string): string {
  const parts = fechaStr.split('-');
  if (parts.length !== 3) return '';
  const monthIdx = parseInt(parts[1], 10) - 1;
  return MESES[monthIdx] ?? parts[1];
}

export function buildHistorialMap(
  registros: RegistroAsistencia[],
  excluirFecha?: string
): Record<string, Record<string, EstadoBinario>> {
  const map: Record<string, Record<string, EstadoBinario>> = {};
  for (const reg of registros) {
    if (excluirFecha && reg.fecha === excluirFecha) continue;
    map[reg.fecha] = {};
    for (const j of reg.jugadores) {
      map[reg.fecha][j.jugadorId] = normalizarEstadoBinario(j.estado);
    }
  }
  return map;
}

export function fechasHistorialOrdenadas(
  registros: RegistroAsistencia[],
  excluirFecha?: string
): string[] {
  const fechas = registros
    .map((r) => r.fecha)
    .filter((f) => !excluirFecha || f !== excluirFecha);
  return [...new Set(fechas)].sort();
}
