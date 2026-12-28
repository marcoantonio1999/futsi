/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import type { Sede } from '../types';
import type { CursoVerano } from '../api/cursosVeranoMappers';
import { ApiService } from '../api';
import type { EstadoResultadosEsperadosCurso } from '../api/cursoVeranoExtrasMappers';
import CursoVeranoVariablesPanel from './CursoVeranoVariablesPanel';
import CursoVeranoScopeFiltros from './CursoVeranoScopeFiltros';
import EstadoResultadosCursoVeranoVista from './EstadoResultadosCursoVeranoVista';
import {
  TODAS_SEDES_CV,
  TODOS_CURSOS_CV,
  filtrosApiCursoVerano,
  listarCursosEnScope,
  cursosFiltradosPorScope,
  semanasDisponiblesCursos,
  semanaInicialScope,
  agregarEstadosEsperadosCurso,
} from '../utils/cursoVeranoEstadoResultados';
import { BarChart3, Loader2, SlidersHorizontal } from 'lucide-react';

interface CursoVeranoEstadoEsperadoPanelProps {
  /** Modo página: filtros propios de sede/curso/semana. */
  sedes?: Sede[];
  sedeInicial?: string;
  sedeBloqueada?: boolean;
  /** Modo embebido (pagos): curso fijo. */
  curso?: CursoVerano;
  sedeId?: string;
  refreshKey?: number;
  puedeVerReportes?: boolean;
  puedeVerInputs?: boolean;
  puedeGestionarInputs?: boolean;
  puedeVerOutputs?: boolean;
  puedeGestionarOutputs?: boolean;
  soloResultado?: boolean;
}

type SubTab = 'resultado' | 'inputs' | 'outputs';

