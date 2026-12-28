/** Categorías de clave de ingreso relacionadas con torneos. */
export const CATEGORIAS_CLAVE_INGRESO_TORNEO = [
  'TORNEOS_INTERNACIONALES',
  'TORNEOS_NACIONALES',
  'CONVENCIONES_INTERNAS',
  'LIGA_LOCAL',
] as const;

export type CategoriaClaveIngresoTorneo = (typeof CATEGORIAS_CLAVE_INGRESO_TORNEO)[number];

export function esCategoriaClaveIngresoTorneo(categoria: string): categoria is CategoriaClaveIngresoTorneo {
  return (CATEGORIAS_CLAVE_INGRESO_TORNEO as readonly string[]).includes(categoria);
}
