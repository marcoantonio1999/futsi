/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Comparativo del estado de resultados ESPERADO (proyección de inputs/outputs)
 * vs el REPORTADO (estado de resultados operativo real), sede por sede y en
 * total, con opción de ver hasta los últimos 6 meses y cada mes por separado.
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  EstadoResultadosOperativoInforme,
  CeldaResultadoOperativo,
  FilaEstadoResultadosOperativo,
} from '../types';
import {
  EstadoResultadosEsperados,
  agregarEstadosEsperados,
} from '../api/estadoResultadosEsperadosMappers';
import { ApiService } from '../api';
import { getLocalTodayISO, formatMonto } from '../constants/pagos';
import { formatMesEs } from '../utils/estimacionVentas';
import { formatMesColumna } from '../utils/estadoResultadosOperativo';
import { RefreshCw, Scale, Columns3, CalendarRange } from 'lucide-react';

type Vista = 'por_sede' | 'por_meses';

interface EsperadoResumen {
  ingresos: number;
  egresos: number;
  utilidad: number;
}

const CERO_CELDA: CeldaResultadoOperativo = { ingresos: 0, egresos: 0, resultado: 0 };

function esperadoDesde(e: EstadoResultadosEsperados | null | undefined): EsperadoResumen {
  if (!e) return { ingresos: 0, egresos: 0, utilidad: 0 };
  return { ingresos: e.ingresos.total, egresos: e.egresos.total, utilidad: e.utilidadEsperada };
}

function sumarCeldasMeses(
  fila: FilaEstadoResultadosOperativo,
  meses: string[]
): CeldaResultadoOperativo {
  return meses.reduce<CeldaResultadoOperativo>((acc, mes) => {
    const c = fila.porMes[mes] || CERO_CELDA;
    return {
      ingresos: acc.ingresos + c.ingresos,
      egresos: acc.egresos + c.egresos,
      resultado: acc.resultado + c.resultado,
    };
  }, { ...CERO_CELDA });
}

function colorDelta(valor: number): string {
  if (valor > 0) return 'text-emerald-700';
  if (valor < 0) return 'text-red-600';
  return 'text-gray-500';
}

/** Para egresos: gastar de más (positivo) es desfavorable. */
function colorDeltaInverso(valor: number): string {
  if (valor > 0) return 'text-red-600';
  if (valor < 0) return 'text-emerald-700';
  return 'text-gray-500';
}

/** Diferencia con signo explícito (+/−). */
function formatDelta(valor: number): string {
  const signo = valor > 0 ? '+' : '';
  return `${signo}${formatMonto(valor)}`;
}

function formatPct(valor: number | null): string {
  if (valor === null || !Number.isFinite(valor)) return '—';
  return `${valor.toFixed(0)}%`;
}

function cumplimiento(reportado: number, esperado: number): number | null {
  if (esperado === 0) return reportado === 0 ? 100 : null;
  return (reportado / esperado) * 100;
}

