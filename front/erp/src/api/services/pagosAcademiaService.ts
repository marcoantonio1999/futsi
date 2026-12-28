/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ApiService — dominio: pagosAcademia
 */

import {
  CONFIG,
  makeRequest,
  mapApiMovimientoItemToRegistro,
  unwrapApiData,
  RegistrarMovimientoResult,
  RegistrarRegistroFinancieroResult,
} from '../client';

import {
  MovimientoAlumno,
  RegistroFinanciero,
} from '../../types';

import type {
  JustificacionAdeudoListItem,
  ResumenAdeudosAlumno,
} from '../../utils/adeudosAlumno';
import { parseResumenAdeudosAlumno } from '../../utils/adeudosAlumno';

import {
  parseCancelarPagoResult,
  parseCancelacionesHistorial,
  type CancelacionHistorialItem,
  type CancelarPagoResult,
  type TipoPagoCancelable,
} from '../clavesCancelacionMappers';

import {
  DeudoresAcademiaQuery,
  DeudoresAcademiaResult,
  parseDeudoresAcademia,
} from '../deudoresAcademiaMappers';

import {
  ApiMovimiento,
  dedupeMovimientosAlumnoApi,
  isAlumnoMovimiento,
  mapApiMovimientoToAlumno,
  mapMovimientoToApiPayload,
  mapRegistroToApiPayload,
  mesToDateRange,
  seccionToApiTipo,
} from '../mappers';

import {
  parseNotaPago,
  type NotaPago,
} from '../notasPagoMappers';

