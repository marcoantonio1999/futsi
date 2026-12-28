/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Gerencia → Ventas → Estado de resultados esperados.
 * Proyecta la utilidad esperada combinando los inputs (ingresos) con los
 * outputs (egresos). Permite agregar más inputs/outputs y recalcular.
 * GET /estado-resultados-esperados
 */

import { useState, useEffect, useCallback, Fragment } from 'react';
import { ApiService } from '../api';
import { Sede } from '../types';
import {
  EstadoResultadosEsperados,
  TODAS_SEDES_ESPERADOS,
  agregarEstadosEsperados,
} from '../api/estadoResultadosEsperadosMappers';
import { formatMonto } from '../constants/pagos';
import {
  RefreshCw,
  Plus,
  TrendingUp,
  TrendingDown,
  Wallet,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';

interface EstadoSede {
  sede: Sede;
  data: EstadoResultadosEsperados;
}

interface EstadoResultadosEsperadosPanelProps {
  sedeId?: string;
  /** Sedes visibles para el usuario; habilita el selector y "Todas las sedes". */
  sedes?: Sede[];
  /** Si la sede está bloqueada (rol de sede fija) se oculta el selector. */
  sedeBloqueada?: boolean;
  /** Si es false, no se dispara la carga (mientras se resuelve la sede). */
  cargarHabilitado?: boolean;
}

export default function EstadoResultadosEsperadosPanel({
  sedeId,
  sedes = [],
  sedeBloqueada = false,
  cargarHabilitado = true,
}: EstadoResultadosEsperadosPanelProps) {
  const [data, setData] = useState<EstadoResultadosEsperados | null>(null);
  const [estadosPorSede, setEstadosPorSede] = useState<EstadoSede[]>([]);
  const [expandedSede, setExpandedSede] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [scope, setScope] = useState(sedeId ?? '');

  const [ingDescripcion, setIngDescripcion] = useState('');
  const [ingValor, setIngValor] = useState('');
  const [egrDescripcion, setEgrDescripcion] = useState('');
  const [egrValor, setEgrValor] = useState('');

  // Sincroniza el scope con la sede que resuelve la página (carga inicial).
  useEffect(() => {
    if (sedeId && scope !== TODAS_SEDES_ESPERADOS && !scope) {
      setScope(sedeId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sedeId]);

  const esTodas = scope === TODAS_SEDES_ESPERADOS;
  const sedeActiva = esTodas ? undefined : scope || sedeId || undefined;

  const showMsg = useCallback((text: string, type: 'success' | 'error') => {
    setMsg({ text, type });
    setTimeout(() => setMsg(null), 4500);
  }, []);

  const calcular = useCallback(async () => {
    if (!cargarHabilitado) return;
    setLoading(true);
    try {
      if (scope === TODAS_SEDES_ESPERADOS) {
        const estados = await Promise.all(
          sedes.map(async (s) => ({
            sede: s,
            data: await ApiService.getEstadoResultadosEsperados(s.id),
          }))
        );
        setEstadosPorSede(estados);
        setData(agregarEstadosEsperados(estados.map((e) => e.data)));
      } else {
        const res = await ApiService.getEstadoResultadosEsperados(scope || sedeId || undefined);
        setEstadosPorSede([]);
        setData(res);
      }
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo calcular el estado esperado.', 'error');
      setData(null);
      setEstadosPorSede([]);
    } finally {
      setLoading(false);
    }
  }, [showMsg, scope, sedeId, sedes, cargarHabilitado]);

  useEffect(() => {
    void calcular();
  }, [calcular]);

  const agregarIngreso = async (targetSedeId?: string) => {
    const descripcion = ingDescripcion.trim();
    if (!descripcion) {
      showMsg('La descripción del ingreso es obligatoria.', 'error');
      return;
    }
    const target = targetSedeId ?? sedeActiva;
    if (esTodas && !targetSedeId) {
      showMsg('Selecciona una sede específica para agregar inputs.', 'error');
      return;
    }
    setSaving(true);
    try {
      await ApiService.createInput({
        descripcion,
        valor: ingValor === '' ? 0 : Number(ingValor),
        sedeId: target,
      });
      setIngDescripcion('');
      setIngValor('');
      showMsg('Input agregado. Recalculando…', 'success');
      await calcular();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo agregar el input.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const agregarEgreso = async (targetSedeId?: string) => {
    const descripcion = egrDescripcion.trim();
    if (!descripcion) {
      showMsg('La descripción del egreso es obligatoria.', 'error');
      return;
    }
    const target = targetSedeId ?? sedeActiva;
    if (esTodas && !targetSedeId) {
      showMsg('Selecciona una sede específica para agregar outputs.', 'error');
      return;
    }
    setSaving(true);
    try {
      await ApiService.createOutput({
        descripcion,
        valor: egrValor === '' ? 0 : Number(egrValor),
        sedeId: target,
      });
      setEgrDescripcion('');
      setEgrValor('');
      showMsg('Output agregado. Recalculando…', 'success');
      await calcular();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo agregar el output.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const utilidad = data?.utilidadEsperada ?? 0;
  const utilidadPositiva = utilidad >= 0;

  const renderIngresosEgresos = (d: EstadoResultadosEsperados, targetSedeId?: string) => (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* INGRESOS */}
      <div className="rounded-2xl border border-gray-100 overflow-hidden">
        <div className="px-4 py-2.5 bg-emerald-700 text-white flex items-center gap-2">
          <TrendingUp className="w-4 h-4" />
          <span className="text-[11px] font-black uppercase tracking-wider">Ingresos (inputs)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-100">
              <tr className="text-[9px] uppercase text-gray-500 tracking-wider">
                <th className="px-3 py-2 text-left font-black">Concepto</th>
                <th className="px-3 py-2 text-right font-black">Cant.</th>
                <th className="px-3 py-2 text-right font-black">Ticket</th>
                <th className="px-3 py-2 text-right font-black">Total</th>
              </tr>
            </thead>
            <tbody>
              {d.ingresos.lineas.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-gray-400">
                    Sin ingresos configurados.
                  </td>
                </tr>
              ) : (
                d.ingresos.lineas.map((l, idx) => (
                  <tr key={`${l.concepto}-${idx}`} className="border-t border-gray-50">
                    <td className="px-3 py-1.5 font-semibold text-gray-800">{l.concepto}</td>
                    <td className="px-3 py-1.5 text-right font-mono text-gray-500">
                      {l.cantidad != null ? l.cantidad : '—'}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono text-gray-500">
                      {l.ticketPromedio != null ? formatMonto(l.ticketPromedio) : '—'}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold text-gray-800">
                      {formatMonto(l.total)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-emerald-200 bg-emerald-50/60">
                <td colSpan={3} className="px-3 py-2 font-black uppercase text-[10px] text-emerald-900">
                  Total ingresos
                </td>
                <td className="px-3 py-2 text-right font-mono font-black text-emerald-900">
                  {formatMonto(d.ingresos.total)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="p-3 bg-emerald-50/40 border-t border-emerald-100 flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={ingDescripcion}
            onChange={(e) => setIngDescripcion(e.target.value)}
            placeholder="Nuevo ingreso (input)"
            maxLength={255}
            className="flex-1 px-3 py-2 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-400"
          />
          <input
            type="number"
            min={0}
            value={ingValor}
            onChange={(e) => setIngValor(e.target.value)}
            placeholder="Valor"
            className="w-full sm:w-32 px-3 py-2 rounded-xl border border-gray-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-emerald-400"
          />
          <button
            type="button"
            disabled={saving || !ingDescripcion.trim()}
            onClick={() => agregarIngreso(targetSedeId)}
            className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-[11px] font-black cursor-pointer flex items-center justify-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Agregar
          </button>
        </div>
      </div>

      {/* EGRESOS */}
      <div className="rounded-2xl border border-gray-100 overflow-hidden">
        <div className="px-4 py-2.5 bg-rose-700 text-white flex items-center gap-2">
          <TrendingDown className="w-4 h-4" />
          <span className="text-[11px] font-black uppercase tracking-wider">Egresos (outputs)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-100">
              <tr className="text-[9px] uppercase text-gray-500 tracking-wider">
                <th className="px-3 py-2 text-left font-black">Descripción</th>
                <th className="px-3 py-2 text-right font-black">Valor</th>
              </tr>
            </thead>
            <tbody>
              {d.egresos.lineas.length === 0 ? (
                <tr>
                  <td colSpan={2} className="py-6 text-center text-gray-400">
                    Sin egresos configurados.
                  </td>
                </tr>
              ) : (
                d.egresos.lineas.map((l, idx) => (
                  <tr key={l.id ?? `${l.descripcion}-${idx}`} className="border-t border-gray-50">
                    <td className="px-3 py-1.5 font-semibold text-gray-800">{l.descripcion}</td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold text-gray-800">
                      {formatMonto(l.valor)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-rose-200 bg-rose-50/60">
                <td className="px-3 py-2 font-black uppercase text-[10px] text-rose-900">
                  Total egresos
                </td>
                <td className="px-3 py-2 text-right font-mono font-black text-rose-900">
                  {formatMonto(d.egresos.total)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="p-3 bg-rose-50/40 border-t border-rose-100 flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={egrDescripcion}
            onChange={(e) => setEgrDescripcion(e.target.value)}
            placeholder="Nuevo egreso (output)"
            maxLength={255}
            className="flex-1 px-3 py-2 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-400"
          />
          <input
            type="number"
            min={0}
            value={egrValor}
            onChange={(e) => setEgrValor(e.target.value)}
            placeholder="Valor"
            className="w-full sm:w-32 px-3 py-2 rounded-xl border border-gray-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-rose-400"
          />
          <button
            type="button"
            disabled={saving || !egrDescripcion.trim()}
            onClick={() => agregarEgreso(targetSedeId)}
            className="px-3 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-xl text-[11px] font-black cursor-pointer flex items-center justify-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Agregar
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wallet className="w-5 h-5 text-indigo-600" />
          <div>
            <h3 className="text-sm font-black text-gray-800 uppercase tracking-wide">
              Estado de resultados esperados
            </h3>
            <p className="text-[11px] text-gray-500">
              Utilidad proyectada: ingresos (inputs) menos egresos (outputs).
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!sedeBloqueada && sedes.length > 0 && (
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              className="bg-white border border-indigo-200 rounded-lg px-3 py-1.5 text-xs font-bold text-gray-800 cursor-pointer max-w-[220px]"
            >
              <option value={TODAS_SEDES_ESPERADOS}>Todas las sedes</option>
              {sedes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={calcular}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Recalcular
          </button>
        </div>
      </div>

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

      {loading && !data ? (
        <div className="flex flex-col items-center justify-center py-20 text-gray-400">
          <Loader2 className="w-8 h-8 animate-spin" />
          <p className="text-xs font-bold mt-3">Calculando estado esperado…</p>
        </div>
      ) : !data ? (
        <div className="p-12 text-center text-sm text-gray-500">No se pudo cargar la proyección.</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4">
              <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5" /> Ingresos esperados
              </p>
              <p className="text-xl font-black text-emerald-800 mt-1 font-mono">
                {formatMonto(data.ingresos.total)}
              </p>
            </div>
            <div className="rounded-2xl border border-rose-100 bg-rose-50/50 p-4">
              <p className="text-[10px] font-black uppercase tracking-wider text-rose-700 flex items-center gap-1.5">
                <TrendingDown className="w-3.5 h-3.5" /> Egresos esperados
              </p>
              <p className="text-xl font-black text-rose-800 mt-1 font-mono">
                {formatMonto(data.egresos.total)}
              </p>
            </div>
            <div
              className={`rounded-2xl border p-4 ${
                utilidadPositiva
                  ? 'border-indigo-100 bg-indigo-50/60'
                  : 'border-amber-200 bg-amber-50/60'
              }`}
            >
              <p
                className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 ${
                  utilidadPositiva ? 'text-indigo-700' : 'text-amber-700'
                }`}
              >
                <Wallet className="w-3.5 h-3.5" /> Utilidad esperada
              </p>
              <p
                className={`text-xl font-black mt-1 font-mono ${
                  utilidadPositiva ? 'text-indigo-800' : 'text-amber-800'
                }`}
              >
                {formatMonto(utilidad)}
              </p>
              {data.margenUtilidad != null && (
                <p className="text-[11px] font-bold text-gray-500 mt-0.5">
                  Margen: {data.margenUtilidad}%
                </p>
              )}
            </div>
          </div>

          {esTodas ? (
            <div className="rounded-2xl border border-gray-100 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-indigo-700 text-white">
                    <tr className="text-[9px] uppercase tracking-wider">
                      <th className="px-3 py-2.5 text-left font-black">Sede</th>
                      <th className="px-3 py-2.5 text-right font-black">Ingresos (inputs)</th>
                      <th className="px-3 py-2.5 text-right font-black">Egresos (outputs)</th>
                      <th className="px-3 py-2.5 text-right font-black">Utilidad esperada</th>
                      <th className="px-3 py-2.5 text-center font-black">Detalle</th>
                    </tr>
                  </thead>
                  <tbody>
                    {estadosPorSede.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-sm text-gray-400">
                          No hay sedes para mostrar.
                        </td>
                      </tr>
                    ) : (
                      estadosPorSede.map(({ sede, data: d }) => {
                        const abierto = expandedSede === sede.id;
                        const util = d.utilidadEsperada;
                        return (
                          <Fragment key={sede.id}>
                            <tr
                              className="border-t border-gray-100 hover:bg-indigo-50/40 cursor-pointer"
                              onClick={() => setExpandedSede(abierto ? '' : sede.id)}
                            >
                              <td className="px-3 py-2.5 font-bold text-gray-800">{sede.nombre}</td>
                              <td className="px-3 py-2.5 text-right font-mono text-emerald-700 font-bold">
                                {formatMonto(d.ingresos.total)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono text-rose-700 font-bold">
                                {formatMonto(d.egresos.total)}
                              </td>
                              <td
                                className={`px-3 py-2.5 text-right font-mono font-black ${
                                  util >= 0 ? 'text-indigo-800' : 'text-amber-700'
                                }`}
                              >
                                {formatMonto(util)}
                              </td>
                              <td className="px-3 py-2.5 text-center text-gray-400">
                                {abierto ? (
                                  <ChevronDown className="w-4 h-4 inline" />
                                ) : (
                                  <ChevronRight className="w-4 h-4 inline" />
                                )}
                              </td>
                            </tr>
                            {abierto && (
                              <tr className="bg-gray-50/60">
                                <td colSpan={5} className="px-3 py-3">
                                  {renderIngresosEgresos(d, sede.id)}
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-indigo-200 bg-indigo-50/70 font-black text-indigo-900">
                      <td className="px-3 py-2.5 uppercase text-[10px]">Total filial</td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        {formatMonto(data.ingresos.total)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        {formatMonto(data.egresos.total)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">{formatMonto(utilidad)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ) : (
            renderIngresosEgresos(data, sedeActiva)
          )}

          <p className="text-[10px] text-gray-400">
            {esTodas
              ? 'Desglose por sede: ingresos y egresos. Abre una sede para ver el detalle y agregar inputs u outputs en esa sede.'
              : 'Los inputs y outputs se administran también en sus pestañas. Aquí puedes añadirlos rápido y la proyección se recalcula automáticamente.'}
          </p>
        </>
      )}
    </div>
  );
}
