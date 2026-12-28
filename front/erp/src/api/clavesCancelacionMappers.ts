/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Claves de autorización para cancelación de pagos — Swagger Admin / Movimientos
 */

export type TipoPagoCancelable =
  | 'ACADEMIA'
  | 'CURSO_VERANO'
  | 'TORNEO'
  | 'RENTA_CANCHA'
  | 'EGRESO';

export type EstadoAutorizacionClave =
  | 'PENDIENTE'
  | 'USADA'
  | 'EXPIRADA'
  | 'REVOCADA';

export type PropositoClaveAutorizacion = 'CANCELACION_PAGO' | 'DESCUENTO_COBRO';

export interface ClaveGenerada {
  clave: string;
  longitud: number;
  incluirSimbolos?: boolean;
}

export interface AutorizacionClaveCancelacion {
  id: string;
  estado: EstadoAutorizacionClave;
  proposito: PropositoClaveAutorizacion;
  horasValidez: number;
  expiraEn?: string | null;
  creadoEn?: string | null;
  usadoEn?: string | null;
  revocadoEn?: string | null;
  creadoPor?: string | null;
  usadoPor?: string | null;
}

export interface CancelarPagoResult {
  tipo: TipoPagoCancelable;
  pagoId: string;
  mensaje?: string;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function unwrap(raw: unknown): unknown {
  const o = asRecord(raw);
  if (o && 'data' in o) return o.data;
  return raw;
}

function normEstado(v: unknown): EstadoAutorizacionClave {
  const s = v != null ? String(v).toUpperCase() : '';
  if (s === 'USADA' || s === 'EXPIRADA' || s === 'REVOCADA' || s === 'PENDIENTE') {
    return s;
  }
  return 'PENDIENTE';
}

export function parseClaveGenerada(raw: unknown): ClaveGenerada | null {
  const o = asRecord(unwrap(raw));
  if (!o || o.clave == null) return null;
  return {
    clave: String(o.clave),
    longitud: Number(o.longitud) || String(o.clave).length,
    incluirSimbolos: o.incluirSimbolos !== false,
  };
}

function normProposito(v: unknown): PropositoClaveAutorizacion {
  const s = v != null ? String(v).toUpperCase() : '';
  if (s === 'DESCUENTO_COBRO') return 'DESCUENTO_COBRO';
  return 'CANCELACION_PAGO';
}

export function parseAutorizacionClaveCancelacion(raw: unknown): AutorizacionClaveCancelacion | null {
  const o = asRecord(raw);
  if (!o || o.id == null) return null;
  return {
    id: String(o.id),
    estado: normEstado(o.estado),
    proposito: normProposito(o.proposito),
    horasValidez: Number(o.horasValidez ?? o.validezHoras ?? 8) || 8,
    expiraEn: o.expiraEn != null ? String(o.expiraEn) : o.expiresAt != null ? String(o.expiresAt) : o.expiraAt != null ? String(o.expiraAt) : null,
    creadoEn: o.creadoEn != null ? String(o.creadoEn) : o.createdAt != null ? String(o.createdAt) : null,
    usadoEn: o.usadoEn != null ? String(o.usadoEn) : o.usedAt != null ? String(o.usedAt) : o.usadoAt != null ? String(o.usadoAt) : null,
    revocadoEn:
      o.revocadoEn != null ? String(o.revocadoEn) : o.revokedAt != null ? String(o.revokedAt) : null,
    creadoPor:
      o.creadoPor != null
        ? String(o.creadoPor)
        : asRecord(o.creadoPorUsuario)?.nombre != null
          ? String(asRecord(o.creadoPorUsuario)!.nombre)
          : asRecord(o.creador)?.nombre != null
            ? String(asRecord(o.creador)!.nombre)
            : null,
    usadoPor:
      o.usadoPor != null
        ? String(o.usadoPor)
        : asRecord(o.usadoPorUsuario)?.nombre != null
          ? String(asRecord(o.usadoPorUsuario)!.nombre)
          : asRecord(o.usuarioUso)?.nombre != null
            ? String(asRecord(o.usuarioUso)!.nombre)
            : null,
  };
}

export function parseAutorizacionesClaveCancelacion(raw: unknown): AutorizacionClaveCancelacion[] {
  const data = unwrap(raw);
  const lista = Array.isArray(data)
    ? data
    : Array.isArray(asRecord(data)?.autorizaciones)
      ? (asRecord(data)!.autorizaciones as unknown[])
      : Array.isArray(asRecord(data)?.items)
        ? (asRecord(data)!.items as unknown[])
        : [];
  return lista
    .map(parseAutorizacionClaveCancelacion)
    .filter((a): a is AutorizacionClaveCancelacion => a != null);
}

export function parseCancelarPagoResult(raw: unknown): CancelarPagoResult {
  const o = asRecord(unwrap(raw)) ?? {};
  return {
    tipo: ([
      'ACADEMIA',
      'CURSO_VERANO',
      'TORNEO',
      'RENTA_CANCHA',
      'EGRESO',
    ].includes(String(o.tipo))
      ? String(o.tipo)
      : 'ACADEMIA') as TipoPagoCancelable,
    pagoId: o.pagoId != null ? String(o.pagoId) : '',
    mensaje: o.mensaje != null ? String(o.mensaje) : undefined,
  };
}

export interface PersonaCancelacionRef {
  id: string;
  nombre: string;
  email?: string | null;
  rol?: string | null;
}

/** Ítem de GET /pagos/cancelaciones (CancelacionHistorialItem). */
export interface CancelacionHistorialItem {
  id: string;
  tipo: TipoPagoCancelable;
  pagoId: string;
  movimientoId: string | null;
  notaPagoId: string | null;
  folio: string | null;
  conceptoSnapshot: string | null;
  personaSnapshot: string | null;
  loteId: string | null;
  solicitudCancelacionId: string | null;
  claveAutorizacionId: string | null;
  monto: number;
  montoDescuento: number;
  motivo: string | null;
  canceladoPor: PersonaCancelacionRef | null;
  autorizadoPor: PersonaCancelacionRef | null;
  canceladoAt: string;
  origenModulo?: 'ACADEMIA' | 'TORNEO' | 'CURSO_VERANO' | 'RENTA_CANCHA' | null;
  sedeId?: string | null;
}

/** Cancelación agrupada (1 cobro/egreso → N conceptos). */
export interface CancelacionHistorialGrupo {
  id: string;
  tipo: TipoPagoCancelable;
  folio: string | null;
  personaSnapshot: string | null;
  monto: number;
  montoDescuento: number;
  motivo: string | null;
  canceladoPor: PersonaCancelacionRef | null;
  autorizadoPor: PersonaCancelacionRef | null;
  canceladoAt: string;
  origenModulo?: 'ACADEMIA' | 'TORNEO' | 'CURSO_VERANO' | 'RENTA_CANCHA' | null;
  sedeId?: string | null;
  conceptos: CancelacionHistorialItem[];
}

function claveGrupoCancelacion(item: CancelacionHistorialItem): string {
  if (item.loteId) return `lote:${item.loteId}`;
  if (item.solicitudCancelacionId) return `sol:${item.solicitudCancelacionId}`;
  if (item.claveAutorizacionId) return `clave:${item.claveAutorizacionId}`;
  // Legacy admin-directo multi-concepto: mismo segundo + motivo + quien canceló.
  const segundo = item.canceladoAt ? item.canceladoAt.slice(0, 19) : '';
  return `legacy:${item.tipo}|${item.canceladoPor?.id || ''}|${item.motivo || ''}|${segundo}`;
}

export function agruparCancelacionesHistorial(
  items: CancelacionHistorialItem[]
): CancelacionHistorialGrupo[] {
  const orden: string[] = [];
  const map = new Map<string, CancelacionHistorialItem[]>();

  for (const item of items) {
    const key = claveGrupoCancelacion(item);
    const lista = map.get(key);
    if (lista) {
      lista.push(item);
    } else {
      map.set(key, [item]);
      orden.push(key);
    }
  }

  return orden.map((key) => {
    const conceptos = (map.get(key) || []).slice().sort((a, b) =>
      a.canceladoAt.localeCompare(b.canceladoAt)
    );
    const head = conceptos[0]!;
    const folioUnico = [...new Set(conceptos.map((c) => c.folio).filter(Boolean))] as string[];
    return {
      id: head.loteId || head.solicitudCancelacionId || head.claveAutorizacionId || head.id,
      tipo: head.tipo,
      folio:
        folioUnico.length === 1
          ? folioUnico[0]!
          : folioUnico.length > 1
            ? `${folioUnico[0]} +${folioUnico.length - 1}`
            : null,
      personaSnapshot:
        conceptos.find((c) => c.personaSnapshot)?.personaSnapshot ?? null,
      monto: conceptos.reduce((s, c) => s + (Number(c.monto) || 0), 0),
      montoDescuento: conceptos.reduce((s, c) => s + (Number(c.montoDescuento) || 0), 0),
      motivo: head.motivo,
      canceladoPor: head.canceladoPor,
      autorizadoPor: head.autorizadoPor,
      canceladoAt: head.canceladoAt,
      origenModulo: head.origenModulo,
      sedeId: head.sedeId,
      conceptos,
    };
  });
}

function parsePersonaRef(raw: unknown): PersonaCancelacionRef | null {
  const o = asRecord(raw);
  if (!o || o.id == null) return null;
  return {
    id: String(o.id),
    nombre: o.nombre != null ? String(o.nombre) : '',
    email: o.email != null ? String(o.email) : null,
    rol: o.rol != null ? String(o.rol) : null,
  };
}

function normTipoPago(v: unknown): TipoPagoCancelable {
  const s = v != null ? String(v).toUpperCase() : '';
  if (
    s === 'CURSO_VERANO' ||
    s === 'TORNEO' ||
    s === 'ACADEMIA' ||
    s === 'RENTA_CANCHA' ||
    s === 'EGRESO'
  ) {
    return s;
  }
  return 'ACADEMIA';
}

function normOrigenModulo(
  v: unknown
): 'ACADEMIA' | 'TORNEO' | 'CURSO_VERANO' | 'RENTA_CANCHA' | null {
  const s = v != null ? String(v).toUpperCase() : '';
  if (s === 'CURSO_VERANO' || s === 'TORNEO' || s === 'ACADEMIA' || s === 'RENTA_CANCHA') {
    return s;
  }
  return null;
}

export function parseCancelacionHistorialItem(raw: unknown): CancelacionHistorialItem | null {
  const o = asRecord(raw);
  if (!o || o.id == null) return null;
  return {
    id: String(o.id),
    tipo: normTipoPago(o.tipo),
    pagoId: o.pagoId != null ? String(o.pagoId) : '',
    movimientoId: o.movimientoId != null ? String(o.movimientoId) : null,
    notaPagoId: o.notaPagoId != null ? String(o.notaPagoId) : null,
    folio: o.folio != null && String(o.folio).trim() ? String(o.folio).trim() : null,
    conceptoSnapshot:
      o.conceptoSnapshot != null && String(o.conceptoSnapshot).trim()
        ? String(o.conceptoSnapshot).trim()
        : null,
    personaSnapshot:
      o.personaSnapshot != null && String(o.personaSnapshot).trim()
        ? String(o.personaSnapshot).trim()
        : null,
    loteId: o.loteId != null && String(o.loteId).trim() ? String(o.loteId).trim() : null,
    solicitudCancelacionId:
      o.solicitudCancelacionId != null && String(o.solicitudCancelacionId).trim()
        ? String(o.solicitudCancelacionId).trim()
        : null,
    claveAutorizacionId:
      o.claveAutorizacionId != null && String(o.claveAutorizacionId).trim()
        ? String(o.claveAutorizacionId).trim()
        : null,
    monto: Number(o.monto) || 0,
    montoDescuento: Number(o.montoDescuento) || 0,
    motivo: o.motivo != null && String(o.motivo).trim() ? String(o.motivo) : null,
    canceladoPor: parsePersonaRef(o.canceladoPor),
    autorizadoPor: parsePersonaRef(o.autorizadoPor),
    canceladoAt:
      o.canceladoAt != null
        ? String(o.canceladoAt)
        : o.createdAt != null
          ? String(o.createdAt)
          : '',
    origenModulo:
      o.origenModulo != null && String(o.origenModulo).trim()
        ? normOrigenModulo(o.origenModulo)
        : null,
    sedeId: o.sedeId != null ? String(o.sedeId) : null,
  };
}

export function parseCancelacionesHistorial(raw: unknown): CancelacionHistorialItem[] {
  const data = unwrap(raw);
  const lista = Array.isArray(data)
    ? data
    : Array.isArray(asRecord(data)?.data)
      ? (asRecord(data)!.data as unknown[])
      : Array.isArray(asRecord(data)?.items)
        ? (asRecord(data)!.items as unknown[])
        : Array.isArray(asRecord(data)?.cancelaciones)
          ? (asRecord(data)!.cancelaciones as unknown[])
          : [];
  return lista
    .map(parseCancelacionHistorialItem)
    .filter((x): x is CancelacionHistorialItem => x != null)
    .sort((a, b) => b.canceladoAt.localeCompare(a.canceladoAt));
}

export function resumenCancelaciones(
  items: CancelacionHistorialItem[] | CancelacionHistorialGrupo[]
): {
  total: number;
  montoTotal: number;
  montoDescuentos: number;
} {
  return {
    total: items.length,
    montoTotal: items.reduce((s, i) => s + (Number(i.monto) || 0), 0),
    montoDescuentos: items.reduce((s, i) => s + (Number(i.montoDescuento) || 0), 0),
  };
}
