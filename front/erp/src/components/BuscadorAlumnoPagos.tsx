/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Buscador global de alumnos en Pagos — sugerencias y precarga del último pago.
 */

import {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
  type KeyboardEvent,
} from 'react';
import { Grupo, Sede, Jugador } from '../types';
import { ApiService } from '../api';
import type { DeudaCobro } from '../api/deudaCobroMappers';
import {
  AlumnoSugerenciaPagos,
  SeleccionAlumnoPagos,
  construirCatalogoAlumnos,
  filtrarAlumnosPorTexto,
  historialPagosDeMovimientos,
  enriquecerMovimientosAcademiaConNotas,
} from '../utils/buscarAlumnosPagos';
import type { NotaPago } from '../api/notasPagoMappers';
import { labelEstatusPago, estatusPagoEfectivo, clasesBadgeEstatusPago } from '../utils/pagosAlumno';
import { getLocalTodayISO, formatMonto } from '../constants/pagos';
import { listarDeudasGrupoAcademia } from '../utils/adeudoTicketAcademia';
import {
  pareceFolioComprobante,
  resolverDestinoPorFolio,
} from '../utils/buscarNotaPorFolio';
import { Search, Loader2, UserRound, Sparkles, X, FileText } from 'lucide-react';

export type { SeleccionAlumnoPagos } from '../utils/buscarAlumnosPagos';

/** Carga historial, movimientos y estatus efectivo (según adeudos) al seleccionar. */
export async function cargarSeleccionAlumno(
  alumno: AlumnoSugerenciaPagos
): Promise<SeleccionAlumnoPagos> {
  const mesHasta = getLocalTodayISO().slice(0, 7);
  const [movsRaw, notas, resumenAdeudos, ficha] = await Promise.all([
    // Historial completo del alumno (sin filtrar por grupo actual).
    ApiService.getMovimientos(alumno.jugadorId),
    ApiService.listNotasPago({
      alumnoId: alumno.jugadorId,
      origen: 'ACADEMIA',
      tipoComprobante: 'PAGO',
    }).catch(() => [] as NotaPago[]),
    ApiService.getAdeudosMensualesAlumno(alumno.jugadorId, { mesHasta }).catch(() => null),
    ApiService.getJugadorById(alumno.jugadorId).catch(() => null),
  ]);
  const deudasGrupoAbierta = await listarDeudasGrupoAcademia(alumno.jugadorId, { notas }).catch(
    () => [] as DeudaCobro[]
  );
  const movs = enriquecerMovimientosAcademiaConNotas(movsRaw, notas);
  const historialPagos = historialPagosDeMovimientos(movs);
  const ultimoPago = historialPagos[0] ?? null;
  const estatusPago =
    estatusPagoEfectivo(
      ficha?.estatusPago ?? alumno.estatusPago,
      resumenAdeudos?.totalAdeudoPendiente,
      resumenAdeudos?.saldoAFavor
    ) ??
    ficha?.estatusPago ??
    alumno.estatusPago;
  return {
    ...alumno,
    estatusPago,
    activo: ficha?.activo !== false && alumno.activo !== false,
    esPrueba: ficha?.esPrueba === true || alumno.esPrueba === true,
    // Fuente de verdad del switch Liga Local (persiste en BD).
    ligaLocalPerdonada:
      ficha?.ligaLocalPerdonada === true || alumno.ligaLocalPerdonada === true,
    key: Date.now(),
    ultimoPago,
    historialPagos,
    movimientosAlumno: movs,
    deudasGrupoAbierta,
  };
}

interface BuscadorAlumnoPagosProps {
  sedeId: string;
  sedes: Sede[];
  grupos: Grupo[];
  onSeleccionar: (seleccion: SeleccionAlumnoPagos) => void;
  disabled?: boolean;
  refreshKey?: number;
  /** Vista con chip de selección (cobros unificados). */
  variant?: 'compact' | 'lista';
  seleccionActual?: SeleccionAlumnoPagos | null;
  onLimpiar?: () => void;
  autoFocus?: boolean;
}

