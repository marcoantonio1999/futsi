/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ApiService — dominio: notasPago
 */

import {
  fetchApiBlob,
  fetchApiBlobPost,
  makeRequest,
} from '../client';

import {
  MetodoPago,
} from '../../types';

import {
  debeUsarDesgloseFormularioTorneo,
  enriquecerNotaConDesglose,
  lineasCobroDesdeNotasEmitidas,
  lineasNotaDesdeCobro,
  lineasNotaTicketDesdeNotasEmitidas,
  type LineaCobroMultiple,
} from '../../utils/cobroMultiple';

import { formatMonto } from '../../constants/pagos';

import {
  NOTAS_PAGO_ENDPOINT,
  parseNotaPago,
  parseNotaPagoUnificada,
  parseNotasPago,
  type ListNotasPagoFilters,
  type ListNotasUnificadasFilters,
  type NotaPago,
  type NotasPagoMultiplesRequest,
  type OrigenNotaPago,
  type TicketSnapshotRequest,
} from '../notasPagoMappers';

export const notasPagoService = {

  async listNotasPago(filters: ListNotasPagoFilters = {}): Promise<NotaPago[]> {
    const params = new URLSearchParams();
    if (filters.sedeId) params.set('sedeId', filters.sedeId);
    if (filters.alumnoId) params.set('alumnoId', filters.alumnoId);
    if (filters.inscripcionCursoVeranoId) {
      params.set('inscripcionCursoVeranoId', filters.inscripcionCursoVeranoId);
    }
    if (filters.origen) params.set('origen', filters.origen);
    if (filters.tipoComprobante) params.set('tipoComprobante', filters.tipoComprobante);
    if (filters.cursoVeranoId) params.set('cursoVeranoId', filters.cursoVeranoId);
    if (filters.movimientoId) params.set('movimientoId', filters.movimientoId);
    if (filters.fechaDesde) params.set('fechaDesde', filters.fechaDesde);
    if (filters.fechaHasta) params.set('fechaHasta', filters.fechaHasta);
    const qs = params.toString();
    const data = await makeRequest<unknown>('GET', `${NOTAS_PAGO_ENDPOINT}${qs ? `?${qs}` : ''}`);
    return parseNotasPago(data);
  },

  /** GET /notas-pago/:id */
  async getNotaPago(id: string): Promise<NotaPago> {
    const data = await makeRequest<unknown>('GET', `${NOTAS_PAGO_ENDPOINT}/${encodeURIComponent(id)}`);
    const nota = parseNotaPago(data);
    if (!nota) throw new Error('Nota de pago no encontrada.');
    return nota;
  },

  /** PATCH /notas-pago/:id/ticket-snapshot — congela adeudo y líneas del ticket. */
  async guardarSnapshotTicketNota(
    notaId: string,
    snapshot: TicketSnapshotRequest
  ): Promise<NotaPago> {
    const data = await makeRequest<unknown>(
      'PATCH',
      `${NOTAS_PAGO_ENDPOINT}/${encodeURIComponent(notaId)}/ticket-snapshot`,
      snapshot
    );
    const nota = parseNotaPago(data);
    if (!nota) throw new Error('No se pudo guardar la instantánea del ticket.');
    return nota;
  },

  /** GET /notas-pago/folio/:folio */
  async getNotaPagoPorFolio(folio: string): Promise<NotaPago> {
    const data = await makeRequest<unknown>(
      'GET',
      `${NOTAS_PAGO_ENDPOINT}/folio/${encodeURIComponent(folio.trim())}`
    );
    const nota = parseNotaPago(data);
    if (!nota) throw new Error('Nota de pago no encontrada.');
    return nota;
  },

  /** GET /notas-pago/unificadas/folio/:folio */
  async getNotaUnificadaPorFolio(folio: string): Promise<NotaPago> {
    const data = await makeRequest<unknown>(
      'GET',
      `${NOTAS_PAGO_ENDPOINT}/unificadas/folio/${encodeURIComponent(folio.trim())}`
    );
    const nota = parseNotaPagoUnificada(data) ?? parseNotaPago(data);
    if (!nota) throw new Error('Nota unificada no encontrada.');
    return { ...nota, unificada: true };
  },

  /**
   * POST /notas-pago/unificar — crea/reutiliza comprobante unificado persistido (NPU-/NEU-).
   * @see http://74.208.219.66:3000/api-docs/
   */
  async unificarNotasPago(
    body: NotasPagoMultiplesRequest & TicketSnapshotRequest
  ): Promise<NotaPago> {
    const ids = (body.ids ?? []).map((id) => id.trim()).filter(Boolean);
    const folios = (body.folios ?? []).map((f) => f.trim()).filter(Boolean);
    const grupoCobroId = body.grupoCobroId?.trim() || undefined;
    if (!ids.length && !folios.length && !grupoCobroId) {
      throw new Error('Indica ids, folios o grupoCobroId para unificar notas.');
    }
    const payload: NotasPagoMultiplesRequest = {};
    if (ids.length) payload.ids = ids.slice(0, 50);
    if (folios.length) payload.folios = folios.slice(0, 50);
    if (grupoCobroId) payload.grupoCobroId = grupoCobroId;
    if (body.adeudoPendiente != null) payload.adeudoPendiente = body.adeudoPendiente;
    if (body.adeudoDetalle?.length) payload.adeudoDetalle = [...body.adeudoDetalle];
    if (body.lineasTicket?.length) payload.lineasTicket = [...body.lineasTicket];

    const data = await makeRequest<unknown>('POST', `${NOTAS_PAGO_ENDPOINT}/unificar`, payload);
    const nota = parseNotaPagoUnificada(data, {
      ids: payload.ids,
      folios: payload.folios,
    });
    if (!nota) throw new Error('No se pudo unificar las notas de pago.');
    return { ...nota, unificada: true };
  },

  /**
   * Tras un cobro/egreso múltiple: genera SOLO la nota unificada persistida (API).
   * Con una sola nota emitida, devuelve esa nota sin llamar a /unificar
   * (el API falla con "referencia inválida" si se intenta unificar un único pago).
   */
  async unificarNotasDesdeEmitidas(
    notasEmitidas: NotaPago[],
    opts: {
      lineas: LineaCobroMultiple[];
      montoDescuento?: number;
      descuentoLineaId?: string | null;
      descuentosPorLinea?: Record<string, number>;
      sedeId: string;
      origen: OrigenNotaPago;
      metodoPago: MetodoPago;
      fechaPago: string;
      pagadorNombre?: string | null;
      beneficiarioNombre?: string | null;
      alumnoId?: string | null;
      inscripcionCursoVeranoId?: string | null;
      tipoComprobante?: 'PAGO' | 'EGRESO';
      grupoCobroId?: string | null;
      adeudoPendiente?: number;
      adeudoDetalle?: ReadonlyArray<{ mes: string; mesLabel?: string; monto: number }>;
      /** Deuda total del alumno al cobrar (descuento sobre deuda total). */
      montoBrutoReferencia?: number;
      equipoTorneoId?: string | null;
      equipoTorneoNombre?: string | null;
      torneoNombre?: string | null;
      saldoAFavor?: number | null;
      partidosTorneoDetalle?: NotaPago['partidosTorneoDetalle'];
    }
  ): Promise<NotaPago> {
    const validas = notasEmitidas.filter((n) => n?.id || n?.folio);
    const ids = validas
      .map((n) => n.id)
      .filter((id) => id && !id.startsWith('nota-local-') && !id.startsWith('nota-mock-'));
    const folios = validas.map((n) => n.folio).filter(Boolean);
    const grupoCobroId = opts.grupoCobroId?.trim() || undefined;
    // Solo unificar cuando hay 2+ notas reales. Un solo pago (aunque tenga grupoCobro)
    // debe usar la nota individual que ya devolvió el registro.
    const esMultiple = ids.length >= 2 || folios.length >= 2;

    const lineasTicketSnapshot = debeUsarDesgloseFormularioTorneo(
      opts.origen,
      opts.lineas ?? []
    )
      ? lineasNotaDesdeCobro(opts.lineas ?? [], {
          montoDescuento: opts.montoDescuento,
          descuentoLineaId: opts.descuentoLineaId,
          descuentosPorLinea: opts.descuentosPorLinea,
          incluirEstado: true,
        })
      : lineasNotaTicketDesdeNotasEmitidas(validas);
    const descTicket = Math.max(
      Number(opts.montoDescuento) || 0,
      ...validas.map((n) => Number(n.montoDescuento) || 0)
    );
    if (descTicket > 0 && lineasTicketSnapshot.length > 0) {
      const primera = lineasTicketSnapshot[0]!;
      if (!/Desc\./i.test(primera.detalle ?? '')) {
        lineasTicketSnapshot[0] = {
          ...primera,
          detalle: [primera.detalle, `Desc. −${formatMonto(descTicket)}`]
            .filter(Boolean)
            .join(' · '),
        };
      }
    }
    const ticketSnapshot: TicketSnapshotRequest = {
      adeudoPendiente: opts.adeudoPendiente,
      adeudoDetalle: opts.adeudoDetalle?.length ? [...opts.adeudoDetalle] : undefined,
      ...(opts.montoBrutoReferencia != null && opts.montoBrutoReferencia > 0
        ? { montoBruto: opts.montoBrutoReferencia }
        : {}),
      ...(descTicket > 0 ? { montoDescuento: descTicket } : {}),
      lineasTicket:
        lineasTicketSnapshot.length > 0
          ? lineasTicketSnapshot.map((l) => ({
              concepto: l.concepto,
              monto: l.monto,
              montoNeto: l.montoNeto,
              detalle: l.detalle ?? null,
              saldoPendiente: l.saldoPendiente ?? null,
              esExcedente: l.esExcedente,
            }))
          : undefined,
    };

    if (esMultiple) {
      const unificada = await this.unificarNotasPago({
        ids: ids.length ? ids : undefined,
        folios: !ids.length && folios.length ? folios : undefined,
        grupoCobroId,
        ...ticketSnapshot,
      });
      const local = enriquecerNotaConDesglose(unificada, {
        lineas: opts.lineas,
        notasEmitidas: validas,
        montoDescuento: opts.montoDescuento,
        descuentoLineaId: opts.descuentoLineaId,
        descuentosPorLinea: opts.descuentosPorLinea,
        sedeId: opts.sedeId,
        origen: opts.origen,
        metodoPago: opts.metodoPago,
        fechaPago: opts.fechaPago,
        pagadorNombre: opts.pagadorNombre,
        beneficiarioNombre: opts.beneficiarioNombre,
        alumnoId: opts.alumnoId,
        inscripcionCursoVeranoId: opts.inscripcionCursoVeranoId,
        tipoComprobante: opts.tipoComprobante,
        adeudoPendiente: opts.adeudoPendiente,
        adeudoDetalle: opts.adeudoDetalle,
        montoBrutoReferencia: opts.montoBrutoReferencia,
        equipoTorneoId: opts.equipoTorneoId,
        equipoTorneoNombre: opts.equipoTorneoNombre,
        torneoNombre: opts.torneoNombre,
        saldoAFavor: opts.saldoAFavor,
        partidosTorneoDetalle: opts.partidosTorneoDetalle,
      });
      const montoDesc = Math.max(
        Number(opts.montoDescuento) || 0,
        local.montoDescuento || 0,
        unificada.montoDescuento || 0,
        ...validas.map((n) => n.montoDescuento || 0)
      );
      const montoBruto = Math.max(
        opts.montoBrutoReferencia ?? 0,
        local.montoBruto || 0,
        unificada.montoBruto || 0,
        montoDesc > 0 ? (local.montoNeto || unificada.montoNeto || 0) + montoDesc : 0
      );
      const montoNeto = Math.max(
        0,
        local.montoNeto || unificada.montoNeto || Math.max(0, montoBruto - montoDesc)
      );
      return {
        ...unificada,
        ...local,
        id: unificada.id,
        folio: unificada.folio,
        unificada: true,
        notasFuenteIds: ids.length ? ids : unificada.notasFuenteIds,
        notasFuenteFolios: folios.length ? folios : unificada.notasFuenteFolios,
        pagadorNombre:
          opts.pagadorNombre ??
          unificada.pagadorNombre ??
          local.pagadorNombre ??
          null,
        beneficiarioNombre:
          opts.beneficiarioNombre ??
          unificada.beneficiarioNombre ??
          local.beneficiarioNombre ??
          null,
        contraparteNombre:
          unificada.contraparteNombre ??
          local.contraparteNombre ??
          opts.pagadorNombre ??
          opts.beneficiarioNombre ??
          null,
        alumnoId: opts.alumnoId ?? unificada.alumnoId ?? null,
        inscripcionCursoVeranoId:
          opts.inscripcionCursoVeranoId ?? unificada.inscripcionCursoVeranoId ?? null,
        tipoComprobante: opts.tipoComprobante ?? unificada.tipoComprobante ?? 'PAGO',
        metodoPago: opts.metodoPago || unificada.metodoPago,
        fechaPago: opts.fechaPago || unificada.fechaPago,
        lineas: local.lineas?.length ? local.lineas : unificada.lineas,
        montoBruto: montoBruto || unificada.montoBruto,
        montoDescuento: montoDesc,
        montoNeto: montoNeto || unificada.montoNeto,
        adeudoPendiente: local.adeudoPendiente ?? opts.adeudoPendiente ?? unificada.adeudoPendiente,
        adeudoDetalle:
          opts.adeudoDetalle?.length
            ? [...opts.adeudoDetalle]
            : local.adeudoDetalle?.length
              ? local.adeudoDetalle
              : unificada.adeudoDetalle,
        equipoTorneoId: local.equipoTorneoId ?? opts.equipoTorneoId ?? null,
        equipoTorneoNombre: local.equipoTorneoNombre ?? opts.equipoTorneoNombre ?? null,
        torneoNombre: local.torneoNombre ?? opts.torneoNombre ?? null,
        saldoAFavor: local.saldoAFavor ?? opts.saldoAFavor ?? null,
        partidosTorneoDetalle:
          local.partidosTorneoDetalle ?? opts.partidosTorneoDetalle ?? null,
        ticketCongelado: true,
      };
    }

    if (validas.length === 1) {
      const montoDesc = Math.max(
        Number(opts.montoDescuento) || 0,
        validas[0].montoDescuento || 0
      );
      const lineasDesdeNotas = lineasCobroDesdeNotasEmitidas(validas);
      const lineasUnica = debeUsarDesgloseFormularioTorneo(opts.origen, opts.lineas ?? [])
        ? opts.lineas ?? []
        : lineasDesdeNotas.length > 0
          ? lineasDesdeNotas
          : opts.lineas?.length
            ? opts.lineas
            : [
                {
                  id: 'unica',
                  concepto: validas[0].concepto,
                  monto:
                    validas[0].montoBruto ||
                    (validas[0].montoNeto || validas[0].esteAbono || 0) + montoDesc ||
                    0,
                },
              ];
      const unica = enriquecerNotaConDesglose(validas[0], {
        lineas: lineasUnica,
        notasEmitidas: validas,
        montoDescuento: montoDesc,
        descuentoLineaId: opts.descuentoLineaId,
        descuentosPorLinea: opts.descuentosPorLinea,
        sedeId: opts.sedeId,
        origen: opts.origen,
        metodoPago: opts.metodoPago,
        fechaPago: opts.fechaPago,
        pagadorNombre: opts.pagadorNombre,
        beneficiarioNombre: opts.beneficiarioNombre,
        alumnoId: opts.alumnoId,
        inscripcionCursoVeranoId: opts.inscripcionCursoVeranoId,
        tipoComprobante: opts.tipoComprobante,
        adeudoPendiente: opts.adeudoPendiente,
        adeudoDetalle: opts.adeudoDetalle,
        montoBrutoReferencia: opts.montoBrutoReferencia,
        equipoTorneoId: opts.equipoTorneoId,
        equipoTorneoNombre: opts.equipoTorneoNombre,
        torneoNombre: opts.torneoNombre,
        saldoAFavor: opts.saldoAFavor,
        partidosTorneoDetalle: opts.partidosTorneoDetalle,
      });
      const montoBrutoFinal = Math.max(
        opts.montoBrutoReferencia ?? 0,
        unica.montoBruto || 0,
        validas[0].montoBruto || 0,
        (unica.montoNeto || validas[0].montoNeto || 0) +
          Math.max(unica.montoDescuento || 0, montoDesc, validas[0].montoDescuento || 0)
      );
      const resultadoUnica = {
        ...unica,
        id: validas[0].id,
        folio: validas[0].folio,
        montoDescuento: Math.max(unica.montoDescuento || 0, montoDesc),
        montoBruto: montoBrutoFinal,
        montoNeto: Math.max(unica.montoNeto || 0, validas[0].montoNeto || 0),
        esteAbono: unica.esteAbono ?? validas[0].esteAbono,
        pagadoAcumulado: unica.pagadoAcumulado ?? validas[0].pagadoAcumulado,
        pendiente: unica.pendiente ?? validas[0].pendiente,
        adeudoPendiente: opts.adeudoPendiente ?? unica.adeudoPendiente,
        adeudoDetalle: opts.adeudoDetalle?.length
          ? [...opts.adeudoDetalle]
          : unica.adeudoDetalle,
        grupoCobroId: unica.grupoCobroId ?? validas[0].grupoCobroId,
        grupoCobroFolio: unica.grupoCobroFolio ?? validas[0].grupoCobroFolio,
        numeroAbono: unica.numeroAbono ?? validas[0].numeroAbono,
        pagadorNombre:
          opts.pagadorNombre ?? validas[0].pagadorNombre ?? unica.pagadorNombre ?? null,
        beneficiarioNombre:
          opts.beneficiarioNombre ??
          validas[0].beneficiarioNombre ??
          unica.beneficiarioNombre ??
          null,
        ticketCongelado: true,
      };
      const notaId = validas[0].id?.trim() ?? '';
      if (notaId && !notaId.startsWith('nota-local-') && !notaId.startsWith('nota-mock-')) {
        try {
          await this.guardarSnapshotTicketNota(notaId, ticketSnapshot);
        } catch {
          /* ticket visible en pantalla aunque falle persistencia */
        }
      }
      return resultadoUnica;
    }

    return enriquecerNotaConDesglose(null, {
      lineas: opts.lineas ?? [],
      notasEmitidas: validas,
      montoDescuento: opts.montoDescuento,
      descuentoLineaId: opts.descuentoLineaId,
      descuentosPorLinea: opts.descuentosPorLinea,
      sedeId: opts.sedeId,
      origen: opts.origen,
      metodoPago: opts.metodoPago,
      fechaPago: opts.fechaPago,
      pagadorNombre: opts.pagadorNombre,
      beneficiarioNombre: opts.beneficiarioNombre,
      alumnoId: opts.alumnoId,
      inscripcionCursoVeranoId: opts.inscripcionCursoVeranoId,
      tipoComprobante: opts.tipoComprobante,
      adeudoPendiente: opts.adeudoPendiente,
      adeudoDetalle: opts.adeudoDetalle,
      equipoTorneoId: opts.equipoTorneoId,
      equipoTorneoNombre: opts.equipoTorneoNombre,
      torneoNombre: opts.torneoNombre,
      saldoAFavor: opts.saldoAFavor,
      partidosTorneoDetalle: opts.partidosTorneoDetalle,
    });
  },

  /** GET /notas-pago/unificadas */
  async listNotasUnificadas(filters: ListNotasUnificadasFilters = {}): Promise<NotaPago[]> {
    const params = new URLSearchParams();
    if (filters.sedeId) params.set('sedeId', filters.sedeId);
    if (filters.tipoComprobante) params.set('tipoComprobante', filters.tipoComprobante);
    if (filters.origen) params.set('origen', filters.origen);
    if (filters.alumnoId) params.set('alumnoId', filters.alumnoId);
    if (filters.inscripcionCursoVeranoId) {
      params.set('inscripcionCursoVeranoId', filters.inscripcionCursoVeranoId);
    }
    if (filters.fechaDesde) params.set('fechaDesde', filters.fechaDesde);
    if (filters.fechaHasta) params.set('fechaHasta', filters.fechaHasta);
    const qs = params.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `${NOTAS_PAGO_ENDPOINT}/unificadas${qs ? `?${qs}` : ''}`
    );
    return parseNotasPago(data).map((n) => ({ ...n, unificada: true }));
  },

  /** GET /notas-pago/unificadas/:id */
  async getNotaUnificada(id: string): Promise<NotaPago> {
    const data = await makeRequest<unknown>(
      'GET',
      `${NOTAS_PAGO_ENDPOINT}/unificadas/${encodeURIComponent(id)}`
    );
    const nota =
      parseNotaPagoUnificada(data) ?? parseNotaPago(data);
    if (!nota) throw new Error('Nota unificada no encontrada.');
    return { ...nota, unificada: true };
  },

  /** GET /notas-pago/unificadas/:id/pdf o /unificadas/folio/:folio/pdf */
  async obtenerPdfNotaUnificada(opts: {
    id?: string;
    folio?: string;
    inline?: boolean;
  }): Promise<Blob> {
    const inline = opts.inline !== false ? 'true' : 'false';
    if (opts.id) {
      return fetchApiBlob(
        `${NOTAS_PAGO_ENDPOINT}/unificadas/${encodeURIComponent(opts.id)}/pdf`,
        { inline }
      );
    }
    if (opts.folio?.trim()) {
      return fetchApiBlob(
        `${NOTAS_PAGO_ENDPOINT}/unificadas/folio/${encodeURIComponent(opts.folio.trim())}/pdf`,
        { inline }
      );
    }
    throw new Error('Indica el id o folio de la nota unificada.');
  },

  /** POST /notas-pago/unificar/pdf — unifica, guarda y devuelve el PDF. */
  async obtenerPdfNotasUnificadas(
    body: NotasPagoMultiplesRequest,
    inline = true
  ): Promise<Blob> {
    const ids = (body.ids ?? []).map((id) => id.trim()).filter(Boolean);
    const folios = (body.folios ?? []).map((f) => f.trim()).filter(Boolean);
    const grupoCobroId = body.grupoCobroId?.trim() || undefined;
    if (!ids.length && !folios.length && !grupoCobroId) {
      throw new Error('Indica ids, folios o grupoCobroId para el PDF unificado.');
    }
    const payload: NotasPagoMultiplesRequest = {};
    if (ids.length) payload.ids = ids.slice(0, 50);
    if (folios.length) payload.folios = folios.slice(0, 50);
    if (grupoCobroId) payload.grupoCobroId = grupoCobroId;
    return fetchApiBlobPost(`${NOTAS_PAGO_ENDPOINT}/unificar/pdf`, payload, {
      inline: inline !== false ? 'true' : 'false',
    });
  },

  /** GET /notas-pago/:id/pdf o /folio/:folio/pdf */
  async obtenerPdfNotaPago(opts: {
    id?: string;
    folio?: string;
    movimientoId?: string;
    inline?: boolean;
  }): Promise<Blob> {
    const inline = opts.inline !== false ? 'true' : 'false';
    if (opts.id) {
      return fetchApiBlob(`${NOTAS_PAGO_ENDPOINT}/${encodeURIComponent(opts.id)}/pdf`, { inline });
    }
    if (opts.folio?.trim()) {
      return fetchApiBlob(
        `${NOTAS_PAGO_ENDPOINT}/folio/${encodeURIComponent(opts.folio.trim())}/pdf`,
        { inline }
      );
    }
    if (opts.movimientoId?.trim()) {
      return fetchApiBlob(
        `${NOTAS_PAGO_ENDPOINT}/movimiento/${encodeURIComponent(opts.movimientoId.trim())}/pdf`,
        { inline }
      );
    }
    throw new Error('Indica el id, folio o movimiento de la nota de comprobante.');
  },
};
