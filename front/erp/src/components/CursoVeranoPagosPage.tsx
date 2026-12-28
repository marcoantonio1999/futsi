/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { User, AppView, Sede } from '../types';
import { ApiService } from '../api';
import { isSedeLocked, resolveInitialSedeId } from '../utils/roles';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import {
  canVerInscripcionesCursoVerano,
  canGestionarInscripcionesCursoVerano,
  canVerMovimientosCursoVerano,
  canVerPagosCursoVerano,
  canRegistrarPagosCursoVerano,
  canVerCancelacionesPagos,
} from '../utils/permisos';
import CursoVeranoInscritosCobrosView from './CursoVeranoInscritosCobrosView';
import CursoVeranoDeudoresPanel from './CursoVeranoDeudoresPanel';
import CursoVeranoMovimientosPanel from './CursoVeranoMovimientosPanel';
import CancelacionesPagosPanel from './CancelacionesPagosPanel';
import CorteDiarioPanel from './CorteDiarioPanel';
import type { SeleccionInscritoCurso } from './BuscadorInscritoCursoVerano';
import { cargarSeleccionInscrito } from './BuscadorInscritoCursoVerano';
import type { InscripcionCursoVerano } from '../api/cursosVeranoMappers';
import { peekPagosCvReturn, clearPagosCvReturn } from '../utils/catalogoFocus';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sun,
  MapPin,
  AlertCircle,
  CheckCircle2,
  Users,
  ListChecks,
  AlertTriangle,
  Ban,
  Receipt,
} from 'lucide-react';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';

interface CursoVeranoPagosPageProps {
  user: User;
  setView?: (view: AppView) => void;
}

type TabCurso = 'participantes' | 'deudores' | 'movimientos' | 'corte' | 'cancelaciones';

const TABS: { id: TabCurso; label: string; icon: typeof Users }[] = [
  { id: 'participantes', label: 'Buscar y cobrar', icon: Users },
  { id: 'deudores', label: 'Quién debe', icon: AlertTriangle },
  { id: 'movimientos', label: 'Historial general', icon: ListChecks },
  { id: 'corte', label: 'Corte diario', icon: Receipt },
  { id: 'cancelaciones', label: 'Cancelaciones', icon: Ban },
];

function tabsVisiblesPara(user: User): TabCurso[] {
  const tabs: TabCurso[] = [];
  if (
    canVerInscripcionesCursoVerano(user) ||
    canVerPagosCursoVerano(user) ||
    canRegistrarPagosCursoVerano(user)
  ) {
    tabs.push('participantes');
  }
  if (canVerInscripcionesCursoVerano(user)) tabs.push('deudores');
  if (canVerMovimientosCursoVerano(user)) {
    tabs.push('movimientos');
    tabs.push('corte');
  }
  if (canVerCancelacionesPagos(user)) tabs.push('cancelaciones');
  return tabs;
}

