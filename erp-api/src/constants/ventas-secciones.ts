/** Claves de ingreso agrupadas como en la hoja «Cuadrar efectivo y ventas esperadas». */

export const CLAVES_ACADEMIA = ['ACA', 'CUI', 'CUV', 'REG', 'UNI'] as const;

/** Torneos con pago completo / mayores (internacionales, convenciones). */
export const CLAVES_TORNEOS_PAGO_COMPLETO = ['TIN', 'INT'] as const;

/** Torneos con pago semanal / menores (liga local). */
export const CLAVES_TORNEOS_PAGO_SEMANAL = ['LIG'] as const;

export const CLAVES_TORNEOS = [
  ...CLAVES_TORNEOS_PAGO_COMPLETO,
  ...CLAVES_TORNEOS_PAGO_SEMANAL,
] as const;

/** Claves de egreso consideradas «pagos directos» en el cuadre de caja. */
export const CLAVES_PAGOS_DIRECTOS = {
  renta: ['CAN', 'INS'] as const,
  arbitros: ['ARB'] as const,
  nomina: ['ADM', 'COA', 'BON'] as const,
} as const;

export const TODAS_CLAVES_PAGOS_DIRECTOS = [
  ...CLAVES_PAGOS_DIRECTOS.renta,
  ...CLAVES_PAGOS_DIRECTOS.arbitros,
  ...CLAVES_PAGOS_DIRECTOS.nomina,
] as const;

/** Claves de egreso para la hoja «Utilidad estimada». */
export const CLAVES_GASTOS_UTILIDAD = {
  nominaCoaches: ['COA'] as const,
  nominaAdmin: ['ADM', 'BON'] as const,
  arbitros: ['ARB'] as const,
  publicidad: ['PUB'] as const,
  corporativo: ['OTR', 'PAP', 'SER', 'MAN', 'MEJ', 'TRA', 'PRE', 'REM', 'TOR', 'DEP'] as const,
  rentas: ['CAN', 'INS'] as const,
} as const;

export type TipoGastoUtilidad = keyof typeof CLAVES_GASTOS_UTILIDAD;

/** Claves de egreso corporativo (gastos generales no incluidos en pagos directos). */
export const CLAVES_EGRESOS_CORPORATIVOS = CLAVES_GASTOS_UTILIDAD.corporativo;

export function esClaveEgresoCorporativo(clave: string): boolean {
  return (CLAVES_EGRESOS_CORPORATIVOS as readonly string[]).includes(clave.toUpperCase().trim());
}

export function resolverTipoGastoUtilidad(clave: string): TipoGastoUtilidad | null {
  const normalizada = clave.toUpperCase().trim();
  for (const [tipo, claves] of Object.entries(CLAVES_GASTOS_UTILIDAD) as [TipoGastoUtilidad, readonly string[]][]) {
    if (claves.includes(normalizada)) return tipo;
  }
  return null;
}

export type SeccionVenta = 'academia' | 'torneosPagoCompleto' | 'torneosPagoSemanal' | 'otros';

const MAPA_SECCION: Record<string, SeccionVenta> = {};

for (const clave of CLAVES_ACADEMIA) MAPA_SECCION[clave] = 'academia';
for (const clave of CLAVES_TORNEOS_PAGO_COMPLETO) MAPA_SECCION[clave] = 'torneosPagoCompleto';
for (const clave of CLAVES_TORNEOS_PAGO_SEMANAL) MAPA_SECCION[clave] = 'torneosPagoSemanal';

/** Mapeo concepto legacy de Pago → clave de ingreso. */
export const CONCEPTO_PAGO_A_CLAVE: Record<string, string> = {
  MENSUALIDAD: 'ACA',
  INSCRIPCION: 'REG',
  UNIFORME: 'UNI',
  SANCION: 'SAN',
  OTRO: 'DEU',
};

export function resolverSeccionPorClave(clave?: string | null): SeccionVenta {
  if (!clave) return 'otros';
  const normalizada = clave.toUpperCase().trim();
  return MAPA_SECCION[normalizada] ?? 'otros';
}

export function resolverSeccionPorCategoria(categoria: string): SeccionVenta {
  const cat = categoria.toUpperCase();
  if (cat === 'MENSUALIDAD' || cat === 'CURSO_INTENSIVO' || cat === 'CURSO_VERANO' || cat === 'REGISTROS' || cat === 'UNIFORMES') {
    return 'academia';
  }
  if (cat === 'TORNEOS_INTERNACIONALES' || cat === 'TORNEOS_NACIONALES' || cat === 'CONVENCIONES_INTERNAS') {
    return 'torneosPagoCompleto';
  }
  if (cat === 'LIGA_LOCAL') return 'torneosPagoSemanal';
  return 'otros';
}
