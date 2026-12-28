import type { Prisma } from '@prisma/client';
import { money } from './money.js';
import { semanaIsoDeFecha, sumarDias, sumarSemanasIso } from './semana-iso.js';

export type PagoCursoVeranoRow = {
  concepto: 'INSCRIPCION' | 'SEMANAL' | 'DIARIO' | 'OTRO';
  monto: number;
  montoDescuento: number;
  semana: string | null;
  cantidad: number;
  fechaInicio: Date | null;
  fechaPago: Date;
};

/** Mapea filas DB (Decimal) a filas numéricas para cálculo de adeudos. */
export function mapPagosCursoVeranoRows(
  pagos: Array<{
    concepto: PagoCursoVeranoRow['concepto'];
    monto: Prisma.Decimal | number;
    montoDescuento: Prisma.Decimal | number;
    semana: string | null;
    cantidad: number;
    fechaInicio: Date | null;
    fechaPago: Date;
  }>
): PagoCursoVeranoRow[] {
  return pagos.map((p) => ({
    concepto: p.concepto,
    monto: money(p.monto),
    montoDescuento: money(p.montoDescuento),
    semana: p.semana,
    cantidad: p.cantidad,
    fechaInicio: p.fechaInicio,
    fechaPago: p.fechaPago,
  }));
}

export function estatusPagoDesdeAdeudosCursoVerano(adeudos: {
  totalFalta: number;
}): 'DEUDOR' | 'AL_CORRIENTE' {
  return adeudos.totalFalta > 0 ? 'DEUDOR' : 'AL_CORRIENTE';
}

/** Adeudo neto tras aplicar saldo a favor (anticipos). */
export function adeudoNetoCursoVerano(adeudos: Pick<AdeudosCursoVerano, 'totalFalta' | 'saldoAFavor'>): number {
  return Math.max(
    0,
    money(adeudos.totalFalta - Math.max(0, adeudos.saldoAFavor ?? 0))
  );
}

export function saldoAFavorDesdeAdelantado(
  adelantado: AdeudosCursoVerano['cuota']['adelantado'],
  precioUnitario: number
): number {
  const parcial = Math.max(0, adelantado.creditoParcial);
  const unidades = Math.max(0, adelantado.unidadesCompletas);
  if (precioUnitario <= 0) return money(parcial);
  return money(parcial + unidades * precioUnitario);
}

export type BloqueAdeudo = {
  precio: number;
  pagado: number;
  falta: number;
  cubierto: boolean;
};

export type PeriodoCuota = {
  referencia: string;
  esperado: number;
  pagado: number;
  falta: number;
  cubierto: boolean;
  adelantado: boolean;
};

export type AdeudosCursoVerano = {
  inscripcion: BloqueAdeudo;
  cuota: {
    modalidad: 'SEMANAL' | 'DIARIO';
    precioUnitario: number;
    unidadLabel: 'semana' | 'día';
    periodoReferencia: string;
    actual: PeriodoCuota;
    adelantado: {
      unidadesCompletas: number;
      creditoParcial: number;
    };
    periodos: PeriodoCuota[];
  };
  totalFalta: number;
  /** Crédito adelantado (semanas/días futuros + parcial). */
  saldoAFavor: number;
};

function creditoPago(p: PagoCursoVeranoRow): number {
  return money(p.monto + p.montoDescuento);
}

function calcInscripcion(pagos: PagoCursoVeranoRow[], precioInscripcion: number): BloqueAdeudo {
  const precio = money(precioInscripcion);
  if (precio <= 0) {
    return { precio: 0, pagado: 0, falta: 0, cubierto: true };
  }
  const pagado = money(
    pagos.filter((p) => p.concepto === 'INSCRIPCION').reduce((acc, p) => acc + creditoPago(p), 0)
  );
  const falta = money(Math.max(0, precio - pagado));
  return { precio, pagado, falta, cubierto: falta <= 0 };
}

function referenciaPeriodo(
  modalidad: 'SEMANAL' | 'DIARIO',
  semanaRef: string,
  fechaRef: Date
): string {
  return modalidad === 'SEMANAL' ? semanaRef : fechaRef.toISOString().slice(0, 10);
}

