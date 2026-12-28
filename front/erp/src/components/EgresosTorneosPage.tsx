/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { User, Sede, EgresosTab } from '../types';
import { ApiService } from '../api';
import EgresosRegistroStepperView from './EgresosRegistroStepperView';
import ListaUnificadaEgresosPanel from './ListaUnificadaEgresosPanel';
import EgresosModuloTabs from './EgresosModuloTabs';
import { isSedeLocked, resolveInitialSedeId } from '../utils/roles';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import { IDS_EGRESO_TORNEO } from '../constants/pagos';
import { canVerCancelacionesPagos } from '../utils/permisos';
import CancelacionesPagosPanel from './CancelacionesPagosPanel';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowDownCircle, MapPin, AlertCircle, CheckCircle2 } from 'lucide-react';

interface EgresosTorneosPageProps {
  user: User;
  /** Cajero: registro ágil (sin stepper; historial/notas colapsables). */
  modoEgresoRapido?: boolean;
}

export default function EgresosTorneosPage({
  user,
  modoEgresoRapido = false,
}: EgresosTorneosPageProps) {
  const sedeLocked = isSedeLocked(user);
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [sedeId, setSedeId] = useState('');
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [activeTab, setActiveTab] = useState<EgresosTab>('registrar');
  const puedeVerCancelaciones = canVerCancelacionesPagos(user) && !modoEgresoRapido;
  const [listaRefreshKey, setListaRefreshKey] = useState(0);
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
      setLoadingCatalog(true);
      try {
        const listSedes = await cargarSedesOperativas(user);
        setSedes(listSedes);
        setSedeId(resolveInitialSedeId(user, listSedes));
      } catch {
        showMsg('Error cargando sedes.', 'error');
      } finally {
        setLoadingCatalog(false);
      }
    };
    void loadSedes();
  }, [user, showMsg]);

  const sedesVisibles = useMemo(() => sedes, [sedes]);
  const activeSedeNombre = sedes.find((s) => s.id === sedeId)?.nombre || '—';

  return (
    <div id="egresos-torneos-view" className="w-full mx-auto p-1.5 sm:p-4">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden flex flex-col border border-gray-100 min-h-[700px] text-neutral-800">
        <div className="bg-gradient-to-r from-amber-700 via-amber-600 to-orange-500 text-white p-5 sm:p-6 space-y-4 shadow-md">
          <div className="flex items-center gap-2">
            <ArrowDownCircle className="w-5 h-5 text-amber-100" />
            <span className="font-extrabold text-sm uppercase tracking-wider">
              Egresos — Torneos
            </span>
          </div>
          {sedeLocked ? (
            <p className="text-sm font-semibold text-amber-50 inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-amber-100" />
              {activeSedeNombre}
            </p>
          ) : (
            <div className="max-w-md space-y-1">
              <label className="text-[9px] uppercase font-bold text-amber-100 tracking-wider block">
                Sede
              </label>
              <div className="relative">
                <MapPin className="absolute left-3 top-2.5 w-3.5 h-3.5 text-amber-200" />
                <select
                  id="select-egresos-torneos-sede"
                  value={sedeId}
                  onChange={(e) => setSedeId(e.target.value)}
                  disabled={sedesVisibles.length <= 1 || loadingCatalog}
                  className="w-full bg-amber-950/30 border border-amber-300/30 rounded-xl pl-8.5 pr-3 py-2 text-white text-xs font-bold focus:outline-none focus:ring-1 focus:ring-white cursor-pointer disabled:opacity-80"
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

        <div className="p-6 bg-white border-b border-gray-100">
          <h3 className="text-xl font-black text-gray-800">
            {activeTab === 'registrar'
              ? 'Gastos de torneo'
              : activeTab === 'lista'
                ? 'Historial de egresos de torneos'
                : 'Cancelaciones de egresos'}
          </h3>
          <p className="text-[11px] text-gray-400 font-bold uppercase tracking-wider mt-0.5">
            Sede: {activeSedeNombre}
          </p>
        </div>

        {!modoEgresoRapido ? (
          <EgresosModuloTabs
            activeTab={activeTab}
            onChange={(tab) => {
              setActiveTab(tab);
              if (tab === 'lista') setListaRefreshKey((k) => k + 1);
              if (tab === 'cancelaciones') setCancelacionesRefreshKey((k) => k + 1);
            }}
            accentClass="border-amber-600 text-amber-700"
            mostrarCancelaciones={puedeVerCancelaciones}
          />
        ) : null}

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

        {sedeId && activeTab === 'registrar' && (
          <EgresosRegistroStepperView
            user={user}
            sedeId={sedeId}
            origenNota="TORNEO"
            conceptoPresetIds={IDS_EGRESO_TORNEO}
            acento="torneo"
            showMsg={showMsg}
            modoEgresoRapido={modoEgresoRapido}
            onRegistroGuardado={() => {
              setListaRefreshKey((k) => k + 1);
              setCancelacionesRefreshKey((k) => k + 1);
            }}
          />
        )}

        {sedeId && activeTab === 'lista' && (
          <ListaUnificadaEgresosPanel
            sedeId={sedeId}
            conceptoPresetIds={[...IDS_EGRESO_TORNEO]}
            origen="TORNEO"
            titulo="Historial de egresos de torneos"
            refreshKey={listaRefreshKey}
            user={user}
            onMessage={(text, type) => {
              showMsg(text, type);
              if (type === 'success') setCancelacionesRefreshKey((k) => k + 1);
            }}
          />
        )}

        {sedeId && activeTab === 'cancelaciones' && puedeVerCancelaciones && (
          <div className="p-4 sm:p-6">
            <CancelacionesPagosPanel
              tipo="EGRESO"
              origenModulo="TORNEO"
              sedeId={sedeId}
              variante="egreso-torneo"
              columnaReferencia="Egreso"
              refreshKey={cancelacionesRefreshKey}
              showMsg={showMsg}
            />
          </div>
        )}
      </div>
    </div>
  );
}
