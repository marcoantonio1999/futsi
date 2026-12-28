/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Adeudo desglosado para ticket / banner (mensualidades + deudas GrupoCobro abiertas).
 */

import { ApiService } from '../api';
import {
  deudaCobroCobrable,
  deudaCobroDesdeNotaGrupo,
  deduplicarDeudasGrupoResumen,
  type DeudaCobro,
} from '../api/deudaCobroMappers';
import type { NotaPago } from '../api/notasPagoMappers';
import {
  labelMesAdeudo,
  mesAdeudoActivoEnResumen,
  adeudoMensualNeto,
  type ResumenAdeudosAlumno,
} from './adeudosAlumno';
import { formatMonto } from '../constants/pagos';
import type { LineaCobroMultiple, LineaNotaPago } from './cobroMultiple';

export type DetalleAdeudoTicket = {
  mes: string;
  mesLabel?: string;
  monto: number;
};

export const PREFIJO_DEUDA_GRUPO = 'deuda:';

/** Línea virtual: el descuento aplica sobre el adeudo total del alumno. */
export const LINEA_ADEUDO_TOTAL = 'adeudo-total';

/** Concepto elegido en paso 1 que aún no está en el desglose API. */
export const PREFIJO_CONCEPTO_PASO = 'concepto:';

export function detalleMensualidadTicket(
  resumen: ResumenAdeudosAlumno | null | undefined
): DetalleAdeudoTicket[] {
  return (resumen?.meses ?? [])
    .filter(mesAdeudoActivoEnResumen)
    .map((m) => ({
      mes: m.mes,
      mesLabel: m.mesLabel ?? labelMesAdeudo(m.mes),
      monto: Math.round(m.montoExigible * 100) / 100,
    }));
}

export function detalleDeudasGrupoTicket(deudas: DeudaCobro[]): DetalleAdeudoTicket[] {
  return deduplicarDeudasGrupoResumen(deudas)
    .map((d) => ({
      mes: `${PREFIJO_DEUDA_GRUPO}${d.id}`,
      mesLabel: (d.conceptoTexto ?? d.concepto ?? 'Deuda').trim() || 'Deuda',
      monto: Math.round(d.pendiente * 100) / 100,
    }))
    .filter((d) => d.monto > 0.009);
}

/** Une mensualidades y deudas por concepto sin duplicar ids de grupo. */
export function mergeAdeudoTicketAcademia(
  mensualidad: DetalleAdeudoTicket[],
  grupos: DetalleAdeudoTicket[]
): { adeudoPendiente: number; adeudoDetalle: DetalleAdeudoTicket[] } {
  const mapa = new Map<string, DetalleAdeudoTicket>();
  for (const d of [...mensualidad, ...grupos]) {
    if (d.monto <= 0.009) continue;
    mapa.set(d.mes, d);
  }
  const adeudoDetalle = [...mapa.values()];
  const adeudoPendiente =
    Math.round(adeudoDetalle.reduce((s, d) => s + d.monto, 0) * 100) / 100;
  return { adeudoPendiente, adeudoDetalle };
}

/** Incluye la deuda activa del paso 1 si aún no está en el listado API. */
export function combinarDeudasGrupoResumen(
  deudas: DeudaCobro[],
  extra?: DeudaCobro | null
): DeudaCobro[] {
  const mapa = new Map<string, DeudaCobro>();
  for (const d of deudas.filter(deudaCobroCobrable)) {
    mapa.set(d.id, d);
  }
  if (extra && deudaCobroCobrable(extra)) {
    mapa.set(extra.id, extra);
  }
  return [...mapa.values()];
}

/** Une varias fuentes (API, notas, deuda activa) sin duplicar por id. */
export function fusionarDeudasGrupoAcademia(
  ...listas: Array<DeudaCobro[] | DeudaCobro | null | undefined>
): DeudaCobro[] {
  const mapa = new Map<string, DeudaCobro>();
  for (const item of listas) {
    if (!item) continue;
    const rows = Array.isArray(item) ? item : [item];
    for (const d of rows.filter(deudaCobroCobrable)) {
      mapa.set(d.id, d);
    }
  }
  return [...mapa.values()];
}

