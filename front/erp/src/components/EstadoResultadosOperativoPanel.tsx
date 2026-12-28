/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback } from 'react';
import { EstadoResultadosOperativoInforme } from '../types';
import { ApiService } from '../api';
import { getLocalTodayISO } from '../constants/pagos';
import { formatMesEs } from '../utils/estimacionVentas';
import { formatMesColumna, TODAS_SEDES_ID } from '../utils/estadoResultadosOperativo';
import MatrizDesgloseEstadoResultados from './MatrizDesgloseEstadoResultados';
import MatrizDesglosePorSedes from './MatrizDesglosePorSedes';
import { RefreshCw, FileSpreadsheet, Columns3 } from 'lucide-react';

type VistaEstadoResultados = 'desglose' | 'por_sedes';

export default function EstadoResultadosOperativoPanel() {
  const [mesHasta, setMesHasta] = useState(() => getLocalTodayISO().slice(0, 7));
  const [cantidadMeses, setCantidadMeses] = useState(6);
  const [vista, setVista] = useState<VistaEstadoResultados>('desglose');
  const [sedeId, setSedeId] = useState('');
  const [mesFocoSedes, setMesFocoSedes] = useState<string>('acumulado');
  const [informe, setInforme] = useState<EstadoResultadosOperativoInforme | null>(null);
  const [loading, setLoading] = useState(false);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const data = await ApiService.getEstadoResultadosOperativo(mesHasta, cantidadMeses);
      setInforme(data);
      setSedeId((prev) =>
        prev === TODAS_SEDES_ID || data.desglose.some((d) => d.sedeId === prev)
          ? prev
          : data.desglose[0]?.sedeId || ''
      );
      setMesFocoSedes((prev) => {
        if (prev === 'acumulado') return prev;
        return data.meses.includes(prev) ? prev : 'acumulado';
      });
    } catch {
      setInforme(null);
    } finally {
      setLoading(false);
    }
  }, [mesHasta, cantidadMeses]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  return (
    <div className="flex flex-col">
      <div className="px-5 sm:px-6 py-3 flex flex-wrap items-end gap-4 bg-violet-50 border-b border-violet-100">
        <div>
          <label className="text-[9px] uppercase font-bold text-violet-700 tracking-wider block mb-1">
            Hasta el mes
          </label>
          <input
            type="month"
            value={mesHasta}
            onChange={(e) => setMesHasta(e.target.value)}
            className="bg-white border border-violet-200 rounded-lg px-3 py-1.5 text-xs font-bold text-gray-800"
          />
        </div>
        <div>
          <label className="text-[9px] uppercase font-bold text-violet-700 tracking-wider block mb-1">
            Rango de meses
          </label>
          <select
            value={cantidadMeses}
            onChange={(e) => setCantidadMeses(Number(e.target.value))}
            className="bg-white border border-violet-200 rounded-lg px-3 py-1.5 text-xs font-bold text-gray-800 cursor-pointer"
          >
            {[3, 6, 9, 12].map((n) => (
              <option key={n} value={n}>
                Últimos {n} meses
              </option>
            ))}
          </select>
        </div>
        {vista === 'desglose' && informe && informe.desglose.length > 0 && (
          <div>
            <label className="text-[9px] uppercase font-bold text-violet-700 tracking-wider block mb-1">
              Academia / Sede
            </label>
            <select
              value={sedeId}
              onChange={(e) => setSedeId(e.target.value)}
              className="bg-white border border-violet-200 rounded-lg px-3 py-1.5 text-xs font-bold text-gray-800 cursor-pointer max-w-[220px]"
            >
              <option value={TODAS_SEDES_ID}>Todas las sedes</option>
              {informe.desglose.map((d) => (
                <option key={d.sedeId} value={d.sedeId}>
                  {d.sedeNombre}
                </option>
              ))}
            </select>
          </div>
        )}
        {vista === 'por_sedes' && informe && (
          <div>
            <label className="text-[9px] uppercase font-bold text-violet-700 tracking-wider block mb-1">
              Periodo a comparar
            </label>
            <select
              value={mesFocoSedes}
              onChange={(e) => setMesFocoSedes(e.target.value)}
              className="bg-white border border-violet-200 rounded-lg px-3 py-1.5 text-xs font-bold text-gray-800 cursor-pointer"
            >
              <option value="acumulado">Acumulado del periodo</option>
              {informe.meses.map((mes) => (
                <option key={mes} value={mes}>
                  {formatMesColumna(mes)} — {formatMesEs(mes)}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="flex rounded-lg border border-violet-200 overflow-hidden bg-white">
          <button
            type="button"
            id="btn-vista-desglose"
            onClick={() => setVista('desglose')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider transition cursor-pointer ${
              vista === 'desglose'
                ? 'bg-violet-700 text-white'
                : 'text-violet-600 hover:bg-violet-50'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Por meses
          </button>
          <button
            type="button"
            id="btn-vista-por-sedes"
            onClick={() => setVista('por_sedes')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider transition cursor-pointer border-l border-violet-200 ${
              vista === 'por_sedes'
                ? 'bg-violet-700 text-white'
                : 'text-violet-600 hover:bg-violet-50'
            }`}
          >
            <Columns3 className="w-3.5 h-3.5" />
            Por sedes
          </button>
        </div>
        <button
          type="button"
          id="btn-estado-resultados-refresh"
          onClick={cargar}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 bg-violet-700 hover:bg-violet-800 text-white rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-50 ml-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
        {informe && (
          <p className="w-full text-[10px] text-violet-600 font-semibold">
            {formatMesEs(informe.mesDesde)} — {formatMesEs(informe.mesHasta)} ·{' '}
            {vista === 'por_sedes'
              ? 'Mismo desglose Excel: columnas = sedes + total · elige mes o acumulado del periodo'
              : 'Desglose por sede: columnas = meses + acumulado (formato hoja Excel)'}
          </p>
        )}
      </div>

      {loading && !informe ? (
        <div className="flex flex-col items-center justify-center py-24 text-gray-400">
          <div className="w-10 h-10 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold mt-4">Calculando estado de resultados…</p>
        </div>
      ) : !informe ? (
        <div className="p-12 text-center text-sm text-gray-500">No se pudo cargar el informe.</div>
      ) : (
        <div className="overflow-x-auto">
          {vista === 'por_sedes' ? (
            <MatrizDesglosePorSedes informe={informe} mesFoco={mesFocoSedes} />
          ) : sedeId ? (
            <MatrizDesgloseEstadoResultados informe={informe} sedeId={sedeId} />
          ) : null}
        </div>
      )}
    </div>
  );
}
