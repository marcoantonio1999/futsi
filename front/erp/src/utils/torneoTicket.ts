/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Datos de ticket para cobros de torneo (desglose de adeudo por partido / torneo completo).
 */

import type { AdelantoSemanaTorneo, HojaEquipoTorneo, ResumenFinancieroTorneoSemanal } from '../types';
import { formatDia, formatMonto } from '../constants/pagos';
import { ApiService } from '../api';
import {
  deudaCobroCobrable,
  deduplicarDeudasGrupoResumen,
  type DeudaCobro,
} from '../api/deudaCobroMappers';

export type AdeudoDetalleTicket = ReadonlyArray<{
  mes: string;
  mesLabel?: string;
  monto: number;
}>;

export type PartidoTorneoDetalleTicket = {
  id: string;
  mesLabel: string;
  montoCuota: number;
  montoCubierto: number;
  montoPendiente: number;
  estado: 'pagado' | 'parcial' | 'pendiente';
};

/** Estado de cobro de cada partido (cascada pagos + descuentos). */
export function buildEstadoPartidosTorneo(
  hoja: HojaEquipoTorneo
): PartidoTorneoDetalleTicket[] {
  const res = hoja.resumenFinanciero;
  if (res.tipoPago !== 'SEMANAL' || !res.partidos?.length) return [];

  const cubierto =
    Math.round((res.montoPagado + (res.montoDescuentos ?? 0)) * 100) / 100;
  let restante = cubierto;

  return res.partidos.map((p) => {
    const montoCuota = Math.max(0, Math.round(Number(p.monto) * 100) / 100);
    const aplicado = Math.min(restante, montoCuota);
    restante = Math.round((restante - aplicado) * 100) / 100;
    const montoCubierto = Math.round(aplicado * 100) / 100;
    const montoPendiente = Math.max(0, Math.round((montoCuota - aplicado) * 100) / 100);
    const estado: PartidoTorneoDetalleTicket['estado'] =
      montoPendiente <= 0.009
        ? 'pagado'
        : montoCubierto > 0.009
          ? 'parcial'
          : 'pendiente';

    return {
      id: p.id,
      mesLabel: `vs ${p.rival} · ${formatDia(p.fecha)}`,
      montoCuota,
      montoCubierto,
      montoPendiente: estado === 'pagado' ? 0 : montoPendiente,
      estado,
    };
  });
}

export function etiquetaEstadoPartidoTorneo(
  p: Pick<PartidoTorneoDetalleTicket, 'estado' | 'montoPendiente' | 'montoCuota'>
): string {
  if (p.estado === 'pagado') return 'Pagado';
  if (p.estado === 'parcial') {
    return `Parcial · falta ${formatMonto(p.montoPendiente)} de ${formatMonto(p.montoCuota)}`;
  }
  return `Falta ${formatMonto(p.montoPendiente)}`;
}

export const PREFIJO_DEUDA_GRUPO_TORNEO = 'deuda:';

export function detalleDeudasGrupoTorneo(deudas: DeudaCobro[]): AdeudoDetalleTicket {
  return deduplicarDeudasGrupoResumen(deudas)
    .map((d) => ({
      mes: `${PREFIJO_DEUDA_GRUPO_TORNEO}${d.id}`,
      mesLabel: (d.conceptoTexto ?? d.concepto ?? 'Deuda').trim() || 'Deuda',
      monto: Math.round(d.pendiente * 100) / 100,
    }))
    .filter((d) => d.monto > 0.009);
}

export async function listarDeudasGrupoTorneo(equipoTorneoId: string): Promise<DeudaCobro[]> {
  try {
    return (await ApiService.listar({ origen: 'TORNEO', equipoTorneoId })).filter(deudaCobroCobrable);
  } catch {
    return [];
  }
}

export type DesgloseAdeudoTorneo = {
  adeudoPendiente: number;
  adeudoDetalle: AdeudoDetalleTicket;
  saldoAFavor: number;
};

export function listarAdelantosSemanasTorneo(
  res: Pick<ResumenFinancieroTorneoSemanal, 'adelantos' | 'semanas'>
): AdelantoSemanaTorneo[] {
  const fromRes = (res.adelantos ?? []).filter((a) => a.monto > 0.009);
  if (fromRes.length > 0) return fromRes;
  return (res.semanas ?? [])
    .filter((s) => s.adelantado && s.pagado > 0.009)
    .map((s) => ({
      numero: s.numero,
      etiqueta: s.etiqueta,
      monto: s.pagado,
      fechaInicio: s.fechaInicio,
      fechaFin: s.fechaFin,
      completo: s.cubierto,
    }));
}

