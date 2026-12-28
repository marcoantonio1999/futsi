/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Notas de pago — GET /notas-pago, PDF por id o folio.
 */

import type { MetodoPago } from '../types';
import type { LineaNotaPago } from '../utils/cobroMultiple';
import {
  esConceptoExcedenteTicket,
  lineasNotaTicketDesdeNotasEmitidas,
  montoCobradoEnNota,
  montoLineaTicket,
  referenciaDeudaLineaNota,
} from '../utils/cobroMultiple';

export const NOTAS_PAGO_ENDPOINT = '/notas-pago';

export type OrigenNotaPago = 'ACADEMIA' | 'CURSO_VERANO' | 'TORNEO' | 'RENTA_CANCHA';

export type TipoComprobanteNota = 'PAGO' | 'EGRESO';

/** Resumen embebido en listados de gastos / movimientos. */
export interface NotaUnificadaResumen {
  id: string;
  folio: string;
  tipoComprobante?: TipoComprobanteNota;
}

export interface NotaPagoResumen {
  id: string;
  folio: string;
  tipoComprobante?: TipoComprobanteNota;
  movimientoId?: string | null;
  metodoPago?: MetodoPago;
  /** Si existe, el movimiento pertenece a un cobro/egreso múltiple persistido. */
  notaUnificada?: NotaUnificadaResumen | null;
}

export interface NotaPago {
  id: string;
  folio: string;
  tipoComprobante?: TipoComprobanteNota;
  origen: OrigenNotaPago;
  sedeId: string;
  sede?: { id: string; nombre: string } | null;
  alumnoId?: string | null;
  alumno?: { id: string; nombre: string; numeroCliente?: string | null } | null;
  inscripcionCursoVeranoId?: string | null;
  inscripcion?: {
    id: string;
    nombre: string;
    alumnoId?: string | null;
    numeroCliente?: string | null;
  } | null;
  cursoVeranoId?: string | null;
  cursoVeranoNombre?: string | null;
  pagoId?: string | null;
  pagoCursoVeranoId?: string | null;
  movimientoId?: string | null;
  concepto: string;
  conceptoDetalle?: string | null;
  /** Desglose por concepto cuando el cobro incluye varias líneas. */
  lineas?: LineaNotaPago[];
  /** Subtotal del cobro (grupo) antes de descuento. */
  montoBruto: number;
  /** Descuento aplicado al cobro/grupo. */
  montoDescuento: number;
  /** PENDIENTE hasta que coordinador o administrador autorice el descuento del cajero. */
  descuentoEstado?: 'PENDIENTE' | 'AUTORIZADO' | null;
  tipoJustificacionDescuento?: string | null;
  comentariosJustificacion?: string | null;
  /** Total neto del cobro (bruto − descuento). */
  montoNeto: number;
  /** Monto de esta operación / abono. */
  esteAbono?: number;
  /** Suma de abonos en efectivo del grupo. */
  pagadoAcumulado?: number;
  /** Pendiente del grupo tras este abono. */
  pendiente?: number;
  /** Grupo de cobro que liga abonos parciales y descuentos. */
  grupoCobroId?: string | null;
  /** Folio del grupo (p. ej. GC-2026-000001). */
  grupoCobroFolio?: string | null;
  /** Estado del grupo en el momento de la nota (PENDIENTE, ABIERTO, CUBIERTO, CANCELADO). */
  grupoCobroEstado?: string | null;
  /** Número de abono dentro del grupo (1, 2, …). */
  numeroAbono?: number | null;
  /** Mes al que aplica el pago (mensualidad), formato YYYY-MM. */
  mesAplicado?: string | null;
  metodoPago?: MetodoPago;
  fechaPago: string;
  /** Solo pagos: padre/tutor si existe (nunca el alumno/inscrito). */
  pagadorNombre?: string | null;
  /** Solo egresos de nómina coaches (COA / NOMINA_COACHES). */
  beneficiarioNombre?: string | null;
  /** Alias unificado del API (`pagadorNombre` o `beneficiarioNombre` según tipo). */
  contraparteNombre?: string | null;
  registradoPor?: { id: string; nombre: string } | null;
  createdAt: string;
  /**
   * True cuando este registro ES la nota unificada persistida (folio NPU-/NEU-).
   * PDF: GET /notas-pago/unificadas/:id/pdf
   */
  unificada?: boolean;
  /** Enlace a la unificada desde una nota individual (historial). */
  notaUnificada?: NotaUnificadaResumen | null;
  /** IDs de las notas incluidas en la unificación. */
  notasFuenteIds?: string[];
  /** Folios de las notas incluidas en la unificación. */
  notasFuenteFolios?: string[];
  /** Adeudo pendiente tras el cobro (ticket / academia). */
  adeudoPendiente?: number;
  /** Desglose por mes del adeudo pendiente. */
  adeudoDetalle?: ReadonlyArray<{ mes: string; mesLabel?: string; monto: number }>;
  /** Torneo — equipo cobrado. */
  equipoTorneoId?: string | null;
  equipoTorneoNombre?: string | null;
  torneoNombre?: string | null;
  /** Saldo a favor del equipo tras el cobro (anticipo). */
  saldoAFavor?: number | null;
  /** Torneo semanal — estado de cobro por partido tras este pago. */
  partidosTorneoDetalle?: ReadonlyArray<{
    id: string;
    mesLabel: string;
    montoCuota: number;
    montoCubierto: number;
    montoPendiente: number;
    estado: 'pagado' | 'parcial' | 'pendiente';
  }>;
  /** Ticket guardado en servidor; no recalcular adeudo/líneas al reimprimir. */
  ticketCongelado?: boolean;
}

