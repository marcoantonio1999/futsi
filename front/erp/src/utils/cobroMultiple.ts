/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cobro / egreso múltiple: varias líneas (conceptos) en una sola operación de caja,
 * con desglose en la nota de comprobante (construida en cliente).
 */

import type { MetodoPago } from '../types';
import type { NotaPago, OrigenNotaPago } from '../api/notasPagoMappers';
import { esFolioNotaUnificada } from '../api/notasPagoMappers';
import { formatMonto } from '../constants/pagos';
import { labelMesAdeudo } from './adeudosAlumno';
import {
  isoMesLocal,
  mesSiguienteCobro,
  previewCoberturaMensualidades,
  conceptoCoberturaMesAcademia,
  type PreviewCoberturaMensualidades,
} from './mesCobroAcademia';

export type EstadoCobroLinea = 'parcial' | 'completo';

export interface LineaCobroMultiple {
  id: string;
  concepto: string;
  monto: number;
  /** Metadatos opcionales para el registro en cada módulo. */
  meta?: {
    mes?: string;
    semana?: string | null;
    fecha?: string | null;
    conceptoApi?: string;
    clave?: string;
    presetId?: string;
    /**
     * Monto de referencia (adeudo / cuota / sugerido) para clasificar
     * la línea como parcial o completa.
     */
    montoEsperado?: number;
    /** Beneficiario / coach en egresos de nómina. */
    nombre?: string;
    coachId?: string;
    /** Línea de nómina coaches: permite varias (una por coach). */
    requiereCoach?: boolean;
    /** Generada al repartir excedente (no es un concepto elegido por el cajero). */
    autoGenerada?: boolean;
    /** Abono dirigido a un grupo de cobro (deuda parcial). */
    grupoCobroId?: string;
    /** Concepto de academia del paso 1 (ticket / descuento). */
    conceptoAcademia?: string;
  };
}

export interface LineaCobroConEstado extends LineaCobroMultiple {
  montoBruto: number;
  descuentoLinea: number;
  /** Monto efectivo a cobrar/registrar tras repartir el descuento. */
  montoNeto: number;
  /** Esperado neto (referencia − descuento de la línea). */
  esperadoNeto: number | null;
  estado: EstadoCobroLinea | null;
}

const EPS_MONTO = 0.009;

export function etiquetaEstadoCobroLinea(estado: EstadoCobroLinea | null | undefined): string {
  if (estado === 'parcial') return 'Parcial';
  if (estado === 'completo') return 'Completo';
  return '';
}

export function clasificarEstadoCobroLinea(
  monto: number,
  esperado: number | null | undefined
): EstadoCobroLinea | null {
  const esp = Number(esperado);
  if (!Number.isFinite(esp) || esp <= 0) return null;
  const m = Math.max(0, Number(monto) || 0);
  if (m + EPS_MONTO < esp) return 'parcial';
  return 'completo';
}

/** Saldo pendiente de una línea con referencia (para abonos parciales). */
export function saldoPendienteLineaCobro(
  montoNeto: number,
  esperadoNeto: number | null | undefined
): number | null {
  const esp = Number(esperadoNeto);
  if (!Number.isFinite(esp) || esp <= 0) return null;
  const falta = Math.round((esp - Math.max(0, Number(montoNeto) || 0)) * 100) / 100;
  return falta > EPS_MONTO ? falta : null;
}

export function esLineaMensualidadAcademia(l: LineaCobroMultiple): boolean {
  return Boolean(l.meta?.mes) || l.meta?.presetId === 'aca' || l.meta?.clave === 'ACA';
}

/** Mensualidad elegida explícitamente (chip de mes), no conceptos genéricos ACA. */
export function hayMensualidadSeleccionadaEnPlantilla(lineas: LineaCobroMultiple[]): boolean {
  return lineasPlantillaCobro(lineas).some((l) => Boolean(l.meta?.mes));
}

export function excedenteGlobalCobroMultiple(
  plantilla: LineaCobroMultiple[],
  montoCliente: number
): number {
  const ref = totalBrutoLineasCobro(plantilla);
  return Math.max(0, Math.round((Math.max(0, Number(montoCliente) || 0) - ref) * 100) / 100);
}

/** Preview de meses cubiertos a partir de las líneas ya repartidas. */
export function previewMensualidadesDesdeLineasCobro(
  lineas: LineaCobroMultiple[],
  tarifaMensual: number
): PreviewCoberturaMensualidades | null {
  const mesLines = lineas.filter((l) => l.meta?.mes && (Number(l.monto) || 0) > EPS_MONTO);
  if (mesLines.length === 0) return null;

  const lineasPreview = mesLines
    .sort((a, b) => (a.meta!.mes!).localeCompare(b.meta!.mes!))
    .map((l) => {
      const necesario =
        Number(l.meta?.montoEsperado) > 0
          ? Number(l.meta!.montoEsperado)
          : tarifaMensual;
      const aplicado = Math.max(0, Number(l.monto) || 0);
      return {
        mes: l.meta!.mes!,
        montoNecesario: necesario,
        montoAplicado: aplicado,
        completo: aplicado >= necesario - EPS_MONTO,
      };
    });

  return {
    lineas: lineasPreview,
    mesesCompletos: lineasPreview.filter((l) => l.completo).length,
    tieneParcial: lineasPreview.some((l) => !l.completo && l.montoAplicado > EPS_MONTO),
    sobrante: 0,
    credito: Math.round(lineasPreview.reduce((s, l) => s + l.montoAplicado, 0) * 100) / 100,
  };
}

export type ProcesarExcedenteAcademiaOpts = {
  tarifaMensual: number;
  necesidades?: ReadonlyArray<{ mes: string; monto: number }>;
  /** Primer mes de anticipo si no hay adeudo pendiente ni mes en la línea. */
  mesInicioAnticipo?: string;
  /**
   * Mes elegido por el cajero (YYYY-MM).
   * - Pago exacto o menor al adeudo de ese mes → solo se aplica ahí.
   * - Pago mayor → primero ese mes; el excedente se reparte a otras deudas.
   */
  mesDirigido?: string;
  /** Mes calendario de referencia (YYYY-MM); meses posteriores = anticipo. */
  mesActual?: string;
  /** Fin de temporada (YYYY-MM): no derramar anticipos más allá. */
  mesHastaMax?: string;
  labelMes?: (mes: string) => string;
  /** Monto total que paga el cliente (para calcular excedente global). */
  montoCliente?: number;
};

function mesInicioSpillMensualidad(opts: ProcesarExcedenteAcademiaOpts): string {
  const pendientes = [...(opts.necesidades ?? [])]
    .filter((n) => n.monto > EPS_MONTO)
    .sort((a, b) => a.mes.localeCompare(b.mes));
  if (pendientes[0]) return pendientes[0].mes;
  return opts.mesInicioAnticipo ?? opts.mesActual ?? isoMesLocal();
}

