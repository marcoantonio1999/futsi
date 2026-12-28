/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Gerencia → Temporadas academia
 * GET/POST /temporadas · PATCH /temporadas/{id}
 */

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiService } from '../../api';
import type { Temporada } from '../../api/temporadasMappers';
import type { User } from '../../types';
import { canGestionarTemporadas } from '../../utils/permisos';
import {
  CalendarRange,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';

interface TemporadasAcademiaPageProps {
  user: User;
}

const inputCls =
  'w-full mt-1 py-2.5 px-3 border border-emerald-200 rounded-xl text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:border-emerald-500';

function fmtRango(inicio?: string, fin?: string): string {
  const a = (inicio || '').slice(0, 10);
  const b = (fin || '').slice(0, 10);
  if (!a && !b) return 'Sin fechas';
  return `${a || '…'} → ${b || '…'}`;
}

export default function TemporadasAcademiaPage({ user }: TemporadasAcademiaPageProps) {
  const puedeGestionar = canGestionarTemporadas(user);
  const [temporadas, setTemporadas] = useState<Temporada[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [nombre, setNombre] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [activa, setActiva] = useState(false);
  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const showMsg = (text: string, type: 'success' | 'error') => {
    setMsg({ text, type });
    window.setTimeout(() => setMsg(null), 5000);
  };

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const list = await ApiService.getTemporadas();
      setTemporadas(list);
    } catch (err) {
      setTemporadas([]);
      showMsg(
        err instanceof Error ? err.message : 'No se pudieron cargar las temporadas.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const resetForm = () => {
    setEditId(null);
    setCreando(false);
    setNombre('');
    setFechaInicio('');
    setFechaFin('');
    setActiva(false);
  };

  const startCreate = () => {
    setEditId(null);
    setCreando(true);
    setNombre('');
    setFechaInicio('');
    setFechaFin('');
    setActiva(true);
  };

  const startEdit = (t: Temporada) => {
    setCreando(false);
    setEditId(t.id);
    setNombre(t.nombre);
    setFechaInicio((t.fechaInicio || '').slice(0, 10));
    setFechaFin((t.fechaFin || '').slice(0, 10));
    setActiva(t.activa === true);
  };

  const handleGuardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!puedeGestionar) return;
    if (!nombre.trim() || !fechaInicio || !fechaFin) {
      showMsg('Nombre, fecha de inicio y fecha de fin son obligatorios.', 'error');
      return;
    }
    if (fechaFin < fechaInicio) {
      showMsg('La fecha de fin debe ser posterior o igual a la de inicio.', 'error');
      return;
    }

    setSaving(true);
    try {
      if (creando) {
        await ApiService.createTemporada({
          nombre: nombre.trim(),
          fechaInicio,
          fechaFin,
          activa,
        });
        showMsg('Temporada creada.', 'success');
      } else if (editId) {
        await ApiService.updateTemporada(editId, {
          nombre: nombre.trim(),
          fechaInicio,
          fechaFin,
          activa,
        });
        showMsg('Temporada actualizada.', 'success');
      }
      resetForm();
      await cargar();
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudo guardar la temporada.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const formAbierto = creando || Boolean(editId);

  return (
    <div id="temporadas-academia-view" className="w-full mx-auto p-1.5 sm:p-4">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden border border-gray-100 text-neutral-800 min-h-[600px]">
        <div className="bg-gradient-to-r from-emerald-800 via-teal-800 to-emerald-900 text-white p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
                <CalendarRange className="w-5 h-5 text-emerald-200" />
              </div>
              <div>
                <h2 className="text-lg font-black tracking-tight">Temporadas academia</h2>
                <p className="text-[10px] text-emerald-200 uppercase tracking-widest font-bold">
                  Gerencia · Ciclo que rige cobros y adeudos de academia
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void cargar()}
                disabled={loading}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold border border-white/20 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Actualizar
              </button>
              {puedeGestionar && !formAbierto && (
                <button
                  type="button"
                  onClick={startCreate}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 text-xs font-black cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nueva temporada
                </button>
              )}
            </div>
          </div>
        </div>

        {msg && (
          <div
            className={`mx-5 sm:mx-6 mt-4 px-4 py-2.5 rounded-xl text-xs font-semibold border ${
              msg.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-100'
                : 'bg-red-50 text-red-700 border-red-100'
            }`}
          >
            {msg.text}
          </div>
        )}

        {formAbierto && puedeGestionar && (
          <form
            onSubmit={(e) => void handleGuardar(e)}
            className="mx-5 sm:mx-6 mt-4 p-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-black text-emerald-900">
                {creando ? 'Nueva temporada' : 'Editar temporada'}
              </p>
              <button
                type="button"
                onClick={resetForm}
                className="p-1 rounded-lg text-gray-400 hover:bg-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="text-[10px] font-bold text-gray-400 uppercase sm:col-span-2">
                Nombre *
                <input
                  required
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Ej. 2026-2027"
                  className={inputCls}
                />
              </label>
              <label className="text-[10px] font-bold text-gray-400 uppercase">
                Fecha inicio *
                <input
                  required
                  type="date"
                  value={fechaInicio}
                  onChange={(e) => setFechaInicio(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="text-[10px] font-bold text-gray-400 uppercase">
                Fecha fin *
                <input
                  required
                  type="date"
                  value={fechaFin}
                  onChange={(e) => setFechaFin(e.target.value)}
                  className={inputCls}
                />
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-sm font-semibold text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={activa}
                onChange={(e) => setActiva(e.target.checked)}
                className="rounded border-emerald-300 text-emerald-700"
              />
              Marcar como temporada activa
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 py-2 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Guardar
              </button>
              <button
                type="button"
                onClick={resetForm}
                disabled={saving}
                className="inline-flex items-center gap-1.5 py-2 px-4 rounded-xl border border-gray-200 text-gray-600 text-xs font-bold cursor-pointer hover:bg-white"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}

        <div className="p-5 sm:p-6">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-gray-400">
              <Loader2 className="w-5 h-5 animate-spin" /> Cargando temporadas…
            </div>
          ) : temporadas.length === 0 ? (
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-10 text-center space-y-2">
              <CalendarRange className="w-10 h-10 mx-auto text-emerald-400 opacity-60" />
              <p className="text-sm font-semibold text-gray-700">No hay temporadas registradas</p>
              <p className="text-xs text-gray-500">
                Crea la primera temporada con fechas de inicio y fin del ciclo académico.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {temporadas.map((t) => (
                <li
                  key={t.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
                    t.activa
                      ? 'border-emerald-300 bg-emerald-50/50'
                      : 'border-gray-100 bg-white'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-black text-gray-900 truncate">{t.nombre}</p>
                      {t.activa && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black uppercase">
                          <CheckCircle2 className="w-3 h-3" /> Activa
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-500 mt-0.5 font-semibold">
                      {fmtRango(t.fechaInicio, t.fechaFin)}
                    </p>
                  </div>
                  {puedeGestionar && (
                    <button
                      type="button"
                      onClick={() => startEdit(t)}
                      className="inline-flex items-center gap-1.5 py-1.5 px-3 rounded-lg border border-emerald-200 bg-white text-emerald-800 text-[11px] font-bold hover:bg-emerald-50 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Editar
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
