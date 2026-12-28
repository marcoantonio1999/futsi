/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Listado + edición de torneos desde Ingresos → Torneos.
 */

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiService } from '../api';
import type { User, TipoPagoTorneo } from '../types';
import type { TorneoCatalogo } from '../api/catalogoMappers';
import { Loader2, Pencil, Save, X, Trophy } from 'lucide-react';

const inputCls =
  'w-full mt-1 py-2 px-3 border border-gray-200 rounded-xl text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-amber-200 focus:border-amber-400';

interface EditarTorneosPanelProps {
  user: User;
  showMsg: (text: string, type: 'success' | 'error') => void;
  /** Sede operativa seleccionada (solo sedes activas). */
  sedeId?: string;
}

export default function EditarTorneosPanel({ user, showMsg, sedeId: sedeIdProp }: EditarTorneosPanelProps) {
  const sedeId = sedeIdProp || user.sedeId || '';
  const [torneos, setTorneos] = useState<TorneoCatalogo[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [nombre, setNombre] = useState('');
  const [tipoPago, setTipoPago] = useState<TipoPagoTorneo>('TORNEO_COMPLETO');
  const [montoInsc, setMontoInsc] = useState(0);
  const [montoPartido, setMontoPartido] = useState(0);
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [activo, setActivo] = useState(true);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const list = await ApiService.listTorneos({
        ...(sedeId ? { sedeId } : {}),
      });
      setTorneos(list);
    } catch (err) {
      setTorneos([]);
      showMsg(err instanceof Error ? err.message : 'No se pudieron cargar los torneos.', 'error');
    } finally {
      setLoading(false);
    }
  }, [sedeId, showMsg]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const startEdit = (t: TorneoCatalogo) => {
    setEditId(t.id);
    setNombre(t.nombre);
    setTipoPago(t.tipoPago);
    setMontoInsc(t.montoInscripcion);
    setMontoPartido(t.montoPartido ?? 0);
    setFechaInicio((t.fechaInicio || '').slice(0, 10));
    setFechaFin((t.fechaFin || '').slice(0, 10));
    setActivo(t.activo !== false);
  };

  const cancelEdit = () => {
    setEditId(null);
  };

  const handleGuardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!editId) return;
    if (!nombre.trim()) {
      showMsg('El nombre del torneo es obligatorio.', 'error');
      return;
    }
    if (!(montoInsc >= 0) || Number.isNaN(montoInsc)) {
      showMsg('El monto de inscripción no puede ser negativo.', 'error');
      return;
    }
    if (tipoPago === 'SEMANAL' && !(montoPartido > 0)) {
      showMsg('El monto por partido debe ser mayor a 0.', 'error');
      return;
    }
    if (fechaInicio && fechaFin && fechaFin < fechaInicio) {
      showMsg('La fecha de fin debe ser posterior o igual a la de inicio.', 'error');
      return;
    }

    setSaving(true);
    try {
      const updated = await ApiService.updateTorneo(editId, {
        nombre: nombre.trim(),
        tipoPago,
        montoInscripcion: montoInsc,
        ...(tipoPago === 'SEMANAL' ? { montoPartido } : {}),
        ...(fechaInicio ? { fechaInicio } : {}),
        ...(fechaFin ? { fechaFin } : {}),
        activo,
      });
      setTorneos((prev) => prev.map((t) => (t.id === editId ? { ...t, ...updated } : t)));
      setEditId(null);
      showMsg('Torneo actualizado.', 'success');
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudo actualizar el torneo.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-gray-400">
        <Loader2 className="w-4 h-4 animate-spin" /> Cargando torneos…
      </div>
    );
  }

  if (torneos.length === 0) {
    return (
      <div className="rounded-2xl border border-amber-100 bg-amber-50/40 p-8 text-center space-y-2">
        <Trophy className="w-10 h-10 mx-auto text-amber-400 opacity-60" />
        <p className="text-sm font-semibold text-gray-700">No hay torneos para editar</p>
        <p className="text-xs text-gray-500">Crea uno desde «Torneo nuevo» en Cobro.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600">
        Edita nombre, modalidad, montos o activa/inactiva el torneo.
      </p>
      <ul className="space-y-2">
        {torneos.map((t) => {
          if (editId === t.id) {
            return (
              <li
                key={t.id}
                className="rounded-2xl border-2 border-amber-300 bg-white p-4 shadow-sm"
              >
                <form onSubmit={(e) => void handleGuardar(e)} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="text-[10px] font-bold text-gray-400 uppercase sm:col-span-2">
                      Nombre
                      <input
                        required
                        value={nombre}
                        onChange={(e) => setNombre(e.target.value)}
                        className={inputCls}
                      />
                    </label>
                    <label className="text-[10px] font-bold text-gray-400 uppercase">
                      Modalidad
                      <select
                        value={tipoPago}
                        onChange={(e) => setTipoPago(e.target.value as TipoPagoTorneo)}
                        className={`${inputCls} cursor-pointer`}
                      >
                        <option value="TORNEO_COMPLETO">Inscripción completa</option>
                        <option value="SEMANAL">Por partido</option>
                      </select>
                    </label>
                    <label className="text-[10px] font-bold text-gray-400 uppercase">
                      {tipoPago === 'SEMANAL' ? 'Monto inscripción ($)' : 'Monto ($)'}
                      <input
                        required
                        type="number"
                        min={0}
                        step="0.01"
                        value={Number.isFinite(montoInsc) ? montoInsc : ''}
                        onChange={(e) => setMontoInsc(Number(e.target.value))}
                        className={inputCls}
                      />
                    </label>
                    {tipoPago === 'SEMANAL' ? (
                      <label className="text-[10px] font-bold text-gray-400 uppercase sm:col-span-2">
                        Monto por partido ($)
                        <input
                          required
                          type="number"
                          min={1}
                          value={montoPartido || ''}
                          onChange={(e) => setMontoPartido(Number(e.target.value))}
                          className={inputCls}
                        />
                      </label>
                    ) : null}
                    <label className="text-[10px] font-bold text-gray-400 uppercase">
                      Fecha inicio
                      <input
                        type="date"
                        value={fechaInicio}
                        onChange={(e) => setFechaInicio(e.target.value)}
                        className={inputCls}
                      />
                    </label>
                    <label className="text-[10px] font-bold text-gray-400 uppercase">
                      Fecha fin
                      <input
                        type="date"
                        value={fechaFin}
                        onChange={(e) => setFechaFin(e.target.value)}
                        className={inputCls}
                      />
                    </label>
                    <label className="flex items-center gap-2 text-sm font-semibold text-gray-700 cursor-pointer sm:col-span-2">
                      <input
                        type="checkbox"
                        checked={activo}
                        onChange={(e) => setActivo(e.target.checked)}
                        className="rounded border-gray-300 text-amber-600"
                      />
                      Torneo activo
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 py-2 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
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
                      onClick={cancelEdit}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 py-2 px-4 rounded-xl border border-gray-200 text-gray-600 text-xs font-bold cursor-pointer hover:bg-gray-50"
                    >
                      <X className="w-3.5 h-3.5" /> Cancelar
                    </button>
                  </div>
                </form>
              </li>
            );
          }

          return (
            <li
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-100 bg-white px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-900 truncate">{t.nombre}</p>
                <p className="text-[11px] text-gray-500">
                  {t.tipoPago === 'SEMANAL'
                    ? `Por partido · $${t.montoInscripcion} + $${t.montoPartido ?? 0}/juego`
                    : `Completo · $${t.montoInscripcion}`}
                  {t.fechaInicio || t.fechaFin
                    ? ` · ${t.fechaInicio?.slice(0, 10) || '…'} → ${t.fechaFin?.slice(0, 10) || '…'}`
                    : ''}
                  {t.activo === false ? ' · Inactivo' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => startEdit(t)}
                className="inline-flex items-center gap-1.5 py-1.5 px-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-[11px] font-bold hover:bg-amber-100 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" /> Editar
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
