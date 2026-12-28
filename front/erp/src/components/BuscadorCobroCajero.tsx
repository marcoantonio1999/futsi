/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Barra única de cobro: alumnos, equipos, ligas/torneos, representantes y folio.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { FileText, GraduationCap, Loader2, Search, Sun, Trophy, Users } from 'lucide-react';
import { ApiService } from '../api';
import type { Grupo, TorneoBusquedaResultado, User } from '../types';
import { isSedeLocked, resolveInitialSedeId } from '../utils/roles';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import {
  construirCatalogoAlumnos,
  filtrarAlumnosPorTexto,
  type AlumnoSugerenciaPagos,
} from '../utils/buscarAlumnosPagos';
import {
  pareceFolioComprobante,
  resolverDestinoPorFolio,
  type DestinoFolio,
} from '../utils/buscarNotaPorFolio';
import { formatMonto } from '../constants/pagos';

export type ResultadoCobroCajero =
  | { origen: 'academia'; alumno: AlumnoSugerenciaPagos; folio?: string }
  | { origen: 'torneo'; item: TorneoBusquedaResultado; folio?: string }
  | {
      origen: 'curso-verano';
      sedeId: string;
      cursoId: string;
      inscripcionId: string;
      nombre: string;
      cursoNombre?: string;
      folio?: string;
    };

interface BuscadorCobroCajeroProps {
  user: User;
  onSeleccionar: (resultado: ResultadoCobroCajero) => void;
}

type FilaUnificada = {
  key: string;
  origen: 'academia' | 'torneo' | 'curso-verano' | 'folio';
  titulo: string;
  subtitulo: string;
  badge: string;
  payload: ResultadoCobroCajero | null;
  error?: string;
};

function destinoAPayload(destino: DestinoFolio): ResultadoCobroCajero {
  if (destino.tipo === 'academia') {
    return {
      origen: 'academia',
      alumno: destino.alumno,
      folio: destino.nota.folio,
    };
  }
  if (destino.tipo === 'torneo') {
    return {
      origen: 'torneo',
      folio: destino.nota.folio,
      item: {
        id: destino.equipoId,
        tipo: 'equipo',
        equipoId: destino.equipoId,
        nombreEquipo: destino.nota.equipoTorneoNombre || destino.etiqueta,
        nombreTorneo: destino.nota.torneoNombre || '',
        etiqueta: destino.etiqueta,
      },
    };
  }
  return {
    origen: 'curso-verano',
    sedeId: destino.sedeId,
    cursoId: destino.cursoId,
    inscripcionId: destino.inscripcionId,
    nombre: destino.nombre,
    cursoNombre: destino.cursoNombre,
    folio: destino.nota.folio,
  };
}

