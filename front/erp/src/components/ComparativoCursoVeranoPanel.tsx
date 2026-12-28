/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Comparativo estado de resultados ESPERADO vs REPORTADO — curso de verano (semanal).
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import type { Sede } from '../types';
import { ApiService } from '../api';
import CursoVeranoScopeFiltros from './CursoVeranoScopeFiltros';
import { formatMonto } from '../constants/pagos';
import { rangoSemanaISO, etiquetaSemana } from '../utils/semanaISO';
import {
  TODAS_SEDES_CV,
  TODOS_CURSOS_CV,
  filtrosApiCursoVerano,
  listarCursosEnScope,
  cursosFiltradosPorScope,
  semanasDisponiblesCursos,
  semanaInicialScope,
  semanasHastaEnCurso,
  agregarEstadosEsperadosCurso,
} from '../utils/cursoVeranoEstadoResultados';
import { RefreshCw, Scale, Loader2, CalendarRange } from 'lucide-react';

interface ComparativoCursoVeranoPanelProps {
  sedes: Sede[];
  sedeInicial: string;
  sedeBloqueada?: boolean;
  refreshKey?: number;
}

interface FilaComparativo {
  semana: string;
  etiqueta: string;
  esperado: { ingresos: number; egresos: number; utilidad: number };
  reportado: { ingresos: number; egresos: number; neto: number };
  esTotal: boolean;
}

function colorDelta(valor: number): string {
  if (valor > 0) return 'text-emerald-700';
  if (valor < 0) return 'text-red-600';
  return 'text-gray-500';
}

function colorDeltaInverso(valor: number): string {
  if (valor > 0) return 'text-red-600';
  if (valor < 0) return 'text-emerald-700';
  return 'text-gray-500';
}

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

