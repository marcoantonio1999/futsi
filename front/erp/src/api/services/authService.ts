import { getStoredToken } from '../../auth/sessionExpiry';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ApiService — dominio: auth
 */

import {
  CONFIG,
  LOGIN_ENDPOINT,
  REGISTER_ENDPOINT,
  STORAGE_PREFIX,
  addLog,
  makeRequest,
  mapApiUsuarioToUser,
  mapAppRolToApiRol,
  type ApiEnvelope,
  type ApiUsuario,
  type ApiRol,
} from '../client';

import {
  AuthResponse,
  Role,
} from '../../types';

import {
  AUTH_ME_ENDPOINT,
  MiPerfil,
  UpdateMiPasswordPayload,
  parseMiPerfil,
} from '../perfilMappers';

export const authService = {

  async login(email: string, contrasenia: string): Promise<AuthResponse> {
    if (CONFIG.modoMock) {
      return makeRequest<AuthResponse>('POST', LOGIN_ENDPOINT, { email, contrasenia });
    }

    const url = `${CONFIG.apiBaseUrl}${LOGIN_ENDPOINT}`;
    const payload = { email, password: contrasenia };

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      let responseData: ApiEnvelope<{ token: string; usuario: ApiUsuario }>;
      const contentType = response.headers.get('content-type');
      if (contentType?.includes('application/json')) {
        responseData = await response.json();
      } else {
        throw new Error(`Respuesta inesperada del servidor (${response.status}).`);
      }

      if (!response.ok || responseData.status === 'error' || !responseData.data) {
        throw new Error(responseData.message || `HTTP Error ${response.status}: ${response.statusText}`);
      }

      const authResponse: AuthResponse = {
        token: responseData.data.token,
        user: mapApiUsuarioToUser(responseData.data.usuario),
      };

      addLog('POST', LOGIN_ENDPOINT, payload, responseData, true, false);
      return authResponse;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Error de conexión';
      addLog('POST', LOGIN_ENDPOINT, payload, { error: message }, false, false);
      throw error instanceof Error ? error : new Error(message);
    }
  },
  async register(data: { nombre: string; email: string; rol: Role; sedeId?: string; contrasenia: string }): Promise<AuthResponse> {
    if (CONFIG.modoMock) {
      return makeRequest<AuthResponse>('POST', REGISTER_ENDPOINT, data);
    }

    const apiRol = mapAppRolToApiRol(data.rol);
    const payload: {
      email: string;
      nombre: string;
      password: string;
      rol: ApiRol;
      sedeId?: string;
    } = {
      email: data.email,
      nombre: data.nombre,
      password: data.contrasenia,
      rol: apiRol,
    };

    if (data.sedeId) {
      payload.sedeId = data.sedeId;
    } else if (apiRol === 'COORDINADOR') {
      throw new Error('La sede es obligatoria para usuarios con rol COORDINADOR.');
    }

    const url = `${CONFIG.apiBaseUrl}${REGISTER_ENDPOINT}`;
    const headers: HeadersInit = { 'Content-Type': 'application/json' };
    const adminToken = getStoredToken();
    if (adminToken) {
      headers['Authorization'] = `Bearer ${adminToken}`;
    }

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      let responseData: ApiEnvelope<ApiUsuario>;
      const contentType = response.headers.get('content-type');
      if (contentType?.includes('application/json')) {
        responseData = await response.json();
      } else {
        throw new Error(`Respuesta inesperada del servidor (${response.status}).`);
      }

      if (!response.ok || responseData.status === 'error' || !responseData.data) {
        throw new Error(responseData.message || `HTTP Error ${response.status}: ${response.statusText}`);
      }

      addLog('POST', REGISTER_ENDPOINT, payload, responseData, true, false);

      // El API no devuelve token en register; autenticamos al usuario recién creado.
      return this.login(data.email, data.contrasenia);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Error de conexión';
      addLog('POST', REGISTER_ENDPOINT, payload, { error: message }, false, false);
      throw error instanceof Error ? error : new Error(message);
    }
  },

  /** GET /api/v1/auth/me — perfil del usuario autenticado (solo lectura). */
  async getMiPerfil(): Promise<MiPerfil> {
    if (CONFIG.modoMock) {
      const data = await makeRequest<unknown>('GET', AUTH_ME_ENDPOINT);
      const parsed = parseMiPerfil(data);
      if (!parsed) throw new Error('No se pudo interpretar el perfil.');
      return parsed;
    }
    const data = await makeRequest<unknown>('GET', AUTH_ME_ENDPOINT);
    const parsed = parseMiPerfil(data);
    if (!parsed) throw new Error('No se pudo interpretar el perfil.');
    return parsed;
  },

  /** PATCH /api/v1/auth/me — actualizar contraseña del usuario autenticado. */
  async actualizarMiPassword(payload: UpdateMiPasswordPayload): Promise<void> {
    if (CONFIG.modoMock) {
      await makeRequest<unknown>('PATCH', AUTH_ME_ENDPOINT, payload);
      return;
    }
    await makeRequest<unknown>('PATCH', AUTH_ME_ENDPOINT, payload);
  },

  // Academic Catalog Data
};
