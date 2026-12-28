/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Corte diario de cobros y egresos (academia / curso de verano).
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { ApiService } from '../api';
import type { CorteDiarioInforme, ModuloCorteDiario, OrigenCorteDiario } from '../api/cajaMappers';
import { formatMonto, getLocalTodayISO } from '../constants/pagos';
import { formatFechaPago } from '../utils/historialPagosDisplay';
import { exportarExcel } from '../utils/exportarExcel';
import { escapeHtml } from '../utils/escapeHtml';
import {
  Calendar,
  RefreshCw,
  AlertCircle,
  Banknote,
  CreditCard,
  ArrowLeftRight,
  FileSpreadsheet,
  Printer,
  Receipt,
  TrendingDown,
  Scale,
  Users,
} from 'lucide-react';

interface CorteDiarioPanelProps {
  sedeId: string;
  sedeNombre?: string;
  /** Compat paneles embebidos (un solo origen). */
  origen?: OrigenCorteDiario;
  /** Filtro multi-módulo (prioriza sobre origen). */
  modulos?: ModuloCorteDiario[];
  /** Si false, oculta el selector de fecha interno (lo controla la página padre). */
  mostrarFecha?: boolean;
  /** Modo día único (compat). */
  fechaExterna?: string;
  onFechaChange?: (fecha: string) => void;
  /** Modo rango (prioriza sobre fecha única). */
  fechaDesdeExterna?: string;
  fechaHastaExterna?: string;
  onRangoChange?: (desde: string, hasta: string) => void;
  refreshKey?: number;
  showMsg?: (text: string, type: 'success' | 'error') => void;
}

function etiquetaPeriodoCorte(informe: CorteDiarioInforme): string {
  const desde = informe.fechaDesde || informe.fecha;
  const hasta = informe.fechaHasta || informe.fecha;
  if (desde === hasta) return formatFechaPago(desde);
  return `${formatFechaPago(desde)} — ${formatFechaPago(hasta)}`;
}

function labelOrigen(o: OrigenCorteDiario | string, modulos?: ModuloCorteDiario[]): string {
  if (modulos?.length) {
    const labels = modulos.map((m) =>
      m === 'ACADEMIA'
        ? 'Academia'
        : m === 'TORNEO'
          ? 'Torneos'
          : m === 'RENTA_CANCHA'
            ? 'Renta de canchas'
            : 'Curso de verano'
    );
    return labels.join(' + ');
  }
  if (o === 'ACADEMIA') return 'Academia';
  if (o === 'CURSO_VERANO') return 'Curso de verano';
  if (o === 'TORNEO') return 'Torneos';
  if (o === 'RENTA_CANCHA') return 'Renta de canchas';
  return 'Academia + curso de verano';
}

function labelOrigenLinea(o: string): string {
  if (o === 'ACADEMIA') return 'Academia';
  if (o === 'CURSO_VERANO') return 'Curso verano';
  if (o === 'TORNEO') return 'Torneo';
  if (o === 'RENTA_CANCHA') return 'Renta cancha';
  return 'Otro';
}

function labelTipoLinea(tipo: string): string {
  if (tipo === 'EGRESO') return 'Egreso';
  if (tipo === 'CANCELACION_INGRESO') return 'Cancel. ingreso';
  if (tipo === 'CANCELACION_EGRESO') return 'Cancel. egreso';
  return 'Ingreso';
}

function esLineaCancelacion(tipo: string): boolean {
  return tipo === 'CANCELACION_INGRESO' || tipo === 'CANCELACION_EGRESO';
}

function vaciosTotales(): CorteDiarioInforme['totales'] {
  return { efectivo: 0, transferencia: 0, tarjeta: 0, total: 0, cantidad: 0 };
}

function totalesDeLineas(
  lineas: CorteDiarioInforme['movimientos'],
  tipo: 'INGRESO' | 'EGRESO'
): CorteDiarioInforme['totales'] {
  const t = vaciosTotales();
  for (const m of lineas) {
    if (m.tipo !== tipo) continue;
    const monto = Math.round(m.monto * 100) / 100;
    if (m.metodoPago === 'EFECTIVO') t.efectivo += monto;
    else if (m.metodoPago === 'TRANSFERENCIA') t.transferencia += monto;
    else t.tarjeta += monto;
    t.total += monto;
    t.cantidad += 1;
  }
  t.efectivo = Math.round(t.efectivo * 100) / 100;
  t.transferencia = Math.round(t.transferencia * 100) / 100;
  t.tarjeta = Math.round(t.tarjeta * 100) / 100;
  t.total = Math.round(t.total * 100) / 100;
  return t;
}

