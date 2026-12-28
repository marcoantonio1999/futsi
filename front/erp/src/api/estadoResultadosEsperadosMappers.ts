/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET /estado-resultados-esperados — proyecta la utilidad esperada combinando
 * los inputs (ingresos) con los outputs (egresos).
 * http://74.208.219.66:3000/api-docs/#/Estado%20de%20resultados/get_estado_resultados_esperados
 */

export const ESTADO_RESULTADOS_ESPERADOS_ENDPOINT = '/estado-resultados-esperados';

export interface LineaIngresoEsperado {
  concepto: string;
  cantidad: number | null;
  ticketPromedio: number | null;
  total: number;
}

export interface LineaEgresoEsperado {
  id: string | null;
  descripcion: string;
  valor: number;
}

export interface EstadoResultadosEsperados {
  ingresos: { lineas: LineaIngresoEsperado[]; total: number };
  egresos: { lineas: LineaEgresoEsperado[]; total: number };
  utilidadEsperada: number;
  margenUtilidad: number | null;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function num(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Number(v) || 0;
  return 0;
}

function numNullable(v: unknown): number | null {
  if (v == null || v === '') return null;
  return num(v);
}

function parseLineaIngreso(raw: unknown): LineaIngresoEsperado {
  const o = asRecord(raw) ?? {};
  return {
    concepto: o.concepto != null ? String(o.concepto) : '',
    cantidad: numNullable(o.cantidad),
    ticketPromedio: numNullable(o.ticketPromedio),
    total: num(o.total),
  };
}

function parseLineaEgreso(raw: unknown): LineaEgresoEsperado {
  const o = asRecord(raw) ?? {};
  return {
    id: o.id != null ? String(o.id) : null,
    descripcion: o.descripcion != null ? String(o.descripcion) : '',
    valor: num(o.valor),
  };
}

/** Sentinela para la opción "Todas las sedes". */
export const TODAS_SEDES_ESPERADOS = '__todas__';

/**
 * Consolida varios estados esperados (uno por sede) en uno solo.
 * Los ingresos se agrupan por concepto (suma cantidad y total; el ticket se
 * recalcula como total/cantidad). Los egresos se concatenan.
 */
export function agregarEstadosEsperados(
  estados: EstadoResultadosEsperados[]
): EstadoResultadosEsperados {
  const ingresosPorConcepto = new Map<string, LineaIngresoEsperado>();
  for (const e of estados) {
    for (const l of e.ingresos.lineas) {
      const prev = ingresosPorConcepto.get(l.concepto);
      if (prev) {
        const cantidad =
          prev.cantidad != null || l.cantidad != null
            ? (prev.cantidad ?? 0) + (l.cantidad ?? 0)
            : null;
        ingresosPorConcepto.set(l.concepto, {
          concepto: l.concepto,
          cantidad,
          ticketPromedio: null,
          total: prev.total + l.total,
        });
      } else {
        ingresosPorConcepto.set(l.concepto, { ...l });
      }
    }
  }
  const lineasIngreso = Array.from(ingresosPorConcepto.values()).map((l) => ({
    ...l,
    ticketPromedio: l.cantidad && l.cantidad > 0 ? Math.round(l.total / l.cantidad) : l.ticketPromedio,
  }));
  const totalIngresos = lineasIngreso.reduce((s, l) => s + l.total, 0);

  const lineasEgreso = estados.flatMap((e) => e.egresos.lineas);
  const totalEgresos = lineasEgreso.reduce((s, l) => s + l.valor, 0);

  const utilidadEsperada = totalIngresos - totalEgresos;
  const margenUtilidad =
    totalIngresos > 0 ? Math.round((utilidadEsperada / totalIngresos) * 1000) / 10 : null;

  return {
    ingresos: { lineas: lineasIngreso, total: totalIngresos },
    egresos: { lineas: lineasEgreso, total: totalEgresos },
    utilidadEsperada,
    margenUtilidad,
  };
}

export function parseEstadoResultadosEsperados(raw: unknown): EstadoResultadosEsperados {
  const root = asRecord(raw);
  const d = asRecord(root?.data) ?? root ?? {};
  const ing = asRecord(d.ingresos) ?? {};
  const egr = asRecord(d.egresos) ?? {};
  const lineasIng = Array.isArray(ing.lineas) ? (ing.lineas as unknown[]) : [];
  const lineasEgr = Array.isArray(egr.lineas) ? (egr.lineas as unknown[]) : [];
  return {
    ingresos: {
      lineas: lineasIng.map(parseLineaIngreso),
      total: num(ing.total),
    },
    egresos: {
      lineas: lineasEgr.map(parseLineaEgreso),
      total: num(egr.total),
    },
    utilidadEsperada: num(d.utilidadEsperada),
    margenUtilidad: numNullable(d.margenUtilidad),
  };
}
