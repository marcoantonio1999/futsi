import { Prisma, type MetodoPago, type OrigenNotaPago, type TipoComprobanteNota } from '@prisma/client';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';
import { assertSedeAccess, resolveSedeIdFilter } from '../utils/sedeAccess.js';
import { generarNotaPagoPdf, generarNotasPagoPdfMultiples, generarNotaPagoUnificadaPdf, nombreArchivoNotaPago, nombreArchivoNotasMultiples, nombreArchivoNotaUnificada, type NotaUnificada } from './nota-pago-pdf.service.js';
import {
  anioCalendarioCdmx,
  formatFechaCdmx,
  formatFechaHoraCdmx,
  isoLocalCdmx,
  normalizarFechaNota,
} from '../utils/zona-horaria.js';
import { serializarGrupoCobro, grupoCobroInclude, type GrupoCobroConAbonos } from './grupo-cobro.service.js';
import type { NotasPagoMultiplesInput, TicketSnapshotInput } from '../schema/nota-pago.schema.js';
import { MAX_NOTAS_MULTIPLES } from '../schema/nota-pago.schema.js';
import {
  codigoSedeParaFolio,
  construirFolioSiguiente,
  prefijoFolioPorSede,
} from '../utils/folio-secuencia.js';
import { money } from '../utils/money.js';
export {
  esNotaEgresoNominaCoaches,
  etiquetaSemanaNominaDesdeNota,
} from '../utils/nota-nomina-coaches.js';

type DetalleAdeudoTicketJson = { mes: string; mesLabel?: string; monto: number };
type LineaTicketJson = {
  concepto: string;
  monto: number;
  montoNeto?: number;
  detalle?: string | null;
  saldoPendiente?: number | null;
  esExcedente?: boolean;
};

function parseAdeudoDetalleJson(raw: unknown): DetalleAdeudoTicketJson[] | null {
  if (!Array.isArray(raw)) return null;
  const rows = raw
    .map((item): DetalleAdeudoTicketJson | null => {
      if (!item || typeof item !== 'object') return null;
      const o = item as Record<string, unknown>;
      const mes = String(o.mes ?? '').trim();
      const monto = money(Number(o.monto));
      if (!mes || monto < 0) return null;
      const mesLabel = o.mesLabel != null ? String(o.mesLabel).trim() : '';
      return mesLabel
        ? { mes, mesLabel, monto }
        : { mes, monto };
    })
    .filter((r): r is DetalleAdeudoTicketJson => r != null);
  return rows.length ? rows : null;
}

function parseLineasTicketJson(raw: unknown): LineaTicketJson[] | null {
  if (!Array.isArray(raw)) return null;
  const rows = raw
    .map((item): LineaTicketJson | null => {
      if (!item || typeof item !== 'object') return null;
      const o = item as Record<string, unknown>;
      const concepto = String(o.concepto ?? '').trim();
      const monto = money(Number(o.montoNeto ?? o.monto));
      if (!concepto || monto <= 0) return null;
      const bruto = money(Number(o.monto));
      return {
        concepto,
        monto: bruto > 0 ? bruto : monto,
        montoNeto: monto,
        detalle: o.detalle != null ? String(o.detalle) : null,
        saldoPendiente:
          o.saldoPendiente != null && o.saldoPendiente !== ''
            ? money(Number(o.saldoPendiente))
            : null,
        esExcedente: o.esExcedente === true,
      };
    })
    .filter((r): r is LineaTicketJson => r != null);
  return rows.length ? rows : null;
}

function extraerSnapshotTicket(input: NotasPagoMultiplesInput): TicketSnapshotInput | undefined {
  const hasSnapshot =
    input.adeudoPendiente != null ||
    (input.adeudoDetalle?.length ?? 0) > 0 ||
    (input.lineasTicket?.length ?? 0) > 0;
  if (!hasSnapshot) return undefined;
  return {
    adeudoPendiente: input.adeudoPendiente,
    adeudoDetalle: input.adeudoDetalle,
    lineasTicket: input.lineasTicket,
  };
}

function serializarSnapshotTicket(registro: {
  adeudoPendiente?: Prisma.Decimal | null;
  adeudoDetalle?: Prisma.JsonValue | null;
  lineasTicket?: Prisma.JsonValue | null;
}) {
  const lineas = parseLineasTicketJson(registro.lineasTicket);
  const adeudoDetalle = parseAdeudoDetalleJson(registro.adeudoDetalle);
  const ticketCongelado =
    lineas != null || adeudoDetalle != null || registro.adeudoPendiente != null;
  return {
    ...(registro.adeudoPendiente != null
      ? { adeudoPendiente: money(registro.adeudoPendiente) }
      : {}),
    ...(adeudoDetalle ? { adeudoDetalle } : {}),
    ...(lineas?.length ? { lineasTicket: lineas } : {}),
    ticketCongelado,
  };
}

function datosSnapshotPrisma(snapshot?: TicketSnapshotInput) {
  if (!snapshot) return {};
  return {
    adeudoPendiente:
      snapshot.adeudoPendiente != null ? money(snapshot.adeudoPendiente) : null,
    adeudoDetalle:
      snapshot.adeudoDetalle?.length
        ? (snapshot.adeudoDetalle as Prisma.InputJsonValue)
        : Prisma.JsonNull,
    lineasTicket:
      snapshot.lineasTicket?.length
        ? (snapshot.lineasTicket as Prisma.InputJsonValue)
        : Prisma.JsonNull,
    ...(snapshot.montoBruto != null ? { montoBruto: money(snapshot.montoBruto) } : {}),
    ...(snapshot.montoDescuento != null
      ? { montoDescuento: money(snapshot.montoDescuento) }
      : {}),
  };
}

const TIPOS_MOVIMIENTO_CON_NOTA = new Set(['ingreso', 'pago', 'mensualidad', 'inscripcion']);
const TIPOS_MOVIMIENTO_CON_NOTA_EGRESO = new Set(['egreso', 'gasto', 'nomina', 'retiro']);

const ETIQUETAS_CONCEPTO_ACADEMIA: Record<string, string> = {
  MENSUALIDAD: 'Mensualidad',
  INSCRIPCION: 'Inscripción',
  UNIFORME: 'Uniforme',
  SANCION: 'Sanción',
  OTRO: 'Otro',
};

/** Clave / categoría de nómina de coaches (academia y curso de verano). */
const CLAVES_NOMINA_COACHES = new Set(['COA']);
const CATEGORIAS_NOMINA_COACHES = new Set(['NOMINA_COACHES']);

/** Pagador en notas de pago: solo padre/tutor si está registrado. */
export function resolverPagadorNota(padreTutor?: string | null): string {
  return padreTutor?.trim() || '';
}

export function esNominaCoaches(clave?: string | null, categoria?: string | null): boolean {
  const c = clave?.trim().toUpperCase();
  if (c && CLAVES_NOMINA_COACHES.has(c)) return true;
  return Boolean(categoria && CATEGORIAS_NOMINA_COACHES.has(categoria));
}

/**
 * Beneficiario en egresos: solo fuera de academia / curso de verano (p. ej. torneo).
 * En academia y CV el coach va en el concepto, no como beneficiario.
 */
