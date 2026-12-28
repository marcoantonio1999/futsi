/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Gastos esperados (presupuesto/fórmulas) vs reportados (movimientos).
 */

import {
  ALUMNOS_POR_COACH,
  HORAS_ESTIMADAS_COACH_MES,
  PAGO_HORA_COACH,
  ADMINISTRATIVOS_POR_SEDE,
  SALARIO_ADMIN_MENSUAL,
  PRESUPUESTO_MANTENIMIENTO_MENSUAL_SEDE,
  PRESUPUESTO_PUBLICIDAD_MENSUAL_SEDE,
  NOMINA_CORPORATIVO_MENSUAL,
  GASTOS_CORPORATIVO_OPERATIVO_MENSUAL,
  CLAVES_GASTO_CORPORATIVO_OPERATIVO,
  CLAVE_MANTENIMIENTO,
  CLAVES_EGRESO_COACHES,
  CLAVES_EGRESO_ADMIN,
  CLAVES_EGRESO_PUBLICIDAD,
  CLAVES_EGRESO_ARBITROS,
  CLAVES_EGRESO_RENTA,
} from '../constants/estimacionVentas';
import { GastosEsperadosReportados, LineaGastoEsperadoReportado, UtilidadEstimada } from '../types';

function prorratear(montoMensual: number, pctMes: number): number {
  return Math.round(montoMensual * pctMes);
}

function prorratearCorporativo(montoMensual: number, numSedes: number, pctMes: number): number {
  const sedes = Math.max(1, numSedes);
  return Math.round((montoMensual / sedes) * pctMes);
}

function linea(esperado: number, reportado: number): LineaGastoEsperadoReportado {
  return {
    esperado,
    reportado,
    diferencia: reportado - esperado,
  };
}

function getMapa(
  porClave?: Map<string, number> | Record<string, number>
): Map<string, number> {
  if (!porClave) return new Map();
  if (porClave instanceof Map) return porClave;
  return new Map(Object.entries(porClave).map(([k, v]) => [k.toUpperCase(), v]));
}

function sumaClaves(mapa: Map<string, number>, claves: readonly string[]): number {
  return claves.reduce((s, c) => s + (mapa.get(c.toUpperCase()) || 0), 0);
}

export function calcularGastosEsperadosReportados(params: {
  alumnos: number;
  numSedes: number;
  pctMes: number;
  porClave?: Map<string, number> | Record<string, number>;
}): GastosEsperadosReportados {
  const { alumnos, numSedes, pctMes, porClave } = params;
  const mapa = getMapa(porClave);

  const coachesEsperados = alumnos > 0 ? Math.max(1, Math.ceil(alumnos / ALUMNOS_POR_COACH)) : 0;
  const nominaCoachesEsperada = prorratear(
    coachesEsperados * HORAS_ESTIMADAS_COACH_MES * PAGO_HORA_COACH,
    pctMes
  );
  const nominaCoachesReportada = sumaClaves(mapa, CLAVES_EGRESO_COACHES);

  const administrativosEsperados = ADMINISTRATIVOS_POR_SEDE;
  const nominaAdminEsperada = prorratear(
    administrativosEsperados * SALARIO_ADMIN_MENSUAL,
    pctMes
  );
  const nominaAdminReportada = sumaClaves(mapa, CLAVES_EGRESO_ADMIN);

  const mantenimientoEsperado = prorratear(PRESUPUESTO_MANTENIMIENTO_MENSUAL_SEDE, pctMes);
  const mantenimientoReportado = mapa.get(CLAVE_MANTENIMIENTO) || 0;

  const publicidadEsperada = prorratear(PRESUPUESTO_PUBLICIDAD_MENSUAL_SEDE, pctMes);
  const publicidadReportada = sumaClaves(mapa, CLAVES_EGRESO_PUBLICIDAD);

  const nominaCorpEsperada = prorratearCorporativo(NOMINA_CORPORATIVO_MENSUAL, numSedes, pctMes);
  const nominaCorpReportada = 0;

  const gastosCorpEsperados = prorratearCorporativo(
    GASTOS_CORPORATIVO_OPERATIVO_MENSUAL,
    numSedes,
    pctMes
  );
  const gastosCorpReportados = sumaClaves(mapa, CLAVES_GASTO_CORPORATIVO_OPERATIVO);

  const arbitrosEsperados = 0;
  const arbitrosReportados = sumaClaves(mapa, CLAVES_EGRESO_ARBITROS);

  const rentasEsperadas = 0;
  const rentasReportadas = sumaClaves(mapa, CLAVES_EGRESO_RENTA);

  const totalEsperado =
    nominaCoachesEsperada +
    nominaAdminEsperada +
    mantenimientoEsperado +
    publicidadEsperada +
    nominaCorpEsperada +
    gastosCorpEsperados +
    arbitrosEsperados +
    rentasEsperadas;

  const totalReportado =
    nominaCoachesReportada +
    nominaAdminReportada +
    mantenimientoReportado +
    publicidadReportada +
    nominaCorpReportada +
    gastosCorpReportados +
    arbitrosReportados +
    rentasReportadas;

  return {
    coachesEsperados,
    horasEstimadasCoach: HORAS_ESTIMADAS_COACH_MES,
    pagoHoraCoach: PAGO_HORA_COACH,
    nominaCoaches: linea(nominaCoachesEsperada, nominaCoachesReportada),
    administrativosEsperados,
    nominaAdmin: linea(nominaAdminEsperada, nominaAdminReportada),
    mantenimiento: linea(mantenimientoEsperado, mantenimientoReportado),
    publicidad: linea(publicidadEsperada, publicidadReportada),
    nominaCorporativo: linea(nominaCorpEsperada, nominaCorpReportada),
    gastosCorporativos: linea(gastosCorpEsperados, gastosCorpReportados),
    arbitros: linea(arbitrosEsperados, arbitrosReportados),
    rentas: linea(rentasEsperadas, rentasReportadas),
    total: linea(totalEsperado, totalReportado),
  };
}

