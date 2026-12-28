/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Sede,
  Grupo,
  Jugador,
  RegistroFinanciero,
  MovimientoAlumno,
  EstimacionVentasInforme,
  ColumnaEstimacionVentas,
  BloqueEstimacion,
  ReporteClaveVentas,
  VentasPorMetodo,
  UtilidadEstimada,
  MetodoPago,
} from '../types';
import { inferTarifaMensual } from '../constants/pagos';
import {
  calcularGastosEsperadosReportados,
  aplicarGastosDetalleAUtilidad,
  sumarGastosEsperadosReportados,
} from './gastosEsperadosReportados';
import {
  CLAVES_ACADEMIA,
  CLAVES_TORNEOS_COMPLETOS,
  CLAVES_TORNEOS_SEMANALES,
  CLAVES_OTROS_INGRESOS,
  CLAVES_EGRESO_RENTA,
  CLAVES_EGRESO_ARBITROS,
  CLAVES_EGRESO_NOMINA,
  CLAVES_EGRESO_COACHES,
  CLAVES_EGRESO_ADMIN,
  CLAVES_EGRESO_PUBLICIDAD,
  REPARTO_METODO_DEFAULT,
  TODAS_CLAVES_REPORTE,
  ticketPromedioClaves,
  labelClaveIngreso,
} from '../constants/estimacionVentas';
import { mesToDateRange } from '../api/mappers';

const ESTATUS_INACTIVOS = new Set(['PAUSA_AUTORIZADA', 'BAJA', 'INACTIVO']);

export function porcentajeMesTranscurrido(mes: string, fechaCorte: string): number {
  const { fechaDesde, fechaHasta } = mesToDateRange(mes);
  const inicio = new Date(fechaDesde + 'T12:00:00');
  const fin = new Date(fechaHasta + 'T12:00:00');
  const corte = new Date(fechaCorte + 'T12:00:00');
  const diasMes = fin.getDate();
  const diaCorte = Math.min(Math.max(corte.getDate(), 1), diasMes);
  if (corte < inicio) return 0;
  if (corte > fin) return 1;
  return diaCorte / diasMes;
}

function alumnosActivosPorSede(
  sedeId: string,
  grupos: Grupo[],
  jugadores: Jugador[]
): { count: number; ticketPromedio: number } {
  const gruposSede = grupos.filter((g) => g.sedeId === sedeId);
  const grupoIds = new Set(gruposSede.map((g) => g.id));
  const alumnos = jugadores.filter(
    (j) => grupoIds.has(j.grupoId) && !ESTATUS_INACTIVOS.has(j.estatusPago || '')
  );

  if (alumnos.length === 0) return { count: 0, ticketPromedio: 0 };

  let sumaTarifas = 0;
  for (const j of alumnos) {
    const grupo = gruposSede.find((g) => g.id === j.grupoId);
    sumaTarifas += inferTarifaMensual(grupo?.categoria || grupo?.nombre || '');
  }

  return {
    count: alumnos.length,
    ticketPromedio: Math.round(sumaTarifas / alumnos.length),
  };
}

function bloqueEstimacion(unidades: number, ticket: number, pctMes: number): BloqueEstimacion {
  const ventaMes = Math.round(unidades * ticket);
  const ventaCorte = Math.round(ventaMes * pctMes);
  return {
    alumnos: unidades,
    ticketPromedio: ticket,
    ventaEsperadaMes: ventaMes,
    ventaEsperadaCorte: ventaCorte,
  };
}

function bloqueTorneos(
  equipos: number,
  ticket: number,
  pctMes: number,
  factorSemanal = 1
): BloqueEstimacion {
  const ventaMes = Math.round(equipos * ticket * factorSemanal);
  const ventaCorte = Math.round(ventaMes * pctMes);
  return {
    equipos,
    ticketPromedio: ticket,
    ventaEsperadaMes: ventaMes,
    ventaEsperadaCorte: ventaCorte,
  };
}

function sumaPorClaves(mapa: Map<string, number>, claves: readonly string[]): number {
  return claves.reduce((sum, c) => sum + (mapa.get(c) || 0), 0);
}