/** Reconstruye deudas activas a partir de la nota más reciente por grupoCobro. */
export function deudasGrupoDesdeNotasAcademia(notas: NotaPago[]): DeudaCobro[] {
  const mapa = new Map<string, DeudaCobro>();
  const ordenadas = [...notas].sort((a, b) => {
    const fa = `${a.fechaPago ?? ''}${a.createdAt ?? ''}`;
    const fb = `${b.fechaPago ?? ''}${b.createdAt ?? ''}`;
    return fb.localeCompare(fa);
  });
  for (const nota of ordenadas) {
    if (!nota.grupoCobroId) continue;
    const id = nota.grupoCobroId.trim();
    if (mapa.has(id)) continue;
    const deuda = deudaCobroDesdeNotaGrupo(nota);
    if (!deuda) continue;
    mapa.set(deuda.id, deuda);
  }
  return [...mapa.values()];
}

export type DesgloseAdeudoAcademia = {
  adeudoPendiente: number;
  adeudoDetalle: DetalleAdeudoTicket[];
  mensualidades: DetalleAdeudoTicket[];
  otrosConceptos: DetalleAdeudoTicket[];
  saldoAFavor: number;
};

/** Misma lógica que el ticket: mensualidades + deudas GrupoCobro abiertas. */
export function buildDesgloseAdeudoAcademia(
  resumen: ResumenAdeudosAlumno | null | undefined,
  deudas: DeudaCobro[]
): DesgloseAdeudoAcademia {
  const { adeudoDetalle } = mergeAdeudoTicketAcademia(
    detalleMensualidadTicket(resumen),
    detalleDeudasGrupoTicket(deudas)
  );
  const mensualidades = adeudoDetalle.filter((d) => !d.mes.startsWith(PREFIJO_DEUDA_GRUPO));
  const otrosConceptos = adeudoDetalle.filter((d) => d.mes.startsWith(PREFIJO_DEUDA_GRUPO));
  const saldoAFavor = Math.max(
    0,
    Math.round((Number(resumen?.saldoAFavor) || 0) * 100) / 100
  );
  const adeudoMensualNetoVal = adeudoMensualNeto(resumen);
  const adeudoOtros = otrosConceptos.reduce((s, d) => s + d.monto, 0);
  const adeudoPendienteNeto =
    Math.round((adeudoMensualNetoVal + adeudoOtros) * 100) / 100;
  return {
    adeudoPendiente: adeudoPendienteNeto,
    adeudoDetalle,
    mensualidades,
    otrosConceptos,
    saldoAFavor,
  };
}

/** Líneas de referencia para destino del descuento (adeudo total o un concepto). */
export function lineasDetalleDesdeDesgloseAdeudo(
  desglose: Pick<DesgloseAdeudoAcademia, 'adeudoDetalle'>
): LineaCobroMultiple[] {
  return desglose.adeudoDetalle
    .filter((d) => d.monto > 0.009)
    .map((d) => ({
      id: d.mes,
      concepto: d.mesLabel ?? d.mes,
      monto: d.monto,
      meta: {
        mes: d.mes.startsWith(PREFIJO_DEUDA_GRUPO) ? undefined : d.mes,
        grupoCobroId: d.mes.startsWith(PREFIJO_DEUDA_GRUPO)
          ? d.mes.slice(PREFIJO_DEUDA_GRUPO.length)
          : undefined,
        montoEsperado: d.monto,
      },
    }));
}

export function lineasCobroDesdeDesgloseAdeudo(
  desglose: Pick<DesgloseAdeudoAcademia, 'adeudoDetalle' | 'adeudoPendiente'>
): LineaCobroMultiple[] {
  const lineas = lineasDetalleDesdeDesgloseAdeudo(desglose);
  if (lineas.length <= 1) return lineas;

  return [
    {
      id: LINEA_ADEUDO_TOTAL,
      concepto: 'Deuda total',
      monto: desglose.adeudoPendiente,
      meta: { montoEsperado: desglose.adeudoPendiente },
    },
    ...lineas,
  ];
}

export type LineaConceptoPaso1Opts = {
  bruto: number;
  conceptoTexto: string;
  conceptoAcademia: string;
  presetId?: string;
  mesAPagar?: string | null;
  esMensualidad: boolean;
  deudaGrupoId?: string | null;
  deudaGrupoPendiente?: number;
  desglose: Pick<DesgloseAdeudoAcademia, 'mensualidades' | 'adeudoDetalle'>;
  yaRegistradaEnGrupo: boolean;
  /** El mes elegido ya quedó cubierto (pagado o justificado): no volver a cargarlo a tarifa. */
  mesCubierto?: boolean;
};

