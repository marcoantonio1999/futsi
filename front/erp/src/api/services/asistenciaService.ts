/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ApiService — dominio: asistencia
 */

import {
  ASISTENCIA_ENDPOINT,
  ASISTENCIA_HISTORIAL_ENDPOINT,
  CONFIG,
  HORARIOS_SEDE_DEFECTO,
  makeRequest,
} from '../client';

import {
  AsistenciaConsulta,
  RegistroAsistencia,
  VentanaEdicionAsistencia,
} from '../../types';

import type {
  EstadoBinario,
} from '../../utils/asistenciaHistorial';

import {
  calcularVentanaMock,
} from '../../utils/horariosEntrenamiento';

import {
  CHEQUEO_ASISTENCIA_ENDPOINT,
  CHEQUEO_RESUMEN_MENSUAL_ENDPOINT,
  ChequeoAsistenciaConsulta,
  ChequeoAsistenciaGuardado,
  ComentarioChequeo,
  ResumenChequeoMensual,
  buildPostChequeoPayload,
  parseChequeoAsistenciaConsulta,
  parseChequeoAsistenciaGuardado,
  parseComentarioChequeo,
  parseResumenChequeoMensual,
} from '../chequeoAsistenciaMappers';

import {
  HORARIOS_ENTRENAMIENTO_ENDPOINT,
  parseHorariosEntrenamiento,
  type HorarioEntrenamientoPayload,
  type HorarioEntrenamientoSlot,
  type HorariosEntrenamientoConsulta,
} from '../horariosEntrenamientoMappers';

import {
  ApiAsistenciaResponse,
  ApiHistorialAsistenciaItem,
  ApiPostAsistenciaResponse,
  mapApiAsistencia,
  mapApiHistorialAsistencia,
  mapRegistroToAsistenciaPayload,
  parseVentanaAsistencia,
} from '../mappers';