function construirMapaIngresos(
  sedeId: string,
  mes: string,
  ingresos: RegistroFinanciero[],
  movimientos: MovimientoAlumno[],
  grupos: Grupo[]
): Map<string, number> {
  const mapa = new Map<string, number>();
  const grupoSede = new Map(grupos.map((g) => [g.id, g.sedeId]));

  for (const r of ingresos) {
    if (r.sedeId !== sedeId || !r.fecha.startsWith(mes)) continue;
    const clave = r.clave || 'OTR';
    mapa.set(clave, (mapa.get(clave) || 0) + r.monto);
  }

  for (const m of movimientos) {
    if (!m.fecha.startsWith(mes) || m.tipo !== 'pago') continue;
    const sedeGrupo = grupoSede.get(m.grupoId);
    if (sedeGrupo !== sedeId) continue;
    mapa.set('ACA', (mapa.get('ACA') || 0) + m.monto);
  }

  return mapa;
}

function construirMapaEgresos(
  sedeId: string,
  mes: string,
  egresos: RegistroFinanciero[]
): Map<string, number> {
  const mapa = new Map<string, number>();
  for (const r of egresos) {
    if (r.sedeId !== sedeId || !r.fecha.startsWith(mes)) continue;
    const clave = (r.clave || 'OTR').toUpperCase();
    mapa.set(clave, (mapa.get(clave) || 0) + r.monto);
  }
  return mapa;
}

function acumularPorMetodo(
  monto: number,
  metodo: MetodoPago | undefined,
  bucket: { efectivo: number; transferencia: number; tarjeta: number }
): void {
  const m = metodo || 'EFECTIVO';
  if (m === 'TRANSFERENCIA') bucket.transferencia += monto;
  else if (m === 'TARJETA') bucket.tarjeta += monto;
  else bucket.efectivo += monto;
}

function construirVentasPorMetodo(
  sedeId: string,
  mes: string,
  ingresos: RegistroFinanciero[],
  movimientos: MovimientoAlumno[],
  grupos: Grupo[],
  totalEsperadoCorte: number
): VentasPorMetodo {
  const reportado = { efectivo: 0, transferencia: 0, tarjeta: 0, total: 0 };
  const grupoSede = new Map(grupos.map((g) => [g.id, g.sedeId]));

  for (const r of ingresos) {
    if (r.sedeId !== sedeId || !r.fecha.startsWith(mes)) continue;
    acumularPorMetodo(r.monto, r.metodoPago, reportado);
  }

  for (const m of movimientos) {
    if (!m.fecha.startsWith(mes) || m.tipo !== 'pago') continue;
    if (grupoSede.get(m.grupoId) !== sedeId) continue;
    acumularPorMetodo(m.monto, 'EFECTIVO', reportado);
  }

  reportado.total = reportado.efectivo + reportado.transferencia + reportado.tarjeta;

  const reparto =
    reportado.total > 0
      ? {
          efectivo: reportado.efectivo / reportado.total,
          transferencia: reportado.transferencia / reportado.total,
          tarjeta: reportado.tarjeta / reportado.total,
        }
      : REPARTO_METODO_DEFAULT;

  const estimado = {
    efectivo: Math.round(totalEsperadoCorte * reparto.efectivo),
    transferencia: Math.round(totalEsperadoCorte * reparto.transferencia),
    tarjeta: Math.round(totalEsperadoCorte * reparto.tarjeta),
    total: totalEsperadoCorte,
  };

  const diferencia = {
    efectivo: reportado.efectivo - estimado.efectivo,
    transferencia: reportado.transferencia - estimado.transferencia,
    tarjeta: reportado.tarjeta - estimado.tarjeta,
    total: reportado.total - estimado.total,
  };

  return {
    estimado,
    reportado,
    diferencia,
    cumplimiento: estimado.total > 0 ? reportado.total / estimado.total : null,
  };
}

function construirUtilidad(
  mapaEgresos: Map<string, number>,
  ventasEsperadas: number,
  ventasReportadas: number,
  alumnos: number,
  numSedes: number,
  pctMes: number
): UtilidadEstimada {
  const porClaveObj = Object.fromEntries(mapaEgresos);
  const gastosDetalle = calcularGastosEsperadosReportados({
    alumnos,
    numSedes,
    pctMes,
    porClave: mapaEgresos,
  });
  const base: UtilidadEstimada = {
    ventasEsperadas,
    ventasReportadas,
    nominaCoaches: 0,
    nominaAdmin: 0,
    arbitros: 0,
    publicidad: 0,
    corporativo: 0,
    rentas: 0,
    totalGastos: 0,
    utilidadEsperada: 0,
    utilidadReportada: 0,
    porClaveEgresos: porClaveObj,
  };
  return aplicarGastosDetalleAUtilidad(base, gastosDetalle);
}

