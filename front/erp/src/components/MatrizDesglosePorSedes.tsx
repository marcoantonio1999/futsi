/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Desglose Excel con sedes en columnas (+ total filial).
 */

import { EstadoResultadosOperativoInforme, LineaDesgloseEstadoResultados } from '../types';
import { formatMesEs } from '../utils/estimacionVentas';
import {
  abreviarSedeEstadoResultados,
  CeldaValorDesglose,
  estiloFilaDesglose,
  valorDesgloseEnFoco,
} from './MatrizDesgloseEstadoResultados';
import { Columns3 } from 'lucide-react';

function buscarLinea(
  lineas: LineaDesgloseEstadoResultados[],
  id: string
): LineaDesgloseEstadoResultados | undefined {
  return lineas.find((l) => l.id === id);
}

function totalFilaSedes(
  sedes: EstadoResultadosOperativoInforme['desglose'],
  lineaId: string,
  mesFoco: string
): number {
  return sedes.reduce((sum, sede) => {
    const linea = buscarLinea(sede.lineas, lineaId);
    if (!linea) return sum;
    return sum + valorDesgloseEnFoco(linea, mesFoco);
  }, 0);
}

export default function MatrizDesglosePorSedes({
  informe,
  mesFoco,
}: {
  informe: EstadoResultadosOperativoInforme;
  /** Mes YYYY-MM o "acumulado" para todo el periodo */
  mesFoco: string;
}) {
  const sedes = informe.desglose;
  if (sedes.length === 0) {
    return <p className="p-8 text-sm text-gray-500">Sin sedes en el informe.</p>;
  }

  const plantillaLineas = sedes[0].lineas;
  const tituloPeriodo =
    mesFoco === 'acumulado'
      ? `Acumulado ${formatMesEs(informe.mesDesde)} — ${formatMesEs(informe.mesHasta)}`
      : formatMesEs(mesFoco);

  return (
    <table className="w-full min-w-[960px] text-[11px] border-collapse">
      <thead>
        <tr className="bg-violet-800 text-white">
          <th className="sticky left-0 z-20 bg-violet-800 text-left px-4 py-2.5 font-black uppercase tracking-wider min-w-[260px] border-r border-white/20">
            <span className="flex items-center gap-1.5">
              <Columns3 className="w-3.5 h-3.5" />
              Concepto · {tituloPeriodo}
            </span>
          </th>
          {sedes.map((sede) => (
            <th
              key={sede.sedeId}
              className="px-3 py-2.5 font-black text-center min-w-[100px] border-r border-white/20"
              title={sede.sedeNombre}
            >
              {abreviarSedeEstadoResultados(sede.sedeNombre)}
            </th>
          ))}
          <th className="px-3 py-2.5 font-black text-center min-w-[110px] bg-amber-500 text-amber-950">
            Total
          </th>
        </tr>
      </thead>
      <tbody>
        {plantillaLineas.map((ref) => {
          if (ref.tipo === 'seccion') {
            return (
              <tr key={ref.id}>
                <td
                  colSpan={sedes.length + 2}
                  className="px-4 py-1.5 border-y border-violet-200 bg-violet-100/80 text-violet-900 font-black uppercase text-[10px]"
                >
                  {ref.label}
                </td>
              </tr>
            );
          }

          const indent = ref.tipo === 'detalle' ? 'pl-8' : 'pl-4';
          const labelSede =
            sedes.map((s) => buscarLinea(s.lineas, ref.id)?.label).find(Boolean) || ref.label;

          return (
            <tr key={ref.id} className={`border-b border-gray-100 ${estiloFilaDesglose(ref.tipo)}`}>
              <td
                className={`sticky left-0 z-10 bg-inherit px-4 py-1.5 border-r border-gray-100 font-semibold ${indent}`}
              >
                {labelSede}
              </td>
              {sedes.map((sede) => {
                const linea = buscarLinea(sede.lineas, ref.id);
                const valor = linea ? valorDesgloseEnFoco(linea, mesFoco) : 0;
                return (
                  <td
                    key={`${ref.id}-${sede.sedeId}`}
                    className="px-3 py-1.5 text-right border-r border-gray-50"
                  >
                    {linea ? (
                      <CeldaValorDesglose linea={linea} valor={valor} />
                    ) : (
                      <span className="text-gray-300">—</span>
                    )}
                  </td>
                );
              })}
              <td className="px-3 py-1.5 text-right bg-amber-50/50 font-bold">
                <CeldaValorDesglose
                  linea={ref}
                  valor={totalFilaSedes(sedes, ref.id, mesFoco)}
                />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
