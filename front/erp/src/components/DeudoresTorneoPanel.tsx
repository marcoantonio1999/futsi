/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pagos torneos → Deudores: equipos con adeudo de un equipo, un torneo completo
 * o todos los torneos, con filtro de mes actual o historial (hasta 6 meses).
 * API: GET /torneos/deudores — http://74.208.219.66:3000/api-docs/
 */

import { useState, useEffect, useCallback } from 'react';
import { ApiService } from '../api';
import type { TorneoCatalogo } from '../api/catalogoMappers';
import type { EquipoTorneo } from '../api/equiposMappers';
import type { DeudoresTorneoResult } from '../api/deudoresTorneoMappers';
import { formatMonto } from '../constants/pagos';
import { exportarExcel } from '../utils/exportarExcel';
import {
  AlertTriangle,
  Loader2,
  Trophy,
  Shield,
  Globe2,
  CalendarRange,
  Phone,
  RefreshCw,
  FileSpreadsheet,
  Receipt,
} from 'lucide-react';

interface DeudoresTorneoPanelProps {
  showMsg: (text: string, type: 'success' | 'error') => void;
  /** Filtra deudores y catálogo de torneos por sede activa. */
  sedeId?: string;
  /** Abre el cobro directo en la hoja del equipo (desde la lista de deudores). */
  onCobrarEquipo?: (opts: {
    equipoId: string;
    nombreEquipo: string;
    nombreTorneo: string;
  }) => void;
}

function mesActualIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const PERIODOS: { value: number; label: string }[] = [
  { value: 1, label: 'Mes actual' },
  { value: 2, label: 'Últimos 2 meses' },
  { value: 3, label: 'Últimos 3 meses' },
  { value: 4, label: 'Últimos 4 meses' },
  { value: 5, label: 'Últimos 5 meses' },
  { value: 6, label: 'Últimos 6 meses' },
];

type Alcance = 'todos' | 'torneo' | 'equipo';