export type PagoMensualidadCredito = {
  concepto: string;
  monto: number;
  mesAplicado?: string;
  anticipo?: boolean;
};

function pagoCreditoDesdeLinea(
  pl: { mes: string; montoAplicado: number; completo: boolean },
  labelMes: (mes: string) => string,
  mesActual: string
): PagoMensualidadCredito {
  const { concepto, anticipo } = conceptoCoberturaMesAcademia({
    mes: pl.mes,
    completo: pl.completo,
    labelMes,
    mesActual,
  });
  return {
    concepto,
    monto: pl.montoAplicado,
    mesAplicado: pl.mes,
    anticipo,
  };
}

/** Reparte un monto entre mensualidades pendientes (cascada) para registrar pagos/notas. */
export function pagosMensualidadDesdeCredito(
  credito: number,
  opts: ProcesarExcedenteAcademiaOpts
): PagoMensualidadCredito[] {
  const monto = Math.max(0, Math.round(Number(credito) * 100) / 100);
  if (monto <= EPS_MONTO) return [];

  const tarifa = Math.max(0, opts.tarifaMensual);
  const labelMes = opts.labelMes ?? labelMesAdeudo;
  const mesActual = opts.mesActual ?? isoMesLocal();
  const mesDirigido =
    typeof opts.mesDirigido === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(opts.mesDirigido.trim())
      ? opts.mesDirigido.trim()
      : null;

  if (tarifa <= 0 && !(opts.necesidades?.length) && !mesDirigido) {
    const mesAnticipo = mesSiguienteCobro(mesActual);
    return [
      {
        concepto: `Anticipo ${labelMes(mesAnticipo)}`,
        monto,
        anticipo: true,
        mesAplicado: mesAnticipo,
      },
    ];
  }

  const pagos: PagoMensualidadCredito[] = [];
  let restante = monto;
  let necesidadesRestantes = [...(opts.necesidades ?? [])];

  const needDir = mesDirigido
    ? necesidadesRestantes.find((n) => n.mes === mesDirigido)?.monto ??
      (tarifa > 0 ? tarifa : restante)
    : 0;
  /** Exacto o abono parcial al mes elegido: no derramar a otros meses. */
  const soloMesDirigido =
    Boolean(mesDirigido) && needDir > EPS_MONTO && monto <= needDir + EPS_MONTO;

  let aplicoMesDirigido = false;
  // Siempre cubrir primero el mes elegido/actual. Solo si el pago supera esa deuda
  // se reparte el excedente a otros meses.
  const aplicarDirigidoPrimero = Boolean(mesDirigido) && restante > EPS_MONTO;

  if (aplicarDirigidoPrimero && mesDirigido) {
    const aplicadoDir = Math.min(restante, Math.max(0, needDir));
    if (aplicadoDir > EPS_MONTO) {
      const completo = aplicadoDir >= needDir - EPS_MONTO;
      pagos.push(
        pagoCreditoDesdeLinea(
          { mes: mesDirigido, montoAplicado: aplicadoDir, completo },
          labelMes,
          mesActual
        )
      );
      restante = Math.round((restante - aplicadoDir) * 100) / 100;
      aplicoMesDirigido = true;
      necesidadesRestantes = necesidadesRestantes
        .map((n) =>
          n.mes === mesDirigido
            ? { ...n, monto: Math.max(0, Math.round((n.monto - aplicadoDir) * 100) / 100) }
            : n
        )
        .filter((n) => n.monto > EPS_MONTO);
    }
  }

  if (restante > EPS_MONTO && !soloMesDirigido) {
    // Excedente: otras deudas mensuales abiertas (más antiguas primero), sin reabrir el mes ya cubierto.
    const otras = [...necesidadesRestantes]
      .filter((n) => n.monto > EPS_MONTO && (!mesDirigido || n.mes !== mesDirigido))
      .sort((a, b) => a.mes.localeCompare(b.mes));
    for (const n of otras) {
      if (restante <= EPS_MONTO) break;
      const aplicado = Math.min(restante, n.monto);
      if (aplicado <= EPS_MONTO) continue;
      pagos.push(
        pagoCreditoDesdeLinea(
          { mes: n.mes, montoAplicado: aplicado, completo: aplicado >= n.monto - EPS_MONTO },
          labelMes,
          mesActual
        )
      );
      restante = Math.round((restante - aplicado) * 100) / 100;
    }
    // Si aún sobra: anticipos hacia adelante desde el mes siguiente al dirigido/actual.
    if (restante > EPS_MONTO && tarifa > EPS_MONTO) {
      const mesInicioAnticipo = mesDirigido
        ? mesSiguienteCobro(mesDirigido)
        : mesInicioSpillMensualidad({
            ...opts,
            necesidades: [],
            mesInicioAnticipo: opts.mesInicioAnticipo ?? mesActual,
          });
      const preview = previewCoberturaMensualidades({
        credito: restante,
        tarifa,
        mesInicio: mesInicioAnticipo,
        necesidades: [],
        ...(opts.mesHastaMax ? { mesHastaMax: opts.mesHastaMax } : {}),
      });
      for (const pl of preview.lineas) {
        if (pl.montoAplicado <= EPS_MONTO) continue;
        if (mesDirigido && pl.mes === mesDirigido) continue;
        pagos.push(pagoCreditoDesdeLinea(pl, labelMes, mesActual));
        restante = Math.round((restante - pl.montoAplicado) * 100) / 100;
      }
      if (preview.sobrante > EPS_MONTO) restante = preview.sobrante;
      else if (restante < EPS_MONTO) restante = 0;
    }
  } else if (soloMesDirigido) {
    restante = 0;
  }

  // Nunca dejar excedente sin mes: anticipo al mes siguiente (o abono si aún hay deuda).
  if (restante > EPS_MONTO) {
    let mesAnticipo = mesDirigido
      ? mesSiguienteCobro(mesDirigido)
      : mesSiguienteCobro(mesActual);
    if (opts.mesHastaMax && mesAnticipo > opts.mesHastaMax) {
      mesAnticipo = opts.mesHastaMax;
    }
    if (tarifa > EPS_MONTO) {
      const previewFinal = previewCoberturaMensualidades({
        credito: restante,
        tarifa,
        mesInicio: mesAnticipo,
        necesidades: [],
        ...(opts.mesHastaMax ? { mesHastaMax: opts.mesHastaMax } : {}),
      });
      for (const pl of previewFinal.lineas) {
        if (pl.montoAplicado <= EPS_MONTO) continue;
        pagos.push(pagoCreditoDesdeLinea(pl, labelMes, mesActual));
        restante = Math.round((restante - pl.montoAplicado) * 100) / 100;
      }
      if (previewFinal.sobrante > EPS_MONTO) restante = previewFinal.sobrante;
      else if (restante < EPS_MONTO) restante = 0;
    }
    if (restante > EPS_MONTO) {
      pagos.push({
        concepto: `Anticipo ${labelMes(mesAnticipo)} · parcial`,
        monto: restante,
        mesAplicado: mesAnticipo,
        anticipo: true,
      });
      restante = 0;
    }
  }

  if (pagos.length === 0) {
    return mesDirigido
      ? [
          pagoCreditoDesdeLinea(
            { mes: mesDirigido, montoAplicado: monto, completo: tarifa <= 0 || monto >= tarifa - EPS_MONTO },
            labelMes,
            mesActual
          ),
        ]
      : [
          {
            concepto: `Anticipo ${labelMes(mesSiguienteCobro(mesActual))}`,
            monto,
            mesAplicado: mesSiguienteCobro(mesActual),
            anticipo: true,
          },
        ];
  }

  return pagos;
}

