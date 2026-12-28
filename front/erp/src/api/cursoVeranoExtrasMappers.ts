/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pagos, búsqueda academia, descuentos, inputs/outputs y estado esperado
 * del curso de verano — http://74.208.219.66:3000/api-docs/#/Cursos%20de%20verano
 */

import type { MetodoPago } from '../types';
import type { ModalidadAsistenciaVerano } from './cursosVeranoMappers';
import { parseNotaPago, type NotaPago } from './notasPagoMappers';
import { etiquetaPeriodoPagoHistorial } from '../utils/cursoVeranoPeriodoCobro';

export const CURSO_VERANO_ESTADO_ESPERADO_ENDPOINT = '/cursos-verano/estado-resultados-esperados';
export const CURSO_VERANO_RESUMEN_FINANCIERO_ENDPOINT = '/cursos-verano/resumen-financiero';

export type ConceptoPagoCursoVerano = 'INSCRIPCION' | 'SEMANAL' | 'DIARIO' | 'OTRO';

export type EstadoGrupoCobro = 'ABIERTO' | 'CUBIERTO';

/** Abono individual dentro de un grupo de cobro. */
export interface AbonoGrupoCobro {
  id: string;
  monto: number;
  fecha: string;
  numeroAbono: number;
  notaPagoId?: string;
  folio?: string;
  soloDescuento?: boolean;
}

/**
 * Grupo de cobro (GC-…): adeudo completo pagable en varios abonos y/o con descuento.
 * Se crea automáticamente en pagos parciales, con descuento o al continuar con grupoCobroId.
 */
export interface GrupoCobroCursoVerano {
  id: string;
  folio: string;
  inscripcionId: string;
  concepto: ConceptoPagoCursoVerano | string;
  montoBruto: number;
  montoDescuento: number;
  montoNeto: number;
  montoPagado: number;
  pendiente: number;
  estado: EstadoGrupoCobro;
  semana?: string | null;
  fechaInicio?: string | null;
  abonos?: AbonoGrupoCobro[];
}

export interface PagoCursoVerano {
  id: string;
  inscripcionId: string;
  concepto: ConceptoPagoCursoVerano;
  monto: number;
  montoDescuento: number;
  /** Monto neto cobrado tras descuento (API: pagoFinal). */
  pagoFinal?: number;
  /** Monto antes de descuento (API: montoBruto). */
  montoBruto?: number;
  /** Deuda del periodo al registrar (API: deuda). */
  deuda?: number;
  descuentoAplicado?: number;
  creditoAplicado?: number;
  cantidad?: number | null;
  semana: string | null;
  /** Primer día cubierto (modalidad DIARIO). */
  fechaInicio?: string | null;
  motivoDescuento: string | null;
  fecha: string;
  /** Timestamp ISO del registro (hora del pago). */
  createdAt?: string;
  metodoPago?: MetodoPago;
  nombreInscrito?: string | null;
  esDescuento?: boolean;
  /** Descuento sin cobro en efectivo (API: soloDescuento). Puede abrir un grupo. */
  soloDescuento?: boolean;
  folio?: string;
  notaPagoId?: string;
  /** Unificada persistida (NPU-/NEU-) si el pago fue multipago. */
  notaUnificadaId?: string;
  notaUnificadaFolio?: string;
  /** Grupo que liga abonos parciales / descuentos del mismo cobro. */
  grupoCobroId?: string;
  grupoCobroFolio?: string;
  numeroAbono?: number;
}

/** Desglose financiero devuelto por POST /cursos-verano/{id}/pagos. */
export interface ResultadoFinalPagoCursoVerano {
  pagoFinal: number;
  montoBruto: number;
  deuda: number;
  montoDescuento: number;
  descuentoAplicado: number;
  creditoAplicado: number;
  deudaRestante?: number;
  estatusPago?: string | null;
  soloDescuento?: boolean;
}

export interface LineaAdeudoCursoVerano {
  concepto: ConceptoPagoCursoVerano | string;
  precio: number;
  pagado: number;
  pendiente: number;
  /** Descuentos aplicables al pendiente (API o historial). */
  descuentos?: number;
  /** Pendiente neto tras descuentos. */
  montoAPagar?: number;
  semana?: string | null;
  fecha?: string | null;
  cantidadAdelantada?: number | null;
  cubierto?: boolean;
}

export interface AdeudosInscritoCursoVerano {
  inscripcionId?: string | null;
  modalidadAsistencia?: ModalidadAsistenciaVerano | null;
  inscripcion?: LineaAdeudoCursoVerano | null;
  cuotaActual?: LineaAdeudoCursoVerano | null;
  totalFalta?: number;
  /** Crédito adelantado (API: saldoAFavor). */
  saldoAFavor?: number;
  totalDescuentos?: number;
  montoAPagar?: number;
  semanasAdelantadas?: number;
  diasAdelantados?: number;
  /** Crédito parcial hacia la siguiente semana/día (API: adelantado.creditoParcial). */
  creditoParcial?: number;
  /** Precio por semana o día (API: cuota.precioUnitario). */
  precioUnitarioCuota?: number;
  lineas?: LineaAdeudoCursoVerano[];
}

export interface RegistrarPagoCursoResult {
  pago: PagoCursoVerano;
  adeudos: AdeudosInscritoCursoVerano;
  notaPago?: NotaPago;
  resultado?: ResultadoFinalPagoCursoVerano;
  /** Descuento registrado sin cobro en efectivo (puede abrir grupo). */
  soloDescuento?: boolean;
  /** Monto neto pendiente tras la operación (adeudos enriquecidos). */
  montoAPagarPendiente?: number;
  grupoCobroId?: string;
  grupoCobro?: GrupoCobroCursoVerano;
  numeroAbono?: number;
}

