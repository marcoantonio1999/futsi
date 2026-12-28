/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Programación de partidos (torneo SEMANAL): tabla para cargar varios
 * enfrentamientos a la vez, con día y horario predeterminados.
 */

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ApiService } from '../api';
import type { PartidoProgramado } from '../api/services/torneosService';
import type { TorneoCatalogo } from '../api/catalogoMappers';
import { formatMonto, getLocalTodayISO } from '../constants/pagos';
import {
  Calendar,
  Clock,
  Copy,
  Loader2,
  Plus,
  Swords,
  Trash2,
  Trophy,
} from 'lucide-react';

type EquipoSemanalOpt = {
  id: string;
  nombre: string;
  representanteNombre: string;
  torneoId: string;
  torneoNombre: string;
  montoPartido: number;
};

type FilaPartidoBorrador = {
  key: string;
  equipoLocalId: string;
  equipoVisitanteId: string;
  fecha: string;
  hora: string;
};

interface PartidosProgramadosPanelProps {
  sedeId?: string;
  showMsg?: (text: string, type: 'success' | 'error') => void;
  /** Solo quien puede TORNEOS_GESTIONAR crea/cancela. */
  puedeGestionar?: boolean;
}

const HORA_DEFAULT = '20:00';

/** Plantilla semanal: Lun–Jue con horarios fijos. */
const SLOTS_SEMANA_DEFAULT: ReadonlyArray<{ diaSemana: number; hora: string }> = [
  { diaSemana: 1, hora: '20:00' }, // Lunes 8:00 pm
  { diaSemana: 2, hora: '20:50' }, // Martes 8:50 pm
  { diaSemana: 3, hora: '21:40' }, // Miércoles 9:40 pm
  { diaSemana: 4, hora: '22:30' }, // Jueves 10:30 pm
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toLocalDateISO(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Próxima fecha local con ese día de semana (0=Dom … 6=Sáb); incluye hoy. */
function fechaProximoDiaSemana(diaSemana: number): string {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const actual = hoy.getDay();
  let diff = diaSemana - actual;
  if (diff < 0) diff += 7;
  const d = new Date(hoy);
  d.setDate(hoy.getDate() + diff);
  return toLocalDateISO(d);
}

function nuevoKey(): string {
  return `fila-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function crearFila(fecha: string, hora: string): FilaPartidoBorrador {
  return {
    key: nuevoKey(),
    equipoLocalId: '',
    equipoVisitanteId: '',
    fecha,
    hora,
  };
}

function filasSemanaDefault(): FilaPartidoBorrador[] {
  return SLOTS_SEMANA_DEFAULT.map((s) =>
    crearFila(fechaProximoDiaSemana(s.diaSemana), s.hora)
  );
}

function toDatetimeLocalValue(isoOrDate: string): string {
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) {
    const today = getLocalTodayISO();
    return `${today}T${HORA_DEFAULT}`;
  }
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function fechaHoraIso(fecha: string, hora: string): string {
  return new Date(`${fecha}T${hora}`).toISOString();
}

/** Fecha de calendario del partido (YYYY-MM-DD; API ya viene en CDMX). */
function fechaCalendarioPartido(partido: PartidoProgramado): string | null {
  const raw = (partido.fecha || partido.fechaHora || '').trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  return null;
}

/** True si la fecha del partido ya pasó (día calendario anterior a hoy). */
function partidoFechaPasada(partido: PartidoProgramado): boolean {
  const fecha = fechaCalendarioPartido(partido);
  if (!fecha) return false;
  return fecha < getLocalTodayISO();
}

export default function PartidosProgramadosPanel({
  sedeId,
  showMsg,
  puedeGestionar = true,
}: PartidosProgramadosPanelProps) {
  const [torneos, setTorneos] = useState<TorneoCatalogo[]>([]);
  const [torneoId, setTorneoId] = useState('');
  const [equipos, setEquipos] = useState<EquipoSemanalOpt[]>([]);
  const [partidos, setPartidos] = useState<PartidoProgramado[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cancelandoId, setCancelandoId] = useState<string | null>(null);

  const [diaDefault, setDiaDefault] = useState(() => fechaProximoDiaSemana(1));
  const [horaDefault, setHoraDefault] = useState(HORA_DEFAULT);
  const [filas, setFilas] = useState<FilaPartidoBorrador[]>(filasSemanaDefault);

  const torneosSemanales = useMemo(
    () => torneos.filter((t) => t.tipoPago === 'SEMANAL' && t.activo !== false),
    [torneos]
  );

  const equiposDelTorneo = useMemo(
    () => equipos.filter((e) => !torneoId || e.torneoId === torneoId),
    [equipos, torneoId]
  );

  const montoCuota =
    equiposDelTorneo.find((e) => e.id === filas[0]?.equipoLocalId)?.montoPartido ||
    equiposDelTorneo[0]?.montoPartido ||
    0;

  const cargar = useCallback(async () => {
    if (!sedeId) {
      setTorneos([]);
      setEquipos([]);
      setPartidos([]);
      return;
    }
    setLoading(true);
    try {
      const [listaTorneos, listaEquipos, listaPartidos] = await Promise.all([
        ApiService.listTorneos({ sedeId, activo: true }),
        ApiService.listEquiposSemanales({ sedeId }),
        ApiService.listPartidosProgramados({ sedeId }),
      ]);
      setTorneos(listaTorneos);
      setEquipos(listaEquipos);
      setPartidos(listaPartidos);
      setTorneoId((prev) => {
        if (prev && listaTorneos.some((t) => t.id === prev && t.tipoPago === 'SEMANAL')) {
          return prev;
        }
        const primero = listaTorneos.find((t) => t.tipoPago === 'SEMANAL');
        return primero?.id ?? '';
      });
    } catch (err: unknown) {
      showMsg?.(
        err instanceof Error ? err.message : 'Error al cargar partidos programados.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [sedeId, showMsg]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    setFilas((prev) =>
      prev.map((f) => ({
        ...f,
        equipoLocalId: '',
        equipoVisitanteId: '',
      }))
    );
  }, [torneoId]);

  const actualizarFila = (
    key: string,
    patch: Partial<Omit<FilaPartidoBorrador, 'key'>>
  ) => {
    setFilas((prev) => prev.map((f) => (f.key === key ? { ...f, ...patch } : f)));
  };

  const agregarFila = () => {
    setFilas((prev) => [...prev, crearFila(diaDefault, horaDefault)]);
  };

  const quitarFila = (key: string) => {
    setFilas((prev) => (prev.length <= 1 ? prev : prev.filter((f) => f.key !== key)));
  };

  const aplicarDefaultsATodas = () => {
    setFilas((prev) =>
      prev.map((f) => ({
        ...f,
        fecha: diaDefault,
        hora: horaDefault,
      }))
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!puedeGestionar) return;
    if (!torneoId) {
      showMsg?.('Selecciona un torneo semanal.', 'error');
      return;
    }

    const validas = filas.filter(
      (f) => f.equipoLocalId && f.equipoVisitanteId && f.fecha && f.hora
    );
    if (validas.length === 0) {
      showMsg?.('Completa al menos un partido (equipos, día y hora).', 'error');
      return;
    }

    for (const f of validas) {
      if (f.equipoLocalId === f.equipoVisitanteId) {
        showMsg?.('En cada fila el local y visitante deben ser distintos.', 'error');
        return;
      }
      const dt = new Date(`${f.fecha}T${f.hora}`);
      if (Number.isNaN(dt.getTime())) {
        showMsg?.('Hay una fecha u hora inválida.', 'error');
        return;
      }
    }

    setSaving(true);
    let ok = 0;
    let fallos = 0;
    try {
      for (const f of validas) {
        try {
          await ApiService.crearPartidoProgramado({
            torneoId,
            equipoLocalId: f.equipoLocalId,
            equipoVisitanteId: f.equipoVisitanteId,
            fechaHora: fechaHoraIso(f.fecha, f.hora),
          });
          ok += 1;
        } catch {
          fallos += 1;
        }
      }
      if (ok > 0 && fallos === 0) {
        showMsg?.(
          ok === 1
            ? 'Partido programado. Adeudo cargado a ambos equipos.'
            : `${ok} partidos programados. Adeudo cargado a ambos equipos.`,
          'success'
        );
      } else if (ok > 0) {
        showMsg?.(`${ok} programados, ${fallos} con error.`, 'error');
      } else {
        showMsg?.('No se pudo programar ningún partido.', 'error');
      }
      setFilas(filasSemanaDefault());
      setDiaDefault(fechaProximoDiaSemana(1));
      setHoraDefault(HORA_DEFAULT);
      await cargar();
    } finally {
      setSaving(false);
    }
  };

  const handleCancelar = async (partido: PartidoProgramado) => {
    if (!puedeGestionar) return;
    if (partidoFechaPasada(partido)) {
      showMsg?.(
        'No se puede cancelar: la fecha del partido ya pasó.',
        'error'
      );
      return;
    }
    const ok = window.confirm(
      `¿Cancelar el partido ${partido.equipoLocalNombre} vs ${partido.equipoVisitanteNombre}?\nSe eliminará la deuda de ambos equipos si aún no hay pagos.`
    );
    if (!ok) return;
    setCancelandoId(partido.id);
    try {
      await ApiService.cancelarPartidoProgramado(partido.id);
      showMsg?.('Partido cancelado y deudas eliminadas.', 'success');
      await cargar();
    } catch (err: unknown) {
      showMsg?.(err instanceof Error ? err.message : 'No se pudo cancelar el partido.', 'error');
    } finally {
      setCancelandoId(null);
    }
  };

  if (!sedeId) {
    return (
      <p className="text-sm text-gray-500 text-center py-10">
        Selecciona una sede para programar partidos.
      </p>
    );
  }

  return (
    <div className="space-y-6 w-full">
      <div className="rounded-2xl border border-amber-100 bg-white p-5 lg:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
            <Swords className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-black text-gray-900">Partidos por semana</h3>
            <p className="text-xs text-gray-500">
              Arma varios enfrentamientos en la tabla. Define día y horario predeterminados y
              aplícalos a las filas. Al guardar se carga el adeudo a ambos equipos.
            </p>
          </div>
        </div>

        {puedeGestionar ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2 lg:col-span-1">
                <label className="text-[10px] uppercase font-bold text-gray-500 tracking-wider mb-1 flex items-center gap-1">
                  <Trophy className="w-3.5 h-3.5" /> Torneo (semanal)
                </label>
                <select
                  value={torneoId}
                  onChange={(e) => setTorneoId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-400"
                >
                  <option value="">Selecciona…</option>
                  {torneosSemanales.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nombre}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] uppercase font-bold text-gray-500 tracking-wider mb-1 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" /> Día predeterminado
                </label>
                <input
                  type="date"
                  value={diaDefault}
                  onChange={(e) => setDiaDefault(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>

              <div>
                <label className="text-[10px] uppercase font-bold text-gray-500 tracking-wider mb-1 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Horario predeterminado
                </label>
                <input
                  type="time"
                  value={horaDefault}
                  onChange={(e) => setHoraDefault(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="button"
                  onClick={aplicarDefaultsATodas}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-sm font-bold hover:bg-amber-100 cursor-pointer transition"
                >
                  <Copy className="w-4 h-4" />
                  Aplicar a todas las filas
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-gray-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[720px]">
                  <thead className="bg-amber-50/80 text-[10px] uppercase tracking-wider text-gray-500">
                    <tr>
                      <th className="text-left py-2.5 px-3 font-bold w-10">#</th>
                      <th className="text-left py-2.5 px-3 font-bold">Local</th>
                      <th className="text-left py-2.5 px-3 font-bold">Visitante</th>
                      <th className="text-left py-2.5 px-3 font-bold">Día</th>
                      <th className="text-left py-2.5 px-3 font-bold">Hora</th>
                      <th className="text-right py-2.5 px-3 font-bold w-12" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filas.map((fila, idx) => (
                      <tr key={fila.key} className="bg-white">
                        <td className="py-2 px-3 text-gray-400 font-bold">{idx + 1}</td>
                        <td className="py-2 px-3">
                          <select
                            value={fila.equipoLocalId}
                            onChange={(e) =>
                              actualizarFila(fila.key, { equipoLocalId: e.target.value })
                            }
                            disabled={!torneoId}
                            className="w-full px-2 py-1.5 rounded-lg border border-gray-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-50"
                          >
                            <option value="">Selecciona…</option>
                            {equiposDelTorneo
                              .filter((e) => e.id !== fila.equipoVisitanteId)
                              .map((e) => (
                                <option key={e.id} value={e.id}>
                                  {e.representanteNombre
                                    ? `${e.nombre} · ${e.representanteNombre}`
                                    : e.nombre}
                                </option>
                              ))}
                          </select>
                        </td>
                        <td className="py-2 px-3">
                          <select
                            value={fila.equipoVisitanteId}
                            onChange={(e) =>
                              actualizarFila(fila.key, { equipoVisitanteId: e.target.value })
                            }
                            disabled={!torneoId}
                            className="w-full px-2 py-1.5 rounded-lg border border-gray-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-50"
                          >
                            <option value="">Selecciona…</option>
                            {equiposDelTorneo
                              .filter((e) => e.id !== fila.equipoLocalId)
                              .map((e) => (
                                <option key={e.id} value={e.id}>
                                  {e.representanteNombre
                                    ? `${e.nombre} · ${e.representanteNombre}`
                                    : e.nombre}
                                </option>
                              ))}
                          </select>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="date"
                            value={fila.fecha}
                            onChange={(e) => actualizarFila(fila.key, { fecha: e.target.value })}
                            className="w-full px-2 py-1.5 rounded-lg border border-gray-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-400"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="time"
                            value={fila.hora}
                            onChange={(e) => actualizarFila(fila.key, { hora: e.target.value })}
                            className="w-full px-2 py-1.5 rounded-lg border border-gray-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-400"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => quitarFila(fila.key)}
                            disabled={filas.length <= 1}
                            title="Quitar fila"
                            className="inline-flex p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={agregarFila}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-gray-200 text-sm font-bold text-gray-700 hover:bg-gray-50 cursor-pointer transition"
                >
                  <Plus className="w-4 h-4" />
                  Agregar fila
                </button>
                <p className="text-xs text-gray-500">
                  Cuota por equipo:{' '}
                  <span className="font-black text-amber-700">{formatMonto(montoCuota)}</span>
                </p>
              </div>
              <button
                type="submit"
                disabled={saving || !torneoId}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl text-sm font-black cursor-pointer transition"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                Programar partidos
              </button>
            </div>
          </form>
        ) : (
          <p className="text-sm text-gray-500">Solo consulta: no tienes permiso para programar.</p>
        )}
      </div>

      <div className="rounded-2xl border border-gray-100 bg-white overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-gray-100 bg-gray-50">
          <h4 className="text-sm font-black text-gray-800 uppercase tracking-wider">
            Calendario de enfrentamientos
          </h4>
          {loading ? <Loader2 className="w-4 h-4 animate-spin text-gray-400" /> : null}
        </div>

        {partidos.length === 0 && !loading ? (
          <p className="text-sm text-gray-400 px-5 py-10 text-center">
            Aún no hay partidos programados en esta sede.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-[10px] uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="text-left py-2.5 px-4 font-bold">Fecha / hora</th>
                  <th className="text-left py-2.5 px-4 font-bold">Torneo</th>
                  <th className="text-left py-2.5 px-4 font-bold">Local</th>
                  <th className="text-left py-2.5 px-4 font-bold">Visitante</th>
                  <th className="text-right py-2.5 px-4 font-bold">Cuota</th>
                  <th className="text-left py-2.5 px-4 font-bold">Estado</th>
                  {puedeGestionar ? (
                    <th className="text-right py-2.5 px-4 font-bold">Acciones</th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {partidos.map((p) => (
                  <tr key={p.id} className="hover:bg-amber-50/40">
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-gray-800">
                        <Clock className="w-3.5 h-3.5 text-amber-600" />
                        {p.fechaTexto || toDatetimeLocalValue(p.fechaHora)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-gray-600">{p.torneoNombre || '—'}</td>
                    <td className="py-3 px-4 font-bold text-gray-900">
                      {p.equipoLocalNombre || '—'}
                    </td>
                    <td className="py-3 px-4 font-bold text-gray-900">
                      {p.equipoVisitanteNombre || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-black text-amber-700">
                      {formatMonto(p.montoCuota)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          p.estado === 'CANCELADO'
                            ? 'bg-gray-100 text-gray-500'
                            : p.estado === 'JUGADO'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {p.estado}
                      </span>
                    </td>
                    {puedeGestionar ? (
                      <td className="py-3 px-4 text-right">
                        {p.estado !== 'CANCELADO' ? (
                          partidoFechaPasada(p) ? (
                            <span
                              className="text-[11px] text-gray-400"
                              title="La fecha del partido ya pasó; no se puede cancelar"
                            >
                              Fecha pasada
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={cancelandoId === p.id}
                              onClick={() => void handleCancelar(p)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 hover:underline cursor-pointer disabled:opacity-50"
                            >
                              {cancelandoId === p.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                              Cancelar
                            </button>
                          )
                        ) : (
                          <span className="text-[11px] text-gray-400">—</span>
                        )}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
