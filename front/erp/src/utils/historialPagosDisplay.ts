import { METODOS_PAGO } from '../constants/pagos';
import type { MetodoPago } from '../types';
import { formatFechaISO } from './fecha';

export function formatFechaPago(fecha: string): string {
  return formatFechaISO(fecha);
}

export function labelMetodoPago(metodo?: MetodoPago | string): string {
  if (!metodo) return '—';
  return METODOS_PAGO.find((m) => m.id === metodo)?.label ?? String(metodo);
}

export function folioPago(id: string, recibo?: string): string {
  if (recibo?.trim()) return recibo.trim();
  return id.length > 8 ? id.slice(0, 8).toUpperCase() : id.toUpperCase();
}

/** Limpia el concepto de un descuento para mostrar solo el tipo legible. */
export function etiquetaTipoDescuento(concepto: string): string {
  const limpio = concepto
    .replace(/^descuento\s*[:\-·]?\s*/i, '')
    .trim();
  return limpio || 'Descuento';
}

export interface EntradaDescuento {
  fecha: string;
  concepto: string;
  monto: number;
}

/**
 * Agrupa descuentos por fecha para asociarlos a los pagos del mismo día.
 * Si hay varios descuentos en una fecha, suma los montos y une los tipos.
 */
export function agruparDescuentosPorFecha(
  descuentos: EntradaDescuento[]
): Map<string, { tipo: string; monto: number }> {
  const map = new Map<string, { tipo: string; monto: number }>();
  for (const d of descuentos) {
    const tipo = etiquetaTipoDescuento(d.concepto);
    const monto = Math.abs(d.monto);
    const prev = map.get(d.fecha);
    if (prev) {
      map.set(d.fecha, {
        tipo: prev.tipo.includes(tipo) ? prev.tipo : `${prev.tipo}, ${tipo}`,
        monto: prev.monto + monto,
      });
    } else {
      map.set(d.fecha, { tipo, monto });
    }
  }
  return map;
}

type FilaConNotaUnificada = {
  id: string;
  monto: number;
  fecha: string;
  concepto: string;
  realizadoPor?: string;
  recibo?: string | null;
  notaUnificadaId?: string | null;
  notaUnificadaFolio?: string | null;
  creadoEn?: string;
  montoBruto?: number;
  cancelable?: boolean;
  /** IDs reales de pago cuando la fila agrupa un cobro múltiple (NPU). */
  pagoIds?: string[];
  descuento?: { tipo: string; monto: number };
};

/**
 * Agrupa filas del historial que comparten la misma nota unificada (NPU/NEU)
 * en una sola transacción con el monto total.
 */
export function consolidarFilasPorNotaUnificada<T extends FilaConNotaUnificada>(
  filas: T[],
  opts?: { etiquetaMultiple?: (cantidad: number) => string }
): T[] {
  const etiquetaMultiple =
    opts?.etiquetaMultiple ??
    ((n: number) => `Egreso múltiple (${n} conceptos)`);

  const sueltas: T[] = [];
  const grupos = new Map<string, T[]>();

  for (const fila of filas) {
    const key = (fila.notaUnificadaId || fila.notaUnificadaFolio || '').trim();
    if (!key) {
      sueltas.push(fila);
      continue;
    }
    const g = grupos.get(key);
    if (g) g.push(fila);
    else grupos.set(key, [fila]);
  }

  const consolidadas: T[] = [];
  for (const [key, grupo] of grupos) {
    if (grupo.length === 1) {
      consolidadas.push(grupo[0]);
      continue;
    }
    const ordenados = [...grupo].sort(
      (a, b) =>
        b.fecha.localeCompare(a.fecha) ||
        (b.creadoEn || '').localeCompare(a.creadoEn || '') ||
        b.id.localeCompare(a.id)
    );
    const base = ordenados[0];
    const monto = grupo.reduce((s, f) => s + (Number(f.monto) || 0), 0);
    const brutoPartes = grupo.map((f) =>
      f.montoBruto != null && f.montoBruto > 0 ? Number(f.montoBruto) : Number(f.monto) || 0
    );
    const montoBrutoSum = brutoPartes.reduce((s, n) => s + n, 0);
    const conceptos = [...new Set(grupo.map((f) => f.concepto.trim()).filter(Boolean))];
    const folioUni = base.notaUnificadaFolio || base.recibo || undefined;

    let concepto: string;
    if (conceptos.length === 1) {
      concepto = conceptos[0]!;
    } else {
      // Prefijo común antes de " — " (inscrito) o " · " (curso/clave).
      const sepInscrito = ' — ';
      const conInscrito = conceptos.every((c) => c.includes(sepInscrito));
      if (conInscrito) {
        const nombres = conceptos.map((c) => c.slice(0, c.indexOf(sepInscrito)));
        const mismoNombre = nombres.every((n) => n === nombres[0]);
        const etiqueta = etiquetaMultiple(grupo.length);
        concepto =
          mismoNombre && nombres[0]
            ? `${nombres[0]}${sepInscrito}${etiqueta}`
            : etiqueta;
      } else {
        const prefijos = conceptos.map((c) => {
          const i = c.indexOf(' · ');
          return i > 0 ? c.slice(0, i) : '';
        });
        const prefijoComun =
          prefijos[0] && prefijos.every((p) => p === prefijos[0]) ? prefijos[0] : '';
        const etiqueta = etiquetaMultiple(grupo.length);
        concepto = prefijoComun ? `${prefijoComun} · ${etiqueta}` : etiqueta;
      }
    }

    const conDesc = grupo.filter((f) => f.descuento && f.descuento.monto > 0);
    // Un descuento por cobro unificado (evitar 100 × N conceptos del mismo bono).
    const descuento =
      conDesc.length > 0
        ? {
            tipo: [...new Set(conDesc.map((f) => f.descuento!.tipo))].join(', '),
            monto: Math.max(...conDesc.map((f) => f.descuento!.monto)),
          }
        : undefined;

    const autores = [
      ...new Set(grupo.map((f) => f.realizadoPor?.trim()).filter((n): n is string => Boolean(n))),
    ];

    const pagoIds = grupo
      .flatMap((f) => (f.pagoIds?.length ? f.pagoIds : [f.id]))
      .filter((id) => id && !String(id).startsWith('uni-'));
    const cancelable = grupo.every((f) => f.cancelable !== false) && pagoIds.length > 0;

    consolidadas.push({
      ...base,
      id: `uni-${key}`,
      monto,
      concepto,
      realizadoPor: autores.length > 0 ? autores.join(', ') : base.realizadoPor,
      recibo: folioUni ?? base.recibo,
      notaUnificadaId: base.notaUnificadaId,
      notaUnificadaFolio: base.notaUnificadaFolio || folioUni,
      // Cobro múltiple: se cancelan todos los pagos del grupo con la misma clave.
      cancelable,
      pagoIds: cancelable ? pagoIds : undefined,
      descuento,
      montoBruto:
        descuento && montoBrutoSum > monto
          ? montoBrutoSum
          : montoBrutoSum > monto
            ? montoBrutoSum
            : undefined,
    });
  }

  return [...consolidadas, ...sueltas].sort(
    (a, b) =>
      b.fecha.localeCompare(a.fecha) ||
      (b.creadoEn || '').localeCompare(a.creadoEn || '') ||
      b.id.localeCompare(a.id)
  );
}