export interface AlumnoAcademiaCursoBusqueda {
  alumnoId: string;
  nombre: string;
  apellido: string;
  nombreCompleto: string;
  grupoId: string | null;
  grupoNombre: string | null;
  sedeId?: string | null;
  sedeNombre?: string | null;
  yaInscritoEnCurso: boolean;
}

export interface DescuentoCursoVerano {
  tipoDescuentoId: string;
  codigo: string | null;
  descripcion: string;
  modoDescuento: 'PORCENTAJE' | 'MONTO';
  monto: number;
  activo: boolean;
}

export interface VariableCursoVerano {
  id: string;
  cursoVeranoId: string;
  codigo: string | null;
  descripcion: string;
  valor: number;
  tipoValor: 'CANTIDAD' | 'MONETARIO';
  predefinido: boolean;
  activo: boolean;
}

export interface LineaIngresoEsperadoCurso {
  concepto: string;
  cantidad: number | null;
  ticketPromedio: number | null;
  total: number;
}

export interface LineaEgresoEsperadoCurso {
  id: string | null;
  descripcion: string;
  valor: number;
}

export interface EstadoResultadosEsperadosCurso {
  sedeId: string | null;
  cursoVeranoId: string | null;
  cursoNombre?: string | null;
  semana: string | null;
  ingresos: { lineas: LineaIngresoEsperadoCurso[]; total: number };
  egresos: { lineas: LineaEgresoEsperadoCurso[]; total: number };
  utilidadEsperada: number;
  margenUtilidad: number | null;
}