export default function BuscadorAlumnoPagos({
  sedeId,
  sedes,
  grupos,
  onSeleccionar,
  disabled,
  refreshKey = 0,
  variant = 'compact',
  seleccionActual = null,
  onLimpiar,
  autoFocus = false,
}: BuscadorAlumnoPagosProps) {
  const esLista = variant === 'lista';
  const [query, setQuery] = useState('');
  const [catalogo, setCatalogo] = useState<AlumnoSugerenciaPagos[]>([]);
  const [loadingCatalogo, setLoadingCatalogo] = useState(false);
  const [loadingSeleccion, setLoadingSeleccion] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [indiceActivo, setIndiceActivo] = useState(0);
  const [folioHit, setFolioHit] = useState<{
    alumno: AlumnoSugerenciaPagos;
    folio: string;
    detalle: string;
  } | null>(null);
  const [folioError, setFolioError] = useState<string | null>(null);
  const [buscandoFolio, setBuscandoFolio] = useState(false);
  const contenedorRef = useRef<HTMLDivElement>(null);
  const folioDebounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const cargarCatalogo = useCallback(async () => {
    if (!sedeId) {
      setCatalogo([]);
      return;
    }
    setLoadingCatalogo(true);
    try {
      // Incluye inactivos (sin filtro activo) y grupos inactivos para resolver nombres.
      const [jugadoresApi, gruposSede] = await Promise.all([
        ApiService.getAlumnos({ sedeId }).catch(() => [] as Jugador[]),
        ApiService.getGrupos(sedeId, { soloActivos: false }).catch(() => grupos),
      ]);
      let jugadores = jugadoresApi;
      const gruposCatalogo = gruposSede.length > 0 ? gruposSede : grupos;
      if (jugadores.length === 0 && gruposCatalogo.length > 0) {
        const porGrupo = await Promise.all(
          gruposCatalogo.map((g) => ApiService.getJugadores(g.id).catch(() => [] as Jugador[]))
        );
        jugadores = porGrupo.flat();
      }
      setCatalogo(construirCatalogoAlumnos(jugadores, gruposCatalogo));
    } catch {
      setCatalogo([]);
    } finally {
      setLoadingCatalogo(false);
    }
  }, [sedeId, grupos, refreshKey]);

  useEffect(() => {
    cargarCatalogo();
  }, [cargarCatalogo]);

  const sugerencias = useMemo(
    () => filtrarAlumnosPorTexto(catalogo, query),
    [catalogo, query]
  );

  useEffect(() => {
    if (folioDebounceRef.current) clearTimeout(folioDebounceRef.current);
    const texto = query.trim();
    if (!pareceFolioComprobante(texto) || texto.length < 8) {
      setFolioHit(null);
      setFolioError(null);
      setBuscandoFolio(false);
      return;
    }
    setBuscandoFolio(true);
    folioDebounceRef.current = setTimeout(() => {
      void (async () => {
        try {
          const destino = await resolverDestinoPorFolio(texto, {
            sedeId,
            origen: 'ACADEMIA',
          });
          if (destino.tipo !== 'academia') {
            setFolioHit(null);
            setFolioError('Ese folio no es de academia.');
            return;
          }
          setFolioError(null);
          setFolioHit({
            alumno: destino.alumno,
            folio: destino.nota.folio,
            detalle: `${destino.nota.concepto} · ${formatMonto(destino.nota.montoNeto)}`,
          });
        } catch (err) {
          setFolioHit(null);
          setFolioError(err instanceof Error ? err.message : 'Folio no encontrado.');
        } finally {
          setBuscandoFolio(false);
        }
      })();
    }, 280);
    return () => {
      if (folioDebounceRef.current) clearTimeout(folioDebounceRef.current);
    };
  }, [query, sedeId]);

  const mostrarLista =
    !seleccionActual &&
    abierto &&
    (query.trim().length >= 2 || Boolean(folioHit) || Boolean(folioError)) &&
    !loadingSeleccion;

  // Al mostrar sugerencias, recalcular estatus con adeudos (máx. las visibles).
  useEffect(() => {
    if (!mostrarLista || sugerencias.length === 0) return;
    let cancelled = false;
    const mesHasta = getLocalTodayISO().slice(0, 7);
    const ids = sugerencias.map((s) => s.jugadorId);
    void (async () => {
      const resultados = await Promise.all(
        sugerencias.map(async (s) => {
          try {
            const resumen = await ApiService.getAdeudosMensualesAlumno(s.jugadorId, {
              mesHasta,
            });
            const efectivo =
              estatusPagoEfectivo(
                s.estatusPago,
                resumen.totalAdeudoPendiente,
                resumen.saldoAFavor
              ) ??
              s.estatusPago;
            return { id: s.jugadorId, estatusPago: efectivo };
          } catch {
            return { id: s.jugadorId, estatusPago: s.estatusPago };
          }
        })
      );
      if (cancelled) return;
      const mapa = new Map(resultados.map((r) => [r.id, r.estatusPago]));
      setCatalogo((prev) =>
        prev.map((a) => {
          if (!ids.includes(a.jugadorId)) return a;
          const next = mapa.get(a.jugadorId);
          if (!next || next === a.estatusPago) return a;
          return { ...a, estatusPago: next };
        })
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [mostrarLista, sugerencias.map((s) => s.jugadorId).join('|')]);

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

  const seleccionar = async (alumno: AlumnoSugerenciaPagos) => {
    setLoadingSeleccion(true);
    setAbierto(false);
    try {
      const sel = await cargarSeleccionAlumno(alumno);
      // Mantener el catálogo alineado con el estatus efectivo (adeudos).
      setCatalogo((prev) =>
        prev.map((a) =>
          a.jugadorId === sel.jugadorId ? { ...a, estatusPago: sel.estatusPago } : a
        )
      );
      onSeleccionar(sel);
      setQuery('');
    } finally {
      setLoadingSeleccion(false);
    }
  };

  // Si el padre sincroniza el estatus (adeudos), reflejarlo también en catálogo local.
  useEffect(() => {
    if (!seleccionActual?.jugadorId || !seleccionActual.estatusPago) return;
    setCatalogo((prev) =>
      prev.map((a) =>
        a.jugadorId === seleccionActual.jugadorId &&
        a.estatusPago !== seleccionActual.estatusPago
          ? { ...a, estatusPago: seleccionActual.estatusPago }
          : a
      )
    );
  }, [seleccionActual?.jugadorId, seleccionActual?.estatusPago]);

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const opciones = folioHit ? [folioHit.alumno, ...sugerencias] : sugerencias;
    if (!mostrarLista || (opciones.length === 0 && !folioError)) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndiceActivo((i) => Math.min(i + 1, Math.max(opciones.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndiceActivo((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (folioHit && indiceActivo === 0) {
        void seleccionar(folioHit.alumno);
        return;
      }
      const idx = folioHit ? indiceActivo - 1 : indiceActivo;
      const alumno = sugerencias[idx];
      if (alumno) void seleccionar(alumno);
    } else if (e.key === 'Escape') {
      setAbierto(false);
    }
  };

  const sedeNombre = sedes.find((s) => s.id === sedeId)?.nombre || 'sede actual';

  const listaSugerencias = mostrarLista ? (
    <ul
      id="lista-sugerencias-alumnos-pagos"
      className={`${esLista ? 'relative mt-2' : 'absolute z-50 left-0 right-0 mt-1'} max-h-64 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-xl divide-y divide-gray-50`}
      role="listbox"
    >
      {folioHit ? (
        <li>
          <button
            type="button"
            role="option"
            aria-selected={indiceActivo === 0}
            onMouseEnter={() => setIndiceActivo(0)}
            onClick={() => void seleccionar(folioHit.alumno)}
            className={`w-full text-left px-4 py-2.5 flex items-center gap-3 cursor-pointer transition ${
              indiceActivo === 0 ? 'bg-violet-50' : 'hover:bg-gray-50'
            }`}
          >
            <FileText className="w-4 h-4 text-violet-600 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-gray-800 font-mono truncate">{folioHit.folio}</p>
              <p className="text-[10px] text-gray-500 truncate">
                {folioHit.alumno.nombre} · {folioHit.detalle} · abrir para cancelar
              </p>
            </div>
            <span className="text-[8px] font-black uppercase shrink-0 rounded-full px-2 py-0.5 bg-violet-100 text-violet-800">
              Folio
            </span>
          </button>
        </li>
      ) : null}
      {folioError && !folioHit ? (
        <li className="px-4 py-3 text-xs text-rose-600">{folioError}</li>
      ) : null}
      {sugerencias.length === 0 && !folioHit && !folioError ? (
        <li className="px-4 py-3 text-xs text-gray-500">Sin coincidencias en esta sede.</li>
      ) : (
        sugerencias.map((alumno, idx) => {
          const optionIdx = folioHit ? idx + 1 : idx;
          return (
          <li key={alumno.jugadorId}>
            <button
              type="button"
              role="option"
              aria-selected={optionIdx === indiceActivo}
              onMouseEnter={() => setIndiceActivo(optionIdx)}
              onClick={() => void seleccionar(alumno)}
              className={`w-full text-left px-4 py-2.5 flex items-center gap-3 cursor-pointer transition ${
                optionIdx === indiceActivo ? 'bg-emerald-50' : 'hover:bg-gray-50'
              }`}
            >
              <UserRound className="w-4 h-4 text-emerald-600 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-gray-800 truncate flex items-center gap-1.5">
                  <span className="truncate">{alumno.nombre}</span>
                  {alumno.esPrueba && (
                    <span className="shrink-0 text-[8px] font-black uppercase tracking-wider text-amber-700 bg-amber-100 border border-amber-200 rounded px-1 py-px">
                      Muestra
                    </span>
                  )}
                  {alumno.activo === false && (
                    <span className="shrink-0 text-[8px] font-black uppercase tracking-wider text-rose-700 bg-rose-100 border border-rose-200 rounded px-1 py-px">
                      Baja
                    </span>
                  )}
                </p>
                <p className="text-[10px] text-gray-500 truncate">{alumno.grupoNombre}</p>
              </div>
              {alumno.estatusPago && alumno.activo !== false && (
                <span
                  className={`text-[8px] font-black uppercase shrink-0 rounded-full px-2 py-0.5 ${clasesBadgeEstatusPago(alumno.estatusPago)}`}
                >
                  {labelEstatusPago(alumno.estatusPago)}
                </span>
              )}
            </button>
          </li>
          );
        })
      )}
    </ul>
  ) : null;

  if (esLista) {
    return (
      <div ref={contenedorRef} className="space-y-3 w-full">
        {seleccionActual ? (
          <div className="flex items-center gap-3 rounded-xl border-2 border-emerald-400 bg-emerald-50 px-4 py-3">
            <UserRound className="w-6 h-6 text-emerald-600 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-base font-bold text-gray-900 flex items-center gap-2 flex-wrap">
                {seleccionActual.nombre}
                {seleccionActual.activo === false && (
                  <span className="text-[10px] font-black uppercase tracking-wider text-rose-700 bg-rose-100 border border-rose-200 rounded px-1.5 py-0.5">
                    Baja
                  </span>
                )}
              </p>
              <p className="text-sm text-gray-600">
                {seleccionActual.grupoNombre}
                {seleccionActual.estatusPago && seleccionActual.activo !== false && (
                  <span
                    className={`ml-1 inline-flex text-[10px] font-black uppercase rounded-full px-2 py-0.5 ${
                      seleccionActual.estatusPago === 'DEUDOR'
                        ? 'bg-red-100 text-red-800'
                        : seleccionActual.estatusPago === 'AL_CORRIENTE'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {labelEstatusPago(seleccionActual.estatusPago)}
                  </span>
                )}
              </p>
              {seleccionActual.activo === false ? (
                <p className="text-xs text-rose-700 mt-1 font-medium">
                  Está de baja. Usa el lápiz para editarlo y activarlo en Catálogos.
                </p>
              ) : null}
            </div>
            {onLimpiar ? (
              <button
                type="button"
                onClick={onLimpiar}
                className="shrink-0 p-2 rounded-lg text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                title="Quitar selección"
              >
                <X className="w-5 h-5" />
              </button>
            ) : null}
          </div>
        ) : (
          <>
            <label className="text-sm font-bold text-gray-700 block">
              Buscar alumno en todos los grupos de la sede
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
              <input
                id="input-buscador-alumno-pagos"
                type="search"
                autoFocus={autoFocus}
                autoComplete="off"
                disabled={disabled || loadingSeleccion || !sedeId}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setAbierto(true);
                }}
                onFocus={() => setAbierto(true)}
                onKeyDown={handleKeyDown}
                placeholder={`Nombre, apellido o folio NP-… (${sedeNombre})`}
                className="w-full pl-10 pr-10 py-3 border-2 border-gray-200 rounded-xl text-base font-medium text-gray-800 placeholder:text-gray-400 focus:outline-none focus:border-betis-green focus:ring-2 focus:ring-emerald-100 disabled:opacity-60 bg-white"
              />
              {(loadingCatalogo || loadingSeleccion || buscandoFolio) && (
                <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-emerald-600 animate-spin" />
              )}
            </div>
            {listaSugerencias}
          </>
        )}
      </div>
    );
  }

  return (
    <div ref={contenedorRef} className="relative w-full">
      <label className="text-[9px] uppercase font-bold text-gray-500 tracking-wider block mb-1.5 flex items-center gap-1">
        <Sparkles className="w-3 h-3 text-amber-500" />
        Buscar alumno (nombre, apellido o folio)
      </label>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
        <input
          id="input-buscador-alumno-pagos"
          type="search"
          autoComplete="off"
          disabled={disabled || loadingSeleccion || !sedeId}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setAbierto(true);
          }}
          onFocus={() => setAbierto(true)}
          onKeyDown={handleKeyDown}
          placeholder={`Nombre, apellido o folio NP-… (${sedeNombre})`}
          className="w-full pl-10 pr-10 py-2.5 border-2 border-emerald-200/80 rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:border-betis-green focus:ring-2 focus:ring-emerald-100 disabled:opacity-60 bg-white shadow-sm"
        />
        {(loadingCatalogo || loadingSeleccion || buscandoFolio) && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-emerald-600 animate-spin" />
        )}
      </div>
      <p className="text-[9px] text-gray-400 mt-1 font-medium">
        Incluye alumnos de baja. Con un folio NP-/NPU- abres al alumno para cancelar.
      </p>
      {listaSugerencias}
    </div>
  );
}