/** Concepto del paso 1 si aún no aparece en el desglose auto-cargado. */
export function buildLineaConceptoPaso1(opts: LineaConceptoPaso1Opts): LineaCobroMultiple | null {
  if (opts.bruto <= 0.009 && !(opts.deudaGrupoPendiente && opts.deudaGrupoPendiente > 0.009)) {
    return null;
  }

  if (opts.deudaGrupoId) {
    const key = `${PREFIJO_DEUDA_GRUPO}${opts.deudaGrupoId}`;
    if (opts.desglose.adeudoDetalle.some((d) => d.mes === key)) return null;
    const monto = Math.round((opts.deudaGrupoPendiente ?? opts.bruto) * 100) / 100;
    return {
      id: key,
      concepto: opts.conceptoTexto,
      monto,
      meta: {
        grupoCobroId: opts.deudaGrupoId,
        presetId: opts.presetId,
        montoEsperado: monto,
        conceptoAcademia: opts.conceptoAcademia,
      },
    };
  }

  if (opts.esMensualidad) {
    if (opts.mesAPagar) {
      if (opts.mesCubierto) return null;
      if (opts.desglose.mensualidades.some((m) => m.mes === opts.mesAPagar)) return null;
      const monto = Math.round(opts.bruto * 100) / 100;
      return {
        id: opts.mesAPagar,
        concepto: opts.conceptoTexto,
        monto,
        meta: { mes: opts.mesAPagar, presetId: opts.presetId, montoEsperado: monto },
      };
    }
    return null;
  }

  if (opts.yaRegistradaEnGrupo) return null;

  const id = `${PREFIJO_CONCEPTO_PASO}${opts.conceptoAcademia}`;
  const monto = Math.round(opts.bruto * 100) / 100;
  return {
    id,
    concepto: opts.conceptoTexto,
    monto,
    meta: {
      presetId: opts.presetId,
      montoEsperado: monto,
      conceptoAcademia: opts.conceptoAcademia,
    },
  };
}

/** Une desglose API + concepto nuevo del paso 1 para el selector «Aplicar a». */
export function mergeLineasDescuentoAcademia(
  desglose: Pick<DesgloseAdeudoAcademia, 'adeudoDetalle' | 'adeudoPendiente'>,
  conceptoPaso1?: LineaCobroMultiple | null
): LineaCobroMultiple[] {
  const mapa = new Map<string, LineaCobroMultiple>();
  for (const linea of lineasDetalleDesdeDesgloseAdeudo(desglose)) {
    mapa.set(linea.id, linea);
  }
  if (conceptoPaso1 && conceptoPaso1.monto > 0.009 && !mapa.has(conceptoPaso1.id)) {
    mapa.set(conceptoPaso1.id, conceptoPaso1);
  }

  const lineas = [...mapa.values()];
  if (lineas.length === 0) return [];
  if (lineas.length === 1) return lineas;

  const total = Math.round(
    lineas.reduce((s, l) => {
      const m = l.meta?.montoEsperado ?? l.monto;
      return s + (Number(m) || 0);
    }, 0) * 100
  ) / 100;

  return [
    {
      id: LINEA_ADEUDO_TOTAL,
      concepto: 'Deuda total',
      monto: total,
      meta: { montoEsperado: total },
    },
    ...lineas,
  ];
}

