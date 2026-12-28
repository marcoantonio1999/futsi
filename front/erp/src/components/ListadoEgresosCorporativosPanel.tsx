/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { RegistroFinanciero, User } from '../types';
import { ApiService } from '../api';
import { EgresosCorporativosResumenInforme } from '../api/egresosCorporativosMappers';
import { formatDia, formatMonto, getLocalTodayISO } from '../constants/pagos';
import { mesToDateRange } from '../api/mappers';
import { canCancelarPagos } from '../utils/permisos';
import CancelarPagoModal, { type CancelarPagoTarget } from './CancelarPagoModal';
import { BarChart3, Ban, Loader2 } from 'lucide-react';

interface ListadoEgresosCorporativosPanelProps {
  sedeImputacionId: string;
  vistaGlobal: boolean;
  sedeImputacionNombre: string;
  refreshKey?: number;
  showMsg?: (text: string, type: 'success' | 'error') => void;
  user?: User;
}

export default function ListadoEgresosCorporativosPanel({
  sedeImputacionId,
  vistaGlobal,
  sedeImputacionNombre,
  refreshKey = 0,
  showMsg,
  user,
}: ListadoEgresosCorporativosPanelProps) {
  const [mes, setMes] = useState(() => getLocalTodayISO().slice(0, 7));
  const [resumen, setResumen] = useState<EgresosCorporativosResumenInforme | null>(null);
  const [registros, setRegistros] = useState<RegistroFinanciero[]>([]);
  const [loadingResumen, setLoadingResumen] = useState(false);
  const [loadingLista, setLoadingLista] = useState(false);
  const [cancelarTarget, setCancelarTarget] = useState<CancelarPagoTarget | null>(null);

  const puedeCancelar = user ? canCancelarPagos(user) : false;

  const cargarResumen = useCallback(async () => {
    setLoadingResumen(true);
    try {
      const { fechaDesde, fechaHasta } = mesToDateRange(mes);
      const data = await ApiService.getEgresosCorporativosResumen(
        vistaGlobal
          ? { fechaDesde, fechaHasta }
          : { sedeId: sedeImputacionId, fechaDesde, fechaHasta }
      );
      setResumen(data);
    } catch {
      setResumen(null);
      showMsg?.('No se pudo cargar el resumen de egresos corporativos.', 'error');
    } finally {
      setLoadingResumen(false);
    }
  }, [mes, sedeImputacionId, vistaGlobal, showMsg]);

  const cargarLista = useCallback(async () => {
    setLoadingLista(true);
    try {
      const { fechaDesde, fechaHasta } = mesToDateRange(mes);
      const lista = await ApiService.getEgresosCorporativos(
        vistaGlobal ? undefined : sedeImputacionId,
        undefined,
        { fechaDesde, fechaHasta }
      );
      setRegistros(lista);
    } catch {
      setRegistros([]);
      showMsg?.('No se pudo cargar el listado.', 'error');
    } finally {
      setLoadingLista(false);
    }
  }, [mes, sedeImputacionId, vistaGlobal, showMsg]);

  useEffect(() => {
    if (!vistaGlobal && !sedeImputacionId) return;
    void cargarResumen();
    void cargarLista();
  }, [cargarResumen, cargarLista, vistaGlobal, sedeImputacionId, refreshKey]);

  const totales = resumen?.totales;
  const filasResumenSede = useMemo(
    () =>
      vistaGlobal
        ? (resumen?.sedes ?? [])
        : (resumen?.sedes.filter((s) => s.sedeId === sedeImputacionId) ?? []),
    [resumen, vistaGlobal, sedeImputacionId]
  );

  const totalMes = registros.reduce((s, r) => s + r.monto, 0);
  const colSpan = puedeCancelar ? 7 : 6;

  return (
    <div className="p-5 sm:p-6 space-y-4 bg-white">
      <div>
        <h4 className="text-sm font-black text-gray-800">Listado de egresos corporativos</h4>
        <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider mt-0.5">
          {vistaGlobal
            ? 'Todas las sedes'
            : `Imputación: ${sedeImputacionNombre}`}
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <label className="text-[9px] font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1">
            <BarChart3 className="w-3 h-3" /> Mes
          </label>
          <input
            type="month"
            value={mes}
            onChange={(e) => setMes(e.target.value)}
            className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs font-bold focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 flex-1 min-w-[200px]">
          <div className="rounded-xl border border-indigo-100 bg-white px-3 py-2">
            <p className="text-[9px] font-bold text-gray-400 uppercase">Total</p>
            <p className="text-sm font-black text-indigo-800">
              {loadingResumen ? '…' : formatMonto(totales?.total ?? 0)}
            </p>
          </div>
          <div className="rounded-xl border border-indigo-100 bg-white px-3 py-2">
            <p className="text-[9px] font-bold text-gray-400 uppercase">Transacciones</p>
            <p className="text-sm font-black text-gray-800">
              {loadingResumen ? '…' : (totales?.transacciones ?? 0)}
            </p>
          </div>
          <div className="rounded-xl border border-indigo-100 bg-white px-3 py-2 col-span-2 sm:col-span-1">
            <p className="text-[9px] font-bold text-gray-400 uppercase">Periodo</p>
            <p className="text-[10px] font-semibold text-gray-600">
              {resumen?.periodo.desde && resumen?.periodo.hasta
                ? `${resumen.periodo.desde} → ${resumen.periodo.hasta}`
                : '—'}
            </p>
          </div>
        </div>
      </div>

      {loadingResumen ? (
        <p className="text-xs text-gray-400 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Cargando resumen por sede…
        </p>
      ) : filasResumenSede.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-indigo-100">
          <table className="w-full text-[10px]">
            <thead className="bg-indigo-50 text-indigo-900">
              <tr className="uppercase tracking-wider">
                <th className="px-3 py-2 text-left">Sede</th>
                <th className="px-3 py-2 text-right">Total</th>
                <th className="px-3 py-2 text-right">Movs.</th>
              </tr>
            </thead>
            <tbody>
              {filasResumenSede.map((s, i) => (
                <tr key={s.sedeId} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                  <td className="px-3 py-2 font-bold text-gray-800">{s.sedeNombre}</td>
                  <td className="px-3 py-2 text-right font-black text-indigo-700">
                    {formatMonto(s.total)}
                  </td>
                  <td className="px-3 py-2 text-right text-gray-600">{s.transacciones}</td>
                </tr>
              ))}
              {vistaGlobal && totales && (
                <tr className="bg-indigo-100/60 font-black">
                  <td className="px-3 py-2">Total consolidado</td>
                  <td className="px-3 py-2 text-right">{formatMonto(totales.total)}</td>
                  <td className="px-3 py-2 text-right">{totales.transacciones}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {totales?.porClave && Object.keys(totales.porClave).length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(totales.porClave)
            .sort(([, a], [, b]) => Number(b) - Number(a))
            .map(([clave, monto]) => (
              <span
                key={clave}
                className="text-[9px] font-bold bg-white border border-indigo-100 rounded-full px-2 py-0.5"
              >
                <span className="font-mono text-indigo-700">{clave}</span>{' '}
                {formatMonto(Number(monto))}
              </span>
            ))}
        </div>
      )}

      <div className="rounded-xl border border-gray-100 overflow-hidden">
        <div className="px-4 py-2 bg-neutral-800 text-white text-[10px] font-black uppercase tracking-wider flex flex-wrap items-center justify-between gap-2">
          <span>Detalle del periodo — {mes}</span>
          <span className="text-indigo-200 font-bold">
            {loadingLista ? 'Cargando…' : `${registros.length} mov. · ${formatMonto(totalMes)}`}
          </span>
        </div>
        <div className="overflow-x-auto max-h-[28rem]">
          <table className="w-full text-[10px]">
            <thead className="bg-gray-100 sticky top-0">
              <tr className="text-gray-500 uppercase">
                <th className="px-2 py-1.5 text-left">Día</th>
                <th className="px-2 py-1.5 text-left">Clave</th>
                <th className="px-2 py-1.5 text-left">Sede</th>
                <th className="px-2 py-1.5 text-left">Concepto</th>
                <th className="px-2 py-1.5 text-left">Realizó</th>
                <th className="px-2 py-1.5 text-right">$</th>
                {puedeCancelar ? (
                  <th className="px-2 py-1.5 text-right">Acciones</th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {loadingLista ? (
                <tr>
                  <td colSpan={colSpan} className="py-8 text-center text-gray-400">
                    <Loader2 className="w-5 h-5 animate-spin inline" />
                  </td>
                </tr>
              ) : registros.length === 0 ? (
                <tr>
                  <td colSpan={colSpan} className="py-8 text-center text-gray-400">
                    Sin egresos en el periodo
                  </td>
                </tr>
              ) : (
                registros.map((r, i) => (
                  <tr key={r.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td className="px-2 py-1.5 font-mono">{formatDia(r.fecha)}</td>
                    <td className="px-2 py-1.5 font-mono font-bold">{r.clave || '—'}</td>
                    <td className="px-2 py-1.5 truncate max-w-[90px]">{r.nombre || '—'}</td>
                    <td className="px-2 py-1.5 truncate max-w-[120px]">{r.concepto}</td>
                    <td className="px-2 py-1.5 truncate max-w-[110px]" title={r.registradoPor}>
                      {r.registradoPor?.trim() || '—'}
                    </td>
                    <td className="px-2 py-1.5 text-right font-black text-indigo-700">
                      {formatMonto(r.monto)}
                    </td>
                    {puedeCancelar ? (
                      <td className="px-2 py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setCancelarTarget({
                              pagoId: r.id,
                              tipo: 'EGRESO',
                              monto: r.monto,
                              fecha: r.fecha,
                              concepto: r.concepto,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold text-red-700 bg-red-50 hover:bg-red-100 cursor-pointer"
                        >
                          <Ban className="w-3 h-3" />
                          Cancelar
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <CancelarPagoModal
        target={cancelarTarget}
        onClose={() => setCancelarTarget(null)}
        onCancelado={(mensaje) => {
          setCancelarTarget(null);
          void cargarResumen();
          void cargarLista();
          showMsg?.(mensaje || 'Egreso cancelado correctamente.', 'success');
        }}
        onError={(mensaje) => showMsg?.(mensaje, 'error')}
      />
    </div>
  );
}
