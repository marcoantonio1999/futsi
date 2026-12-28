/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * POST /inputs/replicar · POST /outputs/replicar
 * http://74.208.219.66:3000/api-docs/
 */

export interface ReplicarVariablesSedePayload {
  sedeOrigenId: string;
  sedeDestinoIds: string[];
  /** Solo aplica a inputs cuando no se envían variableIds. Default true. */
  soloManuales?: boolean;
  variableIds?: string[];
}

export interface VariableReplicadaResumen {
  id: string;
  descripcion: string;
  predefinido?: boolean;
}

export interface SedeDestinoReplicacion {
  sedeId: string;
  creados: number;
  actualizados: number;
}

export interface ReplicarVariablesSedeResult {
  sedeOrigenId: string;
  soloManuales: boolean | null;
  variableIds: string[] | null;
  variablesReplicadas: VariableReplicadaResumen[];
  variablesOrigen: number;
  sedesDestino: SedeDestinoReplicacion[];
  totales: { creados: number; actualizados: number };
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function num(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Number(v) || 0;
  return 0;
}

export function parseReplicarVariablesSedeResult(raw: unknown): ReplicarVariablesSedeResult {
  const root = asRecord(raw);
  const data = root && 'data' in root ? asRecord(root.data) ?? root : root ?? {};
  const vars = Array.isArray(data.variablesReplicadas)
    ? (data.variablesReplicadas as unknown[])
    : [];
  const sedes = Array.isArray(data.sedesDestino) ? (data.sedesDestino as unknown[]) : [];
  const tot = asRecord(data.totales) ?? {};
  return {
    sedeOrigenId: data.sedeOrigenId != null ? String(data.sedeOrigenId) : '',
    soloManuales:
      data.soloManuales === null || data.soloManuales === undefined
        ? null
        : data.soloManuales === true,
    variableIds: Array.isArray(data.variableIds)
      ? (data.variableIds as unknown[]).map(String)
      : null,
    variablesReplicadas: vars.map((v) => {
      const o = asRecord(v) ?? {};
      return {
        id: o.id != null ? String(o.id) : '',
        descripcion: o.descripcion != null ? String(o.descripcion) : '',
        predefinido: o.predefinido === true ? true : undefined,
      };
    }),
    variablesOrigen: num(data.variablesOrigen),
    sedesDestino: sedes.map((s) => {
      const o = asRecord(s) ?? {};
      return {
        sedeId: o.sedeId != null ? String(o.sedeId) : '',
        creados: num(o.creados),
        actualizados: num(o.actualizados),
      };
    }),
    totales: { creados: num(tot.creados), actualizados: num(tot.actualizados) },
  };
}