export function resolverBeneficiarioEgreso(opts: {
  origen?: OrigenNotaPago | null;
  clave?: string | null;
  categoria?: string | null;
  responsable?: string | null;
  nombre?: string | null;
  conceptoAgregado?: string | null;
}): string {
  if (opts.origen === 'ACADEMIA' || opts.origen === 'CURSO_VERANO') return '';
  if (!esNominaCoaches(opts.clave, opts.categoria)) return '';
  return (
    opts.responsable?.trim() ||
    opts.nombre?.trim() ||
    opts.conceptoAgregado?.trim() ||
    ''
  );
}

/** Concepto de egreso: en nómina coaches → «Nomina {coach}». */
export function conceptoEgresoNota(opts: {
  concepto?: string | null;
  clave?: string | null;
  categoria?: string | null;
  nombre?: string | null;
  responsable?: string | null;
}): string {
  const base = opts.concepto?.trim() || 'Egreso';
  if (!esNominaCoaches(opts.clave, opts.categoria)) return base;
  const coach = opts.nombre?.trim() || opts.responsable?.trim() || '';
  if (!coach) return /^n[oó]mina\b/i.test(base) ? base : 'Nomina';
  if (base.toLowerCase().includes(coach.toLowerCase())) return base;
  return `Nomina ${coach}`;
}

function esOrigenAcademiaOCurso(origen: OrigenNotaPago | string | null | undefined): boolean {
  return origen === 'ACADEMIA' || origen === 'CURSO_VERANO' || origen === 'TORNEO';
}

function normalizarNombreContraparte(valor: string | null | undefined): string | null {
  const t = valor?.trim();
  return t ? t : null;
}

/** Extrae el motivo del descuento guardado en conceptoDetalle ("Descuento: …"). */
export function parseMotivoDescuentoNota(conceptoDetalle: string | null | undefined): string | null {
  if (!conceptoDetalle?.trim()) return null;
  const match = conceptoDetalle.match(/Descuento:\s*(.+?)(?:\s·\s|$)/);
  if (match?.[1]?.trim()) return match[1].trim();
  // Academia legacy: motivo guardado sin prefijo ni detalle adicional.
  if (!conceptoDetalle.includes(' · ')) return conceptoDetalle.trim();
  return null;
}

export function construirConceptoDetalleNota(partes: {
  detalle?: string | undefined;
  motivoDescuento?: string | null;
  tipoDescuento?: { codigo?: string; descripcion?: string } | null;
  montoDescuento?: number;
}): string | undefined {
  const secciones: string[] = [];
  if (partes.detalle?.trim()) secciones.push(partes.detalle.trim());
  if ((partes.montoDescuento ?? 0) > 0) {
    const motivo =
      partes.motivoDescuento?.trim() ||
      partes.tipoDescuento?.descripcion?.trim() ||
      partes.tipoDescuento?.codigo?.trim() ||
      'Descuento aplicado';
    secciones.push(`Descuento: ${motivo}`);
  }
  return secciones.length > 0 ? secciones.join(' · ') : undefined;
}

export function esTipoMovimientoConNota(tipo: string): boolean {
  return TIPOS_MOVIMIENTO_CON_NOTA.has(tipo);
}

export function esTipoMovimientoConNotaEgreso(tipo: string): boolean {
  return TIPOS_MOVIMIENTO_CON_NOTA_EGRESO.has(tipo);
}

async function codigoSedeEnTx(
  tx: Prisma.TransactionClient,
  sedeId: string
): Promise<string> {
  const sede = await tx.sede.findUnique({
    where: { id: sedeId },
    select: { nombre: true },
  });
  return codigoSedeParaFolio(sede?.nombre, sedeId);
}

async function siguienteFolio(
  tx: Prisma.TransactionClient,
  sedeId: string,
  fecha: Date,
  tipoComprobante: TipoComprobanteNota
): Promise<string> {
  const year = anioCalendarioCdmx(fecha);
  const prefijoTipo = tipoComprobante === 'EGRESO' ? 'NE' : 'NP';
  const codigoSede = await codigoSedeEnTx(tx, sedeId);
  const prefix = prefijoFolioPorSede({ tipo: prefijoTipo, anio: year, codigoSede });

  const last = await tx.notaPago.findFirst({
    where: { sedeId, folio: { startsWith: prefix } },
    orderBy: { folio: 'desc' },
    select: { folio: true },
  });

  return construirFolioSiguiente(last?.folio, prefix);
}

async function siguienteFolioUnificada(
  tx: Prisma.TransactionClient,
  sedeId: string,
  fecha: Date,
  tipoComprobante: TipoComprobanteNota
): Promise<string> {
  const year = anioCalendarioCdmx(fecha);
  const prefijoTipo = tipoComprobante === 'EGRESO' ? 'NEU' : 'NPU';
  const codigoSede = await codigoSedeEnTx(tx, sedeId);
  const prefix = prefijoFolioPorSede({ tipo: prefijoTipo, anio: year, codigoSede });

  const last = await tx.notaPagoUnificada.findFirst({
    where: { sedeId, folio: { startsWith: prefix } },
    orderBy: { folio: 'desc' },
    select: { folio: true },
  });

  return construirFolioSiguiente(last?.folio, prefix);
}

type CrearNotaPagoInput = {
  tipoComprobante?: TipoComprobanteNota;
  origen: OrigenNotaPago;
  sedeId: string;
  registradoPor: string;
  fechaPago: Date;
  metodoPago: MetodoPago;
  concepto: string;
  conceptoDetalle?: string | null | undefined;
  montoBruto: number;
  montoDescuento?: number;
  montoNeto: number;
  pagadorNombre: string;
  alumnoId?: string | null;
  inscripcionCursoVeranoId?: string | null;
  cursoVeranoId?: string | null;
  cursoVeranoNombre?: string | null;
  pagoId?: string | null;
  pagoCursoVeranoId?: string | null;
  pagoRentaCanchaId?: string | null;
  movimientoId?: string | null;
  grupoCobroId?: string | null;
  numeroAbono?: number | null;
  clienteRentaCanchaId?: string | null;
};

const notaSelect = {
  id: true,
  folio: true,
  tipoComprobante: true,
  origen: true,
  sedeId: true,
  alumnoId: true,
  inscripcionCursoVeranoId: true,
  cursoVeranoId: true,
  pagoId: true,
  pagoCursoVeranoId: true,
  pagoRentaCanchaId: true,
  movimientoId: true,
  grupoCobroId: true,
  numeroAbono: true,
  clienteRentaCanchaId: true,
  concepto: true,
  conceptoDetalle: true,
  montoBruto: true,
  montoDescuento: true,
  montoNeto: true,
  metodoPago: true,
  fechaPago: true,
  pagadorNombre: true,
  cursoVeranoNombre: true,
  registradoPor: true,
  createdAt: true,
  adeudoPendiente: true,
  adeudoDetalle: true,
  lineasTicket: true,
  sede: { select: { id: true, nombre: true } },
  alumno: { select: { id: true, nombre: true, apellido: true, numeroCliente: true } },
  inscripcionCursoVerano: {
    select: { id: true, nombre: true, apellido: true, alumnoId: true, numeroCliente: true },
  },
  cursoVerano: { select: { id: true, nombre: true } },
  grupoCobro: {
    include: grupoCobroInclude,
  },
  itemsUnificados: {
    select: {
      notaUnificada: {
        select: { id: true, folio: true, tipoComprobante: true },
      },
    },
    take: 1,
  },
  usuario: { select: { id: true, nombre: true } },
  pago: { select: { mesAplicado: true } },
  verificacionDescuento: {
    select: { estado: true, tipoJustificacion: true, comentarios: true },
  },
} satisfies Prisma.NotaPagoSelect;

