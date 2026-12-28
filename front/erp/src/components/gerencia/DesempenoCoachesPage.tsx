/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Gerencia → Desempeño coaches
 * GET /desempeno-coaches · GET /desempeno-coaches/{entrenadorId}
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { User, Sede } from '../../types';
import { ApiService } from '../../api';
import type {
  DesempenoCoachItem,
  DesempenoCoachesResult,
  LogroCoach,
  TipoCompeticionCoach,
} from '../../api/desempenoCoachesMappers';
import type { Temporada } from '../../api/temporadasMappers';
import {
  isSedeLocked,
  resolveInitialSedeId,
} from '../../utils/roles';
import { cargarSedesOperativas } from '../../utils/cargarSedesOperativas';
import {
  Trophy,
  TrendingUp,
  TrendingDown,
  Minus,
  RefreshCw,
  Loader2,
  Medal,
  ChevronRight,
  X,
  AlertTriangle,
  CalendarRange,
  MapPin,
} from 'lucide-react';

interface DesempenoCoachesPageProps {
  user: User;
}

type OrdenColumna = 'nombre' | 'permanencia' | 'variacion' | 'titulos' | 'alumnos';

const TIPO_COMPETICION_LABEL: Record<TipoCompeticionCoach, string> = {
  LIGA: 'Liga',
  COPA: 'Copa',
  TORNEO: 'Torneo',
};

function fmtPct(v: number | null, digits = 1): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return `${v.toFixed(digits)}%`;
}

