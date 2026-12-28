/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET/POST/PATCH/DELETE /inputs — inputs configurables para estados esperados.
 * http://74.208.219.66:3000/api-docs/#/Inputs
 */

export const INPUTS_ENDPOINT = '/inputs';

export type TipoValorConfigurable = 'CANTIDAD' | 'MONETARIO';

export interface InputConfigurable {
  id: string;
  /** Sede a la que pertenece (puede venir null en roles de sede fija). */
  sedeId: string | null;
  /** Clave estable de los inputs predefinidos (null en los creados manualmente). */
  codigo: string | null;
  descripcion: string;
  valor: number;
  /** CANTIDAD = conteo; MONETARIO = monto en dinero. */
  tipoValor: TipoValorConfigurable;
  /** true si es un input del sistema (no se elimina físicamente, solo se desactiva). */
  predefinido: boolean;
  activo: boolean;
  createdAt?: string;
  updatedAt?: string;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function parseNumero(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Number(v) || 0;
  return 0;
}

export function parseInput(raw: unknown): InputConfigurable | null {
  const o = asRecord(raw);
  if (!o) return null;
  const id = String(o.id ?? '');
  if (!id) return null;
  return {
    id,
    sedeId: o.sedeId != null ? String(o.sedeId) : null,
    codigo: o.codigo != null ? String(o.codigo) : null,
    descripcion: o.descripcion != null ? String(o.descripcion) : '',
    valor: parseNumero(o.valor),
    tipoValor: o.tipoValor === 'CANTIDAD' ? 'CANTIDAD' : 'MONETARIO',
    predefinido: o.predefinido === true,
    activo: o.activo !== false,
    createdAt: o.createdAt != null ? String(o.createdAt) : undefined,
    updatedAt: o.updatedAt != null ? String(o.updatedAt) : undefined,
  };
}

export function parseInputsResponse(raw: unknown): InputConfigurable[] {
  const o = asRecord(raw);
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(o?.data)
      ? o!.data
      : Array.isArray(o?.items)
        ? o!.items
        : Array.isArray(o?.inputs)
          ? o!.inputs
          : [];
  return (list as unknown[])
    .map(parseInput)
    .filter((i): i is InputConfigurable => i !== null);
}
