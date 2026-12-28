/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Jugador,
  Grupo,
  Sede,
  RegistroAsistencia,
  MovimientoAlumno,
  TipoAlertaAuditoria,
  FilaAuditoria,
  ResumenAuditoria,
} from '../types';

const ASISTIO = new Set(['presente', 'retardo']);

export interface FiltrosAuditoria {
  sedeId?: string;
  grupoId?: string;
  mes: string;
  soloAlertas?: boolean;
  busqueda?: string;
}

export function calcularAlertasAuditoria(
  jugadores: Jugador[],
  grupos: Grupo[],
  sedes: Sede[],
  asistencias: RegistroAsistencia[],
  movimientos: MovimientoAlumno[],
  filtros: FiltrosAuditoria
): { filas: FilaAuditoria[]; resumen: ResumenAuditoria } {
  const { mes, sedeId, grupoId, soloAlertas, busqueda } = filtros;

  const gruposFiltrados = grupos.filter((g) => {
    if (sedeId && g.sedeId !== sedeId) return false;
    if (grupoId && g.id !== grupoId) return false;
    return true;
  });

  const grupoIds = new Set(gruposFiltrados.map((g) => g.id));
  const jugadoresScope = jugadores.filter((j) => grupoIds.has(j.grupoId));

  const asistenciasMes = asistencias.filter((a) => a.fecha.startsWith(mes) && grupoIds.has(a.grupoId));
  const movimientosMes = movimientos.filter((m) => m.fecha.startsWith(mes) && grupoIds.has(m.grupoId));

  const asistenciasPorJugador = new Map<string, { count: number; ultima?: string }>();
  for (const reg of asistenciasMes) {
    for (const ja of reg.jugadores) {
      if (!ASISTIO.has(ja.estado)) continue;
      const prev = asistenciasPorJugador.get(ja.jugadorId) || { count: 0 };
      asistenciasPorJugador.set(ja.jugadorId, {
        count: prev.count + 1,
        ultima: !prev.ultima || reg.fecha > prev.ultima ? reg.fecha : prev.ultima,
      });
    }
  }

  const pagosPorJugador = new Map<string, { count: number; monto: number }>();
  for (const mov of movimientosMes) {
    const prev = pagosPorJugador.get(mov.jugadorId) || { count: 0, monto: 0 };
    if (mov.tipo === 'pago') {
      pagosPorJugador.set(mov.jugadorId, {
        count: prev.count + 1,
        monto: prev.monto + mov.monto,
      });
    } else {
      pagosPorJugador.set(mov.jugadorId, {
        count: prev.count,
        monto: prev.monto - mov.monto,
      });
    }
  }

  const filas: FilaAuditoria[] = [];

  for (const jugador of jugadoresScope) {
    const grupo = gruposFiltrados.find((g) => g.id === jugador.grupoId);
    const sede = sedes.find((s) => s.id === grupo?.sedeId);
    const asist = asistenciasPorJugador.get(jugador.id) || { count: 0 };
    const pagos = pagosPorJugador.get(jugador.id) || { count: 0, monto: 0 };

    let tipoAlerta: TipoAlertaAuditoria = 'sin_actividad';
    if (asist.count >= 1 && pagos.count === 0) {
      tipoAlerta = 'asistio_sin_pago';
    } else if (asist.count >= 1 && pagos.count >= 1) {
      tipoAlerta = 'al_corriente';
    } else if (asist.count === 0 && pagos.count >= 1) {
      tipoAlerta = 'pago_sin_asistencia';
    }

    const fila: FilaAuditoria = {
      jugadorId: jugador.id,
      jugadorNombre: jugador.nombre,
      numero: jugador.numero,
      grupoId: jugador.grupoId,
      grupoNombre: grupo?.nombre || '—',
      sedeId: grupo?.sedeId || '',
      sedeNombre: sede?.nombre || '—',
      asistenciasMes: asist.count,
      ultimaAsistencia: asist.ultima,
      pagosMes: pagos.count,
      montoPagadoMes: pagos.monto,
      tipoAlerta,
    };

    if (soloAlertas && tipoAlerta === 'al_corriente') continue;
    if (soloAlertas && tipoAlerta === 'sin_actividad') continue;

    if (busqueda?.trim()) {
      const q = busqueda.toLowerCase();
      const match =
        jugador.nombre.toLowerCase().includes(q) ||
        jugador.numero.toString() === q ||
        fila.grupoNombre.toLowerCase().includes(q);
      if (!match) continue;
    }

    filas.push(fila);
  }

  filas.sort((a, b) => {
    const prio = (t: TipoAlertaAuditoria) =>
      t === 'asistio_sin_pago' ? 0 : t === 'pago_sin_asistencia' ? 1 : t === 'al_corriente' ? 2 : 3;
    const diff = prio(a.tipoAlerta) - prio(b.tipoAlerta);
    if (diff !== 0) return diff;
    return b.asistenciasMes - a.asistenciasMes;
  });

  const alertasRojas = filas.filter((f) => f.tipoAlerta === 'asistio_sin_pago').length;
  const alCorriente = filas.filter((f) => f.tipoAlerta === 'al_corriente').length;
  const conAsistencia = filas.filter((f) => f.asistenciasMes > 0).length;

  const resumen: ResumenAuditoria = {
    mes,
    totalAlumnos: filas.length,
    alertasRojas,
    alertasAmarillas: filas.filter((f) => f.tipoAlerta === 'pago_sin_asistencia').length,
    alCorriente,
    porcentajeCumplimiento: conAsistencia > 0 ? Math.round((alCorriente / conAsistencia) * 100) : 100,
  };

  return { filas, resumen };
}

export function labelAlerta(tipo: TipoAlertaAuditoria): string {
  switch (tipo) {
    case 'asistio_sin_pago':
      return 'Asistió y no ha pagado';
    case 'pago_sin_asistencia':
      return 'Pagó sin asistencia registrada';
    case 'al_corriente':
      return 'Al corriente';
    default:
      return 'Sin actividad';
  }
}
