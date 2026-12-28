/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Gerencia → Ventas → Inputs / Outputs configurables (estados esperados).
 * CRUD genérico sobre /inputs y /outputs. Estos valores alimentan la sección
 * de resultados de estados esperados.
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { formatMonto } from '../constants/pagos';
import {
  SlidersHorizontal,
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Lock,
  Copy,
} from 'lucide-react';
import type {
  ReplicarVariablesSedePayload,
  ReplicarVariablesSedeResult,
} from '../api/variablesSedeMappers';

export type TipoValor = 'CANTIDAD' | 'MONETARIO';

export interface ValorConfigurable {
  id: string;
  codigo: string | null;
  descripcion: string;
  valor: number;
  tipoValor: TipoValor;
  predefinido: boolean;
  activo: boolean;
  createdAt?: string;
  updatedAt?: string;
}

interface AcentoClases {
  icon: string;
  ring: string;
  btn: string;
  chipBox: string;
  chipTitle: string;
  totalRow: string;
  totalText: string;
  codeChip: string;
}

const ACENTOS: Record<'emerald' | 'rose', AcentoClases> = {
  emerald: {
    icon: 'text-emerald-600',
    ring: 'focus:ring-emerald-400',
    btn: 'bg-emerald-600 hover:bg-emerald-700',
    chipBox: 'border-emerald-100 bg-emerald-50/40',
    chipTitle: 'text-emerald-800',
    totalRow: 'border-emerald-200 bg-emerald-50/60',
    totalText: 'text-emerald-900',
    codeChip: 'text-emerald-700 bg-emerald-50',
  },
  rose: {
    icon: 'text-rose-600',
    ring: 'focus:ring-rose-400',
    btn: 'bg-rose-600 hover:bg-rose-700',
    chipBox: 'border-rose-100 bg-rose-50/40',
    chipTitle: 'text-rose-800',
    totalRow: 'border-rose-200 bg-rose-50/60',
    totalText: 'text-rose-900',
    codeChip: 'text-rose-700 bg-rose-50',
  },
};

interface ConfigurablesVentasPanelProps {
  titulo: string;
  subtitulo: string;
  etiquetaSingular: string;
  totalLabel: string;
  placeholderDescripcion: string;
  acento: 'emerald' | 'rose';
  /** Sede activa; al cambiar se recarga el listado. */
  sedeId?: string;
  /** Si es false, no se dispara la carga (p. ej. mientras se resuelve la sede). */
  cargarHabilitado?: boolean;
  listar: (incluirInactivos: boolean) => Promise<ValorConfigurable[]>;
  crear: (payload: {
    descripcion: string;
    valor?: number;
    predefinido?: boolean;
    codigo?: string;
    tipoValor?: TipoValor;
  }) => Promise<ValorConfigurable>;
  actualizar: (
    id: string,
    payload: { descripcion?: string; valor?: number; activo?: boolean; tipoValor?: TipoValor }
  ) => Promise<ValorConfigurable>;
  eliminar: (id: string) => Promise<void>;
  /** Sedes disponibles para replicar (excluye la sede origen en el panel). */
  sedes?: { id: string; nombre: string }[];
  /** POST /inputs/replicar o /outputs/replicar */
  replicar?: (payload: ReplicarVariablesSedePayload) => Promise<ReplicarVariablesSedeResult>;
  /** true en inputs: muestra opción soloManuales al replicar todo el conjunto. */
  permiteSoloManuales?: boolean;
}