function sumarVentasPorMetodo(items: VentasPorMetodo[]): VentasPorMetodo {
  const sum = (pick: (v: VentasPorMetodo) => VentasPorMetodo['estimado']) => ({
    efectivo: items.reduce((s, v) => s + pick(v).efectivo, 0),
    transferencia: items.reduce((s, v) => s + pick(v).transferencia, 0),
    tarjeta: items.reduce((s, v) => s + pick(v).tarjeta, 0),
    total: items.reduce((s, v) => s + pick(v).total, 0),
  });
  const estimado = sum((v) => v.estimado);
  const reportado = sum((v) => v.reportado);
  const diferencia = sum((v) => v.diferencia);
  return {
    estimado,
    reportado,
    diferencia,
    cumplimiento: estimado.total > 0 ? reportado.total / estimado.total : null,
  };
}

function sumarUtilidad(items: UtilidadEstimada[]): UtilidadEstimada {
  const ventasEsperadas = items.reduce((s, u) => s + u.ventasEsperadas, 0);
  const ventasReportadas = items.reduce((s, u) => s + u.ventasReportadas, 0);
  const base: UtilidadEstimada = {
    ventasEsperadas,
    ventasReportadas,
    nominaCoaches: 0,
    nominaAdmin: 0,
    arbitros: 0,
    publicidad: 0,
    corporativo: 0,
    rentas: 0,
    totalGastos: 0,
    utilidadEsperada: 0,
    utilidadReportada: 0,
  };
  const detalles = items.map((u) => u.gastosDetalle).filter(Boolean);
  if (detalles.length === items.length && detalles.length > 0) {
    return aplicarGastosDetalleAUtilidad(
      base,
      sumarGastosEsperadosReportados(detalles as NonNullable<UtilidadEstimada['gastosDetalle']>[])
    );
  }
  const sum = (pick: (u: UtilidadEstimada) => number) =>
    items.reduce((s, u) => s + pick(u), 0);
  const totalGastos = sum((u) => u.totalGastos);
  return {
    ...base,
    nominaCoaches: sum((u) => u.nominaCoaches),
    nominaAdmin: sum((u) => u.nominaAdmin),
    arbitros: sum((u) => u.arbitros),
    publicidad: sum((u) => u.publicidad),
    corporativo: sum((u) => u.corporativo),
    rentas: sum((u) => u.rentas),
    totalGastos,
    utilidadEsperada: ventasEsperadas - totalGastos,
    utilidadReportada: ventasReportadas - totalGastos,
  };
}

function calcularColumnaSede(
  sede: Sede,
  grupos: Grupo[],
  jugadores: Jugador[],
  ingresos: RegistroFinanciero[],
  egresos: RegistroFinanciero[],
  movimientos: MovimientoAlumno[],
  mes: string,
  pctMes: number,
  numSedes: number
): ColumnaEstimacionVentas {
  const gruposSede = grupos.filter((g) => g.sedeId === sede.id);
  const { count: alumnos, ticketPromedio: ticketAcademia } = alumnosActivosPorSede(
    sede.id,
    grupos,
    jugadores
  );
  const equipos = gruposSede.length;

  const academica = bloqueEstimacion(alumnos, ticketAcademia, pctMes);
  const torneosCompletos = bloqueTorneos(
    equipos,
    ticketPromedioClaves(CLAVES_TORNEOS_COMPLETOS),
    pctMes
  );
  const torneosSemanales = bloqueTorneos(
    equipos,
    ticketPromedioClaves(CLAVES_TORNEOS_SEMANALES),
    pctMes,
    0.25
  );
  const otrosIngresos = bloqueTorneos(
    Math.max(1, Math.round(alumnos * 0.15)),
    ticketPromedioClaves(CLAVES_OTROS_INGRESOS.slice(0, 4)),
    pctMes,
    0.5
  );

  const mapaIngresos = construirMapaIngresos(sede.id, mes, ingresos, movimientos, grupos);
  const mapaEgresos = construirMapaEgresos(sede.id, mes, egresos);

  const ingresosPorClave: ReporteClaveVentas[] = TODAS_CLAVES_REPORTE.map((clave) => ({
    clave,
    label: labelClaveIngreso(clave),
    reportado: mapaIngresos.get(clave) || 0,
  })).filter((r) => r.reportado > 0 || CLAVES_ACADEMIA.includes(r.clave as 'ACA'));

  const totalIngresosReportado = [...mapaIngresos.values()].reduce((a, b) => a + b, 0);

  const egresosDirectos = {
    renta: sumaPorClaves(mapaEgresos, CLAVES_EGRESO_RENTA),
    arbitros: sumaPorClaves(mapaEgresos, CLAVES_EGRESO_ARBITROS),
    nomina: sumaPorClaves(mapaEgresos, CLAVES_EGRESO_NOMINA),
    total: 0,
  };
  egresosDirectos.total =
    egresosDirectos.renta + egresosDirectos.arbitros + egresosDirectos.nomina;

  const totalEsperado =
    academica.ventaEsperadaMes +
    torneosCompletos.ventaEsperadaMes +
    torneosSemanales.ventaEsperadaMes +
    otrosIngresos.ventaEsperadaMes;

  const totalEsperadoCorte =
    academica.ventaEsperadaCorte +
    torneosCompletos.ventaEsperadaCorte +
    torneosSemanales.ventaEsperadaCorte +
    otrosIngresos.ventaEsperadaCorte;

  const ventasPorMetodo = construirVentasPorMetodo(
    sede.id,
    mes,
    ingresos,
    movimientos,
    grupos,
    totalEsperadoCorte
  );

  const utilidad = construirUtilidad(
    mapaEgresos,
    totalEsperadoCorte,
    totalIngresosReportado,
    alumnos,
    numSedes,
    pctMes
  );

  return {
    sedeId: sede.id,
    sedeNombre: sede.nombre.replace(/^Sede\s+/i, '').replace(/^Real Betis\s+/i, ''),
    academica,
    torneosCompletos,
    torneosSemanales,
    otrosIngresos,
    ingresosPorClave,
    totalIngresosReportado,
    ventasPorMetodo,
    utilidad,
    egresosDirectos,
    totalEsperado,
    totalEsperadoCorte,
    diferenciaCorte: totalIngresosReportado - totalEsperadoCorte,
  };
}

