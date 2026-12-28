/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ApiService — dominio: portal
 */

import {
  makeRequest,
} from '../client';

import type {
  ResumenAdeudosAlumno,
} from '../../utils/adeudosAlumno';

import {
  mockAdeudosPortal,
  mockFaltasPortal,
  mockHijosPortalDemo,
  parseHijosPortal,
  parseResumenFaltasPortal,
  type HijoPortal,
  type ResumenFaltasPortal,
} from '../portalPadresMappers';

export const portalService = {

  async getMisHijosPortal(): Promise<HijoPortal[]> {
    try {
      const raw = await makeRequest<unknown>('GET', '/portal/mis-hijos');
      const hijos = parseHijosPortal(raw);
      return hijos.length ? hijos : mockHijosPortalDemo();
    } catch {
      return mockHijosPortalDemo();
    }
  },

  /** GET /portal/hijos/{id}/adeudos — estado de cuenta del hijo (scoped). */
  async getAdeudosHijoPortal(hijoId: string): Promise<ResumenAdeudosAlumno> {
    try {
      return await makeRequest<ResumenAdeudosAlumno>(
        'GET',
        `/portal/hijos/${encodeURIComponent(hijoId)}/adeudos`
      );
    } catch {
      return mockAdeudosPortal(hijoId);
    }
  },

  /** GET /portal/hijos/{id}/faltas?mes=YYYY-MM */
  async getFaltasHijoPortal(hijoId: string, mes: string): Promise<ResumenFaltasPortal> {
    try {
      const raw = await makeRequest<unknown>(
        'GET',
        `/portal/hijos/${encodeURIComponent(hijoId)}/faltas?mes=${encodeURIComponent(mes)}`
      );
      return parseResumenFaltasPortal(raw, hijoId, mes);
    } catch {
      return mockFaltasPortal(hijoId, mes);
    }
  },

  /**
   * GET /api/v1/alumnos/:alumnoId/justificaciones-adeudo
   */
};