export default function ComparativoCursoVeranoPanel({
  sedes,
  sedeInicial,
  sedeBloqueada = false,
  refreshKey = 0,
}: ComparativoCursoVeranoPanelProps) {
  const [sedeId, setSedeId] = useState(sedeInicial || sedes[0]?.id || TODAS_SEDES_CV);
  const [cursoId, setCursoId] = useState(TODOS_CURSOS_CV);
  const [cursos, setCursos] = useState<Awaited<ReturnType<typeof listarCursosEnScope>>>([]);
  const [semanaHasta, setSemanaHasta] = useState('');
  const [semanaFoco, setSemanaFoco] = useState<string>('acumulado');
  const [filas, setFilas] = useState<FilaComparativo[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (sedeInicial) setSedeId(sedeInicial);
  }, [sedeInicial]);

  useEffect(() => {
    void listarCursosEnScope(sedeId, sedes).then((lista) => {
      setCursos(lista);
      setCursoId(lista.length > 1 ? TODOS_CURSOS_CV : (lista[0]?.id ?? TODOS_CURSOS_CV));
    });
  }, [sedeId, sedes, refreshKey]);

  const cursosActivos = useMemo(
    () => cursosFiltradosPorScope(cursos, cursoId),
    [cursos, cursoId]
  );

  const semanasCurso = useMemo(
    () => semanasDisponiblesCursos(cursosActivos),
    [cursosActivos]
  );

  useEffect(() => {
    if (semanasCurso.length > 0) {
      setSemanaHasta(semanaInicialScope(cursosActivos, semanasCurso));
    }
  }, [semanasCurso, cursosActivos]);

  const semanas = useMemo(
    () => semanasHastaEnCurso(semanasCurso, semanaHasta),
    [semanasCurso, semanaHasta]
  );

  const cargarEsperadoSemana = useCallback(
    async (sem: string) => {
      const api = filtrosApiCursoVerano(sedeId, cursoId);
      if (cursoId === TODOS_CURSOS_CV && cursosActivos.length > 0) {
        const estados = await Promise.all(
          cursosActivos.map((c) =>
            ApiService.getEstadoResultadosEsperadosCursoVerano({
              ...api,
              cursoVeranoId: c.id,
              semana: sem,
            }).catch(() => null)
          )
        );
        const validos = estados.filter((e) => e != null);
        const agg = validos.length ? agregarEstadosEsperadosCurso(validos) : null;
        return {
          ingresos: agg?.ingresos.total ?? 0,
          egresos: agg?.egresos.total ?? 0,
          utilidad: agg?.utilidadEsperada ?? 0,
        };
      }
      const esp = await ApiService.getEstadoResultadosEsperadosCursoVerano({
        ...api,
        cursoVeranoId: cursosActivos[0]?.id,
        semana: sem,
      }).catch(() => null);
      return {
        ingresos: esp?.ingresos.total ?? 0,
        egresos: esp?.egresos.total ?? 0,
        utilidad: esp?.utilidadEsperada ?? 0,
      };
    },
    [sedeId, cursoId, cursosActivos]
  );

  const cargarReportadoSemana = useCallback(
    async (sem: string) => {
      const rango = rangoSemanaISO(sem);
      const rep = await ApiService.getResumenFinancieroCursoVerano({
        ...filtrosApiCursoVerano(sedeId, cursoId),
        desde: rango.desde,
        hasta: rango.hasta,
      }).catch(() => null);
      return {
        ingresos: rep?.real.ingresos ?? 0,
        egresos: rep?.real.egresos ?? 0,
        neto: rep?.real.neto ?? 0,
      };
    },
    [sedeId, cursoId]
  );

  const cargar = useCallback(async () => {
    if (semanas.length === 0) {
      setFilas([]);
      return;
    }
    setLoading(true);
    try {
      const resultados = await Promise.all(
        semanas.map(async (sem) => {
          const [esperado, reportado] = await Promise.all([
            cargarEsperadoSemana(sem),
            cargarReportadoSemana(sem),
          ]);
          return {
            semana: sem,
            etiqueta: etiquetaSemana(sem),
            esperado,
            reportado,
            esTotal: false,
          } satisfies FilaComparativo;
        })
      );

      const acumulado: FilaComparativo = {
        semana: 'acumulado',
        etiqueta: `Acumulado (${semanas.length} ${semanas.length === 1 ? 'semana' : 'semanas'})`,
        esperado: resultados.reduce(
          (acc, f) => ({
            ingresos: acc.ingresos + f.esperado.ingresos,
            egresos: acc.egresos + f.esperado.egresos,
            utilidad: acc.utilidad + f.esperado.utilidad,
          }),
          { ingresos: 0, egresos: 0, utilidad: 0 }
        ),
        reportado: resultados.reduce(
          (acc, f) => ({
            ingresos: acc.ingresos + f.reportado.ingresos,
            egresos: acc.egresos + f.reportado.egresos,
            neto: acc.neto + f.reportado.neto,
          }),
          { ingresos: 0, egresos: 0, neto: 0 }
        ),
        esTotal: true,
      };

      setFilas([...resultados, acumulado]);
      setSemanaFoco((prev) =>
        prev === 'acumulado' || semanas.includes(prev) ? prev : 'acumulado'
      );
    } catch {
      setFilas([]);
    } finally {
      setLoading(false);
    }
  }, [semanas, cargarEsperadoSemana, cargarReportadoSemana]);

  useEffect(() => {
    void cargar();
  }, [cargar, refreshKey]);

  const filasVista = useMemo(() => {
    if (semanaFoco === 'acumulado') {
      const total = filas.find((f) => f.esTotal);
      return total ? [total] : [];
    }
    return filas.filter((f) => f.semana === semanaFoco);
  }, [filas, semanaFoco]);

  return (
    <div className="space-y-5">
      <CursoVeranoScopeFiltros
        sedes={sedes}
        sedeId={sedeId}
        onSedeIdChange={setSedeId}
        sedeBloqueada={sedeBloqueada}
        permiteTodasSedes={sedes.length > 1 && !sedeBloqueada}
        cursos={cursos}
        cursoId={cursoId}
        onCursoIdChange={setCursoId}
        semana={semanaHasta}
        onSemanaChange={setSemanaHasta}
        acento="sky"
        extra={
          <>
            <div>
              <label className="text-[9px] uppercase font-bold text-sky-800 tracking-wider block mb-1">
                Periodo a comparar
              </label>
              <select
                value={semanaFoco}
                onChange={(e) => setSemanaFoco(e.target.value)}
                className="bg-white border border-sky-200 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer min-w-[200px]"
              >
                <option value="acumulado">
                  Acumulado (inicio del curso → semana seleccionada)
                </option>
                {semanas.map((sem) => (
                  <option key={sem} value={sem}>
                    {sem}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => void cargar()}
              disabled={loading || semanas.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-sky-200 bg-white text-sky-700 hover:bg-sky-50 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </>
        }
      />

      {loading ? (
        <div className="py-16 text-center text-gray-400">
          <Loader2 className="w-8 h-8 animate-spin mx-auto" />
        </div>
      ) : semanas.length === 0 ? (
        <p className="text-sm text-gray-400 py-8 text-center">
          Configura las fechas del curso para comparar semanas.
        </p>
      ) : filasVista.length === 0 ? (
        <p className="text-sm text-gray-400 py-8 text-center">
          No hay datos para el comparativo.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-200">
          <table className="w-full min-w-[720px] text-xs border-collapse">
            <thead>
              <tr className="bg-sky-50 border-b border-sky-100">
                <th className="px-4 py-3 text-left font-black text-sky-900 uppercase tracking-wider text-[10px]">
                  <span className="flex items-center gap-1.5">
                    <CalendarRange className="w-3.5 h-3.5" /> Periodo
                  </span>
                </th>
                <th className="px-3 py-3 text-right font-black text-emerald-800 uppercase text-[10px]">
                  Ing. esperado
                </th>
                <th className="px-3 py-3 text-right font-black text-emerald-800 uppercase text-[10px]">
                  Ing. reportado
                </th>
                <th className="px-3 py-3 text-right font-black text-emerald-700 uppercase text-[10px]">
                  Δ ingresos
                </th>
                <th className="px-3 py-3 text-right font-black text-rose-800 uppercase text-[10px]">
                  Egr. esperado
                </th>
                <th className="px-3 py-3 text-right font-black text-rose-800 uppercase text-[10px]">
                  Egr. reportado
                </th>
                <th className="px-3 py-3 text-right font-black text-rose-700 uppercase text-[10px]">
                  Δ egresos
                </th>
                <th className="px-3 py-3 text-right font-black text-amber-800 uppercase text-[10px]">
                  Util. esp.
                </th>
                <th className="px-3 py-3 text-right font-black text-violet-800 uppercase text-[10px]">
                  Neto rep.
                </th>
                <th className="px-3 py-3 text-right font-black text-amber-700 uppercase text-[10px]">
                  Δ resultado
                </th>
                <th className="px-3 py-3 text-right font-black text-sky-800 uppercase text-[10px]">
                  % Cumpl. ing.
                </th>
              </tr>
            </thead>
            <tbody>
              {filasVista.map((fila) => {
                const deltaIng = fila.reportado.ingresos - fila.esperado.ingresos;
                const deltaEgr = fila.reportado.egresos - fila.esperado.egresos;
                const deltaRes = fila.reportado.neto - fila.esperado.utilidad;
                const pctIng = cumplimiento(fila.reportado.ingresos, fila.esperado.ingresos);
                return (
                  <tr
                    key={fila.semana}
                    className={`border-b border-gray-50 ${fila.esTotal ? 'bg-amber-50/50 font-bold' : ''}`}
                  >
                    <td className="px-4 py-3 font-semibold text-gray-800">
                      <span className="flex items-center gap-1.5">
                        {fila.esTotal && <Scale className="w-3.5 h-3.5 text-amber-600" />}
                        {fila.etiqueta}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-mono">{formatMonto(fila.esperado.ingresos)}</td>
                    <td className="px-3 py-3 text-right font-mono">{formatMonto(fila.reportado.ingresos)}</td>
                    <td className={`px-3 py-3 text-right font-mono font-bold ${colorDelta(deltaIng)}`}>
                      {formatDelta(deltaIng)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono">{formatMonto(fila.esperado.egresos)}</td>
                    <td className="px-3 py-3 text-right font-mono">{formatMonto(fila.reportado.egresos)}</td>
                    <td className={`px-3 py-3 text-right font-mono font-bold ${colorDeltaInverso(deltaEgr)}`}>
                      {formatDelta(deltaEgr)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono">{formatMonto(fila.esperado.utilidad)}</td>
                    <td className="px-3 py-3 text-right font-mono">{formatMonto(fila.reportado.neto)}</td>
                    <td className={`px-3 py-3 text-right font-mono font-bold ${colorDelta(deltaRes)}`}>
                      {formatDelta(deltaRes)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono">{formatPct(pctIng)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loading && filas.length > 1 && semanaFoco === 'acumulado' && (
        <div className="overflow-x-auto rounded-2xl border border-gray-100">
          <p className="px-4 py-2 text-[10px] font-black uppercase text-gray-500 bg-gray-50 border-b">
            Desglose semanal
          </p>
          <table className="w-full min-w-[600px] text-[11px]">
            <thead>
              <tr className="border-b text-[10px] uppercase text-gray-500">
                <th className="px-4 py-2 text-left">Semana</th>
                <th className="px-3 py-2 text-right">Esperado</th>
                <th className="px-3 py-2 text-right">Reportado</th>
                <th className="px-3 py-2 text-right">Δ</th>
              </tr>
            </thead>
            <tbody>
              {filas
                .filter((f) => !f.esTotal)
                .map((f) => {
                  const delta = f.reportado.neto - f.esperado.utilidad;
                  return (
                    <tr key={f.semana} className="border-b border-gray-50">
                      <td className="px-4 py-2 font-semibold">{f.semana}</td>
                      <td className="px-3 py-2 text-right">{formatMonto(f.esperado.utilidad)}</td>
                      <td className="px-3 py-2 text-right">{formatMonto(f.reportado.neto)}</td>
                      <td className={`px-3 py-2 text-right font-bold ${colorDelta(delta)}`}>
                        {formatDelta(delta)}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