export default function ConfigurablesVentasPanel({
  titulo,
  subtitulo,
  etiquetaSingular,
  totalLabel,
  placeholderDescripcion,
  acento,
  sedeId,
  cargarHabilitado = true,
  listar,
  crear,
  actualizar,
  eliminar,
  sedes = [],
  replicar,
  permiteSoloManuales = false,
}: ConfigurablesVentasPanelProps) {
  const c = ACENTOS[acento];
  const [items, setItems] = useState<ValorConfigurable[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [incluirInactivos, setIncluirInactivos] = useState(false);
  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const [seleccionados, setSeleccionados] = useState<Set<string>>(new Set());
  const [panelReplicar, setPanelReplicar] = useState(false);
  const [destinos, setDestinos] = useState<Set<string>>(new Set());
  const [soloManuales, setSoloManuales] = useState(true);
  const [replicando, setReplicando] = useState(false);

  const [nuevaDescripcion, setNuevaDescripcion] = useState('');
  const [nuevoValor, setNuevoValor] = useState('');
  const [nuevoTipoValor, setNuevoTipoValor] = useState<TipoValor>('MONETARIO');
  const [nuevoPredefinido, setNuevoPredefinido] = useState(false);
  const [nuevoCodigo, setNuevoCodigo] = useState('');

  const [editId, setEditId] = useState('');
  const [editDescripcion, setEditDescripcion] = useState('');
  const [editValor, setEditValor] = useState('');
  const [editTipoValor, setEditTipoValor] = useState<TipoValor>('MONETARIO');

  const showMsg = useCallback((text: string, type: 'success' | 'error') => {
    setMsg({ text, type });
    setTimeout(() => setMsg(null), 5000);
  }, []);

  const cargar = useCallback(async () => {
    if (!cargarHabilitado) return;
    setLoading(true);
    try {
      const data = await listar(incluirInactivos);
      setItems(data);
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudieron cargar los datos.', 'error');
      setItems([]);
    } finally {
      setLoading(false);
    }
    // sedeId incluido para recargar al cambiar de sede.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incluirInactivos, listar, showMsg, sedeId, cargarHabilitado]);

  useEffect(() => {
    void cargar();
    setSeleccionados(new Set());
  }, [cargar]);

  const sedesDestino = useMemo(
    () => sedes.filter((s) => s.id !== sedeId),
    [sedes, sedeId]
  );

  const puedeReplicar = !!replicar && !!sedeId && sedesDestino.length > 0;

  const toggleSeleccion = (id: string) => {
    setSeleccionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleTodos = () => {
    const activos = items.filter((i) => i.activo);
    if (seleccionados.size === activos.length) {
      setSeleccionados(new Set());
    } else {
      setSeleccionados(new Set(activos.map((i) => i.id)));
    }
  };

  const toggleDestino = (id: string) => {
    setDestinos((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleReplicar = async () => {
    if (!replicar || !sedeId) return;
    if (destinos.size === 0) {
      showMsg('Selecciona al menos una sede destino.', 'error');
      return;
    }
    setReplicando(true);
    try {
      const ids = [...seleccionados];
      const payload: ReplicarVariablesSedePayload = {
        sedeOrigenId: sedeId,
        sedeDestinoIds: [...destinos],
      };
      if (ids.length) payload.variableIds = ids;
      else if (permiteSoloManuales) payload.soloManuales = soloManuales;
      const res = await replicar(payload);
      showMsg(
        `Replicado: ${res.totales.creados} creados, ${res.totales.actualizados} actualizados en ${res.sedesDestino.length} sede(s).`,
        'success'
      );
      setPanelReplicar(false);
      setDestinos(new Set());
      setSeleccionados(new Set());
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo replicar.', 'error');
    } finally {
      setReplicando(false);
    }
  };

  // Solo se totaliza en dinero lo MONETARIO; las cantidades no se mezclan.
  const totalMonetario = useMemo(
    () =>
      items
        .filter((i) => i.activo && i.tipoValor === 'MONETARIO')
        .reduce((acc, i) => acc + i.valor, 0),
    [items]
  );

  const handleCrear = async () => {
    const descripcion = nuevaDescripcion.trim();
    if (!descripcion) {
      showMsg('La descripción es obligatoria.', 'error');
      return;
    }
    setSaving(true);
    try {
      await crear({
        descripcion,
        valor: nuevoValor === '' ? 0 : Number(nuevoValor),
        tipoValor: nuevoTipoValor,
        predefinido: nuevoPredefinido,
        codigo: nuevoPredefinido ? nuevoCodigo : undefined,
      });
      setNuevaDescripcion('');
      setNuevoValor('');
      setNuevoTipoValor('MONETARIO');
      setNuevoPredefinido(false);
      setNuevoCodigo('');
      showMsg(
        nuevoPredefinido ? `${etiquetaSingular} predefinido creado.` : `${etiquetaSingular} creado.`,
        'success'
      );
      await cargar();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo crear.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const iniciarEdicion = (i: ValorConfigurable) => {
    setEditId(i.id);
    setEditDescripcion(i.descripcion);
    setEditValor(String(i.valor));
    setEditTipoValor(i.tipoValor);
  };

  const cancelarEdicion = () => {
    setEditId('');
    setEditDescripcion('');
    setEditValor('');
    setEditTipoValor('MONETARIO');
  };

  const handleGuardarEdicion = async (i: ValorConfigurable) => {
    const descripcion = editDescripcion.trim();
    if (!descripcion) {
      showMsg('La descripción es obligatoria.', 'error');
      return;
    }
    setSaving(true);
    try {
      await actualizar(i.id, {
        descripcion,
        valor: editValor === '' ? 0 : Number(editValor),
        tipoValor: editTipoValor,
      });
      cancelarEdicion();
      showMsg('Actualizado.', 'success');
      await cargar();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo actualizar.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActivo = async (i: ValorConfigurable) => {
    setSaving(true);
    try {
      await actualizar(i.id, { activo: !i.activo });
      showMsg(i.activo ? 'Desactivado.' : 'Reactivado.', 'success');
      await cargar();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo cambiar el estado.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEliminar = async (i: ValorConfigurable) => {
    const aviso = i.predefinido
      ? `"${i.descripcion}" es del sistema y solo se desactivará. ¿Continuar?`
      : `¿Eliminar "${i.descripcion}"?`;
    if (!window.confirm(aviso)) return;
    setSaving(true);
    try {
      await eliminar(i.id);
      showMsg(i.predefinido ? 'Desactivado.' : 'Eliminado.', 'success');
      await cargar();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo eliminar.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className={`w-5 h-5 ${c.icon}`} />
          <div>
            <h3 className="text-sm font-black text-gray-800 uppercase tracking-wide">{titulo}</h3>
            <p className="text-[11px] text-gray-500">{subtitulo}</p>
          </div>
        </div>
        <label className="flex items-center gap-2 text-[11px] font-bold text-gray-600 cursor-pointer">
          <input
            type="checkbox"
            checked={incluirInactivos}
            onChange={(e) => setIncluirInactivos(e.target.checked)}
            className="w-3.5 h-3.5 accent-gray-600"
          />
          Mostrar inactivos
        </label>
        {puedeReplicar && (
          <button
            type="button"
            onClick={() => setPanelReplicar((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
              panelReplicar
                ? `${c.btn} text-white border-transparent`
                : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300'
            }`}
          >
            <Copy className="w-3.5 h-3.5" />
            Replicar a otras sedes
            {seleccionados.size > 0 && (
              <span className="opacity-80">({seleccionados.size})</span>
            )}
          </button>
        )}
      </div>

      {panelReplicar && puedeReplicar && (
        <div className={`rounded-2xl border p-4 space-y-3 ${c.chipBox}`}>
          <p className={`text-[10px] font-black uppercase tracking-wider ${c.chipTitle}`}>
            Replicar {seleccionados.size > 0 ? `${seleccionados.size} seleccionado(s)` : 'variables'}
            {' '}desde esta sede
          </p>
          <div className="flex flex-wrap gap-2">
            {sedesDestino.map((s) => (
              <label
                key={s.id}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-bold text-gray-700 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={destinos.has(s.id)}
                  onChange={() => toggleDestino(s.id)}
                  className="w-3.5 h-3.5 accent-gray-600"
                />
                {s.nombre}
              </label>
            ))}
          </div>
          {seleccionados.size === 0 && permiteSoloManuales && (
            <label className="flex items-center gap-2 text-[11px] font-bold text-gray-600 cursor-pointer">
              <input
                type="checkbox"
                checked={soloManuales}
                onChange={(e) => setSoloManuales(e.target.checked)}
                className="w-3.5 h-3.5 accent-gray-600"
              />
              Solo variables manuales (excluir predefinidos del sistema)
            </label>
          )}
          {seleccionados.size === 0 && !permiteSoloManuales && (
            <p className="text-[10px] text-gray-500">
              Sin selección: se replicarán todos los {etiquetaSingular.toLowerCase()}s activos de
              esta sede.
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={replicando || destinos.size === 0}
              onClick={handleReplicar}
              className={`px-4 py-2 disabled:opacity-50 text-white rounded-xl text-xs font-black cursor-pointer flex items-center gap-1.5 ${c.btn}`}
            >
              {replicando ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              Confirmar replicación
            </button>
            <button
              type="button"
              onClick={() => {
                setPanelReplicar(false);
                setDestinos(new Set());
              }}
              className="px-4 py-2 rounded-xl text-xs font-black bg-gray-100 text-gray-600 cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {msg && (
        <div
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${
            msg.type === 'error'
              ? 'bg-red-50 text-red-800 border border-red-100'
              : 'bg-emerald-50 text-emerald-800 border border-emerald-100'
          }`}
        >
          {msg.type === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          {msg.text}
        </div>
      )}

      <div className={`rounded-2xl border p-4 ${c.chipBox}`}>
        <p className={`text-[10px] font-black uppercase tracking-wider mb-2 ${c.chipTitle}`}>
          Agregar {etiquetaSingular.toLowerCase()}
        </p>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={nuevaDescripcion}
            onChange={(e) => setNuevaDescripcion(e.target.value)}
            placeholder={placeholderDescripcion}
            maxLength={255}
            className={`flex-1 px-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 ${c.ring}`}
          />
          <input
            type="number"
            min={0}
            value={nuevoValor}
            onChange={(e) => setNuevoValor(e.target.value)}
            placeholder="Valor"
            className={`w-full sm:w-40 px-3 py-2 rounded-xl border border-gray-200 text-sm font-bold focus:outline-none focus:ring-2 ${c.ring}`}
          />
          <select
            value={nuevoTipoValor}
            onChange={(e) => setNuevoTipoValor(e.target.value as TipoValor)}
            title="Tipo de valor"
            className={`w-full sm:w-36 px-3 py-2 rounded-xl border border-gray-200 text-xs font-bold focus:outline-none focus:ring-2 ${c.ring}`}
          >
            <option value="MONETARIO">Monetario</option>
            <option value="CANTIDAD">Cantidad</option>
          </select>
          <button
            type="button"
            disabled={saving || !nuevaDescripcion.trim()}
            onClick={handleCrear}
            className={`px-4 py-2 disabled:opacity-50 text-white rounded-xl text-xs font-black cursor-pointer flex items-center justify-center gap-1.5 ${c.btn}`}
          >
            <Plus className="w-4 h-4" /> Agregar
          </button>
        </div>

        <div className="mt-2 flex flex-col sm:flex-row sm:items-center gap-2">
          <label className="flex items-center gap-2 text-[11px] font-bold text-gray-600 cursor-pointer">
            <input
              type="checkbox"
              checked={nuevoPredefinido}
              onChange={(e) => setNuevoPredefinido(e.target.checked)}
              className="w-3.5 h-3.5 accent-blue-600"
            />
            Dejar como predefinido (del sistema)
          </label>
          {nuevoPredefinido && (
            <input
              type="text"
              value={nuevoCodigo}
              onChange={(e) => setNuevoCodigo(e.target.value.toUpperCase())}
              placeholder="Código (opcional)"
              maxLength={40}
              className="w-full sm:w-64 px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
          )}
        </div>
        {nuevoPredefinido && (
          <p className="mt-1 text-[10px] text-blue-700/80">
            Los predefinidos no se eliminan físicamente: solo se desactivan.
          </p>
        )}
      </div>

      <div className="rounded-2xl border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-100">
              <tr className="text-[9px] uppercase text-gray-500 tracking-wider">
                {puedeReplicar && (
                  <th className="px-3 py-2.5 text-center font-black w-10">
                    <input
                      type="checkbox"
                      checked={
                        items.filter((i) => i.activo).length > 0 &&
                        seleccionados.size === items.filter((i) => i.activo).length
                      }
                      onChange={toggleTodos}
                      title="Seleccionar todos"
                      className="w-3.5 h-3.5 accent-gray-600 cursor-pointer"
                    />
                  </th>
                )}
                <th className="px-4 py-2.5 text-left font-black">Descripción</th>
                <th className="px-4 py-2.5 text-right font-black">Valor</th>
                <th className="px-4 py-2.5 text-center font-black">Medida</th>
                <th className="px-4 py-2.5 text-center font-black">Tipo</th>
                <th className="px-4 py-2.5 text-center font-black">Estado</th>
                <th className="px-4 py-2.5 text-right font-black">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={puedeReplicar ? 7 : 6} className="py-12 text-center text-gray-400">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto" />
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={puedeReplicar ? 7 : 6} className="py-12 text-center text-sm text-gray-400">
                    No hay registros configurados.
                  </td>
                </tr>
              ) : (
                items.map((i) => {
                  const enEdicion = editId === i.id;
                  return (
                    <tr
                      key={i.id}
                      className={`border-t border-gray-50 ${i.activo ? 'bg-white' : 'bg-gray-50/60'} ${
                        seleccionados.has(i.id) ? 'ring-1 ring-inset ring-amber-200' : ''
                      }`}
                    >
                      {puedeReplicar && !enEdicion && (
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={seleccionados.has(i.id)}
                            disabled={!i.activo}
                            onChange={() => toggleSeleccion(i.id)}
                            className="w-3.5 h-3.5 accent-gray-600 cursor-pointer disabled:opacity-40"
                          />
                        </td>
                      )}
                      {puedeReplicar && enEdicion && <td className="px-3 py-2.5" />}
                      {enEdicion ? (
                        <>
                          <td className="px-4 py-2">
                            <input
                              value={editDescripcion}
                              onChange={(e) => setEditDescripcion(e.target.value)}
                              maxLength={255}
                              className={`w-full px-2 py-1 rounded-lg border border-gray-200 text-xs focus:outline-none focus:ring-2 ${c.ring}`}
                            />
                          </td>
                          <td className="px-4 py-2">
                            <input
                              type="number"
                              min={0}
                              value={editValor}
                              onChange={(e) => setEditValor(e.target.value)}
                              className={`w-28 px-2 py-1 rounded-lg border border-gray-200 text-xs font-bold text-right focus:outline-none focus:ring-2 ml-auto block ${c.ring}`}
                            />
                          </td>
                          <td className="px-4 py-2 text-center">
                            <select
                              value={editTipoValor}
                              onChange={(e) => setEditTipoValor(e.target.value as TipoValor)}
                              className={`px-2 py-1 rounded-lg border border-gray-200 text-[10px] font-bold focus:outline-none focus:ring-2 ${c.ring}`}
                            >
                              <option value="MONETARIO">Monetario</option>
                              <option value="CANTIDAD">Cantidad</option>
                            </select>
                          </td>
                          <td className="px-4 py-2 text-center text-gray-400">—</td>
                          <td className="px-4 py-2">
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleGuardarEdicion(i)}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-black text-white cursor-pointer disabled:opacity-50 ${c.btn}`}
                              >
                                Guardar
                              </button>
                              <button
                                type="button"
                                onClick={cancelarEdicion}
                                className="px-2.5 py-1 rounded-lg text-[10px] font-black bg-gray-100 text-gray-600 cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-4 py-2.5">
                            <span className="font-semibold text-gray-800">{i.descripcion}</span>
                            {i.codigo && (
                              <span
                                className={`ml-2 font-mono text-[9px] px-1.5 py-0.5 rounded ${c.codeChip}`}
                              >
                                {i.codigo}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold text-gray-800">
                            {i.tipoValor === 'CANTIDAD'
                              ? i.valor.toLocaleString('es-MX')
                              : formatMonto(i.valor)}
                          </td>
                          <td className="px-4 py-2.5 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-black ${
                                i.tipoValor === 'CANTIDAD'
                                  ? 'bg-sky-50 text-sky-700'
                                  : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {i.tipoValor === 'CANTIDAD' ? 'Cantidad' : 'Monetario'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-black inline-flex items-center gap-1 ${
                                i.predefinido ? 'bg-blue-50 text-blue-700' : 'bg-gray-100 text-gray-600'
                              }`}
                            >
                              {i.predefinido && <Lock className="w-2.5 h-2.5" />}
                              {i.predefinido ? 'Sistema' : 'Manual'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-black ${
                                i.activo
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-gray-200 text-gray-500'
                              }`}
                            >
                              {i.activo ? 'Activo' : 'Inactivo'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => iniciarEdicion(i)}
                                className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 cursor-pointer"
                                title="Editar"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleToggleActivo(i)}
                                className="p-1.5 rounded-lg hover:bg-amber-50 text-amber-600 cursor-pointer disabled:opacity-50"
                                title={i.activo ? 'Desactivar' : 'Reactivar'}
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleEliminar(i)}
                                className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-500 cursor-pointer disabled:opacity-50"
                                title="Eliminar"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
            {items.length > 0 && (
              <tfoot>
                <tr className={`border-t-2 ${c.totalRow}`}>
                  <td className={`px-4 py-2.5 font-black uppercase text-[10px] ${c.totalText}`}>
                    {totalLabel}
                  </td>
                  <td className={`px-4 py-2.5 text-right font-mono font-black ${c.totalText}`}>
                    {formatMonto(totalMonetario)}
                  </td>
                  <td colSpan={4} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