function distribuirCreditoPeriodos(
  pagos: PagoCursoVeranoRow[],
  modalidad: 'SEMANAL' | 'DIARIO',
  precioUnitario: number
): Map<string, number> {
  const map = new Map<string, number>();
  if (precioUnitario <= 0) return map;

  const concepto = modalidad === 'SEMANAL' ? 'SEMANAL' : 'DIARIO';
  const ordenados = pagos
    .filter((p) => p.concepto === concepto)
    .sort((a, b) => a.fechaPago.getTime() - b.fechaPago.getTime());

  for (const p of ordenados) {
    let restante = creditoPago(p);
    if (restante <= 0) continue;

    const fechaBase =
      p.fechaInicio ??
      new Date(
        Date.UTC(p.fechaPago.getUTCFullYear(), p.fechaPago.getUTCMonth(), p.fechaPago.getUTCDate())
      );

    const inicio =
      modalidad === 'SEMANAL'
        ? (p.semana ?? semanaIsoDeFecha(p.fechaPago)).toUpperCase()
        : fechaBase.toISOString().slice(0, 10);

    const maxPeriodos = Math.max(p.cantidad ?? 1, 1) + 52;
    let idx = 0;

    while (restante > 0 && idx < maxPeriodos) {
      const ref =
        modalidad === 'SEMANAL'
          ? sumarSemanasIso(inicio, idx)
          : sumarDias(fechaBase, idx).toISOString().slice(0, 10);

      const pagado = map.get(ref) ?? 0;
      const falta = money(Math.max(0, precioUnitario - pagado));
      if (falta <= 0) {
        idx++;
        continue;
      }

      const aplicar = Math.min(restante, falta);
      map.set(ref, money(pagado + aplicar));
      restante = money(restante - aplicar);

      if (falta > aplicar) break;
      idx++;
    }
  }

  return map;
}

function periodoFromMap(
  map: Map<string, number>,
  referencia: string,
  precioUnitario: number,
  adelantado: boolean
): PeriodoCuota {
  const pagado = money(map.get(referencia) ?? 0);
  const esperado = money(precioUnitario);
  const falta = money(Math.max(0, esperado - pagado));
  return {
    referencia,
    esperado,
    pagado,
    falta,
    cubierto: falta <= 0,
    adelantado,
  };
}

export function calcularAdeudosCursoVerano(params: {
  pagos: PagoCursoVeranoRow[];
  precioInscripcion: number;
  precioSemanal: number;
  precioDiario: number;
  modalidad: 'SEMANAL' | 'DIARIO';
  semanaReferencia?: string;
  fechaReferencia?: Date;
}): AdeudosCursoVerano {
  const fechaRef =
    params.fechaReferencia ??
    new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
  const semanaRef = (params.semanaReferencia ?? semanaIsoDeFecha(fechaRef)).toUpperCase();

  const inscripcion = calcInscripcion(params.pagos, params.precioInscripcion);
  const precioUnitario = money(
    params.modalidad === 'DIARIO' ? params.precioDiario : params.precioSemanal
  );
  const periodoReferencia = referenciaPeriodo(params.modalidad, semanaRef, fechaRef);

  const map = distribuirCreditoPeriodos(params.pagos, params.modalidad, precioUnitario);

  const actual = periodoFromMap(map, periodoReferencia, precioUnitario, false);

  const periodos: PeriodoCuota[] = [];
  let unidadesCompletas = 0;
  let creditoParcial = 0;

  if (precioUnitario > 0) {
    const refs = [...map.keys()].sort();
    for (const ref of refs) {
      const pagado = map.get(ref) ?? 0;
      const adelantado = ref !== periodoReferencia && ref > periodoReferencia;
      periodos.push(periodoFromMap(map, ref, precioUnitario, adelantado));

      if (ref > periodoReferencia) {
        if (pagado >= precioUnitario) unidadesCompletas++;
        else if (pagado > 0) creditoParcial = money(pagado);
      }
    }
  }

  const totalFalta = money(inscripcion.falta + actual.falta);
  const saldoAFavor = saldoAFavorDesdeAdelantado(
    { unidadesCompletas, creditoParcial },
    precioUnitario
  );

  return {
    inscripcion,
    cuota: {
      modalidad: params.modalidad,
      precioUnitario,
      unidadLabel: params.modalidad === 'DIARIO' ? 'día' : 'semana',
      periodoReferencia,
      actual,
      adelantado: {
        unidadesCompletas,
        creditoParcial,
      },
      periodos,
    },
    totalFalta,
    saldoAFavor,
  };
}

export function inferirCantidadCuota(
  montoCredito: number,
  precioUnitario: number,
  cantidadExplicita?: number
): number {
  if (cantidadExplicita !== undefined && cantidadExplicita > 0) return cantidadExplicita;
  if (precioUnitario <= 0) return 1;
  return Math.max(1, Math.ceil(montoCredito / precioUnitario));
}
