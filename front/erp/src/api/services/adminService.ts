/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ApiService — dominio: admin
 */

import {
  CONFIG,
  makeRequest,
  unwrapApiData,
} from '../client';

import {
  ApiRolUsuario,
  CreateUsuarioAdminPayload,
  PermisoCatalogoItem,
  UpdatePermisosUsuarioPayload,
  UpdateUsuarioAdminPayload,
  UsuarioAdmin,
  parsePermisosCatalogo,
  parseUsuarioAdmin,
  parseUsuariosAdminList,
} from '../adminUsuariosMappers';

import {
  parseAutorizacionClaveCancelacion,
  parseAutorizacionesClaveCancelacion,
  parseClaveGenerada,
  type AutorizacionClaveCancelacion,
  type ClaveGenerada,
  type EstadoAutorizacionClave,
} from '../clavesCancelacionMappers';

import {
  DESEMPENO_COACHES_ENDPOINT,
  parseDesempenoCoachItem,
  parseDesempenoCoachesResult,
  type DesempenoCoachItem,
  type DesempenoCoachesResult,
} from '../desempenoCoachesMappers';

import {
  TEMPORADAS_ENDPOINT,
  parseTemporada,
  parseTemporadas,
  type Temporada,
  type CreateTemporadaPayload,
  type UpdateTemporadaPayload,
} from '../temporadasMappers';

import {
  USUARIOS_COACHES_ENDPOINT,
  parseUsuariosCoachesResponse,
  type UsuarioCoach,
} from '../usuariosCoachesMappers';

