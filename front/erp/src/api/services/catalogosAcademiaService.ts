import { getStoredToken } from '../../auth/sessionExpiry';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ApiService — dominio: catalogosAcademia
 */

import {
  CONFIG,
  STORAGE_PREFIX,
  addLog,
  makeRequest,
  unwrapApiData,
  uploadMultipart,
} from '../client';

import {
  parseGruposDuplicados,
  parsePreviewFusion,
  type GrupoDuplicadosSugerido,
  type PreviewFusionAlumno,
} from '../alumnosFusionMappers';

import {
  assertValidSessionToken,
  handleAuthHttpFailure,
} from '../../auth/sessionExpiry';

import {
  Grupo,
  HistorialActivoJugador,
  HistorialDeudaBaja,
  Jugador,
  Sede,
} from '../../types';

import { parseBajaRegistro } from '../../utils/activoEstado';

import {
  ImportJugadoresResult,
  parseImportJugadoresResponse,
} from '../jugadoresImportMappers';

import {
  ApiGrupo,
  ApiJugador,
  ApiJugadorConFoto,
  ApiSede,
  mapApiGrupo,
  mapApiJugador,
  mapApiJugadorConFoto,
  mapApiSede,
} from '../mappers';

export const catalogosAcademiaService = {

  async getSedes(options?: { incluirInactivas?: boolean }): Promise<Sede[]> {
    const params = new URLSearchParams();
    if (options?.incluirInactivas) {
      params.set('incluirInactivas', 'true');
    } else {
      params.set('activo', 'true');
    }
    const endpoint = `/sedes?${params.toString()}`;
    if (CONFIG.modoMock) {
      return makeRequest<Sede[]>('GET', endpoint);
    }
    const data = await makeRequest<ApiSede[]>('GET', endpoint);
    return (data ?? []).map(mapApiSede);
  },
  async getGrupos(
    sedeId?: string,
    options?: { soloActivos?: boolean }
  ): Promise<Grupo[]> {
    const soloActivos = options?.soloActivos !== false;
    const params = new URLSearchParams();
    if (sedeId) params.set('sedeId', sedeId);
    if (soloActivos) params.set('activo', 'true');
    const query = params.toString();
    const endpoint = query ? `/grupos?${query}` : '/grupos';

    if (CONFIG.modoMock) {
      return makeRequest<Grupo[]>('GET', endpoint);
    }
    const data = await makeRequest<ApiGrupo[]>('GET', endpoint);
    return (data ?? []).map(mapApiGrupo);
  },
  async getJugadores(grupoId: string): Promise<Jugador[]> {
    if (CONFIG.modoMock) {
      return makeRequest<Jugador[]>('GET', `/jugadores?grupoId=${encodeURIComponent(grupoId)}`);
    }
    const data = await makeRequest<ApiJugador[]>('GET', `/jugadores?grupoId=${encodeURIComponent(grupoId)}`);
    return (data ?? []).map(mapApiJugador);
  },

  /** Alumnos activos del grupo con foto — GET /api/v1/operacion/alumnos/{grupoId} */
  async getAlumnosOperacion(grupoId: string): Promise<Jugador[]> {
    if (CONFIG.modoMock) {
      return makeRequest<Jugador[]>(
        'GET',
        `/api/v1/operacion/alumnos/${encodeURIComponent(grupoId)}`
      );
    }
    const data = await makeRequest<ApiJugadorConFoto[]>(
      'GET',
      `/api/v1/operacion/alumnos/${encodeURIComponent(grupoId)}`
    );
    return (data ?? []).map(mapApiJugadorConFoto);
  },

  /** GET /api/v1/alumnos/prueba — jugadores de clase muestra por grupo o sede. */
  async getAlumnosPrueba(params: { grupoId?: string; sedeId?: string }): Promise<Jugador[]> {
    const qs = new URLSearchParams();
    if (params.grupoId) qs.set('grupoId', params.grupoId);
    if (params.sedeId) qs.set('sedeId', params.sedeId);
    const query = qs.toString();
    const endpoint = `/api/v1/alumnos/prueba${query ? `?${query}` : ''}`;

    if (CONFIG.modoMock) {
      const data = await makeRequest<unknown>('GET', endpoint);
      const arr = Array.isArray(data) ? (data as ApiJugador[]) : [];
      return arr.map((j, i) => ({ ...mapApiJugador(j, i), esPrueba: true }));
    }
    const data = await makeRequest<ApiJugador[]>('GET', endpoint);
    return (data ?? []).map((j, i) => ({ ...mapApiJugador(j, i), esPrueba: true }));
  },

  /** POST /api/v1/alumnos/prueba — registrar jugador de clase muestra. */
  async crearAlumnoPrueba(payload: {
    nombre: string;
    apellido: string;
    grupoId: string;
    numero?: number;
    fechaNac?: string;
    tipoMiembro?: string;
    padreTutor?: string;
    padreTutorEmail?: string;
    padreTutor2?: string;
    padreTutor2Telefono?: string;
    padreTutor2Email?: string;
    /** Teléfono del padre/tutor 1. */
    telefono?: string;
    clasificacionEP?: string;
  }): Promise<Jugador> {
    const body: Record<string, unknown> = {
      nombre: payload.nombre.trim(),
      apellido: payload.apellido.trim(),
      grupoId: payload.grupoId,
    };
    if (payload.numero !== undefined) body.numero = payload.numero;
    if (payload.fechaNac) body.fechaNac = payload.fechaNac;
    if (payload.tipoMiembro) body.tipoMiembro = payload.tipoMiembro;
    if (payload.padreTutor) body.padreTutor = payload.padreTutor;
    if (payload.padreTutorEmail) body.padreTutorEmail = payload.padreTutorEmail;
    if (payload.padreTutor2) body.padreTutor2 = payload.padreTutor2;
    if (payload.padreTutor2Telefono) body.padreTutor2Telefono = payload.padreTutor2Telefono;
    if (payload.padreTutor2Email) body.padreTutor2Email = payload.padreTutor2Email;
    if (payload.telefono) body.telefono = payload.telefono;
    if (payload.clasificacionEP) body.clasificacionEP = payload.clasificacionEP;

    const data = await makeRequest<unknown>('POST', '/api/v1/alumnos/prueba', body);
    const raw = ((data as { data?: unknown })?.data ?? data) as ApiJugador;
    return { ...mapApiJugador(raw, 0), esPrueba: true };
  },

  /** PATCH /api/v1/alumnos/prueba/:id/baja — dar de baja un jugador de prueba. */
  async darDeBajaAlumnoPrueba(id: string): Promise<void> {
    await makeRequest<unknown>('PATCH', `/api/v1/alumnos/prueba/${encodeURIComponent(id)}/baja`);
  },

  /** DELETE /api/v1/alumnos/prueba/:id — eliminar un jugador de prueba. */
  async eliminarAlumnoPrueba(id: string): Promise<void> {
    await makeRequest<unknown>('DELETE', `/api/v1/alumnos/prueba/${encodeURIComponent(id)}`);
  },

  // Attendance Records
  async getSedeById(id: string): Promise<Sede> {
    const data = await makeRequest<ApiSede>('GET', `/sedes/${encodeURIComponent(id)}`);
    return mapApiSede(data);
  },
  async createSede(payload: { nombre: string; direccion?: string }): Promise<Sede> {
    const data = await makeRequest<ApiSede>('POST', '/sedes', payload);
    return mapApiSede(data);
  },
  async updateSede(
    id: string,
    payload: Partial<{
      nombre: string;
      direccion: string;
      precioInscripcionCv: number;
      precioSemanalCv: number;
      precioDiarioCv: number;
    }>
  ): Promise<Sede> {
    const data = await makeRequest<ApiSede>('PATCH', `/sedes/${encodeURIComponent(id)}`, payload);
    return mapApiSede(data);
  },
  async deleteSede(id: string): Promise<void> {
    await makeRequest<void>('DELETE', `/sedes/${encodeURIComponent(id)}`);
  },

  /** PATCH /sedes/{id}/activo — activar o inactivar sede. */
  async setSedeActivo(id: string, activo: boolean): Promise<Sede> {
    const data = await makeRequest<ApiSede>(
      'PATCH',
      `/sedes/${encodeURIComponent(id)}/activo`,
      { activo }
    );
    return mapApiSede(data);
  },
  async getGrupoById(id: string): Promise<Grupo> {
    const data = await makeRequest<ApiGrupo>('GET', `/grupos/${encodeURIComponent(id)}`);
    return mapApiGrupo(data);
  },
  async createGrupo(payload: { nombre: string; sedeId: string }): Promise<Grupo> {
    const data = await makeRequest<ApiGrupo>('POST', '/grupos', payload);
    return mapApiGrupo(data);
  },
  async updateGrupo(
    id: string,
    payload: Partial<{ nombre: string; sedeId: string }>
  ): Promise<Grupo> {
    const data = await makeRequest<ApiGrupo>('PATCH', `/grupos/${encodeURIComponent(id)}`, payload);
    return mapApiGrupo(data);
  },
  async deleteGrupo(id: string): Promise<void> {
    await makeRequest<void>('DELETE', `/grupos/${encodeURIComponent(id)}`);
  },

  /** PATCH /grupos/{id}/activo — activar o inactivar grupo. */
  async setGrupoActivo(id: string, activo: boolean): Promise<Grupo> {
    const data = await makeRequest<ApiGrupo>(
      'PATCH',
      `/grupos/${encodeURIComponent(id)}/activo`,
      { activo }
    );
    return mapApiGrupo(data);
  },
  async getJugadorById(id: string): Promise<Jugador> {
    const data = await makeRequest<ApiJugador>('GET', `/jugadores/${encodeURIComponent(id)}`);
    return mapApiJugador(data, 0);
  },
  async createJugador(payload: {
    nombre: string;
    apellido: string;
    fechaNac?: string;
    grupoId: string;
    numero?: number;
    tipoMiembro?: string;
    padreTutor?: string;
    padreTutorEmail?: string;
    padreTutor2?: string;
    padreTutor2Telefono?: string;
    padreTutor2Email?: string;
    /** Teléfono del padre/tutor 1. */
    telefono?: string;
    clasificacionEP?: string;
    fotoUrl?: string;
    estatusPago?: string;
    estatusInscripcion?: string;
    justificacion?: string;
    /** true = clase muestra / prueba; false = ya inscrito. */
    esPrueba?: boolean;
  }): Promise<Jugador> {
    const data = await makeRequest<ApiJugador>('POST', '/jugadores', payload);
    return mapApiJugador(data, 0);
  },

  /**
   * POST /jugadores/importar-excel — multipart: archivo + grupoId opcional.
   * Columnas Excel: nombre, apellido, fechaNac, grupoId (si no va en form), estatusPago.
   */
  async importJugadoresExcel(file: File, grupoId?: string): Promise<ImportJugadoresResult> {
    if (CONFIG.modoMock) {
      const raw = await makeRequest<unknown>('POST', '/jugadores/importar-excel', {
        grupoId,
        fileName: file.name,
      });
      return parseImportJugadoresResponse(raw);
    }

    assertValidSessionToken('/jugadores/importar-excel');

    const formData = new FormData();
    formData.append('archivo', file);
    if (grupoId) formData.append('grupoId', grupoId);

    const url = `${CONFIG.apiBaseUrl}/jugadores/importar-excel`;
    const token = getStoredToken();
    const headers: HeadersInit = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      const response = await fetch(url, { method: 'POST', headers, body: formData });
      const contentType = response.headers.get('content-type');
      const responseData =
        contentType && contentType.includes('application/json')
          ? await response.json()
          : await response.text();

      if (!response.ok) {
        const msg =
          typeof responseData === 'object' && responseData?.message
            ? String(responseData.message)
            : typeof responseData === 'object' && responseData?.error
              ? String(responseData.error)
              : `HTTP Error ${response.status}: ${response.statusText}`;
        if (handleAuthHttpFailure(response.status, '/jugadores/importar-excel', msg)) {
          throw new Error('Tu sesión expiró. Inicia sesión de nuevo.');
        }
        if (typeof responseData === 'object' && responseData?.data) {
          addLog('POST', '/jugadores/importar-excel', { fileName: file.name, grupoId }, responseData, false, false);
          return parseImportJugadoresResponse(responseData);
        }
        throw new Error(msg);
      }

      addLog('POST', '/jugadores/importar-excel', { fileName: file.name, grupoId }, responseData, true, false);
      return parseImportJugadoresResponse(responseData);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Error de conexión';
      addLog('POST', '/jugadores/importar-excel', { fileName: file.name, grupoId }, { error: message }, false, false);
      throw error instanceof Error ? error : new Error(message);
    }
  },
  async updateJugador(
    id: string,
    payload: Partial<{
      nombre: string;
      apellido: string;
      fechaNac: string;
      grupoId: string;
      numero: number;
      tipoMiembro: string;
      padreTutor: string;
      padreTutorEmail: string;
      padreTutor2: string;
      padreTutor2Telefono: string;
      padreTutor2Email: string;
      telefono: string;
      clasificacionEP: string;
      fotoUrl: string;
      estatusPago: string;
      estatusInscripcion: string;
      justificacion: string;
      esPrueba: boolean;
      ligaLocalPerdonada: boolean;
    }>
  ): Promise<Jugador> {
    const data = await makeRequest<ApiJugador>(
      'PATCH',
      `/jugadores/${encodeURIComponent(id)}`,
      payload
    );
    return mapApiJugador(data, 0);
  },

  /**
   * PATCH /jugadores/{id}/activo — activar o inactivar jugador.
   * Al desactivar, `comentarios` (motivo) es obligatorio.
   */
  async setJugadorActivo(
    id: string,
    activo: boolean,
    comentarios?: string
  ): Promise<Jugador & { deudaBajaRegistrada?: { id: string; totalAdeudo: number; meses: number } | null }> {
    const body: { activo: boolean; comentarios?: string } = { activo };
    if (comentarios != null && comentarios.trim()) {
      body.comentarios = comentarios.trim();
    }
    const data = await makeRequest<
      ApiJugador & {
        deudaBajaRegistrada?: { id: string; totalAdeudo: number; meses: number } | null;
      }
    >('PATCH', `/jugadores/${encodeURIComponent(id)}/activo`, body);
    return {
      ...mapApiJugador(data, 0),
      deudaBajaRegistrada: data.deudaBajaRegistrada ?? null,
    };
  },

  async getHistorialDeudaBaja(alumnoId: string): Promise<HistorialDeudaBaja[]> {
    return makeRequest<HistorialDeudaBaja[]>(
      'GET',
      `/api/v1/alumnos/${encodeURIComponent(alumnoId)}/historial-deuda-baja`
    );
  },

  async listarHistorialDeudaBajaSede(sedeId: string): Promise<HistorialDeudaBaja[]> {
    const qs = new URLSearchParams({ sedeId });
    return makeRequest<HistorialDeudaBaja[]>(
      'GET',
      `/api/v1/alumnos/historial-deuda-baja?${qs.toString()}`
    );
  },

  /** GET /jugadores/{id}/historial-activo — activaciones, bajas y comentarios. */
  async getJugadorHistorialActivo(id: string): Promise<HistorialActivoJugador[]> {
    const raw = await makeRequest<unknown>(
      'GET',
      `/jugadores/${encodeURIComponent(id)}/historial-activo`
    );
    const list = Array.isArray(raw)
      ? raw
      : raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown }).data)
        ? (raw as { data: unknown[] }).data
        : [];
    return list
      .map((item, idx) => {
        const o = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        const parsed = parseBajaRegistro(item);
        if (!parsed) return null;
        return {
          id: o.id != null ? String(o.id) : `hist-${idx}`,
          nombre: o.nombre != null ? String(o.nombre) : '',
          ...parsed,
        };
      })
      .filter((x): x is HistorialActivoJugador => x != null);
  },

  /** POST /jugadores/{id}/foto — multipart, campo `foto` (JPG/PNG/WEBP/GIF ≤ 2 MB). */
  async uploadJugadorFoto(id: string, file: File): Promise<Jugador> {
    if (CONFIG.modoMock) {
      const raw = await makeRequest<ApiJugador>('POST', `/jugadores/${encodeURIComponent(id)}/foto`, {
        fileName: file.name,
      });
      return mapApiJugador(raw, 0);
    }
    const data = await uploadMultipart<ApiJugador>(
      `/jugadores/${encodeURIComponent(id)}/foto`,
      (form) => form.append('foto', file)
    );
    return mapApiJugador(data, 0);
  },

  /** DELETE /jugadores/{id}/foto — elimina la foto del jugador. */
  async deleteJugadorFoto(id: string): Promise<Jugador> {
    const data = await makeRequest<ApiJugador>(
      'DELETE',
      `/jugadores/${encodeURIComponent(id)}/foto`
    );
    return mapApiJugador(data, 0);
  },
  async marcarAlumnoAlCorriente(jugadorId: string): Promise<Jugador> {
    return this.updateJugador(jugadorId, { estatusPago: 'AL_CORRIENTE' });
  },
  async deleteJugador(id: string): Promise<void> {
    await makeRequest<void>('DELETE', `/jugadores/${encodeURIComponent(id)}`);
  },

  /** GET /torneos — listar torneos por sede. */
  async getAlumnos(params?: {
    grupoId?: string;
    sedeId?: string;
    activo?: boolean;
  }): Promise<Jugador[]> {
    if (CONFIG.modoMock) {
      let list: Jugador[] = [];
      if (params?.grupoId) {
        list = await this.getJugadores(params.grupoId);
      } else if (params?.sedeId) {
        // Incluye grupos inactivos para no ocultar jugadores al buscar en Pagos.
        const gruposSede = await this.getGrupos(params.sedeId, { soloActivos: false });
        const listas = await Promise.all(gruposSede.map((g) => this.getJugadores(g.id)));
        list = listas.flat();
      } else {
        list = await makeRequest<Jugador[]>('GET', '/jugadores');
      }
      if (params?.activo === true) return list.filter((j) => j.activo !== false);
      if (params?.activo === false) return list.filter((j) => j.activo === false);
      return list;
    }
    const qs = new URLSearchParams();
    if (params?.grupoId) qs.set('grupoId', params.grupoId);
    if (params?.sedeId) qs.set('sedeId', params.sedeId);
    if (params?.activo !== undefined) qs.set('activo', String(params.activo));
    const query = qs.toString();
    const data = await makeRequest<ApiJugador[]>(
      'GET',
      `/api/v1/alumnos${query ? `?${query}` : ''}`
    );
    return (data ?? []).map((j, i) => mapApiJugador(j, i));
  },
  async createAlumno(payload: {
    nombre: string;
    apellido?: string;
    grupoId: string;
    estatusPago?: string;
  }): Promise<Jugador> {
    const data = await makeRequest<ApiJugador>('POST', '/api/v1/alumnos', payload);
    return mapApiJugador(data, 0);
  },

  /** GET /api/v1/alumnos/duplicados */
  async listarAlumnosDuplicados(sedeId?: string): Promise<{
    totalGrupos: number;
    grupos: GrupoDuplicadosSugerido[];
  }> {
    const qs = sedeId ? `?sedeId=${encodeURIComponent(sedeId)}` : '';
    const data = await makeRequest<unknown>('GET', `/api/v1/alumnos/duplicados${qs}`);
    return parseGruposDuplicados(unwrapApiData(data) ?? data);
  },

  /** POST /api/v1/alumnos/duplicados/preview */
  async previewFusionAlumnos(
    alumnoIdA: string,
    alumnoIdB: string
  ): Promise<PreviewFusionAlumno> {
    const data = await makeRequest<unknown>('POST', '/api/v1/alumnos/duplicados/preview', {
      alumnoIdA,
      alumnoIdB,
    });
    const parsed = parsePreviewFusion(unwrapApiData(data) ?? data);
    if (!parsed) throw new Error('No se pudo previsualizar la fusión.');
    return parsed;
  },

  /** POST /api/v1/alumnos/duplicados/migrar */
  async migrarFusionAlumnos(payload: {
    alumnoIdA: string;
    alumnoIdB: string;
    claveAutorizacion: string;
  }): Promise<{ mensaje: string }> {
    const data = await makeRequest<unknown>('POST', '/api/v1/alumnos/duplicados/migrar', {
      alumnoIdA: payload.alumnoIdA,
      alumnoIdB: payload.alumnoIdB,
      claveAutorizacion: payload.claveAutorizacion.trim(),
    });
    const inner = (unwrapApiData(data) ?? data) as Record<string, unknown>;
    return {
      mensaje:
        typeof inner.mensaje === 'string'
          ? inner.mensaje
          : 'Fusión completada.',
    };
  },
};