export async function recargarNotaPagoEnTx(tx: Prisma.TransactionClient, id: string) {
  return tx.notaPago.findUnique({ where: { id }, select: notaSelect });
}

export const notaPagoResumenSelect = {
  id: true,
  folio: true,
  tipoComprobante: true,
  origen: true,
  movimientoId: true,
  pagoId: true,
  fechaPago: true,
  itemsUnificados: {
    select: {
      notaUnificada: {
        select: { id: true, folio: true, tipoComprobante: true },
      },
    },
    take: 1,
  },
} satisfies Prisma.NotaPagoSelect;

type NotaDb = Prisma.NotaPagoGetPayload<{ select: typeof notaSelect }>;

export function serializarNotaPagoResumen(
  nota: Prisma.NotaPagoGetPayload<{ select: typeof notaPagoResumenSelect }>
) {
  const unificada = nota.itemsUnificados[0]?.notaUnificada ?? null;
  return {
    id: nota.id,
    folio: nota.folio,
    tipoComprobante: nota.tipoComprobante,
    origen: nota.origen,
    movimientoId: nota.movimientoId,
    fechaPago: isoLocalCdmx(nota.fechaPago),
    fechaPagoTexto: formatFechaHoraCdmx(nota.fechaPago),
    notaUnificada: unificada
      ? {
          id: unificada.id,
          folio: unificada.folio,
          tipoComprobante: unificada.tipoComprobante,
        }
      : null,
  };
}

/** Monto cobrado en esta nota (abono), no el total del GrupoCobro. */
export function montoCobradoEnNotaSerializada(
  nota: Pick<
    ReturnType<typeof serializarNotaPago>,
    'esteAbono' | 'montoAbono' | 'montoNeto'
  >
): number {
  if (nota.esteAbono != null && nota.esteAbono > 0) return money(nota.esteAbono);
  if (nota.montoAbono != null && nota.montoAbono > 0) return money(nota.montoAbono);
  return money(nota.montoNeto);
}

export function serializarNotaPago(nota: NotaDb) {
  const esEgreso = nota.tipoComprobante === 'EGRESO';
  const montoDescuento = money(nota.montoDescuento);
  const montoNeto = money(nota.montoNeto);
  const tieneDescuento = !esEgreso && montoDescuento > 0;
  const motivoDescuento = tieneDescuento ? parseMotivoDescuentoNota(nota.conceptoDetalle) : null;
  const grupoCobro = nota.grupoCobro
    ? serializarGrupoCobro(nota.grupoCobro as GrupoCobroConAbonos, nota.numeroAbono ?? undefined)
    : null;
  const montoAbono = grupoCobro ? montoNeto : montoNeto;
  const montoCobroTotal = grupoCobro ? grupoCobro.montoNeto : montoNeto;

  return {
    id: nota.id,
    folio: nota.folio,
    tipoComprobante: nota.tipoComprobante,
    origen: nota.origen,
    sedeId: nota.sedeId,
    sede: nota.sede,
    alumnoId: nota.alumnoId ?? nota.inscripcionCursoVerano?.alumnoId ?? null,
    // Solo un Alumno real: nunca usar el id de inscripción (rompe FK al unificar).
    alumno: nota.alumno
      ? {
          id: nota.alumno.id,
          nombre: `${nota.alumno.nombre} ${nota.alumno.apellido}`.trim(),
          numeroCliente: nota.alumno.numeroCliente,
        }
      : nota.inscripcionCursoVerano?.alumnoId
        ? {
            id: nota.inscripcionCursoVerano.alumnoId,
            nombre: `${nota.inscripcionCursoVerano.nombre} ${nota.inscripcionCursoVerano.apellido}`.trim(),
            numeroCliente: nota.inscripcionCursoVerano.numeroCliente,
            desdeInscripcionCursoVerano: true as const,
          }
        : null,
    inscripcionCursoVeranoId: nota.inscripcionCursoVeranoId,
    inscripcion: nota.inscripcionCursoVerano
      ? {
          id: nota.inscripcionCursoVerano.id,
          nombre: `${nota.inscripcionCursoVerano.nombre} ${nota.inscripcionCursoVerano.apellido}`.trim(),
          alumnoId: nota.inscripcionCursoVerano.alumnoId,
          numeroCliente: nota.inscripcionCursoVerano.numeroCliente,
        }
      : null,
    cursoVeranoId: nota.cursoVeranoId,
    cursoVerano: nota.cursoVerano,
    cursoVeranoNombre: nota.cursoVeranoNombre,
    pagoId: nota.pagoId,
    pagoCursoVeranoId: nota.pagoCursoVeranoId,
    pagoRentaCanchaId: nota.pagoRentaCanchaId,
    clienteRentaCanchaId: nota.clienteRentaCanchaId,
    movimientoId: nota.movimientoId,
    grupoCobroId: nota.grupoCobroId,
    numeroAbono: nota.numeroAbono,
    mesAplicado: nota.pago?.mesAplicado ?? null,
    grupoCobro,
    concepto: nota.concepto,
    conceptoDetalle: nota.conceptoDetalle,
    /** Con grupo: bruto/neto del cobro completo; montoAbono = este pago. */
    montoBruto: grupoCobro ? grupoCobro.montoBruto : money(nota.montoBruto),
    // Descuento de ESTA nota (no repetir el del GrupoCobro en cada abono).
    // En el 1er abono, si el grupo tiene descuento embebido y la nota no lo trae, se muestra.
    montoDescuento: grupoCobro
      ? money(
          montoDescuento > 0
            ? montoDescuento
            : (nota.numeroAbono ?? 1) === 1
              ? grupoCobro.montoDescuento
              : 0
        )
      : montoDescuento,
    montoNeto: grupoCobro ? grupoCobro.montoNeto : montoNeto,
    montoAbono,
    montoCobroTotal,
    pagoFinal: montoAbono,
    ...(grupoCobro
      ? {
          esteAbono: money(nota.montoNeto),
          pagadoAcumulado: grupoCobro.montoPagado,
          pendiente: grupoCobro.pendiente,
        }
      : {}),
    tieneDescuento,
    motivoDescuento,
    descuentoEstado: nota.verificacionDescuento?.estado ?? null,
    tipoJustificacionDescuento: nota.verificacionDescuento?.tipoJustificacion ?? null,
    comentariosJustificacion: nota.verificacionDescuento?.comentarios ?? null,
    metodoPago: nota.metodoPago,
    fechaPago: isoLocalCdmx(nota.fechaPago),
    fechaPagoTexto: formatFechaHoraCdmx(nota.fechaPago),
    fechaPagoFecha: formatFechaCdmx(nota.fechaPago),
    pagadorNombre: esEgreso ? null : normalizarNombreContraparte(nota.pagadorNombre),
    beneficiarioNombre:
      esEgreso && !esOrigenAcademiaOCurso(nota.origen)
        ? normalizarNombreContraparte(nota.pagadorNombre)
        : null,
    contraparteNombre: esEgreso
      ? esOrigenAcademiaOCurso(nota.origen)
        ? null
        : normalizarNombreContraparte(nota.pagadorNombre)
      : normalizarNombreContraparte(nota.pagadorNombre),
    registradoPor: nota.usuario,
    createdAt: isoLocalCdmx(nota.createdAt),
    createdAtTexto: formatFechaHoraCdmx(nota.createdAt),
    notaUnificada: (() => {
      const unificada = nota.itemsUnificados[0]?.notaUnificada ?? null;
      return unificada
        ? {
            id: unificada.id,
            folio: unificada.folio,
            tipoComprobante: unificada.tipoComprobante,
          }
        : null;
    })(),
    ...serializarSnapshotTicket(nota),
  };
}

