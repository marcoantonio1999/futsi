/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef, useCallback, type KeyboardEvent } from 'react';
import { ApiService } from '../api';
import { TorneoBusquedaResultado } from '../types';
import { Search, Loader2, Users, Trophy } from 'lucide-react';

interface BuscadorTorneosProps {
  onSeleccionar: (resultado: TorneoBusquedaResultado) => void;
  disabled?: boolean;
  /** `hero` = búsqueda grande del paso Cobro; `compact` = formularios (Otros ingresos). */
  variant?: 'hero' | 'compact';
  placeholder?: string;
  /** Filtra resultados a torneos de esta sede (solo activas en catálogo). */
  sedeId?: string;
}

export default function BuscadorTorneos({
  onSeleccionar,
  disabled,
  variant = 'hero',
  placeholder = 'Buscar equipo, jugador o liga… ej. Ale',
  sedeId,
}: BuscadorTorneosProps) {
  const compact = variant === 'compact';
  const [query, setQuery] = useState('');
  const [sugerencias, setSugerencias] = useState<TorneoBusquedaResultado[]>([]);
  const [loading, setLoading] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [indiceActivo, setIndiceActivo] = useState(0);
  const contenedorRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const buscar = useCallback(
    async (q: string) => {
      if (q.trim().length < 1) {
        setSugerencias([]);
        return;
      }
      setLoading(true);
      try {
        const data = await ApiService.buscarTorneos(q, 15, sedeId || undefined);
        setSugerencias(data);
      } catch {
        setSugerencias([]);
      } finally {
        setLoading(false);
      }
    },
    [sedeId]
  );

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void buscar(query);
    }, 280);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query, buscar]);

  useEffect(() => {
    setQuery('');
    setSugerencias([]);
    setAbierto(false);
  }, [sedeId]);

  useEffect(() => {
    setIndiceActivo(0);
  }, [query, sugerencias.length]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (contenedorRef.current && !contenedorRef.current.contains(e.target as Node)) {
        setAbierto(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const seleccionar = (item: TorneoBusquedaResultado) => {
    onSeleccionar(item);
    setQuery('');
    setSugerencias([]);
    setAbierto(false);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!abierto || sugerencias.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndiceActivo((i) => Math.min(i + 1, sugerencias.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndiceActivo((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      seleccionar(sugerencias[indiceActivo]);
    } else if (e.key === 'Escape') {
      setAbierto(false);
    }
  };

  const mostrarLista = abierto && query.trim().length >= 1;

  return (
    <div
      ref={contenedorRef}
      className={`relative w-full ${compact ? '' : 'max-w-2xl mx-auto'}`}
    >
      <div
        className={
          compact
            ? 'relative rounded-xl border-2 border-amber-200/80 bg-white focus-within:ring-2 focus-within:ring-amber-100 focus-within:border-amber-400 transition'
            : 'relative shadow-lg rounded-full border border-amber-200/80 bg-white focus-within:ring-4 focus-within:ring-amber-100 focus-within:border-amber-400 transition'
        }
      >
        <Search
          className={`absolute top-1/2 -translate-y-1/2 text-gray-400 ${
            compact ? 'left-3 w-4 h-4' : 'left-5 w-5 h-5'
          }`}
        />
        <input
          id={compact ? 'input-buscador-torneos-compact' : 'input-buscador-torneos'}
          type="search"
          autoComplete="off"
          disabled={disabled}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setAbierto(true);
          }}
          onFocus={() => setAbierto(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={
            compact
              ? 'w-full pl-10 pr-10 py-2.5 rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none disabled:opacity-60'
              : 'w-full pl-14 pr-12 py-4 rounded-full text-sm font-medium text-gray-800 placeholder:text-gray-400 focus:outline-none disabled:opacity-60'
          }
        />
        {loading && (
          <Loader2
            className={`absolute top-1/2 -translate-y-1/2 text-amber-500 animate-spin ${
              compact ? 'right-3 w-4 h-4' : 'right-5 w-5 h-5'
            }`}
          />
        )}
      </div>

      {mostrarLista && (
        <ul
          className={`absolute z-50 left-0 right-0 mt-2 max-h-72 overflow-y-auto border border-gray-200 bg-white shadow-2xl divide-y divide-gray-50 ${
            compact ? 'rounded-xl' : 'rounded-2xl'
          }`}
          role="listbox"
        >
          {sugerencias.length === 0 && !loading ? (
            <li className="px-5 py-4 text-sm text-gray-500 text-center">Sin coincidencias</li>
          ) : (
            sugerencias.map((item, idx) => (
              <li key={item.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={idx === indiceActivo}
                  onMouseEnter={() => setIndiceActivo(idx)}
                  onClick={() => seleccionar(item)}
                  className={`w-full text-left px-5 py-3 flex items-start gap-3 cursor-pointer transition ${
                    idx === indiceActivo ? 'bg-amber-50' : 'hover:bg-gray-50'
                  }`}
                >
                  {item.tipo === 'equipo' ? (
                    <Trophy className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  ) : (
                    <Users className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-800 leading-snug">
                      {item.tipo === 'equipo'
                        ? item.nombreEquipo
                        : item.jugadorNombre || item.etiqueta}
                    </p>
                    <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">
                      {item.tipo === 'equipo' ? (
                        <>
                          {item.nombreTorneo}
                          {item.nombreRepresentante
                            ? ` · Rep. ${item.nombreRepresentante}`
                            : ''}
                        </>
                      ) : (
                        <>
                          Equipo {item.nombreEquipo}
                          {item.nombreTorneo ? ` · ${item.nombreTorneo}` : ''}
                          {item.nombreRepresentante
                            ? ` · Rep. ${item.nombreRepresentante}`
                            : ''}
                        </>
                      )}
                    </p>
                  </div>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
