/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  EstimacionVentasInforme,
  ColumnaEstimacionVentas,
  BloqueEstimacion,
  VentasPorMetodo,
  UtilidadEstimada,
  ReporteClaveVentas,
} from '../types';
import { labelClaveIngreso } from '../constants/estimacionVentas';
import { porcentajeMesTranscurrido } from '../utils/estimacionVentas';
import {
  calcularGastosEsperadosReportados,
  aplicarGastosDetalleAUtilidad,
  sumarGastosEsperadosReportados,
} from '../utils/gastosEsperadosReportados';

export interface ApiVentasSeccion {
  transacciones?: number;
  ticketPromedio?: number;
  ventaReportada?: number;
  ventaEsperada?: number;
  porcentajeVenta?: number | null;
  porClave?: Record<string, number>;
}

export interface ApiVentasSedeResumen {
  sedeId: string;
  sedeNombre: string;
  ninos?: number;
  academia: ApiVentasSeccion;
  torneosPagoCompleto: ApiVentasSeccion;
  torneosPagoSemanal: ApiVentasSeccion;
  otrosIngresos: ApiVentasSeccion;
  resumenFinanciero: {
    academiaEsperada?: number;
    torneosEsperados?: number;
    totalEsperado?: number;
    ventasReportadas?: number;
    porcentajeVentaTotal?: number | null;
    pagosDirectos?: {
      renta?: number;
      arbitros?: number;
      nomina?: number;
      total?: number;
      porClave?: Record<string, number>;
    };
    netoDespuesDirectos?: number;
  };
}

export interface ApiVentasResumenResponse {
  periodo: { desde: string; hasta: string };
  sedes: ApiVentasSedeResumen[];
  totales?: ApiVentasSedeResumen;
}

export interface ApiVentasPorMetodo {
  efectivo: number;
  transferencias: number;
  tarjetas: number;
  total: number;
}

export interface ApiCuadreSede {
  sedeId: string;
  sedeNombre: string;
  ventaAcumuladaEsperada?: number;
  ventasEstimadas: ApiVentasPorMetodo;
  ventasReportadas: ApiVentasPorMetodo;
  diferenciaEstimadoVsReportado: ApiVentasPorMetodo;
  ratioReportadoSobreEstimado?: ApiVentasPorMetodo & {
    efectivoPct?: number | null;
    transferenciasPct?: number | null;
    tarjetasPct?: number | null;
    totalPct?: number | null;
  };
  ventasConciliadas?: ApiVentasPorMetodo;
  diferenciaReportadoVsConciliado?: ApiVentasPorMetodo;
}

export interface ApiCuadreEfectivoResponse {
  periodo: { desde: string; hasta: string };
  sedes: ApiCuadreSede[];
  totales?: ApiCuadreSede;
}

export interface ApiGastosUtilidad {
  nominaCoaches?: number;
  nominaAdmin?: number;
  arbitros?: number;
  publicidad?: number;
  corporativo?: number;
  rentas?: number;
  totalGastosGenerales?: number;
  porClave?: Record<string, number>;
}

export interface ApiUtilidadSede {
  sedeId: string;
  sedeNombre: string;
  ventasEsperadas: number;
  ventasReportadas: number;
  gastos: ApiGastosUtilidad;
  utilidadConVentaEsperada: number;
  utilidadConVentaReportada: number;
}

export interface ApiUtilidadEstimadaResponse {
  periodo: { desde: string; hasta: string };
  sedes: ApiUtilidadSede[];
  totales?: ApiUtilidadSede;
}

function bloqueFromSeccion(
  seccion: ApiVentasSeccion,
  pctMes: number,
  opts: { alumnos?: number; equipos?: number }
): BloqueEstimacion {
  const ventaMes = seccion.ventaEsperada ?? 0;
  return {
    alumnos: opts.alumnos,
    equipos: opts.equipos ?? seccion.transacciones,
    ticketPromedio: seccion.ticketPromedio ?? 0,
    ventaEsperadaMes: ventaMes,
    ventaEsperadaCorte: Math.round(ventaMes * pctMes),
  };
}

