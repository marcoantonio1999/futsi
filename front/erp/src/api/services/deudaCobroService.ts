/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { makeRequest } from '../client';
import {
  parseDeudaCobro,
  parseDeudaCobroList,
  type DeudaCobro,
  type OrigenDeudaCobro,
} from '../deudaCobroMappers';

export type CrearDeudaCobroPayload = {
  origen: OrigenDeudaCobro;
  sedeId?: string;
  montoBruto: number;
  conceptoTexto: string;
  montoDescuento?: number;
  motivoDescuento?: string;
  tipoDescuentoId?: string;
  fecha?: string;
  alumnoId?: string;
  mesAplicado?: string;
  conceptoAcademia?: string;
  inscripcionId?: string;
  cursoVeranoId?: string;
  conceptoCursoVerano?: string;
  semana?: string | null;
  cantidad?: number;
  fechaInicio?: string | null;
  equipoTorneoId?: string;
};

export const deudaCobroService = {
  async crear(payload: CrearDeudaCobroPayload): Promise<DeudaCobro> {
    const data = await makeRequest<unknown>('POST', '/deudas-cobro', payload);
    const parsed = parseDeudaCobro(data);
    if (!parsed) throw new Error('Respuesta inválida al crear la deuda.');
    return parsed;
  },

  async actualizarDescuento(
    deudaId: string,
    payload: { montoDescuento: number; motivoDescuento?: string; tipoDescuentoId?: string | null }
  ): Promise<DeudaCobro> {
    const data = await makeRequest<unknown>(
      'PATCH',
      `/deudas-cobro/${encodeURIComponent(deudaId)}/descuento`,
      payload
    );
    const parsed = parseDeudaCobro(data);
    if (!parsed) throw new Error('Respuesta inválida al actualizar el descuento.');
    return parsed;
  },

  async obtener(deudaId: string): Promise<DeudaCobro> {
    const data = await makeRequest<unknown>('GET', `/deudas-cobro/${encodeURIComponent(deudaId)}`);
    const parsed = parseDeudaCobro(data);
    if (!parsed) throw new Error('Deuda no encontrada.');
    return parsed;
  },

  async listar(filters: {
    origen?: OrigenDeudaCobro;
    alumnoId?: string;
    inscripcionId?: string;
    equipoTorneoId?: string;
    estado?: DeudaCobro['estado'];
  }): Promise<DeudaCobro[]> {
    const params = new URLSearchParams();
    if (filters.origen) params.set('origen', filters.origen);
    if (filters.alumnoId) params.set('alumnoId', filters.alumnoId);
    if (filters.inscripcionId) params.set('inscripcionId', filters.inscripcionId);
    if (filters.equipoTorneoId) params.set('equipoTorneoId', filters.equipoTorneoId);
    if (filters.estado) params.set('estado', filters.estado);
    const qs = params.toString();
    const data = await makeRequest<unknown>('GET', `/deudas-cobro${qs ? `?${qs}` : ''}`);
    return parseDeudaCobroList(data);
  },
};
