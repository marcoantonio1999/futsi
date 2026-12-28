/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Autocompletado de nombre o apellido a partir de los jugadores ya registrados.
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Jugador } from '../types';
import {
  nombreCompletoJugador,
  nombreDePilaJugador,
  sugerenciasApellido,
  sugerenciasJugador,
} from '../utils/jugadorDuplicado';

interface AutocompletarNombreJugadorProps {
  campo: 'nombre' | 'apellido';
  value: string;
  onChange: (value: string) => void;
  jugadores: Jugador[];
  /** Al elegir un jugador del listado de nombres, rellena nombre y apellido. */
  onElegirJugador?: (jugador: Jugador) => void;
  etiquetaGrupo?: (grupoId: string) => string;
  id?: string;
  required?: boolean;
  placeholder?: string;
  className?: string;
}

export default function AutocompletarNombreJugador({
  campo,
  value,
  onChange,
  jugadores,
  onElegirJugador,
  etiquetaGrupo,
  id,
  required,
  placeholder,
  className,
}: AutocompletarNombreJugadorProps) {
  const listaId = useId();
  const raizRef = useRef<HTMLDivElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [indice, setIndice] = useState(0);

  const jugadoresSugeridos = useMemo(
    () => (campo === 'nombre' ? sugerenciasJugador(jugadores, value) : []),
    [campo, jugadores, value]
  );
  const apellidosSugeridos = useMemo(
    () => (campo === 'apellido' ? sugerenciasApellido(jugadores, value) : []),
    [campo, jugadores, value]
  );
  const total = campo === 'nombre' ? jugadoresSugeridos.length : apellidosSugeridos.length;

  useEffect(() => {
    setIndice(0);
  }, [value, campo]);

  useEffect(() => {
    if (!abierto) return;
    const cerrar = (ev: MouseEvent) => {
      if (!raizRef.current?.contains(ev.target as Node)) setAbierto(false);
    };
    document.addEventListener('mousedown', cerrar);
    return () => document.removeEventListener('mousedown', cerrar);
  }, [abierto]);

  const elegirJugador = (jugador: Jugador) => {
    if (onElegirJugador) onElegirJugador(jugador);
    else onChange(nombreDePilaJugador(jugador) || jugador.nombre);
    setAbierto(false);
  };

  const elegirApellido = (apellido: string) => {
    onChange(apellido);
    setAbierto(false);
  };

  const elegirIndice = (i: number) => {
    if (campo === 'nombre') {
      const jugador = jugadoresSugeridos[i];
      if (jugador) elegirJugador(jugador);
      return;
    }
    const apellido = apellidosSugeridos[i];
    if (apellido) elegirApellido(apellido);
  };

  return (
    <div ref={raizRef} className="relative w-full">
      <input
        id={id}
        value={value}
        required={required}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={abierto && total > 0}
        aria-controls={listaId}
        aria-autocomplete="list"
        className={className}
        onChange={(e) => {
          onChange(e.target.value);
          setAbierto(true);
        }}
        onFocus={() => setAbierto(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setAbierto(true);
            setIndice((i) => (total === 0 ? 0 : Math.min(i + 1, total - 1)));
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            setIndice((i) => Math.max(i - 1, 0));
            return;
          }
          if (e.key === 'Escape') {
            setAbierto(false);
            return;
          }
          if (e.key === 'Enter' && abierto && total > 0) {
            e.preventDefault();
            elegirIndice(indice);
          }
        }}
      />
      {abierto && total > 0 ? (
        <ul
          id={listaId}
          role="listbox"
          className="absolute z-30 left-0 right-0 mt-1 max-h-52 overflow-auto rounded-lg border border-gray-200 bg-white shadow-lg text-sm font-normal normal-case tracking-normal text-left"
        >
          {campo === 'nombre'
            ? jugadoresSugeridos.map((j, i) => {
                const grupo = etiquetaGrupo?.(j.grupoId) ?? '';
                return (
                  <li key={j.id} role="option" aria-selected={i === indice}>
                    <button
                      type="button"
                      className={`w-full text-left px-3 py-2 cursor-pointer ${
                        i === indice ? 'bg-emerald-50' : 'hover:bg-gray-50'
                      }`}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setIndice(i)}
                      onClick={() => elegirJugador(j)}
                    >
                      <span className="block text-gray-900">{nombreCompletoJugador(j)}</span>
                      <span className="block text-[11px] text-gray-500">
                        {grupo || 'Sin grupo'}
                        {j.activo === false ? ' · Baja' : ''}
                      </span>
                    </button>
                  </li>
                );
              })
            : apellidosSugeridos.map((apellido, i) => (
                <li key={apellido} role="option" aria-selected={i === indice}>
                  <button
                    type="button"
                    className={`w-full text-left px-3 py-2 text-gray-900 cursor-pointer ${
                      i === indice ? 'bg-emerald-50' : 'hover:bg-gray-50'
                    }`}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setIndice(i)}
                    onClick={() => elegirApellido(apellido)}
                  >
                    {apellido}
                  </button>
                </li>
              ))}
        </ul>
      ) : null}
    </div>
  );
}