function collectPorClave(...secciones: ApiVentasSeccion[]): ReporteClaveVentas[] {
  const mapa = new Map<string, number>();
  for (const sec of secciones) {
    for (const [clave, monto] of Object.entries(sec.porClave || {})) {
      mapa.set(clave, (mapa.get(clave) || 0) + monto);
    }
  }
  return [...mapa.entries()]
    .map(([clave, reportado]) => ({
      clave,
      label: labelClaveIngreso(clave),
      reportado,
    }))
    .sort((a, b) => b.reportado - a.reportado);
}

function mapVentasPorMetodo(cuadre: ApiCuadreSede): VentasPorMetodo {
  const est = cuadre.ventasEstimadas;
  const rep = cuadre.ventasReportadas;
  const dif = cuadre.diferenciaEstimadoVsReportado;
  const ratio = cuadre.ratioReportadoSobreEstimado;
  return {
    estimado: {
      efectivo: est.efectivo,
      transferencia: est.transferencias,
      tarjeta: est.tarjetas,
      total: est.total,
    },
    reportado: {
      efectivo: rep.efectivo,
      transferencia: rep.transferencias,
      tarjeta: rep.tarjetas,
      total: rep.total,
    },
    diferencia: {
      efectivo: dif.efectivo,
      transferencia: dif.transferencias,
      tarjeta: dif.tarjetas,
      total: dif.total,
    },
    cumplimiento: ratio?.totalPct ?? null,
  };
}

function mapUtilidad(u: ApiUtilidadSede): UtilidadEstimada {
  const g = u.gastos;
  const base: UtilidadEstimada = {
    ventasEsperadas: u.ventasEsperadas,
    ventasReportadas: u.ventasReportadas,
    nominaCoaches: g.nominaCoaches ?? 0,
    nominaAdmin: g.nominaAdmin ?? 0,
    arbitros: g.arbitros ?? 0,
    publicidad: g.publicidad ?? 0,
    corporativo: g.corporativo ?? 0,
    rentas: g.rentas ?? 0,
    totalGastos: g.totalGastosGenerales ?? 0,
    utilidadEsperada: u.utilidadConVentaEsperada,
    utilidadReportada: u.utilidadConVentaReportada,
    porClaveEgresos: g.porClave,
  };
  return base;
}

function enriquecerUtilidadConGastosDetalle(
  utilidad: UtilidadEstimada,
  alumnos: number,
  numSedes: number,
  pctMes: number
): UtilidadEstimada {
  const gastosDetalle = calcularGastosEsperadosReportados({
    alumnos,
    numSedes,
    pctMes,
    porClave: utilidad.porClaveEgresos ?? {},
  });
  return aplicarGastosDetalleAUtilidad(utilidad, gastosDetalle);
}

function nombreSedeCorto(nombre: string): string {
  return nombre.replace(/^Sede\s+/i, '').replace(/^Real Betis\s+/i, '');
}