export default function BuscadorCobroCajero({ user, onSeleccionar }: BuscadorCobroCajeroProps) {
  const sedeLocked = isSedeLocked(user);
  const [sedeId, setSedeId] = useState('');
  const [sedeNombre, setSedeNombre] = useState('');
  const [catalogoAlumnos, setCatalogoAlumnos] = useState<AlumnoSugerenciaPagos[]>([]);
  const [query, setQuery] = useState('');
  const [filas, setFilas] = useState<FilaUnificada[]>([]);
  const [loading, setLoading] = useState(false);
  const [cargandoCatalogo, setCargandoCatalogo] = useState(true);
  const [abierto, setAbierto] = useState(false);
  const [indiceActivo, setIndiceActivo] = useState(0);
  const contenedorRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setCargandoCatalogo(true);
      try {
        const sedes = await cargarSedesOperativas(user);
        if (cancelled) return;
        const sid = resolveInitialSedeId(user, sedes);
        setSedeId(sid);
        setSedeNombre(sedes.find((s) => s.id === sid)?.nombre || 'Sede');
        if (!sid) {
          setCatalogoAlumnos([]);
          return;
        }
        const [grupos, alumnos] = await Promise.all([
          ApiService.getGrupos(sid, { soloActivos: false }).catch(() => [] as Grupo[]),
          ApiService.getAlumnos({ sedeId: sid }).catch(() => []),
        ]);
        if (cancelled) return;
        setCatalogoAlumnos(construirCatalogoAlumnos(alumnos, grupos));
      } catch {
        if (!cancelled) setCatalogoAlumnos([]);
      } finally {
        if (!cancelled) setCargandoCatalogo(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const buscar = useCallback(
    async (q: string) => {
      const texto = q.trim();
      if (texto.length < 1) {
        setFilas([]);
        return;
      }
      setLoading(true);
      try {
        const filasFolio: FilaUnificada[] = [];
        if (pareceFolioComprobante(texto) && texto.length >= 8) {
          try {
            const destino = await resolverDestinoPorFolio(texto, {
              ...(sedeLocked && sedeId ? { sedeId } : {}),
            });
            const payload = destinoAPayload(destino);
            const monto = formatMonto(destino.nota.montoNeto);
            filasFolio.push({
              key: `folio:${destino.nota.folio}`,
              origen: 'folio',
              titulo: destino.nota.folio,
              subtitulo:
                destino.tipo === 'academia'
                  ? `${destino.alumno.nombre} · ${destino.alumno.grupoNombre || 'Academia'} · ${destino.nota.concepto} · ${monto}`
                  : destino.tipo === 'torneo'
                    ? `${destino.etiqueta} · ${destino.nota.concepto} · ${monto}`
                    : `${destino.nombre} · ${destino.cursoNombre || 'Curso de verano'} · ${monto}`,
              badge: 'Folio → cancelar',
              payload,
            });
          } catch (err) {
            filasFolio.push({
              key: `folio-err:${texto}`,
              origen: 'folio',
              titulo: texto.toUpperCase(),
              subtitulo: err instanceof Error ? err.message : 'Folio no encontrado.',
              badge: 'Folio',
              payload: null,
              error: err instanceof Error ? err.message : 'Folio no encontrado.',
            });
          }
        }

        const alumnos = filtrarAlumnosPorTexto(catalogoAlumnos, texto, 8).map(
          (alumno): FilaUnificada => ({
            key: `aca:${alumno.jugadorId}`,
            origen: 'academia',
            titulo: alumno.nombre,
            subtitulo: `${alumno.grupoNombre}${alumno.activo === false ? ' · baja' : ''}`,
            badge: 'Academia',
            payload: { origen: 'academia', alumno },
          })
        );

        const torneos = sedeId
          ? await ApiService.buscarTorneos(texto, 12, sedeId).catch(
              () => [] as TorneoBusquedaResultado[]
            )
          : [];

        const qLower = texto.toLowerCase();
        const filasTorneo = torneos.map((item): FilaUnificada => {
          const rep = (item.nombreRepresentante || '').toLowerCase();
          const torneo = (item.nombreTorneo || '').toLowerCase();
          const equipo = (item.nombreEquipo || '').toLowerCase();
          let badge = item.tipo === 'jugador' ? 'Jugador' : 'Equipo';
          if (item.tipo === 'equipo') {
            if (rep.includes(qLower) && !equipo.includes(qLower)) badge = 'Representante';
            else if (torneo.includes(qLower) && !equipo.includes(qLower)) badge = 'Liga / torneo';
          }
          return {
            key: `tor:${item.id}`,
            origen: 'torneo',
            titulo:
              item.tipo === 'jugador'
                ? item.jugadorNombre || item.etiqueta
                : item.nombreEquipo,
            subtitulo:
              item.tipo === 'jugador'
                ? `Equipo ${item.nombreEquipo} · ${item.nombreTorneo}${
                    item.nombreRepresentante ? ` · Rep. ${item.nombreRepresentante}` : ''
                  }`
                : `${item.nombreTorneo}${
                    item.nombreRepresentante ? ` · Rep. ${item.nombreRepresentante}` : ''
                  }`,
            badge,
            payload: { origen: 'torneo', item },
          };
        });

        setFilas([...filasFolio, ...alumnos, ...filasTorneo].slice(0, 20));
      } finally {
        setLoading(false);
      }
    },
    [catalogoAlumnos, sedeId, sedeLocked]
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
    setIndiceActivo(0);
  }, [query, filas.length]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (contenedorRef.current && !contenedorRef.current.contains(e.target as Node)) {
        setAbierto(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const seleccionar = (fila: FilaUnificada) => {
    if (!fila.payload) return;
    onSeleccionar(fila.payload);
    setQuery('');
    setFilas([]);
    setAbierto(false);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!abierto || filas.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndiceActivo((i) => Math.min(i + 1, filas.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndiceActivo((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const fila = filas[indiceActivo];
      if (fila?.payload) seleccionar(fila);
    } else if (e.key === 'Escape') {
      setAbierto(false);
    }
  };

  const mostrarLista = abierto && query.trim().length >= 1;
  const hintSede = useMemo(
    () => (sedeLocked ? sedeNombre : sedeNombre || 'Tu sede'),
    [sedeLocked, sedeNombre]
  );

  return (
    <div ref={contenedorRef} className="relative z-20 w-full max-w-2xl mx-auto">
      <div className="relative shadow-lg rounded-full border border-sky-200/80 bg-white focus-within:ring-4 focus-within:ring-sky-100 focus-within:border-sky-400 transition">
        <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
        <input
          id="input-buscador-cobro-cajero"
          type="search"
          autoComplete="off"
          autoFocus
          disabled={cargandoCatalogo}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setAbierto(true);
          }}
          onFocus={() => setAbierto(true)}
          onKeyDown={handleKeyDown}
          placeholder="Alumno, equipo, liga, representante o folio NP-…"
          className="w-full pl-14 pr-12 py-4 rounded-full text-sm font-medium text-gray-800 placeholder:text-gray-400 focus:outline-none disabled:opacity-60"
        />
        {(loading || cargandoCatalogo) && (
          <Loader2 className="absolute right-5 top-1/2 -translate-y-1/2 w-5 h-5 text-sky-500 animate-spin" />
        )}
      </div>
      <p className="text-center text-[11px] text-slate-500 mt-2">
        Cobros de {hintSede}. Si pegas un folio, abre al alumno para cancelarlo.
      </p>

      {mostrarLista ? (
        <ul
          className="relative z-30 mt-3 max-h-[min(28rem,55vh)] overflow-y-auto border border-gray-200 bg-white shadow-xl divide-y divide-gray-50 rounded-2xl"
          role="listbox"
        >
          {filas.length === 0 && !loading ? (
            <li className="px-5 py-4 text-sm text-gray-500 text-center">Sin coincidencias</li>
          ) : (
            filas.map((fila, idx) => (
              <li key={fila.key}>
                <button
                  type="button"
                  role="option"
                  aria-selected={idx === indiceActivo}
                  disabled={!fila.payload}
                  onMouseEnter={() => setIndiceActivo(idx)}
                  onClick={() => seleccionar(fila)}
                  className={`w-full text-left px-5 py-3 flex items-start gap-3 transition ${
                    !fila.payload
                      ? 'opacity-70 cursor-not-allowed bg-rose-50/40'
                      : idx === indiceActivo
                        ? 'bg-sky-50 cursor-pointer'
                        : 'hover:bg-gray-50 cursor-pointer'
                  }`}
                >
                  {fila.origen === 'folio' ? (
                    <FileText className="w-4 h-4 text-violet-600 shrink-0 mt-0.5" />
                  ) : fila.origen === 'curso-verano' ? (
                    <Sun className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
                  ) : fila.origen === 'academia' ? (
                    <GraduationCap className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : fila.badge === 'Jugador' ? (
                    <Users className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  ) : (
                    <Trophy className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-gray-800 leading-snug font-mono">
                        {fila.titulo}
                      </p>
                      <span
                        className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded ${
                          fila.origen === 'folio' && fila.payload
                            ? 'bg-violet-100 text-violet-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {fila.badge}
                      </span>
                    </div>
                    <p
                      className={`text-[10px] mt-0.5 leading-snug ${
                        fila.error ? 'text-rose-600' : 'text-gray-500'
                      }`}
                    >
                      {fila.subtitulo}
                    </p>
                  </div>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