export function sumarGastosEsperadosReportados(
  items: GastosEsperadosReportados[]
): GastosEsperadosReportados {
  const sumLinea = (pick: (g: GastosEsperadosReportados) => LineaGastoEsperadoReportado) => {
    const esperado = items.reduce((s, g) => s + pick(g).esperado, 0);
    const reportado = items.reduce((s, g) => s + pick(g).reportado, 0);
    return linea(esperado, reportado);
  };

  return {
    coachesEsperados: items.reduce((s, g) => s + g.coachesEsperados, 0),
    horasEstimadasCoach: HORAS_ESTIMADAS_COACH_MES,
    pagoHoraCoach: PAGO_HORA_COACH,
    administrativosEsperados: items.reduce((s, g) => s + g.administrativosEsperados, 0),
    nominaCoaches: sumLinea((g) => g.nominaCoaches),
    nominaAdmin: sumLinea((g) => g.nominaAdmin),
    mantenimiento: sumLinea((g) => g.mantenimiento),
    publicidad: sumLinea((g) => g.publicidad),
    nominaCorporativo: sumLinea((g) => g.nominaCorporativo),
    gastosCorporativos: sumLinea((g) => g.gastosCorporativos),
    arbitros: sumLinea((g) => g.arbitros),
    rentas: sumLinea((g) => g.rentas),
    total: sumLinea((g) => g.total),
  };
}

export function aplicarGastosDetalleAUtilidad(
  utilidad: UtilidadEstimada,
  gastosDetalle: GastosEsperadosReportados
): UtilidadEstimada {
  return {
    ...utilidad,
    gastosDetalle,
    nominaCoaches: gastosDetalle.nominaCoaches.reportado,
    nominaAdmin: gastosDetalle.nominaAdmin.reportado,
    arbitros: gastosDetalle.arbitros.reportado,
    publicidad: gastosDetalle.publicidad.reportado,
    corporativo:
      gastosDetalle.nominaCorporativo.reportado + gastosDetalle.gastosCorporativos.reportado,
    rentas: gastosDetalle.rentas.reportado,
    totalGastos: gastosDetalle.total.reportado,
    utilidadEsperada: utilidad.ventasEsperadas - gastosDetalle.total.esperado,
    utilidadReportada: utilidad.ventasReportadas - gastosDetalle.total.reportado,
  };
}
