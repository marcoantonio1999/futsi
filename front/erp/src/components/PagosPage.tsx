/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { User, Sede, Grupo, PagosTab, Jugador, AppView } from '../types';
import { ApiService } from '../api';
import AcademiaAlumnosCobrosView from './AcademiaAlumnosCobrosView';
import LibroIngresosUnificadoPanel from './LibroIngresosUnificadoPanel';
import CajaPagosPanel from './CajaPagosPanel';
import DeudoresAcademiaPanel from './DeudoresAcademiaPanel';
import { cargarSeleccionAlumno, type SeleccionAlumnoPagos } from './BuscadorAlumnoPagos';
import type { DeudorAcademia } from '../api/deudoresAcademiaMappers';
import {
  isSedeLocked,
  resolveInitialSedeId,
  canViewLibroIngresos,
} from '../utils/roles';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import { canGestionarGrupos } from '../utils/permisosCatalogo';
import { canVerCancelacionesPagos } from '../utils/permisos';
import { formatMonto, inferTarifaMensual } from '../constants/pagos';
import { useMontosClaveIngresoSede } from '../hooks/useConceptosIngresoModulo';
import { peekPagosAlumnoReturn, clearPagosAlumnoReturn } from '../utils/catalogoFocus';
import { motion, AnimatePresence } from 'motion/react';
import {
  Receipt,
  MapPin,
  Users,
  Wallet,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  Banknote,
  AlertTriangle,
  ListChecks,
  Ban,
} from 'lucide-react';
import CancelacionesPagosPanel from './CancelacionesPagosPanel';

interface PagosPageProps {
  user: User;
  setView?: (view: AppView) => void;
  /** Entró desde Catálogos → Jugadores: cobro directo y vuelta a catálogos. */
  desdeCatalogo?: boolean;
}

