/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Torneos — OpenAPI Filial PostgreSQL API
 * GET /torneos/buscar, GET /torneos/equipos/{equipoId}/hoja,
 * POST /torneos/equipos/{equipoId}/pagos
 */

import {
  HojaEquipoTorneo,
  MetodoPago,
  PagoTorneoRealizado,
  ResumenFinancieroTorneo,
  TorneoBusquedaResultado,
} from '../types';
import { parseNotaPagoResumen } from './notasPagoMappers';

/** Body de POST /torneos/equipos/{equipoId}/pagos (CreatePagoTorneoEquipoSchema). */
export interface PostPagoTorneoEquipoPayload {
  monto: number;
  fecha: string;
  metodoPago?: MetodoPago;
  concepto?: string;
  montoDescuento?: number;
  motivoDescuento?: string;
  grupoCobroId?: string;
  /** Llave admin/coord para descuento por alta tardía (torneo completo). */
  claveAutorizacion?: string;
}

function parseMonto(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Number(value) || 0;
  return 0;
}

function isoDateOnly(value: unknown): string {
  const raw = String(value || '');
  return raw.includes('T') ? raw.slice(0, 10) : raw;
}

export function mapPagoTorneoRealizado(raw: Record<string, unknown>): PagoTorneoRealizado {
  const nota = parseNotaPagoResumen(raw.notaPago);
  return {
    id: String(raw.id || ''),
    monto: parseMonto(raw.monto),
    montoDescuento: parseMonto(raw.montoDescuento),
    fecha: isoDateOnly(raw.fecha),
    metodoPago:
      (raw.metodoPago as MetodoPago) ||
      (nota?.metodoPago as MetodoPago) ||
      undefined,
    concepto: raw.concepto != null ? String(raw.concepto) : undefined,
    recibo: nota?.folio ?? (raw.recibo != null ? String(raw.recibo) : undefined),
    notaPagoId: nota?.id,
    notaUnificadaId: nota?.notaUnificada?.id,
    notaUnificadaFolio: nota?.notaUnificada?.folio,
    createdAt:
      raw.createdAt != null
        ? String(raw.createdAt)
        : raw.creadoEn != null
          ? String(raw.creadoEn)
          : undefined,
  };
}

export function mapBusquedaTorneoItem(raw: Record<string, unknown>): TorneoBusquedaResultado {
  return {
    id: String(raw.id || ''),
    tipo: raw.tipo === 'jugador' ? 'jugador' : 'equipo',
    equipoId: String(raw.equipoId || ''),
    jugadorMayorId: raw.jugadorMayorId ? String(raw.jugadorMayorId) : undefined,
    etiqueta: String(raw.etiqueta || ''),
    nombreEquipo: String(raw.nombreEquipo || ''),
    nombreTorneo: String(raw.nombreTorneo || ''),
    nombreRepresentante: raw.nombreRepresentante ? String(raw.nombreRepresentante) : undefined,
    jugadorNombre: raw.jugadorNombre ? String(raw.jugadorNombre) : undefined,
  };
}

export function parseBusquedaTorneosResponse(raw: unknown): TorneoBusquedaResultado[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => mapBusquedaTorneoItem(item as Record<string, unknown>));
  }
  if (typeof raw === 'object' && raw !== null) {
    const row = raw as Record<string, unknown>;
    if (Array.isArray(row.data)) {
      return parseBusquedaTorneosResponse(row.data);
    }
  }
  return [];
}

function mapResumenFinanciero(raw: Record<string, unknown>): ResumenFinancieroTorneo {
  const tipoPago = raw.tipoPago === 'SEMANAL' ? 'SEMANAL' : 'TORNEO_COMPLETO';
  const pagosRealizados = Array.isArray(raw.pagosRealizados)
    ? raw.pagosRealizados.map((p) => mapPagoTorneoRealizado(p as Record<string, unknown>))
    : [];
  const montoDescuentos = parseMonto(raw.montoDescuentos);
  const montoCuota = parseMonto(raw.montoCuota);
  const saldoAFavor = parseMonto(raw.saldoAFavor);

  if (tipoPago === 'SEMANAL') {
    const semanas = Array.isArray(raw.semanas)
      ? raw.semanas.map((s) => {
          const row = s as Record<string, unknown>;
          return {
            numero: Number(row.numero) || 0,
            fechaInicio: isoDateOnly(row.fechaInicio),
            fechaFin: isoDateOnly(row.fechaFin),
            esperado: parseMonto(row.esperado),
            pagado: parseMonto(row.pagado),
            falta: parseMonto(row.falta),
            cubierto: Boolean(row.cubierto),
            adelantado: Boolean(row.adelantado),
            etiqueta: String(row.etiqueta || `Semana ${row.numero || ''}`),
          };
        })
      : undefined;
    const adelantos = Array.isArray(raw.adelantos)
      ? raw.adelantos.map((a) => {
          const row = a as Record<string, unknown>;
          return {
            numero: Number(row.numero) || 0,
            etiqueta: String(row.etiqueta || `Adelanto semana ${row.numero || ''}`),
            monto: parseMonto(row.monto),
            fechaInicio: isoDateOnly(row.fechaInicio),
            fechaFin: isoDateOnly(row.fechaFin),
            completo: Boolean(row.completo),
          };
        })
      : undefined;
    return {
      tipoPago: 'SEMANAL',
      modoAdeudo: raw.modoAdeudo === 'SEMANAS' ? 'SEMANAS' : 'PARTIDOS',
      montoPartidosHastaLaFecha: parseMonto(raw.montoPartidosHastaLaFecha),
      partidos: Array.isArray(raw.partidos)
        ? raw.partidos.map((p) => {
            const row = p as Record<string, unknown>;
            return {
              id: String(row.id || ''),
              fecha: isoDateOnly(row.fecha ?? row.fechaHora),
              rival: String(row.rival || ''),
              monto: parseMonto(row.monto),
            };
          })
        : [],
      pagosRealizados,
      montoPagado: parseMonto(raw.montoPagado),
      montoDescuentos,
      montoAdeudado: parseMonto(raw.montoAdeudado),
      montoCuota: montoCuota > 0 ? montoCuota : undefined,
      saldoAFavor: saldoAFavor > 0 ? saldoAFavor : undefined,
      semanaActual:
        raw.semanaActual != null && Number(raw.semanaActual) > 0
          ? Number(raw.semanaActual)
          : undefined,
      adeudoSemanaActual:
        raw.adeudoSemanaActual != null
          ? parseMonto(raw.adeudoSemanaActual)
          : undefined,
      anclaSemana: raw.anclaSemana != null ? isoDateOnly(raw.anclaSemana) : undefined,
      semanas,
      adelantos,
    };
  }

  return {
    tipoPago: 'TORNEO_COMPLETO',
    montoTotalAPagar: parseMonto(raw.montoTotalAPagar),
    pagosRealizados,
    montoPagado: parseMonto(raw.montoPagado),
    montoDescuentos,
    montoAdeudado: parseMonto(raw.montoAdeudado),
    montoCuota: montoCuota > 0 ? montoCuota : undefined,
    saldoAFavor: saldoAFavor > 0 ? saldoAFavor : undefined,
  };
}