export interface ListNotasPagoFilters {
  sedeId?: string;
  alumnoId?: string;
  inscripcionCursoVeranoId?: string;
  origen?: OrigenNotaPago;
  tipoComprobante?: TipoComprobanteNota;
  cursoVeranoId?: string;
  movimientoId?: string;
  fechaDesde?: string;
  fechaHasta?: string;
}

export interface ListNotasUnificadasFilters {
  sedeId?: string;
  tipoComprobante?: TipoComprobanteNota;
  origen?: OrigenNotaPago;
  alumnoId?: string;
  inscripcionCursoVeranoId?: string;
  fechaDesde?: string;
  fechaHasta?: string;
}

/** Body de POST /notas-pago/multiples, /unificar y /unificar/pdf */
export interface NotasPagoMultiplesRequest {
  ids?: string[];
  folios?: string[];
  grupoCobroId?: string;
  adeudoPendiente?: number;
  adeudoDetalle?: ReadonlyArray<{ mes: string; mesLabel?: string; monto: number }>;
  lineasTicket?: ReadonlyArray<{
    concepto: string;
    monto: number;
    montoNeto?: number;
    detalle?: string | null;
    saldoPendiente?: number | null;
    esExcedente?: boolean;
  }>;
}

export interface TicketSnapshotRequest {
  adeudoPendiente?: number;
  adeudoDetalle?: ReadonlyArray<{ mes: string; mesLabel?: string; monto: number }>;
  lineasTicket?: NotasPagoMultiplesRequest['lineasTicket'];
  /** Deuda total de referencia (descuento sobre deuda total del alumno). */
  montoBruto?: number;
  montoDescuento?: number;
}

/** Folio de comprobante unificado persistido (NPU- pagos, NEU- egresos). */
export function esFolioNotaUnificada(folio?: string | null): boolean {
  const f = folio?.trim().toUpperCase();
  return !!f && (f.startsWith('NPU-') || f.startsWith('NEU-'));
}

/** True si el comprobante es de egreso (NE-/NEU- o tipo EGRESO). */
export function esNotaEgresoComprobante(opts: {
  tipoComprobante?: string | null;
  folio?: string | null;
  notaUnificadaFolio?: string | null;
} | null | undefined): boolean {
  if (!opts) return false;
  if (String(opts.tipoComprobante || '').toUpperCase() === 'EGRESO') return true;
  const folio = (opts.folio || '').trim().toUpperCase();
  const uni = (opts.notaUnificadaFolio || '').trim().toUpperCase();
  return (
    folio.startsWith('NE-') ||
    folio.startsWith('NEU-') ||
    uni.startsWith('NE-') ||
    uni.startsWith('NEU-')
  );
}

/** Etiqueta del descuento en ticket y nota, según si ya fue autorizado. */
export function etiquetaDescuentoNota(nota: {
  descuentoEstado?: string | null;
}): string {
  if (nota.descuentoEstado === 'PENDIENTE') return 'Descuento por autorizar';
  if (nota.descuentoEstado === 'AUTORIZADO') return 'Descuento autorizado';
  return 'Descuento';
}