export interface ResumenFinancieroCursoVerano {
  sedeId: string | null;
  cursoVeranoId: string | null;
  semana: string | null;
  real: {
    ingresos: number;
    egresos: number;
    neto: number;
  };
  ingresos: {
    total: number;
    porConcepto: { concepto: string; total: number }[];
  };
  egresos: {
    total: number;
    porConcepto: { concepto: string; total: number }[];
  };
  pagos: {
    total: number;
    totalDescuentos: number;
    /** @deprecated usar ingresos.porConcepto */
    porConcepto: { concepto: string; total: number }[];
  };
  cursos: {
    cursoVeranoId: string;
    nombre: string;
    ingresos: number;
    egresos: number;
    neto: number;
  }[];
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function num(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Number(v) || 0;
  return 0;
}

function numNullable(v: unknown): number | null {
  if (v == null || v === '') return null;
  return num(v);
}

function unwrap(raw: unknown): unknown {
  const root = asRecord(raw);
  if (root && 'data' in root) return root.data;
  return raw;
}

function normConcepto(v: unknown): ConceptoPagoCursoVerano {
  const s = v != null ? String(v).toUpperCase() : '';
  if (s === 'INSCRIPCION' || s === 'SEMANAL' || s === 'DIARIO' || s === 'OTRO') return s;
  return 'OTRO';
}

function parseAbonoGrupoCobro(raw: unknown): AbonoGrupoCobro | null {
  const o = asRecord(raw);
  if (!o || o.id == null) return null;
  const numero = Math.max(0, Math.floor(num(o.numeroAbono ?? o.abono ?? o.numero)));
  const nota = asRecord(o.notaPago);
  return {
    id: String(o.id),
    monto: num(o.monto ?? o.esteAbono ?? o.pagoFinal),
    fecha: String(o.fecha ?? o.fechaPago ?? '').slice(0, 10),
    numeroAbono: numero > 0 ? numero : 1,
    notaPagoId:
      o.notaPagoId != null
        ? String(o.notaPagoId)
        : nota?.id != null
          ? String(nota.id)
          : undefined,
    folio:
      o.folio != null
        ? String(o.folio)
        : nota?.folio != null
          ? String(nota.folio)
          : undefined,
    soloDescuento: o.soloDescuento === true || undefined,
  };
}

export function parseGrupoCobroCursoVerano(raw: unknown): GrupoCobroCursoVerano | null {
  const o = asRecord(unwrap(raw));
  if (!o || o.id == null) return null;
  const estadoRaw = String(o.estado ?? o.status ?? 'ABIERTO').toUpperCase();
  const estado: EstadoGrupoCobro = estadoRaw === 'CUBIERTO' ? 'CUBIERTO' : 'ABIERTO';
  const montoBruto = num(o.montoBruto ?? o.subtotal);
  const montoDescuento = num(o.montoDescuento ?? o.descuento);
  const montoNeto = num(
    o.montoNeto ?? o.total ?? (montoBruto > 0 ? Math.max(0, montoBruto - montoDescuento) : 0)
  );
  const montoPagado = num(o.montoPagado ?? o.pagadoAcumulado ?? o.pagado);
  const pendienteExplicito =
    o.pendiente != null && o.pendiente !== ''
      ? num(o.pendiente)
      : o.montoPendiente != null && o.montoPendiente !== ''
        ? num(o.montoPendiente)
        : null;
  const pendiente =
    pendienteExplicito != null ? pendienteExplicito : Math.max(0, montoNeto - montoPagado);
  const abonosRaw = o.abonos ?? o.pagos ?? o.items;
  const abonos = Array.isArray(abonosRaw)
    ? abonosRaw.map(parseAbonoGrupoCobro).filter((a): a is AbonoGrupoCobro => a != null)
    : undefined;
  return {
    id: String(o.id),
    folio: String(o.folio ?? o.folioGrupo ?? ''),
    inscripcionId: o.inscripcionId != null ? String(o.inscripcionId) : '',
    concepto: o.concepto != null ? String(o.concepto) : 'OTRO',
    montoBruto,
    montoDescuento,
    montoNeto,
    montoPagado,
    pendiente,
    estado,
    semana: o.semana != null ? String(o.semana) : null,
    fechaInicio: o.fechaInicio != null ? String(o.fechaInicio).slice(0, 10) : null,
    abonos,
  };
}

export function parsePagoCursoVerano(raw: unknown): PagoCursoVerano {
  const o = asRecord(raw) ?? {};
  const metodo = o.metodoPago != null ? String(o.metodoPago) : undefined;
  const nota = parseNotaPago(o.notaPago);
  const fechaRaw = o.fecha ?? o.fechaPago;
  const tipoDesc = asRecord(o.tipoDescuento);
  const monto = num(o.monto);
  const montoDescuento = num(o.montoDescuento);
  const pagoFinal = num(o.pagoFinal);
  const montoBruto = num(o.montoBruto);
  const deuda = num(o.deuda);
  const descuentoAplicado = num(o.descuentoAplicado);
  const creditoAplicado = num(o.creditoAplicado);
  const pagoFinalResuelto =
    pagoFinal > 0 ? pagoFinal : montoDescuento > 0 && monto > 0 ? monto : monto;
  const montoBrutoResuelto =
    montoBruto > 0
      ? montoBruto
      : creditoAplicado > 0
        ? creditoAplicado
        : montoDescuento > 0 && monto > 0
          ? monto + montoDescuento
          : 0;
  const conceptoRaw = o.concepto != null ? String(o.concepto) : '';
  const soloDescuento = o.soloDescuento === true;
  const esDescuentoExplicito =
    o.esDescuento === true ||
    soloDescuento ||
    /descuento/i.test(String(o.concepto ?? o.tipo ?? o.clave ?? ''));
  const esDescuento =
    esDescuentoExplicito || (montoDescuento > 0 && monto <= 0 && !pagoFinal);
  const motivoDescuento =
    o.motivoDescuento != null
      ? String(o.motivoDescuento)
      : tipoDesc?.descripcion != null
        ? String(tipoDesc.descripcion)
        : tipoDesc?.codigo != null
          ? String(tipoDesc.codigo)
          : esDescuento &&
              conceptoRaw &&
              !['INSCRIPCION', 'SEMANAL', 'DIARIO', 'OTRO'].includes(conceptoRaw.toUpperCase())
            ? conceptoRaw
            : null;
  const grupo = parseGrupoCobroCursoVerano(o.grupoCobro ?? o.grupo);
  const grupoCobroId =
    o.grupoCobroId != null
      ? String(o.grupoCobroId)
      : grupo?.id != null
        ? grupo.id
        : undefined;
  const grupoCobroFolio =
    o.grupoCobroFolio != null
      ? String(o.grupoCobroFolio)
      : o.folioGrupo != null
        ? String(o.folioGrupo)
        : grupo?.folio || undefined;
  const numeroAbonoRaw = o.numeroAbono ?? o.abono;
  const numeroAbono =
    numeroAbonoRaw != null && numeroAbonoRaw !== ''
      ? Math.max(0, Math.floor(num(numeroAbonoRaw)))
      : undefined;
  return {
    id: o.id != null ? String(o.id) : `pago-${Math.random().toString(36).slice(2)}`,
    inscripcionId: o.inscripcionId != null ? String(o.inscripcionId) : '',
    concepto: normConcepto(o.concepto),
    monto,
    montoDescuento,
    pagoFinal: pagoFinalResuelto > 0 ? pagoFinalResuelto : undefined,
    montoBruto: montoBrutoResuelto > 0 ? montoBrutoResuelto : undefined,
    deuda: deuda > 0 ? deuda : undefined,
    descuentoAplicado:
      descuentoAplicado > 0 ? descuentoAplicado : montoDescuento > 0 ? montoDescuento : undefined,
    creditoAplicado: creditoAplicado > 0 ? creditoAplicado : undefined,
    cantidad: numNullable(o.cantidad),
    semana: o.semana != null ? String(o.semana) : null,
    fechaInicio:
      o.fechaInicio != null
        ? String(o.fechaInicio).slice(0, 10)
        : o.fecha_inicio != null
          ? String(o.fecha_inicio).slice(0, 10)
          : null,
    motivoDescuento,
    fecha: fechaRaw != null ? String(fechaRaw).slice(0, 10) : '',
    createdAt:
      o.createdAt != null
        ? String(o.createdAt)
        : o.creadoEn != null
          ? String(o.creadoEn)
          : undefined,
    metodoPago: (metodo as MetodoPago) || undefined,
    nombreInscrito: o.nombreInscrito != null ? String(o.nombreInscrito) : null,
    esDescuento,
    soloDescuento: soloDescuento || undefined,
    folio:
      soloDescuento
        ? undefined
        : nota?.folio ?? (o.folio != null ? String(o.folio) : undefined),
    notaPagoId: soloDescuento ? undefined : nota?.id,
    notaUnificadaId: soloDescuento ? undefined : nota?.notaUnificada?.id,
    notaUnificadaFolio: soloDescuento ? undefined : nota?.notaUnificada?.folio,
    grupoCobroId,
    grupoCobroFolio,
    numeroAbono: numeroAbono && numeroAbono > 0 ? numeroAbono : undefined,
  };
}

/** Añade folio/id de nota a pagos del historial cuando el listado no los trae. */
export function enriquecerPagosCursoConNotas(
  pagos: PagoCursoVerano[],
  notas: NotaPago[]
): PagoCursoVerano[] {
  if (!notas.length) return pagos;
  const porPago = new Map<string, NotaPago>();
  for (const n of notas) {
    if (n.pagoCursoVeranoId) porPago.set(n.pagoCursoVeranoId, n);
  }
  return pagos.map((p) => {
    const nota = porPago.get(p.id);
    if (!nota) return p;
    return {
      ...p,
      folio: nota.folio,
      notaPagoId: nota.id,
      notaUnificadaId: nota.notaUnificada?.id ?? p.notaUnificadaId,
      notaUnificadaFolio: nota.notaUnificada?.folio ?? p.notaUnificadaFolio,
      grupoCobroId: p.grupoCobroId ?? nota.grupoCobroId ?? undefined,
      grupoCobroFolio: p.grupoCobroFolio ?? nota.grupoCobroFolio ?? undefined,
      numeroAbono: p.numeroAbono ?? nota.numeroAbono ?? undefined,
      metodoPago: p.metodoPago || nota.metodoPago,
    };
  });
}

export function parsePagosCursoVerano(raw: unknown): PagoCursoVerano[] {
  const data = unwrap(raw);
  const lista = Array.isArray(data)
    ? data
    : Array.isArray(asRecord(data)?.pagos)
      ? (asRecord(data)!.pagos as unknown[])
      : [];
  return lista.map(parsePagoCursoVerano);
}

const CONCEPTO_PAGO_LABEL: Record<ConceptoPagoCursoVerano, string> = {
  INSCRIPCION: 'Inscripción',
  SEMANAL: 'Semanal',
  DIARIO: 'Diario',
  OTRO: 'Otro',
};

/** Filas para HistorialPagosTabla a partir de pagos del curso (una fila por pago). */
export function filasHistorialPagosCursoVerano(
  pagos: PagoCursoVerano[],
  opts: { incluirInscrito?: boolean; precioSemanal?: number; precioDiario?: number } = {}
) {
  return [...pagos]
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id.localeCompare(a.id))
    .map((p) => {
      const tieneDescuento = (p.descuentoAplicado ?? p.montoDescuento) > 0;
      const etiquetaBase =
        tieneDescuento && p.motivoDescuento
          ? p.motivoDescuento
          : p.esDescuento
            ? p.motivoDescuento || 'Descuento'
            : CONCEPTO_PAGO_LABEL[p.concepto] || p.concepto;
      const tarifaRef =
        p.concepto === 'DIARIO'
          ? opts.precioDiario
          : p.concepto === 'SEMANAL'
            ? opts.precioSemanal
            : undefined;
      const periodo = etiquetaPeriodoPagoHistorial({
        concepto: p.concepto,
        cantidad: p.cantidad,
        semana: p.semana,
        fechaInicio: p.fechaInicio,
        monto: p.pagoFinal ?? p.monto,
        montoBruto: p.montoBruto ?? (p.monto + (p.descuentoAplicado ?? p.montoDescuento)),
        tarifaRef,
      });
      const etiquetaConcepto = [
        etiquetaBase,
        periodo,
        !periodo && p.cantidad != null && p.cantidad > 1 ? `×${p.cantidad}` : '',
        !periodo && p.semana ? `sem. ${p.semana}` : '',
        p.grupoCobroFolio
          ? `${p.grupoCobroFolio}${p.numeroAbono ? ` · abono ${p.numeroAbono}` : ''}`
          : p.numeroAbono
            ? `abono ${p.numeroAbono}`
            : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const concepto =
        opts.incluirInscrito && p.nombreInscrito
          ? `${p.nombreInscrito} — ${etiquetaConcepto}`
          : etiquetaConcepto;
      const esSoloDescuento = p.soloDescuento === true;
      const montoNeto =
        esSoloDescuento || (p.esDescuento && p.monto <= 0)
          ? -(p.descuentoAplicado ?? p.montoDescuento)
          : p.pagoFinal ?? p.monto;
      const montoBruto =
        !esSoloDescuento &&
        !p.esDescuento &&
        (p.descuentoAplicado ?? p.montoDescuento) > 0 &&
        (p.montoBruto ?? 0) > montoNeto
          ? p.montoBruto
          : undefined;
      const cancelable = !esSoloDescuento && !p.esDescuento && Number(montoNeto) > 0;
      return {
        id: p.id,
        monto: montoNeto,
        montoBruto,
        fecha: p.fecha,
        hora: p.createdAt,
        metodoPago: esSoloDescuento ? undefined : p.metodoPago,
        concepto,
        recibo: esSoloDescuento ? undefined : p.folio,
        notaPagoId: esSoloDescuento ? undefined : p.notaPagoId,
        notaUnificadaId: esSoloDescuento ? undefined : p.notaUnificadaId,
        notaUnificadaFolio: esSoloDescuento ? undefined : p.notaUnificadaFolio,
        cancelable,
        pagoIds: cancelable ? [p.id] : undefined,
        descuento: tieneDescuento
          ? {
              tipo: p.motivoDescuento || 'Descuento',
              monto: p.descuentoAplicado ?? p.montoDescuento,
            }
          : undefined,
      };
    });
}

function parseLineaAdeudoCurso(
  raw: unknown,
  opts: { modalidad?: ModalidadAsistenciaVerano | null; conceptoFallback?: ConceptoPagoCursoVerano } = {}
): LineaAdeudoCursoVerano | null {
  const o = asRecord(raw);
  if (!o) return null;
  const precio = num(
    o.precio ??
      o.esperado ??
      o.montoExigible ??
      o.precioUnitario ??
      o.total ??
      o.monto
  );
  const pagado = num(o.pagado ?? o.montoPagado ?? o.pagadoTotal);
  const brutoCalculado = Math.max(0, precio - pagado);
  const faltaApi =
    o.falta != null && o.falta !== '' ? num(o.falta) : undefined;
  const pendienteExplicito =
    o.pendiente != null && o.pendiente !== ''
      ? num(o.pendiente)
      : o.montoPendiente != null && o.montoPendiente !== ''
        ? num(o.montoPendiente)
        : o.adeudo != null && o.adeudo !== ''
          ? num(o.adeudo)
          : undefined;
  /** Bruto pendiente (precio − pagado). `falta` del API es el neto a pagar, no el bruto. */
  const pendiente =
    pendienteExplicito != null && faltaApi == null
      ? pendienteExplicito
      : brutoCalculado > 0
        ? brutoCalculado
        : pendienteExplicito ?? faltaApi ?? 0;
  const descuentosApi = num(o.descuentos ?? o.montoDescuento ?? o.totalDescuentos);
  const montoAPagarApi = num(o.montoAPagar ?? o.faltaNeta ?? o.aPagar ?? o.neto);
  const montoAPagar =
    faltaApi != null
      ? faltaApi
      : montoAPagarApi > 0
        ? montoAPagarApi
        : descuentosApi > 0 && pendiente > 0
          ? Math.max(0, pendiente - descuentosApi)
          : pendiente > 0
            ? pendiente
            : undefined;
  const descuentos =
    descuentosApi > 0
      ? descuentosApi
      : pendiente > 0 && montoAPagar != null && pendiente > montoAPagar
        ? pendiente - montoAPagar
        : undefined;
  const conceptoRaw = o.concepto != null ? String(o.concepto) : '';
  const referencia = o.referencia != null ? String(o.referencia) : null;
  const modalidad = opts.modalidad ?? null;
  const conceptoFallback =
    opts.conceptoFallback ??
    (modalidad === 'DIARIO' ? 'DIARIO' : modalidad === 'SEMANAL' ? 'SEMANAL' : 'OTRO');
  return {
    concepto:
      conceptoRaw === 'INSCRIPCION' ||
      conceptoRaw === 'SEMANAL' ||
      conceptoRaw === 'DIARIO' ||
      conceptoRaw === 'OTRO'
        ? normConcepto(conceptoRaw)
        : conceptoRaw || conceptoFallback,
    precio,
    pagado,
    pendiente,
    descuentos,
    montoAPagar: montoAPagar != null && montoAPagar >= 0 ? montoAPagar : undefined,
    semana:
      o.semana != null
        ? String(o.semana)
        : modalidad === 'SEMANAL' && referencia
          ? referencia
          : null,
    fecha:
      o.fecha != null
        ? String(o.fecha).slice(0, 10)
        : modalidad === 'DIARIO' && referencia
          ? referencia.slice(0, 10)
          : null,
    cantidadAdelantada: numNullable(o.cantidadAdelantada ?? o.adelantadas ?? o.cantidad),
    cubierto: o.cubierto === true || (montoAPagar ?? pendiente) <= 0,
  };
}

export function parseAdeudosInscritoCurso(raw: unknown): AdeudosInscritoCursoVerano {
  const root = asRecord(unwrap(raw)) ?? {};
  const nested = asRecord(root.adeudos) ?? root;
  const cuotaWrap = asRecord(nested.cuota) ?? asRecord(root.cuota);
  const modalidadRaw =
    nested.modalidadAsistencia ??
    root.modalidadAsistencia ??
    cuotaWrap?.modalidad;
  const modalidadAsistencia: ModalidadAsistenciaVerano | null =
    modalidadRaw === 'DIARIO' || modalidadRaw === 'SEMANAL' ? modalidadRaw : null;
  const conceptoCuota: ConceptoPagoCursoVerano =
    modalidadAsistencia === 'DIARIO' ? 'DIARIO' : 'SEMANAL';

  const inscripcion =
    parseLineaAdeudoCurso(nested.inscripcion, { conceptoFallback: 'INSCRIPCION' }) ??
    parseLineaAdeudoCurso(root.inscripcion, { conceptoFallback: 'INSCRIPCION' });

  let cuotaActual =
    parseLineaAdeudoCurso(nested.cuotaActual, {
      modalidad: modalidadAsistencia,
      conceptoFallback: conceptoCuota,
    }) ??
    parseLineaAdeudoCurso(root.cuotaActual, {
      modalidad: modalidadAsistencia,
      conceptoFallback: conceptoCuota,
    }) ??
    parseLineaAdeudoCurso(cuotaWrap?.actual, {
      modalidad: modalidadAsistencia,
      conceptoFallback: conceptoCuota,
    });

  if (!cuotaActual && cuotaWrap) {
    const precioUnitario = num(cuotaWrap.precioUnitario);
    if (precioUnitario > 0) {
      cuotaActual = {
        concepto: conceptoCuota,
        precio: precioUnitario,
        pagado: 0,
        pendiente: precioUnitario,
        semana:
          modalidadAsistencia === 'SEMANAL' && cuotaWrap.periodoReferencia != null
            ? String(cuotaWrap.periodoReferencia)
            : null,
        fecha:
          modalidadAsistencia === 'DIARIO' && cuotaWrap.periodoReferencia != null
            ? String(cuotaWrap.periodoReferencia).slice(0, 10)
            : null,
        cubierto: false,
      };
    }
  }

  const adelantado =
    asRecord(nested.adelantado) ??
    asRecord(root.adelantado) ??
    asRecord(cuotaWrap?.adelantado);
  const unidadesAdelantadas = num(adelantado?.unidadesCompletas);
  const creditoParcial = num(adelantado?.creditoParcial);
  const precioUnitarioCuota = num(cuotaWrap?.precioUnitario);

  const lineasRaw = Array.isArray(nested.lineas)
    ? nested.lineas
    : Array.isArray(cuotaWrap?.periodos)
      ? cuotaWrap.periodos
      : Array.isArray(root.lineas)
        ? root.lineas
        : [];
  const lineas = lineasRaw
    .map((l) =>
      parseLineaAdeudoCurso(l, {
        modalidad: modalidadAsistencia,
        conceptoFallback: conceptoCuota,
      })
    )
    .filter((l): l is LineaAdeudoCursoVerano => l != null);

  return {
    inscripcionId:
      nested.inscripcionId != null
        ? String(nested.inscripcionId)
        : root.inscripcionId != null
          ? String(root.inscripcionId)
          : null,
    modalidadAsistencia,
    inscripcion,
    cuotaActual,
    semanasAdelantadas:
      modalidadAsistencia === 'SEMANAL'
        ? num(
            nested.semanasAdelantadas ??
              root.semanasAdelantadas ??
              nested.adelantoSemanas ??
              unidadesAdelantadas
          )
        : num(nested.semanasAdelantadas ?? root.semanasAdelantadas ?? nested.adelantoSemanas),
    diasAdelantados:
      modalidadAsistencia === 'DIARIO'
        ? num(
            nested.diasAdelantados ??
              root.diasAdelantados ??
              nested.adelantoDias ??
              unidadesAdelantadas
          )
        : num(nested.diasAdelantados ?? root.diasAdelantados ?? nested.adelantoDias),
    creditoParcial: creditoParcial > 0 ? creditoParcial : undefined,
    precioUnitarioCuota: precioUnitarioCuota > 0 ? precioUnitarioCuota : undefined,
    totalFalta: num(nested.totalFalta ?? root.totalFalta ?? 0) || undefined,
    saldoAFavor: num(nested.saldoAFavor ?? root.saldoAFavor ?? 0) || undefined,
    totalDescuentos:
      num(nested.totalDescuentos ?? nested.descuentos ?? root.totalDescuentos ?? 0) || undefined,
    montoAPagar:
      num(nested.montoAPagar ?? nested.totalAPagar ?? nested.aPagar ?? root.montoAPagar ?? 0) ||
      undefined,
    lineas: lineas.length ? lineas : undefined,
  };
}

function parseResultadoFinalPagoCurso(raw: unknown): ResultadoFinalPagoCursoVerano | undefined {
  const o = asRecord(raw);
  if (!o) return undefined;
  const soloDescuento = o.soloDescuento === true;
  const pagoFinal = num(o.pagoFinal ?? o.montoNeto);
  const montoBruto = num(o.montoBruto);
  const descuentoAplicado = num(o.descuentoAplicado ?? o.montoDescuento);
  const deudaRestante = num(o.deudaRestante);
  if (pagoFinal <= 0 && montoBruto <= 0 && descuentoAplicado <= 0 && !soloDescuento) {
    return undefined;
  }
  return {
    pagoFinal:
      soloDescuento && pagoFinal <= 0
        ? deudaRestante
        : pagoFinal > 0
          ? pagoFinal
          : num(o.monto),
    montoBruto,
    deuda: num(o.deuda),
    montoDescuento: num(o.montoDescuento),
    descuentoAplicado,
    creditoAplicado: num(o.creditoAplicado),
    deudaRestante: deudaRestante > 0 ? deudaRestante : undefined,
    estatusPago: o.estatusPago != null ? String(o.estatusPago) : null,
    soloDescuento: soloDescuento || undefined,
  };
}

export function parseRegistrarPagoCursoResult(
  raw: unknown,
  opts: { soloDescuento?: boolean } = {}
): RegistrarPagoCursoResult {
  const o = asRecord(unwrap(raw)) ?? {};
  const pagoRaw = asRecord(o.pago) ?? o;
  const adeudosRaw = o.adeudos ?? pagoRaw.adeudos ?? o;
  const adeudos = parseAdeudosInscritoCurso(adeudosRaw);
  const pago = parsePagoCursoVerano(pagoRaw);
  const soloDescuento =
    opts.soloDescuento === true ||
    o.soloDescuento === true ||
    pagoRaw.soloDescuento === true ||
    pago.soloDescuento === true;

  const grupoCobro =
    parseGrupoCobroCursoVerano(o.grupoCobro) ??
    parseGrupoCobroCursoVerano(pagoRaw.grupoCobro) ??
    null;
  const grupoCobroId =
    o.grupoCobroId != null
      ? String(o.grupoCobroId)
      : pago.grupoCobroId ?? grupoCobro?.id;
  const numeroAbonoRaw = o.numeroAbono ?? pagoRaw.numeroAbono ?? pago.numeroAbono;
  const numeroAbono =
    numeroAbonoRaw != null && numeroAbonoRaw !== ''
      ? Math.max(0, Math.floor(num(numeroAbonoRaw)))
      : undefined;

  if (grupoCobroId) pago.grupoCobroId = grupoCobroId;
  if (grupoCobro?.folio) pago.grupoCobroFolio = grupoCobro.folio;
  if (numeroAbono && numeroAbono > 0) pago.numeroAbono = numeroAbono;

  let notaPago =
    soloDescuento
      ? undefined
      : parseNotaPago(o.notaPago) ?? parseNotaPago(pagoRaw.notaPago) ?? undefined;

  if (notaPago && grupoCobro) {
    notaPago = {
      ...notaPago,
      grupoCobroId: notaPago.grupoCobroId ?? grupoCobro.id,
      grupoCobroFolio: notaPago.grupoCobroFolio ?? grupoCobro.folio ?? null,
      numeroAbono: notaPago.numeroAbono ?? (numeroAbono && numeroAbono > 0 ? numeroAbono : null),
      pagadoAcumulado: notaPago.pagadoAcumulado ?? grupoCobro.montoPagado,
      pendiente: notaPago.pendiente ?? grupoCobro.pendiente,
      montoBruto: notaPago.montoBruto || grupoCobro.montoBruto,
      montoDescuento: notaPago.montoDescuento || grupoCobro.montoDescuento,
      montoNeto: notaPago.montoNeto || grupoCobro.montoNeto,
      esteAbono:
        notaPago.esteAbono ??
        (pago.monto > 0 ? pago.pagoFinal ?? pago.monto : undefined),
    };
  }

  if (soloDescuento) {
    pago.soloDescuento = true;
    pago.esDescuento = true;
    pago.folio = undefined;
    pago.notaPagoId = undefined;
  } else if (notaPago) {
    pago.folio = notaPago.folio;
    pago.notaPagoId = notaPago.id;
  }

  let resultado = parseResultadoFinalPagoCurso(o) ?? parseResultadoFinalPagoCurso(pagoRaw);
  const brutoPendiente =
    adeudos.totalFalta ??
    (adeudos.inscripcion?.pendiente ?? 0) + (adeudos.cuotaActual?.pendiente ?? 0);
  const montoAPagarPendiente =
    adeudos.montoAPagar ?? (brutoPendiente > 0 ? brutoPendiente : undefined);

  if (soloDescuento && resultado) {
    resultado = {
      ...resultado,
      soloDescuento: true,
      pagoFinal: montoAPagarPendiente ?? resultado.deudaRestante ?? 0,
    };
  }

  return {
    pago,
    adeudos,
    notaPago,
    resultado,
    soloDescuento: soloDescuento || undefined,
    montoAPagarPendiente,
    grupoCobroId,
    grupoCobro: grupoCobro ?? undefined,
    numeroAbono: numeroAbono && numeroAbono > 0 ? numeroAbono : undefined,
  };
}

export function parseAlumnoAcademiaCursoBusqueda(raw: unknown): AlumnoAcademiaCursoBusqueda | null {
  const o = asRecord(raw);
  if (!o) return null;
  const alumnoId = o.alumnoId != null ? String(o.alumnoId) : o.id != null ? String(o.id) : '';
  if (!alumnoId) return null;
  const nombre = o.nombre != null ? String(o.nombre) : '';
  const apellido = o.apellido != null ? String(o.apellido) : '';
  const nombreCompleto =
    o.nombreCompleto != null
      ? String(o.nombreCompleto)
      : `${nombre} ${apellido}`.trim() || 'Alumno';
  const grupoRec = asRecord(o.grupo);
  const grupoId =
    o.grupoId != null
      ? String(o.grupoId)
      : grupoRec?.id != null
        ? String(grupoRec.id)
        : null;
  const grupoNombre =
    o.grupoNombre != null
      ? String(o.grupoNombre)
      : grupoRec?.nombre != null
        ? String(grupoRec.nombre)
        : null;
  const sedeId =
    o.sedeId != null
      ? String(o.sedeId)
      : grupoRec?.sedeId != null
        ? String(grupoRec.sedeId)
        : null;
  return {
    alumnoId,
    nombre,
    apellido,
    nombreCompleto,
    grupoId,
    grupoNombre,
    sedeId,
    sedeNombre: o.sedeNombre != null ? String(o.sedeNombre) : null,
    yaInscritoEnCurso: o.yaInscritoEnCurso === true,
  };
}

export function parseAlumnosAcademiaCursoBusqueda(raw: unknown): AlumnoAcademiaCursoBusqueda[] {
  const data = unwrap(raw);
  const lista = Array.isArray(data)
    ? data
    : Array.isArray(asRecord(data)?.alumnos)
      ? (asRecord(data)!.alumnos as unknown[])
      : [];
  return lista
    .map(parseAlumnoAcademiaCursoBusqueda)
    .filter((a): a is AlumnoAcademiaCursoBusqueda => a != null);
}

export function parseDescuentoCursoVerano(raw: unknown): DescuentoCursoVerano | null {
  const o = asRecord(raw);
  if (!o) return null;

  const tipoAnidado = asRecord(o.tipoDescuento);
  const id =
    o.tipoDescuentoId != null
      ? String(o.tipoDescuentoId)
      : tipoAnidado?.id != null
        ? String(tipoAnidado.id)
        : o.id != null
          ? String(o.id)
          : '';
  if (!id) return null;

  const codigo =
    o.codigo != null
      ? String(o.codigo)
      : tipoAnidado?.codigo != null
        ? String(tipoAnidado.codigo)
        : null;

  const descripcionRaw =
    o.descripcion != null
      ? String(o.descripcion)
      : o.label != null
        ? String(o.label)
        : tipoAnidado?.descripcion != null
          ? String(tipoAnidado.descripcion)
          : '';

  const descripcion =
    descripcionRaw.trim() || codigo?.trim() || 'Descuento';

  return {
    tipoDescuentoId: id,
    codigo,
    descripcion,
    modoDescuento: o.modoDescuento === 'PORCENTAJE' ? 'PORCENTAJE' : 'MONTO',
    monto: num(o.monto),
    activo: o.activo !== false,
  };
}

export function parseDescuentosCursoVerano(raw: unknown): DescuentoCursoVerano[] {
  const data = unwrap(raw);
  const lista = Array.isArray(data)
    ? data
    : Array.isArray(asRecord(data)?.montos)
      ? (asRecord(data)!.montos as unknown[])
      : Array.isArray(asRecord(data)?.descuentos)
        ? (asRecord(data)!.descuentos as unknown[])
        : [];
  return lista
    .map(parseDescuentoCursoVerano)
    .filter((d): d is DescuentoCursoVerano => d != null);
}

export function parseVariableCursoVerano(raw: unknown): VariableCursoVerano | null {
  const o = asRecord(raw);
  if (!o) return null;
  const id = o.id != null ? String(o.id) : '';
  if (!id) return null;
  return {
    id,
    cursoVeranoId: o.cursoVeranoId != null ? String(o.cursoVeranoId) : '',
    codigo: o.codigo != null ? String(o.codigo) : null,
    descripcion: o.descripcion != null ? String(o.descripcion) : '',
    valor: num(o.valor),
    tipoValor: o.tipoValor === 'CANTIDAD' ? 'CANTIDAD' : 'MONETARIO',
    predefinido: o.predefinido === true,
    activo: o.activo !== false,
  };
}

export function parseVariablesCursoVerano(raw: unknown): VariableCursoVerano[] {
  const data = unwrap(raw);
  const lista = Array.isArray(data) ? data : [];
  return lista
    .map(parseVariableCursoVerano)
    .filter((v): v is VariableCursoVerano => v != null);
}

export function parseEstadoResultadosEsperadosCurso(raw: unknown): EstadoResultadosEsperadosCurso {
  const o = asRecord(unwrap(raw)) ?? {};
  const ing = asRecord(o.ingresos) ?? {};
  const egr = asRecord(o.egresos) ?? {};
  const lineasIng = Array.isArray(ing.lineas) ? (ing.lineas as unknown[]) : [];
  const lineasEgr = Array.isArray(egr.lineas) ? (egr.lineas as unknown[]) : [];
  return {
    sedeId: o.sedeId != null ? String(o.sedeId) : null,
    cursoVeranoId: o.cursoVeranoId != null ? String(o.cursoVeranoId) : null,
    cursoNombre: o.cursoNombre != null ? String(o.cursoNombre) : null,
    semana: o.semana != null ? String(o.semana) : null,
    ingresos: {
      lineas: lineasIng.map((l) => {
        const r = asRecord(l) ?? {};
        return {
          concepto: r.concepto != null ? String(r.concepto) : '',
          cantidad: numNullable(r.cantidad),
          ticketPromedio: numNullable(r.ticketPromedio),
          total: num(r.total),
        };
      }),
      total: num(ing.total),
    },
    egresos: {
      lineas: lineasEgr.map((l) => {
        const r = asRecord(l) ?? {};
        return {
          id: r.id != null ? String(r.id) : null,
          descripcion: r.descripcion != null ? String(r.descripcion) : '',
          valor: num(r.valor),
        };
      }),
      total: num(egr.total),
    },
    utilidadEsperada: num(o.utilidadEsperada),
    margenUtilidad: numNullable(o.margenUtilidad),
  };
}

export function parseResumenFinancieroCursoVerano(raw: unknown): ResumenFinancieroCursoVerano {
  const o = asRecord(unwrap(raw)) ?? {};
  const real = asRecord(o.real) ?? {};
  const pagos = asRecord(o.pagos) ?? {};
  const ing = asRecord(o.ingresos) ?? {};
  const egr = asRecord(o.egresos) ?? {};
  const mapConceptos = (arr: unknown[]) =>
    arr.map((item) => {
      const r = asRecord(item) ?? {};
      return {
        concepto: r.concepto != null ? String(r.concepto) : 'OTRO',
        total: num(r.total),
      };
    });
  const porConceptoPagos = Array.isArray(pagos.porConcepto) ? (pagos.porConcepto as unknown[]) : [];
  const porConceptoIng = Array.isArray(ing.porConcepto)
    ? (ing.porConcepto as unknown[])
    : porConceptoPagos;
  const porConceptoEgr = Array.isArray(egr.porConcepto) ? (egr.porConcepto as unknown[]) : [];
  const cursos = Array.isArray(o.cursos) ? (o.cursos as unknown[]) : [];
  const ingresosPorConcepto = mapConceptos(porConceptoIng);
  const egresosPorConcepto = mapConceptos(porConceptoEgr);
  const totalIng = num(ing.total) || num(real.ingresos);
  const totalEgr = num(egr.total) || num(real.egresos);
  return {
    sedeId: o.sedeId != null ? String(o.sedeId) : null,
    cursoVeranoId: o.cursoVeranoId != null ? String(o.cursoVeranoId) : null,
    semana: o.semana != null ? String(o.semana) : null,
    real: {
      ingresos: num(real.ingresos),
      egresos: num(real.egresos),
      neto: num(real.neto),
    },
    ingresos: {
      total: totalIng,
      porConcepto: ingresosPorConcepto,
    },
    egresos: {
      total: totalEgr,
      porConcepto: egresosPorConcepto,
    },
    pagos: {
      total: num(pagos.total),
      totalDescuentos: num(pagos.totalDescuentos),
      porConcepto: ingresosPorConcepto,
    },
    cursos: cursos.map((item) => {
      const r = asRecord(item) ?? {};
      return {
        cursoVeranoId: r.cursoVeranoId != null ? String(r.cursoVeranoId) : '',
        nombre: r.nombre != null ? String(r.nombre) : 'Curso',
        ingresos: num(r.ingresos),
        egresos: num(r.egresos),
        neto: num(r.neto),
      };
    }),
  };
}

export interface CopiarAlumnoCursoItem {
  alumnoId: string;
  modalidadAsistencia?: ModalidadAsistenciaVerano;
  kitBienvenidaEntregado?: boolean;
}
