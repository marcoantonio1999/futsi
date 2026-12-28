/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Alta de grupo de academia desde Ingresos → Academia.
 */

import { useState, type FormEvent } from 'react';
import { ApiService } from '../api';
import type { Grupo } from '../types';
import { Loader2, Plus, Users } from 'lucide-react';

const inputCls =
  'w-full mt-1 py-2.5 px-3 border border-gray-200 rounded-xl text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:border-emerald-400';

interface AltaGrupoAcademiaPanelProps {
  sedeId: string;
  sedeNombre?: string;
  showMsg: (text: string, type: 'success' | 'error') => void;
  onGrupoCreado?: (grupo: Grupo) => void;
}

export default function AltaGrupoAcademiaPanel({
  sedeId,
  sedeNombre,
  showMsg,
  onGrupoCreado,
}: AltaGrupoAcademiaPanelProps) {
  const [nombre, setNombre] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) {
      showMsg('Indica el nombre del grupo.', 'error');
      return;
    }
    if (!sedeId) {
      showMsg('Selecciona una sede antes de crear el grupo.', 'error');
      return;
    }

    setSaving(true);
    try {
      const creado = await ApiService.createGrupo({
        nombre: nombre.trim(),
        sedeId,
      });
      showMsg(`Grupo «${creado.nombre}» creado. Ya puedes registrar alumnos.`, 'success');
      setNombre('');
      onGrupoCreado?.(creado);
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudo crear el grupo.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50/80 to-white p-4 sm:p-5 space-y-5"
    >
      <div className="space-y-1">
        <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
          <Users className="w-5 h-5 text-emerald-700" />
          Crear grupo
        </h3>
        <p className="text-xs text-gray-500">
          {sedeNombre
            ? `Se creará en la sede ${sedeNombre}. Después podrás dar de alta alumnos.`
            : 'Se creará en la sede seleccionada. Después podrás dar de alta alumnos.'}
        </p>
      </div>

      <label className="text-[10px] font-bold text-gray-400 uppercase block">
        Nombre del grupo *
        <input
          required
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Ej. Sub-12 matutino"
          className={inputCls}
        />
      </label>

      <button
        type="submit"
        disabled={saving}
        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-black cursor-pointer"
      >
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
        Crear grupo
      </button>
    </form>
  );
}