function lineasDesdePreviewExcedente(
  preview: PreviewCoberturaMensualidades,
  labelMes: (mes: string) => string,
  mesActual = isoMesLocal()
): LineaCobroMultiple[] {
  return preview.lineas.map((pl) => {
    const { concepto, anticipo } = conceptoCoberturaMesAcademia({
      mes: pl.mes,
      completo: pl.completo,
      labelMes,
      mesActual,
    });
    return nuevaLineaCobro({
      concepto,
      monto: pl.montoAplicado,
      meta: {
        mes: pl.mes,
        presetId: 'aca',
        clave: 'ACA',
        montoEsperado: pl.montoNecesario,
        autoGenerada: anticipo,
      },
    });
  });
}

function fusionarLineasMismoMes(lineas: LineaCobroMultiple[]): LineaCobroMultiple[] {
  const porMes = new Map<string, LineaCobroMultiple>();
  const sinMes: LineaCobroMultiple[] = [];

  for (const l of lineas) {
    const mes = l.meta?.mes;
    if (!mes) {
      sinMes.push(l);
      continue;
    }
    const prev = porMes.get(mes);
    if (!prev) {
      porMes.set(mes, l);
      continue;
    }
    const refPrev = Number(prev.meta?.montoEsperado) || 0;
    const refNueva = Number(l.meta?.montoEsperado) || 0;
    porMes.set(mes, {
      ...prev,
      monto: Math.round((Math.max(0, Number(prev.monto) || 0) + Math.max(0, Number(l.monto) || 0)) * 100) / 100,
      meta: {
        ...prev.meta,
        mes,
        montoEsperado: Math.max(refPrev, refNueva) || refNueva || refPrev,
      },
    });
  }

  return [
    ...sinMes,
    ...[...porMes.values()].sort((a, b) => (a.meta?.mes ?? '').localeCompare(b.meta?.mes ?? '')),
  ];
}

/**
 * Academia — cobro múltiple:
 * - Reparte solo entre conceptos elegidos (distribuirMontoClienteEnLineasCobro).
 * - Mensualidades extra solo si montoCliente > total referencia de conceptos.
 */
export function procesarExcedenteLineasCobroAcademia(
  lineas: LineaCobroMultiple[],
  opts: ProcesarExcedenteAcademiaOpts
): LineaCobroMultiple[] {
  const tarifa = Math.max(0, opts.tarifaMensual);
  const labelMes = opts.labelMes ?? labelMesAdeudo;
  const needByMes = new Map((opts.necesidades ?? []).map((n) => [n.mes, n.monto] as const));

  const plantilla = lineasPlantillaCobro(lineas);
  if (plantilla.length === 0) {
    return lineas.filter((l) => !l.meta?.autoGenerada);
  }

  const out: LineaCobroMultiple[] = plantilla.map((l) => {
    const pago = Math.round(Math.max(0, Number(l.monto) || 0) * 100) / 100;

    if (l.meta?.mes) {
      const mes = l.meta.mes;
      const refMes =
        Number(l.meta?.montoEsperado) > 0
          ? Math.round(Number(l.meta.montoEsperado) * 100) / 100
          : needByMes.get(mes) ?? tarifa;
      return {
        ...l,
        monto: refMes > EPS_MONTO ? Math.min(pago, refMes) : pago,
        concepto: l.concepto.trim() || `Mensualidad ${labelMes(mes)}`,
        meta: {
          ...l.meta,
          mes,
          presetId: 'aca',
          clave: 'ACA',
          montoEsperado: refMes > 0 ? refMes : l.meta?.montoEsperado,
        },
      };
    }

    const ref =
      Number(l.meta?.montoEsperado) > 0
        ? Math.round(Number(l.meta!.montoEsperado) * 100) / 100
        : pago;
    return {
      ...l,
      monto: ref > EPS_MONTO ? Math.min(pago, ref) : pago,
    };
  });

  const totalRef = totalBrutoLineasCobro(plantilla);
  const montoCliente =
    opts.montoCliente != null && Number.isFinite(Number(opts.montoCliente))
      ? Math.max(0, Math.round(Number(opts.montoCliente) * 100) / 100)
      : Math.round(out.reduce((s, l) => s + (Number(l.monto) || 0), 0) * 100) / 100;
  const excedente = Math.max(0, Math.round((montoCliente - totalRef) * 100) / 100);

  if (excedente <= EPS_MONTO || tarifa <= 0) {
    return out;
  }

  const mesesSel = plantilla
    .map((l) => l.meta?.mes)
    .filter((m): m is string => Boolean(m))
    .sort();
  const mesInicio =
    mesesSel.length > 0
      ? mesSiguienteCobro(mesesSel[mesesSel.length - 1]!)
      : mesInicioSpillMensualidad(opts);

  const spill = previewCoberturaMensualidades({
    credito: excedente,
    tarifa,
    mesInicio,
    necesidades: opts.necesidades,
    ...(opts.mesHastaMax ? { mesHastaMax: opts.mesHastaMax } : {}),
  });
  out.push(...lineasDesdePreviewExcedente(spill, labelMes, opts.mesActual ?? isoMesLocal()));

  return fusionarLineasMismoMes(out);
}

/**
 * Reparte el efectivo del cliente entre los conceptos elegidos (orden de selección).
 * No anticipa mensualidades aquí: el excedente global se procesa aparte.
 */
