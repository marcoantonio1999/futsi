/** Sedes que usan el flujo de precarga → confirmación de pagos. */
export function sedePermitePrecargaPagos(nombre?: string | null): boolean {
  return /naval/i.test((nombre ?? '').trim());
}
