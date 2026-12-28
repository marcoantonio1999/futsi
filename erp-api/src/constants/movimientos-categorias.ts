/** Categorías de ingreso (hoja de control financiero) */
export const CATEGORIAS_INGRESO = [
  'MENSUALIDAD',
  'LIGA_LOCAL',
  'UNIFORMES',
  'CURSO_INTENSIVO',
  'CURSO_VERANO',
  'FIESTAS',
  'BECAS',
  'TORNEOS_INTERNACIONALES',
  'TORNEOS_NACIONALES',
  'CONVENCIONES_INTERNAS',
  'RENTA_CANCHA',
  'PAGO_ARBITRAJES',
  'ANTICIPO_ARBITRAJE',
  'PAGO_ADEUDO',
  'PERMISOS',
  'ASISTENCIA_ARBITRAJE',
  'ROPA_SELECCION',
  'PREMIOS',
  'ARTICULOS_DEPORTIVOS',
  'PAGO_HORARIO',
  'MANTENIMIENTO',
  'REGISTROS',
  'CREDENCIALES',
  'SANCIONADOS',
  'APORTE_DUENO',
  'OTRO_INGRESO',
] as const;

/** Categorías de egreso */
export const CATEGORIAS_EGRESO = [
  'NOMINA_ADMINISTRATIVA',
  'BONOS_ADMINISTRATIVOS',
  'NOMINA_COACHES',
  'SERVICIO_ARBITRAJE',
  'RENTA_CANCHAS',
  'TORNEOS_COPAS_EXTERNAS',
  'TRASLADOS',
  'ARTICULOS_DEPORTIVOS_EGRESO',
  'MANTENIMIENTO_LIMPIEZA',
  'BECAS_EGRESO',
  'INSUMOS_OFICINA_MEDICA',
  'PAPELERIA',
  'MANTENIMIENTO_EGRESO',
  'PUBLICIDAD',
  'NUTRICION',
  'SERVICIOS_PUBLICOS',
  'RENTA_INSTALACIONES',
  'MEJORAS',
  'GASTOS_NO_SEGMENTADOS',
  'PREMIACIONES',
  'REEMBOLSO',
  'OTRO_EGRESO',
] as const;

export type CategoriaIngreso = (typeof CATEGORIAS_INGRESO)[number];
export type CategoriaEgreso = (typeof CATEGORIAS_EGRESO)[number];

export const TIPOS_MOVIMIENTO = [
  'ingreso',
  'egreso',
  'descuento',
  'pago',
  'mensualidad',
  'inscripcion',
  'nomina',
  'gasto',
  'aportacion',
  'retiro',
  'otro',
] as const;

export type TipoMovimientoFrontend = (typeof TIPOS_MOVIMIENTO)[number];

export const CATEGORIAS_POR_TIPO: Record<string, readonly string[]> = {
  ingreso: CATEGORIAS_INGRESO,
  egreso: CATEGORIAS_EGRESO,
  pago: CATEGORIAS_INGRESO,
  mensualidad: ['MENSUALIDAD'],
  inscripcion: ['REGISTROS'],
  descuento: ['BECAS', 'OTRO_INGRESO'],
  nomina: ['NOMINA_ADMINISTRATIVA', 'NOMINA_COACHES', 'BONOS_ADMINISTRATIVOS'],
  gasto: CATEGORIAS_EGRESO,
  aportacion: ['APORTE_DUENO', 'OTRO_INGRESO'],
  retiro: ['OTRO_EGRESO'],
  otro: [...CATEGORIAS_INGRESO, ...CATEGORIAS_EGRESO],
};

export function esCategoriaValida(tipo: string, categoria: string): boolean {
  const permitidas = CATEGORIAS_POR_TIPO[tipo];
  if (!permitidas) return true;
  return permitidas.includes(categoria);
}

export function mapTipoFrontendToPrisma(tipo: TipoMovimientoFrontend): string {
  const map: Record<TipoMovimientoFrontend, string> = {
    ingreso: 'INGRESO',
    egreso: 'EGRESO',
    descuento: 'DESCUENTO',
    pago: 'INGRESO',
    mensualidad: 'INGRESO',
    inscripcion: 'INGRESO',
    nomina: 'NOMINA',
    gasto: 'GASTO',
    aportacion: 'APORTACION',
    retiro: 'RETIRO',
    otro: 'INGRESO',
  };
  return map[tipo];
}

export function inferirCategoria(
  tipo: TipoMovimientoFrontend,
  concepto: string,
  categoria?: string,
  categoriaDesdeClave?: string
): string {
  if (categoria) return categoria;
  if (categoriaDesdeClave) return categoriaDesdeClave;

  if (tipo === 'mensualidad') return 'MENSUALIDAD';
  if (tipo === 'inscripcion') return 'REGISTROS';
  if (tipo === 'descuento') return 'BECAS';
  if (tipo === 'nomina') return 'NOMINA_ADMINISTRATIVA';
  if (tipo === 'aportacion') return 'APORTE_DUENO';
  if (tipo === 'retiro') return 'OTRO_EGRESO';
  if (tipo === 'egreso' || tipo === 'gasto') return 'OTRO_EGRESO';

  const normalizado = concepto.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
  const todas = [...CATEGORIAS_INGRESO, ...CATEGORIAS_EGRESO];
  const match = todas.find((c) => normalizado.includes(c.replace(/_/g, ' ').slice(0, 8)));
  return match ?? 'OTRO_INGRESO';
}
