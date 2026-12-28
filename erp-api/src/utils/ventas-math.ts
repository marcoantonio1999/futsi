export type MetodoPagoVenta = 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA';

export type VentasPorMetodo = {
  efectivo: number;
  transferencias: number;
  tarjetas: number;
  total: number;
};

export function redondear2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function sumarEnMapa(mapa: Record<string, number>, clave: string, monto: number): void {
  mapa[clave] = redondear2((mapa[clave] ?? 0) + monto);
}

export function crearVentasPorMetodoVacio(): VentasPorMetodo {
  return { efectivo: 0, transferencias: 0, tarjetas: 0, total: 0 };
}

export function acumularPorMetodo(
  acum: VentasPorMetodo,
  metodoPago: MetodoPagoVenta,
  monto: number
): void {
  if (metodoPago === 'EFECTIVO') acum.efectivo = redondear2(acum.efectivo + monto);
  else if (metodoPago === 'TRANSFERENCIA') acum.transferencias = redondear2(acum.transferencias + monto);
  else acum.tarjetas = redondear2(acum.tarjetas + monto);
  acum.total = redondear2(acum.total + monto);
}

export function combinarVentasPorMetodo(a: VentasPorMetodo, b: VentasPorMetodo): VentasPorMetodo {
  return {
    efectivo: redondear2(a.efectivo + b.efectivo),
    transferencias: redondear2(a.transferencias + b.transferencias),
    tarjetas: redondear2(a.tarjetas + b.tarjetas),
    total: redondear2(a.total + b.total),
  };
}

export function restarVentasPorMetodo(a: VentasPorMetodo, b: VentasPorMetodo): VentasPorMetodo {
  return {
    efectivo: redondear2(a.efectivo - b.efectivo),
    transferencias: redondear2(a.transferencias - b.transferencias),
    tarjetas: redondear2(a.tarjetas - b.tarjetas),
    total: redondear2(a.total - b.total),
  };
}

export function ratioReportadoSobreEstimado(
  reportadas: VentasPorMetodo,
  estimadas: VentasPorMetodo
): VentasPorMetodo & { efectivoPct: number | null; transferenciasPct: number | null; tarjetasPct: number | null; totalPct: number | null } {
  const pct = (reportado: number, estimado: number) =>
    estimado > 0 ? redondear2((reportado / estimado) * 100) : null;

  return {
    ...reportadas,
    efectivoPct: pct(reportadas.efectivo, estimadas.efectivo),
    transferenciasPct: pct(reportadas.transferencias, estimadas.transferencias),
    tarjetasPct: pct(reportadas.tarjetas, estimadas.tarjetas),
    totalPct: pct(reportadas.total, estimadas.total),
  };
}

/** Reparte un total esperado según la mezcla de ventas reportadas por método de pago. */
export function estimarPorMetodo(totalEsperado: number, reportadas: VentasPorMetodo): VentasPorMetodo {
  const vacio = crearVentasPorMetodoVacio();
  if (totalEsperado <= 0) return vacio;
  if (reportadas.total <= 0) return vacio;

  const efectivo = redondear2(totalEsperado * (reportadas.efectivo / reportadas.total));
  const transferencias = redondear2(totalEsperado * (reportadas.transferencias / reportadas.total));
  const tarjetas = redondear2(totalEsperado - efectivo - transferencias);

  return { efectivo, transferencias, tarjetas, total: redondear2(totalEsperado) };
}