export default function ComparativoEsperadoReportadoPanel() {
  const [mesHasta, setMesHasta] = useState(() => getLocalTodayISO().slice(0, 7));
  const [cantidadMeses, setCantidadMeses] = useState(6);
  const [vista, setVista] = useState<Vista>('por_sede');
  const [mesFoco, setMesFoco] = useState<string>('acumulado');
  const [sedeFoco, setSedeFoco] = useState<string>('total');
  const [informe, setInforme] = useState<EstadoResultadosOperativoInforme | null>(null);
  const [esperadosPorSede, setEsperadosPorSede] = useState<Record<string, EstadoResultadosEsperados>>({});
  const [esperadoTotal, setEsperadoTotal] = useState<EstadoResultadosEsperados | null>(null);
  const [loading, setLoading] = useState(false);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const inf = await ApiService.getEstadoResultadosOperativo(mesHasta, cantidadMeses);
      setInforme(inf);

      const ids = inf.filas.map((f) => f.sedeId);
      const resultados = await Promise.all(
        ids.map((id) =>
          ApiService.getEstadoResultadosEsperados(id)
            .then((d) => ({ id, d }))
            .catch(() => ({ id, d: null as EstadoResultadosEsperados | null }))
        )
      );
      const mapa: Record<string, EstadoResultadosEsperados> = {};
      const validos: EstadoResultadosEsperados[] = [];
      resultados.forEach((r) => {
        if (r.d) {
          mapa[r.id] = r.d;
          validos.push(r.d);
        }
      });
      setEsperadosPorSede(mapa);
      setEsperadoTotal(validos.length ? agregarEstadosEsperados(validos) : null);

      setMesFoco((prev) => (prev === 'acumulado' || inf.meses.includes(prev) ? prev : 'acumulado'));
      setSedeFoco((prev) =>
        prev === 'total' || inf.filas.some((f) => f.sedeId === prev) ? prev : 'total'
      );
    } catch {
      setInforme(null);
      setEsperadosPorSede({});
      setEsperadoTotal(null);
    } finally {
      setLoading(false);
    }
  }, [mesHasta, cantidadMeses]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const meses = informe?.meses ?? [];

  /** Multiplicador del objetivo mensual según el periodo elegido. */
  const multiplicador = mesFoco === 'acumulado' ? meses.length : 1;

  const filasPorSede = useMemo(() => {
    if (!informe) return [];
    const reportadoScope = (fila: FilaEstadoResultadosOperativo): CeldaResultadoOperativo =>
      mesFoco === 'acumulado' ? sumarCeldasMeses(fila, meses) : fila.porMes[mesFoco] || CERO_CELDA;

    const filas = informe.filas.map((fila) => {
      const esp = esperadoDesde(esperadosPorSede[fila.sedeId]);
      return {
        sedeId: fila.sedeId,
        sedeNombre: fila.sedeNombre,
        esperado: {
          ingresos: esp.ingresos * multiplicador,
          egresos: esp.egresos * multiplicador,
          utilidad: esp.utilidad * multiplicador,
        },
        reportado: reportadoScope(fila),
        esTotal: false,
      };
    });

    const espT = esperadoDesde(esperadoTotal);
    filas.push({
      sedeId: 'total',
      sedeNombre: 'Total filial',
      esperado: {
        ingresos: espT.ingresos * multiplicador,
        egresos: espT.egresos * multiplicador,
        utilidad: espT.utilidad * multiplicador,
      },
      reportado: reportadoScope(informe.totales),
      esTotal: true,
    });
    return filas;
  }, [informe, esperadosPorSede, esperadoTotal, mesFoco, meses, multiplicador]);

  const filasPorMeses = useMemo(() => {
    if (!informe) return [];
    const fila =
      sedeFoco === 'total'
        ? informe.totales
        : informe.filas.find((f) => f.sedeId === sedeFoco) || informe.totales;
    const esp = esperadoDesde(
      sedeFoco === 'total' ? esperadoTotal : esperadosPorSede[sedeFoco]
    );

    const rows = meses.map((mes) => ({
      clave: mes,
      etiqueta: `${formatMesColumna(mes)} · ${formatMesEs(mes)}`,
      esperado: { ...esp },
      reportado: fila.porMes[mes] || CERO_CELDA,
      esTotal: false,
    }));
    rows.push({
      clave: 'acumulado',
      etiqueta: `Acumulado (${meses.length} ${meses.length === 1 ? 'mes' : 'meses'})`,
      esperado: {
        ingresos: esp.ingresos * meses.length,
        egresos: esp.egresos * meses.length,
        utilidad: esp.utilidad * meses.length,
      },
      reportado: sumarCeldasMeses(fila, meses),
      esTotal: true,
    });
    return rows;
  }, [informe, esperadosPorSede, esperadoTotal, sedeFoco, meses]);

  return (
    <div className="flex flex-col">
      <div className="px-5 sm:px-6 py-3 flex flex-wrap items-end gap-4 bg-indigo-50 border-b border-indigo-100">
        <div>
          <label className="text-[9px] uppercase font-bold text-indigo-700 tracking-wider block mb-1">
            Hasta el mes
          </label>
          <input
            type="month"
            value={mesHasta}
            onChange={(e) => setMesHasta(e.target.value)}
            className="bg-white border border-indigo-200 rounded-lg px-3 py-1.5 text-xs font-bold text-gray-800"
          />
        </div>
        <div>
          <label className="text-[9px] uppercase font-bold text-indigo-700 tracking-wider block mb-1">
            Rango de meses
          </label>
          <select
            value={cantidadMeses}
            onChange={(e) => setCantidadMeses(Number(e.target.value))}
            className="bg-white border border-indigo-200 rounded-lg px-3 py-1.5 text-xs font-bold text-gray-800 cursor-pointer"
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                Últimos {n} {n === 1 ? 'mes' : 'meses'}
              </option>
            ))}
          </select>
        </div>

        {vista === 'por_sede' && informe && (
          <div>
            <label className="text-[9px] uppercase font-bold text-indigo-700 tracking-wider block mb-1">
              Periodo a comparar
            </label>
            <select
              value={mesFoco}
              onChange={(e) => setMesFoco(e.target.value)}
              className="bg-white border border-indigo-200 rounded-lg px-3 py-1.5 text-xs font-bold text-gray-800 cursor-pointer"
            >
              <option value="acumulado">Acumulado del periodo</option>
              {meses.map((mes) => (
                <option key={mes} value={mes}>
                  {formatMesColumna(mes)} — {formatMesEs(mes)}
                </option>
              ))}
            </select>
          </div>
        )}

        {vista === 'por_meses' && informe && (
          <div>
            <label className="text-[9px] uppercase font-bold text-indigo-700 tracking-wider block mb-1">
              Sede
            </label>
            <select
              value={sedeFoco}
              onChange={(e) => setSedeFoco(e.target.value)}
              className="bg-white border border-indigo-200 rounded-lg px-3 py-1.5 text-xs font-bold text-gray-800 cursor-pointer max-w-[220px]"
            >
              <option value="total">Total filial</option>
              {informe.filas.map((f) => (
                <option key={f.sedeId} value={f.sedeId}>
                  {f.sedeNombre}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex rounded-lg border border-indigo-200 overflow-hidden bg-white">
          <button
            type="button"
            onClick={() => setVista('por_sede')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider transition cursor-pointer ${
              vista === 'por_sede' ? 'bg-indigo-700 text-white' : 'text-indigo-600 hover:bg-indigo-50'
            }`}
          >
            <Columns3 className="w-3.5 h-3.5" />
            Por sede
          </button>
          <button
            type="button"
            onClick={() => setVista('por_meses')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider transition cursor-pointer border-l border-indigo-200 ${
              vista === 'por_meses' ? 'bg-indigo-700 text-white' : 'text-indigo-600 hover:bg-indigo-50'
            }`}
          >
            <CalendarRange className="w-3.5 h-3.5" />
            Por meses
          </button>
        </div>

        <button
          type="button"
          onClick={cargar}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-50 ml-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>

        {informe && (
          <p className="w-full text-[10px] text-indigo-600 font-semibold flex items-center gap-1.5">
            <Scale className="w-3.5 h-3.5" />
            {formatMesEs(informe.mesDesde)} — {formatMesEs(informe.mesHasta)} · Esperado = objetivo
            mensual de inputs/outputs
            {mesFoco === 'acumulado' && vista === 'por_sede'
              ? ` × ${meses.length} ${meses.length === 1 ? 'mes' : 'meses'}`
              : ''}{' '}
            · Reportado = estado de resultados real
          </p>
        )}
      </div>

      {loading && !informe ? (
        <div className="flex flex-col items-center justify-center py-24 text-gray-400">
          <div className="w-10 h-10 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold mt-4">Calculando comparativo…</p>
        </div>
      ) : !informe ? (
        <div className="p-12 text-center text-sm text-gray-500">No se pudo cargar el comparativo.</div>
      ) : (
        <div className="overflow-x-auto p-1.5 sm:p-3">
          <table className="w-full min-w-[1180px] text-[11px] border-collapse">
            <thead>
              <tr className="bg-indigo-800 text-white">
                <th className="sticky left-0 z-20 bg-indigo-800 text-left px-4 py-2 font-black uppercase tracking-wider min-w-[160px] border-r border-white/20">
                  {vista === 'por_sede' ? 'Sede' : 'Mes'}
                </th>
                <th className="px-3 py-2 text-center font-black border-r border-white/10" colSpan={3}>
                  Ingresos
                </th>
                <th className="px-3 py-2 text-center font-black border-r border-white/10" colSpan={3}>
                  Egresos
                </th>
                <th className="px-3 py-2 text-center font-black border-r border-white/10" colSpan={3}>
                  Utilidad
                </th>
                <th className="px-3 py-2 text-center font-black min-w-[80px]">% Util.</th>
              </tr>
              <tr className="bg-indigo-700 text-indigo-100 text-[9px] uppercase tracking-wider">
                <th className="sticky left-0 z-20 bg-indigo-700 px-4 py-1.5 border-r border-white/20" />
                <th className="px-3 py-1.5 text-right font-bold">Esperado</th>
                <th className="px-3 py-1.5 text-right font-bold">Reportado</th>
                <th className="px-3 py-1.5 text-right font-bold border-r border-white/10">Dif.</th>
                <th className="px-3 py-1.5 text-right font-bold">Esperado</th>
                <th className="px-3 py-1.5 text-right font-bold">Reportado</th>
                <th className="px-3 py-1.5 text-right font-bold border-r border-white/10">Dif.</th>
                <th className="px-3 py-1.5 text-right font-bold">Esperada</th>
                <th className="px-3 py-1.5 text-right font-bold">Reportada</th>
                <th className="px-3 py-1.5 text-right font-bold border-r border-white/10">Dif.</th>
                <th className="px-3 py-1.5 text-right font-bold">Cumpl.</th>
              </tr>
            </thead>
            <tbody>
              {(vista === 'por_sede'
                ? filasPorSede.map((f) => ({
                    clave: f.sedeId,
                    etiqueta: f.esTotal ? 'Total filial' : f.sedeNombre,
                    esperado: f.esperado,
                    reportado: f.reportado,
                    esTotal: f.esTotal,
                  }))
                : filasPorMeses.map((f) => ({
                    clave: f.clave,
                    etiqueta: f.etiqueta,
                    esperado: f.esperado,
                    reportado: f.reportado,
                    esTotal: f.esTotal,
                  }))
              ).map((f) => {
                const difIngresos = f.reportado.ingresos - f.esperado.ingresos;
                const difEgresos = f.reportado.egresos - f.esperado.egresos;
                const deltaUtil = f.reportado.resultado - f.esperado.utilidad;
                const pctUtil = cumplimiento(f.reportado.resultado, f.esperado.utilidad);
                const rowBg = f.esTotal ? 'bg-indigo-50 font-bold' : 'hover:bg-gray-50';
                return (
                  <tr key={f.clave} className={`border-b border-gray-100 ${rowBg}`}>
                    <td
                      className={`sticky left-0 z-10 bg-inherit px-4 py-1.5 border-r border-gray-100 ${
                        f.esTotal ? 'font-black text-indigo-900' : 'font-semibold text-gray-700'
                      }`}
                    >
                      {f.etiqueta}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums text-gray-500">
                      {formatMonto(f.esperado.ingresos)}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums text-gray-800">
                      {formatMonto(f.reportado.ingresos)}
                    </td>
                    <td className={`px-3 py-1.5 text-right font-mono tabular-nums border-r border-gray-50 ${colorDelta(difIngresos)}`}>
                      {formatDelta(difIngresos)}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums text-gray-500">
                      {formatMonto(f.esperado.egresos)}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums text-gray-800">
                      {formatMonto(f.reportado.egresos)}
                    </td>
                    <td className={`px-3 py-1.5 text-right font-mono tabular-nums border-r border-gray-50 ${colorDeltaInverso(difEgresos)}`}>
                      {formatDelta(difEgresos)}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums text-gray-500">
                      {formatMonto(f.esperado.utilidad)}
                    </td>
                    <td className={`px-3 py-1.5 text-right font-mono tabular-nums ${colorDelta(f.reportado.resultado)}`}>
                      {formatMonto(f.reportado.resultado)}
                    </td>
                    <td className={`px-3 py-1.5 text-right font-mono tabular-nums font-bold border-r border-gray-50 ${colorDelta(deltaUtil)}`}>
                      {formatDelta(deltaUtil)}
                    </td>
                    <td className={`px-3 py-1.5 text-right font-mono tabular-nums ${colorDelta(deltaUtil)}`}>
                      {formatPct(pctUtil)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-3 px-2 text-[10px] text-gray-500">
            Dif. = Reportado − Esperado en cada sección. En ingresos y utilidad, verde = supera el
            objetivo; en egresos, verde = se gastó menos de lo esperado. Cumpl. = utilidad reportada
            ÷ utilidad esperada.
          </p>
        </div>
      )}
    </div>
  );
}