export default function PagosPage({ user, setView, desdeCatalogo = false }: PagosPageProps) {
  const sedeLocked = isSedeLocked(user);
  const puedeVerHistorial = canViewLibroIngresos(user);
  const puedeVerCancelaciones = canVerCancelacionesPagos(user);
  const puedeCrearGrupo = canGestionarGrupos(user);
  const pagosReturnRef = useRef(peekPagosAlumnoReturn());
  const desdeCatalogoRef = useRef(
    desdeCatalogo || pagosReturnRef.current?.desdeCatalogo === true
  );
  const restaurandoAlumnoRef = useRef(false);
  const esCajero = user.rol === 'cajero';

  const [sedes, setSedes] = useState<Sede[]>([]);
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [sedeId, setSedeId] = useState('');
  const [grupoId, setGrupoId] = useState('');
  const [activeTab, setActiveTab] = useState<PagosTab>('ingresos');
  const [seleccionAlumno, setSeleccionAlumno] = useState<SeleccionAlumnoPagos | null>(null);
  const [modoCobroRapido, setModoCobroRapido] = useState(
    () =>
      pagosReturnRef.current?.modoCobroRapido === true ||
      pagosReturnRef.current?.desdeCatalogo === true ||
      desdeCatalogo
  );
  const [buscadorRefreshKey, setBuscadorRefreshKey] = useState(0);
  const [historialRefreshKey, setHistorialRefreshKey] = useState(0);
  const [jugadoresGrupo, setJugadoresGrupo] = useState<Jugador[]>([]);

  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [actionMessage, setActionMessage] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);

  const showMsg = useCallback((text: string, type: 'success' | 'error') => {
    setActionMessage({ text, type });
    setTimeout(() => setActionMessage(null), 5000);
  }, []);

  useEffect(() => {
    const loadSedes = async () => {
      setLoadingCatalog(true);
      try {
        const listSedes = await cargarSedesOperativas(user);
        setSedes(listSedes);
        const fromReturn = pagosReturnRef.current;
        const initialSede =
          fromReturn?.sedeId && listSedes.some((s) => s.id === fromReturn.sedeId)
            ? fromReturn.sedeId
            : resolveInitialSedeId(user, listSedes);
        if (sedeLocked && user.sedeId && !listSedes.some((s) => s.id === user.sedeId)) {
          showMsg('Tu sede está inactiva. Contacta al administrador.', 'error');
        }
        setSedeId(initialSede);
      } catch {
        showMsg('Error cargando sedes desde el catálogo API.', 'error');
      } finally {
        setLoadingCatalog(false);
      }
    };
    loadSedes();
  }, [user, showMsg, sedeLocked]);

  const gruposRequestRef = useRef(0);
  const recargarGrupos = useCallback(async () => {
    if (!sedeId) return;
    const requestId = ++gruposRequestRef.current;
    const sedeConsultada = sedeId;
    try {
      const listGrupos = (
        await ApiService.getGrupos(sedeConsultada, { soloActivos: false })
      ).sort((a, b) => {
        const aIn = a.activo === false ? 1 : 0;
        const bIn = b.activo === false ? 1 : 0;
        if (aIn !== bIn) return aIn - bIn;
        return a.nombre.localeCompare(b.nombre, 'es');
      });
      if (requestId !== gruposRequestRef.current) return;
      setGrupos(listGrupos);
      const fromReturn = pagosReturnRef.current;
      setGrupoId((prev) => {
        if (fromReturn?.grupoId && listGrupos.some((g) => g.id === fromReturn.grupoId)) {
          return fromReturn.grupoId;
        }
        const activos = listGrupos.filter((g) => g.activo !== false);
        return listGrupos.some((g) => g.id === prev)
          ? prev
          : activos[0]?.id || listGrupos[0]?.id || '';
      });
    } catch {
      if (requestId !== gruposRequestRef.current) return;
      showMsg('Error al cargar grupos de la sede.', 'error');
    }
  }, [sedeId, showMsg]);

  useEffect(() => {
    if (!sedeId) return;
    void recargarGrupos();
  }, [sedeId, recargarGrupos]);

  const handleGrupoCreado = useCallback(
    (grupo: Grupo) => {
      setGrupos((prev) => (prev.some((g) => g.id === grupo.id) ? prev : [...prev, grupo]));
      setGrupoId(grupo.id);
    },
    []
  );

  const handleGrupoActualizado = useCallback((grupo: Grupo) => {
    setGrupos((prev) => {
      const next = prev.map((g) => (g.id === grupo.id ? { ...g, ...grupo } : g));
      if (!next.some((g) => g.id === grupo.id)) next.push(grupo);
      return next;
    });
    if (grupo.activo === false) {
      setGrupoId((prev) => (prev === grupo.id ? '' : prev));
    }
  }, []);

  useEffect(() => {
    const ret = pagosReturnRef.current;
    if (!ret?.jugadorId || !sedeId || !grupoId || restaurandoAlumnoRef.current) return;
    if (ret.sedeId && ret.sedeId !== sedeId) return;
    if (ret.grupoId && ret.grupoId !== grupoId) return;

    restaurandoAlumnoRef.current = true;
    const grupoNombre =
      ret.grupoNombre || grupos.find((g) => g.id === ret.grupoId)?.nombre || '';

    void (async () => {
      try {
        let nombre = ret.nombre || '';
        let estatusPago: string | undefined;
        let esPrueba: boolean | undefined;
        try {
          const j = await ApiService.getJugadorById(ret.jugadorId);
          nombre = j.nombre || nombre;
          estatusPago = j.estatusPago;
          esPrueba = j.esPrueba;
        } catch {
          /* usa datos del return */
        }
        const sel = await cargarSeleccionAlumno({
          jugadorId: ret.jugadorId,
          nombre: nombre || 'Alumno',
          grupoId: ret.grupoId || grupoId,
          grupoNombre,
          sedeId: ret.sedeId || sedeId,
          estatusPago,
          esPrueba,
        });
        setSeleccionAlumno(sel);
        setActiveTab('ingresos');
        if (ret.modoCobroRapido) setModoCobroRapido(true);
        showMsg(
          ret.modoCobroRapido
            ? `Listo para cobrar a ${sel.nombre}.`
            : `Alumno restaurado: ${sel.nombre}.`,
          'success'
        );
      } catch {
        showMsg('No se pudo restaurar el alumno en pagos.', 'error');
      } finally {
        clearPagosAlumnoReturn();
        pagosReturnRef.current = null;
      }
    })();
  }, [sedeId, grupoId, grupos, showMsg]);

  useEffect(() => {
    if (!grupoId) {
      setJugadoresGrupo([]);
      return;
    }
    void ApiService.getJugadores(grupoId)
      .then(setJugadoresGrupo)
      .catch(() => setJugadoresGrupo([]));
  }, [grupoId, historialRefreshKey, buscadorRefreshKey]);

  const grupoActivo = useMemo(() => grupos.find((g) => g.id === grupoId), [grupos, grupoId]);

  const { tarifaMensualAca } = useMontosClaveIngresoSede(sedeId || undefined);
  const tarifaMensual = useMemo(
    () =>
      tarifaMensualAca ??
      inferTarifaMensual(grupoActivo?.categoria || ''),
    [tarifaMensualAca, grupoActivo]
  );

  const sedesVisibles = useMemo(() => sedes, [sedes]);

  const onCambioIngresos = useCallback(() => {
    setHistorialRefreshKey((k) => k + 1);
  }, []);

  const irACobrarDeudor = useCallback(
    async (deudor: DeudorAcademia) => {
      const gid = deudor.grupo?.id ?? grupoId;
      const gnom = deudor.grupo?.nombre ?? grupos.find((g) => g.id === gid)?.nombre ?? '';
      try {
        const sel = await cargarSeleccionAlumno({
          jugadorId: deudor.alumnoId,
          nombre: deudor.nombreCompleto,
          grupoId: gid,
          grupoNombre: gnom,
          sedeId,
          estatusPago: deudor.estatusPago,
          esPrueba: deudor.esPrueba,
        });
        if (gid) setGrupoId(gid);
        setSeleccionAlumno(sel);
        setActiveTab('ingresos');
        showMsg(`Listo para cobrar a ${deudor.nombreCompleto}.`, 'success');
      } catch {
        showMsg('No se pudo cargar el alumno para cobrar.', 'error');
      }
    },
    [grupoId, grupos, sedeId, showMsg]
  );

  const activeSedeNombre = sedes.find((s) => s.id === sedeId)?.nombre || '—';

  const pagosTabs = useMemo(() => {
    const tabs: { id: PagosTab; label: string; icon: typeof Receipt }[] = [
      { id: 'ingresos', label: 'Buscar y cobrar', icon: Users },
    ];
    if (puedeVerHistorial) {
      tabs.push({ id: 'historial', label: 'Historial general', icon: ListChecks });
    }
    tabs.push(
      { id: 'caja', label: 'Caja', icon: Banknote },
      { id: 'deudores', label: 'Deudores', icon: AlertTriangle }
    );
    if (puedeVerCancelaciones) {
      tabs.push({ id: 'cancelaciones', label: 'Cancelaciones', icon: Ban });
    }
    return tabs;
  }, [puedeVerHistorial, puedeVerCancelaciones]);

  useEffect(() => {
    if (activeTab === 'cancelaciones' && !puedeVerCancelaciones) {
      setActiveTab('ingresos');
    }
  }, [activeTab, puedeVerCancelaciones]);

  const tituloTab =
    activeTab === 'ingresos'
      ? 'Buscar y cobrar'
      : activeTab === 'historial'
        ? 'Historial de ingresos'
        : activeTab === 'caja'
          ? 'Manejo de Caja'
          : activeTab === 'cancelaciones'
            ? 'Cancelaciones de pagos'
            : 'Deudores de la academia';

  // Evita la pantalla intermedia (hub / inicio academia) al venir del cajero
  // o de Catálogos → Jugadores.
  const cobroRapidoActivo =
    (esCajero && modoCobroRapido) || (desdeCatalogoRef.current && modoCobroRapido);

  return (
    <div id="pagos-view" className="w-full mx-auto p-1.5 sm:p-4">
      <div
        className={`bg-white shadow-2xl rounded-3xl overflow-hidden flex flex-col border border-gray-100 text-neutral-800 ${
          cobroRapidoActivo ? 'min-h-[560px]' : 'min-h-[750px]'
        }`}
      >
        {cobroRapidoActivo ? (
          <div className="bg-emerald-50 border-b border-emerald-100 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-wider text-emerald-800/80">
                Cobro rápido
              </p>
              <p className="text-sm font-bold text-emerald-950 truncate">
                {seleccionAlumno?.nombre || 'Cargando alumno…'}
                <span className="font-medium text-emerald-800/80">
                  {' '}
                  · {seleccionAlumno?.grupoNombre || grupoActivo?.nombre || '—'} · {activeSedeNombre}
                </span>
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-800 bg-white/80 border border-emerald-200 px-2.5 py-1 rounded-full">
              <Sparkles className="w-3 h-3 text-emerald-600" /> Autocompletado
            </span>
          </div>
        ) : (
          <>
            <div className="bg-slate-50 border-b border-slate-200 p-5 sm:p-6 space-y-4">
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <Receipt className="w-5 h-5 text-slate-600" />
                  <span className="font-semibold text-sm text-slate-800">Registro rápido</span>
                </div>
                <span className="flex items-center gap-1.5 text-[10px] bg-white text-slate-600 px-3 py-1 rounded-full border border-slate-200 font-medium">
                  <Sparkles className="w-3 h-3 text-blue-500" /> Autocompletado activo
                </span>
              </div>

              <div
                className={`grid grid-cols-1 gap-3 ${
                  sedeLocked ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
                }`}
              >
                {!sedeLocked ? (
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-medium text-slate-500 tracking-wider block">
                      Sede
                    </label>
                    <div className="relative">
                      <MapPin className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                      <select
                        id="select-pagos-sede"
                        value={sedeId}
                        onChange={(e) => setSedeId(e.target.value)}
                        disabled={sedesVisibles.length <= 1}
                        className="w-full bg-white border border-slate-200 rounded-xl pl-8.5 pr-3 py-2 text-slate-800 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer disabled:opacity-80 disabled:cursor-not-allowed"
                      >
                        {loadingCatalog ? (
                          <option>Cargando...</option>
                        ) : (
                          sedesVisibles.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.nombre}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>
                ) : null}

                <div className="space-y-1">
                  <label className="text-[10px] uppercase font-medium text-slate-500 tracking-wider block">
                    Grupo
                  </label>
                  <div className="relative">
                    <Users className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                    <select
                      id="select-pagos-grupo"
                      value={grupoId}
                      onChange={(e) => setGrupoId(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl pl-8.5 pr-3 py-2 text-slate-800 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
                      disabled={grupos.length === 0}
                    >
                      {grupos.length === 0 ? (
                        <option>Sin grupos</option>
                      ) : (
                        grupos.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.activo === false ? `${g.nombre} (inactivo)` : g.nombre}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] uppercase font-medium text-slate-500 tracking-wider block">
                    Tarifa mensual ref.
                  </label>
                  <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2">
                    <Wallet className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="text-xs font-semibold text-slate-800">
                      {formatMonto(tarifaMensual)}
                    </span>
                    <span className="text-[9px] text-slate-500 truncate">
                      {grupoActivo?.categoria || '—'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-6 bg-white border-b border-gray-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div className="flex gap-4 items-center">
                <div className="w-1 h-11 bg-slate-900 rounded-full shrink-0" />
                <div>
                  <h3 className="text-xl font-semibold text-slate-900 leading-tight">{tituloTab}</h3>
                  <p className="text-[11px] text-slate-500 font-medium uppercase tracking-wider mt-0.5">
                    Sede: {activeSedeNombre} / {grupoActivo?.nombre || '—'}
                  </p>
                </div>
              </div>
            </div>
          </>
        )}

        <AnimatePresence>
          {actionMessage && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className={`px-6 py-3 text-xs border-b flex items-center gap-2 ${
                actionMessage.type === 'error'
                  ? 'bg-red-50 text-red-800 border-red-100'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-100'
              }`}
            >
              {actionMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{actionMessage.text}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {!cobroRapidoActivo ? (
          <div className="flex border-b border-gray-100 bg-gray-50/60 overflow-x-auto">
            {pagosTabs.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                id={`tab-pagos-${id}`}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex items-center gap-1.5 px-5 py-3 text-[11px] font-black uppercase tracking-wider transition cursor-pointer border-b-2 whitespace-nowrap ${
                  activeTab === id
                    ? 'border-slate-900 text-slate-900 bg-white'
                    : 'border-transparent text-gray-400 hover:text-gray-600 hover:bg-gray-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
        ) : null}

        {activeTab === 'ingresos' && sedeId && (grupoId || puedeCrearGrupo) && (
          <AcademiaAlumnosCobrosView
            user={user}
            sedeId={sedeId}
            sedes={sedesVisibles}
            grupoId={grupoId}
            grupos={grupos}
            tarifaMensual={tarifaMensual}
            seleccionAlumno={seleccionAlumno}
            onSeleccionAlumnoChange={(sel) => {
              setSeleccionAlumno(sel);
              if (!sel) {
                setModoCobroRapido(false);
                if (desdeCatalogoRef.current && setView) {
                  setView('gerencia-catalogos');
                }
              }
            }}
            onGrupoIdChange={setGrupoId}
            onGrupoCreado={handleGrupoCreado}
            onGrupoActualizado={handleGrupoActualizado}
            showMsg={showMsg}
            onCambio={onCambioIngresos}
            sedeNombre={activeSedeNombre}
            buscadorRefreshKey={buscadorRefreshKey}
            setView={setView}
            modoCobroRapido={cobroRapidoActivo}
            etiquetaSalirCobroRapido={
              desdeCatalogoRef.current ? 'Volver a catálogos' : 'Buscar otro'
            }
            onAlumnoEstatusActualizado={(jugadorId, estatusPago) => {
              if (estatusPago) {
                setSeleccionAlumno((prev) => {
                  if (!prev || prev.jugadorId !== jugadorId || prev.estatusPago === estatusPago) {
                    return prev;
                  }
                  return { ...prev, estatusPago };
                });
                return;
              }
              setBuscadorRefreshKey((k) => k + 1);
              setHistorialRefreshKey((k) => k + 1);
            }}
          />
        )}

        {activeTab === 'historial' && puedeVerHistorial && sedeId && grupoId && (
          <div className="p-4 sm:p-6">
            <LibroIngresosUnificadoPanel
              sedeId={sedeId}
              grupoId={grupoId}
              jugadores={jugadoresGrupo}
              refreshKey={historialRefreshKey}
            />
          </div>
        )}

        {activeTab === 'caja' && sedeId && (
          <CajaPagosPanel
            user={user}
            sedeId={sedeId}
            sedeNombre={activeSedeNombre}
            tarifaReferencia={tarifaMensual}
          />
        )}

        {activeTab === 'deudores' && sedeId && (
          <DeudoresAcademiaPanel
            sedeId={sedeId}
            sedeNombre={activeSedeNombre}
            grupos={grupos}
            showMsg={showMsg}
            onIrACobrar={irACobrarDeudor}
          />
        )}

        {activeTab === 'cancelaciones' && puedeVerCancelaciones && (
          <div className="p-4 sm:p-6">
            <CancelacionesPagosPanel
              tipo="ACADEMIA"
              refreshKey={historialRefreshKey}
              showMsg={showMsg}
              variante="academia"
            />
          </div>
        )}

      </div>
    </div>
  );
}
