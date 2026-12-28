/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { User, Sede, EgresosTab } from '../types';
import { ApiService } from '../api';
import RegistroGastoCursoVeranoPanel from './RegistroGastoCursoVeranoPanel';
import CursoVeranoEgresosHistorialPanel from './CursoVeranoEgresosHistorialPanel';
import EgresosModuloTabs from './EgresosModuloTabs';
import { isSedeLocked, resolveInitialSedeId } from '../utils/roles';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import {
  canGestionarGastosCursoVerano,
  canVerMovimientosCursoVerano,
} from '../utils/permisos';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowDownCircle, MapPin, AlertCircle, CheckCircle2 } from 'lucide-react';

interface EgresosCursoVeranoPageProps {
  user: User;
  /** Cajero: registro ágil (historial/notas colapsables). */
  modoEgresoRapido?: boolean;
}

export default function EgresosCursoVeranoPage({
  user,
  modoEgresoRapido = false,
}: EgresosCursoVeranoPageProps) {
  const sedeLocked = isSedeLocked(user);
  const puedeRegistrarGasto = canGestionarGastosCursoVerano(user);
  const puedeVerLista = canVerMovimientosCursoVerano(user);
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [sedeId, setSedeId] = useState('');
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [cursoIdSugerido, setCursoIdSugerido] = useState('');
  const [activeTab, setActiveTab] = useState<EgresosTab>(
    puedeRegistrarGasto ? 'registrar' : 'lista'
  );
  const [listaRefreshKey, setListaRefreshKey] = useState(0);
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
        setSedeId(resolveInitialSedeId(user, listSedes));
      } catch {
        showMsg('Error cargando sedes desde el catálogo API.', 'error');
      } finally {
        setLoadingCatalog(false);
      }
    };
    void loadSedes();
  }, [user, showMsg]);

  const sedesVisibles = useMemo(() => sedes, [sedes]);
  const sedeNombre = sedesVisibles.find((s) => s.id === sedeId)?.nombre ?? 'Sede';

  const onRegistrado = useCallback((cursoId?: string) => {
    if (cursoId) setCursoIdSugerido(cursoId);
    setListaRefreshKey((k) => k + 1);
  }, []);

  return (
    <div id="egresos-curso-verano-view" className="w-full mx-auto p-1.5 sm:p-4">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden flex flex-col border border-gray-100 min-h-[640px] text-neutral-800">
        <div className="bg-gradient-to-r from-red-900 via-red-700 to-rose-600 text-white px-5 sm:px-6 py-4 shadow-md">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <ArrowDownCircle className="w-5 h-5 text-rose-200 shrink-0" />
              <div className="min-w-0">
                <h1 className="font-extrabold text-sm sm:text-base uppercase tracking-wider truncate">
                  Gastos del curso de verano
                </h1>
                <p className="text-[11px] text-rose-100/90 mt-0.5 hidden sm:block">
                  Coaches, materiales, insumos y operación del curso
                </p>
              </div>
            </div>
            {sedeLocked ? (
              <p className="text-sm font-semibold text-rose-50 inline-flex items-center gap-1.5 sm:self-center">
                <MapPin className="w-3.5 h-3.5 text-rose-200" />
                {sedes.find((s) => s.id === sedeId)?.nombre || '—'}
              </p>
            ) : (
              <div className="w-full sm:w-auto sm:min-w-[200px]">
                <label className="text-[9px] uppercase font-bold text-rose-100 tracking-wider block mb-1">
                  Sede
                </label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-2.5 w-3.5 h-3.5 text-rose-200 pointer-events-none" />
                  <select
                    id="select-egresos-curso-verano-sede"
                    value={sedeId}
                    onChange={(e) => {
                      setSedeId(e.target.value);
                      setCursoIdSugerido('');
                    }}
                    disabled={sedesVisibles.length <= 1 || loadingCatalog}
                    className="w-full bg-red-950/40 border border-rose-400/30 rounded-xl pl-9 pr-3 py-2 text-white text-xs font-bold focus:outline-none focus:ring-1 focus:ring-white cursor-pointer disabled:opacity-80"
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
            )}
          </div>
          <p className="text-xs text-rose-100/90 mt-2">
            Elige sede arriba; en cada pestaña filtras por curso o todos los cursos.
          </p>
        </div>

        {sedeId ? (
          <>
            {!modoEgresoRapido ? (
              <EgresosModuloTabs
                activeTab={activeTab}
                onChange={(tab) => {
                  setActiveTab(tab);
                  if (tab === 'lista') setListaRefreshKey((k) => k + 1);
                }}
                accentClass="border-red-600 text-red-700"
                mostrarRegistrar={puedeRegistrarGasto}
                mostrarLista={puedeVerLista}
                labels={{ registrar: 'Registrar gasto', lista: 'Historial general' }}
              />
            ) : null}

            <AnimatePresence>
              {actionMessage && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className={`px-5 py-3 text-xs border-b flex items-center gap-2 ${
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

            <div className="p-4 sm:p-6 flex-1">
              {activeTab === 'registrar' && puedeRegistrarGasto ? (
                <RegistroGastoCursoVeranoPanel
                  user={user}
                  sedeId={sedeId}
                  cursoIdInicial={cursoIdSugerido}
                  onCursoChange={setCursoIdSugerido}
                  showMsg={showMsg}
                  onRegistrado={onRegistrado}
                  refreshKey={listaRefreshKey}
                  modoEgresoRapido={modoEgresoRapido}
                />
              ) : puedeVerLista ? (
                <CursoVeranoEgresosHistorialPanel
                  sedeId={sedeId}
                  sedeNombre={sedeNombre}
                  refreshKey={listaRefreshKey}
                  showMsg={showMsg}
                  user={user}
                />
              ) : (
                <div className="p-8 text-center text-sm text-gray-400 flex-1">
                  Sin permisos para consultar gastos del curso.
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="p-10 text-center flex-1 flex flex-col items-center justify-center gap-2">
            <p className="text-sm font-semibold text-gray-500">Selecciona una sede</p>
            <p className="text-xs text-gray-400 max-w-sm">
              Los gastos se registran por sede; el curso se elige en el formulario de registro.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
