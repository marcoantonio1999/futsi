/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Resumen e historial de cancelaciones de pago (GET /pagos/cancelaciones).
 * Cobros multi-concepto se agrupan en un renglón con acordeón.
 */

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { ApiService } from '../api';
import {
  agruparCancelacionesHistorial,
  resumenCancelaciones,
  type CancelacionHistorialGrupo,
  type TipoPagoCancelable,
} from '../api/clavesCancelacionMappers';
import { formatMonto } from '../constants/pagos';
import {
  Ban,
  CalendarRange,
  ChevronDown,
  Loader2,
  RefreshCw,
  UserRound,
  ShieldCheck,
} from 'lucide-react';

interface CancelacionesPagosPanelProps {
  tipo: TipoPagoCancelable;
  refreshKey?: number;
  showMsg?: (text: string, type: 'success' | 'error') => void;
  /** Estilo de acento: academia (slate), curso/torneo (ámbar), renta (teal). */
  variante?: 'academia' | 'curso' | 'torneo' | 'renta' | 'egreso-academia' | 'egreso-torneo';
  sedeId?: string;
  /** Filtra egresos cancelados del módulo (academia / torneos / renta). */
  origenModulo?: 'ACADEMIA' | 'TORNEO' | 'CURSO_VERANO' | 'RENTA_CANCHA';
  /** Encabezado de la columna de referencia (pago / egreso). */
  columnaReferencia?: string;
}

function hoyIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function haceDiasIso(dias: number): string {
  const d = new Date();
  d.setDate(d.getDate() - dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatFechaHora(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-MX', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function cortoId(id: string): string {
  if (!id) return '—';
  return id.length > 8 ? `${id.slice(0, 8)}…` : id;
}

export default function CancelacionesPagosPanel({
  tipo,
  refreshKey = 0,
  showMsg,
  variante = 'academia',
  sedeId,
  origenModulo,
  columnaReferencia,
}: CancelacionesPagosPanelProps) {
  const [fechaDesde, setFechaDesde] = useState(() => haceDiasIso(30));
  const [fechaHasta, setFechaHasta] = useState(() => hoyIso());
  const [grupos, setGrupos] = useState<CancelacionHistorialGrupo[]>([]);
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);

  const accent =
    variante === 'renta'
      ? {
          ring: 'focus:ring-teal-500/20 focus:border-teal-500',
          btn: 'bg-teal-600 hover:bg-teal-700',
          chip: 'bg-teal-50 text-teal-800 border-teal-100',
          bar: 'bg-teal-600',
        }
      : variante === 'curso' || variante === 'torneo' || variante === 'egreso-torneo'
      ? {
          ring: 'focus:ring-amber-500/20 focus:border-amber-500',
          btn: 'bg-amber-600 hover:bg-amber-700',
          chip: 'bg-amber-50 text-amber-800 border-amber-100',
          bar: 'bg-amber-500',
        }
      : variante === 'egreso-academia'
        ? {
            ring: 'focus:ring-red-500/20 focus:border-red-500',
            btn: 'bg-red-700 hover:bg-red-800',
            chip: 'bg-red-50 text-red-800 border-red-100',
            bar: 'bg-red-600',
          }
        : {
          ring: 'focus:ring-blue-500/20 focus:border-blue-500',
          btn: 'bg-slate-900 hover:bg-slate-800',
          chip: 'bg-slate-50 text-slate-700 border-slate-200',
          bar: 'bg-slate-900',
        };

  const refLabel = columnaReferencia ?? (tipo === 'EGRESO' ? 'Egreso' : 'Pago');

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const lista = await ApiService.listCancelacionesPagos({
        tipo,
        origenModulo,
        sedeId,
        fechaDesde: fechaDesde || undefined,
        fechaHasta: fechaHasta || undefined,
        limit: 100,
      });
      setGrupos(agruparCancelacionesHistorial(lista));
      setAbiertos({});
    } catch (err) {
      setGrupos([]);
      const msg =
        err instanceof Error ? err.message : 'No se pudo cargar el historial de cancelaciones.';
      showMsg?.(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [tipo, origenModulo, sedeId, fechaDesde, fechaHasta, showMsg]);

  useEffect(() => {
    void cargar();
  }, [cargar, refreshKey]);

  const resumen = useMemo(() => resumenCancelaciones(grupos), [grupos]);

  const toggleGrupo = (id: string) => {
    setAbiertos((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end gap-3 justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Ban className="w-4 h-4 text-slate-600" />
            <h4 className="text-sm font-semibold text-slate-900">Cancelaciones realizadas</h4>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Auditoría de pagos anulados
            {tipo === 'ACADEMIA'
              ? ' de academia'
              : tipo === 'CURSO_VERANO'
                ? ' de curso de verano'
                : tipo === 'EGRESO'
                  ? origenModulo === 'TORNEO'
                    ? ' de torneos'
                    : origenModulo === 'CURSO_VERANO'
                      ? ' de curso de verano'
                      : ' de academia'
                  : ' de torneo'}
            .
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-0.5">
            <label className="text-[9px] uppercase font-medium text-slate-500 tracking-wider block">
              Desde
            </label>
            <div className="relative">
              <CalendarRange className="absolute left-2.5 top-2 w-3.5 h-3.5 text-slate-400" />
              <input
                type="date"
                value={fechaDesde}
                onChange={(e) => setFechaDesde(e.target.value)}
                className={`bg-white border border-slate-200 rounded-lg pl-8 pr-2 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 ${accent.ring}`}
              />
            </div>
          </div>
          <div className="space-y-0.5">
            <label className="text-[9px] uppercase font-medium text-slate-500 tracking-wider block">
              Hasta
            </label>
            <input
              type="date"
              value={fechaHasta}
              onChange={(e) => setFechaHasta(e.target.value)}
              className={`bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 ${accent.ring}`}
            />
          </div>
          <button
            type="button"
            onClick={() => void cargar()}
            disabled={loading}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white text-[11px] font-bold uppercase tracking-wider transition disabled:opacity-60 cursor-pointer ${accent.btn}`}
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Actualizar
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className={`rounded-xl border px-4 py-3 ${accent.chip}`}>
          <p className="text-[9px] uppercase font-medium tracking-wider opacity-80">Total</p>
          <p className="text-xl font-semibold mt-0.5">{resumen.total}</p>
          <p className="text-[10px] opacity-70">cancelaciones en el periodo</p>
        </div>
        <div className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-rose-900">
          <p className="text-[9px] uppercase font-medium tracking-wider opacity-80">Monto anulado</p>
          <p className="text-xl font-semibold mt-0.5">{formatMonto(resumen.montoTotal)}</p>
          <p className="text-[10px] opacity-70">suma de montos cancelados</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-800">
          <p className="text-[9px] uppercase font-medium tracking-wider text-slate-500">
            Descuentos asociados
          </p>
          <p className="text-xl font-semibold mt-0.5">{formatMonto(resumen.montoDescuentos)}</p>
          <p className="text-[10px] text-slate-500">montoDescuento del historial</p>
        </div>
      </div>

      <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className={`h-0.5 ${accent.bar}`} />
        {loading && grupos.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin" /> Cargando cancelaciones…
          </div>
        ) : grupos.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-400">
            No hay cancelaciones en el periodo seleccionado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-3 py-2.5 font-medium w-8" />
                  <th className="px-3 py-2.5 font-medium">Fecha</th>
                  <th className="px-3 py-2.5 font-medium">Folio</th>
                  <th className="px-3 py-2.5 font-medium">Monto</th>
                  <th className="px-3 py-2.5 font-medium">Desc.</th>
                  <th className="px-3 py-2.5 font-medium">Motivo</th>
                  <th className="px-3 py-2.5 font-medium">Canceló</th>
                  <th className="px-3 py-2.5 font-medium">Autorizó</th>
                  <th className="px-3 py-2.5 font-medium">{refLabel}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grupos.map((grupo) => {
                  const multi = grupo.conceptos.length > 1;
                  const abierto = Boolean(abiertos[grupo.id]);
                  const refId =
                    grupo.conceptos.length === 1
                      ? grupo.conceptos[0]!.movimientoId ?? grupo.conceptos[0]!.pagoId
                      : `${grupo.conceptos.length} conceptos`;

                  return (
                    <Fragment key={grupo.id}>
                      <tr
                        className={`hover:bg-slate-50/80 ${multi ? 'cursor-pointer' : ''}`}
                        onClick={multi ? () => toggleGrupo(grupo.id) : undefined}
                      >
                        <td className="px-2 py-2.5 text-slate-400">
                          {multi ? (
                            <ChevronDown
                              className={`w-4 h-4 transition-transform ${abierto ? 'rotate-180' : ''}`}
                            />
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">
                          {formatFechaHora(grupo.canceladoAt)}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[10px] text-slate-600 whitespace-nowrap">
                          {grupo.folio || '—'}
                          {multi ? (
                            <span className="ml-1.5 inline-flex items-center rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-slate-600">
                              {grupo.conceptos.length} conceptos
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-rose-700 whitespace-nowrap">
                          {formatMonto(grupo.monto)}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                          {grupo.montoDescuento > 0 ? formatMonto(grupo.montoDescuento) : '—'}
                        </td>
                        <td
                          className="px-3 py-2.5 text-slate-600 max-w-[180px] truncate"
                          title={grupo.motivo ?? ''}
                        >
                          {grupo.motivo || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">
                          <span className="inline-flex items-center gap-1">
                            <UserRound className="w-3 h-3 text-slate-400 shrink-0" />
                            <span
                              className="truncate max-w-[120px]"
                              title={grupo.canceladoPor?.email ?? ''}
                            >
                              {grupo.canceladoPor?.nombre || '—'}
                            </span>
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">
                          <span className="inline-flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3 text-slate-400 shrink-0" />
                            <span
                              className="truncate max-w-[120px]"
                              title={grupo.autorizadoPor?.email ?? ''}
                            >
                              {grupo.autorizadoPor?.nombre || '—'}
                            </span>
                          </span>
                        </td>
                        <td
                          className="px-3 py-2.5 font-mono text-[10px] text-slate-500"
                          title={
                            multi
                              ? grupo.conceptos.map((c) => c.pagoId).join(', ')
                              : refId
                          }
                        >
                          {multi ? `${grupo.conceptos.length} ítems` : cortoId(refId)}
                        </td>
                      </tr>
                      {multi && abierto
                        ? grupo.conceptos.map((concepto) => (
                            <tr
                              key={`${grupo.id}-${concepto.id}`}
                              className="bg-slate-50/70 text-[11px]"
                            >
                              <td className="px-2 py-2" />
                              <td className="px-3 py-2 text-slate-400 pl-6" colSpan={2}>
                                <span className="font-medium text-slate-700">
                                  {concepto.conceptoSnapshot || 'Concepto'}
                                </span>
                                {concepto.personaSnapshot ? (
                                  <span className="text-slate-400"> · {concepto.personaSnapshot}</span>
                                ) : null}
                                {concepto.folio ? (
                                  <span className="block font-mono text-[10px] text-slate-500 mt-0.5">
                                    {concepto.folio}
                                  </span>
                                ) : null}
                              </td>
                              <td className="px-3 py-2 font-semibold text-rose-600 whitespace-nowrap">
                                {formatMonto(concepto.monto)}
                              </td>
                              <td className="px-3 py-2 text-slate-500 whitespace-nowrap">
                                {concepto.montoDescuento > 0
                                  ? formatMonto(concepto.montoDescuento)
                                  : '—'}
                              </td>
                              <td className="px-3 py-2 text-slate-400" colSpan={3}>
                                —
                              </td>
                              <td
                                className="px-3 py-2 font-mono text-[10px] text-slate-400"
                                title={concepto.movimientoId ?? concepto.pagoId}
                              >
                                {cortoId(concepto.movimientoId ?? concepto.pagoId)}
                              </td>
                            </tr>
                          ))
                        : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