function mapColumnaSede(
  resumen: ApiVentasSedeResumen,
  cuadre: ApiCuadreSede | undefined,
  utilidad: ApiUtilidadSede | undefined,
  pctMes: number,
  numSedes: number
): ColumnaEstimacionVentas {
  const rf = resumen.resumenFinanciero;
  const pagos = rf.pagosDirectos;
  const cuadreSede = cuadre ?? {
    sedeId: resumen.sedeId,
    sedeNombre: resumen.sedeNombre,
    ventaAcumuladaEsperada: 0,
    ventasEstimadas: { efectivo: 0, transferencias: 0, tarjetas: 0, total: 0 },
    ventasReportadas: { efectivo: 0, transferencias: 0, tarjetas: 0, total: 0 },
    diferenciaEstimadoVsReportado: { efectivo: 0, transferencias: 0, tarjetas: 0, total: 0 },
  };

  const totalEsperado = rf.totalEsperado ?? 0;
  const totalIngresosReportado = rf.ventasReportadas ?? 0;
  const totalEsperadoCorte = cuadreSede.ventaAcumuladaEsperada ?? Math.round(totalEsperado * pctMes);
  const alumnos = resumen.ninos ?? 0;

  const utilidadBase: UtilidadEstimada = utilidad
    ? mapUtilidad(utilidad)
    : {
        ventasEsperadas: totalEsperadoCorte,
        ventasReportadas: totalIngresosReportado,
        nominaCoaches: 0,
        nominaAdmin: 0,
        arbitros: 0,
        publicidad: 0,
        corporativo: 0,
        rentas: 0,
        totalGastos: 0,
        utilidadEsperada: totalEsperadoCorte,
        utilidadReportada: totalIngresosReportado,
      };

  const utilidadFinal = enriquecerUtilidadConGastosDetalle(
    utilidadBase,
    alumnos,
    numSedes,
    pctMes
  );

  return {
    sedeId: resumen.sedeId,
    sedeNombre: nombreSedeCorto(resumen.sedeNombre),
    academica: bloqueFromSeccion(resumen.academia, pctMes, { alumnos: resumen.ninos }),
    torneosCompletos: bloqueFromSeccion(resumen.torneosPagoCompleto, pctMes, {
      equipos: resumen.torneosPagoCompleto.transacciones,
    }),
    torneosSemanales: bloqueFromSeccion(resumen.torneosPagoSemanal, pctMes, {
      equipos: resumen.torneosPagoSemanal.transacciones,
    }),
    otrosIngresos: bloqueFromSeccion(resumen.otrosIngresos, pctMes, {}),
    ingresosPorClave: collectPorClave(
      resumen.academia,
      resumen.torneosPagoCompleto,
      resumen.torneosPagoSemanal,
      resumen.otrosIngresos
    ),
    totalIngresosReportado,
    ventasPorMetodo: mapVentasPorMetodo(cuadreSede),
    utilidad: utilidadFinal,
    egresosDirectos: {
      renta: pagos?.renta ?? 0,
      arbitros: pagos?.arbitros ?? 0,
      nomina: pagos?.nomina ?? 0,
      total: pagos?.total ?? 0,
    },
    totalEsperado,
    totalEsperadoCorte,
    diferenciaCorte: totalIngresosReportado - totalEsperadoCorte,
  };
}

