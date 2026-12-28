/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  EstadoResultadosOperativoInforme,
  LineaDesgloseEstadoResultados,
} from '../types';
import { formatMonto } from '../constants/pagos';
import {
  formatMesColumna,
  TODAS_SEDES_ID,
  agregarDesgloseTodasSedes,
} from '../utils/estadoResultadosOperativo';
import { formatMesEs } from '../utils/estimacionVentas';
import { formatPorcentaje } from '../utils/estimacionVentas';

export function abreviarSedeEstadoResultados(nombre: string): string {
  return nombre
    .replace(/^Sede\s+/i, '')
    .replace(/^Real Betis\s+/i, '')
    .split(' - ')[0]
    .slice(0, 14);
}

export function valorDesgloseEnFoco(
  linea: LineaDesgloseEstadoResultados,
  mesFoco: string
): number {
  if (mesFoco === 'acumulado') return linea.acumulado;
  return linea.porMes[mesFoco] || 0;
}

export function estiloFilaDesglose(tipo: LineaDesgloseEstadoResultados['tipo']): string {
  if (tipo === 'seccion') return 'bg-emerald-700/10 text-emerald-950 font-black uppercase text-[10px]';
  if (tipo === 'subtotal' || tipo === 'total') {
    return 'bg-emerald-100/90 text-emerald-950 font-black border-y border-emerald-300/60';
  }
  if (tipo === 'porcentaje') return 'bg-gray-50 text-gray-500 text-[10px] italic';
  return 'hover:bg-gray-50/80 text-gray-700';
}

export function CeldaValorDesglose({
  linea,
  valor,
}: {
  linea: LineaDesgloseEstadoResultados;
  valor: number;
}) {
  if (linea.tipo === 'porcentaje') {
    return (
      <span className="font-mono text-gray-500">
        {valor > 0 ? formatPorcentaje(valor) : '—'}
      </span>
    );
  }
  const esResultado =
    linea.id === 'util-op' ||
    linea.id === 'util-antes-corp' ||
    linea.id === 'util-bruta' ||
    linea.id === 'util-neta';
  const vacio = valor === 0 && linea.tipo === 'detalle';
  return (
    <span
      className={`font-mono tabular-nums ${
        vacio
          ? 'text-gray-300'
          : esResultado
            ? valor >= 0
              ? 'text-emerald-800 font-black'
              : 'text-red-600 font-black'
            : 'text-gray-800'
      }`}
    >
      {vacio ? '—' : formatMonto(valor)}
    </span>
  );
}

export default function MatrizDesgloseEstadoResultados({
  informe,
  sedeId,
}: {
  informe: EstadoResultadosOperativoInforme;
  sedeId: string;
}) {
  const desglose =
    sedeId === TODAS_SEDES_ID
      ? agregarDesgloseTodasSedes(informe)
      : informe.desglose.find((d) => d.sedeId === sedeId);
  if (!desglose) {
    return <p className="p-8 text-sm text-gray-500">Sin datos para esta sede.</p>;
  }

  return (
    <table className="w-full min-w-[960px] text-[11px] border-collapse">
      <thead>
        <tr className="bg-emerald-800 text-white">
          <th className="sticky left-0 z-20 bg-emerald-800 text-left px-4 py-2.5 font-black uppercase tracking-wider min-w-[260px] border-r border-white/20">
            Estado de Resultados — {desglose.sedeNombre}
          </th>
          {informe.meses.map((mes) => (
            <th
              key={mes}
              className="px-3 py-2.5 font-black text-center min-w-[96px] border-r border-white/20"
              title={formatMesEs(mes)}
            >
              {formatMesColumna(mes)}
            </th>
          ))}
          <th className="px-3 py-2.5 font-black text-center min-w-[110px] bg-amber-500 text-amber-950">
            Acumulado
          </th>
        </tr>
      </thead>
      <tbody>
        {desglose.lineas.map((linea) => {
          if (linea.tipo === 'seccion') {
            return (
              <tr key={linea.id}>
                <td
                  colSpan={informe.meses.length + 2}
                  className={`px-4 py-1.5 border-y border-emerald-200 ${estiloFilaDesglose('seccion')}`}
                >
                  {linea.label}
                </td>
              </tr>
            );
          }

          const indent = linea.tipo === 'detalle' ? 'pl-8' : 'pl-4';
          return (
            <tr key={linea.id} className={`border-b border-gray-100 ${estiloFilaDesglose(linea.tipo)}`}>
              <td
                className={`sticky left-0 z-10 bg-inherit px-4 py-1.5 border-r border-gray-100 font-semibold ${indent}`}
              >
                {linea.label}
              </td>
              {informe.meses.map((mes) => (
                <td
                  key={`${linea.id}-${mes}`}
                  className="px-3 py-1.5 text-right border-r border-gray-50"
                >
                  <CeldaValorDesglose linea={linea} valor={linea.porMes[mes] || 0} />
                </td>
              ))}
              <td className="px-3 py-1.5 text-right bg-amber-50/50 font-bold">
                <CeldaValorDesglose linea={linea} valor={linea.acumulado} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