export function distribuirMontoClienteEnLineasCobro(
  lineas: LineaCobroMultiple[],
  montoCliente: number
): LineaCobroMultiple[] {
  const total = Math.max(0, Math.round(Number(montoCliente) * 100) / 100);
  if (lineas.length === 0) return lineas;

  const montosPorId = new Map<string, number>(lineas.map((l) => [l.id, 0]));
  let restante = total;

  for (const l of lineas) {
    if (restante <= EPS_MONTO) break;
    const ref = montoReferenciaLineaCobro(l);
    if (ref <= EPS_MONTO) continue;
    const aplicar = Math.min(restante, ref);
    montosPorId.set(l.id, aplicar);
    restante = Math.round((restante - aplicar) * 100) / 100;
  }

  return lineas.map((l) => ({
    ...l,
    monto: montosPorId.get(l.id) ?? 0,
  }));
}

/** Firma de conceptos (sin montos pagados) para detectar altas/bajas de líneas. */
export function firmaEstructuraLineasCobro(lineas: LineaCobroMultiple[]): string {
  return lineas
    .filter((l) => !l.meta?.autoGenerada)
    .map(
      (l) =>
        `${l.id}|${l.concepto.trim()}|${l.meta?.mes ?? ''}|${l.meta?.presetId ?? ''}|${l.meta?.montoEsperado ?? ''}`
    )
    .join(';;');
}

/** Solo conceptos elegidos (sin líneas de anticipo auto-generadas). */
export function lineasPlantillaCobro(lineas: LineaCobroMultiple[]): LineaCobroMultiple[] {
  return lineas.filter((l) => !l.meta?.autoGenerada);
}

/** Monto de catálogo / adeudo de la línea (base del descuento). */
export function montoReferenciaLineaCobro(l: LineaCobroMultiple): number {
  const esp = Number(l.meta?.montoEsperado);
  if (Number.isFinite(esp) && esp > 0) return Math.round(esp * 100) / 100;
  return Math.round(Math.max(0, Number(l.monto) || 0) * 100) / 100;
}

/** Línea usable: tiene concepto y monto a pagar o referencia predefinida. */
export function lineaCobroActiva(l: LineaCobroMultiple): boolean {
  if (!l.concepto.trim()) return false;
  return (
    Math.max(0, Number(l.monto) || 0) > 0 ||
    (Number(l.meta?.montoEsperado) || 0) > 0
  );
}

export function totalBrutoLineasCobro(lineas: LineaCobroMultiple[]): number {
  return Math.round(
    lineas.reduce((s, l) => s + montoReferenciaLineaCobro(l), 0) * 100
  ) / 100;
}

/**
 * Aplica descuento a las líneas y clasifica cada una como parcial/completa.
 * - Si hay `meta.montoEsperado`, ese valor es el bruto predefinido; el cuadro
 *   `monto` es el valor a pagar (no se usa para recalcular el descuento).
 * - Si `descuentosPorLinea` está definido, aplica el monto de cada línea.
 * - Si `descuentoLineaId` está definido, todo el descuento va a esa línea.
 * - Si no, se reparte de forma proporcional (compatibilidad).
 */
export function analizarLineasCobroMultiple(
  lineas: LineaCobroMultiple[] | null | undefined,
  montoDescuento = 0,
  opts?: {
    descuentoLineaId?: string | null;
    descuentosPorLinea?: Record<string, number>;
  }
): LineaCobroConEstado[] {
  const validas = (lineas ?? []).filter(lineaCobroActiva);
  const brutos = validas.map((l) => montoReferenciaLineaCobro(l));
  const brutoTotal = Math.round(brutos.reduce((s, n) => s + n, 0) * 100) / 100;
  const mapa = opts?.descuentosPorLinea;
  const usarMapa = Boolean(mapa && Object.keys(mapa).length > 0);
  const descTotalMapa = usarMapa
    ? Object.values(mapa!).reduce((s, n) => s + Math.max(0, Number(n) || 0), 0)
    : 0;
  const descTotal = Math.max(
    0,
    Math.min(
      usarMapa ? descTotalMapa : Number(montoDescuento) || 0,
      brutoTotal
    )
  );
  const targetId = opts?.descuentoLineaId?.trim() || null;
  const targetExiste = !usarMapa && targetId != null && validas.some((l) => l.id === targetId);

  let descRestante = Math.round(descTotal * 100) / 100;

  return validas.map((l, idx) => {
    const esperadoBruto =
      l.meta?.montoEsperado != null && Number(l.meta.montoEsperado) > 0
        ? Math.round(Number(l.meta.montoEsperado) * 100) / 100
        : null;
    const tieneReferencia = esperadoBruto != null;
    const montoEnCaja = Math.round(Math.max(0, Number(l.monto) || 0) * 100) / 100;
    const montoBruto = tieneReferencia ? esperadoBruto! : montoEnCaja;
    let descuentoLinea = 0;
    if (descTotal > 0 && brutoTotal > 0) {
      if (usarMapa) {
        descuentoLinea = Math.min(
          montoBruto,
          Math.round(Math.max(0, Number(mapa?.[l.id]) || 0) * 100) / 100
        );
      } else if (targetExiste) {
        if (l.id === targetId) {
          descuentoLinea = Math.min(montoBruto, Math.round(descTotal * 100) / 100);
        }
      } else if (idx === validas.length - 1) {
        descuentoLinea = Math.min(montoBruto, Math.round(descRestante * 100) / 100);
      } else {
        descuentoLinea = Math.min(
          montoBruto,
          Math.round(((montoBruto / brutoTotal) * descTotal) * 100) / 100
        );
        descRestante = Math.round((descRestante - descuentoLinea) * 100) / 100;
      }
    }
    // Con referencia: el cuadro es valor a pagar. Sin ella (legacy): unido a bruto − desc.
    const montoNeto = tieneReferencia
      ? montoEnCaja
      : Math.max(0, Math.round((montoBruto - descuentoLinea) * 100) / 100);
    const esperadoNeto =
      esperadoBruto == null
        ? null
        : Math.max(0, Math.round((esperadoBruto - descuentoLinea) * 100) / 100);
    const estado = clasificarEstadoCobroLinea(montoNeto, esperadoNeto ?? esperadoBruto);

    return {
      ...l,
      monto: montoNeto,
      montoBruto,
      descuentoLinea,
      montoNeto,
      esperadoNeto,
      estado,
      meta: {
        ...l.meta,
        montoEsperado: esperadoBruto ?? l.meta?.montoEsperado,
      },
    };
  });
}

/** Líneas listas para registrar (montos netos tras descuento). */
export function lineasParaRegistrarConDescuento(
  lineas: LineaCobroMultiple[],
  montoDescuento = 0,
  opts?: {
    descuentoLineaId?: string | null;
    descuentosPorLinea?: Record<string, number>;
  }
): LineaCobroMultiple[] {
  return analizarLineasCobroMultiple(lineas, montoDescuento, opts).map((l) => ({
    id: l.id,
    concepto: l.concepto,
    monto: l.montoNeto,
    meta: l.meta,
  }));
}

