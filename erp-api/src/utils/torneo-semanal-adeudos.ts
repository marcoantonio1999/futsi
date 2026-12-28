/**
 * Adeudos de torneo SEMANAL por semanas numeradas (semana 1, 2, …)
 * desde la fecha ancla del torneo/equipo. El excedente se aplica como
 * adelanto de semanas futuras; al llegar esa semana solo se cobra la diferencia.
 */

import { money } from './money.js';

export type PagoTorneoSemanalRow = {
  monto: number;
  montoDescuento: number;
  fecha: Date;
};

export type SemanaTorneoAdeudo = {
  numero: number;
  fechaInicio: string;
  fechaFin: string;
  esperado: number;
  pagado: number;
  falta: number;
  cubierto: boolean;
  /** Crédito aplicado a una semana aún no vencida. */
  adelantado: boolean;
  etiqueta: string;
};

export type AdeudosTorneoSemanal = {
  cuota: number;
  ancla: string;
  semanaActual: number;
  semanas: SemanaTorneoAdeudo[];
  /** Semanas 1‥actual con saldo pendiente. */
  adeudos: SemanaTorneoAdeudo[];
  /** Semanas futuras con crédito (no son “cuota pendiente”). */
  adelantos: SemanaTorneoAdeudo[];
  /** Falta de la semana en curso (lo cobrable hoy). */
  adeudoSemanaActual: number;
  /** Suma de faltas de semanas vencidas + actual. */
  montoAdeudado: number;
  /** Crédito en semanas futuras (adelantos). */
  saldoAFavor: number;
  montoCubierto: number;
  montoExigible: number;
};

