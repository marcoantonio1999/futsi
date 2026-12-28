/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { ApiService } from '../api';
import {
  DescuentoMonto,
  DescuentoMontoInput,
  formatValorDescuento,
  ModoDescuento,
  TipoDescuento,
} from '../api/descuentosMontosMappers';
import { CONCEPTOS_DESCUENTO } from '../constants/pagos';
import { motion, AnimatePresence } from 'motion/react';
import {
  DollarSign,
  Save,
  RotateCcw,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Tag,
  Percent,
  Trash2,
} from 'lucide-react';

interface FilaDescuentoEditable {
  tipoDescuentoId: string;
  codigo: string;
  descripcion: string;
  modoDescuento: ModoDescuento;
  monto: number;
}

interface MontosDescuentosPanelProps {
  sedeId: string;
  sedeNombre: string;
  puedeEditar?: boolean;
}

function validarValorDescuento(modo: ModoDescuento, monto: number): string | null {
  if (!Number.isFinite(monto) || monto < 0) {
    return 'Ingresa un valor válido mayor o igual a cero.';
  }
  if (modo === 'PORCENTAJE' && monto > 100) {
    return 'El porcentaje no puede ser mayor a 100.';
  }
  return null;
}

function mergeDescuentosConCatalogo(
  montosApi: DescuentoMonto[],
  tiposApi: TipoDescuento[]
): FilaDescuentoEditable[] {
  const porId = new Map(montosApi.map((m) => [m.tipoDescuentoId, m]));
  const porCodigo = new Map(
    montosApi.filter((m) => m.codigo).map((m) => [m.codigo!, m])
  );

  if (tiposApi.length > 0) {
    return tiposApi
      .filter((t) => t.activo !== false)
      .map((t) => {
        const fromApi = porId.get(t.id) ?? porCodigo.get(t.codigo);
        return {
          tipoDescuentoId: t.id,
          codigo: t.codigo,
          descripcion: t.descripcion || fromApi?.descripcion || t.codigo,
          modoDescuento: fromApi?.modoDescuento ?? 'MONTO',
          monto: fromApi?.monto ?? 0,
        };
      })
      .sort((a, b) => a.codigo.localeCompare(b.codigo));
  }

  if (montosApi.length > 0) {
    return montosApi
      .map((m) => ({
        tipoDescuentoId: m.tipoDescuentoId,
        codigo: m.codigo || '—',
        descripcion: m.descripcion || m.codigo || '—',
        modoDescuento: m.modoDescuento,
        monto: m.monto,
      }))
      .sort((a, b) => a.codigo.localeCompare(b.codigo));
  }

  return CONCEPTOS_DESCUENTO.map((c, i) => ({
    tipoDescuentoId: `mock-tipo-${c.id}`,
    codigo: c.id.slice(0, 3).toUpperCase(),
    descripcion: c.label,
    modoDescuento: i === 0 ? 'PORCENTAJE' : 'MONTO',
    monto: i === 0 ? 10 : 0,
  }));
}

function filaIgual(a: FilaDescuentoEditable, b?: FilaDescuentoEditable): boolean {
  if (!b) return false;
  return (
    a.tipoDescuentoId === b.tipoDescuentoId &&
    a.codigo === b.codigo &&
    a.descripcion === b.descripcion &&
    a.modoDescuento === b.modoDescuento &&
    a.monto === b.monto
  );
}

