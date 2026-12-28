/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Zona Corporativo — API /egresos-corporativos (Swagger).
 * http://74.208.219.66:3000/api-docs/
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { User, Sede, CorporativoTab } from '../types';
import { ApiService } from '../api';
import PanelEgresosCorporativos from './PanelEgresosCorporativos';
import ListadoEgresosCorporativosPanel from './ListadoEgresosCorporativosPanel';
import EgresosCorporativosTabs from './EgresosCorporativosTabs';
import { ENTIDAD_CORPORATIVO, resolveSedeImputacionInicial, sedesImputacionCorporativo } from '../constants/corporativo';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import { motion, AnimatePresence } from 'motion/react';
import {
  Building2,
  MapPin,
  AlertCircle,
  CheckCircle2,
  Globe2,
} from 'lucide-react';

interface CorporativoPageProps {
  user: User;
}

export default function CorporativoPage({ user }: CorporativoPageProps) {
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [sedeImputacionId, setSedeImputacionId] = useState('');
  const [vistaGlobal, setVistaGlobal] = useState(user.rol === 'administrador');
  const [activeTab, setActiveTab] = useState<CorporativoTab>('registrar');
  const [listadoRefreshKey, setListadoRefreshKey] = useState(0);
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
    const load = async () => {
      setLoadingCatalog(true);
      try {
        const list = await cargarSedesOperativas(user);
        setSedes(list);
        setSedeImputacionId(resolveSedeImputacionInicial(user, list));
      } catch {
        showMsg('Error al cargar sedes para imputación corporativa.', 'error');
      } finally {
        setLoadingCatalog(false);
      }
    };
    load();
  }, [user, showMsg]);

  const sedesImputacion = useMemo(
    () => sedesImputacionCorporativo(user, sedes),
    [user, sedes]
  );

  const sedeImputacionNombre =
    sedesImputacion.find((s) => s.id === sedeImputacionId)?.nombre || '—';

  const puedeVistaGlobal = user.rol === 'administrador';

  const handleRegistroGuardado = useCallback(() => {
    setListadoRefreshKey((k) => k + 1);
  }, []);

  return (
    <div id="corporativo-view" className="w-full mx-auto p-1.5 sm:p-4">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden flex flex-col border border-gray-100 min-h-[750px] text-neutral-800">
        <div className="bg-gradient-to-r from-indigo-950 via-indigo-800 to-sky-800 text-white p-5 sm:p-6 space-y-4 relative shadow-md">
          <div className="flex justify-between items-center flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-sky-300" />
              <span className="font-extrabold text-sm uppercase tracking-wider">
                Entidad Corporativo
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[9px] uppercase font-bold text-indigo-100 tracking-wider block">
                Entidad activa
              </label>
              <div className="flex items-center gap-2 bg-indigo-950/60 border border-sky-500/30 rounded-xl px-3 py-2.5">
                <Building2 className="w-4 h-4 text-sky-300 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-black truncate">{ENTIDAD_CORPORATIVO.nombre}</p>
                  <p className="text-[9px] text-indigo-200/80 truncate">
                    {ENTIDAD_CORPORATIVO.direccion}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[9px] uppercase font-bold text-indigo-100 tracking-wider block">
                Imputar gasto a sede
              </label>
              <div className="relative">
                <MapPin className="absolute left-3 top-2.5 w-3.5 h-3.5 text-sky-300" />
                <select
                  id="select-corporativo-sede-imputacion"
                  value={sedeImputacionId}
                  onChange={(e) => setSedeImputacionId(e.target.value)}
                  disabled={loadingCatalog || sedesImputacion.length === 0}
                  className="w-full bg-indigo-950 border border-sky-500/30 rounded-xl pl-8.5 pr-3 py-2 text-white text-xs font-bold focus:outline-none focus:ring-1 focus:ring-white cursor-pointer disabled:opacity-60"
                >
                  {loadingCatalog ? (
                    <option>Cargando...</option>
                  ) : sedesImputacion.length === 0 ? (
                    <option>Sin sedes</option>
                  ) : (
                    sedesImputacion.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nombre}
                      </option>
                    ))
                  )}
                </select>
              </div>
              {user.rol === 'coordinador' && user.sedeId && (
                <p className="text-[8px] text-indigo-200/80 font-semibold uppercase tracking-wider">
                  Pagos sigue en tu sede fija; aquí defines la sede del egreso corporativo.
                </p>
              )}
            </div>
          </div>

          {puedeVistaGlobal && (
            <label className="flex items-center gap-2 cursor-pointer text-[10px] font-bold text-indigo-100">
              <input
                type="checkbox"
                checked={vistaGlobal}
                onChange={(e) => setVistaGlobal(e.target.checked)}
                className="rounded border-sky-400 text-sky-500 focus:ring-sky-400"
              />
              <Globe2 className="w-3.5 h-3.5" />
              Resumen y listado global (sin filtro sedeId)
            </label>
          )}
        </div>

        <div className="p-6 bg-white border-b border-gray-100">
          <div className="flex gap-4 items-center">
            <div className="w-2.5 h-11 bg-indigo-600 rounded-full shrink-0" />
            <div>
              <h3 className="text-xl font-black text-gray-800 leading-tight">
                {activeTab === 'registrar'
                  ? 'Egresos corporativos'
                  : 'Listado de egresos corporativos'}
              </h3>
              <p className="text-[11px] text-gray-400 font-bold uppercase tracking-wider mt-0.5">
                {vistaGlobal
                  ? 'Todas las sedes'
                  : `Imputación: ${sedeImputacionNombre}`}
              </p>
            </div>
          </div>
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
                  : 'bg-indigo-50 text-indigo-900 border-indigo-100'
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

        <EgresosCorporativosTabs
          activeTab={activeTab}
          onChange={(tab) => {
            setActiveTab(tab);
            if (tab === 'listado') setListadoRefreshKey((k) => k + 1);
          }}
        />

        {sedeImputacionId && activeTab === 'registrar' && (
          <PanelEgresosCorporativos
            user={user}
            sedeImputacionId={sedeImputacionId}
            vistaGlobal={vistaGlobal}
            onRegistroGuardado={handleRegistroGuardado}
            showMsg={showMsg}
          />
        )}

        {sedeImputacionId && activeTab === 'listado' && (
          <ListadoEgresosCorporativosPanel
            sedeImputacionId={sedeImputacionId}
            vistaGlobal={vistaGlobal}
            sedeImputacionNombre={sedeImputacionNombre}
            refreshKey={listadoRefreshKey}
            showMsg={showMsg}
            user={user}
          />
        )}
      </div>
    </div>
  );
}