/**
 * Une adeudo de hoja + deudas GrupoCobro abiertas.
 * TORNEO_COMPLETO y SEMANAL con semanas: la hoja (pagos) es la fuente de verdad
 * del adeudo de inscripción/cuotas; no se infla con GrupoCobro duplicados
 * (p. ej. "Cuota torneo" al alta + "Abono …" al guardar deuda).
 */
export function buildDesgloseAdeudoTorneo(
  hoja: HojaEquipoTorneo | null | undefined,
  deudasGrupo: DeudaCobro[] = []
): DesgloseAdeudoTorneo {
  if (!hoja) {
    return { adeudoPendiente: 0, adeudoDetalle: [], saldoAFavor: 0 };
  }
  const base = buildAdeudoTicketTorneo(hoja);
  const tipoPago = hoja.resumenFinanciero.tipoPago;

  if (tipoPago === 'TORNEO_COMPLETO') {
    return {
      adeudoPendiente: base.adeudoPendiente,
      adeudoDetalle: base.adeudoDetalle,
      saldoAFavor: base.saldoAFavor,
    };
  }

  // SEMANAL con semanas numeradas: la hoja ya trae adeudos vs adelantos separados.
  if (tipoPago === 'SEMANAL') {
    const semanasLen = hoja.resumenFinanciero.semanas?.length ?? 0;
    if (semanasLen > 0) {
      return {
        adeudoPendiente: base.adeudoPendiente,
        adeudoDetalle: base.adeudoDetalle,
        saldoAFavor: base.saldoAFavor,
      };
    }
  }

  const grupos = detalleDeudasGrupoTorneo(deudasGrupo);
  const adeudoGrupo = Math.round(grupos.reduce((s, d) => s + d.monto, 0) * 100) / 100;
  const brutoFalta = Math.max(base.adeudoPendiente, adeudoGrupo);
  const brutoSaldo = Math.max(0, Math.round((base.saldoAFavor ?? 0) * 100) / 100);
  const neto = Math.round((brutoFalta - brutoSaldo) * 100) / 100;
  const adeudoPendiente = Math.max(0, neto);
  const saldoAFavor = Math.max(0, -neto);

  let adeudoDetalle: AdeudoDetalleTicket = [];
  if (adeudoPendiente > 0.009) {
    if (base.adeudoPendiente + 0.009 >= adeudoGrupo && base.adeudoDetalle.length > 0) {
      adeudoDetalle = [...base.adeudoDetalle]
        .filter((d) => d.monto > 0.009)
        .map((d, _i, arr) => (arr.length === 1 ? { ...d, monto: adeudoPendiente } : d));
    } else if (grupos.length === 1) {
      adeudoDetalle = [{ ...grupos[0], monto: adeudoPendiente }];
    } else {
      adeudoDetalle = [
        {
          mes: 'pendiente-torneo',
          mesLabel: 'Adeudo pendiente',
          monto: adeudoPendiente,
        },
      ];
    }
  }

  return { adeudoPendiente, adeudoDetalle, saldoAFavor };
}

export function buildAdeudoTicketTorneo(hoja: HojaEquipoTorneo): {
  adeudoPendiente: number;
  adeudoDetalle: AdeudoDetalleTicket;
  saldoAFavor: number;
} {
  const res = hoja.resumenFinanciero;

  if (res.tipoPago === 'TORNEO_COMPLETO') {
    const adeudoPendiente = Math.max(0, Math.round(res.montoAdeudado * 100) / 100);
    const saldoAFavor = Math.max(0, Math.round((res.saldoAFavor ?? 0) * 100) / 100);
    if (adeudoPendiente <= 0) {
      return { adeudoPendiente: 0, adeudoDetalle: [], saldoAFavor };
    }
    return {
      adeudoPendiente,
      saldoAFavor,
      adeudoDetalle: [
        {
          mes: 'torneo-completo',
          mesLabel: `Pendiente · ${hoja.torneo.nombre}`,
          monto: adeudoPendiente,
        },
      ],
    };
  }

  const semanas = res.semanas ?? [];
  if (semanas.length > 0) {
    const adeudos = semanas.filter((s) => s.falta > 0.009);
    const adelantos = listarAdelantosSemanasTorneo(res);
    const adeudoPendiente = Math.round(
      adeudos.reduce((s, x) => s + x.falta, 0) * 100
    ) / 100;
    const saldoAFavor = Math.round(
      adelantos.reduce((s, x) => s + x.monto, 0) * 100
    ) / 100;
    return {
      adeudoPendiente,
      saldoAFavor,
      adeudoDetalle: adeudos.map((s) => ({
        mes: `semana-${s.numero}`,
        mesLabel: `Adeudo semana ${s.numero}`,
        monto: Math.round(s.falta * 100) / 100,
      })),
    };
  }

  const adeudoPendiente = Math.max(0, Math.round(res.montoAdeudado * 100) / 100);
  const saldoAFavor = Math.max(0, Math.round((res.saldoAFavor ?? 0) * 100) / 100);
  if (adeudoPendiente <= 0) {
    return { adeudoPendiente: 0, adeudoDetalle: [], saldoAFavor };
  }
  const n = res.semanaActual ?? 1;
  return {
    adeudoPendiente,
    saldoAFavor,
    adeudoDetalle: [
      {
        mes: `semana-${n}`,
        mesLabel: `Adeudo semana ${n}`,
        monto: adeudoPendiente,
      },
    ],
  };
}