export async function crearNotaPagoEnTx(tx: Prisma.TransactionClient, input: CrearNotaPagoInput) {
  const tipoComprobante = input.tipoComprobante ?? 'PAGO';
  const fechaPago = normalizarFechaNota(input.fechaPago);
  const folio = await siguienteFolio(tx, input.sedeId, fechaPago, tipoComprobante);

  const nota = await tx.notaPago.create({
    data: {
      folio,
      tipoComprobante,
      origen: input.origen,
      sedeId: input.sedeId,
      alumnoId: input.alumnoId ?? null,
      inscripcionCursoVeranoId: input.inscripcionCursoVeranoId ?? null,
      cursoVeranoId: input.cursoVeranoId ?? null,
      pagoId: input.pagoId ?? null,
      pagoCursoVeranoId: input.pagoCursoVeranoId ?? null,
      pagoRentaCanchaId: input.pagoRentaCanchaId ?? null,
      movimientoId: input.movimientoId ?? null,
      grupoCobroId: input.grupoCobroId ?? null,
      numeroAbono: input.numeroAbono ?? null,
      clienteRentaCanchaId: input.clienteRentaCanchaId ?? null,
      concepto: input.concepto,
      conceptoDetalle: input.conceptoDetalle ?? null,
      montoBruto: input.montoBruto,
      montoDescuento: input.montoDescuento ?? 0,
      montoNeto: input.montoNeto,
      metodoPago: input.metodoPago,
      fechaPago,
      pagadorNombre: input.pagadorNombre,
      cursoVeranoNombre: input.cursoVeranoNombre ?? null,
      registradoPor: input.registradoPor,
    },
    select: notaSelect,
  });

  if (input.movimientoId) {
    await tx.movimientoFinanciero.update({
      where: { id: input.movimientoId },
      data: { recibo: folio },
    });
  }

  return nota;
}

export async function crearNotaDesdePagoAcademia(
  tx: Prisma.TransactionClient,
  pago: {
    id: string;
    alumnoId: string;
    monto: Prisma.Decimal;
    montoDescuento: Prisma.Decimal;
    metodoPago: MetodoPago;
    concepto: string;
    motivoDescuento: string | null;
    fechaPago: Date;
    movimientoId: string | null;
  },
  alumno: { nombre: string; apellido: string; padreTutor?: string | null },
  sedeId: string,
  registradoPor: string
) {
  const montoDescuento = money(pago.montoDescuento);
  const montoNeto = money(pago.monto);
  const montoBruto = money(montoNeto + montoDescuento);
  const pagadorNombre = resolverPagadorNota(alumno.padreTutor);
  const conceptoDetalle = construirConceptoDetalleNota({
    motivoDescuento: pago.motivoDescuento,
    montoDescuento,
  });

  return crearNotaPagoEnTx(tx, {
    tipoComprobante: 'PAGO',
    origen: 'ACADEMIA',
    sedeId,
    registradoPor,
    fechaPago: pago.fechaPago,
    metodoPago: pago.metodoPago,
    concepto: ETIQUETAS_CONCEPTO_ACADEMIA[pago.concepto] ?? pago.concepto,
    ...(conceptoDetalle !== undefined ? { conceptoDetalle } : {}),
    montoBruto,
    montoDescuento,
    montoNeto,
    pagadorNombre,
    alumnoId: pago.alumnoId,
    pagoId: pago.id,
    movimientoId: pago.movimientoId,
  });
}

export async function crearNotaDesdeMovimientoAcademia(
  tx: Prisma.TransactionClient,
  movimiento: {
    id: string;
    sedeId: string;
    concepto: string;
    monto: Prisma.Decimal;
    fecha: Date;
    metodoPago: MetodoPago;
    nombre: string | null;
    jugadorId: string | null;
  },
  registradoPor: string,
  opts?: {
    pagoId?: string;
    alumno?: { id: string; nombre: string; apellido: string; padreTutor?: string | null };
    montoDescuento?: number;
    montoNeto?: number;
    concepto?: string;
    conceptoDetalle?: string;
    grupoCobroId?: string | null;
    numeroAbono?: number | null;
  }
) {
  const montoDescuento = opts?.montoDescuento ?? 0;
  const montoNeto = opts?.montoNeto ?? money(movimiento.monto);
  const montoBruto = money(montoNeto + montoDescuento);
  const pagadorNombre = resolverPagadorNota(opts?.alumno?.padreTutor);

  return crearNotaPagoEnTx(tx, {
    tipoComprobante: 'PAGO',
    origen: 'ACADEMIA',
    sedeId: movimiento.sedeId,
    registradoPor,
    fechaPago: movimiento.fecha,
    metodoPago: movimiento.metodoPago,
    concepto: opts?.concepto ?? movimiento.concepto,
    ...(opts?.conceptoDetalle !== undefined ? { conceptoDetalle: opts.conceptoDetalle } : {}),
    montoBruto,
    montoDescuento,
    montoNeto,
    pagadorNombre,
    alumnoId: opts?.alumno?.id ?? movimiento.jugadorId,
    ...(opts?.pagoId ? { pagoId: opts.pagoId } : {}),
    movimientoId: movimiento.id,
    ...(opts?.grupoCobroId ? { grupoCobroId: opts.grupoCobroId } : {}),
    ...(opts?.numeroAbono != null ? { numeroAbono: opts.numeroAbono } : {}),
  });
}

