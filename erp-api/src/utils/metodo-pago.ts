/** Transferencia queda pendiente de conciliación; el resto se marca conciliado. */
export function conciliadoDesdeMetodo(metodoPago: string): boolean {
  return metodoPago !== 'TRANSFERENCIA';
}
