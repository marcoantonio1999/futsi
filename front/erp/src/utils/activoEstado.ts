/**
 * Leyendas de estado activo/inactivo con fechas de activación o desactivación.
 */

import type { RegistroBajaCatalogo } from '../types';

export function formatFechaActivoEstado(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    const dateOnly = iso.slice(0, 10);
    const [y, m, day] = dateOnly.split('-');
    return y && m && day ? `${day}/${m}/${y}` : iso;
  }
  return d.toLocaleDateString('es-MX', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function leyendaActivoEstado(
  activo: boolean,
  fechaActivacion?: string | null,
  fechaDesactivacion?: string | null
): string {
  if (activo) {
    const desde = formatFechaActivoEstado(fechaActivacion);
    return desde ? `Activo desde ${desde}` : 'Activo';
  }
  const desde = formatFechaActivoEstado(fechaDesactivacion);
  return desde ? `Baja desde ${desde}` : 'Baja';
}

export function parseBajaRegistro(raw: unknown): RegistroBajaCatalogo | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const nombreUsuario = o.nombreUsuario != null ? String(o.nombreUsuario).trim() : '';
  if (!nombreUsuario) return null;
  const accionRaw = o.accion != null ? String(o.accion) : 'BAJA';
  const accion: RegistroBajaCatalogo['accion'] =
    accionRaw === 'ELIMINACION'
      ? 'ELIMINACION'
      : accionRaw === 'ACTIVACION'
        ? 'ACTIVACION'
        : 'BAJA';
  const comentarios =
    o.comentarios != null && String(o.comentarios).trim()
      ? String(o.comentarios).trim()
      : null;
  return {
    accion,
    nombreUsuario,
    creadoEn: o.creadoEn != null ? String(o.creadoEn) : '',
    comentarios,
  };
}

export function etiquetaAccionHistorial(
  accion: RegistroBajaCatalogo['accion'] | string | undefined
): string {
  if (accion === 'ACTIVACION') return 'Activación';
  if (accion === 'ELIMINACION') return 'Eliminación';
  return 'Baja';
}

export function leyendaResponsableBaja(
  reg: RegistroBajaCatalogo | null | undefined
): string | null {
  if (!reg?.nombreUsuario) return null;
  const verbo =
    reg.accion === 'ELIMINACION'
      ? 'Eliminado por'
      : reg.accion === 'ACTIVACION'
        ? 'Activado por'
        : 'Baja por';
  const fecha = formatFechaActivoEstado(reg.creadoEn);
  const base = fecha ? `${verbo} ${reg.nombreUsuario} · ${fecha}` : `${verbo} ${reg.nombreUsuario}`;
  if (reg.comentarios) return `${base} — ${reg.comentarios}`;
  return base;
}
