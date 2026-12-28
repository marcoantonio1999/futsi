/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useCallback, useMemo, useEffect } from 'react';
import { User, TorneoBusquedaResultado, Sede } from '../types';
import { ApiService } from '../api';
import { isSedeLocked, resolveInitialSedeId } from '../utils/roles';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import BuscadorTorneos from './BuscadorTorneos';
import AltaTorneoEquipoPanel from './AltaTorneoEquipoPanel';
import EditarTorneosPanel from './EditarTorneosPanel';
import HojaEquipoTorneoPanel from './HojaEquipoTorneoPanel';
import IngresoTorneoPanel from './IngresoTorneoPanel';
import PartidosProgramadosPanel from './PartidosProgramadosPanel';
import DeudoresTorneoPanel from './DeudoresTorneoPanel';
import CancelacionesPagosPanel from './CancelacionesPagosPanel';
import StepperPagos, { type PasoStepperPagos } from './StepperPagos';
import PasoPostCobroAcciones from './PasoPostCobroAcciones';
import NotaPagoBanner from './NotaPagoBanner';
import { canVerCancelacionesPagos } from '../utils/permisos';
import { canCrearEditarTorneoCatalogo, canGestionarTorneos } from '../utils/permisosCatalogo';
import { abrirComprobanteNotaPago } from '../utils/notaPagoPdf';
import type { NotaPago } from '../api/notasPagoMappers';
import { motion, AnimatePresence } from 'motion/react';
import {
  Trophy,
  AlertCircle,
  CheckCircle2,
  Receipt,
  AlertTriangle,
  Ban,
  Search,
  UserPlus,
  ArrowLeft,
  Pencil,
  MapPin,
  Wallet,
  Swords,
} from 'lucide-react';

interface TorneosIngresosPageProps {
  user: User;
  /** Abre directo la hoja de un equipo (p. ej. desde búsqueda unificada del cajero). */
  initialEquipoId?: string;
  initialEtiqueta?: string;
}

type VistaTorneo = 'cobro' | 'partidos' | 'deudores' | 'cancelaciones';
type ModoCobroPaso1 =
  | 'inicio'
  | 'buscar'
  | 'nuevo-equipo'
  | 'nuevo-torneo'
  | 'editar'
  | 'otros-ingresos';