export async function crearNotaDesdeMovimientoEgreso(
  tx: Prisma.TransactionClient,
  movimiento: {
    id: string;
    sedeId: string;
    concepto: string;
    monto: Prisma.Decimal;
    fecha: Date;
    metodoPago: MetodoPago;
    nombre: string | null;
    responsable: string | null;
    clave: string | null;
    categoria?: string | null;
    jugadorId?: string | null;
  },
  registradoPor: string,
  opts: {
    origen: OrigenNotaPago;
    cursoVeranoId?: string | null;
    cursoVeranoNombre?: string | null;
    concepto?: string;
    conceptoDetalle?: string;
    conceptoAgregado?: string | null;
    alumnoId?: string | null;
  }
) {
  const montoNeto = money(movimiento.monto);
  const beneficiario = resolverBeneficiarioEgreso({
    origen: opts.origen,
    clave: movimiento.clave,
    ...(movimiento.categoria !== undefined ? { categoria: movimiento.categoria } : {}),
    responsable: movimiento.responsable,
    nombre: movimiento.nombre,
    conceptoAgregado: opts.conceptoAgregado ?? null,
  });
  const concepto = conceptoEgresoNota({
    concepto: opts.concepto ?? movimiento.concepto,
    clave: movimiento.clave,
    ...(movimiento.categoria !== undefined ? { categoria: movimiento.categoria } : {}),
    nombre: movimiento.nombre,
    responsable: movimiento.responsable,
  });

  const detallePartes: string[] = [];
  if (movimiento.clave) detallePartes.push(`Clave ${movimiento.clave}`);
  if (opts.conceptoDetalle) detallePartes.push(opts.conceptoDetalle);

  return crearNotaPagoEnTx(tx, {
    tipoComprobante: 'EGRESO',
    origen: opts.origen,
    sedeId: movimiento.sedeId,
    registradoPor,
    fechaPago: movimiento.fecha,
    metodoPago: movimiento.metodoPago,
    concepto,
    ...(detallePartes.length > 0 ? { conceptoDetalle: detallePartes.join(' · ') } : {}),
    montoBruto: montoNeto,
    montoDescuento: 0,
    montoNeto,
    pagadorNombre: beneficiario,
    alumnoId: opts.alumnoId ?? movimiento.jugadorId ?? null,
    cursoVeranoId: opts.cursoVeranoId ?? null,
    cursoVeranoNombre: opts.cursoVeranoNombre ?? null,
    movimientoId: movimiento.id,
  });
}

export async function crearNotaDesdePagoCursoVerano(
  tx: Prisma.TransactionClient,
  params: {
    pagoId: string;
    movimientoId?: string | null;
    sedeId: string;
    cursoVeranoId: string;
    cursoVeranoNombre: string;
    inscripcionId: string;
    alumnoId: string | null;
    pagadorNombre: string;
    concepto: string;
    conceptoDetalle?: string;
    montoBruto: number;
    montoDescuento: number;
    montoNeto: number;
    metodoPago: MetodoPago;
    fechaPago: Date;
    registradoPor: string;
    grupoCobroId?: string | null;
    numeroAbono?: number | null;
  }
) {
  return crearNotaPagoEnTx(tx, {
    tipoComprobante: 'PAGO',
    origen: 'CURSO_VERANO',
    sedeId: params.sedeId,
    registradoPor: params.registradoPor,
    fechaPago: params.fechaPago,
    metodoPago: params.metodoPago,
    concepto: params.concepto,
    ...(params.conceptoDetalle !== undefined ? { conceptoDetalle: params.conceptoDetalle } : {}),
    montoBruto: params.montoBruto,
    montoDescuento: params.montoDescuento,
    montoNeto: params.montoNeto,
    pagadorNombre: params.pagadorNombre,
    alumnoId: params.alumnoId,
    inscripcionCursoVeranoId: params.inscripcionId,
    cursoVeranoId: params.cursoVeranoId,
    cursoVeranoNombre: params.cursoVeranoNombre,
    pagoCursoVeranoId: params.pagoId,
    movimientoId: params.movimientoId ?? null,
    ...(params.grupoCobroId ? { grupoCobroId: params.grupoCobroId } : {}),
    ...(params.numeroAbono != null ? { numeroAbono: params.numeroAbono } : {}),
  });
}

export async function crearNotaDesdePagoTorneo(
  tx: Prisma.TransactionClient,
  params: {
    movimientoId?: string | null;
    sedeId: string;
    pagadorNombre: string;
    concepto: string;
    conceptoDetalle?: string;
    montoBruto: number;
    montoDescuento: number;
    montoNeto: number;
    metodoPago: MetodoPago;
    fechaPago: Date;
    registradoPor: string;
    grupoCobroId?: string | null;
    numeroAbono?: number | null;
  }
) {
  return crearNotaPagoEnTx(tx, {
    tipoComprobante: 'PAGO',
    origen: 'TORNEO',
    sedeId: params.sedeId,
    registradoPor: params.registradoPor,
    fechaPago: params.fechaPago,
    metodoPago: params.metodoPago,
    concepto: params.concepto,
    ...(params.conceptoDetalle !== undefined ? { conceptoDetalle: params.conceptoDetalle } : {}),
    montoBruto: params.montoBruto,
    montoDescuento: params.montoDescuento,
    montoNeto: params.montoNeto,
    pagadorNombre: params.pagadorNombre,
    movimientoId: params.movimientoId ?? null,
    ...(params.grupoCobroId ? { grupoCobroId: params.grupoCobroId } : {}),
    ...(params.numeroAbono != null ? { numeroAbono: params.numeroAbono } : {}),
  });
}

export async function crearNotaDesdePagoRenta(
  tx: Prisma.TransactionClient,
  params: {
    movimientoId?: string | null;
    sedeId: string;
    pagadorNombre: string;
    concepto: string;
    conceptoDetalle?: string;
    montoBruto: number;
    montoDescuento: number;
    montoNeto: number;
    metodoPago: MetodoPago;
    fechaPago: Date;
    registradoPor: string;
    clienteRentaCanchaId: string;
    pagoRentaCanchaId: string;
    grupoCobroId?: string | null;
    numeroAbono?: number | null;
  }
) {
  return crearNotaPagoEnTx(tx, {
    tipoComprobante: 'PAGO',
    origen: 'RENTA_CANCHA',
    sedeId: params.sedeId,
    registradoPor: params.registradoPor,
    fechaPago: params.fechaPago,
    metodoPago: params.metodoPago,
    concepto: params.concepto,
    ...(params.conceptoDetalle !== undefined ? { conceptoDetalle: params.conceptoDetalle } : {}),
    montoBruto: params.montoBruto,
    montoDescuento: params.montoDescuento,
    montoNeto: params.montoNeto,
    pagadorNombre: params.pagadorNombre,
    movimientoId: params.movimientoId ?? null,
    clienteRentaCanchaId: params.clienteRentaCanchaId,
    pagoRentaCanchaId: params.pagoRentaCanchaId,
    ...(params.grupoCobroId ? { grupoCobroId: params.grupoCobroId } : {}),
    ...(params.numeroAbono != null ? { numeroAbono: params.numeroAbono } : {}),
  });
}

export class NotaPagoService {
  async obtenerPorId(user: AuthUser, id: string) {
    const nota = await db.notaPago.findUnique({ where: { id }, select: notaSelect });
    if (!nota) throw httpError('Nota no encontrada.', 404);
    assertSedeAccess(user, nota.sedeId);
    return serializarNotaPago(nota);
  }

  async obtenerPorFolio(user: AuthUser, folio: string) {
    const nota = await db.notaPago.findUnique({
      where: { folio: folio.toUpperCase() },
      select: notaSelect,
    });
    if (!nota) throw httpError('Nota no encontrada.', 404);
    assertSedeAccess(user, nota.sedeId);
    return serializarNotaPago(nota);
  }

  async obtenerPorMovimientoId(user: AuthUser, movimientoId: string) {
    const nota = await db.notaPago.findUnique({
      where: { movimientoId },
      select: notaSelect,
    });
    if (!nota) throw httpError('Nota no encontrada para este movimiento.', 404);
    assertSedeAccess(user, nota.sedeId);
    return serializarNotaPago(nota);
  }