export function metadatosTicketTorneo(
  hoja: HojaEquipoTorneo,
  equipoId: string,
  deudasGrupo: DeudaCobro[] = []
) {
  const adeudo = buildDesgloseAdeudoTorneo(hoja, deudasGrupo);
  return {
    equipoTorneoId: equipoId,
    equipoTorneoNombre: hoja.nombreEquipo,
    torneoNombre: hoja.torneo.nombre,
    adeudoPendiente: adeudo.adeudoPendiente,
    adeudoDetalle: adeudo.adeudoDetalle,
    saldoAFavor: adeudo.saldoAFavor,
  };
}

export type LineaPagoDesgloseTorneo = {
  id: string;
  concepto: string;
  montoNeto: number;
  montoDescuento: number;
  montoBruto: number;
  fecha: string;
};

export type LineaAplicacionSemanaTorneo = {
  numero: number;
  concepto: string;
  monto: number;
  adelanto: boolean;
  montoEsperado: number;
};

/**
 * Reparte un cobro en pago de semanas vencidas/actual + adelantos a semanas futuras.
 * No infla el cobro como “deuda de N semanas”.
 */
export function desglosarCreditoPagoSemanasTorneo(
  hoja: HojaEquipoTorneo,
  credito: number
): LineaAplicacionSemanaTorneo[] {
  const res = hoja.resumenFinanciero;
  if (res.tipoPago !== 'SEMANAL') return [];
  let restante = Math.round(Math.max(0, credito) * 100) / 100;
  if (restante <= 0.009) return [];

  const cuota = Math.max(
    0,
    Math.round((res.montoCuota || hoja.torneo.montoPartido || 0) * 100) / 100
  );
  if (cuota <= 0.009) {
    return [
      {
        numero: res.semanaActual ?? 1,
        concepto: `Pago semana ${res.semanaActual ?? 1}`,
        monto: restante,
        adelanto: false,
        montoEsperado: restante,
      },
    ];
  }

  const semanaActual = res.semanaActual ?? 1;
  const porNumero = new Map((res.semanas ?? []).map((s) => [s.numero, s]));
  const lineas: LineaAplicacionSemanaTorneo[] = [];
  let n = 1;
  while (restante > 0.009 && n <= 520) {
    const s = porNumero.get(n);
    const capacidad =
      n <= semanaActual
        ? Math.max(0, Math.round((s?.falta ?? cuota) * 100) / 100)
        : Math.max(0, Math.round((cuota - (s?.pagado ?? 0)) * 100) / 100);
    const aplicar = Math.min(restante, capacidad);
    if (aplicar > 0.009) {
      const adelanto = n > semanaActual;
      lineas.push({
        numero: n,
        concepto: adelanto ? `Adelanto semana ${n}` : `Pago semana ${n}`,
        monto: aplicar,
        adelanto,
        montoEsperado: adelanto
          ? aplicar
          : n <= semanaActual
            ? Math.max(aplicar, s?.falta ?? cuota)
            : cuota,
      });
      restante = Math.round((restante - aplicar) * 100) / 100;
    }
    n += 1;
  }
  return lineas;
}

/** Líneas de pagos del equipo para ticket y página de hoja. */
export function buildPagosDesgloseTorneo(hoja: HojaEquipoTorneo): LineaPagoDesgloseTorneo[] {
  const esConceptoDescuento = (c?: string) => !!c && /descuento/i.test(c);
  return (hoja.resumenFinanciero.pagosRealizados ?? [])
    .filter((p) => !esConceptoDescuento(p.concepto) || (p.montoDescuento ?? 0) > 0)
    .map((p) => {
      const desc = Math.max(0, Number(p.montoDescuento) || 0);
      const neto = Math.max(0, Number(p.monto) || 0);
      return {
        id: p.id,
        concepto: (p.concepto || 'Pago torneo').trim(),
        montoNeto: neto,
        montoDescuento: desc,
        montoBruto: Math.round((neto + desc) * 100) / 100,
        fecha: p.fecha,
      };
    })
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || a.concepto.localeCompare(b.concepto));
}