export function etiquetaTipoJustificacionCobro(tipo?: string | null): string {
  if (tipo === 'PERMISO') return 'Permiso';
  if (tipo === 'LESION') return 'Lesión';
  if (tipo === 'INGRESO_TARDIO') return 'Ingreso tardío';
  return '';
}

/** Título visible: multipago → «Nota del pago» / egreso → «Nota de egreso». */
export function etiquetaTipoNotaPago(
  nota: Pick<NotaPago, 'tipoComprobante' | 'unificada' | 'lineas'> | null | undefined
): string {
  const esEgreso = nota?.tipoComprobante === 'EGRESO';
  return esEgreso ? 'Nota de egreso' : 'Nota del pago';
}

/**
 * Oculta notas individuales de un cobro/egreso múltiple y deja una sola fila
 * por folio NPU-/NEU- (la «nota del pago»).
 * Si se pasan `unificadas`, se prefieren esas filas y se ocultan sus notas fuente.
 */
export function consolidarNotasPagoVisibles(
  notas: NotaPago[],
  unificadas: NotaPago[] = []
): NotaPago[] {
  const grupos = new Map<string, NotaPago[]>();
  const sueltas: NotaPago[] = [];
  const idsCubiertos = new Set<string>();
  const foliosCubiertos = new Set<string>();

  for (const u of unificadas) {
    if (u.notasFuenteIds) {
      for (const id of u.notasFuenteIds) idsCubiertos.add(id);
    }
    if (u.notasFuenteFolios) {
      for (const f of u.notasFuenteFolios) foliosCubiertos.add(f.trim().toUpperCase());
    }
  }

  for (const n of notas) {
    if (n.unificada || esFolioNotaUnificada(n.folio)) {
      sueltas.push(n);
      continue;
    }
    const key = (n.notaUnificada?.id || n.notaUnificada?.folio || '').trim();
    if (!key) {
      if (
        idsCubiertos.has(n.id) ||
        foliosCubiertos.has((n.folio || '').trim().toUpperCase())
      ) {
        continue;
      }
      sueltas.push(n);
      continue;
    }
    const g = grupos.get(key) ?? [];
    g.push(n);
    grupos.set(key, g);
  }

  const consolidadas: NotaPago[] = [];
  for (const [, grupo] of grupos) {
    const base = grupo[0]!;
    const uni = base.notaUnificada!;
    const esEgreso = base.tipoComprobante === 'EGRESO';
    const montoBruto = Math.round(grupo.reduce((s, n) => s + (n.montoBruto || 0), 0) * 100) / 100;
    // Un descuento por cobro: el mayor embebido (no 100×N conceptos).
    const montoDescuento =
      Math.round(
        Math.max(0, ...grupo.map((n) => Number(n.montoDescuento) || 0)) * 100
      ) / 100;
    const montoNeto = Math.round(grupo.reduce((s, n) => s + (n.montoNeto || 0), 0) * 100) / 100;
    consolidadas.push({
      ...base,
      id: uni.id || base.id,
      folio: uni.folio || base.folio,
      unificada: true,
      concepto:
        grupo.length > 1
          ? `${esEgreso ? 'Egreso' : 'Ingreso'} (${grupo.length} conceptos)`
          : base.concepto,
      montoBruto,
      montoDescuento,
      montoNeto,
      lineas: grupo.map((n) => ({
        concepto: n.concepto,
        monto: n.montoBruto || n.montoNeto,
      })),
      notasFuenteIds: grupo.map((n) => n.id),
      notasFuenteFolios: grupo.map((n) => n.folio),
      notaUnificada: null,
    });
  }

  const unificadasNormalizadas = unificadas.map((u) => {
    const nConceptos = u.notasFuenteIds?.length || u.notasFuenteFolios?.length || 0;
    const esEgreso = u.tipoComprobante === 'EGRESO';
    return {
      ...u,
      unificada: true as const,
      concepto:
        nConceptos > 1
          ? `${esEgreso ? 'Egreso' : 'Ingreso'} (${nConceptos} conceptos)`
          : u.concepto?.replace(/\s*unificado\b/i, '').trim() ||
            (esEgreso ? 'Nota de egreso' : 'Nota del pago'),
    };
  });

  const vistas = [...unificadasNormalizadas, ...consolidadas, ...sueltas];
  const porClave = new Map<string, NotaPago>();
  for (const n of vistas) {
    const k = (esFolioNotaUnificada(n.folio) ? n.folio : n.id || n.folio).trim();
    if (!porClave.has(k)) porClave.set(k, n);
  }
  return [...porClave.values()].sort(
    (a, b) =>
      b.fechaPago.localeCompare(a.fechaPago) || b.folio.localeCompare(a.folio)
  );
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v != null && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function unwrap(raw: unknown): unknown {
  const o = asRecord(raw);
  if (o && 'data' in o) return o.data;
  return raw;
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

export function parseNotaUnificadaResumen(raw: unknown): NotaUnificadaResumen | null {
  const o = asRecord(unwrap(raw));
  if (!o || o.id == null || o.folio == null) return null;
  const tipo = o.tipoComprobante != null ? String(o.tipoComprobante).toUpperCase() : '';
  return {
    id: String(o.id),
    folio: String(o.folio),
    tipoComprobante:
      tipo === 'EGRESO' ? 'EGRESO' : tipo === 'PAGO' ? 'PAGO' : undefined,
  };
}

export function parseNotaPagoResumen(raw: unknown): NotaPagoResumen | null {
  const o = asRecord(unwrap(raw));
  if (!o || o.id == null || o.folio == null) return null;
  const tipo = o.tipoComprobante != null ? String(o.tipoComprobante).toUpperCase() : '';
  const metodo = o.metodoPago != null ? String(o.metodoPago) : undefined;
  return {
    id: String(o.id),
    folio: String(o.folio),
    tipoComprobante:
      tipo === 'EGRESO' ? 'EGRESO' : tipo === 'PAGO' ? 'PAGO' : undefined,
    movimientoId: o.movimientoId != null ? String(o.movimientoId) : null,
    metodoPago: (metodo as MetodoPago) || undefined,
    notaUnificada: parseNotaUnificadaResumen(
      o.notaUnificada ?? o.nota_unificada ?? o.notaUnificadaResumen
    ),
  };
}

function strOrNull(v: unknown): string | null {
  if (v == null) return null;
  const t = String(v).trim();
  return t ? t : null;
}

export function parseNotaPago(raw: unknown): NotaPago | null {
  const o = asRecord(unwrap(raw));
  if (!o || o.id == null || o.folio == null) return null;
  const sede = asRecord(o.sede);
  const alumno = asRecord(o.alumno);
  const inscripcion = asRecord(o.inscripcion);
  const usuario = asRecord(o.registradoPor) ?? asRecord(o.usuario);
  const metodo = o.metodoPago != null ? String(o.metodoPago) : undefined;
  const tipoComp = o.tipoComprobante != null ? String(o.tipoComprobante).toUpperCase() : '';
  const grupo = asRecord(o.grupoCobro) ?? asRecord(o.grupo);
  const grupoCobroId =
    o.grupoCobroId != null
      ? String(o.grupoCobroId)
      : grupo?.id != null
        ? String(grupo.id)
        : null;
  const grupoCobroFolio =
    o.grupoCobroFolio != null
      ? String(o.grupoCobroFolio)
      : o.folioGrupo != null
        ? String(o.folioGrupo)
        : grupo?.folio != null
          ? String(grupo.folio)
          : null;
  const grupoCobroEstado =
    o.grupoCobroEstado != null
      ? String(o.grupoCobroEstado)
      : grupo?.estado != null
        ? String(grupo.estado)
        : null;
  const numeroAbonoRaw = o.numeroAbono ?? o.abono ?? grupo?.numeroAbono;
  const numeroAbono =
    numeroAbonoRaw != null && numeroAbonoRaw !== ''
      ? Math.max(0, Math.floor(num(numeroAbonoRaw)))
      : null;
  const brutoGrupo = grupo ? num(grupo.montoBruto) : 0;
  const netoGrupo = grupo ? num(grupo.montoNeto) : 0;
  const descGrupo = grupo ? num(grupo.montoDescuento) : 0;
  const brutoNota = num(o.montoBruto ?? o.totalBruto);
  const netoNota = num(o.montoNeto ?? o.totalNeto);
  const descNota = num(o.montoDescuento ?? o.totalDescuento);
  const esteAbonoRaw =
    o.esteAbono ??
    o.montoAbono ??
    o.abonoMonto ??
    o.montoOperacion ??
    o.pagoFinal;
  const esteAbonoExplicito =
    esteAbonoRaw != null && esteAbonoRaw !== '' ? num(esteAbonoRaw) : null;
  const esteAbono =
    esteAbonoExplicito != null && esteAbonoExplicito > 0
      ? esteAbonoExplicito
      : grupoCobroId
        ? undefined
        : netoNota > 0
          ? netoNota
          : undefined;
  const pagadoAcumuladoRaw =
    o.pagadoAcumulado ?? o.montoPagadoAcumulado ?? o.montoPagado ?? grupo?.montoPagado;
  const pagadoAcumulado =
    pagadoAcumuladoRaw != null && pagadoAcumuladoRaw !== ''
      ? num(pagadoAcumuladoRaw)
      : undefined;
  const pendienteRaw =
    o.pendiente ?? o.montoPendiente ?? o.saldoPendiente ?? grupo?.pendiente;
  const pendiente =
    pendienteRaw != null && pendienteRaw !== '' ? num(pendienteRaw) : undefined;
  const origenRaw = String(o.origen ?? '').toUpperCase();
  const origen: OrigenNotaPago =
    origenRaw === 'CURSO_VERANO'
      ? 'CURSO_VERANO'
      : origenRaw === 'TORNEO'
        ? 'TORNEO'
        : origenRaw === 'RENTA_CANCHA'
          ? 'RENTA_CANCHA'
          : 'ACADEMIA';
  const lineasRaw = Array.isArray(o.lineas)
    ? o.lineas
    : Array.isArray(o.items)
      ? o.items
      : Array.isArray(o.desglose)
        ? o.desglose
        : [];
  const lineas = lineasRaw
    .map((raw): LineaNotaPago | null => {
      const li = asRecord(raw);
      if (!li) return null;
      const concepto = String(li.concepto ?? li.label ?? li.descripcion ?? '').trim();
      const montoBruto = num(li.montoBruto ?? li.monto ?? li.importe ?? li.total);
      const montoNeto = num(li.montoNeto ?? li.neto ?? li.montoBruto ?? li.monto);
      const monto = montoBruto > 0 ? montoBruto : montoNeto;
      if (!concepto || !(monto > 0 || montoNeto > 0)) return null;
      const detalleRaw =
        li.detalle != null
          ? String(li.detalle)
          : li.conceptoDetalle != null
            ? String(li.conceptoDetalle)
            : li.folio != null
              ? String(li.folio)
              : li.semana != null
                ? String(li.semana)
                : li.mes != null
                  ? String(li.mes)
                  : li.fecha != null
                    ? String(li.fecha).slice(0, 10)
                    : null;
      return {
        concepto,
        monto: monto > 0 ? monto : montoNeto,
        montoNeto: montoNeto > 0 ? montoNeto : monto > 0 ? monto : undefined,
        detalle: detalleRaw,
        esExcedente:
          li.esExcedente === true ||
          esConceptoExcedenteTicket(concepto, origen) ||
          (detalleRaw != null && /excedente/i.test(detalleRaw)),
      };
    })
    .filter((l): l is LineaNotaPago => l != null);
  const lineasTicketPersistidas = Array.isArray(o.lineasTicket)
    ? o.lineasTicket
        .map((raw): LineaNotaPago | null => {
          const li = asRecord(raw);
          if (!li) return null;
          const concepto = String(li.concepto ?? '').trim();
          const cobrado = num(li.montoNeto ?? li.monto);
          if (!concepto || cobrado <= 0) return null;
          const bruto = num(li.monto);
          return {
            concepto,
            monto: bruto > 0 ? bruto : cobrado,
            montoNeto: cobrado,
            detalle: li.detalle != null ? String(li.detalle) : null,
            saldoPendiente:
              li.saldoPendiente != null && li.saldoPendiente !== ''
                ? num(li.saldoPendiente)
                : undefined,
            esExcedente: li.esExcedente === true,
          };
        })
        .filter((l): l is LineaNotaPago => l != null)
    : [];
  const ticketCongelado =
    o.ticketCongelado === true ||
    lineasTicketPersistidas.length > 0 ||
    Array.isArray(o.adeudoDetalle);
  const lineasFinales =
    ticketCongelado && lineasTicketPersistidas.length
      ? lineasTicketPersistidas
      : lineas.length
        ? lineas
        : lineasTicketPersistidas;
  return {
    id: String(o.id),
    folio: String(o.folio),
    tipoComprobante:
      tipoComp === 'EGRESO' ? 'EGRESO' : tipoComp === 'PAGO' ? 'PAGO' : undefined,
    origen,
    sedeId: o.sedeId != null ? String(o.sedeId) : '',
    sede: sede?.id
      ? { id: String(sede.id), nombre: String(sede.nombre ?? '') }
      : null,
    alumnoId: o.alumnoId != null ? String(o.alumnoId) : null,
    alumno: alumno?.id
      ? {
          id: String(alumno.id),
          nombre: String(alumno.nombre ?? ''),
          numeroCliente:
            alumno.numeroCliente != null ? String(alumno.numeroCliente) : null,
        }
      : null,
    inscripcionCursoVeranoId:
      o.inscripcionCursoVeranoId != null ? String(o.inscripcionCursoVeranoId) : null,
    inscripcion: inscripcion?.id
      ? {
          id: String(inscripcion.id),
          nombre: String(inscripcion.nombre ?? ''),
          alumnoId: inscripcion.alumnoId != null ? String(inscripcion.alumnoId) : null,
          numeroCliente:
            inscripcion.numeroCliente != null ? String(inscripcion.numeroCliente) : null,
        }
      : null,
    cursoVeranoId: o.cursoVeranoId != null ? String(o.cursoVeranoId) : null,
    cursoVeranoNombre: o.cursoVeranoNombre != null ? String(o.cursoVeranoNombre) : null,
    pagoId: o.pagoId != null ? String(o.pagoId) : null,
    pagoCursoVeranoId:
      o.pagoCursoVeranoId != null ? String(o.pagoCursoVeranoId) : null,
    movimientoId: o.movimientoId != null ? String(o.movimientoId) : null,
    concepto: String(o.concepto ?? ''),
    conceptoDetalle: o.conceptoDetalle != null ? String(o.conceptoDetalle) : null,
    lineas: lineasFinales.length ? lineasFinales : undefined,
    montoBruto: brutoGrupo > 0 ? brutoGrupo : brutoNota > 0 ? brutoNota : netoNota + descNota,
    // Nota individual: descuento de la nota; grupo solo en 1er abono si la nota no trae.
    montoDescuento:
      descNota > 0
        ? descNota
        : grupoCobroId && (numeroAbono == null || numeroAbono <= 1)
          ? descGrupo
          : 0,
    descuentoEstado:
      o.descuentoEstado === 'PENDIENTE' || o.descuentoEstado === 'AUTORIZADO'
        ? o.descuentoEstado
        : null,
    tipoJustificacionDescuento:
      o.tipoJustificacionDescuento != null ? String(o.tipoJustificacionDescuento) : null,
    comentariosJustificacion:
      o.comentariosJustificacion != null ? String(o.comentariosJustificacion) : null,
    montoNeto:
      grupoCobroId && netoGrupo > 0
        ? netoGrupo
        : netoNota > 0
          ? netoNota
          : Math.max(0, brutoNota - descNota),
    esteAbono,
    pagadoAcumulado,
    pendiente,
    grupoCobroId,
    grupoCobroFolio,
    grupoCobroEstado,
    numeroAbono: numeroAbono && numeroAbono > 0 ? numeroAbono : null,
    mesAplicado:
      o.mesAplicado != null
        ? String(o.mesAplicado).slice(0, 7)
        : o.pago && typeof o.pago === 'object' && (o.pago as Record<string, unknown>).mesAplicado != null
          ? String((o.pago as Record<string, unknown>).mesAplicado).slice(0, 7)
          : null,
    metodoPago: (metodo as MetodoPago) || undefined,
    fechaPago: String(o.fechaPago ?? o.fecha ?? '').slice(0, 10),
    pagadorNombre: strOrNull(o.pagadorNombre),
    beneficiarioNombre:
      tipoComp === 'EGRESO' && (origen === 'ACADEMIA' || origen === 'CURSO_VERANO')
        ? null
        : strOrNull(o.beneficiarioNombre ?? o.beneficiario),
    contraparteNombre:
      tipoComp === 'EGRESO' && (origen === 'ACADEMIA' || origen === 'CURSO_VERANO')
        ? null
        : strOrNull(
            o.contraparteNombre ??
              (tipoComp === 'EGRESO'
                ? o.beneficiarioNombre ?? o.beneficiario ?? o.pagadorNombre
                : o.pagadorNombre ?? o.beneficiarioNombre)
          ),
    registradoPor: usuario?.id
      ? { id: String(usuario.id), nombre: String(usuario.nombre ?? '') }
      : null,
    createdAt: String(o.createdAt ?? new Date().toISOString()),
    unificada: esFolioNotaUnificada(String(o.folio)) || o.unificada === true || undefined,
    notaUnificada: parseNotaUnificadaResumen(
      o.notaUnificada ?? o.nota_unificada ?? o.notaUnificadaResumen
    ),
    notasFuenteIds: Array.isArray(o.notasFuenteIds)
      ? o.notasFuenteIds.map(String).filter(Boolean)
      : Array.isArray(o.ids)
        ? o.ids.map(String).filter(Boolean)
        : undefined,
    notasFuenteFolios: Array.isArray(o.notasFuenteFolios)
      ? o.notasFuenteFolios.map(String).filter(Boolean)
      : Array.isArray(o.folios)
        ? o.folios.map(String).filter(Boolean)
        : undefined,
    adeudoPendiente:
      o.adeudoPendiente != null && o.adeudoPendiente !== ''
        ? num(o.adeudoPendiente)
        : undefined,
    adeudoDetalle: Array.isArray(o.adeudoDetalle)
      ? o.adeudoDetalle
          .map((raw): { mes: string; mesLabel?: string; monto: number } | null => {
            const d = asRecord(raw);
            if (!d) return null;
            const mes = String(d.mes ?? '').trim();
            const monto = num(d.monto);
            if (!mes || monto < 0) return null;
            return {
              mes,
              mesLabel: d.mesLabel != null ? String(d.mesLabel) : undefined,
              monto,
            };
          })
          .filter((d): d is { mes: string; mesLabel?: string; monto: number } => d != null)
      : undefined,
    ticketCongelado,
  };
}

export function parseNotasPago(raw: unknown): NotaPago[] {
  const data = unwrap(raw);
  const lista = Array.isArray(data) ? data : [];
  return lista.map(parseNotaPago).filter((n): n is NotaPago => n != null);
}

/**
 * Respuesta de POST /notas-pago/unificar — comprobante consolidado con desglose.
 * Tolera id/folio sintéticos si el backend no los envía.
 */
export function parseNotaPagoUnificada(
  raw: unknown,
  fuente?: { ids?: string[]; folios?: string[] }
): NotaPago | null {
  const o = asRecord(unwrap(raw));
  if (!o) return null;

  const base = parseNotaPago(
    o.id != null && o.folio != null
      ? o
      : {
          ...o,
          id: o.id ?? `nota-unificada-${Date.now()}`,
          folio:
            o.folio ??
            (Array.isArray(o.folios) && o.folios.length
              ? o.folios.map(String).join(' · ')
              : fuente?.folios?.length
                ? fuente.folios.join(' · ')
                : `NP-UNIFICADA-${Date.now()}`),
        }
  );
  if (!base) return null;

  const idsFuente =
    (Array.isArray(o.ids) ? o.ids.map(String) : null) ??
    (Array.isArray(o.notaIds) ? o.notaIds.map(String) : null) ??
    fuente?.ids ??
    base.notasFuenteIds;
  const foliosFuente =
    (Array.isArray(o.folios) ? o.folios.map(String) : null) ??
    (Array.isArray(o.foliosIncluidos) ? o.foliosIncluidos.map(String) : null) ??
    fuente?.folios ??
    base.notasFuenteFolios;

  // Si no hay lineas, construirlas desde notas anidadas o líneas del API unificado.
  let lineas = base.lineas;
  if ((!lineas || lineas.length === 0) && Array.isArray(o.lineas) && o.lineas.length) {
    lineas = o.lineas
      .map((raw): LineaNotaPago | null => {
        const li = asRecord(raw);
        if (!li) return null;
        const concepto = String(li.concepto ?? '').trim();
        const cobrado = num(
          li.esteAbono ??
            li.montoAbono ??
            li.montoNeto ??
            li.montoBruto ??
            li.monto
        );
        if (!concepto || cobrado <= 0) return null;
        const ref = referenciaDeudaLineaNota({
          montoBruto: num(li.montoBruto) || undefined,
          montoNeto: cobrado,
          esteAbono: num(li.esteAbono ?? li.montoAbono) || undefined,
          pendiente: li.pendiente != null ? num(li.pendiente) : undefined,
          pagadoAcumulado:
            li.pagadoAcumulado != null ? num(li.pagadoAcumulado) : undefined,
          grupoCobroId: li.grupoCobroId != null ? String(li.grupoCobroId) : null,
          mesAplicado:
            li.mesAplicado != null
              ? String(li.mesAplicado).slice(0, 7)
              : li.mes != null
                ? String(li.mes).slice(0, 7)
                : null,
        });
        const numeroAbono =
          li.numeroAbono != null && li.numeroAbono !== '' ? num(li.numeroAbono) : null;
        const grupoFolio =
          li.grupoCobroFolio != null ? String(li.grupoCobroFolio).trim() : '';
        const mesTicket =
          li.mesAplicado != null
            ? String(li.mesAplicado).slice(0, 7)
            : li.mes != null
              ? String(li.mes).slice(0, 7)
              : null;
        const detalleExtra = [
          mesTicket,
          numeroAbono != null && numeroAbono > 0 ? `Abono ${numeroAbono}` : null,
          grupoFolio || null,
        ].filter(Boolean);
        const detalleBase =
          li.conceptoDetalle != null
            ? String(li.conceptoDetalle)
            : li.folio != null
              ? String(li.folio)
              : null;
        const detalle = [detalleBase, detalleExtra.length ? detalleExtra.join(' · ') : null]
          .filter(Boolean)
          .join(' · ');
        const montoReferencia =
          ref.deudaRef > ref.cobrado + 0.009 ? ref.deudaRef : ref.cobrado;
        return {
          concepto,
          monto: montoReferencia,
          montoNeto: ref.cobrado,
          saldoPendiente: ref.saldoPendiente,
          detalle: detalle || null,
          esExcedente: esConceptoExcedenteTicket(concepto, base.origen),
        };
      })
      .filter((l): l is LineaNotaPago => l != null);
  }
  if ((!lineas || lineas.length === 0) && Array.isArray(o.notas)) {
    const notasParseadas = o.notas
      .map((n) => parseNotaPago(n))
      .filter((n): n is NotaPago => n != null);
    const desdeNotas = lineasNotaTicketDesdeNotasEmitidas(notasParseadas);
    if (desdeNotas.length > 0) {
      lineas = desdeNotas;
    } else {
      lineas = notasParseadas
        .map((nota): LineaNotaPago | null => {
          const ref = referenciaDeudaLineaNota(nota);
          if (ref.cobrado <= 0) return null;
          const montoReferencia =
            ref.deudaRef > ref.cobrado + 0.009 ? ref.deudaRef : ref.cobrado;
          return {
            concepto: nota.concepto || 'Pago',
            monto: montoReferencia,
            montoNeto: ref.cobrado,
            saldoPendiente: ref.saldoPendiente,
            detalle: nota.folio,
            esExcedente: esConceptoExcedenteTicket(nota.concepto || '', base.origen),
          };
        })
        .filter((l): l is LineaNotaPago => l != null);
    }
  }

  const lineasFinales = lineas?.length ? lineas : base.lineas;
  const totalDesdeLineas =
    lineasFinales && lineasFinales.length
      ? Math.round(
          lineasFinales.reduce((s, l) => s + montoLineaTicket(l), 0) * 100
        ) / 100
      : 0;
  const totalNetoApi = num(o.totalNeto ?? base.montoNeto);
  const totalCobrado =
    totalDesdeLineas > 0
      ? totalDesdeLineas
      : totalNetoApi > 0
        ? totalNetoApi
        : base.montoNeto;

  return {
    ...base,
    lineas: lineasFinales,
    montoBruto: totalCobrado,
    montoNeto: totalCobrado,
    esteAbono: totalCobrado,
    unificada: true,
    notasFuenteIds: idsFuente?.filter(Boolean),
    notasFuenteFolios: foliosFuente?.filter(Boolean),
  };
}

/** Índice pago curso verano → nota (folio + id para PDF). */
export function mapNotasPorPagoCursoVerano(notas: NotaPago[]): Map<string, Pick<NotaPago, 'id' | 'folio'>> {
  const map = new Map<string, Pick<NotaPago, 'id' | 'folio'>>();
  for (const n of notas) {
    if (n.pagoCursoVeranoId) {
      map.set(n.pagoCursoVeranoId, { id: n.id, folio: n.folio });
    }
  }
  return map;
}
