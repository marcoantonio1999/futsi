/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MovimientoAlumno } from '../types';
import { getLocalTodayISO } from '../constants/pagos';

/** Justificación embebida en un mes (API: JustificacionAdeudoAlumno). */
export interface JustificacionAdeudoAlumno {
  razon: string;
  justificadoPor: string;
  justificadoPorId?: string;
  justificadoPorEmail?: string;
  justificadoEn: string;
}

/** Registro interno/mock con mes asociado. */
export interface JustificacionAdeudoRegistro extends JustificacionAdeudoAlumno {
  mes: string;
}

/** Ítem del listado GET /justificaciones-adeudo. */
export interface JustificacionAdeudoListItem {
  id: string;
  mes: string;
  razon: string;
  justificadoPor: {
    id: string;
    nombre: string;
    email?: string;
    rol?: string;
  };
  justificadoEn: string;
}

export type EstadoAdeudoMensual = 'pagado' | 'adeudo' | 'justificado' | 'parcial';

export interface AdeudoMensualAlumno {
  mes: string;
  mesLabel: string;
  montoAPagar: number;
  montoPagado: number;
  montoAdeudado: number;
  montoExigible: number;
  estado: EstadoAdeudoMensual;
  justificacion?: JustificacionAdeudoAlumno;
  /** Comentarios y monto del descuento por justificación (también si es parcial). */
  justificacionDescuento?: {
    tipo: string;
    comentarios: string;
    porcentajeDescuento: number;
    monto: number;
    justificadoPor: string;
    justificadoEn: string;
  };
}

export interface ResumenAdeudosAlumno {
  /** Tarifa usada en el cálculo (grupo o query tarifaMensual). */
  tarifaMensual?: number;
  meses: AdeudoMensualAlumno[];
  totalAdeudoPendiente: number;
  totalMesesConAdeudo: number;
  mesDesde: string;
  mesHasta: string;
  /** Anticipo mensual sin mes asignado (excedente en cascada). */
  saldoAFavor?: number;
  /** Anticipos aplicados a meses futuros (con mes). */
  anticipos?: Array<{
    mes: string;
    mesLabel: string;
    monto: number;
    completo: boolean;
  }>;
  /** Temporada activa que acota el calendario de academia. */
  temporada?: {
    id: string;
    nombre: string;
    fechaInicio: string;
    fechaFin: string;
    mesDesde: string;
    mesHasta: string;
  } | null;
  /** Justificación operativa del alumno (habilita botón Justificar). */
  justificacionAlumno?: 'NO_APLICA' | 'PERMISO' | 'LESION' | 'INGRESO_TARDIO';
}

const MESES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export function labelMesAdeudo(mes: string): string {
  const [y, m] = mes.split('-');
  const idx = Number(m) - 1;
  return `${MESES_ES[idx] ?? mes} ${y}`;
}

/** Mes con adeudo real en resumen/ticket (excluye pagado, justificado y cancelado). */
export function mesAdeudoActivoEnResumen(m: AdeudoMensualAlumno): boolean {
  if (m.montoExigible <= 0.009) return false;
  if (m.estado === 'justificado' || m.estado === 'pagado') return false;
  return m.estado === 'adeudo' || m.estado === 'parcial';
}