function VariacionBadge({ valor, pct }: { valor: number; pct: number | null }) {
  const Icon = valor > 0 ? TrendingUp : valor < 0 ? TrendingDown : Minus;
  const cls =
    valor > 0
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : valor < 0
        ? 'bg-red-50 text-red-700 border-red-200'
        : 'bg-gray-50 text-gray-600 border-gray-200';
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${cls}`}
    >
      <Icon className="w-3 h-3" />
      {valor > 0 ? '+' : ''}
      {valor}
      {pct != null && <span className="opacity-75">({fmtPct(pct)})</span>}
    </span>
  );
}

function KpiCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  accent: string;
}) {
  return (
    <div className={`rounded-2xl border p-4 ${accent}`}>
      <p className="text-[10px] font-black uppercase tracking-wider opacity-70">{label}</p>
      <p className="text-2xl font-black mt-1">{value}</p>
      {sub && <p className="text-[11px] font-semibold mt-0.5 opacity-80">{sub}</p>}
    </div>
  );
}

function DetalleCoachPanel({
  coach,
  loading,
  onCerrar,
}: {
  coach: DesempenoCoachItem | null;
  loading: boolean;
  onCerrar: () => void;
}) {
  if (!coach && !loading) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        className="absolute inset-0 bg-black/40 cursor-pointer"
        aria-label="Cerrar detalle"
        onClick={onCerrar}
      />
      <div className="relative w-full max-w-md bg-white h-full shadow-2xl overflow-y-auto">
        <div className="sticky top-0 bg-gradient-to-r from-violet-700 to-indigo-700 text-white p-5 flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] uppercase font-bold tracking-widest text-violet-200">
              Detalle del coach
            </p>
            <h3 className="text-lg font-black mt-0.5">{coach?.nombre ?? '…'}</h3>
            {coach?.email && <p className="text-xs text-violet-100 mt-0.5">{coach.email}</p>}
          </div>
          <button
            type="button"
            onClick={onCerrar}
            className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading ? (
          <div className="py-20 flex justify-center text-gray-400">
            <Loader2 className="w-8 h-8 animate-spin" />
          </div>
        ) : coach ? (
          <div className="p-5 space-y-5">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-violet-50 border border-violet-100 p-3">
                <p className="text-[10px] font-bold text-violet-600 uppercase">Inicio</p>
                <p className="text-xl font-black text-violet-900">{coach.alumnosInicio}</p>
              </div>
              <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-3">
                <p className="text-[10px] font-bold text-indigo-600 uppercase">Cierre</p>
                <p className="text-xl font-black text-indigo-900">{coach.alumnosCierre}</p>
              </div>
              <div className="rounded-xl bg-gray-50 border border-gray-100 p-3 col-span-2">
                <p className="text-[10px] font-bold text-gray-500 uppercase">Permanencia</p>
                <p className="text-xl font-black text-gray-800">{fmtPct(coach.permanenciaPct)}</p>
              </div>
            </div>

            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-2">
                Grupos asignados
              </p>
              <ul className="space-y-1.5">
                {coach.grupos.map((g) => (
                  <li
                    key={g.id}
                    className="flex items-center justify-between text-sm font-semibold text-gray-700 bg-gray-50 rounded-xl px-3 py-2"
                  >
                    <span>{g.nombre}</span>
                    <span className="text-[10px] text-gray-400">{g.sedeNombre}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-2">
                Competiciones
              </p>
              <div className="flex flex-wrap gap-2">
                <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-bold">
                  {coach.competiciones.ligas} ligas
                </span>
                <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-bold">
                  {coach.competiciones.copas} copas
                </span>
                <span className="px-2.5 py-1 rounded-full bg-purple-50 text-purple-700 text-xs font-bold">
                  {coach.competiciones.torneos} torneos
                </span>
                <span className="px-2.5 py-1 rounded-full bg-yellow-50 text-yellow-800 text-xs font-bold inline-flex items-center gap-1">
                  <Trophy className="w-3 h-3" /> {coach.titulos} títulos
                </span>
              </div>
            </div>

            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-2">
                Logros
              </p>
              {coach.logros.length === 0 ? (
                <p className="text-sm text-gray-400">Sin logros registrados en la temporada.</p>
              ) : (
                <ul className="space-y-2">
                  {coach.logros.map((l: LogroCoach) => (
                    <li
                      key={l.id}
                      className="flex items-start gap-2 rounded-xl border border-gray-100 p-3"
                    >
                      {l.esTitulo ? (
                        <Trophy className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      ) : (
                        <Medal className="w-4 h-4 text-gray-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="text-sm font-bold text-gray-800">{l.nombre}</p>
                        <p className="text-[11px] text-gray-500">
                          {TIPO_COMPETICION_LABEL[l.tipoCompeticion]} · {l.posicion}° lugar
                          {l.esTitulo && ' · Campeón'}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function DesempenoCoachesPage({ user }: DesempenoCoachesPageProps) {
  const sedeLocked = isSedeLocked(user);
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [temporadas, setTemporadas] = useState<Temporada[]>([]);
  const [temporadaId, setTemporadaId] = useState('');
  const [sedeId, setSedeId] = useState('');
  const [orden, setOrden] = useState<OrdenColumna>('permanencia');
  const [resultado, setResultado] = useState<DesempenoCoachesResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [detalle, setDetalle] = useState<DesempenoCoachItem | null>(null);
  const [loadingDetalle, setLoadingDetalle] = useState(false);

  const sedesVisibles = useMemo(() => sedes, [sedes]);

  useEffect(() => {
    const load = async () => {
      try {
        const [operativas, listTemp, activa] = await Promise.all([
          cargarSedesOperativas(user),
          ApiService.getTemporadas().catch(() => []),
          ApiService.getTemporadaActiva().catch(() => null),
        ]);
        setSedes(operativas);
        setSedeId(resolveInitialSedeId(user, operativas));
        const temps = listTemp.length ? listTemp : activa ? [activa] : [];
        setTemporadas(temps);
        setTemporadaId(activa?.id ?? temps[0]?.id ?? '');
      } catch {
        setSedes([]);
      }
    };
    void load();
  }, [user]);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const data = await ApiService.getDesempenoCoaches({
        temporadaId: temporadaId || undefined,
        sedeId: sedeId || undefined,
      });
      setResultado(data);
    } catch {
      setResultado(null);
    } finally {
      setLoading(false);
    }
  }, [temporadaId, sedeId]);

  useEffect(() => {
    if (temporadaId || sedeId) void cargar();
  }, [cargar, temporadaId, sedeId]);

  const coachesOrdenados = useMemo(() => {
    const lista = [...(resultado?.coaches ?? [])];
    lista.sort((a, b) => {
      switch (orden) {
        case 'nombre':
          return a.nombre.localeCompare(b.nombre, 'es');
        case 'variacion':
          return b.variacion - a.variacion;
        case 'titulos':
          return b.titulos - a.titulos;
        case 'alumnos':
          return b.alumnosCierre - a.alumnosCierre;
        default:
          return (b.permanenciaPct ?? -1) - (a.permanenciaPct ?? -1);
      }
    });
    return lista;
  }, [resultado?.coaches, orden]);

  const promedios = useMemo(() => {
    const coaches = resultado?.coaches ?? [];
    if (!coaches.length) return { permanencia: null, variacion: 0, titulos: 0 };
    const perm = coaches
      .map((c) => c.permanenciaPct)
      .filter((v): v is number => v != null);
    const permanencia = perm.length
      ? Math.round((perm.reduce((s, v) => s + v, 0) / perm.length) * 10) / 10
      : null;
    const variacion = Math.round(
      (coaches.reduce((s, c) => s + c.variacion, 0) / coaches.length) * 10
    ) / 10;
    const titulos = coaches.reduce((s, c) => s + c.titulos, 0);
    return { permanencia, variacion, titulos };
  }, [resultado?.coaches]);

  const abrirDetalle = async (coach: DesempenoCoachItem) => {
    setDetalle(coach);
    setLoadingDetalle(true);
    try {
      const full = await ApiService.getDesempenoCoachDetalle(
        coach.entrenadorId,
        temporadaId || undefined
      );
      setDetalle(full);
    } catch {
      /* mantener datos del listado */
    } finally {
      setLoadingDetalle(false);
    }
  };

  const snapshots = resultado?.snapshots;
  const temporada = resultado?.temporada;

  return (
    <div id="desempeno-coaches-view" className="w-full mx-auto p-1.5 sm:p-4">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden border border-gray-100 text-neutral-800 min-h-[700px]">
        <div className="bg-gradient-to-r from-violet-800 via-indigo-800 to-violet-900 text-white p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
                <Trophy className="w-5 h-5 text-amber-300" />
              </div>
              <div>
                <h2 className="text-lg font-black tracking-tight">Desempeño de coaches</h2>
                <p className="text-[10px] text-violet-200 uppercase tracking-widest font-bold">
                  Gerencia · Retención, variación y logros
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void cargar()}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold border border-white/20 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>

          {temporada && (
            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-violet-100">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <CalendarRange className="w-3.5 h-3.5" />
                {temporada.nombre} · {temporada.fechaInicio} → {temporada.fechaFin}
              </span>
              {temporada.activa && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/30 text-emerald-100 text-[10px] font-black uppercase">
                  Activa
                </span>
              )}
            </div>
          )}
        </div>

        <div className="px-5 sm:px-6 py-4 border-b border-gray-100 flex flex-wrap items-end gap-4 bg-violet-50/40">
          <div>
            <label className="text-[9px] uppercase font-bold text-violet-700 tracking-wider block mb-1">
              Temporada
            </label>
            <select
              value={temporadaId}
              onChange={(e) => setTemporadaId(e.target.value)}
              className="bg-white border border-violet-200 rounded-lg px-3 py-1.5 text-xs font-bold text-gray-800 cursor-pointer min-w-[160px]"
            >
              {temporadas.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre}
                  {t.activa ? ' (activa)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[9px] uppercase font-bold text-violet-700 tracking-wider block mb-1">
              Sede
            </label>
            <select
              value={sedeId}
              onChange={(e) => setSedeId(e.target.value)}
              disabled={sedeLocked}
              className="bg-white border border-violet-200 rounded-lg px-3 py-1.5 text-xs font-bold text-gray-800 cursor-pointer min-w-[160px] disabled:opacity-70"
            >
              {!sedeLocked && <option value="">Todas las sedes</option>}
              {sedesVisibles.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[9px] uppercase font-bold text-violet-700 tracking-wider block mb-1">
              Ordenar por
            </label>
            <select
              value={orden}
              onChange={(e) => setOrden(e.target.value as OrdenColumna)}
              className="bg-white border border-violet-200 rounded-lg px-3 py-1.5 text-xs font-bold text-gray-800 cursor-pointer"
            >
              <option value="permanencia">Permanencia</option>
              <option value="variacion">Variación alumnos</option>
              <option value="titulos">Títulos</option>
              <option value="alumnos">Alumnos al cierre</option>
              <option value="nombre">Nombre</option>
            </select>
          </div>
        </div>

        {snapshots && (!snapshots.inicio || !snapshots.cierre) && (
          <div className="mx-5 sm:mx-6 mt-4 px-4 py-3 rounded-xl bg-amber-50 border border-amber-100 flex items-start gap-2 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Snapshots incompletos</p>
              <p className="mt-0.5 opacity-90">
                {snapshots.nota ??
                  `Inicio: ${snapshots.inicio ? 'OK' : 'pendiente'} · Cierre: ${snapshots.cierre ? 'OK' : 'pendiente'}. Algunas métricas pueden estar incompletas.`}
              </p>
            </div>
          </div>
        )}

        <div className="p-5 sm:p-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard
            label="Coaches evaluados"
            value={String(resultado?.totalCoaches ?? 0)}
            accent="border-violet-100 bg-violet-50/60 text-violet-900"
          />
          <KpiCard
            label="Permanencia prom."
            value={fmtPct(promedios.permanencia)}
            sub="Alumnos que permanecen"
            accent="border-indigo-100 bg-indigo-50/60 text-indigo-900"
          />
          <KpiCard
            label="Variación prom."
            value={promedios.variacion > 0 ? `+${promedios.variacion}` : String(promedios.variacion)}
            sub="Neto inicio → cierre"
            accent="border-emerald-100 bg-emerald-50/60 text-emerald-900"
          />
          <KpiCard
            label="Títulos totales"
            value={String(promedios.titulos)}
            accent="border-amber-100 bg-amber-50/60 text-amber-900"
          />
        </div>

        <div className="px-5 sm:px-6 pb-6">
          <div className="rounded-2xl border border-gray-100 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-gray-100">
                  <tr className="text-[9px] uppercase text-gray-500 tracking-wider">
                    <th className="px-4 py-3 text-left font-black">Coach</th>
                    <th className="px-4 py-3 text-left font-black">Grupos</th>
                    <th className="px-4 py-3 text-center font-black">Inicio</th>
                    <th className="px-4 py-3 text-center font-black">Cierre</th>
                    <th className="px-4 py-3 text-center font-black">Variación</th>
                    <th className="px-4 py-3 text-center font-black">Permanencia</th>
                    <th className="px-4 py-3 text-center font-black">Competiciones</th>
                    <th className="px-4 py-3 text-center font-black">Títulos</th>
                    <th className="px-4 py-3 text-right font-black" />
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="py-16 text-center text-gray-400">
                        <Loader2 className="w-7 h-7 animate-spin mx-auto" />
                      </td>
                    </tr>
                  ) : coachesOrdenados.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-16 text-center text-sm text-gray-400">
                        No hay datos de desempeño para los filtros seleccionados.
                      </td>
                    </tr>
                  ) : (
                    coachesOrdenados.map((c) => (
                      <tr
                        key={c.entrenadorId}
                        className="border-t border-gray-50 hover:bg-violet-50/30 transition"
                      >
                        <td className="px-4 py-3">
                          <p className="font-bold text-gray-800">{c.nombre}</p>
                          <p className="text-[10px] text-gray-400">{c.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {c.grupos.slice(0, 2).map((g) => (
                              <span
                                key={g.id}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-gray-100 text-[10px] font-semibold text-gray-600"
                              >
                                <MapPin className="w-2.5 h-2.5 opacity-50" />
                                {g.nombre}
                              </span>
                            ))}
                            {c.grupos.length > 2 && (
                              <span className="text-[10px] text-gray-400">+{c.grupos.length - 2}</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center font-mono font-bold">{c.alumnosInicio}</td>
                        <td className="px-4 py-3 text-center font-mono font-bold">{c.alumnosCierre}</td>
                        <td className="px-4 py-3 text-center">
                          <VariacionBadge valor={c.variacion} pct={c.variacionPct} />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`font-black ${
                              (c.permanenciaPct ?? 0) >= 85
                                ? 'text-emerald-600'
                                : (c.permanenciaPct ?? 0) >= 70
                                  ? 'text-amber-600'
                                  : 'text-red-600'
                            }`}
                          >
                            {fmtPct(c.permanenciaPct)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center text-[10px] font-semibold text-gray-500">
                          {c.competiciones.ligas}L · {c.competiciones.copas}C · {c.competiciones.torneos}T
                        </td>
                        <td className="px-4 py-3 text-center">
                          {c.titulos > 0 ? (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-black">
                              <Trophy className="w-3.5 h-3.5" /> {c.titulos}
                            </span>
                          ) : (
                            <span className="text-gray-300">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => void abrirDetalle(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-black text-violet-700 hover:bg-violet-100 cursor-pointer"
                          >
                            Detalle <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <p className="mt-3 text-[10px] text-gray-400 font-medium">
            Métricas basadas en snapshots de alumnos al inicio y cierre de temporada, más logros en
            ligas, copas y torneos. Fuente:{' '}
            <a
              href={`${import.meta.env.VITE_API_BASE_URL}/api-docs/#/Desempe%C3%B1o%20coaches`}
              className="text-violet-600 hover:underline"
              target="_blank"
              rel="noreferrer"
            >
              API Desempeño coaches
            </a>
            .
          </p>
        </div>
      </div>

      {(detalle || loadingDetalle) && (
        <DetalleCoachPanel
          coach={detalle}
          loading={loadingDetalle}
          onCerrar={() => {
            setDetalle(null);
            setLoadingDetalle(false);
          }}
        />
      )}
    </div>
  );
}