/** Reparte un descuento sobre «deuda total» entre mensualidades y deudas GrupoCobro. */
export function repartoDescuentoDeudaTotal(
  montoDescuento: number,
  desglose: Pick<DesgloseAdeudoAcademia, 'mensualidades'>,
  deudasGrupo: DeudaCobro[]
): {
  mensualidad: Array<{ mes: string; monto: number }>;
  grupos: Array<{ id: string; monto: number }>;
} {
  const desc = Math.max(0, Math.round(montoDescuento * 100) / 100);
  if (desc <= 0) return { mensualidad: [], grupos: [] };

  const adeudoMes = desglose.mensualidades.reduce((s, m) => s + m.monto, 0);
  const deudasAbiertas = deudasGrupo.filter((d) => d.pendiente > 0.009);
  const adeudoGrupo = deudasAbiertas.reduce((s, d) => s + d.pendiente, 0);
  const totalAdeudo = adeudoMes + adeudoGrupo;
  if (totalAdeudo <= 0.009) {
    const primero = desglose.mensualidades[0];
    return primero ? { mensualidad: [{ mes: primero.mes, monto: desc }], grupos: [] } : { mensualidad: [], grupos: [] };
  }

  const descMes = Math.min(desc, Math.round(adeudoMes * 100) / 100);
  const descGrupo = Math.round((desc - descMes) * 100) / 100;

  const mensualidad: Array<{ mes: string; monto: number }> = [];
  if (descMes > 0) {
    let restMes = descMes;
    for (const m of desglose.mensualidades) {
      if (restMes <= 0.009) break;
      const parte = Math.min(restMes, m.monto);
      if (parte <= 0.009) continue;
      mensualidad.push({ mes: m.mes, monto: Math.round(parte * 100) / 100 });
      restMes = Math.round((restMes - parte) * 100) / 100;
    }
  }

  const grupos: Array<{ id: string; monto: number }> = [];
  if (descGrupo > 0.009 && deudasAbiertas.length > 0) {
    let restGrupo = descGrupo;
    for (let i = 0; i < deudasAbiertas.length; i++) {
      const d = deudasAbiertas[i]!;
      const esUltima = i === deudasAbiertas.length - 1;
      const parte = esUltima
        ? restGrupo
        : Math.min(
            restGrupo,
            Math.round(descGrupo * (d.pendiente / adeudoGrupo) * 100) / 100
          );
      if (parte <= 0.009) continue;
      grupos.push({ id: d.id, monto: Math.round(parte * 100) / 100 });
      restGrupo = Math.round((restGrupo - parte) * 100) / 100;
    }
  }

  return { mensualidad, grupos };
}

/** Vincula un descuento a mensualidad o GrupoCobro según la línea elegida. */
export function aplicacionDescuentoDesdeLineaAdeudo(
  lineaId: string | null | undefined
): { mesAplicado?: string; grupoCobroId?: string; conceptoAcademia?: string } {
  if (!lineaId || lineaId === LINEA_ADEUDO_TOTAL) return {};
  if (lineaId.startsWith(PREFIJO_DEUDA_GRUPO)) {
    return { grupoCobroId: lineaId.slice(PREFIJO_DEUDA_GRUPO.length) };
  }
  if (lineaId.startsWith(PREFIJO_CONCEPTO_PASO)) {
    return { conceptoAcademia: lineaId.slice(PREFIJO_CONCEPTO_PASO.length) };
  }
  return { mesAplicado: lineaId };
}

/** Sustituye el pendiente del grupo enlazado a la nota (estado tras el abono). */
export function aplicarPendienteGrupoNotaEnDetalle(
  detalle: DetalleAdeudoTicket[],
  nota: Pick<NotaPago, 'grupoCobroId' | 'pendiente' | 'concepto'>
): DetalleAdeudoTicket[] {
  const grupoId = nota.grupoCobroId?.trim();
  const pendiente = nota.pendiente;
  if (!grupoId || pendiente == null || !Number.isFinite(Number(pendiente))) {
    return detalle;
  }
  const key = `${PREFIJO_DEUDA_GRUPO}${grupoId}`;
  const monto = Math.max(0, Math.round(Number(pendiente) * 100) / 100);
  const label =
    detalle.find((d) => d.mes === key)?.mesLabel ??
    nota.concepto?.trim() ??
    'Deuda';
  const resto = detalle.filter((d) => d.mes !== key);
  if (monto <= 0.009) return resto;
  return [...resto, { mes: key, mesLabel: label, monto }];
}

export async function listarDeudasGrupoAcademia(
  alumnoId: string,
  _opts?: { notas?: NotaPago[] }
): Promise<DeudaCobro[]> {
  // Fuente de verdad: GET /deudas-cobro (ya excluye CANCELADO/CUBIERTO y sana huérfanos).
  // No reconstruir desde notas: una nota antigua puede revivir un cobro cancelado.
  try {
    return (await ApiService.listar({ origen: 'ACADEMIA', alumnoId })).filter(deudaCobroCobrable);
  } catch {
    return [];
  }
}

