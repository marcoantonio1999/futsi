/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Enriquecimiento de notas antes de imprimir ticket (desglose, excedente, adeudo).
 */

import { ApiService } from '../api';
import type { NotaPago } from '../api/notasPagoMappers';
import { esFolioNotaUnificada } from '../api/notasPagoMappers';
import {
  clasificarLineasTicket,
  esConceptoExcedenteTicket,
  esNotaUnificadaPersistida,
  montoLineaTicket,
  type LineaNotaPago,
} from './cobroMultiple';
import { saldoPositivoCursoVerano } from './cursoVeranoCobros';
import { tarifaMensualDesdeMontosCatalogo } from './clavesIngresoCatalogo';
import {
  buildAdeudoTicketAcademia,
  sincronizarLineasSaldoGrupoNota,
} from './adeudoTicketAcademia';
import { buildDesgloseAdeudoTorneo, listarDeudasGrupoTorneo } from './torneoTicket';
import { formatMonto } from '../constants/pagos';

function idNotaPersistida(id?: string | null): boolean {
  const v = id?.trim() ?? '';
  return Boolean(v) && !v.startsWith('nota-local-') && !v.startsWith('nota-mock-');
}

function detalleEsFolioNota(detalle?: string | null): boolean {
  const d = detalle?.trim() ?? '';
  return /^NPU?-|^NEU?-|^NP-|^NE-/i.test(d);
}

function lineasTicketPobres(lineas: LineaNotaPago[] | undefined): boolean {
  if (!lineas?.length) return true;
  return !lineas.some(
    (l) =>
      (l.detalle && !detalleEsFolioNota(l.detalle)) ||
      l.saldoPendiente != null ||
      /\b(parcial|completo|pend\.)/i.test(l.detalle ?? '')
  );
}

/** Si el API solo trae folios, reconstruye una línea legible desde totales de la nota. */
function lineasTorneoDesdeNota(nota: NotaPago): LineaNotaPago[] {
  const bruto = Math.max(0, Number(nota.montoBruto) || 0);
  const neto = Math.max(0, Number(nota.montoNeto) || 0);
  const desc = Math.max(0, Number(nota.montoDescuento) || 0);
  const montoRef = bruto > 0 ? bruto : neto + desc;
  const detalle =
    desc > 0 ? `Desc. −${formatMonto(desc)}` : nota.conceptoDetalle?.trim() || null;
  return [
    {
      concepto: nota.concepto.trim() || 'Pago torneo',
      monto: montoRef > 0 ? montoRef : neto,
      montoNeto: neto > 0 ? neto : undefined,
      detalle,
    },
  ];
}

function lineaScore(l: LineaNotaPago): number {
  let s = 0;
  if (l.montoNeto != null) s += 4;
  if (l.detalle && !detalleEsFolioNota(l.detalle)) s += 3;
  if (l.saldoPendiente != null && l.saldoPendiente > 0) s += 2;
  if (/\b(parcial|completo|pend\.)/i.test(l.detalle ?? '')) s += 2;
  return s;
}

/** Prefiere líneas enriquecidas en cliente (cobro múltiple / torneo). */
function lineasMejorParaTicket(local: NotaPago, api: NotaPago): LineaNotaPago[] | undefined {
  const loc = local.lineas ?? [];
  const apiL = api.lineas ?? [];
  if (loc.length === 0) return apiL.length ? apiL : undefined;
  if (apiL.length === 0) return loc;

  if (local.origen === 'TORNEO') {
    const localRicher = loc.some(
      (l) =>
        l.montoNeto != null ||
        (l.detalle && !detalleEsFolioNota(l.detalle)) ||
        l.saldoPendiente != null
    );
    if (localRicher || loc.length >= apiL.length) return loc;
    return apiL.map((l) => normalizarLineaTicket(l, local.origen));
  }

  const localScore = loc.reduce((s, l) => s + lineaScore(l), 0);
  const apiScore = apiL.reduce((s, l) => s + lineaScore(l), 0);
  if (loc.length > apiL.length || localScore > apiScore) return loc;
  return apiL;
}

