/**
 * Clasificaciones globales de conceptos de ingreso.
 * El respaldo por clave cubre el catálogo antes de que responda la API.
 */

export const ORDEN_CLASIFICACIONES = [
  'Mensualidad',
  'Artículos deportivos',
  'Uniformes',
  'Liga y torneos',
  'Cursos',
  'Canchas y horarios',
  'Arbitraje',
  'Eventos',
  'Otros ingresos',
] as const;

const CLAVES_POR_CLASIFICACION: Record<string, readonly string[]> = {
  Mensualidad: [
    'ACA',
    '1DIA',
    '2DH',
    '3DIAS',
    '4DIAS',
    'MEN1D',
    'MEN3D',
    'MEN4D',
    'MENBAN',
    'MENC21',
    'MENEFE',
    'MENHER',
    'MENSOC1D',
    'MENSOC21',
    'MENSOCBAN',
    'MENSOCEFE',
    'MENSOCHER',
    'DSE',
  ],
  'Artículos deportivos': ['DEP'],
  Uniformes: ['UNI'],
  'Liga y torneos': ['LIG', 'TIN', 'INT', 'CONV', 'REG', 'SAN', 'PER'],
  Cursos: ['CUI', 'CUV', 'CUVD'],
  'Canchas y horarios': ['REN', 'HR'],
  Arbitraje: ['ARB', 'ANT'],
  Eventos: ['FIE'],
  'Otros ingresos': ['DEU', 'APO', 'HID'],
};

const POR_CLAVE: Record<string, string> = {};
for (const [nombre, claves] of Object.entries(CLAVES_POR_CLASIFICACION)) {
  for (const clave of claves) POR_CLAVE[clave] = nombre;
}

export function clasificacionEstatica(clave?: string | null): string {
  if (!clave) return 'Otros ingresos';
  return POR_CLAVE[clave.trim().toUpperCase()] ?? 'Otros ingresos';
}

export function ordenClasificacion(nombre: string): number {
  const i = ORDEN_CLASIFICACIONES.indexOf(nombre as (typeof ORDEN_CLASIFICACIONES)[number]);
  if (i >= 0) return i;
  return 500;
}

/** Categoría financiera que se guarda al crear un concepto dentro de la clasificación. */
export function categoriaPorClasificacion(nombre: string): string {
  switch (nombre) {
    case 'Mensualidad':
      return 'MENSUALIDAD';
    case 'Artículos deportivos':
      return 'ARTICULOS_DEPORTIVOS';
    case 'Uniformes':
      return 'UNIFORMES';
    case 'Liga y torneos':
      return 'LIGA_LOCAL';
    case 'Cursos':
      return 'CURSO_VERANO';
    case 'Canchas y horarios':
      return 'RENTA_CANCHA';
    case 'Arbitraje':
      return 'PAGO_ARBITRAJES';
    case 'Eventos':
      return 'FIESTAS';
    default:
      return 'OTRO_INGRESO';
  }
}

export type ClasificacionConceptoItem = {
  id: string;
  nombre: string;
  orden: number;
};

export function parseClasificacionesConcepto(raw: unknown): ClasificacionConceptoItem[] {
  const lista = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown }).data)
      ? (raw as { data: unknown[] }).data
      : raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items)
        ? (raw as { items: unknown[] }).items
        : [];
  return lista
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const o = item as Record<string, unknown>;
      const id = o.id != null ? String(o.id) : '';
      const nombre = o.nombre != null ? String(o.nombre).trim() : '';
      if (!id || !nombre) return null;
      return { id, nombre, orden: Number(o.orden ?? 0) };
    })
    .filter((x): x is ClasificacionConceptoItem => x !== null)
    .sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre));
}
