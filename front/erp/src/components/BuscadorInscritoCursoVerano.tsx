/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useRef, type KeyboardEvent } from 'react';
import { ApiService } from '../api';
import type { InscripcionCursoVerano } from '../api/cursosVeranoMappers';
import type { InscripcionCursoVeranoBusqueda } from '../api/cursosVeranoMappers';
import type { PagoCursoVerano } from '../api/cursoVeranoExtrasMappers';
import { enriquecerPagosCursoConNotas } from '../api/cursoVeranoExtrasMappers';
import { labelEstatusPago } from '../utils/pagosAlumno';
import { Search, Loader2, UserRound, X, Gift } from 'lucide-react';

export interface SeleccionInscritoCurso {
  key: number;
  inscripcion: InscripcionCursoVerano;
  historialPagos: PagoCursoVerano[];
}

let seleccionKeySeq = 0;

export async function cargarSeleccionInscrito(
  cursoId: string,
  insc: InscripcionCursoVerano
): Promise<SeleccionInscritoCurso> {
  const idCurso = insc.cursoVeranoId || cursoId;
  try {
    const [historial, notas] = await Promise.all([
      ApiService.getPagosCurso(idCurso, { inscripcionId: insc.id }),
      ApiService.listNotasPago({
        inscripcionCursoVeranoId: insc.id,
        origen: 'CURSO_VERANO',
        tipoComprobante: 'PAGO',
      }).catch(() => []),
    ]);
    seleccionKeySeq += 1;
    return {
      key: seleccionKeySeq,
      inscripcion: insc,
      historialPagos: enriquecerPagosCursoConNotas(historial, notas),
    };
  } catch {
    seleccionKeySeq += 1;
    return { key: seleccionKeySeq, inscripcion: insc, historialPagos: [] };
  }
}

function estatusClass(estatus: string): string {
  if (estatus === 'DEUDOR') return 'bg-red-50 text-red-700';
  if (estatus === 'PAUSA_AUTORIZADA') return 'bg-amber-50 text-amber-700';
  return 'bg-emerald-50 text-emerald-700';
}

interface BuscadorInscritoCursoVeranoProps {
  sedeId: string;
  /** Curso de referencia para ordenar resultados (opcional). */
  cursoIdReferencia?: string;
  onSeleccionar: (sel: SeleccionInscritoCurso) => void;
  seleccionActual?: SeleccionInscritoCurso | null;
  onLimpiar?: () => void;
  disabled?: boolean;
  refreshKey?: number;
  /** Lista completa bajo la barra (más clara para usuarios no técnicos). */
  variant?: 'dropdown' | 'lista';
}