function mergeNotaDesdeApi(local: NotaPago, api: NotaPago): NotaPago {
  const apiCongelada = api.ticketCongelado === true;
  const lineas =
    apiCongelada && api.lineas?.length
      ? api.lineas
      : lineasMejorParaTicket(local, api);
  return {
    ...api,
    origen: local.origen || api.origen,
    concepto: local.concepto || api.concepto,
    lineas: lineas?.length ? lineas.map((l) => normalizarLineaTicket(l, local.origen || api.origen)) : api.lineas,
    montoBruto:
      Math.max(local.montoBruto || 0, api.montoBruto || 0) || local.montoBruto || api.montoBruto,
    montoNeto: Math.max(0, local.montoNeto || api.montoNeto || 0),
    montoDescuento: Math.max(local.montoDescuento || 0, api.montoDescuento || 0),
    esteAbono: local.esteAbono ?? api.esteAbono,
    pagadoAcumulado: local.pagadoAcumulado ?? api.pagadoAcumulado,
    pendiente: local.pendiente ?? api.pendiente,
    grupoCobroId: local.grupoCobroId ?? api.grupoCobroId,
    grupoCobroFolio: local.grupoCobroFolio ?? api.grupoCobroFolio,
    numeroAbono: local.numeroAbono ?? api.numeroAbono,
    metodoPago: local.metodoPago || api.metodoPago,
    fechaPago: local.fechaPago || api.fechaPago,
    beneficiarioNombre: local.beneficiarioNombre ?? api.beneficiarioNombre,
    pagadorNombre: local.pagadorNombre ?? api.pagadorNombre,
    contraparteNombre: local.contraparteNombre ?? api.contraparteNombre,
    alumno: local.alumno ?? api.alumno,
    equipoTorneoId: local.equipoTorneoId ?? api.equipoTorneoId,
    equipoTorneoNombre: local.equipoTorneoNombre ?? api.equipoTorneoNombre,
    torneoNombre: local.torneoNombre ?? api.torneoNombre,
    adeudoPendiente: apiCongelada
      ? api.adeudoPendiente
      : local.adeudoPendiente ?? api.adeudoPendiente,
    adeudoDetalle: apiCongelada && api.adeudoDetalle?.length
      ? api.adeudoDetalle
      : local.adeudoDetalle?.length
        ? local.adeudoDetalle
        : api.adeudoDetalle,
    saldoAFavor: local.saldoAFavor ?? api.saldoAFavor,
    // Cobro semanal: no desglose por partido en ticket.
    partidosTorneoDetalle:
      local.origen === 'TORNEO' || api.origen === 'TORNEO'
        ? undefined
        : local.partidosTorneoDetalle?.length
          ? local.partidosTorneoDetalle
          : api.partidosTorneoDetalle,
    unificada: api.unificada ?? local.unificada,
    ticketCongelado: apiCongelada || local.ticketCongelado,
  };
}

/** Solo anticipos sin mes asignado cuentan como saldo a favor (no abonos a mensualidad). */
function saldoAFavorDesdeExcedenteLineas(nota: NotaPago): number {
  if (!nota.lineas?.length) return 0;
  return Math.round(
    nota.lineas
      .filter(
        (l) =>
          l.esExcedente === true ||
          /^Anticipo(\s|$)/i.test(l.concepto.trim()) ||
          /^Adelanto\s+semana\b/i.test(l.concepto.trim())
      )
      .reduce((s, l) => s + montoLineaTicket(l), 0) * 100
  ) / 100;
}

async function completarSaldoAFavorNota(enriched: NotaPago): Promise<NotaPago> {
  // Torneo semanal: adeudo de semanas vencidas y adelantos futuros pueden coexistir.
  if (enriched.origen === 'TORNEO') return enriched;

  if ((enriched.adeudoPendiente ?? 0) > 0.009) {
    return { ...enriched, saldoAFavor: 0 };
  }
  if ((enriched.saldoAFavor ?? 0) > 0) return enriched;

  const desdeLineas = saldoAFavorDesdeExcedenteLineas(enriched);
  if (desdeLineas > 0) {
    return { ...enriched, saldoAFavor: desdeLineas };
  }

  if (
    enriched.origen === 'CURSO_VERANO' &&
    enriched.inscripcionCursoVeranoId &&
    enriched.cursoVeranoId
  ) {
    try {
      const adeudos = await ApiService.getAdeudosInscripcionCurso(
        enriched.cursoVeranoId,
        enriched.inscripcionCursoVeranoId
      );
      const saldo = saldoPositivoCursoVerano(adeudos);
      if (saldo && saldo.valorTotal > 0) {
        return {
          ...enriched,
          saldoAFavor: Math.round(saldo.valorTotal * 100) / 100,
        };
      }
    } catch {
      /* sin bloqueo */
    }
  }

  return enriched;
}