function sumarColumnas(columnas: ColumnaEstimacionVentas[]): ColumnaEstimacionVentas {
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

  const ingresosPorClave: ReporteClaveVentas[] = TODAS_CLAVES_REPORTE.map((clave) => ({
    clave,
    label: labelClaveIngreso(clave),
    reportado: mapaClaves.get(clave) || 0,
  })).filter((r) => r.reportado > 0);

  const totalIngresosReportado = columnas.reduce((s, c) => s + c.totalIngresosReportado, 0);
  const totalEsperado = columnas.reduce((s, c) => s + c.totalEsperado, 0);
  const totalEsperadoCorte = columnas.reduce((s, c) => s + c.totalEsperadoCorte, 0);

  return {
    sedeId: 'total',
    sedeNombre: 'Total',
    academica: sumBloque((c) => c.academica),
    torneosCompletos: sumBloque((c) => c.torneosCompletos),
    torneosSemanales: sumBloque((c) => c.torneosSemanales),
    otrosIngresos: sumBloque((c) => c.otrosIngresos),
    ingresosPorClave,
    totalIngresosReportado,
    ventasPorMetodo: sumarVentasPorMetodo(columnas.map((c) => c.ventasPorMetodo)),
    utilidad: sumarUtilidad(columnas.map((c) => c.utilidad)),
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

export function calcularEstimacionVentas(params: {
  mes: string;
  fechaCorte: string;
  sedes: Sede[];
  grupos: Grupo[];
  jugadores: Jugador[];
  ingresos: RegistroFinanciero[];
  egresos: RegistroFinanciero[];
  movimientos: MovimientoAlumno[];
}): EstimacionVentasInforme {
  const pctMes = porcentajeMesTranscurrido(params.mes, params.fechaCorte);
  const numSedes = params.sedes.length || 1;
  const columnas = params.sedes.map((sede) =>
    calcularColumnaSede(
      sede,
      params.grupos,
      params.jugadores,
      params.ingresos,
      params.egresos,
      params.movimientos,
      params.mes,
      pctMes,
      numSedes
    )
  );

  return {
    mes: params.mes,
    fechaCorte: params.fechaCorte,
    porcentajeMes: pctMes,
    columnas,
    totales: sumarColumnas(columnas),
  };
}

export function formatPorcentaje(valor: number): string {
  return `${Math.round(valor * 100)}%`;
}

export function formatMesEs(mes: string): string {
  const [y, m] = mes.split('-');
  const meses = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
  ];
  return `${meses[Number(m) - 1] || mes} ${y}`;
}

export function formatDiaCorte(fecha: string): string {
  const parts = fecha.split('-');
  if (parts.length !== 3) return fecha;
  const meses = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
  return `${parts[2]} ${meses[Number(parts[1]) - 1] || ''}`;
}
