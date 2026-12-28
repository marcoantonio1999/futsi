/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Gerencia → Curso de verano — estado de resultados esperados/reportados semanal,
 * inputs, outputs y comparativo (análogo a Ventas / academia).
 */

import { useState, useEffect, useMemo } from 'react';
import { User, Sede } from '../types';
import { ApiService } from '../api';
import type { CursoVerano } from '../api/cursosVeranoMappers';
import { isSedeLocked, resolveInitialSedeId } from '../utils/roles';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import CursoVeranoSelector from './CursoVeranoSelector';
import CursoVeranoEstadoEsperadoPanel from './CursoVeranoEstadoEsperadoPanel';
import CursoVeranoEstadoReportadoPanel from './CursoVeranoEstadoReportadoPanel';
import ComparativoCursoVeranoPanel from './ComparativoCursoVeranoPanel';
import CursoVeranoVariablesPanel from './CursoVeranoVariablesPanel';
import {
  canVerInputsCursoVerano,
  canGestionarInputsCursoVerano,
  canVerOutputsCursoVerano,
  canGestionarOutputsCursoVerano,
  canVerReportesCursoVerano,
} from '../utils/permisos';
import {
  Sun,
  BarChart3,
  RefreshCw,
  SlidersHorizontal,
  Banknote,
  Wallet,
  Scale,
  Table2,
} from 'lucide-react';

interface EstimacionCursoVeranoPageProps {
  user: User;
}

type TabCursoVerano =
  | 'inputs'
  | 'outputs'
  | 'esperados'
  | 'comparativo'
  | 'reportado';

const TABS: { id: TabCursoVerano; label: string; icon: typeof BarChart3; requiereReportes?: boolean }[] = [
  { id: 'inputs', label: 'Inputs', icon: SlidersHorizontal },
  { id: 'outputs', label: 'Outputs', icon: Banknote },
  { id: 'esperados', label: 'Estado esperado', icon: Wallet, requiereReportes: true },
  { id: 'comparativo', label: 'Esperado vs reportado', icon: Scale, requiereReportes: true },
  { id: 'reportado', label: 'Estado reportado', icon: Table2, requiereReportes: true },
];