  async listar(
    user: AuthUser,
    filters: {
      sedeId?: string;
      alumnoId?: string;
      inscripcionCursoVeranoId?: string;
      cursoVeranoId?: string;
      origen?: OrigenNotaPago;
      tipoComprobante?: TipoComprobanteNota;
      movimientoId?: string;
      fechaDesde?: Date;
      fechaHasta?: Date;
    }
  ) {
    const where: Prisma.NotaPagoWhereInput = {};

    const sedeId = resolveSedeIdFilter(user, filters.sedeId);
    if (sedeId) where.sedeId = sedeId;
    if (filters.alumnoId) where.alumnoId = filters.alumnoId;
    if (filters.inscripcionCursoVeranoId) {
      where.inscripcionCursoVeranoId = filters.inscripcionCursoVeranoId;
    }
    if (filters.cursoVeranoId) where.cursoVeranoId = filters.cursoVeranoId;
    if (filters.origen) where.origen = filters.origen;
    if (filters.tipoComprobante) where.tipoComprobante = filters.tipoComprobante;
    if (filters.movimientoId) where.movimientoId = filters.movimientoId;

    if (filters.fechaDesde || filters.fechaHasta) {
      where.fechaPago = {};
      if (filters.fechaDesde) where.fechaPago.gte = filters.fechaDesde;
      if (filters.fechaHasta) where.fechaPago.lte = filters.fechaHasta;
    }

    const notas = await db.notaPago.findMany({
      where,
      select: notaSelect,
      orderBy: [{ fechaPago: 'desc' }, { createdAt: 'desc' }],
    });

    return notas.map(serializarNotaPago);
  }

  async generarPdfPorId(user: AuthUser, id: string) {
    const nota = await this.obtenerPorId(user, id);
    const pdf = await generarNotaPagoPdf(nota);
    return { pdf, filename: nombreArchivoNotaPago(nota.folio, nota.tipoComprobante) };
  }

  async generarPdfPorFolio(user: AuthUser, folio: string) {
    const nota = await this.obtenerPorFolio(user, folio);
    const pdf = await generarNotaPagoPdf(nota);
    return { pdf, filename: nombreArchivoNotaPago(nota.folio, nota.tipoComprobante) };
  }

  async generarPdfPorMovimientoId(user: AuthUser, movimientoId: string) {
    const nota = await this.obtenerPorMovimientoId(user, movimientoId);
    const pdf = await generarNotaPagoPdf(nota);
    return { pdf, filename: nombreArchivoNotaPago(nota.folio, nota.tipoComprobante) };
  }

  /**
   * Obtiene varias notas por ids, folios y/o grupoCobroId.
   * Respeta acceso por sede. Conserva el orden de ids/folios cuando aplica.
   */
  async obtenerMultiples(user: AuthUser, input: NotasPagoMultiplesInput) {
    const orFilters: Prisma.NotaPagoWhereInput[] = [];
    if (input.ids?.length) orFilters.push({ id: { in: input.ids } });
    if (input.folios?.length) orFilters.push({ folio: { in: input.folios } });
    if (input.grupoCobroId) orFilters.push({ grupoCobroId: input.grupoCobroId });

    const notasDb = await db.notaPago.findMany({
      where: { OR: orFilters },
      select: notaSelect,
      orderBy: [{ fechaPago: 'asc' }, { numeroAbono: 'asc' }, { createdAt: 'asc' }],
    });

    if (notasDb.length === 0) {
      throw httpError('No se encontraron notas de pago con los criterios indicados.', 404);
    }

    for (const nota of notasDb) {
      assertSedeAccess(user, nota.sedeId);
    }

    if (notasDb.length > MAX_NOTAS_MULTIPLES) {
      throw httpError(`Máximo ${MAX_NOTAS_MULTIPLES} notas por solicitud.`, 400);
    }

    const porId = new Map(notasDb.map((n) => [n.id, n]));
    const porFolio = new Map(notasDb.map((n) => [n.folio, n]));

    const ordenadas: typeof notasDb = [];
    const vistos = new Set<string>();

    const pushUnique = (nota: (typeof notasDb)[number] | undefined) => {
      if (!nota || vistos.has(nota.id)) return;
      vistos.add(nota.id);
      ordenadas.push(nota);
    };

    if (input.ids?.length) {
      for (const id of input.ids) pushUnique(porId.get(id));
    }
    if (input.folios?.length) {
      for (const folio of input.folios) pushUnique(porFolio.get(folio));
    }
    if (input.grupoCobroId) {
      for (const nota of notasDb.filter((n) => n.grupoCobroId === input.grupoCobroId)) {
        pushUnique(nota);
      }
    }

    // Si solo se usó grupoCobroId (sin ids/folios), ya están en orden de fecha.
    if (ordenadas.length === 0) {
      for (const nota of notasDb) pushUnique(nota);
    }

    const faltantesIds = (input.ids ?? []).filter((id) => !porId.has(id));
    const faltantesFolios = (input.folios ?? []).filter((f) => !porFolio.has(f));

    if (faltantesIds.length > 0 || faltantesFolios.length > 0) {
      throw httpError(
        `Algunas notas no existen: ${[
          ...faltantesIds.map((id) => `id=${id}`),
          ...faltantesFolios.map((f) => `folio=${f}`),
        ].join(', ')}`,
        404
      );
    }

    return ordenadas.map(serializarNotaPago);
  }

  async generarPdfMultiples(user: AuthUser, input: NotasPagoMultiplesInput) {
    const notas = await this.obtenerMultiples(user, input);
    const pdf = await generarNotasPagoPdfMultiples(notas);
    return {
      pdf,
      filename: nombreArchivoNotasMultiples(notas.length),
      cantidad: notas.length,
      folios: notas.map((n) => n.folio),
    };
  }