/** Carga detalle completo y adeudo para el ticket térmico. */
export async function prepararNotaParaTicket(nota: NotaPago): Promise<NotaPago> {
  const local = { ...nota };
  let enriched: NotaPago = { ...nota };

  if (idNotaPersistida(nota.id)) {
    try {
      if (nota.unificada || esFolioNotaUnificada(nota.folio) || esNotaUnificadaPersistida(nota)) {
        const fromApi = await ApiService.getNotaUnificada(nota.id);
        enriched = mergeNotaDesdeApi(local, fromApi);
      } else {
        const full = await ApiService.getNotaPago(nota.id);
        enriched = mergeNotaDesdeApi(local, full);
      }
    } catch {
      /* usar nota recibida */
    }
  }

  if (enriched.origen === 'TORNEO' && lineasTicketPobres(enriched.lineas)) {
    enriched = { ...enriched, lineas: lineasTorneoDesdeNota(enriched) };
  }

  if (enriched.lineas?.length) {
    enriched = {
      ...enriched,
      lineas: enriched.lineas.map((l) => normalizarLineaTicket(l, enriched.origen)),
    };
  } else if (enriched.origen === 'TORNEO') {
    enriched = { ...enriched, lineas: lineasTorneoDesdeNota(enriched) };
  }

  if (enriched.origen === 'ACADEMIA' && enriched.alumnoId && enriched.ticketCongelado !== true) {
    const faltaAdeudoDetalle = !(enriched.adeudoDetalle && enriched.adeudoDetalle.length > 0);
    if (faltaAdeudoDetalle) {
      try {
        const tarifaCatalogo = tarifaMensualDesdeMontosCatalogo();
        const ticketAdeudo = await buildAdeudoTicketAcademia(enriched.alumnoId, {
          tarifaMensual: tarifaCatalogo,
        });
        enriched = {
          ...enriched,
          adeudoPendiente: ticketAdeudo.adeudoPendiente,
          adeudoDetalle: ticketAdeudo.adeudoDetalle,
        };
      } catch {
        /* sin bloqueo de impresión */
      }
    }
  }

  if (
    enriched.grupoCobroId &&
    enriched.ticketCongelado !== true &&
    !(enriched.adeudoDetalle && enriched.adeudoDetalle.length > 0)
  ) {
    enriched = sincronizarLineasSaldoGrupoNota(enriched);
  }

  if (enriched.origen === 'TORNEO' && enriched.equipoTorneoId) {
    try {
      const hoja = await ApiService.getHojaEquipoTorneo(enriched.equipoTorneoId);
      const deudas = await listarDeudasGrupoTorneo(enriched.equipoTorneoId).catch(() => []);
      const ticket = buildDesgloseAdeudoTorneo(hoja, deudas);
      enriched = {
        ...enriched,
        equipoTorneoNombre: enriched.equipoTorneoNombre ?? hoja.nombreEquipo,
        torneoNombre: enriched.torneoNombre ?? hoja.torneo.nombre,
        beneficiarioNombre: enriched.beneficiarioNombre ?? hoja.nombreEquipo,
        adeudoPendiente: ticket.adeudoPendiente,
        adeudoDetalle: ticket.adeudoPendiente > 0.009 ? ticket.adeudoDetalle : [],
        saldoAFavor: ticket.saldoAFavor,
        partidosTorneoDetalle: undefined,
      };
    } catch {
      /* sin bloqueo de impresión */
    }
  }

  return completarSaldoAFavorNota(enriched);
}

function normalizarLineaTicket(
  l: LineaNotaPago,
  origen?: NotaPago['origen']
): LineaNotaPago {
  const detalle =
    l.detalle && detalleEsFolioNota(l.detalle) ? null : l.detalle;
  const montoNeto =
    l.montoNeto != null && Number.isFinite(Number(l.montoNeto))
      ? Math.round(Number(l.montoNeto) * 100) / 100
      : undefined;
  const monto =
    l.monto > 0
      ? Math.round(Number(l.monto) * 100) / 100
      : montoNeto ?? 0;

  return {
    ...l,
    concepto: l.concepto.trim(),
    monto,
    montoNeto: montoNeto ?? (monto > 0 ? monto : undefined),
    detalle,
    esExcedente:
      l.esExcedente ??
      (esConceptoExcedenteTicket(l.concepto, origen) ||
        (detalle != null && /excedente/i.test(detalle))),
  };
}

export { clasificarLineasTicket };