function sumarColumnasDashboard(columnas: ColumnaEstimacionVentas[]): ColumnaEstimacionVentas {
  const sumBloque = (pick: (c: ColumnaEstimacionVentas) => BloqueEstimacion): BloqueEstimacion => ({
    alumnos: columnas.reduce((s, c) => s + (pick(c).alumnos || 0), 0),
    equipos: columnas.reduce((s, c) => s + (pick(c).equipos || 0), 0),
    ticketPromedio: 0,
    ventaEsperadaMes: columnas.reduce((s, c) => s + pick(c).ventaEsperadaMes, 0),
    ventaEsperadaCorte: columnas.reduce((s, c) => s + pick(c).ventaEsperadaCorte, 0),
  });

  const mapaClaves = new Map<string, number>();
  for (const col of columnas) {
    for (const r of col.ingresosPorClave) {
      mapaClaves.set(r.clave, (mapaClaves.get(r.clave) || 0) + r.reportado);
    }
  }

  const ingresosPorClave: ReporteClaveVentas[] = [...mapaClaves.entries()]
    .map(([clave, reportado]) => ({ clave, label: labelClaveIngreso(clave), reportado }))
    .filter((r) => r.reportado > 0);

  const totalIngresosReportado = columnas.reduce((s, c) => s + c.totalIngresosReportado, 0);
  const totalEsperado = columnas.reduce((s, c) => s + c.totalEsperado, 0);
  const totalEsperadoCorte = columnas.reduce((s, c) => s + c.totalEsperadoCorte, 0);

  const sumMetodo = (
    pick: (v: VentasPorMetodo) => VentasPorMetodo['estimado']
  ): VentasPorMetodo['estimado'] => ({
    efectivo: columnas.reduce((s, c) => s + pick(c.ventasPorMetodo).efectivo, 0),
    transferencia: columnas.reduce((s, c) => s + pick(c.ventasPorMetodo).transferencia, 0),
    tarjeta: columnas.reduce((s, c) => s + pick(c.ventasPorMetodo).tarjeta, 0),
    total: columnas.reduce((s, c) => s + pick(c.ventasPorMetodo).total, 0),
  });

  const estimado = sumMetodo((v) => v.estimado);
  const reportado = sumMetodo((v) => v.reportado);

  return {
    sedeId: 'total',
    sedeNombre: 'Total',
    academica: sumBloque((c) => c.academica),
    torneosCompletos: sumBloque((c) => c.torneosCompletos),
    torneosSemanales: sumBloque((c) => c.torneosSemanales),
    otrosIngresos: sumBloque((c) => c.otrosIngresos),
    ingresosPorClave,
    totalIngresosReportado,
    ventasPorMetodo: {
      estimado,
      reportado,
      diferencia: {
        efectivo: reportado.efectivo - estimado.efectivo,
        transferencia: reportado.transferencia - estimado.transferencia,
        tarjeta: reportado.tarjeta - estimado.tarjeta,
        total: reportado.total - estimado.total,
      },
      cumplimiento: estimado.total > 0 ? (reportado.total / estimado.total) * 100 : null,
    },
    utilidad: {
      ventasEsperadas: columnas.reduce((s, c) => s + c.utilidad.ventasEsperadas, 0),
      ventasReportadas: columnas.reduce((s, c) => s + c.utilidad.ventasReportadas, 0),
      nominaCoaches: columnas.reduce((s, c) => s + c.utilidad.nominaCoaches, 0),
      nominaAdmin: columnas.reduce((s, c) => s + c.utilidad.nominaAdmin, 0),
      arbitros: columnas.reduce((s, c) => s + c.utilidad.arbitros, 0),
      publicidad: columnas.reduce((s, c) => s + c.utilidad.publicidad, 0),
      corporativo: columnas.reduce((s, c) => s + c.utilidad.corporativo, 0),
      rentas: columnas.reduce((s, c) => s + c.utilidad.rentas, 0),
      totalGastos: columnas.reduce((s, c) => s + c.utilidad.totalGastos, 0),
      utilidadEsperada: columnas.reduce((s, c) => s + c.utilidad.utilidadEsperada, 0),
      utilidadReportada: columnas.reduce((s, c) => s + c.utilidad.utilidadReportada, 0),
      gastosDetalle: columnas.every((c) => c.utilidad.gastosDetalle)
        ? sumarGastosEsperadosReportados(columnas.map((c) => c.utilidad.gastosDetalle!))
        : undefined,
    },
    egresosDirectos: {
      renta: columnas.reduce((s, c) => s + c.egresosDirectos.renta, 0),
      arbitros: columnas.reduce((s, c) => s + c.egresosDirectos.arbitros, 0),
      nomina: columnas.reduce((s, c) => s + c.egresosDirectos.nomina, 0),
      total: columnas.reduce((s, c) => s + c.egresosDirectos.total, 0),
    },
    totalEsperado,
    totalEsperadoCorte,
    diferenciaCorte: totalIngresosReportado - totalEsperadoCorte,
  };
}

export function mapDashboardToEstimacionVentas(
  resumen: ApiVentasResumenResponse,
  cuadre: ApiCuadreEfectivoResponse,
  utilidad: ApiUtilidadEstimadaResponse,
  mes: string,
  fechaCorte: string
): EstimacionVentasInforme {
  const pctMes = porcentajeMesTranscurrido(mes, fechaCorte);
  const numSedes = Math.max(1, resumen.sedes.length);
  const cuadreBySede = new Map(cuadre.sedes.map((s) => [s.sedeId, s]));
  const utilidadBySede = new Map(utilidad.sedes.map((s) => [s.sedeId, s]));

  const columnas = resumen.sedes.map((s) =>
    mapColumnaSede(s, cuadreBySede.get(s.sedeId), utilidadBySede.get(s.sedeId), pctMes, numSedes)
  );

  return {
    mes,
    fechaCorte,
    porcentajeMes: pctMes,
    columnas,
    totales: sumarColumnasDashboard(columnas),
  };
}
