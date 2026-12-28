/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Punto de entrada del cliente API. La implementación vive en `api/client.ts`
 * (HTTP + mock) y `api/services/*` (métodos por dominio).
 */

export {
  makeRequest,
  getApiConfig,
  setApiConfig,
  getApiLogs,
  clearApiLogs,
  subscribeToLogs,
} from './api/client';

export type {
  HealthStatus,
  ApiClaveCatalogo,
  MovimientosCategorias,
  VentasQueryParams,
  CajaFinalQueryParams,
  CorteDiarioQueryParams,
  RegistrarMovimientoResult,
  RegistrarRegistroFinancieroResult,
  RegistrarGastoCursoResult,
} from './api/client';

export { ApiService } from './api/services';
