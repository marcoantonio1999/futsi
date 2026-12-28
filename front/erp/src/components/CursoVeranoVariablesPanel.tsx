/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { ApiService } from '../api';
import type { CursoVerano } from '../api/cursosVeranoMappers';
import type { VariableCursoVerano } from '../api/cursoVeranoExtrasMappers';
import { formatMonto } from '../constants/pagos';
import { Plus, Loader2 } from 'lucide-react';

interface CursoVeranoVariablesPanelProps {
  curso: CursoVerano;
  tipo: 'inputs' | 'outputs';
  acento: 'emerald' | 'rose';
  onCambio?: () => void;
  puedeGestionar?: boolean;
}

export default function CursoVeranoVariablesPanel({
  curso,
  tipo,
  acento,
  onCambio,
  puedeGestionar = false,
}: CursoVeranoVariablesPanelProps) {
  const [items, setItems] = useState<VariableCursoVerano[]>([]);
  const [loading, setLoading] = useState(false);
  const [descripcion, setDescripcion] = useState('');
  const [valor, setValor] = useState('');
  const [guardando, setGuardando] = useState(false);

  const btnCls = acento === 'emerald' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700';
  const chipCls =
    acento === 'emerald'
      ? 'border-emerald-100 bg-emerald-50/40 text-emerald-800'
      : 'border-rose-100 bg-rose-50/40 text-rose-800';

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const lista =
        tipo === 'inputs'
          ? await ApiService.getInputsCursoVerano(curso.id)
          : await ApiService.getOutputsCursoVerano(curso.id);
      setItems(lista);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [curso.id, tipo]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const crear = async (e: FormEvent) => {
    e.preventDefault();
    if (!descripcion.trim()) return;
    setGuardando(true);
    try {
      const payload = {
        descripcion: descripcion.trim(),
        valor: Number(valor) || 0,
        tipoValor: 'MONETARIO' as const,
      };
      if (tipo === 'inputs') await ApiService.createInputCursoVerano(curso.id, payload);
      else await ApiService.createOutputCursoVerano(curso.id, payload);
      setDescripcion('');
      setValor('');
      await cargar();
      onCambio?.();
    } finally {
      setGuardando(false);
    }
  };

  const total = items.reduce((s, i) => s + (i.tipoValor === 'MONETARIO' ? i.valor : 0), 0);

  return (
    <div className="space-y-4">
      {puedeGestionar && (
      <form onSubmit={crear} className="flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[180px]">
          <label className="text-[10px] uppercase font-bold text-gray-400">Descripción</label>
          <input
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            className="mt-1 w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
          />
        </div>
        <div className="w-28">
          <label className="text-[10px] uppercase font-bold text-gray-400">Valor</label>
          <input
            type="number"
            min={0}
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            className="mt-1 w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={guardando}
          className={`flex items-center gap-1.5 text-white text-xs font-bold px-4 py-2.5 rounded-xl cursor-pointer ${btnCls}`}
        >
          {guardando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          Agregar
        </button>
      </form>
      )}

      {loading ? (
        <p className="text-xs text-gray-400 py-6 text-center">
          <Loader2 className="w-5 h-5 animate-spin inline" />
        </p>
      ) : items.length === 0 ? (
        <p className="text-xs text-gray-400 py-6 text-center">Sin variables configuradas.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((i) => (
            <li
              key={i.id}
              className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border ${chipCls}`}
            >
              <span className="text-sm font-semibold">{i.descripcion}</span>
              <span className="text-sm font-black">{formatMonto(i.valor)}</span>
            </li>
          ))}
        </ul>
      )}

      <p className={`text-sm font-bold ${acento === 'emerald' ? 'text-emerald-800' : 'text-rose-800'}`}>
        Total monetario: {formatMonto(total)}
      </p>
    </div>
  );
}