  /** Consolida varias notas en un solo comprobante lógico (desglose + totales). */
  unificarNotas(
    notas: ReturnType<typeof serializarNotaPago>[]
  ): NotaUnificada {
    if (notas.length === 0) {
      throw httpError('No hay notas para unificar.', 400);
    }

    const tipos = new Set(notas.map((n) => n.tipoComprobante));
    if (tipos.size > 1) {
      throw httpError('No se pueden unificar notas de pago y egreso en el mismo comprobante.', 400);
    }

    const sedes = new Set(notas.map((n) => n.sedeId));
    if (sedes.size > 1) {
      throw httpError('Todas las notas a unificar deben ser de la misma sede.', 400);
    }

    const primera = notas[0]!;
    const esEgreso = primera.tipoComprobante === 'EGRESO';
    const ahora = new Date();

    const contrapartes = [
      ...new Set(
        notas
          .map((n) => n.contraparteNombre ?? n.beneficiarioNombre ?? n.pagadorNombre)
          .filter((v): v is string => Boolean(v?.trim()))
      ),
    ];
    const omitirContraparteEgreso =
      esEgreso && (primera.origen === 'ACADEMIA' || primera.origen === 'CURSO_VERANO');

    let totalBruto = 0;
    let totalDescuento = 0;
    let totalNeto = 0;

    const lineas = notas.map((n) => {
      const cobrado = montoCobradoEnNotaSerializada(n);
      totalBruto = money(totalBruto + cobrado);
      // Un solo descuento del cobro (no sumar el mismo bono en cada concepto).
      totalDescuento = money(Math.max(totalDescuento, n.montoDescuento));
      totalNeto = money(totalNeto + cobrado);
      return {
        id: n.id,
        folio: n.folio,
        concepto: n.concepto,
        conceptoDetalle: n.conceptoDetalle,
        fechaPago: n.fechaPago,
        fechaPagoTexto: n.fechaPagoTexto,
        metodoPago: n.metodoPago,
        montoBruto: cobrado,
        montoDescuento: n.montoDescuento,
        montoNeto: cobrado,
        esteAbono: n.esteAbono ?? cobrado,
        pendiente: n.pendiente ?? null,
        pagadoAcumulado: n.pagadoAcumulado ?? n.grupoCobro?.montoPagado ?? null,
        grupoCobroId: n.grupoCobroId ?? null,
        grupoCobroFolio: n.grupoCobro?.folio ?? null,
        numeroAbono: n.numeroAbono ?? null,
        mesAplicado: n.mesAplicado ?? null,
        motivoDescuento: n.motivoDescuento,
      };
    });

    const alumnoNota = notas.find((n) => n.alumno)?.alumno ?? null;
    const alumno = alumnoNota
      ? {
          id: alumnoNota.id,
          nombre: alumnoNota.nombre,
          numeroCliente: alumnoNota.numeroCliente ?? null,
        }
      : null;
    const inscripcion = notas.find((n) => n.inscripcion)?.inscripcion ?? null;
    const cursoVeranoNombre =
      notas.find((n) => n.cursoVeranoNombre)?.cursoVeranoNombre ??
      notas.find((n) => n.cursoVerano)?.cursoVerano?.nombre ??
      null;

    return {
      tipoComprobante: primera.tipoComprobante,
      origen: primera.origen,
      sede: primera.sede,
      contraparteNombre: omitirContraparteEgreso
        ? null
        : contrapartes.length === 0
          ? null
          : contrapartes.length === 1
            ? contrapartes[0]!
            : `${contrapartes.length} ${esEgreso ? 'beneficiarios' : 'pagadores'}`,
      alumno,
      inscripcion,
      cursoVeranoNombre,
      cantidad: notas.length,
      folios: notas.map((n) => n.folio),
      lineas,
      totalBruto,
      totalDescuento,
      totalNeto,
      tieneDescuento: !esEgreso && totalDescuento > 0,
      generadoEn: isoLocalCdmx(ahora),
      generadoEnTexto: formatFechaHoraCdmx(ahora),
    };
  }

  async obtenerUnificada(user: AuthUser, input: NotasPagoMultiplesInput) {
    const notas = await this.obtenerMultiples(user, input);
    const snapshot = extraerSnapshotTicket(input);
    return this.persistirUnificada(user, notas, snapshot);
  }

  async generarPdfUnificada(user: AuthUser, input: NotasPagoMultiplesInput) {
    const unificada = await this.obtenerUnificada(user, input);
    const pdf = await generarNotaPagoUnificadaPdf(unificada);
    return {
      pdf,
      filename: nombreArchivoNotaUnificada(
        unificada.cantidad,
        unificada.tipoComprobante,
        unificada.folio
      ),
      id: unificada.id,
      folio: unificada.folio,
      cantidad: unificada.cantidad,
      folios: unificada.folios,
      totalNeto: unificada.totalNeto,
    };
  }

  /**
   * Persiste (o reutiliza) la nota unificada y la enlaza a las notas individuales
   * para poder reabrirla desde el historial de pagos/egresos.
   */
  private async persistirUnificada(
    user: AuthUser,
    notas: ReturnType<typeof serializarNotaPago>[],
    snapshot?: TicketSnapshotInput
  ): Promise<NotaUnificada & { id: string; folio: string }> {
    const draft = this.unificarNotas(notas);
    const notaIds = notas.map((n) => n.id);

    const existentes = await db.notaPagoUnificadaItem.findMany({
      where: { notaPagoId: { in: notaIds } },
      select: {
        notaPagoId: true,
        notaUnificadaId: true,
        notaUnificada: { select: { id: true } },
      },
    });

    if (existentes.length > 0) {
      const unificadaIds = [...new Set(existentes.map((e) => e.notaUnificadaId))];
      if (unificadaIds.length > 1) {
        throw httpError(
          'Algunas notas ya pertenecen a distintas notas unificadas. Cancela o usa otro conjunto.',
          400
        );
      }

      const unificadaId = unificadaIds[0]!;
      const itemsDeEsa = await db.notaPagoUnificadaItem.count({
        where: { notaUnificadaId: unificadaId },
      });

      // Mismo conjunto exacto → reutilizar
      if (existentes.length === notaIds.length && itemsDeEsa === notaIds.length) {
        return this.obtenerUnificadaPorId(user, unificadaId);
      }

      throw httpError(
        `Una o más notas ya están en la unificada ${unificadaId}. Usa GET /notas-pago/unificadas/${unificadaId} para reabrirla.`,
        409
      );
    }

    const primera = notas[0]!;
    const fechaRef = new Date();
    // Preferir el campo alumnoId de las notas (FK real). No usar draft.alumno.id:
    // en CV sin alumno de academia el serializador podía exponer el id de inscripción.
    const alumnoIdReal =
      notas.map((n) => n.alumnoId).find((id): id is string => Boolean(id?.trim())) ?? null;
    const inscripcionId =
      notas
        .map((n) => n.inscripcionCursoVeranoId ?? n.inscripcion?.id)
        .find((id): id is string => Boolean(id?.trim())) ?? null;
    const cursoVeranoId =
      notas.map((n) => n.cursoVeranoId).find((id): id is string => Boolean(id?.trim())) ?? null;

    const creada = await db.$transaction(async (tx) => {
      const folio = await siguienteFolioUnificada(
        tx,
        draft.sede.id,
        fechaRef,
        draft.tipoComprobante
      );
      const registro = await tx.notaPagoUnificada.create({
        data: {
          folio,
          tipoComprobante: draft.tipoComprobante,
          origen: draft.origen as OrigenNotaPago,
          sedeId: draft.sede.id,
          concepto:
            draft.tipoComprobante === 'EGRESO'
              ? `Egreso unificado (${notas.length})`
              : `Pago unificado (${notas.length})`,
          conceptoDetalle: `Folios: ${draft.folios.join(', ')}`,
          montoBruto: draft.totalBruto,
          montoDescuento: draft.totalDescuento,
          montoNeto: draft.totalNeto,
          metodoPago: (primera.metodoPago as MetodoPago) ?? 'EFECTIVO',
          fechaPago: normalizarFechaNota(fechaRef),
          pagadorNombre: draft.contraparteNombre ?? '',
          cursoVeranoNombre: draft.cursoVeranoNombre,
          alumnoId: alumnoIdReal,
          inscripcionCursoVeranoId: inscripcionId,
          cursoVeranoId,
          registradoPor: user.id,
          ...datosSnapshotPrisma(snapshot),
          items: {
            create: notas.map((n, idx) => ({
              notaPagoId: n.id,
              orden: idx + 1,
            })),
          },
        },
        select: { id: true },
      });
      return registro;
    });

    return this.obtenerUnificadaPorId(user, creada.id);
  }

