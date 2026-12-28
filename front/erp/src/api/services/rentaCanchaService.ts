/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Renta de canchas — GET/POST /renta-canchas/*
 */

import { makeRequest } from '../client';
import { parseNotaPago, type NotaPago } from '../notasPagoMappers';
import type { MetodoPago } from '../../types';

export interface ClienteRentaCancha {
  id: string;
  sedeId: string;
  sede?: { id: string; nombre: string } | null;
  nombre: string;
  telefono: string | null;
  email: string | null;
  notas: string | null;
  activo: boolean;
  saldoAFavor: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface DeudaRentaCancha {
  id: string;
  conceptoTexto: string | null;
  montoBruto: number;
  montoDescuento: number;
  montoNeto: number;
  montoPagado: number;
  montoPendiente: number;
  estado?: string | null;
  folio?: string | null;
  fechaInicio?: string | null;
}

export interface HistorialPagoRenta {
  id: string;
  monto: number;
  montoDescuento: number;
  montoExcedente: number;
  fecha: string;
  fechaTexto?: string | null;
  folio: string | null;
  metodoPago: string;
  concepto: string;
  grupoCobroId: string | null;
  numeroAbono: number | null;
  notaPago?: { id: string; folio: string } | null;
  createdAt?: string;
}

export interface HojaClienteRenta {
  cliente: ClienteRentaCancha;
  saldoAFavor: number;
  deudas: DeudaRentaCancha[];
  totalAdeudo: number;
  historial: HistorialPagoRenta[];
  resumen: {
    montoPagado: number;
    montoDescuentos: number;
    totalAdeudo: number;
    saldoAFavor: number;
  };
}

export interface CreateClienteRentaPayload {
  sedeId: string;
  nombre: string;
  telefono?: string;
  email?: string;
  notas?: string;
}

export interface UpdateClienteRentaPayload {
  nombre?: string;
  telefono?: string | null;
  email?: string | null;
  notas?: string | null;
  activo?: boolean;
}

export interface CreateCargoRentaPayload {
  clienteId: string;
  montoBruto: number;
  montoDescuento?: number;
  conceptoTexto: string;
  fechaInicio?: string;
}

export interface CreatePagoRentaPayload {
  clienteId: string;
  monto: number;
  metodoPago: MetodoPago;
  fecha: string;
  concepto?: string;
  grupoCobroId?: string;
  montoDescuento?: number;
  aplicarSaldoAFavor?: boolean;
  /** Pago sin cargo: todo a saldo a favor. */
  soloAnticipo?: boolean;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function strOrNull(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s || null;
}

export function parseClienteRenta(raw: unknown): ClienteRentaCancha | null {
  const o = asRecord(raw);
  if (!o || o.id == null) return null;
  const sedeRaw = asRecord(o.sede);
  return {
    id: String(o.id),
    sedeId: String(o.sedeId ?? sedeRaw?.id ?? ''),
    sede: sedeRaw?.id
      ? { id: String(sedeRaw.id), nombre: String(sedeRaw.nombre ?? '') }
      : null,
    nombre: String(o.nombre ?? ''),
    telefono: strOrNull(o.telefono),
    email: strOrNull(o.email),
    notas: strOrNull(o.notas),
    activo: o.activo !== false,
    saldoAFavor: num(o.saldoAFavor),
    createdAt: o.createdAt != null ? String(o.createdAt) : undefined,
    updatedAt: o.updatedAt != null ? String(o.updatedAt) : undefined,
  };
}

function parseDeuda(raw: unknown): DeudaRentaCancha | null {
  const o = asRecord(raw);
  if (!o || o.id == null) return null;
  return {
    id: String(o.id),
    conceptoTexto: strOrNull(o.conceptoTexto ?? o.concepto),
    montoBruto: num(o.montoBruto),
    montoDescuento: num(o.montoDescuento),
    montoNeto: num(o.montoNeto),
    montoPagado: num(o.montoPagado),
    montoPendiente: num(o.montoPendiente ?? o.pendiente),
    estado: strOrNull(o.estado),
    folio: strOrNull(o.folio),
    fechaInicio: strOrNull(o.fechaInicio),
  };
}

function parseHistorialItem(raw: unknown): HistorialPagoRenta | null {
  const o = asRecord(raw);
  if (!o || o.id == null) return null;
  const nota = asRecord(o.notaPago);
  return {
    id: String(o.id),
    monto: num(o.monto),
    montoDescuento: num(o.montoDescuento),
    montoExcedente: num(o.montoExcedente),
    fecha: String(o.fecha ?? ''),
    fechaTexto: strOrNull(o.fechaTexto),
    folio: strOrNull(o.folio ?? nota?.folio),
    metodoPago: String(o.metodoPago ?? ''),
    concepto: String(o.concepto ?? ''),
    grupoCobroId: strOrNull(o.grupoCobroId),
    numeroAbono: o.numeroAbono != null ? Number(o.numeroAbono) || null : null,
    notaPago:
      nota?.id != null
        ? { id: String(nota.id), folio: String(nota.folio ?? '') }
        : null,
    createdAt: o.createdAt != null ? String(o.createdAt) : undefined,
  };
}

export function parseHojaClienteRenta(raw: unknown): HojaClienteRenta {
  const o = asRecord(raw) ?? {};
  const cliente = parseClienteRenta(o.cliente);
  if (!cliente) {
    throw new Error('Hoja de cliente inválida.');
  }
  const deudasRaw = Array.isArray(o.deudas) ? o.deudas : [];
  const historialRaw = Array.isArray(o.historial) ? o.historial : [];
  const resumenRaw = asRecord(o.resumen) ?? {};
  const totalAdeudo = num(o.totalAdeudo ?? resumenRaw.totalAdeudo);
  const saldoAFavor = num(o.saldoAFavor ?? resumenRaw.saldoAFavor ?? cliente.saldoAFavor);
  return {
    cliente,
    saldoAFavor,
    deudas: deudasRaw.map(parseDeuda).filter((d): d is DeudaRentaCancha => d != null),
    totalAdeudo,
    historial: historialRaw
      .map(parseHistorialItem)
      .filter((h): h is HistorialPagoRenta => h != null),
    resumen: {
      montoPagado: num(resumenRaw.montoPagado),
      montoDescuentos: num(resumenRaw.montoDescuentos),
      totalAdeudo,
      saldoAFavor,
    },
  };
}

function listFromResponse(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  const o = asRecord(raw);
  if (Array.isArray(o?.data)) return o!.data as unknown[];
  if (Array.isArray(o?.items)) return o!.items as unknown[];
  return [];
}

export const rentaCanchaService = {
  async listClientesRenta(opts?: {
    sedeId?: string;
    q?: string;
    activo?: 'true' | 'false';
  }): Promise<ClienteRentaCancha[]> {
    const params = new URLSearchParams();
    if (opts?.sedeId) params.set('sedeId', opts.sedeId);
    if (opts?.q?.trim()) params.set('q', opts.q.trim());
    if (opts?.activo) params.set('activo', opts.activo);
    const query = params.toString();
    const data = await makeRequest<unknown>(
      'GET',
      query ? `/renta-canchas/clientes?${query}` : '/renta-canchas/clientes'
    );
    return listFromResponse(data)
      .map(parseClienteRenta)
      .filter((c): c is ClienteRentaCancha => c != null);
  },

  async createClienteRenta(payload: CreateClienteRentaPayload): Promise<ClienteRentaCancha> {
    const data = await makeRequest<unknown>('POST', '/renta-canchas/clientes', payload);
    const cliente = parseClienteRenta(data);
    if (!cliente) throw new Error('No se pudo registrar el cliente.');
    return cliente;
  },

  async getClienteRenta(id: string): Promise<ClienteRentaCancha> {
    const data = await makeRequest<unknown>(
      'GET',
      `/renta-canchas/clientes/${encodeURIComponent(id)}`
    );
    const cliente = parseClienteRenta(data);
    if (!cliente) throw new Error('Cliente no encontrado.');
    return cliente;
  },

  async updateClienteRenta(
    id: string,
    payload: UpdateClienteRentaPayload
  ): Promise<ClienteRentaCancha> {
    const data = await makeRequest<unknown>(
      'PATCH',
      `/renta-canchas/clientes/${encodeURIComponent(id)}`,
      payload
    );
    const cliente = parseClienteRenta(data);
    if (!cliente) throw new Error('No se pudo actualizar el cliente.');
    return cliente;
  },

  async getHojaClienteRenta(clienteId: string): Promise<HojaClienteRenta> {
    const data = await makeRequest<unknown>(
      'GET',
      `/renta-canchas/clientes/${encodeURIComponent(clienteId)}/hoja`
    );
    return parseHojaClienteRenta(data);
  },

  async crearCargoRenta(payload: CreateCargoRentaPayload): Promise<DeudaRentaCancha> {
    const data = await makeRequest<unknown>('POST', '/renta-canchas/cargos', payload);
    const deuda = parseDeuda(data);
    if (!deuda) throw new Error('No se pudo registrar el cargo.');
    return deuda;
  },

  async registrarPagoRenta(payload: CreatePagoRentaPayload): Promise<{
    notaPago: NotaPago | null;
    hoja: HojaClienteRenta | null;
  }> {
    const data = await makeRequest<unknown>('POST', '/renta-canchas/pagos', payload);
    const o = asRecord(data) ?? {};
    const notaPago = parseNotaPago(o.notaPago);
    let hoja: HojaClienteRenta | null = null;
    if (o.hoja != null) {
      try {
        hoja = parseHojaClienteRenta(o.hoja);
      } catch {
        hoja = null;
      }
    }
    return { notaPago, hoja };
  },
};