export const pagosAcademiaService = {

  async solicitarCancelacionPago(payload: {
    tipo: TipoPagoCancelable;
    pagoId: string;
    pagoIds?: string[];
    motivo?: string;
    equipoId?: string;
    concepto: string;
    monto: number;
    montoDescuento?: number;
    fechaPago?: string;
    sedeId?: string;
    origenModulo?: 'ACADEMIA' | 'TORNEO' | 'CURSO_VERANO' | 'RENTA_CANCHA';
  }): Promise<{ id: string; mensaje?: string; estado?: string }> {
    const ids = [
      ...new Set(
        (payload.pagoIds?.length ? payload.pagoIds : [payload.pagoId]).filter(Boolean)
      ),
    ];
    if (ids.length === 0) throw new Error('pagoId es obligatorio.');
    const body: Record<string, unknown> = {
      tipo: payload.tipo,
      pagoId: ids[0],
      concepto: payload.concepto,
      monto: payload.monto,
    };
    if (ids.length > 1) body.pagoIds = ids;
    if (payload.motivo?.trim()) body.motivo = payload.motivo.trim();
    if (payload.equipoId) body.equipoId = payload.equipoId;
    if (payload.montoDescuento != null) body.montoDescuento = payload.montoDescuento;
    if (payload.fechaPago) body.fechaPago = payload.fechaPago;
    if (payload.sedeId) body.sedeId = payload.sedeId;
    if (payload.origenModulo) body.origenModulo = payload.origenModulo;

    const data = await makeRequest<unknown>('POST', '/pagos/solicitudes-cancelacion', body);
    const inner = (unwrapApiData(data) ?? data) as Record<string, unknown>;
    return {
      id: String(inner.id ?? ''),
      estado: inner.estado != null ? String(inner.estado) : 'PENDIENTE',
      mensaje:
        typeof inner.mensaje === 'string'
          ? inner.mensaje
          : 'Solicitud de cancelación enviada. Pendiente de autorización.',
    };
  },

  /**
   * Cancelación: admin/coord aplican al momento; cajero crea solicitud pendiente.
   * POST /pagos/cancelar
   */
  async cancelarPago(payload: {
    tipo: TipoPagoCancelable;
    pagoId: string;
    pagoIds?: string[];
    claveAutorizacion?: string;
    motivo?: string;
    equipoId?: string;
    concepto?: string;
    monto?: number;
    montoDescuento?: number;
    fechaPago?: string;
    sedeId?: string;
    origenModulo?: 'ACADEMIA' | 'TORNEO' | 'CURSO_VERANO' | 'RENTA_CANCHA';
  }): Promise<CancelarPagoResult & { estado?: string }> {
    const ids = [
      ...new Set(
        (payload.pagoIds?.length ? payload.pagoIds : [payload.pagoId]).filter(Boolean)
      ),
    ];
    if (ids.length === 0) throw new Error('pagoId es obligatorio.');
    const body: Record<string, unknown> = {
      tipo: payload.tipo,
      pagoId: ids[0],
      concepto: payload.concepto?.trim() || 'Cancelación',
      monto: Number(payload.monto) || 0,
    };
    if (ids.length > 1) body.pagoIds = ids;
    if (payload.motivo?.trim()) body.motivo = payload.motivo.trim();
    if (payload.equipoId) body.equipoId = payload.equipoId;
    if (payload.montoDescuento != null) body.montoDescuento = payload.montoDescuento;
    if (payload.fechaPago) body.fechaPago = payload.fechaPago;
    if (payload.sedeId) body.sedeId = payload.sedeId;
    if (payload.origenModulo) body.origenModulo = payload.origenModulo;
    if (payload.claveAutorizacion?.trim()) {
      body.claveAutorizacion = payload.claveAutorizacion.trim();
    }

    const data = await makeRequest<unknown>('POST', '/pagos/cancelar', body);
    const inner = (unwrapApiData(data) ?? data) as Record<string, unknown>;
    return {
      tipo: payload.tipo,
      pagoId: payload.pagoId,
      estado: inner.estado != null ? String(inner.estado) : undefined,
      mensaje:
        typeof inner.mensaje === 'string'
          ? inner.mensaje
          : 'Cancelación procesada.',
    };
  },

  async conteoSolicitudesCancelacion(sedeId?: string): Promise<{ pendientes: number }> {
    const qs = sedeId ? `?sedeId=${encodeURIComponent(sedeId)}` : '';
    const data = await makeRequest<{ pendientes?: number }>(
      'GET',
      `/pagos/solicitudes-cancelacion/conteo${qs}`
    );
    const inner = (unwrapApiData(data) ?? data) as { pendientes?: number };
    return { pendientes: Number(inner?.pendientes) || 0 };
  },

  async listarSolicitudesCancelacion(opts?: {
    estado?: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA' | 'TODAS';
    sedeId?: string;
    limit?: number;
  }): Promise<SolicitudCancelacionItem[]> {
    const params = new URLSearchParams();
    // Siempre enviar estado: si se omite, el API asume PENDIENTE por default.
    params.set('estado', opts?.estado ?? 'PENDIENTE');
    if (opts?.sedeId) params.set('sedeId', opts.sedeId);
    if (opts?.limit != null) params.set('limit', String(opts.limit));
    const query = params.toString();
    const data = await makeRequest<unknown>(
      'GET',
      query ? `/pagos/solicitudes-cancelacion?${query}` : '/pagos/solicitudes-cancelacion'
    );
    const lista = Array.isArray(data)
      ? data
      : Array.isArray((data as { data?: unknown })?.data)
        ? (data as { data: unknown[] }).data
        : [];
    return lista.map((raw) => {
      const o = raw as Record<string, unknown>;
      const sol = o.solicitante as { nombre?: string } | null;
      return {
        id: String(o.id ?? ''),
        estado: String(o.estado ?? 'PENDIENTE'),
        tipo: String(o.tipo ?? '') as TipoPagoCancelable,
        pagoId: String(o.pagoId ?? ''),
        concepto: String(o.concepto ?? ''),
        monto: Number(o.monto) || 0,
        motivo: o.motivo != null ? String(o.motivo) : null,
        sedeNombre: o.sedeNombre != null ? String(o.sedeNombre) : '',
        solicitadoPorNombre: sol?.nombre ?? String(o.solicitadoPorNombre ?? '—'),
        createdAt: String(o.createdAt ?? o.creadoEn ?? ''),
        equipoId: o.equipoId != null ? String(o.equipoId) : null,
      };
    });
  },

  async resolverSolicitudCancelacion(
    id: string,
    payload: {
      accion: 'APROBAR' | 'RECHAZAR';
      claveAutorizacion?: string;
      motivoResolucion?: string;
    }
  ): Promise<void> {
    const body: Record<string, unknown> = {
      accion: payload.accion,
    };
    const clave = payload.claveAutorizacion?.trim();
    if (clave) body.claveAutorizacion = clave;
    if (payload.motivoResolucion?.trim()) {
      body.motivoResolucion = payload.motivoResolucion.trim();
    }
    await makeRequest(
      'POST',
      `/pagos/solicitudes-cancelacion/${encodeURIComponent(id)}/resolver`,
      body
    );
  },

  /** GET /pagos/cancelaciones — historial de cancelaciones (permiso pagos.cancelar). */
  async listCancelacionesPagos(opts?: {
    tipo?: TipoPagoCancelable;
    pagoId?: string;
    origenModulo?: 'ACADEMIA' | 'TORNEO' | 'CURSO_VERANO' | 'RENTA_CANCHA';
    sedeId?: string;
    fechaDesde?: string;
    fechaHasta?: string;
    limit?: number;
  }): Promise<CancelacionHistorialItem[]> {
    const params = new URLSearchParams();
    if (opts?.tipo) params.set('tipo', opts.tipo);
    if (opts?.pagoId) params.set('pagoId', opts.pagoId);
    if (opts?.origenModulo) params.set('origenModulo', opts.origenModulo);
    if (opts?.sedeId) params.set('sedeId', opts.sedeId);
    if (opts?.fechaDesde) params.set('fechaDesde', opts.fechaDesde);
    if (opts?.fechaHasta) params.set('fechaHasta', opts.fechaHasta);
    if (opts?.limit != null) params.set('limit', String(opts.limit));
    const query = params.toString();
    const data = await makeRequest<unknown>(
      'GET',
      query ? `/pagos/cancelaciones?${query}` : '/pagos/cancelaciones'
    );
    return parseCancelacionesHistorial(data);
  },

  async getMovimientos(
    jugadorId?: string,
    grupoId?: string,
    opts?: { sedeId?: string; mes?: string; tipo?: string }
  ): Promise<MovimientoAlumno[]> {
    if (CONFIG.modoMock) {
      const params = new URLSearchParams();
      if (jugadorId) params.set('jugadorId', jugadorId);
      if (grupoId) params.set('grupoId', grupoId);
      if (opts?.sedeId) params.set('sedeId', opts.sedeId);
      const query = params.toString();
      const endpoint = query ? `/movimientos?${query}` : '/movimientos';
      return makeRequest<MovimientoAlumno[]>('GET', endpoint);
    }

    const params = new URLSearchParams();
    if (jugadorId) params.set('jugadorId', jugadorId);
    if (grupoId) params.set('grupoId', grupoId);
    if (opts?.sedeId) params.set('sedeId', opts.sedeId);
    if (opts?.tipo) params.set('tipo', opts.tipo);
    if (opts?.mes) {
      const { fechaDesde, fechaHasta } = mesToDateRange(opts.mes);
      params.set('fechaDesde', fechaDesde);
      params.set('fechaHasta', fechaHasta);
    }
    const data = await makeRequest<ApiMovimiento[]>('GET', `/movimientos?${params.toString()}`);
    const filtrados = jugadorId || grupoId ? dedupeMovimientosAlumnoApi(data ?? []) : (data ?? []);
    return filtrados
      .filter(isAlumnoMovimiento)
      .map(mapApiMovimientoToAlumno)
      .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
  },
  async registrarMovimiento(
    movimiento: Omit<MovimientoAlumno, 'id' | 'creadoEn'> & {
      sedeId?: string;
      montoDescuento?: number;
      motivoDescuento?: string;
      grupoCobroId?: string;
      claveAutorizacion?: string;
      requiereAutorizacionDescuento?: boolean;
      tipoJustificacion?: 'PERMISO' | 'LESION' | 'INGRESO_TARDIO';
      comentariosJustificacion?: string;
    }
  ): Promise<RegistrarMovimientoResult> {
    if (CONFIG.modoMock) {
      const mov = await makeRequest<MovimientoAlumno>('POST', '/movimientos', movimiento);
      const folio = `NP-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
      const montoDesc =
        movimiento.tipo === 'descuento'
          ? Number(movimiento.monto) || 0
          : Math.max(0, Number(movimiento.montoDescuento) || 0);
      const montoNeto =
        movimiento.tipo === 'descuento' ? 0 : Number(movimiento.monto) || 0;
      const notaPago: NotaPago | undefined =
        movimiento.tipo === 'pago' || movimiento.tipo === 'descuento'
          ? {
              id: `nota-mock-${Date.now()}`,
              folio,
              origen: 'ACADEMIA',
              sedeId: movimiento.sedeId ?? '',
              concepto: movimiento.tipo === 'descuento' ? 'Descuento' : movimiento.concepto,
              montoBruto: montoNeto + montoDesc,
              montoDescuento: montoDesc,
              montoNeto,
              metodoPago: movimiento.metodoPago ?? 'EFECTIVO',
              fechaPago: movimiento.fecha,
              createdAt: new Date().toISOString(),
            }
          : undefined;
      return {
        movimiento: notaPago ? { ...mov, recibo: folio } : mov,
        notaPago,
      };
    }
    const payload = mapMovimientoToApiPayload(movimiento);
    const data = await makeRequest<unknown>('POST', '/movimientos', payload);
    const o =
      typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
    const movimientoMap = mapApiMovimientoToAlumno(o as unknown as ApiMovimiento);
    const notaPago = parseNotaPago(o.notaPago) ?? undefined;
    if (notaPago) {
      movimientoMap.recibo = notaPago.folio;
    }
    return { movimiento: movimientoMap, notaPago };
  },

  /** GET /notas-pago — listado filtrable (academia o curso de verano). */
  async getRegistrosFinancieros(
    sedeId?: string,
    seccion?: string,
    mes?: string,
    rango?: { fechaDesde: string; fechaHasta: string }
  ): Promise<RegistroFinanciero[]> {
    if (seccion === 'gasto_corporativo') {
      return this.getEgresosCorporativos(sedeId, mes, rango);
    }

    if (CONFIG.modoMock) {
      const params = new URLSearchParams();
      if (sedeId) params.set('sedeId', sedeId);
      if (seccion) params.set('seccion', seccion);
      if (mes) params.set('mes', mes);
      if (rango?.fechaDesde) params.set('fechaDesde', rango.fechaDesde);
      if (rango?.fechaHasta) params.set('fechaHasta', rango.fechaHasta);
      const query = params.toString();
      const endpoint = query ? `/registros-financieros?${query}` : '/registros-financieros';
      return makeRequest<RegistroFinanciero[]>('GET', endpoint);
    }

    const params = new URLSearchParams();
    if (sedeId) params.set('sedeId', sedeId);
    if (seccion) params.set('tipo', seccionToApiTipo(seccion as RegistroFinanciero['seccion']));
    if (rango) {
      params.set('fechaDesde', rango.fechaDesde);
      params.set('fechaHasta', rango.fechaHasta);
    } else if (mes) {
      const { fechaDesde, fechaHasta } = mesToDateRange(mes);
      params.set('fechaDesde', fechaDesde);
      params.set('fechaHasta', fechaHasta);
    }
    const data = await makeRequest<ApiMovimiento[]>('GET', `/movimientos?${params.toString()}`);
    return (data ?? [])
      .map((item) => mapApiMovimientoItemToRegistro(item as ApiMovimiento & { notaPago?: unknown }))
      .filter((r) => !seccion || r.seccion === seccion)
      .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
  },
  async registrarRegistroFinanciero(
    registro: Omit<RegistroFinanciero, 'id' | 'creadoEn'>
  ): Promise<RegistrarRegistroFinancieroResult> {
    if (registro.seccion === 'gasto_corporativo') {
      const creado = await this.registrarEgresoCorporativo(registro);
      return { registro: creado };
    }

    if (CONFIG.modoMock) {
      const data = await makeRequest<unknown>('POST', '/registros-financieros', registro);
      const o =
        typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
      const inner = unwrapApiData<unknown>(o);
      const raw = (typeof inner === 'object' && inner !== null ? inner : o) as RegistroFinanciero & {
        notaPago?: unknown;
      };
      const notaPago = parseNotaPago(raw.notaPago ?? o.notaPago) ?? undefined;
      const creado: RegistroFinanciero = {
        ...raw,
        recibo: notaPago?.folio ?? raw.recibo,
        notaPagoId: notaPago?.id ?? raw.notaPagoId,
      };
      return { registro: creado, notaPago };
    }
    const payload = mapRegistroToApiPayload(registro);
    const data = await makeRequest<unknown>('POST', '/movimientos', payload);
    const o =
      typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
    const inner = unwrapApiData<unknown>(o);
    const raw = (typeof inner === 'object' && inner !== null ? inner : o) as ApiMovimiento & {
      notaPago?: unknown;
    };
    const creado = mapApiMovimientoItemToRegistro(raw);
    const notaPago = parseNotaPago(raw.notaPago ?? o.notaPago) ?? undefined;
    if (notaPago) {
      creado.recibo = notaPago.folio;
      creado.notaPagoId = notaPago.id;
      if (notaPago.origen) creado.origen = notaPago.origen;
      if (notaPago.notaUnificada) {
        creado.notaUnificadaId = notaPago.notaUnificada.id;
        creado.notaUnificadaFolio = notaPago.notaUnificada.folio;
      }
    }
    return { registro: creado, notaPago };
  },
  async getDeudoresAcademia(
    params: DeudoresAcademiaQuery = {}
  ): Promise<DeudoresAcademiaResult> {
    const qs = new URLSearchParams();
    if (params.sedeId) qs.set('sedeId', params.sedeId);
    if (params.grupoId) qs.set('grupoId', params.grupoId);
    if (params.mesHasta) qs.set('mesHasta', params.mesHasta);
    if (params.meses) qs.set('meses', String(params.meses));
    if (params.mesAdeudo) qs.set('mesAdeudo', params.mesAdeudo);
    if (params.soloLiga) qs.set('soloLiga', 'true');
    const query = qs.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `/api/v1/alumnos/deudores${query ? `?${query}` : ''}`
    );
    return parseDeudoresAcademia(data);
  },

  /** GET /torneos/deudores — equipos con adeudo (todos, por torneo o por equipo). */
  async getUltimoPagoAlumno(
    jugadorId: string,
    _grupoId?: string
  ): Promise<MovimientoAlumno | null> {
    // Historial del alumno completo (sin filtrar por grupo).
    const movs = await this.getMovimientos(jugadorId);
    return movs.find((m) => m.tipo === 'pago') ?? null;
  },

  /** Alumnos API v1 (equivalente a jugadores con nombre/apellido separados). */
  async getAdeudosMensualesAlumno(
    alumnoId: string,
    opts?: { tarifaMensual?: number; mesHasta?: string; mesesMaximos?: number }
  ): Promise<ResumenAdeudosAlumno> {
    const params = new URLSearchParams();
    if (opts?.tarifaMensual != null && opts.tarifaMensual > 0) {
      params.set('tarifaMensual', String(opts.tarifaMensual));
    }
    if (opts?.mesHasta) params.set('mesHasta', opts.mesHasta);
    if (opts?.mesesMaximos) params.set('mesesMaximos', String(opts.mesesMaximos));
    const query = params.toString();
    const path = `/api/v1/alumnos/${encodeURIComponent(alumnoId)}/adeudos-mensuales${query ? `?${query}` : ''}`;
    const data = await makeRequest<unknown>('GET', path);
    return parseResumenAdeudosAlumno(data);
  },

  /** GET /portal/mis-hijos — alumnos vinculados al padre/tutor autenticado. */
  async listarJustificacionesAdeudoAlumno(
    alumnoId: string
  ): Promise<JustificacionAdeudoListItem[]> {
    return makeRequest<JustificacionAdeudoListItem[]>(
      'GET',
      `/api/v1/alumnos/${encodeURIComponent(alumnoId)}/justificaciones-adeudo`
    );
  },

  /**
   * POST /api/v1/alumnos/:alumnoId/justificaciones-adeudo
   */
  async justificarAdeudoAlumno(
    alumnoId: string,
    body: {
      mes: string;
      comentarios?: string;
      /** @deprecated usar comentarios */
      razon?: string;
      modo?: 'PORCENTAJE' | 'MONTO';
      porcentajeDescuento?: number;
      montoDescuento?: number;
      tarifaMensual?: number;
      tipo?: 'PERMISO' | 'LESION' | 'INGRESO_TARDIO';
    }
  ): Promise<ResumenAdeudosAlumno> {
    const params = new URLSearchParams();
    if (body.tarifaMensual != null && body.tarifaMensual > 0) {
      params.set('tarifaMensual', String(body.tarifaMensual));
    }
    const query = params.toString();
    const comentarios = (body.comentarios ?? body.razon ?? '').trim();
    const payload = {
      mes: body.mes,
      comentarios,
      razon: comentarios,
      ...(body.modo ? { modo: body.modo } : {}),
      ...(body.porcentajeDescuento != null
        ? { porcentajeDescuento: body.porcentajeDescuento }
        : {}),
      ...(body.montoDescuento != null ? { montoDescuento: body.montoDescuento } : {}),
      ...(body.tipo ? { tipo: body.tipo } : {}),
    };
    const path = `/api/v1/alumnos/${encodeURIComponent(alumnoId)}/justificaciones-adeudo${query ? `?${query}` : ''}`;
    const data = await makeRequest<unknown>('POST', path, payload);
    return parseResumenAdeudosAlumno(data);
  },

  async conteoPagosPorVerificar(): Promise<{ pendientes: number }> {
    const data = await makeRequest<{ pendientes?: number }>('GET', '/descuentos-verificacion/conteo');
    return { pendientes: Number(data?.pendientes) || 0 };
  },

  async listarPagosPorVerificar(
    estado: 'PENDIENTE' | 'AUTORIZADO' | 'TODOS' = 'PENDIENTE'
  ): Promise<PagoPorVerificar[]> {
    const data = await makeRequest<unknown>(
      'GET',
      `/descuentos-verificacion?estado=${encodeURIComponent(estado)}`
    );
    const lista = Array.isArray(data) ? data : [];
    return lista.map((raw) => {
      const o = raw as Record<string, unknown>;
      const alumno = o.alumno as { id?: string; nombre?: string } | null;
      const solicitado = o.solicitadoPor as { nombre?: string } | null;
      return {
        id: String(o.id ?? ''),
        estado: String(o.estado ?? 'PENDIENTE'),
        tipoJustificacion: String(o.tipoJustificacion ?? ''),
        comentarios: String(o.comentarios ?? ''),
        montoDescuento: Number(o.montoDescuento) || 0,
        montoCobrado: o.montoCobrado != null ? Number(o.montoCobrado) : null,
        alumnoNombre: alumno?.nombre ?? '—',
        folio: o.folio != null ? String(o.folio) : null,
        concepto: o.concepto != null ? String(o.concepto) : null,
        sedeNombre: o.sedeNombre != null ? String(o.sedeNombre) : '',
        solicitadoPorNombre: solicitado?.nombre ?? '—',
        creadoEn: String(o.creadoEn ?? ''),
      };
    });
  },

  async autorizarPagoDescuento(id: string, claveAutorizacion: string): Promise<void> {
    await makeRequest('POST', `/descuentos-verificacion/${encodeURIComponent(id)}/autorizar`, {
      claveAutorizacion: claveAutorizacion.trim(),
    });
  },

  /** GET /pagos-precarga — borradores Naval (u otras sedes habilitadas). */
  async listarPagosPrecarga(params: {
    sedeId: string;
    estado?: 'PENDIENTE' | 'CONFIRMADO' | 'CANCELADO' | 'TODOS';
  }): Promise<PagoPrecargaItem[]> {
    const qs = new URLSearchParams({ sedeId: params.sedeId });
    if (params.estado) qs.set('estado', params.estado);
    const data = await makeRequest<unknown>('GET', `/pagos-precarga?${qs.toString()}`);
    const lista = Array.isArray(data) ? data : [];
    return lista.map(parsePagoPrecargaItem);
  },

  async conteoPagosPrecarga(sedeId: string): Promise<{ pendientes: number }> {
    const data = await makeRequest<{ pendientes?: number }>(
      'GET',
      `/pagos-precarga/conteo?sedeId=${encodeURIComponent(sedeId)}`
    );
    return { pendientes: Number(data?.pendientes) || 0 };
  },

  async crearPagoPrecarga(payload: {
    sedeId: string;
    alumnoId: string;
    grupoId?: string;
    monto: number;
    metodoPago?: 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA';
    concepto: string;
    fecha: string;
    mesAplicado?: string | null;
    montoDescuento?: number;
    motivoDescuento?: string | null;
    grupoCobroId?: string | null;
    notas?: string | null;
    responsable?: string | null;
  }): Promise<PagoPrecargaItem> {
    const body: Record<string, unknown> = {
      sedeId: payload.sedeId,
      alumnoId: payload.alumnoId,
      monto: payload.monto,
      concepto: payload.concepto,
      fecha: payload.fecha,
    };
    if (payload.grupoId) body.grupoId = payload.grupoId;
    if (payload.metodoPago) body.metodoPago = payload.metodoPago;
    if (payload.mesAplicado) body.mesAplicado = payload.mesAplicado;
    if (payload.montoDescuento != null && payload.montoDescuento > 0) {
      body.montoDescuento = payload.montoDescuento;
    }
    if (payload.motivoDescuento?.trim()) body.motivoDescuento = payload.motivoDescuento.trim();
    if (payload.grupoCobroId) body.grupoCobroId = payload.grupoCobroId;
    if (payload.notas?.trim()) body.notas = payload.notas.trim();
    if (payload.responsable?.trim()) body.responsable = payload.responsable.trim();
    const data = await makeRequest<unknown>('POST', '/pagos-precarga', body);
    return parsePagoPrecargaItem(data);
  },

  async confirmarPagoPrecarga(id: string): Promise<{
    precarga: PagoPrecargaItem;
    movimiento?: unknown;
  }> {
    const data = await makeRequest<unknown>(
      'POST',
      `/pagos-precarga/${encodeURIComponent(id)}/confirmar`
    );
    const o =
      typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
    return {
      precarga: parsePagoPrecargaItem(o.precarga ?? o),
      movimiento: o.movimiento,
    };
  },

  async cancelarPagoPrecarga(id: string): Promise<PagoPrecargaItem> {
    const data = await makeRequest<unknown>(
      'POST',
      `/pagos-precarga/${encodeURIComponent(id)}/cancelar`
    );
    return parsePagoPrecargaItem(data);
  },
};

function parsePagoPrecargaItem(raw: unknown): PagoPrecargaItem {
  const o =
    typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const reg = o.registradoPor as { id?: string; nombre?: string } | null;
  const conf = o.confirmadoPor as { id?: string; nombre?: string } | null;
  return {
    id: String(o.id ?? ''),
    sedeId: String(o.sedeId ?? ''),
    sedeNombre: o.sedeNombre != null ? String(o.sedeNombre) : null,
    alumnoId: String(o.alumnoId ?? ''),
    alumnoNombre: o.alumnoNombre != null ? String(o.alumnoNombre) : null,
    numeroCliente: o.numeroCliente != null ? String(o.numeroCliente) : null,
    grupoId: o.grupoId != null ? String(o.grupoId) : null,
    monto: Number(o.monto) || 0,
    metodoPago: String(o.metodoPago ?? 'EFECTIVO'),
    concepto: String(o.concepto ?? ''),
    fechaPago: String(o.fechaPago ?? ''),
    mesAplicado: o.mesAplicado != null ? String(o.mesAplicado) : null,
    montoDescuento: Number(o.montoDescuento) || 0,
    motivoDescuento: o.motivoDescuento != null ? String(o.motivoDescuento) : null,
    grupoCobroId: o.grupoCobroId != null ? String(o.grupoCobroId) : null,
    notas: o.notas != null ? String(o.notas) : null,
    responsable: o.responsable != null ? String(o.responsable) : null,
    estado: String(o.estado ?? 'PENDIENTE') as PagoPrecargaItem['estado'],
    registradoPor: {
      id: String(reg?.id ?? ''),
      nombre: String(reg?.nombre ?? ''),
    },
    confirmadoPor: conf
      ? { id: String(conf.id ?? ''), nombre: String(conf.nombre ?? '') }
      : null,
    confirmadoEn: o.confirmadoEn != null ? String(o.confirmadoEn) : null,
    canceladoEn: o.canceladoEn != null ? String(o.canceladoEn) : null,
    movimientoId: o.movimientoId != null ? String(o.movimientoId) : null,
    pagoId: o.pagoId != null ? String(o.pagoId) : null,
    createdAt: String(o.createdAt ?? ''),
  };
}

export interface PagoPorVerificar {
  id: string;
  estado: string;
  tipoJustificacion: string;
  comentarios: string;
  montoDescuento: number;
  montoCobrado: number | null;
  alumnoNombre: string;
  folio: string | null;
  concepto: string | null;
  sedeNombre: string;
  solicitadoPorNombre: string;
  creadoEn: string;
}

export interface PagoPrecargaItem {
  id: string;
  sedeId: string;
  sedeNombre: string | null;
  alumnoId: string;
  alumnoNombre: string | null;
  numeroCliente: string | null;
  grupoId: string | null;
  monto: number;
  metodoPago: string;
  concepto: string;
  fechaPago: string;
  mesAplicado: string | null;
  montoDescuento: number;
  motivoDescuento: string | null;
  grupoCobroId: string | null;
  notas: string | null;
  responsable: string | null;
  estado: 'PENDIENTE' | 'CONFIRMADO' | 'CANCELADO' | string;
  registradoPor: { id: string; nombre: string };
  confirmadoPor: { id: string; nombre: string } | null;
  confirmadoEn: string | null;
  canceladoEn: string | null;
  movimientoId: string | null;
  pagoId: string | null;
  createdAt: string;
}

export interface SolicitudCancelacionItem {
  id: string;
  estado: string;
  tipo: TipoPagoCancelable;
  pagoId: string;
  concepto: string;
  monto: number;
  motivo: string | null;
  sedeNombre: string;
  solicitadoPorNombre: string;
  createdAt: string;
  equipoId: string | null;
}
