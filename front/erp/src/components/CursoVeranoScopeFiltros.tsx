/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Filtros compartidos: sede, curso y semana (dentro del rango del curso).
 */

import { useEffect, useMemo, type ReactNode } from 'react';
import type { Sede } from '../types';
import type { CursoVerano } from '../api/cursosVeranoMappers';
import { etiquetaSemana } from '../utils/semanaISO';
import {
  TODAS_SEDES_CV,
  TODOS_CURSOS_CV,
  semanasDisponiblesCursos,
  semanaInicialScope,
} from '../utils/cursoVeranoEstadoResultados';

interface CursoVeranoScopeFiltrosProps {
  sedes: Sede[];
  sedeId: string;
  onSedeIdChange: (id: string) => void;
  sedeBloqueada?: boolean;
  permiteTodasSedes?: boolean;
  cursos: CursoVerano[];
  cursoId: string;
  onCursoIdChange: (id: string) => void;
  semana: string;
  onSemanaChange: (semana: string) => void;
  acento?: 'amber' | 'violet' | 'sky';
  extra?: ReactNode;
}

export default function CursoVeranoScopeFiltros({
  sedes,
  sedeId,
  onSedeIdChange,
  sedeBloqueada = false,
  permiteTodasSedes = true,
  cursos,
  cursoId,
  onCursoIdChange,
  semana,
  onSemanaChange,
  acento = 'amber',
  extra,
}: CursoVeranoScopeFiltrosProps) {
  const cursosVisibles = useMemo(() => {
    if (cursoId === TODOS_CURSOS_CV) return cursos;
    const uno = cursos.find((c) => c.id === cursoId);
    return uno ? [uno] : cursos;
  }, [cursos, cursoId]);

  const semanas = useMemo(() => semanasDisponiblesCursos(cursosVisibles), [cursosVisibles]);

  useEffect(() => {
    if (semanas.length > 0 && !semanas.includes(semana)) {
      onSemanaChange(semanaInicialScope(cursosVisibles, semanas));
    }
  }, [semanas, semana, onSemanaChange, cursosVisibles]);

  useEffect(() => {
    if (cursoId !== TODOS_CURSOS_CV && cursos.length > 0 && !cursos.some((c) => c.id === cursoId)) {
      onCursoIdChange(cursos.length > 1 ? TODOS_CURSOS_CV : (cursos[0]?.id ?? TODOS_CURSOS_CV));
    }
  }, [cursos, cursoId, onCursoIdChange]);

  const tone =
    acento === 'violet'
      ? 'border-violet-200 text-violet-800'
      : acento === 'sky'
        ? 'border-sky-200 text-sky-800'
        : 'border-amber-200 text-amber-800';

  const sinFechas =
    cursosVisibles.length > 0 &&
    cursosVisibles.every((c) => !c.fechaInicio || !c.fechaFin);

  return (
    <div className="flex flex-wrap items-end gap-4 p-4 rounded-2xl bg-white/60 border border-gray-100">
      <div>
        <label className={`text-[9px] uppercase font-bold tracking-wider block mb-1 ${tone}`}>
          Sede
        </label>
        <select
          value={sedeId}
          onChange={(e) => onSedeIdChange(e.target.value)}
          disabled={sedeBloqueada && sedes.length <= 1}
          className="bg-white border rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer min-w-[180px]"
        >
          {permiteTodasSedes && sedes.length > 1 && (
            <option value={TODAS_SEDES_CV}>Todas las sedes</option>
          )}
          {sedes.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nombre}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className={`text-[9px] uppercase font-bold tracking-wider block mb-1 ${tone}`}>
          Curso de verano
        </label>
        <select
          value={cursoId}
          onChange={(e) => onCursoIdChange(e.target.value)}
          disabled={cursos.length === 0}
          className="bg-white border rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer min-w-[200px] max-w-[280px]"
        >
          {cursos.length > 1 && <option value={TODOS_CURSOS_CV}>Todos los cursos</option>}
          {cursos.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className={`text-[9px] uppercase font-bold tracking-wider block mb-1 ${tone}`}>
          Semana del curso
        </label>
        <select
          value={semana}
          onChange={(e) => onSemanaChange(e.target.value)}
          disabled={semanas.length === 0}
          className="bg-white border rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer min-w-[240px]"
        >
          {semanas.length === 0 ? (
            <option value="">Sin semanas en el periodo</option>
          ) : (
            semanas.map((s) => (
              <option key={s} value={s}>
                {etiquetaSemana(s)}
              </option>
            ))
          )}
        </select>
        {sinFechas && (
          <p className="text-[10px] text-amber-700 mt-0.5">
            Define fecha inicio y fin en el curso para habilitar semanas.
          </p>
        )}
      </div>

      {extra}
    </div>
  );
}