export default function CursoVeranoEstadoEsperadoPanel({
  sedes = [],
  sedeInicial = '',
  sedeBloqueada = false,
  curso: cursoFijo,
  sedeId: sedeIdFijo,
  refreshKey = 0,
  puedeVerReportes = true,
  puedeVerInputs = true,
  puedeGestionarInputs = false,
  puedeVerOutputs = true,
  puedeGestionarOutputs = false,
  soloResultado = false,
}: CursoVeranoEstadoEsperadoPanelProps) {
  const modoScope = soloResultado && sedes.length > 0;

  const [sedeId, setSedeId] = useState(
    sedeInicial || sedeIdFijo || sedes[0]?.id || TODAS_SEDES_CV
  );
  const [cursoId, setCursoId] = useState(cursoFijo?.id ?? TODOS_CURSOS_CV);
  const [cursos, setCursos] = useState<CursoVerano[]>(cursoFijo ? [cursoFijo] : []);
  const [semana, setSemana] = useState('');
  const [estado, setEstado] = useState<EstadoResultadosEsperadosCurso | null>(null);
  const [loading, setLoading] = useState(false);
  const [cfgRefresh, setCfgRefresh] = useState(0);

  const subTabsDisponibles = useMemo(() => {
    if (soloResultado) return ['resultado'] as SubTab[];
    const tabs: SubTab[] = [];
    if (puedeVerReportes) tabs.push('resultado');
    if (puedeVerInputs) tabs.push('inputs');
    if (puedeVerOutputs) tabs.push('outputs');
    return tabs;
  }, [soloResultado, puedeVerReportes, puedeVerInputs, puedeVerOutputs]);

  const [subTab, setSubTab] = useState<SubTab>(subTabsDisponibles[0] ?? 'resultado');

  useEffect(() => {
    if (subTabsDisponibles.length > 0 && !subTabsDisponibles.includes(subTab)) {
      setSubTab(subTabsDisponibles[0]);
    }
  }, [subTabsDisponibles, subTab]);

  useEffect(() => {
    if (!modoScope) return;
    if (sedeInicial) setSedeId(sedeInicial);
  }, [sedeInicial, modoScope]);

  useEffect(() => {
    if (cursoFijo) return;
    if (!modoScope) return;
    void listarCursosEnScope(sedeId, sedes).then((lista) => {
      setCursos(lista);
      setCursoId(lista.length > 1 ? TODOS_CURSOS_CV : (lista[0]?.id ?? TODOS_CURSOS_CV));
    });
  }, [sedeId, sedes, refreshKey, modoScope, cursoFijo]);

  const cursosActivos = useMemo(() => {
    if (cursoFijo) return [cursoFijo];
    return cursosFiltradosPorScope(cursos, cursoId);
  }, [cursoFijo, cursos, cursoId]);

  useEffect(() => {
    const semanas = semanasDisponiblesCursos(cursosActivos);
    if (semanas.length > 0) setSemana(semanaInicialScope(cursosActivos, semanas));
  }, [cursosActivos]);

  const cargar = useCallback(async () => {
    if (!semana) return;
    setLoading(true);
    try {
      const api = filtrosApiCursoVerano(
        modoScope ? sedeId : sedeIdFijo || '',
        modoScope ? cursoId : cursoFijo?.id ?? ''
      );
      const targets =
        modoScope && cursoId === TODOS_CURSOS_CV
          ? cursosActivos
          : cursosActivos.length > 0
            ? cursosActivos
            : cursoFijo
              ? [cursoFijo]
              : [];

      if (targets.length === 0) {
        setEstado(null);
        return;
      }

      if (targets.length === 1) {
        const data = await ApiService.getEstadoResultadosEsperadosCursoVerano({
          ...api,
          cursoVeranoId: targets[0].id,
          semana,
        });
        setEstado(data);
      } else {
        const estados = await Promise.all(
          targets.map((c) =>
            ApiService.getEstadoResultadosEsperadosCursoVerano({
              ...api,
              cursoVeranoId: c.id,
              semana,
            }).catch(() => null)
          )
        );
        const validos = estados.filter((e): e is EstadoResultadosEsperadosCurso => e != null);
        setEstado(validos.length ? agregarEstadosEsperadosCurso(validos) : null);
      }
    } catch {
      setEstado(null);
    } finally {
      setLoading(false);
    }
  }, [
    semana,
    modoScope,
    sedeId,
    sedeIdFijo,
    cursoId,
    cursoFijo,
    cursosActivos,
  ]);

  useEffect(() => {
    if (subTab === 'resultado' || soloResultado) void cargar();
  }, [cargar, refreshKey, cfgRefresh, subTab, soloResultado]);

  const cursoParaVariables = cursoFijo ?? cursosActivos[0];

  return (
    <div className="space-y-5">
      {!soloResultado && (
        <div className="flex flex-wrap gap-2 border-b border-gray-100 pb-3">
          {(
            [
              { id: 'resultado' as SubTab, label: 'Estado esperado', icon: BarChart3 },
              { id: 'inputs' as SubTab, label: 'Inputs', icon: SlidersHorizontal },
              { id: 'outputs' as SubTab, label: 'Outputs', icon: SlidersHorizontal },
            ] as const
          )
            .filter((t) => subTabsDisponibles.includes(t.id))
            .map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                  subTab === id
                    ? 'bg-amber-500 border-amber-500 text-white'
                    : 'bg-white border-gray-200 text-gray-600'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
        </div>
      )}

      {(soloResultado || subTab === 'resultado') && puedeVerReportes && (
        <>
          {modoScope ? (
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
              acento="amber"
              extra={
                <button
                  type="button"
                  onClick={() => void cargar()}
                  disabled={loading || !semana}
                  className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-amber-200 bg-white text-amber-800 hover:bg-amber-50 cursor-pointer disabled:opacity-50"
                >
                  Recalcular
                </button>
              }
            />
          ) : cursoFijo ? (
            <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-100">
              <p className="text-sm font-bold text-amber-900">{cursoFijo.nombre}</p>
            </div>
          ) : null}

          {loading ? (
            <div className="py-16 text-center text-gray-400">
              <Loader2 className="w-8 h-8 animate-spin mx-auto" />
            </div>
          ) : !semana && modoScope ? (
            <p className="text-sm text-gray-400 py-8 text-center">
              Configura las fechas del curso para seleccionar una semana.
            </p>
          ) : !estado ? (
            <p className="text-sm text-gray-400 py-8 text-center">
              No se pudo calcular el estado esperado.
            </p>
          ) : (
            <EstadoResultadosCursoVeranoVista
              estado={estado}
              cursoNombre={
                modoScope && cursoId === TODOS_CURSOS_CV
                  ? `${cursosActivos.length} cursos`
                  : cursoFijo?.nombre
              }
            />
          )}
        </>
      )}

      {!soloResultado && subTab === 'inputs' && puedeVerInputs && cursoParaVariables && (
        <CursoVeranoVariablesPanel
          curso={cursoParaVariables}
          tipo="inputs"
          acento="emerald"
          onCambio={() => setCfgRefresh((k) => k + 1)}
          puedeGestionar={puedeGestionarInputs}
        />
      )}

      {!soloResultado && subTab === 'outputs' && puedeVerOutputs && cursoParaVariables && (
        <CursoVeranoVariablesPanel
          curso={cursoParaVariables}
          tipo="outputs"
          acento="rose"
          onCambio={() => setCfgRefresh((k) => k + 1)}
          puedeGestionar={puedeGestionarOutputs}
        />
      )}
    </div>
  );
}