export default function BuscadorInscritoCursoVerano({
  sedeId,
  cursoIdReferencia,
  onSeleccionar,
  seleccionActual,
  onLimpiar,
  disabled,
  refreshKey = 0,
  variant = 'dropdown',
}: BuscadorInscritoCursoVeranoProps) {
  const [query, setQuery] = useState('');
  const [sugerencias, setSugerencias] = useState<InscripcionCursoVeranoBusqueda[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingSel, setLoadingSel] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [indice, setIndice] = useState(0);
  const contenedorRef = useRef<HTMLDivElement>(null);

  const buscarEnTodaLaSede = !!sedeId;

  const buscar = useCallback(async () => {
    const q = query.trim();
    if (q.length < 2) {
      setSugerencias([]);
      return;
    }
    setLoading(true);
    try {
      const hits = await ApiService.buscarInscripcionesCursosVeranoSede(sedeId, q, {
        cursoActualId: cursoIdReferencia,
      });
      setSugerencias(hits);
    } catch {
      setSugerencias([]);
    } finally {
      setLoading(false);
    }
  }, [sedeId, query, cursoIdReferencia]);

  useEffect(() => {
    const t = setTimeout(() => void buscar(), 250);
    return () => clearTimeout(t);
  }, [buscar, refreshKey]);

  const seleccionar = async (hit: InscripcionCursoVeranoBusqueda) => {
    const { inscripcion, cursoId } = hit;
    setLoadingSel(true);
    setAbierto(false);
    if (variant === 'dropdown') setQuery('');
    try {
      onSeleccionar(await cargarSeleccionInscrito(cursoId, inscripcion));
    } finally {
      setLoadingSel(false);
    }
  };

  const esLista = variant === 'lista';
  const mostrarResultados =
    esLista ? query.trim().length >= 2 : abierto && query.trim().length >= 2 && !loadingSel;

  useEffect(() => {
    if (esLista) return;
    const onClick = (e: MouseEvent) => {
      if (contenedorRef.current && !contenedorRef.current.contains(e.target as Node)) {
        setAbierto(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [esLista]);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!mostrarResultados || !sugerencias.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndice((i) => Math.min(i + 1, sugerencias.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndice((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void seleccionar(sugerencias[indice]);
    }
  };

  const nombreSeleccionado = seleccionActual
    ? `${seleccionActual.inscripcion.nombre} ${seleccionActual.inscripcion.apellido}`.trim()
    : '';

  const filaInscrito = (hit: InscripcionCursoVeranoBusqueda, idx: number, activo: boolean) => {
    const s = hit.inscripcion;
    return (
      <button
        key={s.alumnoId ? `alumno-${s.alumnoId}` : `insc-${s.id}`}
        type="button"
        onClick={() => void seleccionar(hit)}
        disabled={loadingSel}
        className={`w-full text-left px-4 py-3 flex items-center gap-3 cursor-pointer transition disabled:opacity-60 ${
          activo
            ? 'bg-amber-50 border-l-4 border-l-amber-500'
            : 'hover:bg-amber-50/80 border-l-4 border-l-transparent'
        } ${!esLista && idx === indice ? 'bg-amber-50' : ''}`}
      >
        <UserRound className={`w-5 h-5 shrink-0 ${activo ? 'text-amber-600' : 'text-gray-400'}`} />
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold text-gray-900">
            {`${s.nombre} ${s.apellido}`.trim()}
          </p>
          <div className="flex flex-wrap gap-1.5 mt-1">
            <span className="text-xs text-gray-500">{s.modalidadLabel}</span>
            {s.estatusPago && (
              <span
                className={`text-[10px] font-bold rounded-full px-2 py-0.5 ${estatusClass(s.estatusPago)}`}
              >
                {labelEstatusPago(s.estatusPago)}
              </span>
            )}
            {s.esAlumnoAcademia && (
              <span className="text-[10px] font-bold text-emerald-700">Academia</span>
            )}
            {!s.kitBienvenidaEntregado && (
              <span className="text-[10px] text-orange-600 flex items-center gap-0.5">
                <Gift className="w-3 h-3" /> Kit pendiente
              </span>
            )}
          </div>
        </div>
        {loadingSel && seleccionActual?.inscripcion.id === s.id ? (
          <Loader2 className="w-5 h-5 text-amber-500 animate-spin shrink-0" />
        ) : null}
      </button>
    );
  };

  return (
    <div ref={contenedorRef} className="space-y-3 w-full">
      <div>
        <label className="text-sm font-bold text-gray-700 block mb-2">
          {buscarEnTodaLaSede
            ? 'Buscar participante en la sede'
            : 'Buscar participante del curso'}
        </label>
        {seleccionActual ? (
          <div className="flex items-center gap-3 rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-3">
            <UserRound className="w-6 h-6 text-amber-600 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-base font-bold text-gray-900">{nombreSeleccionado}</p>
              <p className="text-sm text-gray-600">
                {seleccionActual.inscripcion.modalidadLabel}
                {seleccionActual.inscripcion.estatusPago && (
                  <> · {labelEstatusPago(seleccionActual.inscripcion.estatusPago)}</>
                )}
                {seleccionActual.inscripcion.cursoVeranoId &&
                  cursoIdReferencia &&
                  seleccionActual.inscripcion.cursoVeranoId !== cursoIdReferencia && (
                    <> · otro curso</>
                  )}
              </p>
            </div>
            {onLimpiar && (
              <button
                type="button"
                onClick={onLimpiar}
                className="shrink-0 px-3 py-2 rounded-lg text-sm font-bold text-gray-600 hover:text-red-600 hover:bg-red-50 cursor-pointer flex items-center gap-1"
              >
                <X className="w-4 h-4" />
                Cambiar
              </button>
            )}
          </div>
        ) : (
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none" />
            <input
              value={query}
              disabled={disabled || loadingSel}
              onChange={(e) => {
                setQuery(e.target.value);
                setAbierto(true);
                setIndice(0);
              }}
              onFocus={() => setAbierto(true)}
              onKeyDown={onKeyDown}
              placeholder={
                buscarEnTodaLaSede
                  ? 'Nombre del participante en cualquier curso de verano (mín. 2 letras)…'
                  : 'Escribe el nombre del participante (mínimo 2 letras)…'
              }
              className="w-full pl-12 pr-12 py-3.5 rounded-xl border-2 border-gray-200 text-base text-gray-800 placeholder:text-gray-400 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100 disabled:opacity-60 bg-white"
            />
            {(loading || loadingSel) && (
              <Loader2 className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-amber-500 animate-spin" />
            )}
          </div>
        )}
        {!seleccionActual && !esLista && (
          <p className="text-xs text-gray-400 mt-2">
            Escribe al menos 2 letras y elige un nombre de la lista de todos los cursos de la sede.
          </p>
        )}
      </div>

      {mostrarResultados && !seleccionActual && (
        <div
          className={
            esLista
              ? 'rounded-xl border border-gray-200 bg-white overflow-hidden shadow-sm'
              : 'absolute z-20 mt-1 w-full max-h-72 overflow-y-auto rounded-xl border border-gray-100 bg-white shadow-lg divide-y divide-gray-50 relative'
          }
        >
          {loading ? (
            <p className="px-4 py-6 text-sm text-gray-400 text-center flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Buscando en todos los cursos…
            </p>
          ) : sugerencias.length === 0 ? (
            <p className="px-4 py-6 text-sm text-gray-500 text-center">
              No encontramos a nadie con ese nombre en los cursos de esta sede. ¿Quieres inscribirlo
              abajo?
            </p>
          ) : esLista ? (
            <div className="divide-y divide-gray-100 max-h-80 overflow-y-auto">
              <p className="px-4 py-2 text-xs font-bold text-gray-400 uppercase bg-gray-50">
                {sugerencias.length} resultado{sugerencias.length !== 1 ? 's' : ''} — toca un nombre
              </p>
              {sugerencias.map((hit, idx) =>
                filaInscrito(hit, idx, seleccionActual?.inscripcion.id === hit.inscripcion.id)
              )}
            </div>
          ) : (
            sugerencias.map((hit, idx) => filaInscrito(hit, idx, false))
          )}
        </div>
      )}
    </div>
  );
}
