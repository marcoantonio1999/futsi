/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ApiService — dominio: torneos
 */

import {
  makeRequest,
} from '../client';

import {
  HojaEquipoTorneo,
  MetodoPago,
  PagoTorneoRealizado,
  TorneoBusquedaResultado,
} from '../../types';

import {
  CreateTorneoPayload,
  UpdateTorneoPayload,
  parseTorneoCatalogo,
  parseTorneosListResponse,
} from '../catalogoMappers';

import {
  DeudoresTorneoQuery,
  DeudoresTorneoResult,
  parseDeudoresTorneo,
} from '../deudoresTorneoMappers';

import {
  AsignarAlumnoEquipoPayload,
  AsignarJugadorEquipoPayload,
  CreateEquipoPayload,
  CreateJugadorMayorPayload,
  EquipoTorneo,
  EquipoTorneoDetalle,
  JugadorMayor,
  MiembroAlumno,
  MiembroJugadorMayor,
  TorneoConEquipos,
  UpdateEquipoPayload,
  parseAlumnosEquipoList,
  parseEquipoDetalle,
  parseEquipoTorneo,
  parseJugadorMayor,
  parseJugadoresEquipoList,
  parseJugadoresMayoresList,
  parseTorneoConEquipos,
} from '../equiposMappers';

import {
  parseNotaPago,
  type NotaPago,
} from '../notasPagoMappers';

import {
  TORNEOS_INGRESOS_ENDPOINT,
  parseIngresosTorneo,
  type IngresosTorneoResult,
} from '../torneosIngresosMappers';

import {
  PostPagoTorneoEquipoPayload,
  buildPostPagoTorneoPayload,
  parseBusquedaTorneosResponse,
  parseHojaEquipoResponse,
  parsePagoTorneoResponse,
} from '../torneosMappers';

export type PartidoProgramado = {
  id: string;
  torneoId: string;
  torneoNombre: string | null;
  equipoLocalId: string;
  equipoLocalNombre: string | null;
  equipoVisitanteId: string;
  equipoVisitanteNombre: string | null;
  fechaHora: string;
  fecha: string;
  fechaTexto: string | null;
  estado: string;
  montoCuota: number;
  grupoCobroLocalId: string | null;
  grupoCobroVisitanteId: string | null;
};

function parsePartidoProgramado(raw: unknown): PartidoProgramado {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    id: String(o.id ?? ''),
    torneoId: String(o.torneoId ?? ''),
    torneoNombre: o.torneoNombre != null ? String(o.torneoNombre) : null,
    equipoLocalId: String(o.equipoLocalId ?? ''),
    equipoLocalNombre: o.equipoLocalNombre != null ? String(o.equipoLocalNombre) : null,
    equipoVisitanteId: String(o.equipoVisitanteId ?? ''),
    equipoVisitanteNombre:
      o.equipoVisitanteNombre != null ? String(o.equipoVisitanteNombre) : null,
    fechaHora: String(o.fechaHora ?? ''),
    fecha: String(o.fecha ?? '').slice(0, 10),
    fechaTexto: o.fechaTexto != null ? String(o.fechaTexto) : null,
    estado: String(o.estado ?? 'PROGRAMADO'),
    montoCuota: Number(o.montoCuota) || 0,
    grupoCobroLocalId: o.grupoCobroLocalId != null ? String(o.grupoCobroLocalId) : null,
    grupoCobroVisitanteId:
      o.grupoCobroVisitanteId != null ? String(o.grupoCobroVisitanteId) : null,
  };
}

