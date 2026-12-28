/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Portal padres — tipos y parsers para hijos vinculados, cuenta y faltas.
 * Endpoints previstos: GET /portal/mis-hijos, /portal/hijos/{id}/adeudos,
 * /portal/hijos/{id}/faltas (backend debe acotar por usuario padre).
 */

import type { ResumenAdeudosAlumno, AdeudoMensualAlumno } from '../utils/adeudosAlumno';
import { labelMesAdeudo } from '../utils/adeudosAlumno';

export interface HijoPortal {
  id: string;
  nombre: string;
  grupoId: string;
  grupoNombre: string;
  sedeId: string;
  sedeNombre: string;
  numero?: number | null;
  fotoUrl?: string | null;
}

export interface FaltaPortal {
  fecha: string;
  estado: 'ausente' | 'retardo' | 'justificado';
  grupoNombre?: string;
}

export interface ResumenFaltasPortal {
  hijoId: string;
  mes: string;
  totalFaltas: number;
  faltas: FaltaPortal[];
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

export function parseHijoPortal(raw: unknown): HijoPortal | null {
  const o = asRecord(raw);
  if (!o?.id) return null;
  return {
    id: String(o.id),
    nombre: String(o.nombre ?? o.nombreCompleto ?? 'Alumno'),
    grupoId: String(o.grupoId ?? ''),
    grupoNombre: String(o.grupoNombre ?? o.grupo ?? ''),
    sedeId: String(o.sedeId ?? ''),
    sedeNombre: String(o.sedeNombre ?? o.sede ?? ''),
    numero: o.numero != null ? Number(o.numero) : null,
    fotoUrl: o.fotoUrl != null ? String(o.fotoUrl) : o.foto != null ? String(o.foto) : null,
  };
}

export function parseHijosPortal(raw: unknown): HijoPortal[] {
  const o = asRecord(raw);
  const lista = Array.isArray(raw)
    ? raw
    : Array.isArray(o?.hijos)
      ? o!.hijos
      : Array.isArray(o?.items)
        ? o!.items
        : [];
  return lista.map(parseHijoPortal).filter((h): h is HijoPortal => h !== null);
}

export function parseResumenFaltasPortal(raw: unknown, hijoId: string, mes: string): ResumenFaltasPortal {
  const o = asRecord(raw);
  const lista = Array.isArray(raw)
    ? raw
    : Array.isArray(o?.faltas)
      ? o!.faltas
      : Array.isArray(o?.items)
        ? o!.items
        : [];
  const faltas: FaltaPortal[] = lista
    .map((item): FaltaPortal | null => {
      const r = asRecord(item);
      if (!r?.fecha) return null;
      const estadoRaw = String(r.estado ?? 'ausente').toLowerCase();
      const estado: FaltaPortal['estado'] =
        estadoRaw === 'retardo' || estadoRaw === 'justificado'
          ? (estadoRaw as FaltaPortal['estado'])
          : 'ausente';
      return {
        fecha: String(r.fecha).slice(0, 10),
        estado,
        grupoNombre: r.grupoNombre != null ? String(r.grupoNombre) : undefined,
      };
    })
    .filter((f): f is FaltaPortal => f !== null)
    .sort((a, b) => b.fecha.localeCompare(a.fecha));

  return {
    hijoId,
    mes: String(o?.mes ?? mes),
    totalFaltas: Number(o?.totalFaltas) || faltas.length,
    faltas,
  };
}

/** Mock estable para desarrollo / modo mock sin backend de portal. */
export function mockHijosPortalDemo(): HijoPortal[] {
  return [
    {
      id: 'jug-portal-1',
      nombre: 'Diego Méndez',
      grupoId: 'grp-2008',
      grupoNombre: '2008–2009',
      sedeId: 'sede-cdmx',
      sedeNombre: 'CDMX',
      numero: 7,
    },
    {
      id: 'jug-portal-2',
      nombre: 'Sofía Méndez',
      grupoId: 'grp-2012',
      grupoNombre: '2012–2013',
      sedeId: 'sede-cdmx',
      sedeNombre: 'CDMX',
      numero: 12,
    },
  ];
}

export function mockAdeudosPortal(hijoId: string): ResumenAdeudosAlumno {
  const hoy = new Date();
  const y = hoy.getFullYear();
  const m = hoy.getMonth() + 1;
  const mesActual = `${y}-${String(m).padStart(2, '0')}`;
  const mesAnt = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  const mesAnt2 =
    m <= 2
      ? `${y - 1}-${String(m + 10).padStart(2, '0')}`
      : `${y}-${String(m - 2).padStart(2, '0')}`;

  const tarifa = hijoId === 'jug-portal-2' ? 900 : 1100;
  const meses: AdeudoMensualAlumno[] = [
    {
      mes: mesAnt2,
      mesLabel: labelMesAdeudo(mesAnt2),
      montoAPagar: tarifa,
      montoPagado: tarifa,
      montoAdeudado: 0,
      montoExigible: 0,
      estado: 'pagado',
    },
    {
      mes: mesAnt,
      mesLabel: labelMesAdeudo(mesAnt),
      montoAPagar: tarifa,
      montoPagado: Math.round(tarifa * 0.4),
      montoAdeudado: Math.round(tarifa * 0.6),
      montoExigible: Math.round(tarifa * 0.6),
      estado: 'parcial',
    },
    {
      mes: mesActual,
      mesLabel: labelMesAdeudo(mesActual),
      montoAPagar: tarifa,
      montoPagado: 0,
      montoAdeudado: tarifa,
      montoExigible: tarifa,
      estado: 'adeudo',
    },
  ];

  return {
    tarifaMensual: tarifa,
    meses,
    totalAdeudoPendiente: meses.reduce((s, x) => s + x.montoAdeudado, 0),
    totalMesesConAdeudo: meses.filter((x) => x.estado === 'adeudo' || x.estado === 'parcial').length,
    mesDesde: mesAnt2,
    mesHasta: mesActual,
  };
}

export function mockFaltasPortal(hijoId: string, mes: string): ResumenFaltasPortal {
  const [y, m] = mes.split('-').map(Number);
  const fechas = [
    `${mes}-03`,
    `${mes}-10`,
    `${mes}-17`,
  ].filter((f) => {
    const d = Number(f.slice(8, 10));
    const last = new Date(y, m, 0).getDate();
    return d <= last;
  });
  const faltas: FaltaPortal[] = fechas.map((fecha, i) => ({
    fecha,
    estado: i === 1 ? 'retardo' : 'ausente',
    grupoNombre: hijoId === 'jug-portal-2' ? '2012–2013' : '2008–2009',
  }));
  return { hijoId, mes, totalFaltas: faltas.length, faltas };
}
