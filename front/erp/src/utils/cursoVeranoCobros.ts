/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Monto a pagar del curso de verano: adeudo bruto menos descuentos del periodo.
 */

import type {
  AdeudosInscritoCursoVerano,
  ConceptoPagoCursoVerano,
  LineaAdeudoCursoVerano,
  PagoCursoVerano,
} from '../api/cursoVeranoExtrasMappers';

export function pendienteBrutoCursoVerano(
  adeudos: AdeudosInscritoCursoVerano | null,
  concepto: ConceptoPagoCursoVerano
): number {
  if (!adeudos) return 0;
  if (concepto === 'INSCRIPCION') return adeudos.inscripcion?.pendiente ?? 0;
  if (concepto === 'SEMANAL' || concepto === 'DIARIO') {
    return adeudos.cuotaActual?.pendiente ?? 0;
  }
  return adeudos.totalFalta ?? 0;
}

/** Monto neto a pagar por concepto (usa `falta` / montoAPagar del API cuando existe). */
export function montoAPagarConceptoCursoVerano(
  adeudos: AdeudosInscritoCursoVerano | null,
  concepto: ConceptoPagoCursoVerano
): number {
  if (!adeudos) return 0;
  if (concepto === 'INSCRIPCION') {
    const linea = adeudos.inscripcion;
    return linea?.montoAPagar ?? linea?.pendiente ?? 0;
  }
  if (concepto === 'SEMANAL' || concepto === 'DIARIO') {
    const linea = adeudos.cuotaActual;
    return linea?.montoAPagar ?? linea?.pendiente ?? 0;
  }
  return adeudos.montoAPagar ?? adeudos.totalFalta ?? 0;
}

/** Suma descuentos del historial que aplican al concepto y periodo actual. */
export function descuentosPeriodoCursoVerano(
  pagos: PagoCursoVerano[],
  opts: {
    concepto: ConceptoPagoCursoVerano;
    semana?: string | null;
    fecha?: string | null;
  }
): number {
  const { concepto, semana, fecha } = opts;
  return pagos.reduce((sum, p) => {
    const desc = p.descuentoAplicado ?? p.montoDescuento ?? 0;
    if (desc <= 0) return sum;

    if (concepto === 'INSCRIPCION') {
      if (p.concepto === 'INSCRIPCION') return sum + desc;
      if (p.concepto === 'OTRO' && !p.semana) return sum + desc;
      return sum;
    }

    if (concepto === 'SEMANAL') {
      const ref = semana ?? p.semana;
      if (ref && p.semana === ref) return sum + desc;
      return sum;
    }

    if (concepto === 'DIARIO') {
      const ref = fecha?.slice(0, 10);
      const pFecha = p.fecha?.slice(0, 10);
      if (ref && pFecha && pFecha === ref) return sum + desc;
      if (ref && p.semana && p.semana.includes(ref)) return sum + desc;
      return sum;
    }

    return sum + desc;
  }, 0);
}

/** Adeudo bruto menos descuentos registrados en el periodo. */
export function montoAPagarCursoVerano(
  brutoPendiente: number,
  descuentosPeriodo: number,
  descuentoAdicional = 0
): number {
  return Math.max(0, brutoPendiente - descuentosPeriodo - descuentoAdicional);
}

/** Añade descuentos y monto neto a pagar usando el historial de pagos. */
export function enriquecerAdeudosConDescuentos(
  adeudos: AdeudosInscritoCursoVerano,
  pagos: PagoCursoVerano[]
): AdeudosInscritoCursoVerano {
  const enrichLinea = (
    linea: LineaAdeudoCursoVerano | null | undefined,
    concepto: ConceptoPagoCursoVerano,
    semana?: string | null,
    fecha?: string | null
  ): LineaAdeudoCursoVerano | null | undefined => {
    if (!linea) return linea;
    const bruto = Math.max(linea.pendiente, Math.max(0, linea.precio - linea.pagado));

    // `falta` / montoAPagar del API ya es neto — no restar descuentos del historial otra vez.
    if (linea.montoAPagar != null) {
      if (linea.montoAPagar <= 0 && bruto <= 0) return linea;
      const desc =
        linea.descuentos ?? (bruto > linea.montoAPagar ? bruto - linea.montoAPagar : undefined);
      return {
        ...linea,
        pendiente: bruto > 0 ? bruto : linea.pendiente,
        descuentos: desc && desc > 0 ? desc : undefined,
        montoAPagar: linea.montoAPagar,
      };
    }

    if (bruto <= 0) return linea;
    const descHist = descuentosPeriodoCursoVerano(pagos, { concepto, semana, fecha });
    const desc = pagos.length > 0 ? descHist : (linea.descuentos ?? 0);
    const neto = montoAPagarCursoVerano(bruto, desc);
    if (desc <= 0 && neto >= bruto) return { ...linea, pendiente: bruto };
    return { ...linea, pendiente: bruto, descuentos: desc > 0 ? desc : undefined, montoAPagar: neto };
  };

  const conceptoCuota: ConceptoPagoCursoVerano =
    adeudos.modalidadAsistencia === 'DIARIO' ? 'DIARIO' : 'SEMANAL';
  const inscripcion = enrichLinea(adeudos.inscripcion, 'INSCRIPCION');
  const cuotaActual = enrichLinea(
    adeudos.cuotaActual,
    conceptoCuota,
    adeudos.cuotaActual?.semana,
    adeudos.cuotaActual?.fecha
  );

  const descInsc = inscripcion?.descuentos ?? 0;
  const descCuota = cuotaActual?.descuentos ?? 0;
  const descTotal =
    adeudos.totalDescuentos ?? (descInsc + descCuota > 0 ? descInsc + descCuota : 0);
  const brutoInsc = inscripcion?.pendiente ?? 0;
  const brutoCuota = cuotaActual?.pendiente ?? 0;
  const netoInsc = inscripcion?.montoAPagar ?? brutoInsc;
  const netoCuota = cuotaActual?.montoAPagar ?? brutoCuota;
  const brutoTotal = adeudos.totalFalta ?? brutoInsc + brutoCuota;
  const netoTotal =
    adeudos.montoAPagar ??
    (brutoTotal > 0 ? netoInsc + netoCuota : undefined);

  return {
    ...adeudos,
    inscripcion: inscripcion ?? adeudos.inscripcion,
    cuotaActual: cuotaActual ?? adeudos.cuotaActual,
    totalDescuentos: descTotal > 0 ? descTotal : adeudos.totalDescuentos,
    montoAPagar: netoTotal != null && netoTotal >= 0 ? netoTotal : adeudos.montoAPagar,
  };
}