export const torneosService = {

  async buscarTorneos(q: string, limit = 15, sedeId?: string): Promise<TorneoBusquedaResultado[]> {
    const trimmed = q.trim();
    if (trimmed.length < 1) return [];
    const params = new URLSearchParams({ q: trimmed, limit: String(limit) });
    if (sedeId) params.set('sedeId', sedeId);
    const data = await makeRequest<unknown>('GET', `/torneos/buscar?${params.toString()}`);
    return parseBusquedaTorneosResponse(data);
  },

  /** GET /torneos/equipos/{equipoId}/hoja */
  async getHojaEquipoTorneo(equipoId: string): Promise<HojaEquipoTorneo> {
    const data = await makeRequest<unknown>(
      'GET',
      `/torneos/equipos/${encodeURIComponent(equipoId)}/hoja`
    );
    return parseHojaEquipoResponse(data);
  },

  /** POST /torneos/equipos/{equipoId}/pagos */
  async registrarPagoTorneoEquipo(
    equipoId: string,
    payload: PostPagoTorneoEquipoPayload
  ): Promise<{ pago: PagoTorneoRealizado; notaPago?: NotaPago }> {
    const body = buildPostPagoTorneoPayload(payload);
    const data = await makeRequest<unknown>(
      'POST',
      `/torneos/equipos/${encodeURIComponent(equipoId)}/pagos`,
      body
    );
    const pago = parsePagoTorneoResponse(data, body);
    const o =
      typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
    const inner =
      typeof o.data === 'object' && o.data !== null ? (o.data as Record<string, unknown>) : o;
    const notaPago =
      parseNotaPago(inner.notaPago ?? o.notaPago) ?? undefined;
    return { pago, notaPago };
  },

  /**
   * POST /torneos/equipos/{equipoId}/ingresos — registra un ingreso del equipo
   * distinto a la cuota/mensualidad (inscripción, uniformes, registros,
   * sanciones, eventos…). No reduce el adeudo: solo genera un MovimientoFinanciero.
   */
  async registrarIngresoTorneoEquipo(
    equipoId: string,
    payload: {
      monto: number;
      fecha: string;
      clave: string;
      concepto?: string;
      nombre?: string;
      metodoPago?: MetodoPago;
    }
  ): Promise<{ notaPago?: NotaPago }> {
    return this.registrarIngresoTorneo({ ...payload, equipoId });
  },

  /**
   * POST /torneos/ingresos — ingreso libre (sede ± equipo opcional).
   * También acepta equipoId y reutiliza el endpoint por equipo si hace falta.
   */
  async registrarIngresoTorneo(payload: {
    monto: number;
    fecha: string;
    clave: string;
    concepto?: string;
    nombre?: string;
    metodoPago?: MetodoPago;
    sedeId?: string;
    equipoId?: string;
  }): Promise<{ notaPago?: NotaPago }> {
    const body: Record<string, unknown> = {
      monto: payload.monto,
      fecha: payload.fecha,
      clave: payload.clave,
    };
    if (payload.concepto?.trim()) body.concepto = payload.concepto.trim();
    if (payload.nombre?.trim()) body.nombre = payload.nombre.trim();
    if (payload.metodoPago) body.metodoPago = payload.metodoPago;
    if (payload.sedeId) body.sedeId = payload.sedeId;
    if (payload.equipoId) body.equipoId = payload.equipoId;

    const path = payload.equipoId
      ? `/torneos/equipos/${encodeURIComponent(payload.equipoId)}/ingresos`
      : '/torneos/ingresos';
    const raw = await makeRequest<unknown>('POST', path, body);
    const o =
      raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const inner =
      typeof o.data === 'object' && o.data !== null ? (o.data as Record<string, unknown>) : o;
    const notaPago = parseNotaPago(inner.notaPago ?? o.notaPago) ?? undefined;
    return { notaPago };
  },

  /**
   * GET /torneos/ingresos — historial de otros ingresos de torneo (distintos a
   * la mensualidad). Filtrable por equipo, torneo, sede y rango de fechas.
   */
  async getIngresosTorneo(params: {
    equipoId?: string;
    torneoId?: string;
    sedeId?: string;
    desde?: string;
    hasta?: string;
  } = {}): Promise<IngresosTorneoResult> {
    const qs = new URLSearchParams();
    if (params.equipoId) qs.set('equipoId', params.equipoId);
    if (params.torneoId) qs.set('torneoId', params.torneoId);
    if (params.sedeId) qs.set('sedeId', params.sedeId);
    if (params.desde) qs.set('desde', params.desde);
    if (params.hasta) qs.set('hasta', params.hasta);
    const query = qs.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `${TORNEOS_INGRESOS_ENDPOINT}${query ? `?${query}` : ''}`
    );
    return parseIngresosTorneo(data);
  },

  /** GET /torneos/equipos-semanales — equipos de torneo SEMANAL para enfrentamientos. */
  async listEquiposSemanales(params: { sedeId?: string; torneoId?: string } = {}) {
    const qs = new URLSearchParams();
    if (params.sedeId) qs.set('sedeId', params.sedeId);
    if (params.torneoId) qs.set('torneoId', params.torneoId);
    const query = qs.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `/torneos/equipos-semanales${query ? `?${query}` : ''}`
    );
    const root =
      data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
    const list = Array.isArray(root.data)
      ? root.data
      : Array.isArray(data)
        ? data
        : Array.isArray(root.results)
          ? root.results
          : [];
    return (list as unknown[]).map((raw) => {
      const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
      return {
        id: String(o.id ?? ''),
        nombre: String(o.nombre ?? ''),
        representanteNombre: String(o.representanteNombre ?? ''),
        torneoId: String(o.torneoId ?? ''),
        torneoNombre: String(o.torneoNombre ?? ''),
        sedeId: o.sedeId != null ? String(o.sedeId) : null,
        montoPartido: Number(o.montoPartido) || 0,
      };
    });
  },

  /** GET /torneos/partidos-programados */
  async listPartidosProgramados(params: {
    sedeId?: string;
    torneoId?: string;
    incluirCancelados?: boolean;
  } = {}) {
    const qs = new URLSearchParams();
    if (params.sedeId) qs.set('sedeId', params.sedeId);
    if (params.torneoId) qs.set('torneoId', params.torneoId);
    if (params.incluirCancelados) qs.set('incluirCancelados', 'true');
    const query = qs.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `/torneos/partidos-programados${query ? `?${query}` : ''}`
    );
    const root =
      data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
    const list = Array.isArray(root.data)
      ? root.data
      : Array.isArray(data)
        ? data
        : Array.isArray(root.results)
          ? root.results
          : [];
    return (list as unknown[]).map((raw) => parsePartidoProgramado(raw));
  },

  /** POST /torneos/partidos-programados */
  async crearPartidoProgramado(payload: {
    torneoId: string;
    equipoLocalId: string;
    equipoVisitanteId: string;
    fechaHora: string;
  }) {
    const data = await makeRequest<unknown>('POST', '/torneos/partidos-programados', payload);
    const root =
      data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
    const inner =
      root.data && typeof root.data === 'object'
        ? (root.data as Record<string, unknown>)
        : root;
    return parsePartidoProgramado(inner);
  },

  /** POST /torneos/partidos-programados/:id/cancelar */
  async cancelarPartidoProgramado(partidoId: string) {
    const data = await makeRequest<unknown>(
      'POST',
      `/torneos/partidos-programados/${encodeURIComponent(partidoId)}/cancelar`
    );
    const root =
      data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
    const inner =
      root.data && typeof root.data === 'object'
        ? (root.data as Record<string, unknown>)
        : root;
    return parsePartidoProgramado(inner);
  },

  // ── Cursos de verano ──

  /** GET /cursos-verano — lista de cursos de verano (por sede). */
  async listTorneos(params?: { sedeId?: string; activo?: boolean }) {
    const qs = new URLSearchParams();
    if (params?.sedeId) qs.set('sedeId', params.sedeId);
    if (params?.activo !== undefined) qs.set('activo', String(params.activo));
    const query = qs.toString();
    const data = await makeRequest<unknown>('GET', query ? `/torneos?${query}` : '/torneos');
    return parseTorneosListResponse(data);
  },

  /** POST /torneos — crear torneo. */
  async createTorneo(payload: CreateTorneoPayload) {
    const data = await makeRequest<unknown>('POST', '/torneos', payload);
    const parsed = parseTorneoCatalogo(data);
    if (!parsed) throw new Error('No se pudo interpretar el torneo creado.');
    return parsed;
  },

  /** PATCH /torneos/{id} — actualizar torneo. */
  async updateTorneo(torneoId: string, payload: UpdateTorneoPayload) {
    const data = await makeRequest<unknown>(
      'PATCH',
      `/torneos/${encodeURIComponent(torneoId)}`,
      payload
    );
    const parsed = parseTorneoCatalogo(data);
    if (!parsed) throw new Error('No se pudo interpretar el torneo actualizado.');
    return parsed;
  },

  /** GET /api/v1/alumnos/deudores — deudores de la academia por sede o grupo. */
  async getDeudoresTorneo(params: DeudoresTorneoQuery = {}): Promise<DeudoresTorneoResult> {
    const qs = new URLSearchParams();
    if (params.torneoId) qs.set('torneoId', params.torneoId);
    if (params.equipoId) qs.set('equipoId', params.equipoId);
    if (params.sedeId) qs.set('sedeId', params.sedeId);
    if (params.mesHasta) qs.set('mesHasta', params.mesHasta);
    if (params.meses) qs.set('meses', String(params.meses));
    const query = qs.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `/torneos/deudores${query ? `?${query}` : ''}`
    );
    return parseDeudoresTorneo(data);
  },

  // ── Equipos de torneo ──

  /** GET /torneos/{id} — detalle del torneo con sus equipos. */
  async getTorneoConEquipos(
    torneoId: string,
    opts?: { incluirInactivos?: boolean }
  ): Promise<TorneoConEquipos> {
    const qs = opts?.incluirInactivos ? '?incluirInactivos=1' : '';
    const data = await makeRequest<unknown>(
      'GET',
      `/torneos/${encodeURIComponent(torneoId)}${qs}`
    );
    const parsed = parseTorneoConEquipos(data);
    if (!parsed) throw new Error('No se pudo interpretar el torneo.');
    return parsed;
  },

  /** POST /torneos/{id}/equipos — registrar equipo en el torneo. */
  async createEquipoTorneo(torneoId: string, payload: CreateEquipoPayload): Promise<EquipoTorneo> {
    const data = await makeRequest<unknown>(
      'POST',
      `/torneos/${encodeURIComponent(torneoId)}/equipos`,
      payload
    );
    const parsed = parseEquipoTorneo(data);
    if (!parsed) throw new Error('No se pudo interpretar el equipo creado.');
    return parsed;
  },

  /** GET /torneos/equipos/{equipoId} — detalle del equipo con integrantes. */
  async getEquipoTorneo(equipoId: string): Promise<EquipoTorneoDetalle> {
    const data = await makeRequest<unknown>(
      'GET',
      `/torneos/equipos/${encodeURIComponent(equipoId)}`
    );
    const parsed = parseEquipoDetalle(data);
    if (!parsed) throw new Error('No se pudo interpretar el equipo.');
    return parsed;
  },

  /** PATCH /torneos/equipos/{equipoId} — actualizar/mover equipo. */
  async updateEquipoTorneo(equipoId: string, payload: UpdateEquipoPayload): Promise<EquipoTorneo> {
    const data = await makeRequest<unknown>(
      'PATCH',
      `/torneos/equipos/${encodeURIComponent(equipoId)}`,
      payload
    );
    const parsed = parseEquipoTorneo(data);
    if (!parsed) throw new Error('No se pudo interpretar el equipo actualizado.');
    return parsed;
  },

  /** DELETE /torneos/equipos/{equipoId} — baja lógica del equipo (inactiva). */
  async deleteEquipoTorneo(equipoId: string): Promise<void> {
    await makeRequest<unknown>('DELETE', `/torneos/equipos/${encodeURIComponent(equipoId)}`);
  },

  /** PATCH /torneos/equipos/{equipoId}/activo — activar o inactivar equipo. */
  async setEquipoTorneoActivo(equipoId: string, activo: boolean): Promise<EquipoTorneo> {
    const data = await makeRequest<unknown>(
      'PATCH',
      `/torneos/equipos/${encodeURIComponent(equipoId)}/activo`,
      { activo }
    );
    const parsed = parseEquipoTorneo(data);
    if (!parsed) throw new Error('No se pudo interpretar el equipo actualizado.');
    return parsed;
  },

  /** GET /torneos/equipos/{equipoId}/jugadores — jugadores mayores del equipo. */
  async getJugadoresEquipo(equipoId: string): Promise<MiembroJugadorMayor[]> {
    const data = await makeRequest<unknown>(
      'GET',
      `/torneos/equipos/${encodeURIComponent(equipoId)}/jugadores`
    );
    return parseJugadoresEquipoList(data);
  },

  /** POST /torneos/equipos/{equipoId}/jugadores — asignar jugador existente o crear uno nuevo. */
  async asignarJugadorEquipo(
    equipoId: string,
    payload: AsignarJugadorEquipoPayload
  ): Promise<void> {
    await makeRequest<unknown>(
      'POST',
      `/torneos/equipos/${encodeURIComponent(equipoId)}/jugadores`,
      payload
    );
  },

  /** PATCH /torneos/equipos/{equipoId}/jugadores/{jugadorMayorId}. */
  async updateJugadorEquipo(
    equipoId: string,
    jugadorMayorId: string,
    payload: Partial<{
      numeroCamiseta: number | null;
      activo: boolean;
      nombre: string;
      apellido: string;
      telefono: string | null;
      email: string | null;
    }>
  ): Promise<void> {
    await makeRequest<unknown>(
      'PATCH',
      `/torneos/equipos/${encodeURIComponent(equipoId)}/jugadores/${encodeURIComponent(jugadorMayorId)}`,
      payload
    );
  },

  /** DELETE /torneos/equipos/{equipoId}/jugadores/{jugadorMayorId}. */
  async quitarJugadorEquipo(equipoId: string, jugadorMayorId: string): Promise<void> {
    await makeRequest<unknown>(
      'DELETE',
      `/torneos/equipos/${encodeURIComponent(equipoId)}/jugadores/${encodeURIComponent(jugadorMayorId)}`
    );
  },

  /** GET /torneos/equipos/{equipoId}/alumnos — alumnos de academia del equipo. */
  async getAlumnosEquipo(equipoId: string): Promise<MiembroAlumno[]> {
    const data = await makeRequest<unknown>(
      'GET',
      `/torneos/equipos/${encodeURIComponent(equipoId)}/alumnos`
    );
    return parseAlumnosEquipoList(data);
  },

  /** POST /torneos/equipos/{equipoId}/alumnos — relacionar alumno de academia. */
  async asignarAlumnoEquipo(
    equipoId: string,
    payload: AsignarAlumnoEquipoPayload
  ): Promise<void> {
    await makeRequest<unknown>(
      'POST',
      `/torneos/equipos/${encodeURIComponent(equipoId)}/alumnos`,
      payload
    );
  },

  /** PATCH /torneos/equipos/{equipoId}/alumnos/{alumnoId}. */
  async updateAlumnoEquipo(
    equipoId: string,
    alumnoId: string,
    payload: Partial<{ numeroCamiseta: number | null; activo: boolean }>
  ): Promise<void> {
    await makeRequest<unknown>(
      'PATCH',
      `/torneos/equipos/${encodeURIComponent(equipoId)}/alumnos/${encodeURIComponent(alumnoId)}`,
      payload
    );
  },

  /** DELETE /torneos/equipos/{equipoId}/alumnos/{alumnoId}. */
  async quitarAlumnoEquipo(equipoId: string, alumnoId: string): Promise<void> {
    await makeRequest<unknown>(
      'DELETE',
      `/torneos/equipos/${encodeURIComponent(equipoId)}/alumnos/${encodeURIComponent(alumnoId)}`
    );
  },

  /** GET /torneos/jugadores-mayores — catálogo de jugadores mayores. */
  async getJugadoresMayores(q?: string): Promise<JugadorMayor[]> {
    const query = q ? `?q=${encodeURIComponent(q)}` : '';
    const data = await makeRequest<unknown>('GET', `/torneos/jugadores-mayores${query}`);
    return parseJugadoresMayoresList(data);
  },

  /** POST /torneos/jugadores-mayores — crear jugador mayor. */
  async createJugadorMayor(payload: CreateJugadorMayorPayload): Promise<JugadorMayor> {
    const data = await makeRequest<unknown>('POST', '/torneos/jugadores-mayores', payload);
    const parsed = parseJugadorMayor(data);
    if (!parsed) throw new Error('No se pudo interpretar el jugador mayor creado.');
    return parsed;
  },

  /** POST /claves-ingreso — crear clave de ingreso. */
};
