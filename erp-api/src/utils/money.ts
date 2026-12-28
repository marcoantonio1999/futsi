import type { Prisma } from '@prisma/client';

/** Decimal/number → number redondeado a 2 decimales. */
export function money(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Math.round(Number(value) * 100) / 100;
}

/** Formato moneda MXN para PDF/correo (`$1,234.56`). */
export function formatMoneyMx(value: number): string {
  return `$${value.toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