/** Primera línea válida para aplicar descuento (o la actual si sigue existiendo). */
export function resolverDescuentoLineaId(
  lineas: LineaCobroMultiple[],
  actual?: string | null
): string | null {
  const validas = lineas.filter(lineaCobroActiva);
  if (validas.length === 0) return null;
  if (actual && validas.some((l) => l.id === actual)) return actual;
  return validas[0].id;
}

/**
 * Con descuento: deja el cuadro de cada línea en «valor a pagar»
 * (= referencia predefinida − descuento de esa línea).
 */
export function sincronizarMontosAPagarTrasDescuento(
  lineas: LineaCobroMultiple[],
  descuentosPorLinea: Record<string, number>
): LineaCobroMultiple[] {
  return lineas.map((l) => {
    const desc = Math.max(0, Number(descuentosPorLinea[l.id]) || 0);
    const esp = Number(l.meta?.montoEsperado);
    if (!(desc > 0 && Number.isFinite(esp) && esp > 0)) return l;
    const aPagar = Math.max(0, Math.round((esp - desc) * 100) / 100);
    if (Math.abs((Number(l.monto) || 0) - aPagar) < EPS_MONTO) return l;
    return { ...l, monto: aPagar };
  });
}

export function resumenEstadosCobroMultiple(lineas: LineaCobroConEstado[]): {
  parciales: number;
  completos: number;
  sinRef: number;
} {
  let parciales = 0;
  let completos = 0;
  let sinRef = 0;
  for (const l of lineas) {
    if (l.estado === 'parcial') parciales++;
    else if (l.estado === 'completo') completos++;
    else sinRef++;
  }
  return { parciales, completos, sinRef };
}

export interface LineaNotaPago {
  concepto: string;
  /** Monto bruto / referencia de la línea. */
  monto: number;
  /** Monto neto cobrado (tras descuento de línea). */
  montoNeto?: number;
  detalle?: string | null;
  /** Línea generada por excedente del pago (anticipo / abono a mensualidad). */
  esExcedente?: boolean;
  /** Saldo pendiente del concepto tras este abono. */
  saldoPendiente?: number | null;
}

/**
 * Crédito sin mes asignado (anticipo). Los "Abono [mes]" son pagos reales a
 * mensualidades y van en el desglose principal, no como excedente/saldo a favor.
 */
export function esConceptoExcedenteTicket(
  concepto: string,
  origen?: 'ACADEMIA' | 'CURSO_VERANO' | 'TORNEO' | 'RENTA_CANCHA'
): boolean {
  const c = concepto.trim();
  if (origen === 'TORNEO') return /^Adelanto\s+semana\b/i.test(c);
  return /^Anticipo(\s|$)/i.test(c);
}

export function clasificarLineasTicket(
  lineas: LineaNotaPago[],
  origen?: 'ACADEMIA' | 'CURSO_VERANO' | 'TORNEO' | 'RENTA_CANCHA'
): {
  conceptos: LineaNotaPago[];
  excedente: LineaNotaPago[];
} {
  const excedente = lineas.filter(
    (l) => l.esExcedente || esConceptoExcedenteTicket(l.concepto, origen)
  );
  const conceptos = lineas.filter(
    (l) => !l.esExcedente && !esConceptoExcedenteTicket(l.concepto, origen)
  );
  return { conceptos, excedente };
}

export function esConceptoSemanaTorneo(concepto: string): boolean {
  return /^(Pago|Adelanto)\s+semana\b/i.test(concepto.trim());
}

/** Desglose del formulario (Pago semana N + Adelanto semana N) gana a la nota única. */
export function debeUsarDesgloseFormularioTorneo(
  origen: OrigenNotaPago | undefined,
  lineasForm: LineaCobroMultiple[]
): boolean {
  if (origen !== 'TORNEO' || lineasForm.length === 0) return false;
  return (
    lineasForm.length > 1 ||
    lineasForm.some(
      (l) => Boolean(l.meta?.autoGenerada) || esConceptoSemanaTorneo(l.concepto)
    )
  );
}

export function montoLineaTicket(l: LineaNotaPago): number {
  const neto = Number(l.montoNeto);
  if (Number.isFinite(neto) && neto >= 0) return Math.round(neto * 100) / 100;
  return Math.round(Math.max(0, Number(l.monto) || 0) * 100) / 100;
}

/** Monto efectivamente cobrado en esta nota (abono), no el total del GrupoCobro. */
export function montoCobradoEnNota(nota: {
  esteAbono?: number | null;
  montoNeto?: number;
  monto?: number;
  lineas?: LineaNotaPago[];
}): number {
  if (nota.esteAbono != null && Number(nota.esteAbono) > 0) {
    return Math.round(Number(nota.esteAbono) * 100) / 100;
  }
  if (nota.lineas?.length) {
    const sum = nota.lineas.reduce((s, l) => s + montoLineaTicket(l), 0);
    if (sum > 0.009) return Math.round(sum * 100) / 100;
  }
  const neto = Number(nota.montoNeto ?? nota.monto);
  return Math.round(Math.max(0, neto) * 100) / 100;
}

/** Deuda de referencia, cobrado hoy y pendiente tras este abono (para ticket). */
export function referenciaDeudaLineaNota(n: {
  montoBruto?: number;
  montoNeto?: number;
  esteAbono?: number | null;
  pendiente?: number | null;
  pagadoAcumulado?: number | null;
  grupoCobroId?: string | null;
  mesAplicado?: string | null;
}): { deudaRef: number; cobrado: number; saldoPendiente?: number } {
  const cobrado = montoCobradoEnNota(n);

  if (n.grupoCobroId) {
    const pend =
      n.pendiente != null && Number.isFinite(Number(n.pendiente))
        ? Math.max(0, Math.round(Number(n.pendiente) * 100) / 100)
        : undefined;
    const acum =
      n.pagadoAcumulado != null && Number.isFinite(Number(n.pagadoAcumulado))
        ? Math.max(0, Math.round(Number(n.pagadoAcumulado) * 100) / 100)
        : undefined;
    let deudaRef = cobrado;
    if (acum != null) {
      deudaRef = Math.round((acum + (pend ?? 0)) * 100) / 100;
    } else if (pend != null) {
      deudaRef = Math.round((pend + cobrado) * 100) / 100;
    } else {
      const bruto = Number(n.montoBruto);
      if (Number.isFinite(bruto) && bruto > cobrado + EPS_MONTO) {
        deudaRef = Math.round(bruto * 100) / 100;
      }
    }
    return {
      deudaRef,
      cobrado,
      saldoPendiente: pend != null && pend > EPS_MONTO ? pend : undefined,
    };
  }

  const mes = n.mesAplicado?.trim();
  if (mes) {
    const bruto = Number(n.montoBruto);
    if (Number.isFinite(bruto) && bruto > cobrado + EPS_MONTO) {
      const pend = Math.max(0, Math.round((bruto - cobrado) * 100) / 100);
      return {
        deudaRef: Math.round(bruto * 100) / 100,
        cobrado,
        saldoPendiente: pend > EPS_MONTO ? pend : undefined,
      };
    }
  }

  return { deudaRef: cobrado, cobrado };
}