export const adminService = {

  async getUsuariosCoaches(params?: {
    sedeId?: string;
    activo?: boolean;
  }): Promise<UsuarioCoach[]> {
    const qs = new URLSearchParams();
    if (params?.sedeId) qs.set('sedeId', params.sedeId);
    if (params?.activo === false) qs.set('activo', 'false');
    else if (params?.activo !== undefined) qs.set('activo', 'true');
    const query = qs.toString();
    const endpoint = query
      ? `${USUARIOS_COACHES_ENDPOINT}?${query}`
      : USUARIOS_COACHES_ENDPOINT;

    if (CONFIG.modoMock) {
      const data = await makeRequest<unknown>('GET', endpoint);
      return parseUsuariosCoachesResponse(data);
    }
    const data = await makeRequest<unknown>('GET', endpoint);
    return parseUsuariosCoachesResponse(data);
  },

  /** GET /admin/usuarios — listar usuarios con roles y permisos efectivos. */
  async getAdminUsuarios(params?: {
    activo?: boolean;
    rol?: ApiRolUsuario;
  }): Promise<UsuarioAdmin[]> {
    const qs = new URLSearchParams();
    if (params?.activo !== undefined) qs.set('activo', String(params.activo));
    if (params?.rol) qs.set('rol', params.rol);
    const query = qs.toString();
    const endpoint = query ? `/admin/usuarios?${query}` : '/admin/usuarios';
    const data = await makeRequest<unknown>('GET', endpoint);
    return parseUsuariosAdminList(data);
  },

  /** GET /admin/usuarios/permisos/catalogo */
  async getAdminPermisosCatalogo(): Promise<PermisoCatalogoItem[]> {
    const data = await makeRequest<unknown>('GET', '/admin/usuarios/permisos/catalogo');
    return parsePermisosCatalogo(data);
  },

  /** GET /admin/usuarios/:id */
  async getAdminUsuario(id: string): Promise<UsuarioAdmin> {
    const data = await makeRequest<unknown>('GET', `/admin/usuarios/${encodeURIComponent(id)}`);
    const user = parseUsuarioAdmin(data);
    if (!user) throw new Error('Usuario no encontrado.');
    return user;
  },

  /** PATCH /admin/usuarios/:id */
  async updateAdminUsuario(id: string, payload: UpdateUsuarioAdminPayload): Promise<UsuarioAdmin> {
    const data = await makeRequest<unknown>(
      'PATCH',
      `/admin/usuarios/${encodeURIComponent(id)}`,
      payload
    );
    const user = parseUsuarioAdmin(data);
    if (!user) throw new Error('No se pudo actualizar el usuario.');
    return user;
  },

  /** PUT /admin/usuarios/:id/permisos */
  async updateAdminUsuarioPermisos(
    id: string,
    payload: UpdatePermisosUsuarioPayload
  ): Promise<UsuarioAdmin> {
    const data = await makeRequest<unknown>(
      'PUT',
      `/admin/usuarios/${encodeURIComponent(id)}/permisos`,
      payload
    );
    const user = parseUsuarioAdmin(data);
    if (!user) throw new Error('No se pudieron actualizar los permisos.');
    return user;
  },

  /** POST /admin/usuarios — crear cuenta (requiere permiso usuarios.agregar). */
  async createAdminUsuario(payload: CreateUsuarioAdminPayload): Promise<UsuarioAdmin> {
    const body = {
      email: payload.email.trim(),
      nombre: payload.nombre.trim(),
      password: payload.password,
      rol: payload.rol,
      ...(payload.sedeId ? { sedeId: payload.sedeId } : {}),
    };

    const rolesConSede: ApiRolUsuario[] = ['COORDINADOR', 'ENTRENADOR', 'CAJERO'];
    if (rolesConSede.includes(payload.rol) && !payload.sedeId) {
      throw new Error('La sede es obligatoria para este rol.');
    }
    if (body.password.length < 8) {
      throw new Error('La contraseña debe tener al menos 8 caracteres.');
    }

    const data = await makeRequest<unknown>('POST', '/admin/usuarios', body);
    const user = parseUsuarioAdmin(data);
    if (!user) throw new Error('No se pudo crear el usuario.');
    return user;
  },

  /**
   * POST /admin/usuarios/:id/resetear-password
   * Solo superusuario: genera contraseña temporal (visible una sola vez).
   */
  async resetearPasswordAdminUsuario(id: string): Promise<{
    usuarioId: string;
    email: string;
    nombre: string;
    passwordTemporal: string;
  }> {
    const data = await makeRequest<unknown>(
      'POST',
      `/admin/usuarios/${encodeURIComponent(id)}/resetear-password`
    );
    const root =
      data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
    const inner =
      typeof root.data === 'object' && root.data !== null
        ? (root.data as Record<string, unknown>)
        : root;
    const passwordTemporal = String(inner.passwordTemporal ?? '').trim();
    if (!passwordTemporal) {
      throw new Error('No se pudo generar la contraseña temporal.');
    }
    return {
      usuarioId: String(inner.usuarioId ?? id),
      email: String(inner.email ?? ''),
      nombre: String(inner.nombre ?? ''),
      passwordTemporal,
    };
  },

  /** GET /admin/claves/mi-clave */
  async estadoMiClaveAutorizacion(): Promise<{
    configurada: boolean;
    actualizadaAt: string | null;
    clave: string | null;
    clavePorDefecto: string | null;
    recienGenerada: boolean;
  }> {
    const data = await makeRequest<unknown>('GET', '/admin/claves/mi-clave');
    const raw = (unwrapApiData(data) ?? data) as Record<string, unknown>;
    // Por si el envelope viene anidado otra vez.
    const nested =
      raw && typeof raw === 'object' && raw.data && typeof raw.data === 'object'
        ? (raw.data as Record<string, unknown>)
        : null;
    const inner = nested ?? raw;
    const claveRaw = inner.clave ?? inner.clavePorDefecto;
    const clave = typeof claveRaw === 'string' && claveRaw.trim() ? claveRaw.trim() : null;
    return {
      configurada: Boolean(inner.configurada),
      actualizadaAt: typeof inner.actualizadaAt === 'string' ? inner.actualizadaAt : null,
      clave,
      clavePorDefecto:
        typeof inner.clavePorDefecto === 'string' ? inner.clavePorDefecto : null,
      recienGenerada: Boolean(inner.recienGenerada),
    };
  },

  /** POST /admin/claves/mi-clave */
  async establecerMiClaveAutorizacion(payload: {
    claveNueva: string;
    claveActual?: string;
  }): Promise<{ configurada: boolean; actualizadaAt: string | null; clave: string | null }> {
    const body: Record<string, string> = { claveNueva: payload.claveNueva.trim() };
    if (payload.claveActual?.trim()) body.claveActual = payload.claveActual.trim();
    const data = await makeRequest<unknown>('POST', '/admin/claves/mi-clave', body);
    const inner = (unwrapApiData(data) ?? data) as Record<string, unknown>;
    return {
      configurada: Boolean(inner.configurada ?? true),
      actualizadaAt: typeof inner.actualizadaAt === 'string' ? inner.actualizadaAt : null,
      clave: typeof inner.clave === 'string' ? inner.clave : null,
    };
  },

  /** @deprecated */
  async generarClaveAdmin(_payload?: {
    longitud?: number;
    incluirSimbolos?: boolean;
  }): Promise<ClaveGenerada> {
    void _payload;
    throw new Error(
      'Las claves aleatorias ya no se usan. Configura tu clave personal en Gerencia → Clave autorización.'
    );
  },

  /** @deprecated */
  async autorizarClaveCancelacion(_payload: {
    clave: string;
    horasValidez?: number;
  }): Promise<AutorizacionClaveCancelacion> {
    void _payload;
    throw new Error(
      'Las claves aleatorias ya no se usan. Configura tu clave personal en Gerencia → Clave autorización.'
    );
  },

  /** @deprecated */
  async autorizarClaveDescuentoCobro(_payload: {
    clave: string;
    horasValidez?: number;
  }): Promise<AutorizacionClaveCancelacion> {
    void _payload;
    throw new Error(
      'Las claves aleatorias ya no se usan. Configura tu clave personal en Gerencia → Clave autorización.'
    );
  },

  /** @deprecated */
  async listAutorizacionesClaveCancelacion(_params?: {
    incluirHistorial?: boolean;
    estado?: EstadoAutorizacionClave;
    proposito?: 'CANCELACION_PAGO' | 'DESCUENTO_COBRO';
  }): Promise<AutorizacionClaveCancelacion[]> {
    void _params;
    return [];
  },

  /** @deprecated */
  async revocarAutorizacionClaveCancelacion(_id: string): Promise<AutorizacionClaveCancelacion> {
    void _id;
    throw new Error('Las claves aleatorias ya no se usan.');
  },

  /** GET /temporadas — listado de temporadas académicas. */
  async getTemporadas(): Promise<Temporada[]> {
    const data = await makeRequest<unknown>('GET', TEMPORADAS_ENDPOINT);
    return parseTemporadas(data);
  },

  /** GET /temporadas/activa — temporada activa. */
  async getTemporadaActiva(): Promise<Temporada | null> {
    try {
      const data = await makeRequest<unknown>('GET', `${TEMPORADAS_ENDPOINT}/activa`);
      const parsed = parseTemporada((data as { data?: unknown })?.data ?? data);
      return parsed.id ? parsed : null;
    } catch {
      return null;
    }
  },

  /** POST /temporadas — crear temporada. */
  async createTemporada(payload: CreateTemporadaPayload): Promise<Temporada> {
    const data = await makeRequest<unknown>('POST', TEMPORADAS_ENDPOINT, payload);
    return parseTemporada((data as { data?: unknown })?.data ?? data);
  },

  /** PATCH /temporadas/:id — actualizar temporada (nombre, fechas, activa). */
  async updateTemporada(id: string, payload: UpdateTemporadaPayload): Promise<Temporada> {
    const data = await makeRequest<unknown>(
      'PATCH',
      `${TEMPORADAS_ENDPOINT}/${encodeURIComponent(id)}`,
      payload
    );
    return parseTemporada((data as { data?: unknown })?.data ?? data);
  },

  /** GET /desempeno-coaches — comparar desempeño de entrenadores. */
  async getDesempenoCoaches(params: {
    temporadaId?: string;
    sedeId?: string;
    entrenadorId?: string;
  } = {}): Promise<DesempenoCoachesResult> {
    const qs = new URLSearchParams();
    if (params.temporadaId) qs.set('temporadaId', params.temporadaId);
    if (params.sedeId) qs.set('sedeId', params.sedeId);
    if (params.entrenadorId) qs.set('entrenadorId', params.entrenadorId);
    const query = qs.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `${DESEMPENO_COACHES_ENDPOINT}${query ? `?${query}` : ''}`
    );
    return parseDesempenoCoachesResult(data);
  },

  /** GET /desempeno-coaches/{entrenadorId} — detalle de un entrenador. */
  async getDesempenoCoachDetalle(
    entrenadorId: string,
    temporadaId?: string
  ): Promise<DesempenoCoachItem> {
    const qs = temporadaId ? `?temporadaId=${encodeURIComponent(temporadaId)}` : '';
    const data = await makeRequest<unknown>(
      'GET',
      `${DESEMPENO_COACHES_ENDPOINT}/${encodeURIComponent(entrenadorId)}${qs}`
    );
    const root = (data as { data?: unknown })?.data ?? data;
    return parseDesempenoCoachItem(root);
  },
};
