/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * POST /jugadores/importar-excel — carga masiva desde Excel
 */

export interface ImportJugadoresErrorFila {
  fila: number;
  mensaje: string;
}

export interface ImportJugadoresResult {
  insertados: number;
  fallidos: number;
  totalFilas: number;
  errores: ImportJugadoresErrorFila[];
  message: string;
  ok: boolean;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function parseErroresFila(raw: unknown): ImportJugadoresErrorFila[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const o = asRecord(item);
      if (!o) return null;
      const fila = Number(o.fila);
      const mensaje = String(o.mensaje ?? '');
      if (!Number.isFinite(fila) || !mensaje) return null;
      return { fila, mensaje };
    })
    .filter((e): e is ImportJugadoresErrorFila => e !== null);
}

export function parseImportJugadoresResponse(raw: unknown): ImportJugadoresResult {
  const o = asRecord(raw);
  const data = asRecord(o?.data) ?? {};
  const insertados = Number(data.insertados ?? 0);
  return {
    insertados,
    fallidos: Number(data.fallidos ?? 0),
    totalFilas: Number(data.totalFilas ?? 0),
    errores: parseErroresFila(data.errores),
    message: String(o?.message ?? ''),
    ok: insertados > 0,
  };
}
