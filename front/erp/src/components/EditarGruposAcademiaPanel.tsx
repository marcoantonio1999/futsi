/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Listado + edición de grupos de academia desde Ingresos → Academia.
 */

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiService } from '../api';
import type { Grupo, User } from '../types';
import { canGestionarGrupos } from '../utils/permisosCatalogo';
import { Loader2, Pencil, Save, X, Users } from 'lucide-react';

const inputCls =
  'w-full mt-1 py-2 px-3 border border-gray-200 rounded-xl text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:border-emerald-400';

interface EditarGruposAcademiaPanelProps {
  user: User;
  showMsg: (text: string, type: 'success' | 'error') => void;
  /** Sede operativa seleccionada (solo sedes activas). */
  sedeId?: string;
  onGrupoActualizado?: (grupo: Grupo) => void;
}

export default function EditarGruposAcademiaPanel({
  user,
  showMsg,
  sedeId: sedeIdProp,
  onGrupoActualizado,
}: EditarGruposAcademiaPanelProps) {
  const sedeId = sedeIdProp || user.sedeId || '';
  const puedeEditar = canGestionarGrupos(user);
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [nombre, setNombre] = useState('');
  const [activo, setActivo] = useState(true);

  const cargar = useCallback(async () => {
    if (!sedeId) {
      setGrupos([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await ApiService.getGrupos(sedeId, { soloActivos: false });
      setGrupos(list);
    } catch (err) {
      setGrupos([]);
      showMsg(err instanceof Error ? err.message : 'No se pudieron cargar los grupos.', 'error');
    } finally {
      setLoading(false);
    }
  }, [sedeId, showMsg]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const startEdit = (g: Grupo) => {
    setEditId(g.id);
    setNombre(g.nombre);
    setActivo(g.activo !== false);
  };

  const cancelEdit = () => {
    setEditId(null);
  };

  const handleGuardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!editId || !puedeEditar) return;
    if (!nombre.trim()) {
      showMsg('El nombre del grupo es obligatorio.', 'error');
      return;
    }

    setSaving(true);
    try {
      const updated = await ApiService.updateGrupo(editId, {
        nombre: nombre.trim(),
      });
      const actual = grupos.find((g) => g.id === editId);
      const wasActivo = actual?.activo !== false;
      if (wasActivo !== activo) {
        const toggled = await ApiService.setGrupoActivo(editId, activo);
        Object.assign(updated, toggled);
      }
      setGrupos((prev) => prev.map((g) => (g.id === editId ? { ...g, ...updated, activo } : g)));
      onGrupoActualizado?.({ ...updated, activo });
      setEditId(null);
      showMsg('Grupo actualizado.', 'success');
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudo actualizar el grupo.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!puedeEditar) {
    return (
      <p className="text-sm text-amber-900/80 font-medium py-4">
        No tienes permiso para editar grupos.
      </p>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-gray-400">
        <Loader2 className="w-4 h-4 animate-spin" /> Cargando grupos…
      </div>
    );
  }

  if (grupos.length === 0) {
    return (
      <div className="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-8 text-center space-y-2">
        <Users className="w-10 h-10 mx-auto text-emerald-400 opacity-60" />
        <p className="text-sm font-semibold text-gray-700">No hay grupos para editar</p>
        <p className="text-xs text-gray-500">Crea uno desde «Grupo nuevo» en Cobro.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600">
        Edita el nombre o activa/inactiva el grupo de la sede.
      </p>
      <ul className="space-y-2">
        {grupos.map((g) => {
          if (editId === g.id) {
            return (
              <li
                key={g.id}
                className="rounded-2xl border-2 border-emerald-300 bg-white p-4 shadow-sm"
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
                    <label className="flex items-center gap-2 text-sm font-semibold text-gray-700 cursor-pointer sm:col-span-2">
                      <input
                        type="checkbox"
                        checked={activo}
                        onChange={(e) => setActivo(e.target.checked)}
                        className="rounded border-gray-300 text-emerald-600"
                      />
                      Grupo activo
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 py-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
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
              key={g.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-100 bg-white px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-900 truncate">{g.nombre}</p>
                <p className="text-[11px] text-gray-500">
                  {g.activo === false ? 'Inactivo' : 'Activo'}
                  {g.categoria ? ` · ${g.categoria}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => startEdit(g)}
                className="inline-flex items-center gap-1.5 py-1.5 px-3 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px] font-bold hover:bg-emerald-100 cursor-pointer"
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