export default function EstimacionCursoVeranoPage({ user }: EstimacionCursoVeranoPageProps) {
  const sedeLocked = isSedeLocked(user);
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [sedeId, setSedeId] = useState('');
  const [curso, setCurso] = useState<CursoVerano | null>(null);
  const [tab, setTab] = useState<TabCursoVerano>('esperados');
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadingSedes, setLoadingSedes] = useState(true);

  const puedeVerInputs = canVerInputsCursoVerano(user);
  const puedeGestionarInputs = canGestionarInputsCursoVerano(user);
  const puedeVerOutputs = canVerOutputsCursoVerano(user);
  const puedeGestionarOutputs = canGestionarOutputsCursoVerano(user);
  const puedeVerReportes = canVerReportesCursoVerano(user);

  useEffect(() => {
    void cargarSedesOperativas(user)
      .then((operativas) => {
        setSedes(operativas);
        setSedeId(resolveInitialSedeId(user, operativas));
      })
      .finally(() => setLoadingSedes(false));
  }, [user]);

  const sedesVisibles = useMemo(() => sedes, [sedes]);
  const sedeNombre = sedes.find((s) => s.id === sedeId)?.nombre ?? '—';
  const tabRequiereCurso = tab === 'inputs' || tab === 'outputs';

  const tabsVisibles = useMemo(
    () =>
      TABS.filter((t) => {
        if (t.requiereReportes && !puedeVerReportes) return false;
        if (t.id === 'inputs' && !puedeVerInputs) return false;
        if (t.id === 'outputs' && !puedeVerOutputs) return false;
        return true;
      }),
    [puedeVerReportes, puedeVerInputs, puedeVerOutputs]
  );

  useEffect(() => {
    if (tabsVisibles.length > 0 && !tabsVisibles.some((t) => t.id === tab)) {
      setTab(tabsVisibles[0].id);
    }
  }, [tabsVisibles, tab]);

  return (
    <div id="estimacion-curso-verano" className="w-full mx-auto p-1.5 sm:p-4">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden border border-gray-100 text-neutral-800 min-h-[700px]">
        <div className="bg-gradient-to-r from-orange-700 via-amber-600 to-orange-600 text-white">
          <div className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-orange-500/40">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-white/15 border border-white/25 flex items-center justify-center">
                <Sun className="w-5 h-5 text-amber-100" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-black tracking-tight uppercase">
                  Curso de verano — Estado de resultados
                </h2>
                <p className="text-[10px] text-orange-100/90 font-bold uppercase tracking-widest">
                  Proyección semanal · Comparativo · Reportado
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRefreshKey((k) => k + 1)}
              className="flex items-center gap-2 px-4 py-2 bg-orange-950/40 hover:bg-orange-950/60 border border-orange-300/30 rounded-xl text-xs font-bold transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Actualizar
            </button>
          </div>

          {tabRequiereCurso && (
            <>
              <div className="px-5 sm:px-6 py-3 flex flex-wrap items-end gap-4 bg-orange-900/30">
                <div>
                  <label className="text-[9px] uppercase font-bold text-orange-100 tracking-wider block mb-1">
                    Sede
                  </label>
                  <select
                    value={sedeId}
                    onChange={(e) => {
                      setSedeId(e.target.value);
                      setCurso(null);
                    }}
                    disabled={sedeLocked || sedesVisibles.length <= 1 || loadingSedes}
                    className="bg-orange-950/50 border border-orange-300/30 rounded-lg px-3 py-1.5 text-xs font-bold text-white cursor-pointer min-w-[200px]"
                  >
                    {sedesVisibles.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nombre}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="ml-auto text-right hidden sm:block">
                  <p className="text-[9px] text-orange-100 uppercase font-bold tracking-widest flex items-center gap-1 justify-end">
                    <BarChart3 className="w-3 h-3" /> Gerencia
                  </p>
                  <p className="text-sm font-bold text-white">{sedeNombre}</p>
                </div>
              </div>

              <div className="p-5 sm:p-6 border-b border-gray-100 bg-orange-50/30">
                {sedeId ? (
                  <CursoVeranoSelector
                    sedeId={sedeId}
                    cursoSeleccionado={curso}
                    onSeleccionar={setCurso}
                    accent="green"
                    refreshKey={refreshKey}
                  />
                ) : (
                  <p className="text-sm text-gray-400">Selecciona una sede.</p>
                )}
              </div>
            </>
          )}
        </div>

        <div className="flex border-b border-gray-200 bg-gray-50 overflow-x-auto">
          {tabsVisibles.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 px-4 py-3 text-[10px] font-black uppercase tracking-wider whitespace-nowrap border-b-2 transition cursor-pointer ${
                tab === id
                  ? 'border-amber-500 text-amber-800 bg-white'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="p-5 sm:p-8">
          {tabRequiereCurso && !curso ? (
            <div className="text-center py-20 text-gray-400 text-sm">
              {sedeId
                ? 'Selecciona un curso de verano para configurar variables.'
                : 'Carga la sede para continuar.'}
            </div>
          ) : tab === 'inputs' && curso ? (
            <CursoVeranoVariablesPanel
              curso={curso}
              tipo="inputs"
              acento="emerald"
              onCambio={() => setRefreshKey((k) => k + 1)}
              puedeGestionar={puedeGestionarInputs}
            />
          ) : tab === 'outputs' && curso ? (
            <CursoVeranoVariablesPanel
              curso={curso}
              tipo="outputs"
              acento="rose"
              onCambio={() => setRefreshKey((k) => k + 1)}
              puedeGestionar={puedeGestionarOutputs}
            />
          ) : tab === 'esperados' ? (
            <CursoVeranoEstadoEsperadoPanel
              sedes={sedesVisibles}
              sedeInicial={sedeId}
              sedeBloqueada={sedeLocked}
              refreshKey={refreshKey}
              soloResultado
              puedeVerReportes={puedeVerReportes}
            />
          ) : tab === 'comparativo' ? (
            <ComparativoCursoVeranoPanel
              sedes={sedesVisibles}
              sedeInicial={sedeId}
              sedeBloqueada={sedeLocked}
              refreshKey={refreshKey}
            />
          ) : tab === 'reportado' ? (
            <CursoVeranoEstadoReportadoPanel
              sedes={sedesVisibles}
              sedeInicial={sedeId}
              sedeBloqueada={sedeLocked}
              refreshKey={refreshKey}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
