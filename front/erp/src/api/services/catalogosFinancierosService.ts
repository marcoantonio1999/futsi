/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ApiService — dominio: catalogosFinancieros
 */

import {
  CONFIG,
  STORAGE_PREFIX,
  makeRequest,
  ApiClaveCatalogo,
} from '../client';

import {
  CreateClavePayload,
} from '../catalogoMappers';
import {
  registrarClaveEgresoExtra,
  syncClavesEgresoExtraDesdeApi,
  coerceClaveEgresoItem,
  coerceClaveEgresoList,
} from '../../utils/clavesEgresoCatalogo';
import {
  registrarClaveIngresoExtra,
  syncClavesIngresoExtraDesdeApi,
  coerceClaveIngresoItem,
  coerceClaveIngresoList,
} from '../../utils/clavesIngresoCatalogo';
import { parseBajaRegistro } from '../../utils/activoEstado';
import {
  parseClasificacionesConcepto,
  type ClasificacionConceptoItem,
} from '../../constants/clasificacionesConcepto';

import {
  CLAVES_INGRESO_MONTOS_ENDPOINT,
  ClaveIngresoMonto,
  MontosClaveIngresoInforme,
  buildMontosUpdatePayload,
  mockMontosClaveIngresoResponse,
  mockMontosClaveIngresoResponseFromFlat,
  parseClavesIngresoMontosResponse,
} from '../clavesIngresoMontosMappers';

import {
  NOMINA_COACHES_MONTOS_ENDPOINT,
  NOMINA_COACHES_REGISTRAR_ENDPOINT,
  type NominaCoachMonto,
  NominaCoachesMontosResponse,
  RegistrarCoachNominaPayload,
  RegistrarCoachNominaResponse,
  buildUpsertNominaCoachesMontosPayload,
  parseNominaCoachesMontosResponse,
  parseRegistrarCoachNominaResponse,
} from '../nominaCoachesMontosMappers';
import {
  NOMINA_ADMIN_MONTOS_ENDPOINT,
  type NominaAdminMonto,
  NominaAdminMontosResponse,
  buildUpsertNominaAdminMontosPayload,
  parseNominaAdminMontosResponse,
} from '../nominaAdminMontosMappers';
import {
  parseUsuariosCoachesResponse,
  USUARIOS_COACHES_ENDPOINT,
} from '../usuariosCoachesMappers';
import {
  DESCUENTOS_MONTOS_ENDPOINT,
  DESCUENTOS_TIPOS_ENDPOINT,
  DescuentoMonto,
  DescuentoMontoInput,
  MontosDescuentoInforme,
  TipoDescuento,
  buildDescuentosMontosUpdatePayload,
  mockMontosDescuentoResponse,
  mockMontosDescuentoResponseFromFlat,
  parseDescuentosMontosResponse,
  parseTiposDescuentoResponse,
} from '../descuentosMontosMappers';

import {
  ClaveIngresoTorneo,
  DESCUENTOS_TORNEOS_CLAVES_ENDPOINT,
  DESCUENTOS_TORNEOS_MONTOS_ENDPOINT,
  MontosTorneoDescuentoInforme,
  TorneoDescuentoMontoInput,
  buildTorneosDescuentosMontosUpdatePayload,
  mockClavesDescuentoTorneoIniciales,
  mockMontosTorneoDescuentoResponse,
  parseClavesDescuentoTorneoResponse,
  parseTorneosDescuentosMontosResponse,
} from '../torneosDescuentosMontosMappers';

import {
  MontosTorneoInforme,
  TORNEOS_MONTOS_ENDPOINT,
  TORNEOS_TIPOS_ENDPOINT,
  TipoTorneoCatalogo,
  TorneoMonto,
  buildTorneosMontosUpdatePayload,
  mockMontosTorneoResponse,
  mockMontosTorneoResponseFromFlat,
  parseTiposTorneoResponse,
  parseTorneosMontosResponse,
} from '../torneosMontosMappers';