/** Actualiza pendientes de varios GrupoCobro sin perder el resto del desglose. */
export function aplicarPendientesGruposNotaEnDetalle(
  detalle: DetalleAdeudoTicket[],
  notas: Array<Pick<NotaPago, 'grupoCobroId' | 'pendiente' | 'concepto'>>
): DetalleAdeudoTicket[] {
  let result = detalle;
  for (const nota of notas) {
    if (!nota.grupoCobroId?.trim()) continue;
    result = aplicarPendienteGrupoNotaEnDetalle(result, nota);
  }
  return result;
}

export async function buildAdeudoTicketAcademia(
  alumnoId: string,
  opts?: {
    resumenMensual?: ResumenAdeudosAlumno | null;
    /** Tarifa ACA de la sede (catálogo Gerencia); evita usar solo la del grupo (p. ej. 800). */
    tarifaMensual?: number | null;
    /** Deudas GrupoCobro ya refrescadas en cliente (p. ej. tras un abono). */
    deudasGrupoExtra?: DeudaCobro[];
    /** Pendientes por grupo desde notas del pago (solo si el API aún no refleja el abono). */
    notasGrupo?: Array<Pick<NotaPago, 'grupoCobroId' | 'pendiente' | 'concepto'>>;
    /** @deprecated Usar notasGrupo */
    notaGrupo?: Pick<NotaPago, 'grupoCobroId' | 'pendiente' | 'concepto'> | null;
  }
): Promise<{ adeudoPendiente: number; adeudoDetalle: DetalleAdeudoTicket[] }> {
  const tarifaQuery =
    opts?.tarifaMensual != null && opts.tarifaMensual > 0
      ? { tarifaMensual: opts.tarifaMensual }
      : {};
  const [resumen, deudasGrupo] = await Promise.all([
    opts?.resumenMensual != null
      ? Promise.resolve(opts.resumenMensual)
      : ApiService.getAdeudosMensualesAlumno(alumnoId, tarifaQuery),
    listarDeudasGrupoAcademia(alumnoId),
  ]);

  const deudasFusionadas = fusionarDeudasGrupoAcademia(
    deudasGrupo,
    ...(opts?.deudasGrupoExtra ?? [])
  );

  let grupos = detalleDeudasGrupoTicket(deudasFusionadas);

  const notasGrupo = [
    ...(opts?.notasGrupo ?? []),
    ...(opts?.notaGrupo ? [opts.notaGrupo] : []),
  ].filter((n) => n.grupoCobroId?.trim());

  if (notasGrupo.length > 0) {
    grupos = aplicarPendientesGruposNotaEnDetalle(grupos, notasGrupo);
  }

  return mergeAdeudoTicketAcademia(detalleMensualidadTicket(resumen), grupos);
}

/** Alinea el saldo pendiente de la línea del ticket con el grupo cobro de la nota. */
export function sincronizarLineasSaldoGrupoNota(nota: NotaPago): NotaPago {
  const pendiente = nota.pendiente;
  const grupoId = nota.grupoCobroId?.trim();
  if (!grupoId || pendiente == null || pendiente < 0.009 || !nota.lineas?.length) {
    return nota;
  }

  const saldo = Math.round(pendiente * 100) / 100;
  const lineas: LineaNotaPago[] = nota.lineas.map((l, idx) => {
    const esLineaGrupo =
      idx === 0 ||
      l.concepto.trim() === nota.concepto.trim() ||
      (l.detalle ?? '').includes(grupoId);
    if (!esLineaGrupo) return l;

    const detalleBase = (l.detalle ?? '')
      .replace(/\bPend\.\s*[\d,.]+/gi, '')
      .replace(/\s*·\s*·\s*/g, ' · ')
      .trim();
    const detalle = detalleBase
      ? `${detalleBase} · Pend. ${formatMonto(saldo)}`
      : `Pend. ${formatMonto(saldo)}`;

    return {
      ...l,
      saldoPendiente: saldo,
      detalle,
    };
  });

  return { ...nota, lineas };
}

export function totalDeudaGrupoAbierta(deudas: DeudaCobro[]): number {
  return Math.round(
    deudas.filter(deudaCobroCobrable).reduce((s, d) => s + d.pendiente, 0) * 100
  ) / 100;
}
