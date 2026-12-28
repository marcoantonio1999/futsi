/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Zona Precargas (Club Naval): listado, suma, liquidación (% + pago club) y reporte.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ClipboardList,
  Download,
  Loader2,
  MapPin,
  Percent,
  Printer,
  Scale,
  Wallet,
} from 'lucide-react';
import { ApiService } from '../api';
import type { PagoPrecargaItem } from '../api/services/pagosAcademiaService';
import type { Sede, User } from '../types';
import { formatMonto } from '../constants/pagos';
import { labelMetodoPago } from '../utils/historialPagosDisplay';
import { sedePermitePrecargaPagos } from '../utils/sedePrecargaPagos';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import { escapeHtml } from '../utils/escapeHtml';
import { isSedeLocked, resolveInitialSedeId } from '../utils/roles';
import { exportarExcel } from '../utils/exportarExcel';
import PagosPrecargaPanel from './PagosPrecargaPanel';

interface PrecargasNavalPageProps {
  user: User;
}

const STORAGE_PREFIX = 'filial_betis_precargas_liq_';

type LiquidacionLocal = {
  porcentajeClub: number;
  montoPagadoClub: number;
};

function loadLiquidacion(sedeId: string): LiquidacionLocal {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${sedeId}`);
    if (!raw) return { porcentajeClub: 100, montoPagadoClub: 0 };
    const o = JSON.parse(raw) as Partial<LiquidacionLocal>;
    return {
      porcentajeClub:
        typeof o.porcentajeClub === 'number' && Number.isFinite(o.porcentajeClub)
          ? Math.min(100, Math.max(0, o.porcentajeClub))
          : 100,
      montoPagadoClub:
        typeof o.montoPagadoClub === 'number' && Number.isFinite(o.montoPagadoClub)
          ? Math.max(0, o.montoPagadoClub)
          : 0,
    };
  } catch {
    return { porcentajeClub: 100, montoPagadoClub: 0 };
  }
}

function saveLiquidacion(sedeId: string, data: LiquidacionLocal) {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${sedeId}`, JSON.stringify(data));
  } catch {
    /* ignore */
  }
}