/**
 * Líneas del ticket a partir de cada movimiento/nota emitida (no del formulario).
 * Muestra lo cobrado hoy; el adeudo restante va en adeudoDetalle.
 */
export function lineasNotaTicketDesdeNotasEmitidas(
  notas: Array<{
    id?: string;
    concepto?: string;
    montoBruto?: number;
    montoNeto?: number;
    monto?: number;
    montoDescuento?: number;
    motivoDescuento?: string | null;
    esteAbono?: number | null;
    mesAplicado?: string | null;
    grupoCobroId?: string | null;
    grupoCobroFolio?: string | null;
    numeroAbono?: number | null;
    pendiente?: number | null;
    pagadoAcumulado?: number | null;
  }>
): LineaNotaPago[] {
  return notas
    .map((n) => {
      const { deudaRef, cobrado, saldoPendiente } = referenciaDeudaLineaNota(n);
      if (cobrado <= EPS_MONTO) return null;
      const mes = n.mesAplicado?.trim();
      const desc = Math.max(0, Number(n.montoDescuento) || 0);
      const detalle = [
        mes || null,
        n.grupoCobroId && n.numeroAbono != null ? `Abono ${n.numeroAbono}` : null,
        n.grupoCobroFolio?.trim() || null,
        desc > 0 ? `Desc. −${formatMonto(desc)}` : null,
        n.motivoDescuento?.trim() || null,
      ]
        .filter(Boolean)
        .join(' · ');
      const montoReferencia = deudaRef > cobrado + EPS_MONTO ? deudaRef : cobrado;
      const linea: LineaNotaPago = {
        concepto: n.concepto?.trim() || 'Pago',
        monto: montoReferencia,
        montoNeto: cobrado,
        saldoPendiente,
        detalle: detalle || null,
      };
      return linea;
    })
    .filter((l): l is LineaNotaPago => l != null);
}

/** Plantilla LineaCobroMultiple desde notas emitidas (unificar / enriquecer). */
export function lineasCobroDesdeNotasEmitidas(
  notas: Array<{
    id?: string;
    concepto?: string;
    montoBruto?: number;
    montoNeto?: number;
    monto?: number;
    esteAbono?: number | null;
    mesAplicado?: string | null;
  }>
): LineaCobroMultiple[] {
  return notas
    .map((n, i): LineaCobroMultiple | null => {
      const cobrado = montoCobradoEnNota(n);
      if (cobrado <= 0.009) return null;
      return {
        id: n.id || `nota-${i}`,
        concepto: n.concepto?.trim() || 'Pago',
        monto: cobrado,
        meta: {
          mes: n.mesAplicado?.trim() || undefined,
        },
      };
    })
    .filter((l): l is LineaCobroMultiple => l != null);
}