  async obtenerUnificadaPorId(user: AuthUser, id: string) {
    const registro = await db.notaPagoUnificada.findUnique({
      where: { id },
      include: {
        sede: { select: { id: true, nombre: true } },
        alumno: { select: { id: true, nombre: true, apellido: true, numeroCliente: true } },
        inscripcionCursoVerano: {
          select: { id: true, nombre: true, apellido: true, alumnoId: true, numeroCliente: true },
        },
        cursoVerano: { select: { id: true, nombre: true } },
        usuario: { select: { id: true, nombre: true } },
        items: {
          orderBy: { orden: 'asc' },
          include: {
            notaPago: { select: notaSelect },
          },
        },
      },
    });

    if (!registro) throw httpError('Nota unificada no encontrada.', 404);
    assertSedeAccess(user, registro.sedeId);

    const notas = registro.items.map((item) => serializarNotaPago(item.notaPago));
    const base = this.unificarNotas(notas);
    const snapshot = serializarSnapshotTicket(registro);
    const descuentoEstado = notas.some((n) => n.descuentoEstado === 'PENDIENTE')
      ? 'PENDIENTE'
      : notas.some((n) => n.descuentoEstado === 'AUTORIZADO')
        ? 'AUTORIZADO'
        : null;
    const pendienteJust = notas.find((n) => n.descuentoEstado === 'PENDIENTE');
    const autorizadaJust = notas.find((n) => n.descuentoEstado === 'AUTORIZADO');
    const justRef = pendienteJust ?? autorizadaJust;

    return {
      ...base,
      ...snapshot,
      id: registro.id,
      folio: registro.folio,
      generadoEn: isoLocalCdmx(registro.createdAt),
      generadoEnTexto: formatFechaHoraCdmx(registro.createdAt),
      registradoPor: registro.usuario,
      descuentoEstado,
      tipoJustificacionDescuento: justRef?.tipoJustificacionDescuento ?? null,
      comentariosJustificacion: justRef?.comentariosJustificacion ?? null,
    };
  }

  /** Guarda instantánea de ticket en nota individual (cobro simple). */
  async guardarSnapshotTicketNota(
    user: AuthUser,
    notaId: string,
    snapshot: TicketSnapshotInput
  ) {
    const nota = await db.notaPago.findUnique({
      where: { id: notaId },
      select: { id: true, sedeId: true },
    });
    if (!nota) throw httpError('Nota de pago no encontrada.', 404);
    assertSedeAccess(user, nota.sedeId);

    await db.notaPago.update({
      where: { id: notaId },
      data: datosSnapshotPrisma(snapshot),
    });

    const actualizada = await db.notaPago.findUnique({
      where: { id: notaId },
      select: notaSelect,
    });
    if (!actualizada) throw httpError('Nota de pago no encontrada.', 404);
    return serializarNotaPago(actualizada);
  }

  async obtenerUnificadaPorFolio(user: AuthUser, folio: string) {
    const registro = await db.notaPagoUnificada.findUnique({
      where: { folio: folio.toUpperCase() },
      select: { id: true },
    });
    if (!registro) throw httpError('Nota unificada no encontrada.', 404);
    return this.obtenerUnificadaPorId(user, registro.id);
  }

  async listarUnificadas(
    user: AuthUser,
    filters: {
      sedeId?: string;
      tipoComprobante?: TipoComprobanteNota;
      origen?: OrigenNotaPago;
      alumnoId?: string;
      inscripcionCursoVeranoId?: string;
      fechaDesde?: Date;
      fechaHasta?: Date;
    } = {}
  ) {
    const where: Prisma.NotaPagoUnificadaWhereInput = {};
    const sedeId = resolveSedeIdFilter(user, filters.sedeId);
    if (sedeId) where.sedeId = sedeId;
    if (filters.tipoComprobante) where.tipoComprobante = filters.tipoComprobante;
    if (filters.origen) where.origen = filters.origen;
    if (filters.alumnoId) where.alumnoId = filters.alumnoId;
    if (filters.inscripcionCursoVeranoId) {
      where.inscripcionCursoVeranoId = filters.inscripcionCursoVeranoId;
    }
    if (filters.fechaDesde || filters.fechaHasta) {
      where.fechaPago = {};
      if (filters.fechaDesde) where.fechaPago.gte = filters.fechaDesde;
      if (filters.fechaHasta) where.fechaPago.lte = filters.fechaHasta;
    }

    const rows = await db.notaPagoUnificada.findMany({
      where,
      select: {
        id: true,
        folio: true,
        tipoComprobante: true,
        origen: true,
        sedeId: true,
        sede: { select: { id: true, nombre: true } },
        concepto: true,
        montoBruto: true,
        montoDescuento: true,
        montoNeto: true,
        pagadorNombre: true,
        alumnoId: true,
        inscripcionCursoVeranoId: true,
        fechaPago: true,
        createdAt: true,
        items: {
          select: {
            notaPago: { select: { id: true, folio: true } },
          },
          orderBy: { orden: 'asc' },
        },
        usuario: { select: { id: true, nombre: true } },
      },
      orderBy: [{ fechaPago: 'desc' }, { createdAt: 'desc' }],
    });

    return rows.map((r) => ({
      id: r.id,
      folio: r.folio,
      tipoComprobante: r.tipoComprobante,
      origen: r.origen,
      sedeId: r.sedeId,
      sede: r.sede,
      concepto: r.concepto,
      montoBruto: money(r.montoBruto),
      montoDescuento: money(r.montoDescuento),
      montoNeto: money(r.montoNeto),
      pagadorNombre: r.pagadorNombre?.trim() || null,
      alumnoId: r.alumnoId,
      inscripcionCursoVeranoId: r.inscripcionCursoVeranoId,
      cantidadNotas: r.items.length,
      unificada: true,
      notasFuenteIds: r.items.map((i) => i.notaPago.id),
      notasFuenteFolios: r.items.map((i) => i.notaPago.folio),
      fechaPago: isoLocalCdmx(r.fechaPago),
      fechaPagoTexto: formatFechaHoraCdmx(r.fechaPago),
      createdAt: isoLocalCdmx(r.createdAt),
      registradoPor: r.usuario,
    }));
  }

  async generarPdfUnificadaPorId(user: AuthUser, id: string) {
    const unificada = await this.obtenerUnificadaPorId(user, id);
    const pdf = await generarNotaPagoUnificadaPdf(unificada);
    return {
      pdf,
      filename: nombreArchivoNotaUnificada(
        unificada.cantidad,
        unificada.tipoComprobante,
        unificada.folio
      ),
    };
  }
}

export async function cargarNotasResumenPorMovimientoIds(movimientoIds: string[]) {
  if (movimientoIds.length === 0) return new Map<string, ReturnType<typeof serializarNotaPagoResumen>>();

  const notas = await db.notaPago.findMany({
    where: { movimientoId: { in: movimientoIds } },
    select: notaPagoResumenSelect,
  });

  return new Map(
    notas
      .filter((n): n is typeof n & { movimientoId: string } => n.movimientoId !== null)
      .map((n) => [n.movimientoId, serializarNotaPagoResumen(n)])
  );
}
