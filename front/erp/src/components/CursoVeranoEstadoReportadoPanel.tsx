/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Gerencia → Curso de verano — estado de resultados reportado (real).
 */

import { useState, useEffect, useCallback } from 'react';
import type { Sede } from '../types';
import { ApiService } from '../api';
import type { ResumenFinancieroCursoVerano } from '../api/cursoVeranoExtrasMappers';
import CursoVeranoScopeFiltros from './CursoVeranoScopeFiltros';
import { formatMonto } from '../constants/pagos';
import { rangoSemanaISO } from '../utils/semanaISO';
import {
  TODAS_SEDES_CV,
  TODOS_CURSOS_CV,
  filtrosApiCursoVerano,
  listarCursosEnScope,
  semanaInicialScope,
  semanasDisponiblesCursos,
  cursosFiltradosPorScope,
  etiquetaConceptoIngreso,
} from '../utils/cursoVeranoEstadoResultados';
import { RefreshCw, Loader2, Wallet, Receipt, TrendingDown } from 'lucide-react';

interface CursoVeranoEstadoReportadoPanelProps {
  sedes: Sede[];
  sedeInicial: string;
  sedeBloqueada?: boolean;
  refreshKey?: number;
}

export default function CursoVeranoEstadoReportadoPanel({
  sedes,
  sedeInicial,
  sedeBloqueada = false,
  refreshKey = 0,
}: CursoVeranoEstadoReportadoPanelProps) {
  const [sedeId, setSedeId] = useState(sedeInicial || sedes[0]?.id || TODAS_SEDES_CV);
  const [cursoId, setCursoId] = useState(TODOS_CURSOS_CV);
  const [cursos, setCursos] = useState<Awaited<ReturnType<typeof listarCursosEnScope>>>([]);
  const [semana, setSemana] = useState('');
  const [resumen, setResumen] = useState<ResumenFinancieroCursoVerano | null>(null);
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

  useEffect(() => {
    const scope = cursosFiltradosPorScope(cursos, cursoId);
    const semanas = semanasDisponiblesCursos(scope);
    if (semanas.length > 0) setSemana(semanaInicialScope(scope, semanas));
  }, [cursos, cursoId]);

  const cargar = useCallback(async () => {
    if (!semana) return;
    setLoading(true);
    try {
      const rango = rangoSemanaISO(semana);
      const data = await ApiService.getResumenFinancieroCursoVerano({
        ...filtrosApiCursoVerano(sedeId, cursoId),
        desde: rango.desde,
        hasta: rango.hasta,
      });
      setResumen(data);
    } catch {
      setResumen(null);
    } finally {
      setLoading(false);
    }
  }, [sedeId, cursoId, semana]);

  useEffect(() => {
    void cargar();
  }, [cargar, refreshKey]);

  const ingresosConcepto =
    resumen?.ingresos.porConcepto.length
      ? resumen.ingresos.porConcepto
      : resumen?.pagos.porConcepto ?? [];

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
        semana={semana}
        onSemanaChange={setSemana}
        acento="violet"
        extra={
          <button
            type="button"
            onClick={() => void cargar()}
            disabled={loading || !semana}
            className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-violet-200 bg-white text-violet-700 hover:bg-violet-50 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        }
      />

      {loading ? (
        <div className="py-16 text-center text-gray-400">
          <Loader2 className="w-8 h-8 animate-spin mx-auto" />
        </div>
      ) : !semana ? (
        <p className="text-sm text-gray-400 py-8 text-center">
          Configura las fechas del curso para seleccionar una semana.
        </p>
      ) : !resumen ? (
        <p className="text-sm text-gray-400 py-8 text-center">
          No se pudo cargar el estado reportado.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
              <p className="text-[10px] uppercase font-bold text-emerald-700 tracking-wider flex items-center gap-1">
                <Wallet className="w-3 h-3" /> Ingresos reportados
              </p>
              <p className="text-2xl font-black text-emerald-900">{formatMonto(resumen.real.ingresos)}</p>
            </div>
            <div className="rounded-2xl border border-rose-100 bg-rose-50/60 p-4">
              <p className="text-[10px] uppercase font-bold text-rose-700 tracking-wider">Egresos reportados</p>
              <p className="text-2xl font-black text-rose-900">{formatMonto(resumen.real.egresos)}</p>
            </div>
            <div className="rounded-2xl border-2 border-violet-200 bg-violet-50/80 p-4">
              <p className="text-[10px] uppercase font-bold text-violet-800 tracking-wider">Resultado neto</p>
              <p className="text-2xl font-black text-violet-900">{formatMonto(resumen.real.neto)}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-emerald-100 overflow-hidden">
              <div className="px-4 py-2 bg-emerald-50 border-b border-emerald-100 flex items-center justify-between">
                <h5 className="text-xs font-black text-emerald-800 uppercase flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5" /> Ingresos por concepto
                </h5>
                <span className="text-xs font-bold text-emerald-900">
                  {formatMonto(resumen.ingresos.total || resumen.real.ingresos)}
                </span>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-emerald-50 text-[10px] uppercase text-emerald-700">
                    <th className="px-4 py-2 text-left font-bold">Concepto</th>
                    <th className="px-4 py-2 text-right font-bold">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {ingresosConcepto.length === 0 ? (
                    <tr>
                      <td colSpan={2} className="px-4 py-6 text-center text-gray-400">
                        Sin ingresos en el periodo.
                      </td>
                    </tr>
                  ) : (
                    ingresosConcepto.map((p) => (
                      <tr key={p.concepto} className="border-t border-gray-50">
                        <td className="px-4 py-2 font-semibold text-gray-700">
                          {etiquetaConceptoIngreso(p.concepto)}
                        </td>
                        <td className="px-4 py-2 text-right font-bold">{formatMonto(p.total)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              {resumen.pagos.totalDescuentos > 0 && (
                <div className="px-4 py-2 border-t border-emerald-100 bg-emerald-50/40 text-xs text-amber-800 font-semibold">
                  Descuentos aplicados: {formatMonto(resumen.pagos.totalDescuentos)}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-rose-100 overflow-hidden">
              <div className="px-4 py-2 bg-rose-50 border-b border-rose-100 flex items-center justify-between">
                <h5 className="text-xs font-black text-rose-800 uppercase flex items-center gap-1.5">
                  <TrendingDown className="w-3.5 h-3.5" /> Egresos por concepto
                </h5>
                <span className="text-xs font-bold text-rose-900">
                  {formatMonto(resumen.egresos.total || resumen.real.egresos)}
                </span>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-rose-50 text-[10px] uppercase text-rose-700">
                    <th className="px-4 py-2 text-left font-bold">Concepto</th>
                    <th className="px-4 py-2 text-right font-bold">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {resumen.egresos.porConcepto.length === 0 ? (
                    <tr>
                      <td colSpan={2} className="px-4 py-6 text-center text-gray-400">
                        Sin egresos en el periodo.
                      </td>
                    </tr>
                  ) : (
                    resumen.egresos.porConcepto.map((p) => (
                      <tr key={p.concepto} className="border-t border-gray-50">
                        <td className="px-4 py-2 font-semibold text-gray-700">{p.concepto}</td>
                        <td className="px-4 py-2 text-right font-bold">{formatMonto(p.total)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {resumen.cursos.length > 1 && (
              <div className="lg:col-span-2 rounded-2xl border border-violet-100 overflow-hidden">
                <div className="px-4 py-2 bg-violet-50 border-b border-violet-100">
                  <h5 className="text-xs font-black text-violet-800 uppercase">Por curso</h5>
                </div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-violet-50 text-[10px] uppercase text-violet-700">
                      <th className="px-4 py-2 text-left font-bold">Curso</th>
                      <th className="px-4 py-2 text-right font-bold">Ing.</th>
                      <th className="px-4 py-2 text-right font-bold">Egr.</th>
                      <th className="px-4 py-2 text-right font-bold">Neto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resumen.cursos.map((c) => (
                      <tr key={c.cursoVeranoId} className="border-t border-gray-50">
                        <td className="px-4 py-2 font-semibold text-gray-700">{c.nombre}</td>
                        <td className="px-4 py-2 text-right">{formatMonto(c.ingresos)}</td>
                        <td className="px-4 py-2 text-right">{formatMonto(c.egresos)}</td>
                        <td className="px-4 py-2 text-right font-bold">{formatMonto(c.neto)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