export function mapHojaEquipoTorneo(raw: Record<string, unknown>): HojaEquipoTorneo {
  const torneo = (raw.torneo as Record<string, unknown>) || {};
  const resumen = (raw.resumenFinanciero as Record<string, unknown>) || {};
  return {
    equipoId: String(raw.equipoId || ''),
    nombreEquipo: String(raw.nombreEquipo || ''),
    nombreRepresentante: String(raw.nombreRepresentante || ''),
    representanteTelefono: raw.representanteTelefono ? String(raw.representanteTelefono) : null,
    representanteEmail: raw.representanteEmail ? String(raw.representanteEmail) : null,
    torneo: {
      id: String(torneo.id || ''),
      nombre: String(torneo.nombre || ''),
      tipoPago: torneo.tipoPago === 'SEMANAL' ? 'SEMANAL' : 'TORNEO_COMPLETO',
      fechaInicio:
        torneo.fechaInicio != null && String(torneo.fechaInicio).trim()
          ? isoDateOnly(torneo.fechaInicio)
          : null,
      montoPartido:
        torneo.montoPartido != null && Number(torneo.montoPartido) > 0
          ? parseMonto(torneo.montoPartido)
          : null,
      montoInscripcion:
        torneo.montoInscripcion != null && Number(torneo.montoInscripcion) >= 0
          ? parseMonto(torneo.montoInscripcion)
          : null,
    },
    resumenFinanciero: mapResumenFinanciero(resumen),
    jugadores: Array.isArray(raw.jugadores)
      ? raw.jugadores.map((j) => {
          const row = j as Record<string, unknown>;
          return {
            id: String(row.id || ''),
            nombre: String(row.nombre || ''),
            apellido: String(row.apellido || ''),
            nombreCompleto: String(row.nombreCompleto || `${row.nombre} ${row.apellido}`),
            numeroCamiseta: row.numeroCamiseta != null ? Number(row.numeroCamiseta) : undefined,
          };
        })
      : [],
  };
}

export function parseHojaEquipoResponse(raw: unknown): HojaEquipoTorneo {
  if (typeof raw === 'object' && raw !== null && 'equipoId' in raw) {
    return mapHojaEquipoTorneo(raw as Record<string, unknown>);
  }
  if (typeof raw === 'object' && raw !== null && 'data' in raw) {
    return parseHojaEquipoResponse((raw as { data: unknown }).data);
  }
  throw new Error('Respuesta inválida de hoja de equipo.');
}

export function parsePagoTorneoResponse(
  raw: unknown,
  fallback?: PostPagoTorneoEquipoPayload
): PagoTorneoRealizado {
  if (typeof raw === 'object' && raw !== null && 'id' in raw) {
    return mapPagoTorneoRealizado(raw as Record<string, unknown>);
  }
  if (typeof raw === 'object' && raw !== null && 'data' in raw) {
    return parsePagoTorneoResponse((raw as { data: unknown }).data, fallback);
  }
  if (fallback) {
    return {
      id: `pago-${Date.now()}`,
      monto: fallback.monto,
      fecha: fallback.fecha,
      metodoPago: fallback.metodoPago,
      concepto: fallback.concepto,
    };
  }
  throw new Error('Respuesta inválida al registrar pago de torneo.');
}

export function buildPostPagoTorneoPayload(
  payload: PostPagoTorneoEquipoPayload
): PostPagoTorneoEquipoPayload {
  return {
    monto: payload.monto,
    fecha: payload.fecha,
    metodoPago: payload.metodoPago || 'EFECTIVO',
    ...(payload.concepto?.trim() ? { concepto: payload.concepto.trim() } : {}),
    ...((payload.montoDescuento ?? 0) > 0
      ? { montoDescuento: payload.montoDescuento }
      : {}),
    ...(payload.motivoDescuento?.trim()
      ? { motivoDescuento: payload.motivoDescuento.trim() }
      : {}),
    ...(payload.grupoCobroId ? { grupoCobroId: payload.grupoCobroId } : {}),
    ...(payload.claveAutorizacion?.trim()
      ? { claveAutorizacion: payload.claveAutorizacion.trim() }
      : {}),
  };
}