function utcMidnight(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Ancla: inicio de torneo → activación equipo → alta. */
export function anclaTorneoSemanal(params: {
  torneoFechaInicio?: Date | null;
  equipoFechaActivacion?: Date | null;
  equipoCreatedAt: Date;
}): Date {
  return utcMidnight(
    params.torneoFechaInicio ??
      params.equipoFechaActivacion ??
      params.equipoCreatedAt
  );
}

/** Semana 1 = [ancla, ancla+6]; semana N a partir del ancla. */
export function indiceSemanaTorneo(ancla: Date, fecha: Date): number {
  const a = utcMidnight(ancla).getTime();
  const f = utcMidnight(fecha).getTime();
  const dias = Math.floor((f - a) / 86400000);
  if (dias < 0) return 1;
  return Math.floor(dias / 7) + 1;
}

export function rangoSemanaTorneo(
  ancla: Date,
  numero: number
): { desde: Date; hasta: Date } {
  const n = Math.max(1, Math.floor(numero));
  const desde = utcMidnight(ancla);
  desde.setUTCDate(desde.getUTCDate() + (n - 1) * 7);
  const hasta = new Date(desde);
  hasta.setUTCDate(desde.getUTCDate() + 6);
  return { desde, hasta };
}

export function etiquetaAdeudoSemana(numero: number, falta?: number): string {
  if (falta != null && falta > 0.009) {
    return `Adeudo semana ${numero}`;
  }
  return `Semana ${numero}`;
}

export function etiquetaAdelantoSemana(numero: number): string {
  return `Adelanto semana ${numero}`;
}

function creditoPago(p: PagoTorneoSemanalRow): number {
  return money(p.monto + p.montoDescuento);
}

/** Cascada de pagos desde la semana 1 hacia adelante. */
export function distribuirCreditoSemanasTorneo(
  pagos: PagoTorneoSemanalRow[],
  cuota: number
): Map<number, number> {
  const map = new Map<number, number>();
  const c = money(cuota);
  if (c <= 0.009) return map;

  const ordenados = [...pagos].sort((a, b) => a.fecha.getTime() - b.fecha.getTime());
  for (const p of ordenados) {
    let restante = creditoPago(p);
    if (restante <= 0) continue;
    let n = 1;
    const max = 520;
    while (restante > 0.009 && n <= max) {
      const pagado = map.get(n) ?? 0;
      const falta = money(Math.max(0, c - pagado));
      if (falta <= 0.009) {
        n++;
        continue;
      }
      const aplicar = Math.min(restante, falta);
      map.set(n, money(pagado + aplicar));
      restante = money(restante - aplicar);
      if (aplicar + 0.009 >= falta) n++;
    }
  }
  return map;
}

export function calcularAdeudosTorneoSemanal(params: {
  cuota: number;
  pagos: PagoTorneoSemanalRow[];
  ancla: Date;
  fechaReferencia?: Date;
}): AdeudosTorneoSemanal {
  const cuota = money(params.cuota);
  const ancla = utcMidnight(params.ancla);
  const asOf = utcMidnight(
    params.fechaReferencia ??
      new Date(
        Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate())
      )
  );
  const semanaActual = Math.max(1, indiceSemanaTorneo(ancla, asOf));
  const montoCubierto = money(
    params.pagos.reduce((s, p) => s + creditoPago(p), 0)
  );
  const map = distribuirCreditoSemanasTorneo(params.pagos, cuota);

  const maxSemana = Math.max(
    semanaActual,
    ...[...map.keys()],
    1
  );

  const semanas: SemanaTorneoAdeudo[] = [];
  for (let n = 1; n <= maxSemana; n++) {
    const { desde, hasta } = rangoSemanaTorneo(ancla, n);
    const pagado = money(map.get(n) ?? 0);
    const faltaReal = money(Math.max(0, cuota - pagado));
    const esActualOPasada = n <= semanaActual;
    const adelantado = !esActualOPasada && pagado > 0.009;

    let etiqueta: string;
    if (adelantado) {
      etiqueta =
        faltaReal <= 0.009
          ? `${etiquetaAdelantoSemana(n)} (completa)`
          : etiquetaAdelantoSemana(n);
    } else if (esActualOPasada && faltaReal > 0.009) {
      etiqueta = etiquetaAdeudoSemana(n, faltaReal);
    } else {
      etiqueta = `Semana ${n} · cubierta`;
    }

    semanas.push({
      numero: n,
      fechaInicio: isoDate(desde),
      fechaFin: isoDate(hasta),
      esperado: cuota,
      pagado,
      falta: esActualOPasada ? faltaReal : 0,
      cubierto: faltaReal <= 0.009,
      adelantado,
      etiqueta,
    });
  }

  const adeudos = semanas.filter((s) => s.numero <= semanaActual && s.falta > 0.009);
  const adelantos = semanas.filter((s) => s.adelantado && s.pagado > 0.009);
  const semanaActualRow = semanas.find((s) => s.numero === semanaActual);
  const adeudoSemanaActual = money(semanaActualRow?.falta ?? (cuota > 0 ? cuota : 0));
  const montoAdeudado = money(adeudos.reduce((s, x) => s + x.falta, 0));
  const saldoAFavor = money(adelantos.reduce((s, x) => s + x.pagado, 0));
  // Exigible a la fecha: semanas 1‥actual × cuota
  const montoExigible = money(semanaActual * cuota);

  return {
    cuota,
    ancla: isoDate(ancla),
    semanaActual,
    semanas,
    adeudos,
    adelantos,
    adeudoSemanaActual,
    montoAdeudado,
    saldoAFavor,
    montoCubierto,
    montoExigible,
  };
}

/** Partido programado que genera cuota al equipo. */
export type PartidoAdeudoInput = {
  id: string;
  fecha: Date;
  rivalNombre: string;
  monto: number;
};

export type PartidoTorneoAdeudo = SemanaTorneoAdeudo & {
  partidoId: string;
  rivalNombre: string;
};

export type AdeudosTorneoPorPartidos = {
  cuota: number;
  partidos: PartidoTorneoAdeudo[];
  adeudos: PartidoTorneoAdeudo[];
  adelantos: PartidoTorneoAdeudo[];
  /** Pendiente del partido más próximo sin cubrir (análogo a semana actual). */
  adeudoPartidoActual: number;
  montoAdeudado: number;
  saldoAFavor: number;
  montoCubierto: number;
  montoExigible: number;
};