export const asistenciaService = {

  async getHorariosEfectivosGrupo(
    grupoId: string
  ): Promise<{ horarios: HorarioEntrenamientoSlot[]; usaHorarioGrupo: boolean }> {
    const porGrupo = await this.getHorariosEntrenamiento({ grupoId });
    if (porGrupo.horarios.length > 0) {
      return { horarios: porGrupo.horarios, usaHorarioGrupo: true };
    }
    const sedeId = porGrupo.sedeId;
    if (sedeId) {
      const porSede = await this.getHorariosEntrenamiento({ sedeId });
      if (porSede.horarios.length > 0) {
        return { horarios: porSede.horarios, usaHorarioGrupo: false };
      }
    }
    return { horarios: HORARIOS_SEDE_DEFECTO, usaHorarioGrupo: false };
  },
  async computarVentanaAsistencia(
    grupoId: string,
    fecha: string,
    bloqueado: boolean
  ): Promise<VentanaEdicionAsistencia> {
    const { horarios, usaHorarioGrupo } = await this.getHorariosEfectivosGrupo(grupoId);
    return calcularVentanaMock(fecha, horarios, bloqueado, { usaHorarioGrupo });
  },
  async getAsistencia(grupoId: string, fecha: string): Promise<AsistenciaConsulta> {
    if (CONFIG.modoMock) {
      const raw = await makeRequest<unknown>(
        'GET',
        `/asistencia?grupoId=${encodeURIComponent(grupoId)}&fecha=${encodeURIComponent(fecha)}`
      );
      if (raw && typeof raw === 'object' && 'ventana' in raw) {
        const o = raw as { registro?: RegistroAsistencia | null; ventana?: unknown };
        return {
          registro: o.registro ?? null,
          ventana: parseVentanaAsistencia(
            o.ventana as Parameters<typeof parseVentanaAsistencia>[0]
          ),
        };
      }
      const registro = raw as RegistroAsistencia | null;
      const bloqueado = registro?.bloqueado === true;
      return {
        registro,
        ventana: await this.computarVentanaAsistencia(grupoId, fecha, bloqueado),
      };
    }

    const data = await makeRequest<ApiAsistenciaResponse>(
      'GET',
      `${ASISTENCIA_ENDPOINT}?grupoId=${encodeURIComponent(grupoId)}&fecha=${encodeURIComponent(fecha)}`
    );
    const registro = data ? mapApiAsistencia(data) : null;
    const bloqueado = registro?.bloqueado ?? data?.clase?.bloqueada ?? false;
    // Preferir ventana del API si viene; si no, calcular en cliente.
    const ventanaApi = data?.ventana ? parseVentanaAsistencia(data.ventana) : null;
    const ventanaLocal = await this.computarVentanaAsistencia(grupoId, fecha, bloqueado);
    const ventana: VentanaEdicionAsistencia = ventanaApi
      ? {
          ...ventanaLocal,
          ...ventanaApi,
          // Si el API no marca desbloqueo pero estamos en horario y bloqueado, habilitarlo.
          puedeDesbloquear:
            ventanaApi.puedeDesbloquear ||
            (ventanaLocal.enHorarioEntrenamiento && bloqueado),
          editable:
            ventanaApi.editable ||
            (ventanaLocal.enHorarioEntrenamiento && !bloqueado),
        }
      : ventanaLocal;
    return { registro, ventana };
  },

  /** PATCH /asistencia/{claseId}/bloqueo — body: { bloqueado: true|false }. */
  async setBloqueoAsistencia(claseId: string, bloqueado: boolean): Promise<void> {
    await makeRequest<unknown>(
      'PATCH',
      `${ASISTENCIA_ENDPOINT}/${encodeURIComponent(claseId)}/bloqueo`,
      { bloqueado }
    );
  },

  // ── Horarios de entrenamiento ──
  async getHorariosEntrenamiento(params: {
    sedeId?: string;
    grupoId?: string;
  }): Promise<HorariosEntrenamientoConsulta> {
    const qs = new URLSearchParams();
    if (params.sedeId) qs.set('sedeId', params.sedeId);
    if (params.grupoId) qs.set('grupoId', params.grupoId);
    const query = qs.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `${HORARIOS_ENTRENAMIENTO_ENDPOINT}${query ? `?${query}` : ''}`
    );
    return parseHorariosEntrenamiento(data);
  },
  async updateHorariosEntrenamientoSede(
    sedeId: string,
    horarios: HorarioEntrenamientoPayload[]
  ): Promise<HorariosEntrenamientoConsulta> {
    const data = await makeRequest<unknown>(
      'PUT',
      `${HORARIOS_ENTRENAMIENTO_ENDPOINT}/sede/${encodeURIComponent(sedeId)}`,
      { horarios }
    );
    return parseHorariosEntrenamiento(data);
  },
  async updateHorariosEntrenamientoGrupo(
    grupoId: string,
    horarios: HorarioEntrenamientoPayload[]
  ): Promise<HorariosEntrenamientoConsulta> {
    const data = await makeRequest<unknown>(
      'PUT',
      `${HORARIOS_ENTRENAMIENTO_ENDPOINT}/grupo/${encodeURIComponent(grupoId)}`,
      { horarios }
    );
    return parseHorariosEntrenamiento(data);
  },
  async getHistorialAsistencia(grupoId: string, mes?: string): Promise<RegistroAsistencia[]> {
    const params = new URLSearchParams({ grupoId });
    if (mes) params.set('mes', mes);

    if (CONFIG.modoMock) {
      return makeRequest<RegistroAsistencia[]>(
        'GET',
        `/asistencia/historial?${params.toString()}`
      );
    }

    const data = await makeRequest<ApiHistorialAsistenciaItem[]>(
      'GET',
      `${ASISTENCIA_HISTORIAL_ENDPOINT}?${params.toString()}`
    );
    return mapApiHistorialAsistencia(grupoId, data ?? []);
  },
  async guardarAsistencia(registro: Omit<RegistroAsistencia, 'id' | 'creadoEn'>): Promise<RegistroAsistencia> {
    if (CONFIG.modoMock) {
      return makeRequest<RegistroAsistencia>('POST', '/asistencia', registro);
    }
    const payload = mapRegistroToAsistenciaPayload(registro);
    const data = await makeRequest<ApiPostAsistenciaResponse>('POST', ASISTENCIA_ENDPOINT, payload);
    const mapped = data ? mapApiAsistencia(data) : null;
    if (!mapped) {
      throw new Error('No se recibió confirmación del registro de asistencia.');
    }
    return mapped;
  },

  /** GET /asistencia/chequeo — consulta double check vs pase de lista del día. */
  async getChequeoAsistencia(grupoId: string, fecha: string): Promise<ChequeoAsistenciaConsulta> {
    const qs = `grupoId=${encodeURIComponent(grupoId)}&fecha=${encodeURIComponent(fecha)}`;
    if (CONFIG.modoMock) {
      const data = await makeRequest<unknown>('GET', `${CHEQUEO_ASISTENCIA_ENDPOINT}?${qs}`);
      const parsed = parseChequeoAsistenciaConsulta(data);
      if (!parsed) throw new Error('No se pudo interpretar la respuesta del chequeo.');
      return parsed;
    }
    const data = await makeRequest<unknown>('GET', `${CHEQUEO_ASISTENCIA_ENDPOINT}?${qs}`);
    const parsed = parseChequeoAsistenciaConsulta(data);
    if (!parsed) throw new Error('No se pudo interpretar la respuesta del chequeo.');
    return parsed;
  },

  /** POST /asistencia/chequeo — registra revisión; respuesta incluye comparación. */
  async guardarChequeoAsistencia(
    grupoId: string,
    fecha: string,
    jugadores: Array<{ jugadorId: string; estado: EstadoBinario }>,
    opts?: { bloqueado?: boolean; realizadoPor?: string }
  ): Promise<ChequeoAsistenciaGuardado> {
    const payload = buildPostChequeoPayload(grupoId, fecha, jugadores, opts);
    if (CONFIG.modoMock) {
      const data = await makeRequest<unknown>('POST', CHEQUEO_ASISTENCIA_ENDPOINT, payload);
      const parsed = parseChequeoAsistenciaGuardado(data);
      if (!parsed) throw new Error('No se recibió confirmación del chequeo.');
      return parsed;
    }
    const data = await makeRequest<unknown>('POST', CHEQUEO_ASISTENCIA_ENDPOINT, payload);
    const parsed = parseChequeoAsistenciaGuardado(data);
    if (!parsed) throw new Error('No se recibió confirmación del chequeo.');
    return parsed;
  },

  /** GET /asistencia/chequeo/resumen-mensual — conteo y responsables del mes. */
  async getResumenChequeoMensual(opts: {
    mes: string;
    sedeId?: string;
    grupoId?: string;
  }): Promise<ResumenChequeoMensual> {
    const params = new URLSearchParams({ mes: opts.mes });
    if (opts.sedeId) params.set('sedeId', opts.sedeId);
    if (opts.grupoId) params.set('grupoId', opts.grupoId);
    const endpoint = `${CHEQUEO_RESUMEN_MENSUAL_ENDPOINT}?${params.toString()}`;
    if (CONFIG.modoMock) {
      const data = await makeRequest<unknown>('GET', endpoint);
      return parseResumenChequeoMensual(data, opts.mes);
    }
    const data = await makeRequest<unknown>('GET', endpoint);
    return parseResumenChequeoMensual(data, opts.mes);
  },

  /** POST /asistencia/chequeo/comentarios — agregar comentario al chequeo. */
  async agregarComentarioChequeo(claseId: string, texto: string): Promise<ComentarioChequeo> {
    const body = { claseId, texto: texto.trim() };
    const data = await makeRequest<unknown>(
      'POST',
      `${CHEQUEO_ASISTENCIA_ENDPOINT}/comentarios`,
      body
    );
    const parsed = parseComentarioChequeo(
      (data as { data?: unknown })?.data ?? data
    );
    return (
      parsed ?? {
        id: `comentario-${Date.now()}`,
        claseId,
        texto: body.texto,
      }
    );
  },

  /** PATCH /asistencia/chequeo/comentarios/{id} — editar comentario del chequeo. */
  async editarComentarioChequeo(id: string, texto: string): Promise<ComentarioChequeo> {
    const body = { texto: texto.trim() };
    const data = await makeRequest<unknown>(
      'PATCH',
      `${CHEQUEO_ASISTENCIA_ENDPOINT}/comentarios/${encodeURIComponent(id)}`,
      body
    );
    const parsed = parseComentarioChequeo((data as { data?: unknown })?.data ?? data);
    return parsed ?? { id, claseId: '', texto: body.texto };
  },

  /** DELETE /asistencia/chequeo/comentarios/{id} — eliminar comentario del chequeo. */
  async eliminarComentarioChequeo(id: string): Promise<void> {
    await makeRequest<unknown>(
      'DELETE',
      `${CHEQUEO_ASISTENCIA_ENDPOINT}/comentarios/${encodeURIComponent(id)}`
    );
  },
};