export default function MontosDescuentosPanel({
  sedeId,
  sedeNombre,
  puedeEditar = false,
}: MontosDescuentosPanelProps) {
  const [filas, setFilas] = useState<FilaDescuentoEditable[]>([]);
  const [filasOriginales, setFilasOriginales] = useState<FilaDescuentoEditable[]>([]);
  const [tipoSeleccionado, setTipoSeleccionado] = useState('');
  const [modoForm, setModoForm] = useState<ModoDescuento>('MONTO');
  const [montoForm, setMontoForm] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionMessage, setActionMessage] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);

  const showMsg = useCallback((text: string, type: 'success' | 'error') => {
    setActionMessage({ text, type });
    setTimeout(() => setActionMessage(null), 5000);
  }, []);

  const cargarMontos = useCallback(async () => {
    if (!sedeId) return;
    setLoading(true);
    try {
      const [informe, tipos] = await Promise.all([
        ApiService.getDescuentosMontos(sedeId),
        ApiService.getTiposDescuento(sedeId).catch(() => [] as TipoDescuento[]),
      ]);
      const merged = mergeDescuentosConCatalogo(informe.montos, tipos);
      setFilas(merged);
      setFilasOriginales(merged.map((f) => ({ ...f })));
      const inicial = merged.find((f) => f.codigo === 'HER') ?? merged[0];
      if (inicial) {
        setTipoSeleccionado(inicial.tipoDescuentoId);
        setModoForm(inicial.modoDescuento);
        setMontoForm(inicial.monto);
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'No se pudieron cargar los montos de descuento.';
      showMsg(message, 'error');
      setFilas([]);
      setFilasOriginales([]);
    } finally {
      setLoading(false);
    }
  }, [sedeId, showMsg]);

  useEffect(() => {
    void cargarMontos();
  }, [cargarMontos]);

  const filaSeleccionada = useMemo(
    () => filas.find((f) => f.tipoDescuentoId === tipoSeleccionado),
    [filas, tipoSeleccionado]
  );

  const filaHermanos = useMemo(() => filas.find((f) => f.codigo === 'HER'), [filas]);

  const hayCambios = useMemo(
    () => filas.some((f, i) => !filaIgual(f, filasOriginales[i])),
    [filas, filasOriginales]
  );

  const seleccionarTipo = (fila: FilaDescuentoEditable) => {
    setTipoSeleccionado(fila.tipoDescuentoId);
    setModoForm(fila.modoDescuento);
    setMontoForm(fila.monto);
  };

  const aplicarMontoForm = () => {
    if (!tipoSeleccionado) return;
    const error = validarValorDescuento(modoForm, montoForm);
    if (error) {
      showMsg(error, 'error');
      return;
    }
    setFilas((prev) =>
      prev.map((f) =>
        f.tipoDescuentoId === tipoSeleccionado
          ? { ...f, modoDescuento: modoForm, monto: montoForm }
          : f
      )
    );
    showMsg(
      `Valor de ${filaSeleccionada?.codigo ?? 'descuento'} aplicado. Guarda para enviar al servidor.`,
      'success'
    );
  };

  const patchFilaDirecto = (
    tipoDescuentoId: string,
    patch: Partial<Omit<FilaDescuentoEditable, 'tipoDescuentoId'>>
  ) => {
    setFilas((prev) =>
      prev.map((f) => (f.tipoDescuentoId === tipoDescuentoId ? { ...f, ...patch } : f))
    );
    if (tipoDescuentoId === tipoSeleccionado) {
      if (patch.modoDescuento != null) setModoForm(patch.modoDescuento);
      if (patch.monto != null) setMontoForm(patch.monto);
    }
  };

  const guardarMontos = async (montosEnviar: DescuentoMontoInput[]) => {
    if (!sedeId) {
      showMsg('Selecciona una sede antes de guardar.', 'error');
      return false;
    }
    for (const m of montosEnviar) {
      const modo = m.modoDescuento ?? 'MONTO';
      const error = validarValorDescuento(modo, m.monto);
      if (error) {
        showMsg(error, 'error');
        return false;
      }
    }
    setSaving(true);
    try {
      if (puedeEditar) {
        const cambios = filas.filter((fila) => {
          const original = filasOriginales.find((o) => o.tipoDescuentoId === fila.tipoDescuentoId);
          return original && (original.descripcion !== fila.descripcion || original.codigo !== fila.codigo);
        });
        for (const fila of cambios) {
          await ApiService.updateTipoDescuento(fila.tipoDescuentoId, {
            codigo: fila.codigo,
            descripcion: fila.descripcion,
          });
        }
      }
      await ApiService.updateDescuentosMontos(montosEnviar, sedeId);
      await cargarMontos();
      return true;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al guardar descuentos.';
      showMsg(message, 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const toInput = (f: FilaDescuentoEditable): DescuentoMontoInput => ({
    tipoDescuentoId: f.tipoDescuentoId,
    modoDescuento: f.modoDescuento,
    monto: f.monto,
  });

  const handleGuardarTodo = async () => {
    const ok = await guardarMontos(filas.map(toInput));
    if (ok) showMsg('Montos de descuento guardados correctamente.', 'success');
  };

  const handleGuardarTipoActual = async () => {
    if (!tipoSeleccionado) return;
    const error = validarValorDescuento(modoForm, montoForm);
    if (error) {
      showMsg(error, 'error');
      return;
    }
    setFilas((prev) =>
      prev.map((f) =>
        f.tipoDescuentoId === tipoSeleccionado
          ? { ...f, modoDescuento: modoForm, monto: montoForm }
          : f
      )
    );
    const ok = await guardarMontos([
      { tipoDescuentoId: tipoSeleccionado, modoDescuento: modoForm, monto: montoForm },
    ]);
    if (ok) showMsg(`Descuento ${filaSeleccionada?.codigo} guardado.`, 'success');
  };

  const handleRestablecer = () => {
    setFilas(filasOriginales.map((f) => ({ ...f })));
    if (filaSeleccionada) {
      setModoForm(filaSeleccionada.modoDescuento);
      setMontoForm(filaSeleccionada.monto);
    }
  };

  if (loading) {
    return (
      <p className="text-sm text-gray-400 flex items-center justify-center gap-2 py-20">
        <Loader2 className="w-5 h-5 animate-spin" /> Cargando descuentos…
      </p>
    );
  }

  if (!sedeId) {
    return (
      <p className="text-sm text-gray-400 text-center py-20">
        Selecciona una sede para configurar descuentos.
      </p>
    );
  }

  return (
    <>
      <div className="p-6 bg-white border-b border-gray-100">
        <div className="flex gap-4 items-center">
          <div className="w-2.5 h-11 bg-amber-500 rounded-full shrink-0" />
          <div>
            <h3 className="text-xl font-black text-gray-800 leading-tight">
              Montos predefinidos de descuento
            </h3>
            <p className="text-[11px] text-gray-400 font-bold uppercase tracking-wider mt-0.5">
              Sede: {sedeNombre}
            </p>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {actionMessage && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className={`px-6 py-3 text-xs border-b flex items-center gap-2 ${
              actionMessage.type === 'error'
                ? 'bg-red-50 text-red-800 border-red-100'
                : 'bg-emerald-50 text-emerald-800 border-emerald-100'
            }`}
          >
            {actionMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{actionMessage.text}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {filaHermanos && (
        <div className="px-5 sm:px-6 pt-5">
          <div className="rounded-xl border-2 border-amber-200 bg-amber-50/50 p-4 space-y-3 max-w-md">
            <p className="text-[10px] font-black uppercase text-amber-900 tracking-wider flex items-center gap-1">
              <Percent className="w-3.5 h-3.5" /> Hermanos · HER
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  patchFilaDirecto(filaHermanos.tipoDescuentoId, { modoDescuento: 'MONTO' })
                }
                className={`flex-1 px-2 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer ${
                  filaHermanos.modoDescuento === 'MONTO'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white border-amber-200 text-amber-800'
                }`}
              >
                Monto fijo ($)
              </button>
              <button
                type="button"
                onClick={() =>
                  patchFilaDirecto(filaHermanos.tipoDescuentoId, { modoDescuento: 'PORCENTAJE' })
                }
                className={`flex-1 px-2 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer ${
                  filaHermanos.modoDescuento === 'PORCENTAJE'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white border-amber-200 text-amber-800'
                }`}
              >
                Porcentaje (%)
              </button>
            </div>
            <div className="relative">
              {filaHermanos.modoDescuento === 'PORCENTAJE' ? (
                <Percent className="absolute left-2 top-2.5 w-4 h-4 text-amber-700" />
              ) : (
                <DollarSign className="absolute left-2 top-2.5 w-4 h-4 text-amber-700" />
              )}
              <input
                type="number"
                min={0}
                max={filaHermanos.modoDescuento === 'PORCENTAJE' ? 100 : undefined}
                step={filaHermanos.modoDescuento === 'PORCENTAJE' ? 0.1 : 1}
                value={filaHermanos.monto}
                onChange={(e) =>
                  patchFilaDirecto(
                    filaHermanos.tipoDescuentoId,
                    { monto: e.target.value === '' ? 0 : Number(e.target.value) }
                  )
                }
                className="w-full pl-8 pr-3 py-2 border border-amber-200 rounded-lg text-sm font-black focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>
            <p className="text-[10px] text-amber-800">
              {filaHermanos.modoDescuento === 'PORCENTAJE'
                ? 'Porcentaje sobre el cargo (máx. 100%).'
                : 'Valor fijo en pesos mexicanos.'}
            </p>
            <button
              type="button"
              onClick={() => {
                const error = validarValorDescuento(
                  filaHermanos.modoDescuento,
                  filaHermanos.monto
                );
                if (error) {
                  showMsg(error, 'error');
                  return;
                }
                void guardarMontos([toInput(filaHermanos)]).then((ok) => {
                  if (ok) showMsg('Descuento hermanos actualizado.', 'success');
                });
              }}
              disabled={saving}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Save className="w-3 h-3" />
              )}
              Guardar hermanos
            </button>
          </div>
        </div>
      )}

      <form
        className="mx-5 sm:mx-6 mt-4 p-4 rounded-xl border border-gray-100 bg-gray-50/50 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleGuardarTipoActual();
        }}
      >
        <p className="text-xs font-black text-gray-700">Configurar descuento por tipo</p>

        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
          {filas.map((fila) => (
            <button
              key={fila.tipoDescuentoId}
              type="button"
              onClick={() => seleccionarTipo(fila)}
              className={`px-2.5 py-1 rounded-full text-[9px] font-bold cursor-pointer border transition ${
                tipoSeleccionado === fila.tipoDescuentoId
                  ? 'bg-amber-100 text-amber-950 border-amber-300'
                  : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-100'
              }`}
            >
              <span className="font-mono">{fila.codigo}</span>{' '}
              {formatValorDescuento(fila.modoDescuento, fila.monto)}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <label className="sm:col-span-2 text-[9px] font-bold text-gray-400 uppercase">
            Tipo seleccionado
            <div className="relative mt-1">
              <Tag className="absolute left-2 top-2 w-3.5 h-3.5 text-gray-400" />
              <input
                readOnly
                value={
                  filaSeleccionada
                    ? `${filaSeleccionada.codigo} — ${filaSeleccionada.descripcion}`
                    : '—'
                }
                className="w-full pl-8 py-1.5 border rounded-lg text-xs bg-white"
              />
            </div>
          </label>

          <label className="text-[9px] font-bold text-gray-400 uppercase">
            Modo
            <select
              value={modoForm}
              onChange={(e) => setModoForm(e.target.value as ModoDescuento)}
              className="w-full mt-1 py-1.5 px-2 border rounded-lg text-xs font-bold bg-white cursor-pointer"
            >
              <option value="MONTO">Monto fijo ($)</option>
              <option value="PORCENTAJE">Porcentaje (%)</option>
            </select>
          </label>

          <label className="text-[9px] font-bold text-gray-400 uppercase">
            {modoForm === 'PORCENTAJE' ? 'Porcentaje (%)' : 'Monto ($)'}
            <div className="relative mt-1">
              {modoForm === 'PORCENTAJE' ? (
                <Percent className="absolute left-2 top-2 w-3.5 h-3.5 text-gray-400" />
              ) : (
                <DollarSign className="absolute left-2 top-2 w-3.5 h-3.5 text-gray-400" />
              )}
              <input
                type="number"
                min={0}
                max={modoForm === 'PORCENTAJE' ? 100 : undefined}
                step={modoForm === 'PORCENTAJE' ? 0.1 : 1}
                value={montoForm}
                onChange={(e) =>
                  setMontoForm(e.target.value === '' ? 0 : Number(e.target.value))
                }
                className="w-full pl-8 py-1.5 border rounded-lg text-xs font-black"
              />
            </div>
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={aplicarMontoForm}
            className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-bold cursor-pointer hover:bg-gray-50"
          >
            Aplicar al listado
          </button>
          <button
            type="submit"
            disabled={!tipoSeleccionado || saving}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Guardar este tipo
          </button>
        </div>
      </form>

      <div className="p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-black uppercase text-gray-500 tracking-wider">
              Todos los descuentos de academia de la sede · {filas.length} tipos
            </p>
            <p className="text-[10px] text-gray-400 mt-1 font-medium normal-case leading-snug max-w-xl">
              Hermanos, becas, referidos, etc. con valor fijo ($) o porcentaje (%) predefinido.
              La tabla incluye todos los tipos activos; edítalos aquí o en el formulario de arriba.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleRestablecer}
              disabled={!hayCambios || saving}
              className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 disabled:opacity-40 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Deshacer
            </button>
            <button
              type="button"
              onClick={() => void handleGuardarTodo()}
              disabled={!hayCambios || saving}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer"
            >
              <Save className="w-3 h-3" />
              Guardar todos
            </button>
          </div>
        </div>

        {filas.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-10">
            No hay tipos de descuento activos.
          </p>
        ) : (
          <div className="rounded-xl border border-gray-100 overflow-hidden">
            <div className="overflow-x-auto max-h-64">
              <table className="w-full text-xs">
                <thead className="bg-gray-100 sticky top-0">
                  <tr className="text-gray-500 uppercase tracking-wider text-[9px]">
                    <th className="px-3 py-2 text-left font-black">Código</th>
                    <th className="px-3 py-2 text-left font-black">Descripción</th>
                    <th className="px-3 py-2 text-left font-black w-36">Modo</th>
                    <th className="px-3 py-2 text-right font-black w-36">Valor</th>
                    {puedeEditar ? <th className="px-3 py-2 w-16" /> : null}
                  </tr>
                </thead>
                <tbody>
                  {filas.map((fila) => (
                    <tr
                      key={fila.tipoDescuentoId}
                      className={`border-t border-gray-100 cursor-pointer ${
                        tipoSeleccionado === fila.tipoDescuentoId
                          ? 'bg-amber-50'
                          : fila.codigo === 'HER'
                            ? 'bg-amber-50/30'
                            : 'bg-white'
                      }`}
                      onClick={() => seleccionarTipo(fila)}
                    >
                      <td className="px-3 py-2 font-mono font-bold text-amber-900" onClick={(e) => e.stopPropagation()}>
                        {puedeEditar ? (
                          <input
                            value={fila.codigo}
                            maxLength={10}
                            onChange={(e) =>
                              patchFilaDirecto(fila.tipoDescuentoId, {
                                codigo: e.target.value.toUpperCase(),
                              })
                            }
                            className="w-20 px-2 py-1 border border-gray-200 rounded-lg text-xs font-mono"
                          />
                        ) : (
                          fila.codigo
                        )}
                      </td>
                      <td className="px-3 py-2 text-gray-700" onClick={(e) => e.stopPropagation()}>
                        {puedeEditar ? (
                          <input
                            value={fila.descripcion}
                            onChange={(e) =>
                              patchFilaDirecto(fila.tipoDescuentoId, { descripcion: e.target.value })
                            }
                            className="w-full px-2 py-1 border border-gray-200 rounded-lg text-xs"
                          />
                        ) : (
                          fila.descripcion
                        )}
                      </td>
                      <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                        <select
                          value={fila.modoDescuento}
                          onChange={(e) =>
                            patchFilaDirecto(fila.tipoDescuentoId, {
                              modoDescuento: e.target.value as ModoDescuento,
                            })
                          }
                          className="w-full px-2 py-1 border border-gray-200 rounded-lg text-[10px] font-bold bg-white cursor-pointer"
                        >
                          <option value="MONTO">Monto ($)</option>
                          <option value="PORCENTAJE">%</option>
                        </select>
                      </td>
                      <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="number"
                          min={0}
                          max={fila.modoDescuento === 'PORCENTAJE' ? 100 : undefined}
                          step={fila.modoDescuento === 'PORCENTAJE' ? 0.1 : 1}
                          value={fila.monto}
                          onChange={(e) =>
                            patchFilaDirecto(fila.tipoDescuentoId, {
                              monto: e.target.value === '' ? 0 : Number(e.target.value),
                            })
                          }
                          className="w-full max-w-[120px] ml-auto block px-2 py-1 border border-gray-200 rounded-lg text-xs font-black text-right focus:outline-none focus:ring-1 focus:ring-amber-500"
                        />
                      </td>
                      {puedeEditar ? (
                        <td className="px-2 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            title="Desactivar concepto"
                            disabled={saving}
                            onClick={() => {
                              if (
                                !window.confirm(
                                  `¿Desactivar el descuento «${fila.descripcion}»? Dejará de usarse.`
                                )
                              ) {
                                return;
                              }
                              setSaving(true);
                              void ApiService.deleteTipoDescuento(fila.tipoDescuentoId)
                                .then(() => cargarMontos())
                                .then(() => showMsg(`Descuento ${fila.codigo} eliminado.`, 'success'))
                                .catch((err: unknown) =>
                                  showMsg(
                                    err instanceof Error ? err.message : 'No se pudo eliminar.',
                                    'error'
                                  )
                                )
                                .finally(() => setSaving(false));
                            }}
                            className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