export default function TorneosIngresosPage({
  user,
  initialEquipoId,
  initialEtiqueta,
}: TorneosIngresosPageProps) {
  const sedeLocked = isSedeLocked(user);
  const puedeVerCancelaciones = canVerCancelacionesPagos(user);
  const puedeGestionarTorneos = canGestionarTorneos(user);
  const puedeCrearEditarTorneo = canCrearEditarTorneoCatalogo(user);
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [sedeId, setSedeId] = useState('');
  const [loadingSedes, setLoadingSedes] = useState(false);
  const [vista, setVista] = useState<VistaTorneo>('cobro');
  const [modoPaso1, setModoPaso1] = useState<ModoCobroPaso1>(
    initialEquipoId ? 'buscar' : 'inicio'
  );
  const [paso, setPaso] = useState<PasoStepperPagos>(initialEquipoId ? 2 : 1);
  const [equipoSeleccionadoId, setEquipoSeleccionadoId] = useState<string | null>(
    initialEquipoId || null
  );
  const [ultimaEtiqueta, setUltimaEtiqueta] = useState(initialEtiqueta || '');
  const [ultimaNotaPago, setUltimaNotaPago] = useState<NotaPago | null>(null);
  const [hojaRefreshKey, setHojaRefreshKey] = useState(0);
  const [cancelacionesRefreshKey, setCancelacionesRefreshKey] = useState(0);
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
      setLoadingSedes(true);
      try {
        const list = await cargarSedesOperativas(user);
        setSedes(list);
        setSedeId(resolveInitialSedeId(user, list));
      } catch {
        showMsg('Error cargando sedes.', 'error');
      } finally {
        setLoadingSedes(false);
      }
    };
    void loadSedes();
  }, [user, showMsg]);

  const sedesVisibles = useMemo(() => sedes, [sedes]);
  const sedeNombre = sedesVisibles.find((s) => s.id === sedeId)?.nombre ?? 'Sede';

  const cambiarSede = (id: string) => {
    setSedeId(id);
    setEquipoSeleccionadoId(null);
    setUltimaEtiqueta('');
    setUltimaNotaPago(null);
    setModoPaso1('inicio');
    setPaso(1);
  };

  useEffect(() => {
    if (vista === 'cancelaciones' && !puedeVerCancelaciones) {
      setVista('cobro');
    }
  }, [vista, puedeVerCancelaciones]);

  const tabs = useMemo(() => {
    const base: { id: VistaTorneo; label: string; icon: typeof Receipt }[] = [
      { id: 'cobro', label: 'Cobro', icon: Receipt },
      { id: 'partidos', label: 'Partidos', icon: Swords },
      { id: 'deudores', label: 'Deudores', icon: AlertTriangle },
    ];
    if (puedeVerCancelaciones) {
      base.push({ id: 'cancelaciones', label: 'Cancelaciones', icon: Ban });
    }
    return base;
  }, [puedeVerCancelaciones]);

  const handleSeleccion = (resultado: TorneoBusquedaResultado) => {
    setEquipoSeleccionadoId(resultado.equipoId);
    setUltimaEtiqueta(resultado.etiqueta);
    setUltimaNotaPago(null);
    setModoPaso1('buscar');
    setPaso(2);
  };

  const cobrarDesdeDeudores = (opts: {
    equipoId: string;
    nombreEquipo: string;
    nombreTorneo: string;
  }) => {
    setVista('cobro');
    setEquipoSeleccionadoId(opts.equipoId);
    setUltimaEtiqueta(`${opts.nombreEquipo} · ${opts.nombreTorneo}`);
    setUltimaNotaPago(null);
    setModoPaso1('buscar');
    setPaso(2);
  };

  const onEquipoCreado = (opts: {
    equipoId: string;
    nombreEquipo: string;
    nombreTorneo: string;
  }) => {
    setEquipoSeleccionadoId(opts.equipoId);
    setUltimaEtiqueta(`${opts.nombreEquipo} · ${opts.nombreTorneo}`);
    setUltimaNotaPago(null);
    setModoPaso1('buscar');
    setPaso(2);
  };

  const limpiarEquipo = () => {
    setEquipoSeleccionadoId(null);
    setUltimaEtiqueta('');
    setUltimaNotaPago(null);
    setModoPaso1('inicio');
    setPaso(1);
  };

  const onPagoRegistrado = (nota: NotaPago | null) => {
    setUltimaNotaPago(nota);
    setHojaRefreshKey((k) => k + 1);
    setCancelacionesRefreshKey((k) => k + 1);
    setPaso(3);
  };

  const imprimirComprobante = async () => {
    if (!ultimaNotaPago) {
      showMsg('Aún no hay comprobante para imprimir.', 'error');
      return;
    }
    try {
      await abrirComprobanteNotaPago(ultimaNotaPago);
    } catch (err) {
      showMsg(
        err instanceof Error ? err.message : 'No se pudo abrir el comprobante.',
        'error'
      );
    }
  };

  const onCambioHoja = () => {
    setHojaRefreshKey((k) => k + 1);
    setCancelacionesRefreshKey((k) => k + 1);
  };

  return (
    <div id="torneos-ingresos-view" className="w-full mx-auto p-1.5 sm:p-4">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden flex flex-col border border-gray-100 min-h-[700px] text-neutral-800">
        <div className="bg-gradient-to-r from-amber-600 via-amber-500 to-orange-500 text-white p-6 sm:p-8 space-y-4">
          <div className="text-center space-y-3">
            <Trophy className="w-10 h-10 mx-auto text-white/90" />
            <h2 className="text-2xl font-black tracking-tight">Ingresos — Torneos</h2>
            <p className="text-sm text-amber-50/95 max-w-lg mx-auto">
              Busca un equipo, registra torneo o equipo, cobra la cuota o registra otros ingresos
              desde las tarjetas de inicio. Desde Deudores puedes cobrar al instante.
            </p>
          </div>
          {sedeLocked ? (
            <p className="text-center text-sm font-semibold text-amber-50/95 inline-flex items-center justify-center gap-1.5 w-full">
              <MapPin className="w-3.5 h-3.5 text-amber-100" />
              {sedeNombre}
            </p>
          ) : (
            <div className="max-w-md mx-auto space-y-1">
              <label className="text-[9px] uppercase font-bold text-amber-100 tracking-wider block">
                Sede
              </label>
              <div className="relative">
                <MapPin className="absolute left-3 top-2.5 w-3.5 h-3.5 text-amber-200" />
                <select
                  id="select-torneos-ingresos-sede"
                  value={sedeId}
                  onChange={(e) => cambiarSede(e.target.value)}
                  disabled={sedesVisibles.length <= 1 || loadingSedes}
                  className="w-full bg-amber-950/30 border border-amber-300/30 rounded-xl pl-8.5 pr-3 py-2 text-white text-xs font-bold focus:outline-none focus:ring-1 focus:ring-white cursor-pointer disabled:opacity-80"
                >
                  {loadingSedes ? (
                    <option>Cargando...</option>
                  ) : sedesVisibles.length === 0 ? (
                    <option value="">Sin sedes activas</option>
                  ) : (
                    sedesVisibles.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nombre}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <p className="text-[10px] text-amber-50/80 text-center">
                Solo sedes activas · {sedeNombre}
              </p>
            </div>
          )}
        </div>

        <div className="flex border-b border-gray-100 bg-gray-50/60 overflow-x-auto">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setVista(id)}
              className={`flex items-center gap-1.5 px-5 py-3 text-[11px] font-black uppercase tracking-wider transition cursor-pointer border-b-2 whitespace-nowrap ${
                vista === id
                  ? 'border-amber-500 text-amber-600 bg-white'
                  : 'border-transparent text-gray-400 hover:text-gray-600 hover:bg-gray-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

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

        {vista === 'deudores' && (
          <div className="p-5 sm:p-8 flex-1">
            <DeudoresTorneoPanel
              sedeId={sedeId || undefined}
              showMsg={showMsg}
              onCobrarEquipo={cobrarDesdeDeudores}
            />
          </div>
        )}

        {vista === 'partidos' && (
          <div className="p-5 sm:p-8 flex-1 w-full">
            <PartidosProgramadosPanel
              sedeId={sedeId || undefined}
              showMsg={showMsg}
              puedeGestionar={puedeGestionarTorneos}
            />
          </div>
        )}

        {vista === 'cancelaciones' && puedeVerCancelaciones && (
          <div className="p-5 sm:p-8 flex-1">
            <CancelacionesPagosPanel
              tipo="TORNEO"
              sedeId={sedeId || undefined}
              refreshKey={cancelacionesRefreshKey}
              showMsg={showMsg}
              variante="torneo"
            />
          </div>
        )}

        {vista === 'cobro' && modoPaso1 === 'otros-ingresos' ? (
          <div className="p-5 sm:p-8 flex-1 space-y-4 w-full">
            <button
              type="button"
              onClick={() => setModoPaso1('inicio')}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-800 hover:text-amber-950 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Volver al inicio
            </button>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Otros ingresos de torneo</h2>
              <p className="text-sm text-gray-500">
                Paso a paso: elige equipo (opcional), registra el cobro e imprime el comprobante.
              </p>
            </div>
            <IngresoTorneoPanel
              sedeId={sedeId || undefined}
              sedeNombre={sedeNombre}
              showMsg={showMsg}
              puedeCancelar
              equipoPreseleccionado={
                equipoSeleccionadoId
                  ? { equipoId: equipoSeleccionadoId, etiqueta: ultimaEtiqueta }
                  : null
              }
              onRegistrado={() => setCancelacionesRefreshKey((k) => k + 1)}
              onCancelado={() => setCancelacionesRefreshKey((k) => k + 1)}
            />
          </div>
        ) : null}

        {vista === 'cobro' && modoPaso1 !== 'otros-ingresos' && (
          <div className="p-5 sm:p-8 flex-1 space-y-5">
            <StepperPagos
              pasoActivo={paso}
              acento="torneo"
              pasos={[
                { id: 1, titulo: 'Equipo', descripcion: 'Buscar equipo o jugador' },
                { id: 2, titulo: 'Cobro', descripcion: 'Adeudo y pago' },
                { id: 3, titulo: 'Listo', descripcion: 'Comprobante e historial' },
              ]}
            />

            {paso === 1 ? (
              <div className="space-y-6">
                {modoPaso1 === 'inicio' ? (
                  <div className="space-y-4">
                    <div className="text-center space-y-1">
                      <h3 className="text-lg font-bold text-gray-900">¿Qué quieres hacer?</h3>
                      <p className="text-sm text-gray-500">
                        Busca un equipo existente
                        {puedeGestionarTorneos
                          ? puedeCrearEditarTorneo
                            ? ', crea un torneo, registra un equipo o edita torneos'
                            : ' o registra un equipo nuevo'
                          : ''}
                        , o registra otros ingresos.
                      </p>
                    </div>
                    <div
                      className={`grid grid-cols-1 gap-3 ${
                        puedeGestionarTorneos
                          ? puedeCrearEditarTorneo
                            ? 'sm:grid-cols-2 lg:grid-cols-3'
                            : 'sm:grid-cols-2 lg:grid-cols-3 max-w-3xl mx-auto'
                          : 'sm:grid-cols-2 max-w-2xl mx-auto'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setModoPaso1('buscar')}
                        className="flex flex-col items-center gap-3 p-6 rounded-2xl border-2 border-amber-200 bg-gradient-to-br from-amber-50 to-white hover:border-amber-400 text-center cursor-pointer transition shadow-sm"
                      >
                        <Search className="w-8 h-8 text-amber-700" />
                        <span className="text-base font-bold text-gray-900">Buscar equipo</span>
                        <span className="text-xs text-gray-500">Por nombre, jugador o liga</span>
                      </button>
                      {puedeGestionarTorneos ? (
                        <>
                          {puedeCrearEditarTorneo ? (
                            <button
                              type="button"
                              onClick={() => setModoPaso1('nuevo-torneo')}
                              className="flex flex-col items-center gap-3 p-6 rounded-2xl border-2 border-amber-200 bg-gradient-to-br from-amber-50 to-white hover:border-amber-400 text-center cursor-pointer transition shadow-sm"
                            >
                              <Trophy className="w-8 h-8 text-amber-700" />
                              <span className="text-base font-bold text-gray-900">Torneo nuevo</span>
                              <span className="text-xs text-gray-500">
                                Solo el torneo, sin equipo
                              </span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setModoPaso1('nuevo-equipo')}
                            className="flex flex-col items-center gap-3 p-6 rounded-2xl border-2 border-amber-200 bg-gradient-to-br from-amber-50 to-white hover:border-amber-400 text-center cursor-pointer transition shadow-sm"
                          >
                            <UserPlus className="w-8 h-8 text-amber-700" />
                            <span className="text-base font-bold text-gray-900">Equipo nuevo</span>
                            <span className="text-xs text-gray-500">
                              En un torneo existente · ir al cobro
                            </span>
                          </button>
                          {puedeCrearEditarTorneo ? (
                            <button
                              type="button"
                              onClick={() => setModoPaso1('editar')}
                              className="flex flex-col items-center gap-3 p-6 rounded-2xl border-2 border-amber-200 bg-gradient-to-br from-amber-50 to-white hover:border-amber-400 text-center cursor-pointer transition shadow-sm"
                            >
                              <Pencil className="w-8 h-8 text-amber-700" />
                              <span className="text-base font-bold text-gray-900">Editar torneos</span>
                              <span className="text-xs text-gray-500">Nombre, montos y modalidad</span>
                            </button>
                          ) : null}
                        </>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setModoPaso1('otros-ingresos')}
                        className="flex flex-col items-center gap-3 p-6 rounded-2xl border-2 border-gray-200 bg-white hover:border-gray-300 text-center cursor-pointer transition shadow-sm"
                      >
                        <Wallet className="w-8 h-8 text-gray-600" />
                        <span className="text-base font-bold text-gray-900">Otros ingresos</span>
                        <span className="text-xs text-gray-500 leading-snug">
                          Uniformes, registros, sanciones u operativos
                        </span>
                      </button>
                    </div>
                  </div>
                ) : null}

                {modoPaso1 === 'buscar' ? (
                  <div className="space-y-4">
                    <button
                      type="button"
                      onClick={() => setModoPaso1('inicio')}
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-800 hover:text-amber-950 cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      Cambiar de opción
                    </button>
                    <div className="rounded-2xl border border-amber-100 bg-gradient-to-b from-amber-50/50 to-white p-5 sm:p-6">
                      <BuscadorTorneos
                        sedeId={sedeId || undefined}
                        onSeleccionar={handleSeleccion}
                      />
                    </div>
                    <div className="py-6 text-center text-gray-400 space-y-2">
                      <Trophy className="w-12 h-12 mx-auto opacity-30" />
                      <p className="text-sm font-semibold">Selecciona un equipo o jugador</p>
                      <p className="text-xs max-w-md mx-auto">
                        Ejemplo: teclea &quot;Ale&quot; para ver Alemania, Liga Española o Alejandro
                        González en distintos equipos.
                      </p>
                    </div>
                  </div>
                ) : null}

                {modoPaso1 === 'nuevo-equipo' && puedeGestionarTorneos ? (
                  <div className="space-y-4">
                    <button
                      type="button"
                      onClick={() => setModoPaso1('inicio')}
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-800 hover:text-amber-950 cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      Cambiar de opción
                    </button>
                    <AltaTorneoEquipoPanel
                      user={user}
                      sedeId={sedeId || undefined}
                      modo="equipo"
                      showMsg={showMsg}
                      onEquipoCreado={onEquipoCreado}
                      onSolicitarCrearTorneo={
                        puedeCrearEditarTorneo
                          ? () => setModoPaso1('nuevo-torneo')
                          : undefined
                      }
                    />
                  </div>
                ) : null}

                {modoPaso1 === 'nuevo-torneo' && puedeCrearEditarTorneo ? (
                  <div className="space-y-4">
                    <button
                      type="button"
                      onClick={() => setModoPaso1('inicio')}
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-800 hover:text-amber-950 cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      Cambiar de opción
                    </button>
                    <AltaTorneoEquipoPanel
                      user={user}
                      sedeId={sedeId || undefined}
                      modo="torneo"
                      showMsg={showMsg}
                      onTorneoCreado={() => setModoPaso1('nuevo-equipo')}
                    />
                  </div>
                ) : null}

                {modoPaso1 === 'editar' && puedeCrearEditarTorneo ? (
                  <div className="space-y-4">
                    <button
                      type="button"
                      onClick={() => setModoPaso1('inicio')}
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-800 hover:text-amber-950 cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      Cambiar de opción
                    </button>
                    <div className="rounded-2xl border-2 border-amber-200 bg-gradient-to-br from-amber-50/80 to-white p-4 sm:p-5">
                      <h3 className="text-base font-black text-gray-900 flex items-center gap-2 mb-3">
                        <Pencil className="w-5 h-5 text-amber-700" />
                        Editar torneos
                      </h3>
                      <EditarTorneosPanel
                        user={user}
                        sedeId={sedeId || undefined}
                        showMsg={showMsg}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {paso === 2 && equipoSeleccionadoId ? (
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">
                    Hoja del equipo · {ultimaEtiqueta}
                  </p>
                  <button
                    type="button"
                    onClick={limpiarEquipo}
                    className="text-sm font-bold text-amber-800 cursor-pointer hover:underline"
                  >
                    Cambiar equipo
                  </button>
                </div>
                <div key={`${equipoSeleccionadoId}-cobro`}>
                  <HojaEquipoTorneoPanel
                    user={user}
                    sedeId={sedeId || undefined}
                    equipoId={equipoSeleccionadoId}
                    showMsg={showMsg}
                    onActualizada={onCambioHoja}
                    onPagoRegistrado={onPagoRegistrado}
                  />
                </div>
              </section>
            ) : null}

            {paso === 2 && !equipoSeleccionadoId ? (
              <p className="text-sm text-gray-500 text-center py-8">
                Selecciona un equipo para continuar al cobro.
              </p>
            ) : null}

            {paso === 3 && equipoSeleccionadoId ? (
              <PasoPostCobroAcciones
                nombrePersona={ultimaEtiqueta || 'equipo'}
                acento="torneo"
                labelOtro="Otro equipo"
                labelCobrarOtraVez="Otro cobro (mismo equipo)"
                onImprimir={imprimirComprobante}
                onCobrarOtraVez={() => {
                  setUltimaNotaPago(null);
                  setPaso(2);
                }}
                onOtroAlumno={limpiarEquipo}
              >
                <div className="space-y-4">
                  {ultimaNotaPago ? (
                    <NotaPagoBanner
                      nota={ultimaNotaPago}
                      onCerrar={() => setUltimaNotaPago(null)}
                    />
                  ) : null}
                  <div key={`${equipoSeleccionadoId}-post-${hojaRefreshKey}`}>
                    <HojaEquipoTorneoPanel
                      user={user}
                      sedeId={sedeId || undefined}
                      equipoId={equipoSeleccionadoId}
                      showMsg={showMsg}
                      ocultarFormularioCobro
                      onActualizada={onCambioHoja}
                    />
                  </div>
                </div>
              </PasoPostCobroAcciones>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