export const catalogosFinancierosService = {

  async getClavesIngreso(activo?: boolean, sedeId?: string): Promise<ApiClaveCatalogo[]> {
    const params = new URLSearchParams();
    if (activo !== undefined) params.set('activo', String(activo));
    if (sedeId) params.set('sedeId', sedeId);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const data = await makeRequest<unknown>('GET', `/claves-ingreso${qs}`);
    const list = coerceClaveIngresoList(data) ?? [];
    syncClavesIngresoExtraDesdeApi(list, { reemplazar: Boolean(sedeId) });
    return list.map((c) => ({
      id: c.id ?? `clave-ing-${c.clave.toLowerCase()}`,
      clave: c.clave.trim().toUpperCase(),
      descripcion: c.descripcion?.trim() || c.clave.trim().toUpperCase(),
      activo: c.activo !== false,
      montoSugerido: c.montoSugerido,
      ambito: c.ambito,
      clasificacionId: c.clasificacionId,
      clasificacionNombre: c.clasificacionNombre,
      bajaRegistro: parseBajaRegistro(c.bajaRegistro),
    }));
  },

  async getClasificacionesConcepto(): Promise<ClasificacionConceptoItem[]> {
    const data = await makeRequest<unknown>('GET', '/claves-ingreso/clasificaciones');
    return parseClasificacionesConcepto(data);
  },

  /** GET /claves-ingreso/montos — montos predefinidos por clave y sede. */
  async getClavesIngresoMontos(sedeId?: string): Promise<MontosClaveIngresoInforme> {
    const params = new URLSearchParams();
    if (sedeId) params.set('sedeId', sedeId);
    const qs = params.toString();
    const endpoint = qs
      ? `${CLAVES_INGRESO_MONTOS_ENDPOINT}?${qs}`
      : CLAVES_INGRESO_MONTOS_ENDPOINT;

    if (CONFIG.modoMock) {
      const key = `${STORAGE_PREFIX}claves_ingreso_montos${sedeId ? `_${sedeId}` : ''}`;
      const stored = localStorage.getItem(key);
      if (stored) {
        return parseClavesIngresoMontosResponse(JSON.parse(stored));
      }
      return mockMontosClaveIngresoResponse(sedeId);
    }

    const data = await makeRequest<unknown>('GET', endpoint);
    return parseClavesIngresoMontosResponse(data);
  },

  /** PUT /claves-ingreso/montos — upsert montos por sede (sedeId obligatorio para ADMIN). */
  async updateClavesIngresoMontos(
    montos: Array<{ claveIngresoId: string; monto: number }>,
    sedeId?: string
  ): Promise<MontosClaveIngresoInforme> {
    const payload = buildMontosUpdatePayload(montos, sedeId);

    if (CONFIG.modoMock) {
      const actuales = await this.getClavesIngresoMontos(sedeId);
      const map = new Map<string, ClaveIngresoMonto>(
        actuales.montos.map((m): [string, ClaveIngresoMonto] => [m.claveIngresoId, m])
      );
      for (const item of payload.montos) {
        const prev = map.get(item.claveIngresoId);
        map.set(item.claveIngresoId, {
          claveIngresoId: item.claveIngresoId,
          clave: prev?.clave,
          descripcion: prev?.descripcion,
          monto: item.monto,
        });
      }
      const next = Array.from(map.values());
      const response = mockMontosClaveIngresoResponseFromFlat(next, sedeId);
      const key = `${STORAGE_PREFIX}claves_ingreso_montos${sedeId ? `_${sedeId}` : ''}`;
      localStorage.setItem(key, JSON.stringify(response));
      return parseClavesIngresoMontosResponse(response);
    }

    const data = await makeRequest<unknown>(
      'PUT',
      CLAVES_INGRESO_MONTOS_ENDPOINT,
      payload
    );
    const parsed = parseClavesIngresoMontosResponse(data);
    if (parsed.montos.length > 0) return parsed;
    return this.getClavesIngresoMontos(sedeId);
  },

  /** GET /nomina-coaches/montos — nómina individual por coach y sede. */
  async getNominaCoachesMontos(sedeId?: string): Promise<NominaCoachesMontosResponse> {
    const params = new URLSearchParams();
    if (sedeId) params.set('sedeId', sedeId);
    const qs = params.toString();
    const endpoint = qs
      ? `${NOMINA_COACHES_MONTOS_ENDPOINT}?${qs}`
      : NOMINA_COACHES_MONTOS_ENDPOINT;

    if (CONFIG.modoMock) {
      const key = `${STORAGE_PREFIX}nomina_coaches_montos${sedeId ? `_${sedeId}` : ''}`;
      const stored = localStorage.getItem(key);
      if (stored) {
        return parseNominaCoachesMontosResponse(JSON.parse(stored));
      }
      const coachesRaw = await makeRequest<unknown>(
        'GET',
        `${USUARIOS_COACHES_ENDPOINT}?activo=true${sedeId ? `&sedeId=${encodeURIComponent(sedeId)}` : ''}`
      );
      const coaches = parseUsuariosCoachesResponse(coachesRaw);
      return {
        sedeId: sedeId || '',
        montos: coaches.map((c) => ({
          entrenadorId: c.id,
          nombre: c.nombre,
          email: c.email,
          activo: c.activo,
          sedeAsignadaId: c.sedeId,
          sedeAsignadaNombre: c.sedeNombre ?? null,
          monto: null,
          notas: null,
          configuradoPor: null,
          updatedAt: null,
          enCatalogo: false,
        })),
        catalogo: [],
        disponibles: coaches.map((c) => ({
          entrenadorId: c.id,
          nombre: c.nombre,
          email: c.email,
          sedeAsignadaId: c.sedeId,
          sedeAsignadaNombre: c.sedeNombre ?? null,
        })),
      };
    }

    const data = await makeRequest<unknown>('GET', endpoint);
    return parseNominaCoachesMontosResponse(data);
  },

  /** PUT /nomina-coaches/montos — upsert nóminas por coach y sede. */
  async updateNominaCoachesMontos(
    montos: Array<{
      entrenadorId: string;
      sueldo?: number;
      sueldoExtra?: number;
      viaticos?: number;
      monto?: number;
      nombre?: string;
      notas?: string | null;
    }>,
    sedeId?: string
  ): Promise<NominaCoachesMontosResponse> {
    const payload = buildUpsertNominaCoachesMontosPayload(montos, sedeId);

    if (CONFIG.modoMock) {
      const actuales = await this.getNominaCoachesMontos(sedeId);
      const map = new Map<string, NominaCoachMonto>(
        actuales.catalogo.map((m) => [m.entrenadorId, m])
      );
      for (const item of payload.montos) {
        const prev =
          map.get(item.entrenadorId) ||
          actuales.disponibles.find((d) => d.entrenadorId === item.entrenadorId);
        if (!prev) continue;
        map.set(item.entrenadorId, {
          entrenadorId: item.entrenadorId,
          nombre: 'nombre' in prev && prev.nombre ? prev.nombre : '',
          email: 'email' in prev && prev.email ? prev.email : '',
          activo: true,
          sedeAsignadaId: prev.sedeAsignadaId,
          sedeAsignadaNombre: prev.sedeAsignadaNombre,
          monto: item.monto,
          sueldo: item.sueldo,
          sueldoExtra: item.sueldoExtra,
          viaticos: item.viaticos,
          notas: item.notas ?? null,
          configuradoPor: null,
          updatedAt: new Date().toISOString(),
          enCatalogo: true,
        });
      }
      const catalogo = Array.from(map.values()).sort((a, b) =>
        a.nombre.localeCompare(b.nombre, 'es')
      );
      const enCat = new Set(catalogo.map((c) => c.entrenadorId));
      const response: NominaCoachesMontosResponse = {
        sedeId: sedeId || actuales.sedeId,
        montos: catalogo,
        catalogo,
        disponibles: actuales.disponibles.filter((d) => !enCat.has(d.entrenadorId)),
      };
      const key = `${STORAGE_PREFIX}nomina_coaches_montos${sedeId ? `_${sedeId}` : ''}`;
      localStorage.setItem(key, JSON.stringify(response));
      return response;
    }

    const data = await makeRequest<unknown>('PUT', NOMINA_COACHES_MONTOS_ENDPOINT, payload);
    return parseNominaCoachesMontosResponse(data);
  },

  /** DELETE /nomina-coaches/montos/:entrenadorId */
  async deleteNominaCoachMonto(
    entrenadorId: string,
    sedeId?: string
  ): Promise<NominaCoachesMontosResponse> {
    const params = new URLSearchParams();
    if (sedeId) params.set('sedeId', sedeId);
    const qs = params.toString();
    const endpoint = `${NOMINA_COACHES_MONTOS_ENDPOINT}/${encodeURIComponent(entrenadorId)}${
      qs ? `?${qs}` : ''
    }`;
    const data = await makeRequest<unknown>('DELETE', endpoint);
    return parseNominaCoachesMontosResponse(data);
  },

  /** POST /nomina-coaches/registrar — alta de coach + rubros de nómina en la sede. */
  async registrarCoachNomina(
    payload: RegistrarCoachNominaPayload
  ): Promise<RegistrarCoachNominaResponse> {
    const sueldo = Math.max(0, Number(payload.sueldo) || 0);
    const sueldoExtra = Math.max(0, Number(payload.sueldoExtra) || 0);
    const viaticos = Math.max(0, Number(payload.viaticos) || 0);
    const monto =
      Math.round(
        ((payload.monto != null && !(sueldo || sueldoExtra || viaticos)
          ? Number(payload.monto) || 0
          : sueldo + sueldoExtra + viaticos) *
          100)
      ) / 100;
    const body = {
      nombre: payload.nombre.trim(),
      email: payload.email.trim().toLowerCase(),
      sueldo,
      sueldoExtra,
      viaticos,
      monto,
      ...(payload.sedeId ? { sedeId: payload.sedeId } : {}),
      ...(payload.password?.trim() ? { password: payload.password.trim() } : {}),
      ...(payload.notas != null && String(payload.notas).trim()
        ? { notas: String(payload.notas).trim() }
        : {}),
    };
    if (!body.nombre) throw new Error('El nombre es obligatorio.');
    if (!body.email) throw new Error('El correo es obligatorio.');
    if (!(body.monto > 0)) throw new Error('El sueldo total debe ser mayor a 0.');
    const data = await makeRequest<unknown>('POST', NOMINA_COACHES_REGISTRAR_ENDPOINT, body);
    return parseRegistrarCoachNominaResponse(data);
  },

  /** GET /nomina-admin/montos */
  async getNominaAdminMontos(sedeId?: string): Promise<NominaAdminMontosResponse> {
    const params = new URLSearchParams();
    if (sedeId) params.set('sedeId', sedeId);
    const qs = params.toString();
    const endpoint = qs
      ? `${NOMINA_ADMIN_MONTOS_ENDPOINT}?${qs}`
      : NOMINA_ADMIN_MONTOS_ENDPOINT;
    if (CONFIG.modoMock) {
      const key = `${STORAGE_PREFIX}nomina_admin_montos${sedeId ? `_${sedeId}` : ''}`;
      const stored = localStorage.getItem(key);
      if (stored) return parseNominaAdminMontosResponse(JSON.parse(stored));
      return { sedeId: sedeId || '', catalogo: [], disponibles: [] };
    }
    const data = await makeRequest<unknown>('GET', endpoint);
    return parseNominaAdminMontosResponse(data);
  },

  /** PUT /nomina-admin/montos */
  async updateNominaAdminMontos(
    montos: Array<{
      id?: string;
      usuarioId?: string | null;
      nombre: string;
      monto: number;
      notas?: string | null;
    }>,
    sedeId?: string
  ): Promise<NominaAdminMontosResponse> {
    const payload = buildUpsertNominaAdminMontosPayload(montos, sedeId);
    if (CONFIG.modoMock) {
      const actuales = await this.getNominaAdminMontos(sedeId);
      const map = new Map<string, NominaAdminMonto>(
        actuales.catalogo.map((m) => [m.id, m])
      );
      for (const item of payload.montos) {
        if (item.id && map.has(item.id)) {
          const prev = map.get(item.id)!;
          map.set(item.id, {
            ...prev,
            nombre: item.nombre,
            usuarioId: item.usuarioId ?? null,
            monto: item.monto,
            notas: item.notas ?? null,
            updatedAt: new Date().toISOString(),
          });
        } else {
          const id = `mock-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          map.set(id, {
            id,
            usuarioId: item.usuarioId ?? null,
            nombre: item.nombre,
            email: null,
            rol: null,
            monto: item.monto,
            notas: item.notas ?? null,
            configuradoPor: null,
            updatedAt: new Date().toISOString(),
          });
        }
      }
      const catalogo = Array.from(map.values()).sort((a, b) =>
        a.nombre.localeCompare(b.nombre, 'es')
      );
      const response: NominaAdminMontosResponse = {
        sedeId: sedeId || actuales.sedeId,
        catalogo,
        disponibles: actuales.disponibles.filter(
          (d) => !catalogo.some((c) => c.usuarioId === d.usuarioId)
        ),
      };
      const key = `${STORAGE_PREFIX}nomina_admin_montos${sedeId ? `_${sedeId}` : ''}`;
      localStorage.setItem(key, JSON.stringify(response));
      return response;
    }
    const data = await makeRequest<unknown>('PUT', NOMINA_ADMIN_MONTOS_ENDPOINT, payload);
    return parseNominaAdminMontosResponse(data);
  },

  /** DELETE /nomina-admin/montos/:id */
  async deleteNominaAdminMonto(
    id: string,
    sedeId?: string
  ): Promise<NominaAdminMontosResponse> {
    const params = new URLSearchParams();
    if (sedeId) params.set('sedeId', sedeId);
    const qs = params.toString();
    const endpoint = `${NOMINA_ADMIN_MONTOS_ENDPOINT}/${encodeURIComponent(id)}${
      qs ? `?${qs}` : ''
    }`;
    const data = await makeRequest<unknown>('DELETE', endpoint);
    return parseNominaAdminMontosResponse(data);
  },

  /** GET /descuentos/tipos?sedeId= — tipos de descuento activos de la sede. */
  async getTiposDescuento(sedeId?: string, incluirInactivos = false): Promise<TipoDescuento[]> {
    const params = new URLSearchParams();
    if (sedeId) params.set('sedeId', sedeId);
    if (incluirInactivos) params.set('incluirInactivos', '1');
    const qs = params.toString() ? `?${params.toString()}` : '';
    const endpoint = `${DESCUENTOS_TIPOS_ENDPOINT}${qs}`;
    if (CONFIG.modoMock) {
      return makeRequest<TipoDescuento[]>('GET', endpoint);
    }
    const data = await makeRequest<unknown>('GET', endpoint);
    return parseTiposDescuentoResponse(data);
  },

  /** POST /descuentos/tipos — crear tipo de descuento de academia. */
  async createTipoDescuento(payload: {
    codigo: string;
    descripcion: string;
    sedeId?: string;
  }): Promise<TipoDescuento> {
    const body = {
      codigo: payload.codigo.trim().toUpperCase(),
      descripcion: payload.descripcion.trim(),
      ...(payload.sedeId ? { sedeId: payload.sedeId } : {}),
    };
    const data = await makeRequest<unknown>('POST', DESCUENTOS_TIPOS_ENDPOINT, body);
    const parsed = parseTiposDescuentoResponse(
      Array.isArray(data) ? data : [(data as { data?: unknown })?.data ?? data]
    );
    return (
      parsed[0] ?? {
        id: String((data as { id?: string })?.id ?? ''),
        codigo: body.codigo,
        descripcion: body.descripcion,
        activo: true,
      }
    );
  },

  /** PATCH /descuentos/tipos/{id} — actualizar tipo de descuento de academia. */
  async updateTipoDescuento(
    id: string,
    payload: { codigo?: string; descripcion?: string; activo?: boolean }
  ): Promise<TipoDescuento> {
    const body: Record<string, unknown> = {};
    if (payload.codigo !== undefined) body.codigo = payload.codigo.trim().toUpperCase();
    if (payload.descripcion !== undefined) body.descripcion = payload.descripcion.trim();
    if (payload.activo !== undefined) body.activo = payload.activo;
    const data = await makeRequest<unknown>(
      'PATCH',
      `${DESCUENTOS_TIPOS_ENDPOINT}/${encodeURIComponent(id)}`,
      body
    );
    const parsed = parseTiposDescuentoResponse(
      Array.isArray(data) ? data : [(data as { data?: unknown })?.data ?? data]
    );
    return (
      parsed[0] ?? {
        id,
        codigo: String(body.codigo ?? ''),
        descripcion: String(body.descripcion ?? ''),
        activo: body.activo !== false,
      }
    );
  },

  /** DELETE /descuentos/tipos/{id} — baja lógica de tipo de descuento de academia. */
  async deleteTipoDescuento(id: string): Promise<void> {
    await makeRequest<unknown>(
      'DELETE',
      `${DESCUENTOS_TIPOS_ENDPOINT}/${encodeURIComponent(id)}`
    );
  },

  /** GET /descuentos/montos — montos predefinidos de descuento por sede. */
  async getDescuentosMontos(sedeId?: string): Promise<MontosDescuentoInforme> {
    const params = new URLSearchParams();
    if (sedeId) params.set('sedeId', sedeId);
    const qs = params.toString();
    const endpoint = qs ? `${DESCUENTOS_MONTOS_ENDPOINT}?${qs}` : DESCUENTOS_MONTOS_ENDPOINT;

    if (CONFIG.modoMock) {
      const key = `${STORAGE_PREFIX}descuentos_montos${sedeId ? `_${sedeId}` : ''}`;
      const stored = localStorage.getItem(key);
      if (stored) {
        return parseDescuentosMontosResponse(JSON.parse(stored));
      }
      return mockMontosDescuentoResponse(sedeId);
    }

    const data = await makeRequest<unknown>('GET', endpoint);
    return parseDescuentosMontosResponse(data);
  },

  /** PUT /descuentos/montos — upsert montos de descuento por sede. */
  async updateDescuentosMontos(
    montos: DescuentoMontoInput[],
    sedeId?: string
  ): Promise<MontosDescuentoInforme> {
    const payload = buildDescuentosMontosUpdatePayload(montos, sedeId);

    if (CONFIG.modoMock) {
      const actuales = await this.getDescuentosMontos(sedeId);
      const map = new Map<string, DescuentoMonto>(
        actuales.montos.map((m): [string, DescuentoMonto] => [m.tipoDescuentoId, m])
      );
      for (const item of payload.montos) {
        const prev = map.get(item.tipoDescuentoId);
        map.set(item.tipoDescuentoId, {
          tipoDescuentoId: item.tipoDescuentoId,
          codigo: prev?.codigo,
          descripcion: prev?.descripcion,
          modoDescuento: item.modoDescuento,
          monto: item.monto,
        });
      }
      const next = Array.from(map.values());
      const response = mockMontosDescuentoResponseFromFlat(next, sedeId);
      const key = `${STORAGE_PREFIX}descuentos_montos${sedeId ? `_${sedeId}` : ''}`;
      localStorage.setItem(key, JSON.stringify(response));
      return parseDescuentosMontosResponse(response);
    }

    const data = await makeRequest<unknown>('PUT', DESCUENTOS_MONTOS_ENDPOINT, payload);
    const parsed = parseDescuentosMontosResponse(data);
    if (parsed.montos.length > 0) return parsed;
    return this.getDescuentosMontos(sedeId);
  },

  /** GET /torneos/tipos — catálogo de tipos de torneo activos. */
  async getTiposTorneo(sedeId?: string): Promise<TipoTorneoCatalogo[]> {
    const qs = sedeId ? `?sedeId=${encodeURIComponent(sedeId)}` : '';
    if (CONFIG.modoMock) {
      return makeRequest<TipoTorneoCatalogo[]>('GET', `${TORNEOS_TIPOS_ENDPOINT}${qs}`);
    }
    const data = await makeRequest<unknown>('GET', `${TORNEOS_TIPOS_ENDPOINT}${qs}`);
    return parseTiposTorneoResponse(data);
  },

  /** PATCH /torneos/tipos/{id} — editar código o descripción de un tipo de torneo. */
  async updateTipoTorneo(
    id: string,
    payload: { codigo?: string; descripcion?: string; activo?: boolean }
  ): Promise<void> {
    const body: Record<string, unknown> = {};
    if (payload.codigo !== undefined) body.codigo = payload.codigo.trim().toUpperCase();
    if (payload.descripcion !== undefined) body.descripcion = payload.descripcion.trim();
    if (payload.activo !== undefined) body.activo = payload.activo;
    await makeRequest<unknown>('PATCH', `${TORNEOS_TIPOS_ENDPOINT}/${encodeURIComponent(id)}`, body);
  },

  /** DELETE /torneos/tipos/{id} — baja lógica de un tipo de torneo. */
  async deleteTipoTorneo(id: string): Promise<void> {
    await makeRequest<unknown>('DELETE', `${TORNEOS_TIPOS_ENDPOINT}/${encodeURIComponent(id)}`);
  },

  /** GET /torneos/montos — montos predefinidos por tipo de torneo y sede. */
  async getTorneosMontos(sedeId?: string): Promise<MontosTorneoInforme> {
    const params = new URLSearchParams();
    if (sedeId) params.set('sedeId', sedeId);
    const qs = params.toString();
    const endpoint = qs ? `${TORNEOS_MONTOS_ENDPOINT}?${qs}` : TORNEOS_MONTOS_ENDPOINT;

    if (CONFIG.modoMock) {
      const key = `${STORAGE_PREFIX}torneos_montos${sedeId ? `_${sedeId}` : ''}`;
      const stored = localStorage.getItem(key);
      if (stored) {
        return parseTorneosMontosResponse(JSON.parse(stored));
      }
      return mockMontosTorneoResponse(sedeId);
    }

    const data = await makeRequest<unknown>('GET', endpoint);
    return parseTorneosMontosResponse(data);
  },

  /** PUT /torneos/montos — upsert montos por tipo de torneo y sede. */
  async updateTorneosMontos(
    montos: Array<{ tipoTorneoId: string; monto: number }>,
    sedeId?: string
  ): Promise<MontosTorneoInforme> {
    const payload = buildTorneosMontosUpdatePayload(montos, sedeId);

    if (CONFIG.modoMock) {
      const actuales = await this.getTorneosMontos(sedeId);
      const map = new Map<string, TorneoMonto>(
        actuales.montos.map((m): [string, TorneoMonto] => [m.tipoTorneoId, m])
      );
      for (const item of payload.montos) {
        const prev = map.get(item.tipoTorneoId);
        map.set(item.tipoTorneoId, {
          tipoTorneoId: item.tipoTorneoId,
          codigo: prev?.codigo,
          descripcion: prev?.descripcion,
          categoria: prev?.categoria ?? 'TORNEO',
          tipoPago: prev?.tipoPago,
          monto: item.monto,
        });
      }
      const next = Array.from(map.values());
      const response = mockMontosTorneoResponseFromFlat(next, sedeId);
      const key = `${STORAGE_PREFIX}torneos_montos${sedeId ? `_${sedeId}` : ''}`;
      localStorage.setItem(key, JSON.stringify(response));
      return parseTorneosMontosResponse(response);
    }

    const data = await makeRequest<unknown>('PUT', TORNEOS_MONTOS_ENDPOINT, payload);
    const parsed = parseTorneosMontosResponse(data);
    if (parsed.montos.length > 0) return parsed;
    return this.getTorneosMontos(sedeId);
  },

  /** GET /descuentos-torneos/claves — claves de ingreso de torneos activas. */
  async getClavesDescuentoTorneo(
    incluirInactivos = false,
    sedeId?: string
  ): Promise<ClaveIngresoTorneo[]> {
    const params = new URLSearchParams();
    if (incluirInactivos) params.set('incluirInactivos', '1');
    if (sedeId) params.set('sedeId', sedeId);
    const qs = params.toString() ? `?${params.toString()}` : '';
    if (CONFIG.modoMock) {
      const data = await makeRequest<unknown>('GET', `${DESCUENTOS_TORNEOS_CLAVES_ENDPOINT}${qs}`);
      const parsed = parseClavesDescuentoTorneoResponse(data);
      return parsed.length > 0 ? parsed : mockClavesDescuentoTorneoIniciales();
    }
    const data = await makeRequest<unknown>('GET', `${DESCUENTOS_TORNEOS_CLAVES_ENDPOINT}${qs}`);
    return parseClavesDescuentoTorneoResponse(data);
  },

  /** POST /descuentos-torneos/claves — crear clave/tipo de descuento de torneo. */
  async createClaveDescuentoTorneo(payload: {
    clave: string;
    descripcion: string;
    categoria: string;
    sedeId?: string;
  }): Promise<ClaveIngresoTorneo> {
    const body = {
      clave: payload.clave.trim().toUpperCase(),
      descripcion: payload.descripcion.trim(),
      categoria: payload.categoria,
      ...(payload.sedeId ? { sedeId: payload.sedeId } : {}),
    };
    const data = await makeRequest<unknown>('POST', DESCUENTOS_TORNEOS_CLAVES_ENDPOINT, body);
    const parsed = parseClavesDescuentoTorneoResponse(
      Array.isArray(data) ? data : [(data as { data?: unknown })?.data ?? data]
    );
    return (
      parsed[0] ?? {
        id: String((data as { id?: string })?.id ?? ''),
        clave: body.clave,
        descripcion: body.descripcion,
        activo: true,
      }
    );
  },

  /** PATCH /descuentos-torneos/claves/{id} — actualizar clave de descuento de torneo. */
  async updateClaveDescuentoTorneo(
    id: string,
    payload: { clave?: string; descripcion?: string; categoria?: string; activo?: boolean }
  ): Promise<ClaveIngresoTorneo> {
    const body: Record<string, unknown> = {};
    if (payload.clave !== undefined) body.clave = payload.clave.trim().toUpperCase();
    if (payload.descripcion !== undefined) body.descripcion = payload.descripcion.trim();
    if (payload.categoria !== undefined) body.categoria = payload.categoria;
    if (payload.activo !== undefined) body.activo = payload.activo;
    const data = await makeRequest<unknown>(
      'PATCH',
      `${DESCUENTOS_TORNEOS_CLAVES_ENDPOINT}/${encodeURIComponent(id)}`,
      body
    );
    const parsed = parseClavesDescuentoTorneoResponse(
      Array.isArray(data) ? data : [(data as { data?: unknown })?.data ?? data]
    );
    return (
      parsed[0] ?? {
        id,
        clave: String(body.clave ?? ''),
        descripcion: String(body.descripcion ?? ''),
        activo: body.activo !== false,
      }
    );
  },

  /** DELETE /descuentos-torneos/claves/{id} — baja lógica de clave de descuento de torneo. */
  async deleteClaveDescuentoTorneo(id: string): Promise<void> {
    await makeRequest<unknown>(
      'DELETE',
      `${DESCUENTOS_TORNEOS_CLAVES_ENDPOINT}/${encodeURIComponent(id)}`
    );
  },

  /** GET /descuentos-torneos/montos — descuentos predefinidos por clave de ingreso y sede. */
  async getTorneosDescuentosMontos(sedeId?: string): Promise<MontosTorneoDescuentoInforme> {
    const qs = sedeId ? `sedeId=${encodeURIComponent(sedeId)}` : '';
    const endpoint = qs
      ? `${DESCUENTOS_TORNEOS_MONTOS_ENDPOINT}?${qs}`
      : DESCUENTOS_TORNEOS_MONTOS_ENDPOINT;

    if (CONFIG.modoMock) {
      const data = await makeRequest<unknown>('GET', endpoint);
      const parsed = parseTorneosDescuentosMontosResponse(data);
      if (parsed.montos.length > 0) return parsed;
      return mockMontosTorneoDescuentoResponse(sedeId);
    }

    const data = await makeRequest<unknown>('GET', endpoint);
    return parseTorneosDescuentosMontosResponse(data);
  },

  /** PUT /descuentos-torneos/montos — upsert descuentos de torneo por clave de ingreso. */
  async updateTorneosDescuentosMontos(
    montos: TorneoDescuentoMontoInput[],
    sedeId?: string
  ): Promise<MontosTorneoDescuentoInforme> {
    const payload = buildTorneosDescuentosMontosUpdatePayload(montos, sedeId);

    if (CONFIG.modoMock) {
      const data = await makeRequest<unknown>(
        'PUT',
        DESCUENTOS_TORNEOS_MONTOS_ENDPOINT,
        payload
      );
      const parsed = parseTorneosDescuentosMontosResponse(data);
      if (parsed.montos.length > 0) return parsed;
      return this.getTorneosDescuentosMontos(sedeId);
    }

    const data = await makeRequest<unknown>('PUT', DESCUENTOS_TORNEOS_MONTOS_ENDPOINT, payload);
    const parsed = parseTorneosDescuentosMontosResponse(data);
    if (parsed.montos.length > 0) return parsed;
    return this.getTorneosDescuentosMontos(sedeId);
  },

  /**
   * GET /usuarios/coaches — listar coaches (rol ENTRENADOR).
   * Accesible a cualquier usuario autenticado. Por defecto solo activos.
   */
  async getClavesEgreso(activo?: boolean): Promise<ApiClaveCatalogo[]> {
    const qs = activo !== undefined ? `?activo=${activo}` : '';
    const data = await makeRequest<unknown>('GET', `/claves-egreso${qs}`);
    const list = coerceClaveEgresoList(data) ?? [];
    syncClavesEgresoExtraDesdeApi(list);
    return list.map((c) => ({
      id: c.id ?? `clave-egr-${c.clave.toLowerCase()}`,
      clave: c.clave.trim().toUpperCase(),
      descripcion: c.descripcion?.trim() || c.clave.trim().toUpperCase(),
      activo: c.activo !== false,
      bajaRegistro: parseBajaRegistro(c.bajaRegistro),
    }));
  },

  /** POST /claves-ingreso — crear clave (queda en academia, torneo y CV). */
  async createClaveIngreso(payload: CreateClavePayload): Promise<ApiClaveCatalogo> {
    const body: CreateClavePayload = {
      ...payload,
      clave: payload.clave.trim().toUpperCase(),
      descripcion: payload.descripcion.trim(),
    };
    const raw = await makeRequest<unknown>('POST', '/claves-ingreso', body);
    const fromApi = coerceClaveIngresoItem(raw);
    const item: ApiClaveCatalogo = {
      id: fromApi?.id ?? `clave-ing-${Date.now()}`,
      clave: fromApi?.clave?.trim().toUpperCase() || body.clave,
      descripcion: fromApi?.descripcion?.trim() || body.descripcion || body.clave,
      activo: fromApi?.activo !== false,
      categoria: body.categoria,
      ambito: fromApi?.ambito ?? body.ambito ?? 'AMBOS',
      montoSugerido: fromApi?.montoSugerido,
      clasificacionId: fromApi?.clasificacionId ?? body.clasificacionId,
      clasificacionNombre: fromApi?.clasificacionNombre,
    };
    registrarClaveIngresoExtra({
      clave: item.clave,
      descripcion: item.descripcion,
      id: item.id,
      montoSugerido: item.montoSugerido,
      ambito: item.ambito,
      clasificacionId: item.clasificacionId,
      clasificacionNombre: item.clasificacionNombre,
    });
    try {
      await catalogosFinancierosService.getClavesIngreso(true, payload.sedeId);
    } catch {
      /* ya quedó en memoria vía registrarClaveIngresoExtra */
    }
    return item;
  },

  /** PATCH /claves-ingreso/{id} — editar nombre, ámbito o clave. */
  async updateClaveIngreso(
    id: string,
    payload: {
      descripcion?: string;
      ambito?: 'ACADEMIA' | 'TORNEO' | 'AMBOS';
      clave?: string;
      activo?: boolean;
      clasificacionId?: string;
    }
  ): Promise<void> {
    const body: Record<string, unknown> = {};
    if (payload.descripcion !== undefined) body.descripcion = payload.descripcion.trim();
    if (payload.ambito !== undefined) body.ambito = payload.ambito;
    if (payload.clave !== undefined) body.clave = payload.clave.trim().toUpperCase();
    if (payload.activo !== undefined) body.activo = payload.activo;
    if (payload.clasificacionId !== undefined) body.clasificacionId = payload.clasificacionId;
    await makeRequest<unknown>('PATCH', `/claves-ingreso/${encodeURIComponent(id)}`, body);
  },

  /** DELETE /claves-ingreso/{id} — baja lógica del concepto. */
  async deleteClaveIngreso(id: string): Promise<void> {
    await makeRequest<unknown>('DELETE', `/claves-ingreso/${encodeURIComponent(id)}`);
  },

  /** POST /claves-egreso — crear clave de egreso (queda disponible en academia, torneo y CV). */
  async createClaveEgreso(payload: CreateClavePayload): Promise<ApiClaveCatalogo> {
    const body: CreateClavePayload = {
      ...payload,
      clave: payload.clave.trim().toUpperCase(),
      descripcion: payload.descripcion.trim(),
    };
    const raw = await makeRequest<unknown>('POST', '/claves-egreso', body);
    const fromApi = coerceClaveEgresoItem(raw);
    const item: ApiClaveCatalogo = {
      id: fromApi?.id ?? `clave-egr-${Date.now()}`,
      clave: fromApi?.clave?.trim().toUpperCase() || body.clave,
      descripcion: fromApi?.descripcion?.trim() || body.descripcion || body.clave,
      activo: fromApi?.activo !== false,
      categoria: body.categoria,
    };
    registrarClaveEgresoExtra(item);
    try {
      await catalogosFinancierosService.getClavesEgreso(true);
    } catch {
      /* ya quedó en memoria vía registrarClaveEgresoExtra */
    }
    return item;
  },
};
