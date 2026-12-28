/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ApiService — dominio: egresos
 */

import {
  CONFIG,
  makeRequest,
  VentasQueryParams,
} from '../client';

import {
  CLAVES_EGRESO_CORPORATIVO,
} from '../../constants/pagos';

import {
  RegistroFinanciero,
  Sede,
} from '../../types';

import {
  ApiEgresoCorporativoItem,
  ApiEgresosCorporativosResumen,
  CLAVES_EGRESO_CORPORATIVO_API,
  ClaveCorporativaCatalogo,
  EgresosCorporativosResumenInforme,
  mapApiEgresoCorporativoItemToRegistro,
  mapApiEgresoCorporativoToRegistro,
  mapRegistroToEgresoCorporativoPayload,
  parseClavesCorporativasResponse,
  parseEgresosCorporativosResumen,
} from '../egresosCorporativosMappers';

import {
  ApiMovimiento,
  mesToDateRange,
} from '../mappers';

export const egresosService = {

  async getEgresosCorporativosClaves(): Promise<ClaveCorporativaCatalogo[]> {
    if (CONFIG.modoMock) {
      return parseClavesCorporativasResponse({
        claves: CLAVES_EGRESO_CORPORATIVO.map((c) => c.clave),
      });
    }
    const data = await makeRequest<unknown>('GET', '/egresos-corporativos/claves');
    return parseClavesCorporativasResponse(data);
  },

  /** GET /egresos-corporativos */
  async getEgresosCorporativos(
    sedeId?: string,
    mes?: string,
    rango?: { fechaDesde: string; fechaHasta: string }
  ): Promise<RegistroFinanciero[]> {
    if (CONFIG.modoMock) {
      const params = new URLSearchParams();
      if (sedeId) params.set('sedeId', sedeId);
      if (mes) params.set('mes', mes);
      if (rango?.fechaDesde) params.set('fechaDesde', rango.fechaDesde);
      if (rango?.fechaHasta) params.set('fechaHasta', rango.fechaHasta);
      const query = params.toString();
      const endpoint = query ? `/egresos-corporativos?${query}` : '/egresos-corporativos';
      return makeRequest<RegistroFinanciero[]>('GET', endpoint);
    }

    const params = new URLSearchParams();
    if (sedeId) params.set('sedeId', sedeId);
    if (rango) {
      params.set('fechaDesde', rango.fechaDesde);
      params.set('fechaHasta', rango.fechaHasta);
    } else if (mes) {
      const { fechaDesde, fechaHasta } = mesToDateRange(mes);
      params.set('fechaDesde', fechaDesde);
      params.set('fechaHasta', fechaHasta);
    }
    const query = params.toString();
    const data = await makeRequest<ApiEgresoCorporativoItem[]>(
      'GET',
      query ? `/egresos-corporativos?${query}` : '/egresos-corporativos'
    );
    return (data ?? [])
      .map(mapApiEgresoCorporativoItemToRegistro)
      .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
  },

  /** GET /egresos-corporativos/resumen */
  async getEgresosCorporativosResumen(
    params?: VentasQueryParams
  ): Promise<EgresosCorporativosResumenInforme> {
    const qs = new URLSearchParams();
    if (params?.sedeId) qs.set('sedeId', params.sedeId);
    if (params?.fechaDesde) qs.set('fechaDesde', params.fechaDesde);
    if (params?.fechaHasta) qs.set('fechaHasta', params.fechaHasta);
    const query = qs.toString();
    const endpoint = query
      ? `/egresos-corporativos/resumen?${query}`
      : '/egresos-corporativos/resumen';

    if (CONFIG.modoMock) {
      const raw = await makeRequest<ApiEgresosCorporativosResumen>('GET', endpoint);
      return parseEgresosCorporativosResumen({
        periodo: {
          desde: params?.fechaDesde || '',
          hasta: params?.fechaHasta || '',
        },
        clavesPermitidas: [...CLAVES_EGRESO_CORPORATIVO_API],
        sedes: params?.sedeId
          ? [
              {
                sedeId: params.sedeId,
                sedeNombre: 'Sede',
                total: raw.total,
                transacciones: raw.transacciones,
                porClave: raw.porClave,
              },
            ]
          : [],
        totales: raw,
      });
    }

    const data = await makeRequest<unknown>('GET', endpoint);
    return parseEgresosCorporativosResumen(data);
  },

  /** POST /egresos-corporativos */
  async registrarEgresoCorporativo(
    registro: Omit<RegistroFinanciero, 'id' | 'creadoEn'>
  ): Promise<RegistroFinanciero> {
    if (CONFIG.modoMock) {
      return makeRequest<RegistroFinanciero>('POST', '/egresos-corporativos', {
        ...registro,
        seccion: 'gasto_corporativo',
      });
    }
    const payload = mapRegistroToEgresoCorporativoPayload(registro);
    const data = await makeRequest<ApiMovimiento>('POST', '/egresos-corporativos', payload);
    return mapApiEgresoCorporativoToRegistro(data);
  },

  /** GET /torneos/buscar?q= — OpenAPI Torneos */
};
