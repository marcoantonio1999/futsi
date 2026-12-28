/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Gerencia → Corte de caja diario: ingresos y egresos por sede,
 * filtrable por academia / torneos / curso de verano.
 * Recuerda la última configuración por sede (localStorage).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiService } from '../api';
import type { User, Sede } from '../types';
import type { ModuloCorteDiario } from '../api/cajaMappers';
import { isSedeLocked, resolveInitialSedeId } from '../utils/roles';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import { getLocalTodayISO } from '../constants/pagos';
import CorteDiarioPanel from './CorteDiarioPanel';
import {
  Banknote,
  Calendar,
  GraduationCap,
  Landmark,
  Loader2,
  Sun,
  Trophy,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

const STORAGE_PREFIX = 'corte-caja-config:';

const MODULOS_OPTS: {
  id: ModuloCorteDiario;
  label: string;
  hint: string;
  icon: typeof GraduationCap;
}[] = [
  {
    id: 'ACADEMIA',
    label: 'Academia',
    hint: 'Mensualidades y egresos de academia',
    icon: GraduationCap,
  },
  {
    id: 'TORNEO',
    label: 'Torneos',
    hint: 'Cuotas, otros ingresos y egresos de torneo',
    icon: Trophy,
  },
  {
    id: 'CURSO_VERANO',
    label: 'Curso de verano',
    hint: 'Cobros y gastos del curso de verano',
    icon: Sun,
  },
  {
    id: 'RENTA_CANCHA',
    label: 'Renta de canchas',
    hint: 'Cargos y cobros de renta de cancha',
    icon: Landmark,
  },
];

type ConfigSede = {
  fecha?: string;
  fechaDesde?: string;
  fechaHasta?: string;
  modulos: ModuloCorteDiario[];
};

const MODULOS_DEFAULT: ModuloCorteDiario[] = [
  'ACADEMIA',
  'TORNEO',
  'CURSO_VERANO',
  'RENTA_CANCHA',
];

function esModuloCorte(m: unknown): m is ModuloCorteDiario {
  return (
    m === 'ACADEMIA' || m === 'TORNEO' || m === 'CURSO_VERANO' || m === 'RENTA_CANCHA'
  );
}

function leerConfig(sedeId: string): ConfigSede {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${sedeId}`);
    if (!raw) return { modulos: [...MODULOS_DEFAULT] };
    const parsed = JSON.parse(raw) as ConfigSede;
    const modulos = Array.isArray(parsed.modulos)
      ? parsed.modulos.filter(esModuloCorte)
      : [];
    const hoy = getLocalTodayISO();
    const legacyFecha = typeof parsed.fecha === 'string' ? parsed.fecha : undefined;
    const fechaDesde =
      typeof parsed.fechaDesde === 'string'
        ? parsed.fechaDesde
        : legacyFecha && legacyFecha <= hoy
          ? legacyFecha
          : undefined;
    const fechaHasta =
      typeof parsed.fechaHasta === 'string'
        ? parsed.fechaHasta
        : legacyFecha && legacyFecha <= hoy
          ? legacyFecha
          : undefined;
    return {
      fechaDesde,
      fechaHasta,
      modulos: modulos.length ? modulos : [...MODULOS_DEFAULT],
    };
  } catch {
    return { modulos: [...MODULOS_DEFAULT] };
  }
}

function guardarConfig(sedeId: string, cfg: ConfigSede) {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${sedeId}`, JSON.stringify(cfg));
  } catch {
    /* ignore quota */
  }
}

interface CorteCajaDiarioPageProps {
  user: User;
}

