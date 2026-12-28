/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET /descuentos-torneos/claves, GET/PUT /descuentos-torneos/montos
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { ApiService } from '../api';
import {
  ClaveIngresoTorneo,
  formatValorDescuento,
  ModoDescuento,
  TorneoDescuentoMonto,
  TorneoDescuentoMontoInput,
} from '../api/torneosDescuentosMontosMappers';
import { CLAVES_INGRESO_TORNEO } from '../constants/pagos';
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

interface FilaDescuentoTorneoEditable {
  claveIngresoId: string;
  clave: string;
  descripcion: string;
  modoDescuento: ModoDescuento;
  monto: number;
}

interface MontosTorneosDescuentosPanelProps {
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

function mergeDescuentosTorneoConCatalogo(
  montosApi: TorneoDescuentoMonto[],
  clavesApi: ClaveIngresoTorneo[]
): FilaDescuentoTorneoEditable[] {
  const porId = new Map(montosApi.map((m) => [m.claveIngresoId, m]));
  const porClave = new Map(
    montosApi.filter((m) => m.clave).map((m) => [m.clave!, m])
  );

  if (clavesApi.length > 0) {
    return clavesApi
      .filter((c) => c.activo !== false)
      .map((c) => {
        const fromApi = porId.get(c.id) ?? porClave.get(c.clave);
        return {
          claveIngresoId: c.id,
          clave: c.clave,
          descripcion: c.descripcion || fromApi?.descripcion || c.clave,
          modoDescuento: fromApi?.modoDescuento ?? 'MONTO',
          monto: fromApi?.monto ?? 0,
        };
      })
      .sort((a, b) => a.clave.localeCompare(b.clave));
  }

  if (montosApi.length > 0) {
    return montosApi
      .map((m) => ({
        claveIngresoId: m.claveIngresoId,
        clave: m.clave || '—',
        descripcion: m.descripcion || m.clave || '—',
        modoDescuento: m.modoDescuento,
        monto: m.monto,
      }))
      .sort((a, b) => a.clave.localeCompare(b.clave));
  }

  return CLAVES_INGRESO_TORNEO.map((c) => ({
    claveIngresoId: `mock-cit-${c.id}`,
    clave: c.clave,
    descripcion: c.label,
    modoDescuento: c.clave === 'LIG' ? 'PORCENTAJE' : 'MONTO',
    monto: c.clave === 'LIG' ? 10 : 0,
  }));
}

function filaIgual(a: FilaDescuentoTorneoEditable, b?: FilaDescuentoTorneoEditable): boolean {
  if (!b) return false;
  return (
    a.claveIngresoId === b.claveIngresoId &&
    a.clave === b.clave &&
    a.descripcion === b.descripcion &&
    a.modoDescuento === b.modoDescuento &&
    a.monto === b.monto
  );
}

export default function MontosTorneosDescuentosPanel({
  sedeId,
  sedeNombre,
  puedeEditar = false,
}: MontosTorneosDescuentosPanelProps) {
  const [filas, setFilas] = useState<FilaDescuentoTorneoEditable[]>([]);
  const [filasOriginales, setFilasOriginales] = useState<FilaDescuentoTorneoEditable[]>([]);
  const [claveSeleccionada, setClaveSeleccionada] = useState('');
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
      const [informe, claves] = await Promise.all([
        ApiService.getTorneosDescuentosMontos(sedeId),
        ApiService.getClavesDescuentoTorneo(false, sedeId).catch(() => [] as ClaveIngresoTorneo[]),
      ]);
      const merged = mergeDescuentosTorneoConCatalogo(informe.montos, claves);
      setFilas(merged);
      setFilasOriginales(merged.map((f) => ({ ...f })));
      const inicial = merged.find((f) => f.clave === 'LIG') ?? merged[0];
      if (inicial) {
        setClaveSeleccionada(inicial.claveIngresoId);
        setModoForm(inicial.modoDescuento);
        setMontoForm(inicial.monto);
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'No se pudieron cargar los descuentos de torneo.';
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
    () => filas.find((f) => f.claveIngresoId === claveSeleccionada),
    [filas, claveSeleccionada]
  );

  const hayCambios = useMemo(
    () => filas.some((f, i) => !filaIgual(f, filasOriginales[i])),
    [filas, filasOriginales]
  );

  const seleccionarClave = (fila: FilaDescuentoTorneoEditable) => {
    setClaveSeleccionada(fila.claveIngresoId);
    setModoForm(fila.modoDescuento);
    setMontoForm(fila.monto);
  };

  const aplicarMontoForm = () => {
    if (!claveSeleccionada) return;
    const error = validarValorDescuento(modoForm, montoForm);
    if (error) {
      showMsg(error, 'error');
      return;
    }
    setFilas((prev) =>
      prev.map((f) =>
        f.claveIngresoId === claveSeleccionada
          ? { ...f, modoDescuento: modoForm, monto: montoForm }
          : f
      )
    );
    showMsg(
      `Valor de ${filaSeleccionada?.clave ?? 'descuento'} aplicado. Guarda para enviar al servidor.`,
      'success'
    );
  };

  const patchFilaDirecto = (
    claveIngresoId: string,
    patch: Partial<Omit<FilaDescuentoTorneoEditable, 'claveIngresoId'>>
  ) => {
    setFilas((prev) =>
      prev.map((f) => (f.claveIngresoId === claveIngresoId ? { ...f, ...patch } : f))
    );
    if (claveIngresoId === claveSeleccionada) {
      if (patch.modoDescuento != null) setModoForm(patch.modoDescuento);
      if (patch.monto != null) setMontoForm(patch.monto);
    }
  };

  const guardarMontos = async (montosEnviar: TorneoDescuentoMontoInput[]) => {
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
          const original = filasOriginales.find((o) => o.claveIngresoId === fila.claveIngresoId);
          return original && (original.descripcion !== fila.descripcion || original.clave !== fila.clave);
        });
        for (const fila of cambios) {
          await ApiService.updateClaveDescuentoTorneo(fila.claveIngresoId, {
            clave: fila.clave,
            descripcion: fila.descripcion,
          });
        }
      }
      await ApiService.updateTorneosDescuentosMontos(montosEnviar, sedeId);
      await cargarMontos();
      return true;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al guardar descuentos de torneo.';
      showMsg(message, 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const toInput = (f: FilaDescuentoTorneoEditable): TorneoDescuentoMontoInput => ({
    claveIngresoId: f.claveIngresoId,
    modoDescuento: f.modoDescuento,
    monto: f.monto,
  });

  const handleGuardarTodo = async () => {
    const ok = await guardarMontos(filas.map(toInput));
    if (ok) showMsg('Descuentos de torneo guardados correctamente.', 'success');
  };

  const handleGuardarClaveActual = async () => {
    if (!claveSeleccionada) return;
    const error = validarValorDescuento(modoForm, montoForm);
    if (error) {
      showMsg(error, 'error');
      return;
    }
    setFilas((prev) =>
      prev.map((f) =>
        f.claveIngresoId === claveSeleccionada
          ? { ...f, modoDescuento: modoForm, monto: montoForm }
          : f
      )
    );
    const ok = await guardarMontos([
      { claveIngresoId: claveSeleccionada, modoDescuento: modoForm, monto: montoForm },
    ]);
    if (ok) showMsg(`Descuento ${filaSeleccionada?.clave} guardado.`, 'success');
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
        <Loader2 className="w-5 h-5 animate-spin" /> Cargando descuentos de torneo…
      </p>
    );
  }

  if (!sedeId) {
    return (
      <p className="text-sm text-gray-400 text-center py-20">
        Selecciona una sede para configurar descuentos de torneo.
      </p>
    );
  }

  return (
    <>
      <div className="p-6 bg-white border-b border-gray-100">
        <div className="flex gap-4 items-center">
          <div className="w-2.5 h-11 bg-sky-500 rounded-full shrink-0" />
          <div>
            <h3 className="text-xl font-black text-gray-800 leading-tight">
              Descuentos predefinidos de torneos
            </h3>
            <p className="text-[11px] text-gray-400 font-bold uppercase tracking-wider mt-0.5">
              Sede: {sedeNombre} · por clave de ingreso (TIN, LIG, INT…) · monto fijo o %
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

      <form
        className="mx-5 sm:mx-6 mt-4 p-4 rounded-xl border border-gray-100 bg-gray-50/50 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleGuardarClaveActual();
        }}
      >
        <p className="text-xs font-black text-gray-700">
          Configurar descuento por clave de ingreso de torneo
        </p>

        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
          {filas.map((fila) => (
            <button
              key={fila.claveIngresoId}
              type="button"
              onClick={() => seleccionarClave(fila)}
              className={`px-2.5 py-1 rounded-full text-[9px] font-bold cursor-pointer border transition ${
                claveSeleccionada === fila.claveIngresoId
                  ? 'bg-sky-100 text-sky-950 border-sky-300'
                  : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-100'
              }`}
            >
              <span className="font-mono">{fila.clave}</span>{' '}
              {formatValorDescuento(fila.modoDescuento, fila.monto)}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <label className="sm:col-span-2 text-[9px] font-bold text-gray-400 uppercase">
            Clave seleccionada
            <div className="relative mt-1">
              <Tag className="absolute left-2 top-2 w-3.5 h-3.5 text-gray-400" />
              <input
                readOnly
                value={
                  filaSeleccionada
                    ? `${filaSeleccionada.clave} — ${filaSeleccionada.descripcion}`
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
            disabled={!claveSeleccionada || saving}
            className="px-4 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Guardar esta clave
          </button>
        </div>
      </form>

      <div className="p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-black uppercase text-gray-500 tracking-wider">
              Descuentos por clave de ingreso · {filas.length} claves
            </p>
            <p className="text-[10px] text-gray-400 mt-1 font-medium normal-case leading-snug max-w-xl">
              TIN, LIG, INT y demás claves de torneo con descuento predefinido (monto fijo o %).
              La tabla incluye todas las claves activas de esta sede.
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
              className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer"
            >
              <Save className="w-3 h-3" />
              Guardar todos
            </button>
          </div>
        </div>

        {filas.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-10">
            No hay claves de ingreso de torneo activas.
          </p>
        ) : (
          <div className="rounded-xl border border-gray-100 overflow-hidden">
            <div className="overflow-x-auto max-h-64">
              <table className="w-full text-xs">
                <thead className="bg-gray-100 sticky top-0">
                  <tr className="text-gray-500 uppercase tracking-wider text-[9px]">
                    <th className="px-3 py-2 text-left font-black">Clave</th>
                    <th className="px-3 py-2 text-left font-black">Descripción</th>
                    <th className="px-3 py-2 text-left font-black w-36">Modo</th>
                    <th className="px-3 py-2 text-right font-black w-36">Valor</th>
                    {puedeEditar ? <th className="px-3 py-2 w-16" /> : null}
                  </tr>
                </thead>
                <tbody>
                  {filas.map((fila) => (
                    <tr
                      key={fila.claveIngresoId}
                      className={`border-t border-gray-100 cursor-pointer ${
                        claveSeleccionada === fila.claveIngresoId
                          ? 'bg-sky-50'
                          : 'bg-white'
                      }`}
                      onClick={() => seleccionarClave(fila)}
                    >
                      <td className="px-3 py-2 font-mono font-bold text-sky-900" onClick={(e) => e.stopPropagation()}>
                        {puedeEditar ? (
                          <input
                            value={fila.clave}
                            maxLength={10}
                            onChange={(e) =>
                              patchFilaDirecto(fila.claveIngresoId, { clave: e.target.value.toUpperCase() })
                            }
                            className="w-20 px-2 py-1 border border-gray-200 rounded-lg text-xs font-mono"
                          />
                        ) : (
                          fila.clave
                        )}
                      </td>
                      <td className="px-3 py-2 text-gray-700" onClick={(e) => e.stopPropagation()}>
                        {puedeEditar ? (
                          <input
                            value={fila.descripcion}
                            onChange={(e) =>
                              patchFilaDirecto(fila.claveIngresoId, { descripcion: e.target.value })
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
                            patchFilaDirecto(fila.claveIngresoId, {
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
                            patchFilaDirecto(fila.claveIngresoId, {
                              monto: e.target.value === '' ? 0 : Number(e.target.value),
                            })
                          }
                          className="w-full max-w-[120px] ml-auto block px-2 py-1 border border-gray-200 rounded-lg text-xs font-black text-right focus:outline-none focus:ring-1 focus:ring-sky-500"
                        />
                      </td>
                      {puedeEditar ? (
                        <td className="px-2 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            title="Desactivar concepto"
                            disabled={saving}
                            onClick={() => {
                              if (!window.confirm(`¿Desactivar «${fila.descripcion}»?`)) return;
                              setSaving(true);
                              void ApiService.deleteClaveDescuentoTorneo(fila.claveIngresoId)
                                .then(() => cargarMontos())
                                .then(() => showMsg(`Concepto ${fila.clave} eliminado.`, 'success'))
                                .catch((err: unknown) =>
                                  showMsg(err instanceof Error ? err.message : 'No se pudo eliminar.', 'error')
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