function formatHora(iso: string | null): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString('es-MX', {
      timeZone: 'America/Mexico_City',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export default function CorteDiarioPanel({
  sedeId,
  sedeNombre,
  origen = 'TODOS',
  modulos,
  mostrarFecha = true,
  fechaExterna,
  onFechaChange,
  fechaDesdeExterna,
  fechaHastaExterna,
  onRangoChange,
  refreshKey = 0,
  showMsg,
}: CorteDiarioPanelProps) {
  const [fechaInterna, setFechaInterna] = useState(() => getLocalTodayISO());
  const [fechaHastaInterna, setFechaHastaInterna] = useState(() => getLocalTodayISO());
  const usaRango = Boolean(fechaDesdeExterna != null || fechaHastaExterna != null || onRangoChange);
  const fechaDesde = usaRango
    ? fechaDesdeExterna ?? fechaExterna ?? fechaInterna
    : fechaExterna ?? fechaInterna;
  const fechaHasta = usaRango
    ? fechaHastaExterna ?? fechaHastaInterna
    : fechaDesde;
  const setFecha = (v: string) => {
    if (onFechaChange) onFechaChange(v);
    else setFechaInterna(v);
  };
  const setRango = (desde: string, hasta: string) => {
    if (onRangoChange) onRangoChange(desde, hasta);
    else {
      setFechaInterna(desde);
      setFechaHastaInterna(hasta);
    }
  };
  const [informe, setInforme] = useState<CorteDiarioInforme | null>(null);
  const [personasIds, setPersonasIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const personasCobro = useMemo(() => {
    const porId = new Map<string, string>();
    for (const m of informe?.movimientos ?? []) {
      if (m.tipo !== 'INGRESO') continue;
      const id = m.cobradoPorId?.trim();
      const nombre = m.cobradoPor?.trim();
      if (!id || !nombre || porId.has(id)) continue;
      porId.set(id, nombre);
    }
    return [...porId.entries()]
      .map(([id, nombre]) => ({ id, nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [informe]);

  useEffect(() => {
    setPersonasIds((prev) => {
      const next = prev.filter((id) => personasCobro.some((p) => p.id === id));
      return next.length === prev.length ? prev : next;
    });
  }, [personasCobro]);

  const vista = useMemo(() => {
    if (!informe) return null;
    const filtrados =
      personasIds.length === 0
        ? informe.movimientos
        : informe.movimientos.filter(
            (m) => m.cobradoPorId != null && personasIds.includes(m.cobradoPorId)
          );
    const movimientos = filtrados.filter((m) => !esLineaCancelacion(m.tipo));
    const cancelaciones = filtrados.filter((m) => esLineaCancelacion(m.tipo));
    const totales = totalesDeLineas(movimientos, 'INGRESO');
    const totalesEgresos = totalesDeLineas(movimientos, 'EGRESO');
    const totalCancelaciones = Math.round(
      cancelaciones.reduce((s, m) => s + m.monto, 0) * 100
    ) / 100;
    return {
      ...informe,
      movimientos,
      cancelaciones,
      totalCancelaciones,
      totales,
      totalesEgresos,
      neto: Math.round((totales.total - totalesEgresos.total) * 100) / 100,
    };
  }, [informe, personasIds]);

  const etiquetaPersonas =
    personasIds.length === 0
      ? 'Todas'
      : personasCobro
          .filter((p) => personasIds.includes(p.id))
          .map((p) => p.nombre)
          .join(', ');

  const cargar = useCallback(async () => {
    if (!sedeId) {
      setInforme(null);
      return;
    }
    if (modulos && modulos.length === 0) {
      setInforme(null);
      setError('Selecciona al menos un módulo (academia, torneos, curso de verano o renta de canchas).');
      return;
    }
    if (!fechaDesde || !fechaHasta) {
      setInforme(null);
      setError('Selecciona un rango de fechas válido.');
      return;
    }
    if (fechaDesde > fechaHasta) {
      setInforme(null);
      setError('La fecha inicial no puede ser posterior a la final.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      // Siempre enviar rango explícito (mismo día inclusive) para evitar
      // que el backend caiga en "hoy" por params vacíos o ambiguos.
      const data = await ApiService.getCorteDiario({
        sedeId,
        fechaDesde,
        fechaHasta,
        ...(modulos?.length ? { modulos } : { origen }),
      });
      setInforme(data);
      const efectivoDesde = data.fechaDesde || fechaDesde;
      const efectivoHasta = data.fechaHasta || fechaHasta;
      if (efectivoDesde !== fechaDesde || efectivoHasta !== fechaHasta) {
        showMsg?.(
          `Rango ajustado a ${efectivoDesde} — ${efectivoHasta} (no se consulta a futuro).`,
          'error'
        );
      }
    } catch (err: unknown) {
      setInforme(null);
      setError(err instanceof Error ? err.message : 'No se pudo generar el corte diario.');
    } finally {
      setLoading(false);
    }
  }, [sedeId, fechaDesde, fechaHasta, origen, modulos, showMsg]);

  useEffect(() => {
    void cargar();
  }, [cargar, refreshKey]);

  const exportar = () => {
    if (!vista) return;
    if (vista.corteBloqueado) {
      showMsg?.(
        vista.mensajeBloqueo ||
          'Hay cancelaciones pendientes. Autorízalas o deniégalas antes del corte.',
        'error'
      );
      return;
    }
    const te = vista.totalesEgresos;
    const periodo = etiquetaPeriodoCorte(vista);
    const encabezadosMov = [
      'Fecha',
      'Hora',
      'Tipo',
      'Origen',
      'Persona',
      'Grupo / curso',
      'Concepto',
      'Método',
      'Monto',
      'Folio',
      'Registró',
    ];
    exportarExcel({
      nombreArchivo: `corte-diario-${(modulos?.join('-') || origen).toLowerCase()}-${vista.fechaDesde}${
        vista.fechaHasta !== vista.fechaDesde ? `_a_${vista.fechaHasta}` : ''
      }`,
      nombreHoja: 'Corte diario',
      lineasPrevias: [
        ['Corte diario', labelOrigen(origen, modulos ?? vista.modulos)],
        ['Sede', vista.sedeNombre || sedeNombre || ''],
        ['Periodo', periodo],
        ['Cobró', etiquetaPersonas],
        [],
        ['Ingresos (cobros)', String(vista.totales.cantidad)],
        ['Efectivo', vista.totales.efectivo],
        ['Transferencia', vista.totales.transferencia],
        ['Tarjeta', vista.totales.tarjeta],
        ['Total ingresos', vista.totales.total],
        [],
        ['Egresos', String(te.cantidad)],
        ['Efectivo', te.efectivo],
        ['Transferencia', te.transferencia],
        ['Tarjeta', te.tarjeta],
        ['Total egresos', te.total],
        [],
        ['Neto (ingresos − egresos)', vista.neto],
        [
          'Nota',
          'Las cancelaciones se listan en un apartado aparte y no impactan ingresos, egresos ni neto.',
        ],
      ],
      encabezados: encabezadosMov,
      filas: vista.movimientos.map((m) => [
        formatFechaPago(m.fecha),
        formatHora(m.hora),
        labelTipoLinea(m.tipo),
        labelOrigenLinea(m.origen),
        m.persona || '',
        m.detalle || '',
        m.concepto,
        m.metodoPago,
        m.tipo === 'EGRESO' ? -m.monto : m.monto,
        m.folio || '',
        m.cobradoPor || m.registradoPor || '',
      ]),
      lineasFinales: [
        ['', '', '', '', '', '', '', 'Total ingresos', vista.totales.total],
        ['', '', '', '', '', '', '', 'Total egresos', te.total],
        ['', '', '', '', '', '', '', 'Neto', vista.neto],
      ],
      bloquesExtra: [
        {
          titulo: 'Cancelaciones',
          encabezados: [
            'Fecha',
            'Hora',
            'Tipo',
            'Origen',
            'Persona',
            'Concepto',
            'Método',
            'Monto',
            'Folio',
            'Motivo cancelación',
            'Canceló',
          ],
          filas:
            vista.cancelaciones.length > 0
              ? vista.cancelaciones.map((m) => [
                  formatFechaPago(m.fecha),
                  formatHora(m.hora),
                  labelTipoLinea(m.tipo),
                  labelOrigenLinea(m.origen),
                  m.persona || '',
                  m.concepto,
                  m.metodoPago,
                  m.monto,
                  m.folio || '',
                  m.motivoCancelacion || '',
                  m.cobradoPor || m.registradoPor || '',
                ])
              : [['Sin cancelaciones en el periodo.']],
          lineasFinales:
            vista.cancelaciones.length > 0
              ? [
                  [
                    '',
                    '',
                    '',
                    '',
                    '',
                    '',
                    'Total cancelaciones (informativo)',
                    vista.totalCancelaciones,
                  ],
                  [
                    '',
                    '',
                    '',
                    '',
                    '',
                    '',
                    'No impacta ingresos / egresos / neto',
                    '',
                  ],
                ]
              : undefined,
        },
      ],
    });
    showMsg?.('Corte diario exportado a Excel.', 'success');
  };

  const imprimir = () => {
    if (!vista) return;
    if (vista.corteBloqueado) {
      showMsg?.(
        vista.mensajeBloqueo ||
          'Hay cancelaciones pendientes. Autorízalas o deniégalas antes del corte.',
        'error'
      );
      return;
    }
    const win = window.open('', '_blank', 'noopener,noreferrer,width=900,height=700');
    if (!win) {
      showMsg?.('Permite ventanas emergentes para imprimir el corte.', 'error');
      return;
    }
    const te = vista.totalesEgresos;
    const periodo = etiquetaPeriodoCorte(vista);
    const esRango = vista.fechaDesde !== vista.fechaHasta;
    const colSpanMov = esRango ? 11 : 10;
    const colSpanCancel = esRango ? 11 : 10;
    const filas = vista.movimientos
      .map(
        (m) =>
          `<tr>
            ${esRango ? `<td>${escapeHtml(formatFechaPago(m.fecha))}</td>` : ''}
            <td>${escapeHtml(formatHora(m.hora))}</td>
            <td>${escapeHtml(labelTipoLinea(m.tipo))}</td>
            <td>${escapeHtml(labelOrigenLinea(m.origen))}</td>
            <td>${escapeHtml(m.persona || '—')}</td>
            <td>${escapeHtml(m.detalle || '—')}</td>
            <td>${escapeHtml(m.concepto)}</td>
            <td>${escapeHtml(m.metodoPago)}</td>
            <td style="text-align:right;color:${m.tipo === 'EGRESO' ? '#b91c1c' : '#047857'}">${
              m.tipo === 'EGRESO' ? '−' : ''
            }${escapeHtml(formatMonto(m.monto))}</td>
            <td>${escapeHtml(m.cobradoPor || '—')}</td>
            <td>${escapeHtml(m.folio || '—')}</td>
          </tr>`
      )
      .join('');
    const filasCancel = vista.cancelaciones
      .map(
        (m) =>
          `<tr style="background:#fff7ed">
            ${esRango ? `<td>${escapeHtml(formatFechaPago(m.fecha))}</td>` : ''}
            <td>${escapeHtml(formatHora(m.hora))}</td>
            <td>${escapeHtml(labelTipoLinea(m.tipo))}</td>
            <td>${escapeHtml(labelOrigenLinea(m.origen))}</td>
            <td>${escapeHtml(m.persona || '—')}</td>
            <td>${escapeHtml(m.concepto)}</td>
            <td>${escapeHtml(m.metodoPago)}</td>
            <td style="text-align:right">${escapeHtml(formatMonto(m.monto))}</td>
            <td>${escapeHtml(m.folio || '—')}</td>
            <td>${escapeHtml(m.motivoCancelacion || '—')}</td>
            <td>${escapeHtml(m.cobradoPor || m.registradoPor || '—')}</td>
          </tr>`
      )
      .join('');
    win.document.write(`<!doctype html><html><head><title>Corte diario ${escapeHtml(vista.fecha)}</title>
      <style>
        body{font-family:system-ui,sans-serif;padding:24px;color:#111}
        h1{font-size:18px;margin:0 0 4px}
        h2{font-size:14px;margin:24px 0 8px;color:#9a3412}
        .meta{font-size:12px;color:#555;margin-bottom:16px}
        .totales{display:flex;gap:16px;flex-wrap:wrap;margin:12px 0 20px}
        .totales div{border:1px solid #ddd;border-radius:8px;padding:10px 14px;min-width:120px}
        .totales strong{display:block;font-size:11px;text-transform:uppercase;color:#666}
        table{width:100%;border-collapse:collapse;font-size:11px}
        th,td{border-bottom:1px solid #eee;padding:6px 4px;text-align:left}
        th{font-size:10px;text-transform:uppercase;color:#666}
        .nota{font-size:11px;color:#9a3412;margin:8px 0 0}
        @media print{button{display:none}}
      </style></head><body>
      <h1>Corte diario — ${escapeHtml(labelOrigen(origen, modulos ?? vista.modulos))}</h1>
      <p class="meta">${escapeHtml(vista.sedeNombre)} · ${escapeHtml(periodo)} · Cobró: ${escapeHtml(etiquetaPersonas)} · ${
        vista.totales.cantidad
      } cobros · ${te.cantidad} egresos · ${vista.cancelaciones.length} cancelaciones</p>
      <div class="totales">
        <div><strong>Ingresos</strong>${formatMonto(vista.totales.total)}</div>
        <div><strong>Egresos</strong>${formatMonto(te.total)}</div>
        <div><strong>Neto</strong>${formatMonto(vista.neto)}</div>
        <div><strong>Ing. efectivo</strong>${formatMonto(vista.totales.efectivo)}</div>
        <div><strong>Egr. efectivo</strong>${formatMonto(te.efectivo)}</div>
      </div>
      <p class="nota">Las cancelaciones no impactan ingresos, egresos ni neto.</p>
      <table>
        <thead><tr>
          ${esRango ? '<th>Fecha</th>' : ''}
          <th>Hora</th><th>Tipo</th><th>Origen</th><th>Persona</th><th>Grupo/curso</th>
          <th>Concepto</th><th>Método</th><th>Monto</th><th>Cobró</th><th>Folio</th>
        </tr></thead>
        <tbody>${filas || `<tr><td colspan="${colSpanMov}">Sin cobros ni egresos en el periodo.</td></tr>`}</tbody>
      </table>
      <h2>Cancelaciones</h2>
      <table>
        <thead><tr>
          ${esRango ? '<th>Fecha</th>' : ''}
          <th>Hora</th><th>Tipo</th><th>Origen</th><th>Persona</th>
          <th>Concepto</th><th>Método</th><th>Monto</th><th>Folio</th><th>Motivo</th><th>Canceló</th>
        </tr></thead>
        <tbody>${
          filasCancel ||
          `<tr><td colspan="${colSpanCancel}">Sin cancelaciones en el periodo.</td></tr>`
        }</tbody>
      </table>
      ${
        vista.cancelaciones.length > 0
          ? `<p class="nota">Total cancelaciones (informativo): ${formatMonto(
              vista.totalCancelaciones
            )}</p>`
          : ''
      }
      <script>window.onload=function(){window.print()}<\/script>
      </body></html>`);
    win.document.close();
  };

  const t = vista?.totales;
  const te = vista?.totalesEgresos;
  const esRangoInforme =
    vista != null && vista.fechaDesde !== vista.fechaHasta;

  return (
    <div className="border-t-4 border-emerald-500">
      <div className="bg-neutral-800 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-xs font-black uppercase tracking-wider">
          <Receipt className="w-4 h-4 text-emerald-300" />
          Corte diario · {labelOrigen(origen, modulos ?? vista?.modulos)}
        </span>
        <div className="flex items-center gap-2 flex-wrap">
          {mostrarFecha ? (
            usaRango ? (
              <>
                <label className="flex items-center gap-1.5 text-[10px] font-bold text-neutral-300">
                  <Calendar className="w-3.5 h-3.5" />
                  Desde
                  <input
                    type="date"
                    value={fechaDesde}
                    max={fechaHasta || getLocalTodayISO()}
                    onChange={(e) => {
                      const d = e.target.value;
                      const h = fechaHasta < d ? d : fechaHasta;
                      setRango(d, h);
                    }}
                    className="bg-neutral-700 border border-neutral-600 rounded px-2 py-1 text-[10px] font-bold text-white"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-[10px] font-bold text-neutral-300">
                  Hasta
                  <input
                    type="date"
                    value={fechaHasta}
                    min={fechaDesde}
                    max={getLocalTodayISO()}
                    onChange={(e) => setRango(fechaDesde, e.target.value)}
                    className="bg-neutral-700 border border-neutral-600 rounded px-2 py-1 text-[10px] font-bold text-white"
                  />
                </label>
              </>
            ) : (
              <label className="flex items-center gap-1.5 text-[10px] font-bold text-neutral-300">
                <Calendar className="w-3.5 h-3.5" />
                Día
                <input
                  type="date"
                  value={fechaDesde}
                  max={getLocalTodayISO()}
                  onChange={(e) => setFecha(e.target.value)}
                  className="bg-neutral-700 border border-neutral-600 rounded px-2 py-1 text-[10px] font-bold text-white"
                />
              </label>
            )
          ) : null}
          <button
            type="button"
            onClick={() => void cargar()}
            disabled={loading}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-700 hover:bg-neutral-600 text-[10px] font-bold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
          <button
            type="button"
            onClick={exportar}
            disabled={!informe || loading || Boolean(informe?.corteBloqueado)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-[10px] font-bold cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={imprimir}
            disabled={!informe || loading || Boolean(informe?.corteBloqueado)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-700 hover:bg-neutral-600 text-[10px] font-bold cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir
          </button>
        </div>
      </div>

      <div className="p-4 sm:p-5 space-y-4 bg-gray-50/50">
        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <p>{error}</p>
          </div>
        )}

        {informe?.corteBloqueado ? (
          <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Corte bloqueado</p>
              <p className="mt-0.5">
                {informe.mensajeBloqueo ||
                  `Hay ${informe.cancelacionesPendientes} cancelación(es) pendiente(s). Resuélvelas en «Por autorizar» antes de exportar o imprimir.`}
              </p>
            </div>
          </div>
        ) : null}

        {loading && !informe ? (
          <p className="text-sm text-gray-400 text-center py-12">Generando corte…</p>
        ) : vista && t && te ? (
          <>
            <div className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-xs text-gray-600 space-y-3">
              <p>
                <strong className="text-gray-800">{vista.sedeNombre || sedeNombre || 'Sede'}</strong>
                {' · '}
                {etiquetaPeriodoCorte(vista)}
                {' · '}
                {t.cantidad} cobro{t.cantidad === 1 ? '' : 's'}
                {' · '}
                {te.cantidad} egreso{te.cantidad === 1 ? '' : 's'}
              </p>
              <p className="text-[10px] text-gray-400 mt-1">
                Incluye cobros e egresos operativos del periodo (efectivo, transferencia y tarjeta).
                No incluye descuentos, aportaciones ni retiros de caja.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  <Users className="w-3.5 h-3.5" /> Cobró
                </span>
                <button
                  type="button"
                  onClick={() => setPersonasIds([])}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer ${
                    personasIds.length === 0
                      ? 'bg-emerald-700 text-white'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  Todas
                </button>
                {personasCobro.map((p) => {
                  const on = personasIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        setPersonasIds((prev) =>
                          prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                        )
                      }
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer ${
                        on
                          ? 'bg-emerald-700 text-white'
                          : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      {p.nombre}
                    </button>
                  );
                })}
                {personasCobro.length === 0 ? (
                  <span className="text-[10px] text-gray-400">Sin cobros de personas en el periodo.</span>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                <p className="text-[9px] font-bold text-emerald-700 uppercase flex items-center gap-1">
                  <Banknote className="w-3 h-3" /> Ingresos
                </p>
                <p className="text-lg font-black text-emerald-800">{formatMonto(t.total)}</p>
                <p className="text-[10px] text-emerald-700/80 mt-0.5">
                  Ef {formatMonto(t.efectivo)} · Tr {formatMonto(t.transferencia)} · Ta{' '}
                  {formatMonto(t.tarjeta)}
                </p>
              </div>
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
                <p className="text-[9px] font-bold text-rose-700 uppercase flex items-center gap-1">
                  <TrendingDown className="w-3 h-3" /> Egresos
                </p>
                <p className="text-lg font-black text-rose-800">{formatMonto(te.total)}</p>
                <p className="text-[10px] text-rose-700/80 mt-0.5">
                  Ef {formatMonto(te.efectivo)} · Tr {formatMonto(te.transferencia)} · Ta{' '}
                  {formatMonto(te.tarjeta)}
                </p>
              </div>
              <div
                className={`rounded-xl border-2 p-3 col-span-2 sm:col-span-1 ${
                  vista.neto >= 0
                    ? 'bg-white border-emerald-300'
                    : 'bg-rose-50/60 border-rose-300'
                }`}
              >
                <p className="text-[9px] font-bold text-gray-500 uppercase flex items-center gap-1">
                  <Scale className="w-3 h-3" /> Neto del periodo
                </p>
                <p
                  className={`text-lg font-black ${
                    vista.neto >= 0 ? 'text-emerald-800' : 'text-rose-800'
                  }`}
                >
                  {formatMonto(vista.neto)}
                </p>
                <p className="text-[10px] text-gray-400 mt-0.5">Ingresos − egresos</p>
              </div>
              <div className="rounded-xl bg-white border border-gray-100 p-3 hidden lg:block">
                <p className="text-[9px] font-bold text-gray-400 uppercase flex items-center gap-1">
                  <CreditCard className="w-3 h-3" /> Por método (ingresos)
                </p>
                <p className="text-xs text-gray-700 mt-1 space-y-0.5">
                  <span className="flex justify-between gap-2">
                    <span>Efectivo</span>
                    <strong>{formatMonto(t.efectivo)}</strong>
                  </span>
                  <span className="flex justify-between gap-2">
                    <span>Transferencia</span>
                    <strong>{formatMonto(t.transferencia)}</strong>
                  </span>
                  <span className="flex justify-between gap-2">
                    <span className="inline-flex items-center gap-1">
                      <ArrowLeftRight className="w-3 h-3 text-gray-300" /> Tarjeta
                    </span>
                    <strong>{formatMonto(t.tarjeta)}</strong>
                  </span>
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white">
              <table className="w-full text-xs">
                <thead className="bg-gray-50 text-gray-500">
                  <tr>
                    {esRangoInforme ? (
                      <th className="text-left py-2.5 px-3 font-bold">Fecha</th>
                    ) : null}
                    <th className="text-left py-2.5 px-3 font-bold">Hora</th>
                    <th className="text-left py-2.5 px-3 font-bold">Tipo</th>
                    {origen === 'TODOS' ? (
                      <th className="text-left py-2.5 px-3 font-bold">Origen</th>
                    ) : null}
                    <th className="text-left py-2.5 px-3 font-bold">Persona</th>
                    <th className="text-left py-2.5 px-3 font-bold">Grupo / curso</th>
                    <th className="text-left py-2.5 px-3 font-bold">Concepto</th>
                    <th className="text-left py-2.5 px-3 font-bold">Método</th>
                    <th className="text-right py-2.5 px-3 font-bold">Monto</th>
                    <th className="text-left py-2.5 px-3 font-bold">Cobró</th>
                    <th className="text-left py-2.5 px-3 font-bold">Folio</th>
                  </tr>
                </thead>
                <tbody>
                  {vista.movimientos.length === 0 ? (
                    <tr>
                      <td
                        colSpan={(origen === 'TODOS' ? 10 : 9) + (esRangoInforme ? 1 : 0)}
                        className="py-10 text-center text-gray-400 italic"
                      >
                        {personasIds.length > 0
                          ? 'Esta persona no tiene cobros ni egresos en el periodo.'
                          : 'No hay cobros ni egresos registrados en el periodo.'}
                      </td>
                    </tr>
                  ) : (
                    vista.movimientos.map((m) => (
                      <tr key={m.id} className="border-t border-gray-50">
                        {esRangoInforme ? (
                          <td className="py-2 px-3 text-gray-600 whitespace-nowrap">
                            {formatFechaPago(m.fecha)}
                          </td>
                        ) : null}
                        <td className="py-2 px-3 font-mono text-gray-500">{formatHora(m.hora)}</td>
                        <td className="py-2 px-3">
                          <span
                            className={`inline-block text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${
                              m.tipo === 'EGRESO'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {labelTipoLinea(m.tipo)}
                          </span>
                        </td>
                        {origen === 'TODOS' ? (
                          <td className="py-2 px-3 text-gray-600">{labelOrigenLinea(m.origen)}</td>
                        ) : null}
                        <td className="py-2 px-3 font-semibold text-gray-800">{m.persona || '—'}</td>
                        <td className="py-2 px-3 text-gray-600">{m.detalle || '—'}</td>
                        <td className="py-2 px-3 text-gray-700">{m.concepto}</td>
                        <td className="py-2 px-3 text-gray-600">{m.metodoPago}</td>
                        <td
                          className={`py-2 px-3 text-right font-black ${
                            m.tipo === 'EGRESO' ? 'text-rose-700' : 'text-emerald-800'
                          }`}
                        >
                          {m.tipo === 'EGRESO' ? '−' : ''}
                          {formatMonto(m.monto)}
                        </td>
                        <td className="py-2 px-3 text-gray-700">{m.cobradoPor || '—'}</td>
                        <td className="py-2 px-3 font-mono text-[10px] text-gray-500">
                          {m.folio || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-4">
              <div className="flex flex-wrap items-end justify-between gap-2 mb-2 px-1">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wide text-orange-900">
                    Cancelaciones
                  </h3>
                  <p className="text-[10px] text-orange-800/80">
                    Apartado informativo · no impacta ingresos, egresos ni neto
                  </p>
                </div>
                {vista.cancelaciones.length > 0 ? (
                  <p className="text-xs font-bold text-orange-900">
                    {vista.cancelaciones.length} · {formatMonto(vista.totalCancelaciones)}
                  </p>
                ) : null}
              </div>
              <div className="overflow-x-auto rounded-2xl border border-orange-100 bg-orange-50/40">
                <table className="w-full text-xs">
                  <thead className="bg-orange-50 text-orange-800/80">
                    <tr>
                      {esRangoInforme ? (
                        <th className="text-left py-2.5 px-3 font-bold">Fecha</th>
                      ) : null}
                      <th className="text-left py-2.5 px-3 font-bold">Hora</th>
                      <th className="text-left py-2.5 px-3 font-bold">Tipo</th>
                      {origen === 'TODOS' ? (
                        <th className="text-left py-2.5 px-3 font-bold">Origen</th>
                      ) : null}
                      <th className="text-left py-2.5 px-3 font-bold">Persona</th>
                      <th className="text-left py-2.5 px-3 font-bold">Concepto</th>
                      <th className="text-left py-2.5 px-3 font-bold">Método</th>
                      <th className="text-right py-2.5 px-3 font-bold">Monto</th>
                      <th className="text-left py-2.5 px-3 font-bold">Folio</th>
                      <th className="text-left py-2.5 px-3 font-bold">Motivo</th>
                      <th className="text-left py-2.5 px-3 font-bold">Canceló</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vista.cancelaciones.length === 0 ? (
                      <tr>
                        <td
                          colSpan={(origen === 'TODOS' ? 10 : 9) + (esRangoInforme ? 1 : 0)}
                          className="py-8 text-center text-orange-800/50 italic"
                        >
                          Sin cancelaciones en el periodo.
                        </td>
                      </tr>
                    ) : (
                      vista.cancelaciones.map((m) => (
                        <tr key={m.id} className="border-t border-orange-100/80">
                          {esRangoInforme ? (
                            <td className="py-2 px-3 text-gray-600 whitespace-nowrap">
                              {formatFechaPago(m.fecha)}
                            </td>
                          ) : null}
                          <td className="py-2 px-3 font-mono text-gray-500">
                            {formatHora(m.hora)}
                          </td>
                          <td className="py-2 px-3">
                            <span className="inline-block text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-orange-100 text-orange-900">
                              {labelTipoLinea(m.tipo)}
                            </span>
                          </td>
                          {origen === 'TODOS' ? (
                            <td className="py-2 px-3 text-gray-600">
                              {labelOrigenLinea(m.origen)}
                            </td>
                          ) : null}
                          <td className="py-2 px-3 font-semibold text-gray-800">
                            {m.persona || '—'}
                          </td>
                          <td className="py-2 px-3 text-gray-700">{m.concepto}</td>
                          <td className="py-2 px-3 text-gray-600">{m.metodoPago}</td>
                          <td className="py-2 px-3 text-right font-black text-orange-900">
                            {formatMonto(m.monto)}
                          </td>
                          <td className="py-2 px-3 font-mono text-[10px] text-gray-500">
                            {m.folio || '—'}
                          </td>
                          <td className="py-2 px-3 text-[11px] text-orange-900 max-w-[220px]">
                            {m.motivoCancelacion || '—'}
                          </td>
                          <td className="py-2 px-3 text-gray-700">
                            {m.cobradoPor || m.registradoPor || '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : !error ? (
          <p className="text-sm text-gray-400 text-center py-12">Sin datos para esta sede.</p>
        ) : null}
      </div>
    </div>
  );
}