function fechaCorta(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  return d.toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function redondear2(n: number): number {
  return Math.round(n * 100) / 100;
}

export default function PrecargasNavalPage({ user }: PrecargasNavalPageProps) {
  const sedeLocked = isSedeLocked(user);
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [sedeId, setSedeId] = useState('');
  const [items, setItems] = useState<PagoPrecargaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [porcentajeClub, setPorcentajeClub] = useState(100);
  const [montoPagadoClub, setMontoPagadoClub] = useState(0);

  const showMsg = useCallback((text: string, type: 'success' | 'error') => {
    setMsg({ text, type });
    window.setTimeout(() => setMsg(null), 4500);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const list = await cargarSedesOperativas(user);
        if (cancelled) return;
        const naval = list.filter((s) => sedePermitePrecargaPagos(s.nombre));
        setSedes(naval.length > 0 ? naval : list);
        const initial = resolveInitialSedeId(user, naval.length > 0 ? naval : list);
        setSedeId(initial);
      } catch {
        if (!cancelled) showMsg('No se pudieron cargar sedes.', 'error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, showMsg]);

  useEffect(() => {
    if (!sedeId) return;
    const liq = loadLiquidacion(sedeId);
    setPorcentajeClub(liq.porcentajeClub);
    setMontoPagadoClub(liq.montoPagadoClub);
  }, [sedeId]);

  useEffect(() => {
    if (!sedeId) return;
    saveLiquidacion(sedeId, { porcentajeClub, montoPagadoClub });
  }, [sedeId, porcentajeClub, montoPagadoClub]);

  const cargarTotales = useCallback(async () => {
    if (!sedeId) return;
    setLoading(true);
    try {
      const lista = await ApiService.listarPagosPrecarga({ sedeId, estado: 'TODOS' });
      setItems(lista);
    } catch (err: unknown) {
      setItems([]);
      showMsg(err instanceof Error ? err.message : 'No se pudieron cargar precargas.', 'error');
    } finally {
      setLoading(false);
    }
  }, [sedeId, showMsg]);

  useEffect(() => {
    void cargarTotales();
  }, [cargarTotales, refreshKey]);

  const sedeNombre = sedes.find((s) => s.id === sedeId)?.nombre || '—';
  const esNaval = sedePermitePrecargaPagos(sedeNombre);

  const vigentes = useMemo(
    () => items.filter((i) => i.estado === 'PENDIENTE' || i.estado === 'CONFIRMADO'),
    [items]
  );

  const totales = useMemo(() => {
    let bruto = 0;
    let descuentos = 0;
    let pendientes = 0;
    let confirmados = 0;
    let cancelados = 0;
    let montoPendiente = 0;
    let montoConfirmado = 0;
    for (const i of items) {
      const m = Number(i.monto) || 0;
      const d = Number(i.montoDescuento) || 0;
      if (i.estado === 'CANCELADO') {
        cancelados += 1;
        continue;
      }
      bruto += m;
      descuentos += d;
      if (i.estado === 'PENDIENTE') {
        pendientes += 1;
        montoPendiente += m;
      } else if (i.estado === 'CONFIRMADO') {
        confirmados += 1;
        montoConfirmado += m;
      }
    }
    return {
      bruto: redondear2(bruto),
      descuentos: redondear2(descuentos),
      neto: redondear2(bruto),
      pendientes,
      confirmados,
      cancelados,
      montoPendiente: redondear2(montoPendiente),
      montoConfirmado: redondear2(montoConfirmado),
      cantidadVigente: pendientes + confirmados,
    };
  }, [items]);

  const correspondienteClub = useMemo(
    () => redondear2((totales.bruto * porcentajeClub) / 100),
    [totales.bruto, porcentajeClub]
  );

  const diferencia = useMemo(
    () => redondear2(correspondienteClub - montoPagadoClub),
    [correspondienteClub, montoPagadoClub]
  );

  const exportarReporte = () => {
    const filas = vigentes.map((i) => [
      fechaCorta(i.fechaPago),
      i.alumnoNombre || '—',
      i.numeroCliente || '—',
      i.concepto,
      i.mesAplicado || '—',
      labelMetodoPago(i.metodoPago as 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA'),
      i.monto,
      i.montoDescuento,
      i.estado,
      i.registradoPor.nombre || '—',
    ]);
    exportarExcel({
      nombreArchivo: `precargas-naval-${sedeNombre.replace(/\s+/g, '-').toLowerCase()}`,
      nombreHoja: 'Precargas',
      encabezados: [
        'Fecha pago',
        'Alumno',
        'Cliente',
        'Concepto',
        'Mes',
        'Método',
        'Monto',
        'Descuento',
        'Estado',
        'Precargó',
      ],
      filas,
      lineasPrevias: [
        ['Reporte de precargas · Club Naval'],
        ['Sede', sedeNombre],
        ['Generado', new Date().toLocaleString('es-MX')],
        [],
        ['Total precargas (vigentes)', totales.bruto],
        ['Cantidad', totales.cantidadVigente],
        ['Pendientes', totales.pendientes, totales.montoPendiente],
        ['Confirmados', totales.confirmados, totales.montoConfirmado],
        ['% correspondiente al club', `${porcentajeClub}%`],
        ['Monto correspondiente', correspondienteClub],
        ['Pagado por el club', montoPagadoClub],
        ['Diferencia (correspondiente − pagado)', diferencia],
      ],
      lineasFinales: [
        [],
        ['Total monto', totales.bruto],
        ['Total descuentos', totales.descuentos],
      ],
    });
    showMsg('Reporte Excel descargado.', 'success');
  };

  const imprimirReporte = () => {
    const win = window.open('', '_blank', 'noopener,noreferrer');
    if (!win) {
      showMsg('Permite ventanas emergentes para imprimir el reporte.', 'error');
      return;
    }
    const filas = vigentes
      .map(
        (i) => `<tr>
          <td>${escapeHtml(fechaCorta(i.fechaPago))}</td>
          <td>${escapeHtml(i.alumnoNombre || '—')}</td>
          <td>${escapeHtml(i.concepto)}</td>
          <td>${escapeHtml(i.estado)}</td>
          <td style="text-align:right">${escapeHtml(formatMonto(i.monto))}</td>
        </tr>`
      )
      .join('');
    win.document.write(`<!doctype html><html><head><title>Precargas ${escapeHtml(sedeNombre)}</title>
      <style>
        body{font-family:system-ui,sans-serif;padding:24px;color:#111}
        h1{font-size:18px;margin:0 0 4px}
        .meta{font-size:12px;color:#555;margin-bottom:16px}
        .cards{display:flex;flex-wrap:wrap;gap:12px;margin:12px 0 20px}
        .cards div{border:1px solid #ddd;border-radius:8px;padding:10px 14px;min-width:140px}
        .cards strong{display:block;font-size:10px;text-transform:uppercase;color:#666}
        table{width:100%;border-collapse:collapse;font-size:11px}
        th,td{border-bottom:1px solid #eee;padding:6px 4px;text-align:left}
        th{font-size:10px;text-transform:uppercase;color:#666}
        @media print{button{display:none}}
      </style></head><body>
      <h1>Precargas · ${escapeHtml(sedeNombre)}</h1>
      <p class="meta">Generado ${new Date().toLocaleString('es-MX')}</p>
      <div class="cards">
        <div><strong>Total precargas</strong>${formatMonto(totales.bruto)}</div>
        <div><strong>% club</strong>${porcentajeClub}%</div>
        <div><strong>Correspondiente</strong>${formatMonto(correspondienteClub)}</div>
        <div><strong>Pagado club</strong>${formatMonto(montoPagadoClub)}</div>
        <div><strong>Diferencia</strong>${formatMonto(diferencia)}</div>
      </div>
      <table>
        <thead><tr><th>Fecha</th><th>Alumno</th><th>Concepto</th><th>Estado</th><th>Monto</th></tr></thead>
        <tbody>${filas || '<tr><td colspan="5">Sin precargas vigentes.</td></tr>'}</tbody>
      </table>
      <script>window.onload=function(){window.print()}<\/script>
      </body></html>`);
    win.document.close();
  };

  return (
    <div className="w-full mx-auto p-1.5 sm:p-4 space-y-4">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden border border-gray-100 text-neutral-800">
        <div className="bg-sky-900 text-white px-5 py-4 sm:px-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-black flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-sky-200" />
              Precargas · Club Naval
            </h1>
            <p className="text-[11px] text-sky-100/90 mt-0.5">
              Zona aparte de Pagos: suma, liquidación y reportes de precargas.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={exportarReporte}
              disabled={loading || !esNaval}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" /> Excel
            </button>
            <button
              type="button"
              onClick={imprimirReporte}
              disabled={loading || !esNaval}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              <Printer className="w-3.5 h-3.5" /> Imprimir
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-4 border-b border-slate-100">
          <label className="block max-w-sm text-[10px] uppercase font-medium text-slate-500 tracking-wider">
            Sede
            <div className="relative mt-1">
              <MapPin className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
              <select
                value={sedeId}
                onChange={(e) => setSedeId(e.target.value)}
                disabled={sedeLocked || sedes.length <= 1}
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-sm bg-white disabled:bg-slate-50"
              >
                {sedes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </div>
          </label>

          {msg ? (
            <div
              className={`rounded-lg px-3 py-2 text-xs font-medium ${
                msg.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-100'
                  : 'bg-red-50 text-red-700 border border-red-100'
              }`}
            >
              {msg.text}
            </div>
          ) : null}

          {!esNaval ? (
            <p className="text-sm text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3">
              Esta sede no usa el flujo de precargas Naval. Elige Club Naval u otra sede habilitada.
            </p>
          ) : loading && items.length === 0 ? (
            <div className="flex items-center gap-2 text-slate-500 text-sm py-6">
              <Loader2 className="w-4 h-4 animate-spin" /> Cargando totales…
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl bg-sky-50 border border-sky-200 p-3">
                  <p className="text-[9px] font-bold text-sky-700 uppercase">Total precargas</p>
                  <p className="text-lg font-black text-sky-900">{formatMonto(totales.bruto)}</p>
                  <p className="text-[10px] text-sky-700/80 mt-0.5">
                    {totales.cantidadVigente} vigentes · {totales.cancelados} canceladas
                  </p>
                </div>
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
                  <p className="text-[9px] font-bold text-amber-700 uppercase">Pendientes</p>
                  <p className="text-lg font-black text-amber-900">
                    {formatMonto(totales.montoPendiente)}
                  </p>
                  <p className="text-[10px] text-amber-800/80 mt-0.5">{totales.pendientes} fichas</p>
                </div>
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                  <p className="text-[9px] font-bold text-emerald-700 uppercase">Confirmados</p>
                  <p className="text-lg font-black text-emerald-900">
                    {formatMonto(totales.montoConfirmado)}
                  </p>
                  <p className="text-[10px] text-emerald-800/80 mt-0.5">{totales.confirmados} fichas</p>
                </div>
                <div className="rounded-xl bg-violet-50 border border-violet-200 p-3">
                  <p className="text-[9px] font-bold text-violet-700 uppercase">Descuentos</p>
                  <p className="text-lg font-black text-violet-900">
                    {formatMonto(totales.descuentos)}
                  </p>
                  <p className="text-[10px] text-violet-800/80 mt-0.5">En vigentes</p>
                </div>
              </div>

              <div className="rounded-2xl border-2 border-sky-200 bg-sky-50/50 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Scale className="w-4 h-4 text-sky-800" />
                  <h2 className="text-sm font-black text-sky-950 uppercase tracking-wide">
                    Liquidación con el club
                  </h2>
                </div>
                <p className="text-[11px] text-sky-900/80">
                  Define el % que le corresponde al club sobre el total de precargas, registra
                  cuánto pagó y revisa la diferencia.
                </p>
                <div className="grid sm:grid-cols-3 gap-3">
                  <label className="text-[10px] font-bold text-sky-800 uppercase">
                    % correspondiente al club
                    <div className="relative mt-1">
                      <Percent className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-sky-500" />
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.01}
                        value={porcentajeClub}
                        onChange={(e) =>
                          setPorcentajeClub(
                            Math.min(100, Math.max(0, Number(e.target.value) || 0))
                          )
                        }
                        className="w-full pl-8 pr-3 py-2 rounded-xl border border-sky-200 bg-white text-sm font-bold"
                      />
                    </div>
                  </label>
                  <label className="text-[10px] font-bold text-sky-800 uppercase">
                    Pagado por el club
                    <div className="relative mt-1">
                      <Wallet className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-sky-500" />
                      <input
                        type="number"
                        min={0}
                        step={0.01}
                        value={montoPagadoClub || ''}
                        onChange={(e) =>
                          setMontoPagadoClub(Math.max(0, Number(e.target.value) || 0))
                        }
                        placeholder="0.00"
                        className="w-full pl-8 pr-3 py-2 rounded-xl border border-sky-200 bg-white text-sm font-bold"
                      />
                    </div>
                  </label>
                  <div className="rounded-xl bg-white border border-sky-200 p-3">
                    <p className="text-[9px] font-bold text-sky-700 uppercase">Correspondiente</p>
                    <p className="text-base font-black text-sky-950">
                      {formatMonto(correspondienteClub)}
                    </p>
                    <p
                      className={`text-[11px] font-bold mt-1 ${
                        Math.abs(diferencia) < 0.01
                          ? 'text-emerald-700'
                          : diferencia > 0
                            ? 'text-amber-800'
                            : 'text-rose-700'
                      }`}
                    >
                      Diferencia: {diferencia > 0 ? '+' : ''}
                      {formatMonto(diferencia)}
                      <span className="font-normal text-sky-800/70">
                        {' '}
                        (correspondiente − pagado)
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {esNaval && sedeId ? (
          <div className="p-4 sm:p-6">
            <PagosPrecargaPanel
              sedeId={sedeId}
              sedeNombre={sedeNombre}
              showMsg={showMsg}
              refreshKey={refreshKey}
              onCambio={() => setRefreshKey((k) => k + 1)}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