export function nuevaLineaCobro(
  partial: Omit<LineaCobroMultiple, 'id'> & { id?: string }
): LineaCobroMultiple {
  return {
    id: partial.id ?? `linea-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    concepto: partial.concepto.trim() || 'Concepto',
    monto: Math.max(0, Number(partial.monto) || 0),
    meta: partial.meta,
  };
}

export function totalLineasCobro(lineas: LineaCobroMultiple[]): number {
  return lineas.reduce((s, l) => s + Math.max(0, Number(l.monto) || 0), 0);
}

function detalleBaseLinea(l: LineaCobroMultiple): string | null {
  if (l.meta?.mes) return l.meta.mes;
  if (l.meta?.semana) return String(l.meta.semana);
  if (l.meta?.fecha) return String(l.meta.fecha);
  if (l.meta?.nombre) return l.meta.nombre;
  return null;
}

export function lineasNotaDesdeCobro(
  lineas: LineaCobroMultiple[] | null | undefined,
  opts?: {
    montoDescuento?: number;
    incluirEstado?: boolean;
    descuentoLineaId?: string | null;
    descuentosPorLinea?: Record<string, number>;
  }
): LineaNotaPago[] {
  const incluirEstado = opts?.incluirEstado !== false;
  const analizadas = analizarLineasCobroMultiple(lineas, opts?.montoDescuento ?? 0, {
    descuentoLineaId: opts?.descuentoLineaId,
    descuentosPorLinea: opts?.descuentosPorLinea,
  });

  return analizadas.map((l) => {
    const base = detalleBaseLinea(l);
    const esAdelantoLn =
      /^Adelanto\s+semana\b/i.test(l.concepto.trim()) || Boolean(l.meta?.autoGenerada);
    const estado =
      incluirEstado && !esAdelantoLn ? etiquetaEstadoCobroLinea(l.estado) : '';
    const descTag = l.descuentoLinea > 0 ? `Desc. −${formatMonto(l.descuentoLinea)}` : null;
    const saldo = esAdelantoLn
      ? null
      : saldoPendienteLineaCobro(l.montoNeto, l.esperadoNeto);
    const saldoTag =
      saldo != null && saldo > EPS_MONTO ? `Pend. ${formatMonto(saldo)}` : null;
    const excedenteTag =
      l.meta?.autoGenerada && !/^Adelanto\s+semana\b/i.test(l.concepto.trim())
        ? 'Excedente'
        : null;
    const partes = [base, estado || null, descTag, saldoTag, excedenteTag].filter(
      Boolean
    ) as string[];
    return {
      concepto: l.concepto.trim(),
      monto: l.montoBruto,
      montoNeto: l.montoNeto,
      detalle: partes.length ? partes.join(' · ') : null,
      esExcedente: Boolean(l.meta?.autoGenerada),
      saldoPendiente: saldo,
    };
  });
}

export function conceptoDetalleDesdeLineas(lineas: LineaNotaPago[]): string {
  return lineas.map((l) => `${l.concepto}: ${formatMonto(l.monto)}`).join(' · ');
}

export function conceptoResumenCobroMultiple(lineas: LineaNotaPago[]): string {
  if (lineas.length === 0) return 'Ingreso';
  if (lineas.length === 1) return lineas[0].concepto;
  if (lineas.every((l) => esConceptoSemanaTorneo(l.concepto))) {
    const pagos = lineas.filter((l) => /^Pago\s+semana\b/i.test(l.concepto));
    const adelantos = lineas.filter((l) => /^Adelanto\s+semana\b/i.test(l.concepto));
    return [...pagos.map((l) => l.concepto), ...adelantos.map((l) => l.concepto)].join(' · ');
  }
  if (
    lineas.every((l) =>
      /^(Mensualidad|Abono|Anticipo)\b/i.test(l.concepto.trim())
    )
  ) {
    const pagos = lineas.filter((l) => !/^Anticipo(\s|$)/i.test(l.concepto.trim()));
    const anticipos = lineas.filter((l) => /^Anticipo(\s|$)/i.test(l.concepto.trim()));
    return [...pagos.map((l) => l.concepto), ...anticipos.map((l) => l.concepto)].join(' · ');
  }
  return `Ingreso múltiple (${lineas.length} conceptos)`;
}

export function conceptoResumenEgresoMultiple(lineas: LineaNotaPago[]): string {
  if (lineas.length === 0) return 'Egreso';
  if (lineas.length === 1) return lineas[0].concepto;
  return `Egreso múltiple (${lineas.length} conceptos)`;
}

/**
 * Construye la nota de comprobante a partir de las líneas del cobro/egreso múltiple.
 * Las líneas son la fuente de verdad del desglose (no el backend).
 * En cobros/egresos múltiples no se anexan folios individuales: el comprobante
 * visible es la nota del pago (NPU-/NEU-).
 */
export function enriquecerNotaConDesglose(
  base: NotaPago | null | undefined,
  opts: {
    lineas: LineaCobroMultiple[];
    /** Notas reales devueltas por cada registro (opcional; montos / anclas). */
    notasEmitidas?: NotaPago[];
    montoDescuento?: number;
    /** Línea a la que se aplica el descuento (si no, proporcional). */
    descuentoLineaId?: string | null;
    /** Preferido cuando hay varios descuentos en distintas líneas. */
    descuentosPorLinea?: Record<string, number>;
    sedeId: string;
    origen: OrigenNotaPago;
    metodoPago: MetodoPago;
    fechaPago: string;
    /** Solo en egresos de coaches (COA); en pagos usar pagadorNombre. */
    beneficiarioNombre?: string | null;
    /** Solo si hay padre/tutor del alumno/inscrito. */
    pagadorNombre?: string | null;
    alumnoId?: string | null;
    inscripcionCursoVeranoId?: string | null;
    tipoComprobante?: 'PAGO' | 'EGRESO';
    /** Adeudo del alumno/inscrito tras este cobro (para ticket). */
    adeudoPendiente?: number;
    adeudoDetalle?: ReadonlyArray<{ mes: string; mesLabel?: string; monto: number }>;
    /** Deuda total del alumno antes del descuento (ticket academia). */
    montoBrutoReferencia?: number;
    equipoTorneoId?: string | null;
    equipoTorneoNombre?: string | null;
    torneoNombre?: string | null;
    saldoAFavor?: number | null;
    partidosTorneoDetalle?: ReadonlyArray<{
      id: string;
      mesLabel: string;
      montoCuota: number;
      montoCubierto: number;
      montoPendiente: number;
      estado: 'pagado' | 'parcial' | 'pendiente';
    }>;
  }
): NotaPago {
  const notas = (opts.notasEmitidas ?? []).filter((n) => n?.folio || n?.id);
  const lineasDesdeNotas =
    notas.length > 0 ? lineasNotaTicketDesdeNotasEmitidas(notas) : [];
  const usarFormularioTorneo = debeUsarDesgloseFormularioTorneo(
    opts.origen,
    opts.lineas ?? []
  );
  const desglose: LineaNotaPago[] = usarFormularioTorneo
    ? lineasNotaDesdeCobro(opts.lineas ?? [], {
        montoDescuento: opts.montoDescuento,
        descuentoLineaId: opts.descuentoLineaId,
        descuentosPorLinea: opts.descuentosPorLinea,
        incluirEstado: true,
      })
    : lineasDesdeNotas.length > 0
      ? lineasDesdeNotas
      : lineasNotaDesdeCobro(opts.lineas ?? [], {
          montoDescuento: opts.montoDescuento,
          descuentoLineaId: opts.descuentoLineaId,
          descuentosPorLinea: opts.descuentosPorLinea,
          incluirEstado: true,
        });

  const netoCobrado =
    Math.round(
      desglose.reduce((s, l) => s + montoLineaTicket(l), 0) * 100
    ) / 100;
  const bruto = netoCobrado;
  const descMapa = opts.descuentosPorLinea
    ? Object.values(opts.descuentosPorLinea).reduce((s, n) => s + Math.max(0, Number(n) || 0), 0)
    : 0;
  const desc = Math.max(
    0,
    Number(opts.montoDescuento) || 0,
    descMapa,
    Number(base?.montoDescuento) || 0,
    ...notas.map((n) => Number(n.montoDescuento) || 0)
  );
  const ancla = notas[notas.length - 1] ?? base ?? null;
  const cobroDesdeNotasEmitidas = lineasDesdeNotas.length > 0 && !usarFormularioTorneo;
  const tieneGrupo = Boolean(ancla?.grupoCobroId) && !cobroDesdeNotasEmitidas;
  const descGrupo = Math.max(
    desc,
    Number(ancla?.montoDescuento) || 0,
    ...notas.map((n) => Number(n.montoDescuento) || 0)
  );
  const netoGrupo = Math.max(
    montoCobradoEnNota(ancla ?? {}),
    ...notas.map((n) => montoCobradoEnNota(n)),
    Math.max(0, netoCobrado - descGrupo)
  );
  const neto = cobroDesdeNotasEmitidas
    ? netoCobrado
    : tieneGrupo
      ? netoGrupo
      : Math.max(0, Math.round((bruto - desc) * 100) / 100);
  const brutoFinal = cobroDesdeNotasEmitidas
    ? opts.montoBrutoReferencia != null && opts.montoBrutoReferencia > netoCobrado + 0.009
      ? Math.round(opts.montoBrutoReferencia * 100) / 100
      : Math.round((netoCobrado + desc) * 100) / 100
    : tieneGrupo
      ? Math.max(
          netoCobrado,
          montoCobradoEnNota(ancla ?? {}),
          ...notas.map((n) => montoCobradoEnNota(n))
        )
      : bruto;
  const ahora = new Date().toISOString();
  const esEgreso =
    opts.tipoComprobante === 'EGRESO' ||
    base?.tipoComprobante === 'EGRESO' ||
    notas.some((n) => n.tipoComprobante === 'EGRESO');
  const resumen = esEgreso
    ? conceptoResumenEgresoMultiple(desglose)
    : conceptoResumenCobroMultiple(desglose);

  const folioUnificado =
    base?.folio && (base.unificada || esFolioNotaUnificada(base.folio))
      ? base.folio
      : desglose.length > 1
        ? esEgreso
          ? `NE-MULTI-${Date.now()}`
          : `NP-MULTI-${Date.now()}`
        : ancla?.folio ||
          (esEgreso ? `NE-LOCAL-${Date.now()}` : `NP-LOCAL-${Date.now()}`);

  return {
    ...(ancla ?? {}),
    id: ancla?.id || `nota-local-${Date.now()}`,
    folio: folioUnificado,
    tipoComprobante: esEgreso ? 'EGRESO' : ancla?.tipoComprobante ?? 'PAGO',
    origen: ancla?.origen ?? opts.origen,
    sedeId: ancla?.sedeId || opts.sedeId,
    alumnoId: opts.alumnoId ?? ancla?.alumnoId ?? null,
    alumno: ancla?.alumno ?? null,
    inscripcionCursoVeranoId:
      opts.inscripcionCursoVeranoId ?? ancla?.inscripcionCursoVeranoId ?? null,
    inscripcion: ancla?.inscripcion ?? null,
    concepto: resumen || ancla?.concepto || (esEgreso ? 'Egreso' : 'Ingreso'),
    conceptoDetalle:
      (desglose.length ? conceptoDetalleDesdeLineas(desglose) : ancla?.conceptoDetalle) || null,
    lineas: desglose.length ? desglose : ancla?.lineas,
    montoBruto: desglose.length ? brutoFinal : ancla?.montoBruto ?? 0,
    montoDescuento: Math.max(descGrupo, Number(ancla?.montoDescuento) || 0),
    montoNeto: desglose.length ? neto : ancla?.montoNeto ?? 0,
    esteAbono: tieneGrupo
      ? netoCobrado || ancla?.esteAbono || neto
      : desglose.length
        ? netoCobrado
        : ancla?.esteAbono ?? neto,
    metodoPago: opts.metodoPago || ancla?.metodoPago || 'EFECTIVO',
    fechaPago: opts.fechaPago || ancla?.fechaPago || ahora.slice(0, 10),
    pagadorNombre: esEgreso
      ? null
      : opts.pagadorNombre?.trim() ||
        ancla?.pagadorNombre ||
        notas.map((n) => n.pagadorNombre).find((n) => n?.trim()) ||
        null,
    beneficiarioNombre: null,
    contraparteNombre: esEgreso
      ? null
      : opts.pagadorNombre?.trim() ||
        ancla?.contraparteNombre ||
        ancla?.pagadorNombre ||
        null,
    movimientoId: ancla?.movimientoId ?? null,
    createdAt: ancla?.createdAt ?? ahora,
    adeudoPendiente:
      opts.adeudoPendiente != null && Number.isFinite(Number(opts.adeudoPendiente))
        ? Math.max(0, Math.round(Number(opts.adeudoPendiente) * 100) / 100)
        : ancla?.adeudoPendiente,
    adeudoDetalle: opts.adeudoDetalle?.length ? [...opts.adeudoDetalle] : ancla?.adeudoDetalle,
    equipoTorneoId: opts.equipoTorneoId ?? ancla?.equipoTorneoId ?? null,
    equipoTorneoNombre:
      opts.equipoTorneoNombre?.trim() ||
      ancla?.equipoTorneoNombre ||
      (opts.origen === 'TORNEO' ? opts.beneficiarioNombre?.trim() : null) ||
      null,
    torneoNombre: opts.torneoNombre?.trim() || ancla?.torneoNombre || null,
    saldoAFavor:
      opts.saldoAFavor != null && Number.isFinite(Number(opts.saldoAFavor))
        ? Math.max(0, Math.round(Number(opts.saldoAFavor) * 100) / 100)
        : ancla?.saldoAFavor ?? null,
    partidosTorneoDetalle: opts.partidosTorneoDetalle?.length
      ? [...opts.partidosTorneoDetalle]
      : ancla?.partidosTorneoDetalle,
  };
}

/** Indica si la nota es un comprobante unificado local (desglose multi-línea). */
export function esNotaUnificadaLocal(nota: NotaPago): boolean {
  if (nota.lineas && nota.lineas.length > 1) return true;
  const id = nota.id || '';
  const folio = nota.folio || '';
  return (
    id.startsWith('nota-local-') ||
    folio.includes(' · ') ||
    folio.startsWith('NP-MULTI-') ||
    folio.startsWith('NE-MULTI-') ||
    folio.startsWith('NP-LOCAL-') ||
    folio.startsWith('NE-LOCAL-')
  );
}

/** Nota unificada persistida en backend (folio NPU-/NEU-). */
export function esNotaUnificadaPersistida(nota: NotaPago | null | undefined): boolean {
  if (!nota) return false;
  return Boolean(nota.unificada) || esFolioNotaUnificada(nota.folio);
}

/**
 * Enlaza `notaUnificadaId` / `notaUnificadaFolio` a ítems del historial
 * cuyas notas individuales participaron en el multipago/egreso múltiple.
 */
export function enlazarNotaUnificadaEnHistorial<
  T extends {
    id?: string;
    notaPagoId?: string | null;
    recibo?: string | null;
    folio?: string | null;
    notaUnificadaId?: string | null;
    notaUnificadaFolio?: string | null;
  },
>(
  items: T[],
  opts: {
    notaUnificada: NotaPago;
    /** IDs de notas individuales emitidas en la operación. */
    idsNotasEmitidas?: string[];
    /** Folios de notas individuales emitidas. */
    foliosNotasEmitidas?: string[];
    /** IDs de movimientos/pagos recién creados. */
    idsMovimientos?: string[];
  }
): T[] {
  if (!esNotaUnificadaPersistida(opts.notaUnificada)) return items;
  const uniId = opts.notaUnificada.id;
  const uniFolio = opts.notaUnificada.folio;
  const idsNotas = new Set((opts.idsNotasEmitidas ?? []).filter(Boolean));
  const folios = new Set(
    (opts.foliosNotasEmitidas ?? []).map((f) => f.trim().toUpperCase()).filter(Boolean)
  );
  const idsMov = new Set((opts.idsMovimientos ?? []).filter(Boolean));

  return items.map((item) => {
    const porMov = item.id != null && idsMov.has(item.id);
    const porNota = item.notaPagoId != null && idsNotas.has(item.notaPagoId);
    const folioItem = (item.recibo || item.folio || '').trim().toUpperCase();
    const porFolio = folioItem !== '' && folios.has(folioItem);
    if (!porMov && !porNota && !porFolio) return item;
    return {
      ...item,
      notaUnificadaId: uniId,
      notaUnificadaFolio: uniFolio,
    };
  });
}
