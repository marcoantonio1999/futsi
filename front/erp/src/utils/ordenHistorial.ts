/**
 * Ordenamiento compartido para historial de pagos y de movimientos.
 */

export type OrdenHistorial =
  | 'fecha-desc'
  | 'fecha-asc'
  | 'monto-desc'
  | 'monto-asc'
  | 'concepto-asc';

export const ORDEN_HISTORIAL_OPCIONES: { id: OrdenHistorial; label: string }[] = [
  { id: 'fecha-desc', label: 'Fecha · más reciente' },
  { id: 'fecha-asc', label: 'Fecha · más antigua' },
  { id: 'monto-desc', label: 'Monto · mayor a menor' },
  { id: 'monto-asc', label: 'Monto · menor a mayor' },
  { id: 'concepto-asc', label: 'Concepto · A–Z' },
];

export type FilaOrdenableHistorial = {
  id?: string;
  fecha: string;
  monto: number;
  concepto: string;
};

export function compararFilasOrdenHistorial(
  a: FilaOrdenableHistorial,
  b: FilaOrdenableHistorial,
  orden: OrdenHistorial
): number {
  const idA = a.id ?? '';
  const idB = b.id ?? '';
  switch (orden) {
    case 'fecha-asc':
      return a.fecha.localeCompare(b.fecha) || idA.localeCompare(idB);
    case 'monto-desc':
      return b.monto - a.monto || b.fecha.localeCompare(a.fecha);
    case 'monto-asc':
      return a.monto - b.monto || a.fecha.localeCompare(b.fecha);
    case 'concepto-asc':
      return (
        a.concepto.localeCompare(b.concepto, 'es', { sensitivity: 'base' }) ||
        b.fecha.localeCompare(a.fecha)
      );
    case 'fecha-desc':
    default:
      return b.fecha.localeCompare(a.fecha) || idA.localeCompare(idB);
  }
}

export function ordenarFilasHistorial<T extends FilaOrdenableHistorial>(
  filas: T[],
  orden: OrdenHistorial
): T[] {
  return [...filas].sort((a, b) => compararFilasOrdenHistorial(a, b, orden));
}