export default function CursoVeranoPagosPage({ user, setView }: CursoVeranoPagosPageProps) {
  const sedeLocked = isSedeLocked(user);
  const pagosCvReturnRef = useRef(peekPagosCvReturn());
  const restaurandoRef = useRef(false);
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [sedeId, setSedeId] = useState('');
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [tab, setTab] = useState<TabCurso>('participantes');
  const [movRefreshKey, setMovRefreshKey] = useState(0);
  const [seleccionInscrito, setSeleccionInscrito] = useState<SeleccionInscritoCurso | null>(null);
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
        const fromReturn = pagosCvReturnRef.current;
        const initialSede =
          fromReturn?.sedeId && listSedes.some((s) => s.id === fromReturn.sedeId)
            ? fromReturn.sedeId
            : resolveInitialSedeId(user, listSedes);
        setSedeId(initialSede);
      } catch {
        showMsg('Error cargando sedes.', 'error');
      } finally {
        setLoadingCatalog(false);
      }
    };
    void loadSedes();
  }, [user, showMsg]);

  useEffect(() => {
    const ret = pagosCvReturnRef.current;
    if (!ret?.inscripcionId || !ret.cursoId || !sedeId || restaurandoRef.current) return;
    restaurandoRef.current = true;
    void (async () => {
      try {
        const insc = await ApiService.getInscripcionCurso(ret.cursoId, ret.inscripcionId);
        const sel = await cargarSeleccionInscrito(ret.cursoId, insc);
        setSeleccionInscrito(sel);
        setTab('participantes');
      } catch {
        showMsg('No se pudo restaurar el participante desde catálogos.', 'error');
      } finally {
        clearPagosCvReturn();
        pagosCvReturnRef.current = null;
      }
    })();
  }, [sedeId, showMsg]);

  const sedesVisibles = useMemo(() => sedes, [sedes]);
  const tabsVisibles = useMemo(() => tabsVisiblesPara(user), [user]);
  const puedeRegistrarPagos = canRegistrarPagosCursoVerano(user);
  const puedeGestionarInscripciones = canGestionarInscripcionesCursoVerano(user);
  const puedeVerParticipantes =
    canVerInscripcionesCursoVerano(user) ||
    canVerPagosCursoVerano(user) ||
    puedeRegistrarPagos;

  const sedeNombre = sedesVisibles.find((s) => s.id === sedeId)?.nombre ?? 'Sede';

  useEffect(() => {
    if (tabsVisibles.length > 0 && !tabsVisibles.includes(tab)) {
      setTab(tabsVisibles[0]);
    }
  }, [tabsVisibles, tab]);

  const onMovimientoRegistrado = useCallback(() => {
    setMovRefreshKey((k) => k + 1);
  }, []);

  const irACobrarDeudor = useCallback(
    async (insc: InscripcionCursoVerano) => {
      const cursoId = insc.cursoVeranoId;
      if (!cursoId) {
        showMsg('No se pudo identificar el curso del participante.', 'error');
        return;
      }
      try {
        const sel = await cargarSeleccionInscrito(cursoId, insc);
        setSeleccionInscrito(sel);
        setTab('participantes');
        showMsg(`Listo para cobrar a ${insc.nombre} ${insc.apellido}`.trim(), 'success');
      } catch {
        showMsg('No se pudo cargar el participante.', 'error');
      }
    },
    [showMsg]
  );

  return (
    <div id="curso-verano-pagos-view" className="w-full mx-auto p-1.5 sm:p-4">
      <div className="bg-white shadow-xl rounded-2xl overflow-hidden flex flex-col border border-gray-100 min-h-[640px] text-neutral-800">
        <div className="bg-gradient-to-r from-amber-600 to-orange-500 text-white px-4 sm:px-6 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <Sun className="w-5 h-5 text-amber-100" />
              <h1 className="font-black text-sm uppercase tracking-wide">Curso de verano — Pagos</h1>
            </div>
            {sedeLocked ? (
              <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-50">
                <MapPin className="w-3.5 h-3.5 text-amber-100 shrink-0" />
                {sedeNombre}
              </p>
            ) : (
              <div className="flex items-center gap-2 min-w-[160px]">
                <MapPin className="w-3.5 h-3.5 text-amber-100 shrink-0" />
                <select
                  value={sedeId}
                  onChange={(e) => {
                    setSedeId(e.target.value);
                    setSeleccionInscrito(null);
                  }}
                  disabled={sedesVisibles.length <= 1 || loadingCatalog}
                  className="flex-1 bg-white/15 border border-white/25 rounded-lg px-2 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-80"
                >
                  {loadingCatalog ? (
                    <option>Cargando…</option>
                  ) : (
                    sedesVisibles.map((s) => (
                      <option key={s.id} value={s.id} className="text-gray-900">
                        {s.nombre}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}
          </div>
          <p className="text-xs text-amber-100/90 mt-2">
            {sedeLocked
              ? 'En cada pestaña filtras por curso o todos los cursos.'
              : 'Elige sede arriba; en cada pestaña filtras por curso o todos los cursos.'}
          </p>
        </div>

        <div className="px-4 sm:px-6 py-4 border-b border-gray-100 bg-gray-50/40">
          <div className="flex border border-gray-200 rounded-xl overflow-hidden bg-white">
            {TABS.filter((t) => tabsVisibles.includes(t.id)).map((t) => {
              const Icon = t.icon;
              const activo = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                    activo ? 'bg-amber-500 text-white' : 'text-gray-500 hover:bg-gray-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <AnimatePresence>
          {actionMessage && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className={`px-4 py-2.5 text-xs border-b flex items-center gap-2 ${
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
          {!sedeId ? (
            <div className="text-center text-sm text-gray-400 py-16">Selecciona una sede.</div>
          ) : tab === 'participantes' && puedeVerParticipantes ? (
            <CursoVeranoInscritosCobrosView
              user={user}
              sedeId={sedeId}
              seleccion={seleccionInscrito}
              onSeleccionar={setSeleccionInscrito}
              showMsg={showMsg}
              onCambio={onMovimientoRegistrado}
              refreshKey={movRefreshKey}
              puedeGestionarInscripciones={puedeGestionarInscripciones}
              puedeRegistrarPagos={puedeRegistrarPagos}
              mostrarHistorial={true}
              setView={setView}
            />
          ) : tab === 'deudores' ? (
            <CursoVeranoDeudoresPanel
              sedeId={sedeId}
              sedeNombre={sedeNombre}
              refreshKey={movRefreshKey}
              showMsg={showMsg}
              onIrACobrar={puedeVerParticipantes ? irACobrarDeudor : undefined}
            />
          ) : tab === 'corte' ? (
            <CorteDiarioPanel
              sedeId={sedeId}
              sedeNombre={sedeNombre}
              origen="CURSO_VERANO"
              refreshKey={movRefreshKey}
              showMsg={showMsg}
            />
          ) : tab === 'cancelaciones' ? (
            <CancelacionesPagosPanel
              tipo="CURSO_VERANO"
              refreshKey={movRefreshKey}
              showMsg={showMsg}
              variante="curso"
            />
          ) : (
            <CursoVeranoMovimientosPanel
              sedeId={sedeId}
              sedeNombre={sedeNombre}
              refreshKey={movRefreshKey}
              showMsg={showMsg}
            />
          )}
        </div>
      </div>
    </div>
  );
}