export function referenciaPeriodoCursoVerano(
  adeudos: AdeudosInscritoCursoVerano | null,
  concepto: ConceptoPagoCursoVerano,
  semanaForm: string,
  fechaForm: string
): { semana: string | null; fecha: string | null } {
  if (concepto === 'SEMANAL') {
    return { semana: adeudos?.cuotaActual?.semana ?? semanaForm, fecha: null };
  }
  if (concepto === 'DIARIO') {
    return {
      semana: null,
      fecha: adeudos?.cuotaActual?.fecha ?? fechaForm,
    };
  }
  return { semana: null, fecha: null };
}

export type TipoCobroInferidoCursoVerano =
  | 'parcial'
  | 'cuota_completa'
  | 'con_saldo_favor'
  | 'adelanto_parcial'
  | 'adelanto_semanas';

export function estaAlCorrienteConceptoCursoVerano(
  adeudos: AdeudosInscritoCursoVerano | null,
  concepto: ConceptoPagoCursoVerano
): boolean {
  return montoAPagarConceptoCursoVerano(adeudos, concepto) <= 0;
}

export function inferirTipoCobroCursoVerano(opts: {
  monto: number;
  montoAPagar: number;
  tarifaUnitaria: number;
  alCorriente: boolean;
  adelantoSemanasCompletas: boolean;
  cantidadUnidades: number;
}): TipoCobroInferidoCursoVerano {
  const {
    monto,
    montoAPagar,
    tarifaUnitaria,
    alCorriente,
    adelantoSemanasCompletas,
    cantidadUnidades,
  } = opts;

  if (adelantoSemanasCompletas) {
    return 'adelanto_semanas';
  }
  if (alCorriente) {
    if (monto > 0 && tarifaUnitaria > 0 && monto < tarifaUnitaria * Math.max(1, cantidadUnidades)) {
      return 'adelanto_parcial';
    }
    return 'adelanto_semanas';
  }
  if (montoAPagar > 0) {
    if (monto < montoAPagar) return 'parcial';
    if (monto > montoAPagar) return 'con_saldo_favor';
    return 'cuota_completa';
  }
  return 'cuota_completa';
}

export function etiquetaTipoCobroCursoVerano(
  tipo: TipoCobroInferidoCursoVerano,
  esDiario: boolean
): string {
  const unidad = esDiario ? 'día(s)' : 'semana(s)';
  switch (tipo) {
    case 'parcial':
      return 'Pago parcial';
    case 'cuota_completa':
      return 'Cubrir cuota completa';
    case 'con_saldo_favor':
      return 'Cubrir cuota + saldo a favor';
    case 'adelanto_parcial':
      return `Adelanto parcial (crédito hacia ${unidad})`;
    case 'adelanto_semanas':
      return `Adelanto de ${unidad} completas`;
  }
}

export function saldoPositivoCursoVerano(
  adeudos: AdeudosInscritoCursoVerano | null
): {
  unidadesCompletas: number;
  creditoParcial: number;
  precioUnitario: number;
  valorTotal: number;
} | null {
  if (!adeudos) return null;
  const saldoApi = Math.max(0, Number(adeudos.saldoAFavor) || 0);
  if (saldoApi > 0) {
    const precio =
      adeudos.precioUnitarioCuota ?? adeudos.cuotaActual?.precio ?? 0;
    const unidades =
      precio > 0
        ? Math.floor(saldoApi / precio)
        : adeudos.modalidadAsistencia === 'DIARIO'
          ? adeudos.diasAdelantados ?? 0
          : adeudos.semanasAdelantadas ?? 0;
    const creditoParcial =
      precio > 0 ? Math.round((saldoApi - unidades * precio) * 100) / 100 : saldoApi;
    return {
      unidadesCompletas: Math.max(0, unidades),
      creditoParcial: Math.max(0, creditoParcial),
      precioUnitario: precio,
      valorTotal: saldoApi,
    };
  }
  const unidades =
    adeudos.modalidadAsistencia === 'DIARIO'
      ? adeudos.diasAdelantados ?? 0
      : adeudos.semanasAdelantadas ?? 0;
  const credito = adeudos.creditoParcial ?? 0;
  const precio =
    adeudos.precioUnitarioCuota ?? adeudos.cuotaActual?.precio ?? 0;
  if (unidades <= 0 && credito <= 0) return null;
  return {
    unidadesCompletas: unidades,
    creditoParcial: credito,
    precioUnitario: precio,
    valorTotal: unidades * precio + credito,
  };
}
