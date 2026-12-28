/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ApiService — dominio: misc
 */

import {
  CONFIG,
  makeRequest,
  HealthStatus,
  MovimientosCategorias,
} from '../client';

export const miscService = {

  async checkHealth(): Promise<HealthStatus> {
    if (CONFIG.modoMock) {
      return { status: 'success', timestamp: new Date().toISOString(), environment: 'mock' };
    }
    return makeRequest<HealthStatus>('GET', '/health');
  },
  async getMovimientosCategorias(): Promise<MovimientosCategorias> {
    return makeRequest<MovimientosCategorias>('GET', '/movimientos/categorias');
  },
};