export function iterMesesAdeudo(desde: string, hasta: string): string[] {
  const [y0, m0] = desde.split('-').map(Number);
  const [y1, m1] = hasta.split('-').map(Number);
  const out: string[] = [];
  let y = y0;
  let m = m0;
  while (y < y1 || (y === y1 && m <= m1)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export function mesAnteriorAdeudo(mes: string, cantidad = 1): string {
  const [y, m] = mes.split('-').map(Number);
  let ny = y;
  let nm = m - cantidad;
  while (nm < 1) {
    nm += 12;
    ny -= 1;
  }
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

const MESES_NOMBRE_ADEUDO: Record<string, string> = {
  enero: '01', febrero: '02', marzo: '03', abril: '04', mayo: '05', junio: '06',
  julio: '07', agosto: '08', septiembre: '09', octubre: '10', noviembre: '11', diciembre: '12',
};

function mesDesdeConceptoPago(concepto: string | undefined): string | null {
  const plano = (concepto || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
  const match = plano.match(
    /\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+(20\d{2})\b/
  );
  const nombre = match?.[1];
  const year = match?.[2];
  if (!nombre || !year || !/^(abono|mensualidad|anticipo|mensualidades)\b/.test(plano.trim())) {
    return null;
  }
  const mm = MESES_NOMBRE_ADEUDO[nombre];
  return mm ? `${year}-${mm}` : null;
}

function esConceptoMensualidad(concepto: string): boolean {
  const c = concepto
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
  if (c.includes('mensualidad')) return true;
  if (c === 'otro concepto de pago' || c.startsWith('otro concepto de pago ')) return true;
  if (/^mens\b/.test(c)) return true;
  if (/^abono\s/.test(c)) return true;
  if (/^anticipo\s/.test(c)) return true;
  return false;
}

/** Descuentos Cat/Hermanos/Pago efectivo: bajan la tarifa también en meses siguientes. */
function esDescuentoCategoriaRecurrente(
  concepto: string | undefined,
  monto: number,
  tarifaMensual: number
): boolean {
  if (!(monto > 0.009) || !(tarifaMensual > 0.009)) return false;
  const c = (concepto || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
  if (/cat\s*2021|cat\s*2022|hermanos|pago efectivo|bimestre/.test(c)) return true;
  const netosOperativos = [1950, 2750, 2550];
  return netosOperativos.some((neto) => Math.abs(tarifaMensual - neto - monto) <= 0.02);
}

function mesDirigidoMovimiento(m: MovimientoAlumno): string | null {
  const explicito = m.mesAplicado?.trim();
  const mes = explicito && /^\d{4}-(0[1-9]|1[0-2])$/.test(explicito)
    ? explicito
    : mesDesdeConceptoPago(m.concepto);
  return mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) ? mes : null;
}

/** Solo mensualidades sin mes van a la bolsa de cascada. */
function pagoEntraBolsaMensualidad(m: MovimientoAlumno): boolean {
  if (mesDirigidoMovimiento(m)) return false;
  return esConceptoMensualidad(m.concepto);
}

function resumenMes(
  jugadorId: string,
  historial: MovimientoAlumno[],
  mes: string
): { totalPagos: number; totalDescuentos: number; pagosDirigidos: number } {
  const movs = historial.filter((m) => m.jugadorId === jugadorId);
  let totalDescuentos = 0;
  let totalPagosCascada = 0;
  let pagosDirigidos = 0;

  for (const m of movs) {
    if (m.tipo === 'descuento') {
      const mesDir = m.mesAplicado?.trim();
      const mesDesc =
        mesDir && /^\d{4}-(0[1-9]|1[0-2])$/.test(mesDir) ? mesDir : m.fecha.slice(0, 7);
      if (mesDesc === mes) totalDescuentos += m.monto;
      continue;
    }
    if (m.tipo !== 'pago') continue;
    const mesDir = mesDirigidoMovimiento(m);
    if (mesDir) {
      if (mesDir === mes) pagosDirigidos += m.monto;
      continue;
    }
    if (m.fecha.startsWith(mes) && pagoEntraBolsaMensualidad(m)) totalPagosCascada += m.monto;
  }

  return { totalPagos: totalPagosCascada, totalDescuentos, pagosDirigidos };
}

export function calcularAdeudosAlumnoLocal(params: {
  jugadorId: string;
  historial: MovimientoAlumno[];
  tarifaMensual: number;
  mesDesde: string;
  mesHasta: string;
  justificaciones?: JustificacionAdeudoRegistro[];
  fechaAlta?: string;
}): ResumenAdeudosAlumno {
  const {
    jugadorId,
    historial,
    tarifaMensual,
    mesDesde,
    mesHasta,
    justificaciones = [],
  } = params;
  const justMap = new Map(justificaciones.map((j) => [j.mes, j]));
  const mesesIter = iterMesesAdeudo(mesDesde, mesHasta);
  const mesesSet = new Set(mesesIter);

  // Bolsa en cascada: solo mensualidades sin mesAplicado (uniforme/inscripción no aplican).
  let bolsa = 0;
  let anticipoFueraRango = 0;
  for (const m of historial) {
    if (m.jugadorId !== jugadorId || m.tipo !== 'pago') continue;
    const mesDir = mesDirigidoMovimiento(m);
    if (mesDir) {
      if (!mesesSet.has(mesDir)) anticipoFueraRango += m.monto;
      continue;
    }
    if (!pagoEntraBolsaMensualidad(m)) continue;
    const mesMov = m.fecha.slice(0, 7);
    if (mesesSet.has(mesMov)) bolsa += m.monto;
  }

  let restante = bolsa + anticipoFueraRango;

  let descuentoRecurrente = 0;
  let mesInicioDescuentoRecurrente: string | null = null;
  for (const m of historial) {
    if (m.jugadorId !== jugadorId || m.tipo !== 'descuento' || !(m.monto > 0)) continue;
    if (!esDescuentoCategoriaRecurrente(m.concepto, m.monto, tarifaMensual)) continue;
    const mesDir = m.mesAplicado?.trim();
    const mesDesc =
      mesDir && /^\d{4}-(0[1-9]|1[0-2])$/.test(mesDir) ? mesDir : m.fecha.slice(0, 7);
    const capped = Math.min(m.monto, tarifaMensual);
    if (capped >= descuentoRecurrente - 0.009) {
      descuentoRecurrente = capped;
      if (!mesInicioDescuentoRecurrente || mesDesc < mesInicioDescuentoRecurrente) {
        mesInicioDescuentoRecurrente = mesDesc;
      }
    }
  }

  const prep = mesesIter.map((mes) => {
    const resumen = resumenMes(jugadorId, historial, mes);
    let totalDescuentos = resumen.totalDescuentos;
    if (
      descuentoRecurrente > 0.009 &&
      mesInicioDescuentoRecurrente &&
      mes >= mesInicioDescuentoRecurrente
    ) {
      totalDescuentos = Math.max(totalDescuentos, descuentoRecurrente);
    }
    const pagosDirigidos = resumen.pagosDirigidos;
    const descAlMes = Math.min(Math.max(0, totalDescuentos), tarifaMensual);
    const descExceso = Math.max(0, totalDescuentos - tarifaMensual);
    if (descExceso > 0) restante += descExceso;

    const montoAPagar = Math.max(0, tarifaMensual - descAlMes);
    const just = justMap.get(mes);
    let pagadoDirigido = 0;
    if (!just) {
      pagadoDirigido = Math.min(pagosDirigidos, montoAPagar);
      const exceso = Math.max(0, pagosDirigidos - pagadoDirigido);
      if (exceso > 0) restante += exceso;
    }
    return { mes, montoAPagar, just, pagadoDirigido };
  });

  const meses = prep.map(({ mes, montoAPagar, just, pagadoDirigido }) => {
    let montoPagado = just ? 0 : pagadoDirigido;
    if (!just) {
      const falta = Math.max(0, montoAPagar - montoPagado);
      const deCascada = Math.min(restante, falta);
      montoPagado += deCascada;
      restante -= deCascada;
    }

    const montoAdeudado = just ? 0 : Math.max(0, montoAPagar - montoPagado);

    let estado: EstadoAdeudoMensual = 'pagado';
    if (just) estado = 'justificado';
    else if (montoAdeudado > 0 && montoPagado > 0) estado = 'parcial';
    else if (montoAdeudado > 0) estado = 'adeudo';

    const montoExigible = just ? 0 : montoAdeudado;

    const row: AdeudoMensualAlumno = {
      mes,
      mesLabel: labelMesAdeudo(mes),
      montoAPagar,
      montoPagado,
      montoAdeudado,
      montoExigible,
      estado,
    };
    if (just) {
      const { mes: _m, ...justificacion } = just;
      row.justificacion = justificacion;
    }
    return row;
  });

  const pendientes = meses.filter((m) => m.montoExigible > 0);
  const mesActual = getLocalTodayISO().slice(0, 7);
  const anticipos = meses
    .filter(
      (m) =>
        m.mes > mesActual &&
        m.montoPagado > 0.009 &&
        m.estado !== 'justificado'
    )
    .map((m) => ({
      mes: m.mes,
      mesLabel: `Anticipo ${m.mesLabel}`,
      monto: Math.round(m.montoPagado * 100) / 100,
      completo: m.estado === 'pagado',
    }));
  return {
    tarifaMensual,
    meses,
    totalAdeudoPendiente: pendientes.reduce((acc, m) => acc + m.montoExigible, 0),
    totalMesesConAdeudo: pendientes.length,
    mesDesde,
    mesHasta,
    saldoAFavor: Math.max(0, Math.round(restante * 100) / 100),
    anticipos,
  };
}

export function rangoMesesAdeudo(
  mesHasta: string,
  fechaAlta?: string,
  mesesMaximos = 24
): { mesDesde: string; mesHasta: string } {
  const limite = mesAnteriorAdeudo(mesHasta, mesesMaximos - 1);
  const desdeAlta = fechaAlta?.slice(0, 7) ?? limite;
  const mesDesde = desdeAlta > limite ? desdeAlta : limite;
  return { mesDesde, mesHasta };
}

export function mesesConAdeudoVisible(meses: AdeudoMensualAlumno[]): AdeudoMensualAlumno[] {
  return meses.filter(
    (m) => m.estado === 'adeudo' || m.estado === 'parcial' || m.estado === 'justificado'
  );
}

export function mesActualIso(): string {
  return getLocalTodayISO().slice(0, 7);
}

export function mesAdeudoEnResumen(
  resumen: ResumenAdeudosAlumno | null | undefined,
  mes: string
): AdeudoMensualAlumno | undefined {
  return resumen?.meses?.find((m) => m.mes === mes);
}

export function mesesAdeudoAlumno(
  resumen: ResumenAdeudosAlumno | null | undefined
): AdeudoMensualAlumno[] {
  return resumen?.meses ?? [];
}

/** YYYY-MM del adeudo pendiente más antiguo. Null si no hay saldo exigible. */
export function mesAdeudoMasAntiguo(
  resumen: ResumenAdeudosAlumno | null | undefined
): string | null {
  const pendientes = mesesAdeudoAlumno(resumen).filter((m) => m.montoExigible > 0.009);
  if (pendientes.length === 0) return null;
  return [...pendientes].sort((a, b) => a.mes.localeCompare(b.mes))[0]!.mes;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Normaliza la respuesta de GET …/adeudos-mensuales (API real o mock). */
export function parseResumenAdeudosAlumno(raw: unknown): ResumenAdeudosAlumno {
  const root = asRecord(raw);
  const o = asRecord(root?.data) ?? root ?? {};
  const mesesRaw = Array.isArray(o.meses)
    ? o.meses
    : Array.isArray(o.mesesAdeudo)
      ? o.mesesAdeudo
      : [];
  const meses: AdeudoMensualAlumno[] = mesesRaw.map((item) => {
    const m = asRecord(item) ?? {};
    const mes = m.mes != null ? String(m.mes).slice(0, 7) : '';
    const montoAdeudado = num(m.montoAdeudado ?? m.adeudo ?? m.pendiente);
    const montoExigible = num(
      m.montoExigible ?? (m.justificacion || m.justificado ? 0 : montoAdeudado)
    );
    const estadoRaw = m.estado != null ? String(m.estado).toLowerCase() : '';
    let estado: EstadoAdeudoMensual = 'pagado';
    // Una justificación parcial deja saldo: el mes sigue en adeudo o parcial.
    // Solo se marca justificado cuando el mes quedó cubierto.
    const cubiertoPorJustificacion =
      estadoRaw === 'justificado' ||
      ((Boolean(m.justificacion) || Boolean(m.justificado)) && montoExigible <= 0.009);
    if (cubiertoPorJustificacion) estado = 'justificado';
    else if (estadoRaw === 'parcial' || (montoExigible > 0 && num(m.montoPagado) > 0))
      estado = 'parcial';
    else if (estadoRaw === 'adeudo' || montoExigible > 0) estado = 'adeudo';
    const justRaw = asRecord(m.justificacion);
    const descRaw = asRecord(m.justificacionDescuento);
    const justificacion = justRaw?.razon
      ? {
          razon: String(justRaw.razon),
          justificadoPor: String(justRaw.justificadoPor ?? ''),
          justificadoPorId:
            justRaw.justificadoPorId != null ? String(justRaw.justificadoPorId) : undefined,
          justificadoPorEmail:
            justRaw.justificadoPorEmail != null ? String(justRaw.justificadoPorEmail) : undefined,
          justificadoEn: String(justRaw.justificadoEn ?? ''),
        }
      : undefined;
    const justificacionDescuento =
      descRaw && String(descRaw.comentarios ?? '').trim()
        ? {
            tipo: String(descRaw.tipo ?? ''),
            comentarios: String(descRaw.comentarios),
            porcentajeDescuento: num(descRaw.porcentajeDescuento),
            monto: num(descRaw.monto),
            justificadoPor: String(descRaw.justificadoPor ?? ''),
            justificadoEn: String(descRaw.justificadoEn ?? ''),
          }
        : undefined;
    return {
      mes,
      mesLabel: m.mesLabel != null ? String(m.mesLabel) : labelMesAdeudo(mes),
      montoAPagar: num(m.montoAPagar ?? m.tarifa ?? m.monto),
      montoPagado: num(m.montoPagado ?? m.pagado),
      montoAdeudado,
      montoExigible,
      estado,
      ...(justificacion ? { justificacion } : {}),
      ...(justificacionDescuento ? { justificacionDescuento } : {}),
    };
  });
  const totalDesdeMeses = meses
    .filter((m) => m.montoExigible > 0)
    .reduce((s, m) => s + m.montoExigible, 0);
  const totalAdeudoPendiente = num(
    o.totalAdeudoPendiente ?? o.totalPendiente ?? o.adeudoTotal ?? totalDesdeMeses
  );
  return {
    tarifaMensual: o.tarifaMensual != null ? num(o.tarifaMensual) : undefined,
    meses,
    totalAdeudoPendiente,
    totalMesesConAdeudo: num(o.totalMesesConAdeudo) || meses.filter((m) => m.montoExigible > 0).length,
    mesDesde: o.mesDesde != null ? String(o.mesDesde).slice(0, 7) : meses[0]?.mes ?? '',
    mesHasta:
      o.mesHasta != null
        ? String(o.mesHasta).slice(0, 7)
        : meses[meses.length - 1]?.mes ?? '',
    saldoAFavor:
      o.saldoAFavor != null && o.saldoAFavor !== ''
        ? Math.max(0, num(o.saldoAFavor))
        : undefined,
    anticipos: Array.isArray(o.anticipos)
      ? o.anticipos
          .map((raw) => {
            const a = raw as Record<string, unknown>;
            const mes = String(a.mes || '').slice(0, 7);
            const monto = num(a.monto);
            if (!mes || !(monto > 0.009)) return null;
            return {
              mes,
              mesLabel: String(a.mesLabel || `Anticipo ${labelMesAdeudo(mes)}`),
              monto,
              completo: a.completo !== false,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x != null)
      : undefined,
    temporada: (() => {
      const t = asRecord(o.temporada);
      if (!t?.id) return o.temporada === null ? null : undefined;
      return {
        id: String(t.id),
        nombre: String(t.nombre ?? ''),
        fechaInicio: String(t.fechaInicio ?? '').slice(0, 10),
        fechaFin: String(t.fechaFin ?? '').slice(0, 10),
        mesDesde: String(t.mesDesde ?? t.fechaInicio ?? '').slice(0, 7),
        mesHasta: String(t.mesHasta ?? t.fechaFin ?? '').slice(0, 7),
      };
    })(),
    justificacionAlumno: (() => {
      const j = o.justificacionAlumno != null ? String(o.justificacionAlumno) : '';
      if (j === 'PERMISO' || j === 'LESION' || j === 'INGRESO_TARDIO' || j === 'NO_APLICA') return j;
      return undefined;
    })(),
  };
}

/** Anticipos a meses futuros (API o derivados del calendario). */
export function listarAnticiposMesesAcademia(
  resumen: ResumenAdeudosAlumno | null | undefined,
  mesActual = getLocalTodayISO().slice(0, 7)
): Array<{ mes: string; mesLabel: string; monto: number; completo: boolean }> {
  const fromApi = (resumen?.anticipos ?? []).filter((a) => a.monto > 0.009);
  if (fromApi.length > 0) return fromApi;
  return (resumen?.meses ?? [])
    .filter(
      (m) =>
        m.mes > mesActual &&
        m.montoPagado > 0.009 &&
        m.estado !== 'justificado'
    )
    .map((m) => ({
      mes: m.mes,
      mesLabel: `Anticipo ${m.mesLabel}`,
      monto: Math.round(m.montoPagado * 100) / 100,
      completo: m.estado === 'pagado',
    }));
}

/** Adeudo mensual neto tras aplicar saldo a favor (anticipos). */
export function adeudoMensualNeto(
  resumen: Pick<ResumenAdeudosAlumno, 'totalAdeudoPendiente' | 'saldoAFavor'> | null | undefined
): number {
  if (!resumen) return 0;
  return Math.max(
    0,
    Math.round(
      (resumen.totalAdeudoPendiente - Math.max(0, Number(resumen.saldoAFavor) || 0)) * 100
    ) / 100
  );
}

/** Resumen del mes actual a partir del API de adeudos (fuente de verdad). */
export function resumenMesDesdeAdeudos(
  resumen: ResumenAdeudosAlumno | null | undefined,
  mes: string
): {
  montoAPagar: number;
  montoPagado: number;
  montoAdeudado: number;
  totalDescuentos: number;
  saldoAFavor: number;
} | null {
  const fila = mesAdeudoEnResumen(resumen, mes);
  if (!fila) return null;
  const tarifa = resumen?.tarifaMensual ?? fila.montoAPagar;
  const descuentoTarifa = Math.max(0, tarifa - fila.montoAPagar);
  const descuentoJustificacion = Math.max(0, Number(fila.justificacionDescuento?.monto) || 0);
  return {
    montoAPagar: fila.montoAPagar,
    montoPagado: fila.montoPagado,
    montoAdeudado: fila.montoExigible,
    totalDescuentos: Math.max(descuentoTarifa, descuentoJustificacion),
    saldoAFavor: Math.max(0, Math.round((Number(resumen?.saldoAFavor) || 0) * 100) / 100),
  };
}