/**
 * Adeudo SEMANAL basado en partidos programados (no en calendario).
 * Solo los enfrentamientos activos cargan cuota; los pagos se aplican en orden de fecha.
 */
export function calcularAdeudosTorneoPorPartidos(params: {
  cuota: number;
  partidos: PartidoAdeudoInput[];
  pagos: PagoTorneoSemanalRow[];
}): AdeudosTorneoPorPartidos {
  const cuotaDefault = money(params.cuota);
  const ordenados = [...params.partidos].sort((a, b) => a.fecha.getTime() - b.fecha.getTime());
  const montoCubierto = money(params.pagos.reduce((s, p) => s + creditoPago(p), 0));

  // Cascada: cada partido es una “semana” numerada 1..N con su propia cuota (snapshot).
  const map = new Map<number, number>();
  const ordenadosPagos = [...params.pagos].sort((a, b) => a.fecha.getTime() - b.fecha.getTime());
  for (const p of ordenadosPagos) {
    let restante = creditoPago(p);
    if (restante <= 0) continue;
    let n = 1;
    while (restante > 0.009 && n <= ordenados.length + 200) {
      const esperado = money(ordenados[n - 1]?.monto ?? cuotaDefault);
      if (esperado <= 0.009) {
        n++;
        continue;
      }
      const pagado = map.get(n) ?? 0;
      const falta = money(Math.max(0, esperado - pagado));
      if (falta <= 0.009) {
        n++;
        continue;
      }
      const aplicar = Math.min(restante, falta);
      map.set(n, money(pagado + aplicar));
      restante = money(restante - aplicar);
      if (aplicar + 0.009 >= falta) n++;
    }
  }

  const partidos: PartidoTorneoAdeudo[] = ordenados.map((p, idx) => {
    const numero = idx + 1;
    const esperado = money(p.monto > 0 ? p.monto : cuotaDefault);
    const pagado = money(map.get(numero) ?? 0);
    const falta = money(Math.max(0, esperado - pagado));
    const fechaIso = isoDate(utcMidnight(p.fecha));
    const etiquetaBase = `Partido vs ${p.rivalNombre}`;
    return {
      numero,
      partidoId: p.id,
      rivalNombre: p.rivalNombre,
      fechaInicio: fechaIso,
      fechaFin: fechaIso,
      esperado,
      pagado,
      falta,
      cubierto: falta <= 0.009,
      adelantado: false,
      etiqueta: falta > 0.009 ? `Adeudo · ${etiquetaBase}` : `${etiquetaBase} · cubierta`,
    };
  });

  // Crédito que sobró más allá de los partidos = adelanto genérico.
  const aplicado = money(partidos.reduce((s, x) => s + x.pagado, 0));
  const saldoAFavor = money(Math.max(0, montoCubierto - aplicado));
  const adeudos = partidos.filter((p) => p.falta > 0.009);
  const adelantos = saldoAFavor > 0.009
    ? [
        {
          numero: partidos.length + 1,
          partidoId: '',
          rivalNombre: '',
          fechaInicio: isoDate(utcMidnight(new Date())),
          fechaFin: isoDate(utcMidnight(new Date())),
          esperado: 0,
          pagado: saldoAFavor,
          falta: 0,
          cubierto: true,
          adelantado: true,
          etiqueta: 'Adelanto partidos futuros',
        } satisfies PartidoTorneoAdeudo,
      ]
    : [];

  const montoAdeudado = money(adeudos.reduce((s, x) => s + x.falta, 0));
  const montoExigible = money(partidos.reduce((s, x) => s + x.esperado, 0));
  const adeudoPartidoActual = money(adeudos[0]?.falta ?? 0);

  return {
    cuota: cuotaDefault,
    partidos,
    adeudos,
    adelantos,
    adeudoPartidoActual,
    montoAdeudado,
    saldoAFavor,
    montoCubierto,
    montoExigible,
  };
}

