/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Agrupación de claves oficiales para la matriz de ventas esperadas.
 */

import {
  CLAVES_INGRESO,
  CLAVES_EGRESO_CORPORATIVO_IDS,
  getClaveIngreso,
  getClaveEgresoCualquiera,
} from '../constants/pagos';

export const CLAVES_ACADEMIA = ['ACA'] as const;

export const CLAVES_TORNEOS_COMPLETOS = ['TIN', 'REG', 'CUV'] as const;

export const CLAVES_TORNEOS_SEMANALES = ['LIG', 'INT'] as const;

export const CLAVES_OTROS_INGRESOS = [
  'UNI',
  'CUI',
  'FIE',
  'REN',
  'ARB',
  'ANT',
  'DEP',
  'HR',
  'SAN',
  'DEU',
  'PER',
] as const;

export const CLAVES_EGRESO_RENTA = ['CAN', 'INS'] as const;

export const CLAVES_EGRESO_ARBITROS = ['ARB'] as const;

export const CLAVES_EGRESO_NOMINA = ['ADM', 'COA', 'BON'] as const;

export const CLAVES_EGRESO_COACHES = ['COA'] as const;

export const CLAVES_EGRESO_ADMIN = ['ADM', 'BON'] as const;

export const CLAVES_EGRESO_PUBLICIDAD = ['PUB'] as const;

export const CLAVES_EGRESO_CORPORATIVO_LISTA = [...CLAVES_EGRESO_CORPORATIVO_IDS];

/** Gastos corporativos mensuales prorrateados entre sedes (MXN). */
export const GASTO_CORPORATIVO_MENSUAL = 140_000;

export const GASTO_PUBLICIDAD_MENSUAL = 20_000;

/** Nómina coaches: # niños ÷ 20 = coaches esperados; coaches × horas × pago/hora. */
export const ALUMNOS_POR_COACH = 20;

export const HORAS_ESTIMADAS_COACH_MES = 80;

export const PAGO_HORA_COACH = 150;

/** Administrativos requeridos por sede × salario mensual. */
export const ADMINISTRATIVOS_POR_SEDE = 2;

export const SALARIO_ADMIN_MENSUAL = 12_000;

/** Presupuesto mensual de mantenimiento por sede (clave MAN). */
export const PRESUPUESTO_MANTENIMIENTO_MENSUAL_SEDE = 4_500;

/** Presupuesto mensual de publicidad por sede (clave PUB). */
export const PRESUPUESTO_PUBLICIDAD_MENSUAL_SEDE = 3_500;

/** Nómina corporativa central (no incluye personal de sede). */
export const NOMINA_CORPORATIVO_MENSUAL = 95_000;

/** Gastos corporativos operativos (sin lonas/premiaciones PRE ni publicidad PUB). */
export const GASTOS_CORPORATIVO_OPERATIVO_MENSUAL = 45_000;

/** Claves de egreso corporativo operativo (excluye PRE lonas/premiaciones). */
export const CLAVES_GASTO_CORPORATIVO_OPERATIVO = [
  'OTR',
  'PAP',
  'SER',
  'MEJ',
  'TRA',
  'REM',
  'TOR',
  'DEP',
] as const;

export const CLAVE_MANTENIMIENTO = 'MAN' as const;

/** Reparto estimado por método de pago cuando no hay histórico. */
export const REPARTO_METODO_DEFAULT = {
  efectivo: 0.65,
  transferencia: 0.25,
  tarjeta: 0.1,
} as const;

export function ticketPromedioClaves(claves: readonly string[]): number {
  const montos = claves
    .map((c) => getClaveIngreso(c)?.montoSugerido)
    .filter((m): m is number => m !== undefined && m > 0);
  if (montos.length === 0) return 0;
  return Math.round(montos.reduce((a, b) => a + b, 0) / montos.length);
}

export function labelClaveIngreso(clave: string): string {
  return getClaveIngreso(clave)?.label ?? clave;
}

export function labelClaveEgreso(clave: string): string {
  return getClaveEgresoCualquiera(clave)?.label ?? clave;
}

export const TODAS_CLAVES_REPORTE = [
  ...CLAVES_ACADEMIA,
  ...CLAVES_TORNEOS_COMPLETOS,
  ...CLAVES_TORNEOS_SEMANALES,
  ...CLAVES_OTROS_INGRESOS,
] as const;