export default function DeudoresTorneoPanel({
  showMsg,
  sedeId,
  onCobrarEquipo,
}: DeudoresTorneoPanelProps) {
  const [alcance, setAlcance] = useState<Alcance>('todos');
  const [torneos, setTorneos] = useState<TorneoCatalogo[]>([]);
  const [torneoSel, setTorneoSel] = useState('');
  const [equipos, setEquipos] = useState<EquipoTorneo[]>([]);
  const [equipoSel, setEquipoSel] = useState('');
  const [meses, setMeses] = useState(1);
  const [mesHasta, setMesHasta] = useState(mesActualIso());

  const [data, setData] = useState<DeudoresTorneoResult | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    ApiService.listTorneos({
      ...(sedeId ? { sedeId } : {}),
      activo: true,
    })
      .then((list) => {
        setTorneos(list);
        setTorneoSel((prev) => (prev && list.some((t) => t.id === prev) ? prev : list[0]?.id ?? ''));
      })
      .catch(() => {
        setTorneos([]);
        setTorneoSel('');
      });
  }, [sedeId]);

  useEffect(() => {
    if (alcance !== 'equipo' || !torneoSel) {
      setEquipos([]);
      return;
    }
    ApiService.getTorneoConEquipos(torneoSel)
      .then((t) => {
        setEquipos(t.equipos);
        setEquipoSel((prev) => (t.equipos.some((e) => e.id === prev) ? prev : t.equipos[0]?.id ?? ''));
      })
      .catch(() => setEquipos([]));
  }, [alcance, torneoSel]);

  const cargar = useCallback(async () => {
    if (alcance === 'torneo' && !torneoSel) return;
    if (alcance === 'equipo' && !equipoSel) {
      setData(null);
      return;
    }
    setLoading(true);
    try {
      const params: {
        torneoId?: string;
        equipoId?: string;
        sedeId?: string;
        mesHasta: string;
        meses: number;
      } = {
        mesHasta,
        meses,
        ...(sedeId ? { sedeId } : {}),
      };
      if (alcance === 'torneo') params.torneoId = torneoSel;
      if (alcance === 'equipo') params.equipoId = equipoSel;
      const result = await ApiService.getDeudoresTorneo(params);
      setData(result);
    } catch (err: unknown) {
      setData(null);
      showMsg(err instanceof Error ? err.message : 'No se pudieron cargar los deudores.', 'error');
    } finally {
      setLoading(false);
    }
  }, [alcance, torneoSel, equipoSel, mesHasta, meses, sedeId, showMsg]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const handleExportar = () => {
    if (!data || data.deudores.length === 0) {
      showMsg('No hay deudores para exportar.', 'error');
      return;
    }
    const filas = data.deudores.map((d) => [
      d.nombreEquipo,
      d.torneo.nombre || '',
      d.torneo.tipoPago === 'SEMANAL' ? 'Semanal' : 'Completo',
      d.representanteNombre || '',
      d.representanteTelefono || '',
      d.montoExigible,
      d.montoPagado,
      d.montoAdeudado,
    ]);
    const torneoNombre = torneos.find((t) => t.id === torneoSel)?.nombre ?? '';
    const equipoNombre = equipos.find((e) => e.id === equipoSel)?.nombre ?? '';
    const alcanceTexto =
      alcance === 'todos'
        ? 'Todos los torneos'
        : alcance === 'torneo'
          ? `Torneo: ${torneoNombre}`
          : `Equipo: ${equipoNombre} (${torneoNombre})`;
    const periodoLabel = PERIODOS.find((p) => p.value === data.meses)?.label ?? `${data.meses} mes(es)`;

    const lineasPrevias = [
      ['Reporte de deudores — Torneos'],
      ['Alcance', alcanceTexto],
      ['Periodo', periodoLabel],
      ['Meses incluidos', `${data.mesDesde} a ${data.mesHasta}`],
      ['Equipos con adeudo', data.totalDeudores],
      ['Adeudo total', formatMonto(data.totalAdeudoPendiente)],
    ];
    const lineasFinales = [
      ['', '', '', '', '', '', 'Total adeudado', data.totalAdeudoPendiente],
    ];

    const alcanceLabel =
      alcance === 'todos'
        ? 'todos-los-torneos'
        : alcance === 'torneo'
          ? `torneo-${torneoNombre}`
          : `equipo-${equipoNombre}`;
    const periodo = `${data.mesDesde}_a_${data.mesHasta}`;
    exportarExcel({
      nombreArchivo: `deudores_torneos_${alcanceLabel.replace(/\s+/g, '-')}_${periodo}`,
      nombreHoja: 'Deudores',
      lineasPrevias,
      encabezados: [
        'Equipo',
        'Torneo',
        'Tipo de pago',
        'Representante',
        'Teléfono',
        'Exigible',
        'Pagado',
        'Adeudado',
      ],
      filas,
      lineasFinales,
    });
  };

  return (
    <div className="space-y-5">
      {/* Filtros */}
      <div className="rounded-2xl border border-gray-100 bg-gray-50/60 p-4 space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1">
            <label className="text-[9px] font-bold text-gray-400 uppercase tracking-wider block">
              Alcance
            </label>
            <div className="flex rounded-xl border border-gray-200 overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => setAlcance('todos')}
                className={`flex items-center gap-1.5 px-3 py-2 text-[11px] font-bold cursor-pointer ${
                  alcance === 'todos' ? 'bg-amber-500 text-white' : 'text-gray-500 hover:bg-gray-50'
                }`}
              >
                <Globe2 className="w-3.5 h-3.5" /> Todos
              </button>
              <button
                type="button"
                onClick={() => setAlcance('torneo')}
                className={`flex items-center gap-1.5 px-3 py-2 text-[11px] font-bold cursor-pointer ${
                  alcance === 'torneo' ? 'bg-amber-500 text-white' : 'text-gray-500 hover:bg-gray-50'
                }`}
              >
                <Trophy className="w-3.5 h-3.5" /> Por torneo
              </button>
              <button
                type="button"
                onClick={() => setAlcance('equipo')}
                className={`flex items-center gap-1.5 px-3 py-2 text-[11px] font-bold cursor-pointer ${
                  alcance === 'equipo' ? 'bg-amber-500 text-white' : 'text-gray-500 hover:bg-gray-50'
                }`}
              >
                <Shield className="w-3.5 h-3.5" /> Por equipo
              </button>
            </div>
          </div>

          {(alcance === 'torneo' || alcance === 'equipo') && (
            <div className="space-y-1">
              <label className="text-[9px] font-bold text-gray-400 uppercase tracking-wider block">
                Torneo
              </label>
              <select
                value={torneoSel}
                onChange={(e) => setTorneoSel(e.target.value)}
                className="py-2 px-3 border rounded-xl text-xs font-bold bg-white cursor-pointer min-w-[180px]"
              >
                {torneos.length === 0 && <option value="">Sin torneos</option>}
                {torneos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          {alcance === 'equipo' && (
            <div className="space-y-1">
              <label className="text-[9px] font-bold text-gray-400 uppercase tracking-wider block">
                Equipo
              </label>
              <select
                value={equipoSel}
                onChange={(e) => setEquipoSel(e.target.value)}
                className="py-2 px-3 border rounded-xl text-xs font-bold bg-white cursor-pointer min-w-[180px]"
              >
                {equipos.length === 0 && <option value="">Sin equipos</option>}
                {equipos.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.representanteNombre
                      ? `${eq.nombre} · ${eq.representanteNombre}`
                      : eq.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-[9px] font-bold text-gray-400 uppercase tracking-wider block">
              Periodo
            </label>
            <select
              value={meses}
              onChange={(e) => setMeses(Number(e.target.value))}
              className="py-2 px-3 border rounded-xl text-xs font-bold bg-white cursor-pointer min-w-[160px]"
            >
              {PERIODOS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[9px] font-bold text-gray-400 uppercase tracking-wider block">
              Mes final
            </label>
            <input
              type="month"
              value={mesHasta}
              max={mesActualIso()}
              onChange={(e) => setMesHasta(e.target.value || mesActualIso())}
              className="py-2 px-3 border rounded-xl text-xs font-bold bg-white cursor-pointer"
            />
          </div>

          <div className="ml-auto flex items-end gap-2">
            <button
              type="button"
              onClick={handleExportar}
              disabled={loading || !data || data.deudores.length === 0}
              className="py-2 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Exportar Excel
            </button>
            <button
              type="button"
              onClick={() => void cargar()}
              disabled={loading}
              className="py-2 px-4 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              Actualizar
            </button>
          </div>
        </div>

        {data && (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-gray-500">
              <CalendarRange className="w-3.5 h-3.5" />
              {data.mesDesde} → {data.mesHasta}
            </span>
            <span className="inline-flex items-center gap-1.5 bg-rose-50 text-rose-700 border border-rose-100 rounded-full px-3 py-1 text-[11px] font-black">
              <AlertTriangle className="w-3.5 h-3.5" /> {data.totalDeudores} equipo(s) con adeudo
            </span>
            <span className="inline-flex items-center gap-1.5 bg-amber-50 text-amber-800 border border-amber-100 rounded-full px-3 py-1 text-[11px] font-black">
              Adeudo total: {formatMonto(data.totalAdeudoPendiente)}
            </span>
          </div>
        )}
      </div>

      {/* Listado */}
      {loading ? (
        <p className="text-sm text-gray-400 flex items-center justify-center gap-2 py-16">
          <Loader2 className="w-5 h-5 animate-spin" /> Cargando deudores…
        </p>
      ) : !data || data.deudores.length === 0 ? (
        <p className="text-xs text-gray-400 italic py-12 text-center">
          No hay equipos con adeudo en el periodo seleccionado. 🎉
        </p>
      ) : (
        <div className="overflow-x-auto border border-gray-100 rounded-2xl">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 text-gray-500">
              <tr>
                <th className="text-left py-2.5 px-3 font-bold">Equipo</th>
                <th className="text-left py-2.5 px-3 font-bold">Torneo</th>
                <th className="text-left py-2.5 px-3 font-bold">Representante</th>
                <th className="text-right py-2.5 px-3 font-bold">Exigible</th>
                <th className="text-right py-2.5 px-3 font-bold">Pagado</th>
                <th className="text-right py-2.5 px-3 font-bold">Adeudado</th>
                {onCobrarEquipo ? (
                  <th className="text-right py-2.5 px-3 font-bold">Acción</th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {data.deudores.map((d) => (
                <tr key={`${d.torneo.id}-${d.equipoId}`} className="border-t border-gray-100 hover:bg-amber-50/40">
                  <td className="py-2 px-3 font-bold text-gray-800">{d.nombreEquipo}</td>
                  <td className="py-2 px-3 text-gray-600">
                    {d.torneo.nombre || '—'}
                    <span className="ml-1 text-[9px] uppercase text-gray-400">
                      {d.torneo.tipoPago === 'SEMANAL' ? 'semanal' : 'completo'}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-gray-600">
                    {d.representanteNombre || '—'}
                    {d.representanteTelefono && (
                      <span className="block text-[10px] text-gray-400 inline-flex items-center gap-1">
                        <Phone className="w-3 h-3" /> {d.representanteTelefono}
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-right text-gray-600">{formatMonto(d.montoExigible)}</td>
                  <td className="py-2 px-3 text-right text-emerald-700">{formatMonto(d.montoPagado)}</td>
                  <td className="py-2 px-3 text-right font-black text-rose-700">
                    {formatMonto(d.montoAdeudado)}
                  </td>
                  {onCobrarEquipo ? (
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          onCobrarEquipo({
                            equipoId: d.equipoId,
                            nombreEquipo: d.nombreEquipo,
                            nombreTorneo: d.torneo.nombre || 'Torneo',
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 text-white text-[10px] font-black uppercase tracking-wide hover:bg-amber-600 transition cursor-pointer"
                      >
                        <Receipt className="w-3 h-3" /> Cobrar
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-gray-200 bg-gray-50">
                <td
                  colSpan={5}
                  className="py-2.5 px-3 text-right font-bold text-gray-600 uppercase text-[10px] tracking-wider"
                >
                  Total adeudo pendiente
                </td>
                <td className="py-2.5 px-3 text-right font-black text-rose-700">
                  {formatMonto(data.totalAdeudoPendiente)}
                </td>
                {onCobrarEquipo ? <td /> : null}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