export default function CorteCajaDiarioPage({ user }: CorteCajaDiarioPageProps) {
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [loadingSedes, setLoadingSedes] = useState(true);
  const [sedeId, setSedeId] = useState('');
  const [fechaDesde, setFechaDesde] = useState(getLocalTodayISO());
  const [fechaHasta, setFechaHasta] = useState(getLocalTodayISO());
  const [modulos, setModulos] = useState<ModuloCorteDiario[]>([
    'ACADEMIA',
    'TORNEO',
    'CURSO_VERANO',
    'RENTA_CANCHA',
  ]);
  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  /** Evita que el efecto de persistencia pise la config al hidratar/cambiar sede. */
  const skipPersistRef = useRef(true);
  const sedePrevRef = useRef('');
  const configActualRef = useRef({
    fechaDesde: getLocalTodayISO(),
    fechaHasta: getLocalTodayISO(),
    modulos: [...MODULOS_DEFAULT] as ModuloCorteDiario[],
  });

  const sedesVisibles = useMemo(() => sedes, [sedes]);
  const sedeBloqueada = isSedeLocked(user);
  const sedeNombre = sedesVisibles.find((s) => s.id === sedeId)?.nombre;

  const showMsg = useCallback((text: string, type: 'success' | 'error') => {
    setMsg({ text, type });
    setTimeout(() => setMsg(null), 5000);
  }, []);

  useEffect(() => {
    configActualRef.current = { fechaDesde, fechaHasta, modulos };
  }, [fechaDesde, fechaHasta, modulos]);

  useEffect(() => {
    let cancelled = false;
    setLoadingSedes(true);
    void cargarSedesOperativas(user)
      .then((operativas) => {
        if (cancelled) return;
        setSedes(operativas);
        const inicial = resolveInitialSedeId(user, operativas);
        setSedeId(inicial);
      })
      .catch(() => {
        if (!cancelled) setSedes([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSedes(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Cargar última configuración al cambiar de sede (sin pisar la sede anterior).
  useEffect(() => {
    if (!sedeId) return;

    const prev = sedePrevRef.current;
    if (prev && prev !== sedeId) {
      guardarConfig(prev, configActualRef.current);
    }
    sedePrevRef.current = sedeId;

    skipPersistRef.current = true;
    const cfg = leerConfig(sedeId);
    const hoy = getLocalTodayISO();
    const desde =
      cfg.fechaDesde && cfg.fechaDesde <= hoy ? cfg.fechaDesde : hoy;
    const hasta =
      cfg.fechaHasta && cfg.fechaHasta <= hoy && cfg.fechaHasta >= desde
        ? cfg.fechaHasta
        : desde;
    setModulos(cfg.modulos);
    setFechaDesde(desde);
    setFechaHasta(hasta);
    setRefreshKey((k) => k + 1);
  }, [sedeId]);

  // Persistir por sede (omitir el tick de hidratación tras cambiar sede).
  useEffect(() => {
    if (!sedeId) return;
    if (skipPersistRef.current) {
      skipPersistRef.current = false;
      return;
    }
    guardarConfig(sedeId, { fechaDesde, fechaHasta, modulos });
  }, [sedeId, fechaDesde, fechaHasta, modulos]);

  const toggleModulo = (id: ModuloCorteDiario) => {
    setModulos((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) {
          showMsg('Debes dejar al menos un módulo seleccionado.', 'error');
          return prev;
        }
        return prev.filter((m) => m !== id);
      }
      return [...prev, id];
    });
  };

  return (
    <div id="corte-caja-diario-view" className="w-full mx-auto p-1.5 sm:p-4">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden border border-gray-100 text-neutral-800 min-h-[700px] flex flex-col">
        <div className="bg-gradient-to-r from-slate-800 via-slate-700 to-emerald-800 text-white p-6 sm:p-8 space-y-2">
          <Banknote className="w-9 h-9 text-emerald-300" />
          <h2 className="text-2xl font-black tracking-tight">Corte de caja diario</h2>
          <p className="text-sm text-slate-200 max-w-2xl">
            Ingresos y egresos por sede, rango de fechas y persona que cobró. Filtra por academia,
            torneos, curso de verano y renta de canchas; la selección de módulos se recuerda por sede.
          </p>
        </div>

        <AnimatePresence>
          {msg ? (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className={`px-5 py-3 text-xs border-b flex items-center gap-2 ${
                msg.type === 'error'
                  ? 'bg-red-50 text-red-800 border-red-100'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-100'
              }`}
            >
              {msg.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{msg.text}</span>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <div className="p-4 sm:p-6 space-y-5 flex-1">
          {loadingSedes ? (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-gray-400">
              <Loader2 className="w-4 h-4 animate-spin" /> Cargando sedes…
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="text-[10px] font-bold text-gray-400 uppercase block">
                  Sede
                  <select
                    value={sedeId}
                    disabled={sedeBloqueada || sedesVisibles.length === 0}
                    onChange={(e) => setSedeId(e.target.value)}
                    className="w-full mt-1.5 py-2.5 px-3 border border-gray-200 rounded-xl text-sm font-bold bg-white cursor-pointer disabled:opacity-60"
                  >
                    {sedesVisibles.length === 0 ? (
                      <option value="">Sin sedes disponibles</option>
                    ) : (
                      sedesVisibles.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nombre}
                        </option>
                      ))
                    )}
                  </select>
                </label>
                <label className="text-[10px] font-bold text-gray-400 uppercase block">
                  Desde
                  <span className="mt-1.5 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-gray-400 shrink-0" />
                    <input
                      type="date"
                      value={fechaDesde}
                      max={fechaHasta || getLocalTodayISO()}
                      onChange={(e) => {
                        const d = e.target.value;
                        setFechaDesde(d);
                        if (fechaHasta < d) setFechaHasta(d);
                      }}
                      className="w-full py-2.5 px-3 border border-gray-200 rounded-xl text-sm font-bold bg-white"
                    />
                  </span>
                </label>
                <label className="text-[10px] font-bold text-gray-400 uppercase block">
                  Hasta
                  <span className="mt-1.5 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-gray-400 shrink-0" />
                    <input
                      type="date"
                      value={fechaHasta}
                      min={fechaDesde}
                      max={getLocalTodayISO()}
                      onChange={(e) => setFechaHasta(e.target.value)}
                      className="w-full py-2.5 px-3 border border-gray-200 rounded-xl text-sm font-bold bg-white"
                    />
                  </span>
                </label>
              </div>

              <div className="space-y-2">
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                  Incluir módulos
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {MODULOS_OPTS.map(({ id, label, hint, icon: Icon }) => {
                    const on = modulos.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => toggleModulo(id)}
                        className={`flex items-start gap-3 p-4 rounded-2xl border-2 text-left cursor-pointer transition ${
                          on
                            ? 'border-emerald-400 bg-emerald-50/80'
                            : 'border-gray-100 bg-white hover:border-gray-200'
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl ${
                            on ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-500'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-bold text-gray-900">{label}</span>
                          <span className="block text-[11px] text-gray-500 mt-0.5">{hint}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {sedeId ? (
                <div className="rounded-2xl overflow-hidden border border-gray-100 shadow-sm">
                  <CorteDiarioPanel
                    sedeId={sedeId}
                    sedeNombre={sedeNombre}
                    modulos={modulos}
                    mostrarFecha={false}
                    fechaDesdeExterna={fechaDesde}
                    fechaHastaExterna={fechaHasta}
                    onRangoChange={(desde, hasta) => {
                      setFechaDesde(desde);
                      setFechaHasta(hasta);
                    }}
                    refreshKey={refreshKey}
                    showMsg={showMsg}
                  />
                </div>
              ) : (
                <p className="text-sm text-gray-400 text-center py-12">
                  Selecciona una sede para generar el corte.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
