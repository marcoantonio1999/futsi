/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pagos academia → Deudores: listado de alumnos con adeudo pendiente de una
 * sede completa o de un grupo. Por defecto acota a la temporada activa.
 * API: GET /api/v1/alumnos/deudores.
 */

import { useState, useEffect, useCallback } from 'react';
import { ApiService } from '../api';
import type { Grupo } from '../types';
import type { DeudoresAcademiaResult, DeudorAcademia } from '../api/deudoresAcademiaMappers';
import { formatMonto } from '../constants/pagos';
import { labelEstatusPago } from '../utils/pagosAlumno';
import { useMontosClaveIngresoSede } from '../hooks/useConceptosIngresoModulo';
import { exportarExcel } from '../utils/exportarExcel';
import {
  AlertTriangle,
  Loader2,
  Users,
  Building2,
  CalendarRange,
  Phone,
  RefreshCw,
  FileSpreadsheet,
  ArrowRight,
} from 'lucide-react';

interface DeudoresAcademiaPanelProps {
  sedeId: string;
  sedeNombre: string;
  grupos: Grupo[];
  showMsg: (text: string, type: 'success' | 'error') => void;
  onIrACobrar?: (deudor: DeudorAcademia) => void;
}

function mesActualIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const PERIODOS: { value: number; label: string }[] = [
  { value: 0, label: 'Temporada activa' },
  { value: 1, label: 'Mes actual' },
  { value: 2, label: 'Últimos 2 meses' },
  { value: 3, label: 'Últimos 3 meses' },
  { value: 4, label: 'Últimos 4 meses' },
  { value: 5, label: 'Últimos 5 meses' },
  { value: 6, label: 'Últimos 6 meses' },
  { value: 12, label: 'Últimos 12 meses' },
  { value: 24, label: 'Últimos 24 meses' },
];

type FiltroDeuda = 'todos' | 'mes' | 'liga';

const FILTROS_DEUDA: { value: FiltroDeuda; label: string }[] = [
  { value: 'todos', label: 'Todos' },
  { value: 'mes', label: 'Mes específico' },
  { value: 'liga', label: 'Liga Local' },
];

export default function DeudoresAcademiaPanel({
  sedeId,
  sedeNombre,
  grupos,
  showMsg,
  onIrACobrar,
}: DeudoresAcademiaPanelProps) {
  const { tarifaMensualAca } = useMontosClaveIngresoSede(sedeId);
  const [alcance, setAlcance] = useState<'sede' | 'grupo'>('sede');
  const [grupoSel, setGrupoSel] = useState('');
  const [meses, setMeses] = useState(0);
  const [mesHasta, setMesHasta] = useState(mesActualIso());
  const [filtroDeuda, setFiltroDeuda] = useState<FiltroDeuda>('todos');
  const [mesAdeudo, setMesAdeudo] = useState(mesActualIso());

  const [data, setData] = useState<DeudoresAcademiaResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [muestraIds, setMuestraIds] = useState<Set<string>>(new Set());
  const [pestanaDeudores, setPestanaDeudores] = useState<'activos' | 'inactivos'>('activos');

  useEffect(() => {
    if (grupos.length > 0 && !grupos.some((g) => g.id === grupoSel)) {
      setGrupoSel(grupos[0].id);
    }
  }, [grupos, grupoSel]);

  const cargar = useCallback(async () => {
    if (!sedeId) return;
    if (alcance === 'grupo' && !grupoSel) {
      setData(null);
      return;
    }
    setLoading(true);
    try {
      const scope = alcance === 'grupo' ? { grupoId: grupoSel } : { sedeId };
      const [result, muestra] = await Promise.all([
        ApiService.getDeudoresAcademia({
          ...scope,
          mesHasta: filtroDeuda === 'mes' ? mesAdeudo : mesHasta,
          ...(filtroDeuda === 'todos' && meses > 0 ? { meses } : {}),
          ...(filtroDeuda === 'mes' ? { mesAdeudo } : {}),
          ...(filtroDeuda === 'liga' ? { soloLiga: true } : {}),
        }),
        ApiService.getAlumnosPrueba(scope).catch(() => []),
      ]);
      setMuestraIds(new Set(muestra.map((m) => m.id)));
      setData(result);
    } catch (err: unknown) {
      setData(null);
      showMsg(err instanceof Error ? err.message : 'No se pudieron cargar los deudores.', 'error');
    } finally {
      setLoading(false);
    }
  }, [
    sedeId,
    alcance,
    grupoSel,
    mesHasta,
    meses,
    filtroDeuda,
    mesAdeudo,
    showMsg,
    tarifaMensualAca,
  ]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const grupoNombre = (id?: string | null) =>
    grupos.find((g) => g.id === id)?.nombre || '';

  const deudoresActivos = data?.deudores.filter((d) => d.activo !== false) ?? [];
  const deudoresInactivos = data?.deudores.filter((d) => d.activo === false) ?? [];
  const sumaAdeudo = (rows: DeudorAcademia[]) =>
    Math.round(rows.reduce((s, d) => s + d.totalAdeudoPendiente, 0) * 100) / 100;

  const filaExport = (d: DeudorAcademia) => [
    d.esPrueba || muestraIds.has(d.alumnoId)
      ? `${d.nombreCompleto} (Muestra)`
      : d.nombreCompleto,
    d.grupo?.nombre || grupoNombre(d.grupo?.id) || '',
    d.telefono || '',
    d.estatusPago ? labelEstatusPago(d.estatusPago) : '',
    d.mesesAdeudo.length > 0
      ? d.mesesAdeudo.map((m) => m.mesLabel).join(', ')
      : String(d.totalMesesConAdeudo),
    d.tarifaMensual,
    d.totalAdeudoPendiente,
  ];

  const encabezadosExport = [
    'Alumno',
    'Grupo',
    'Teléfono',
    'Estatus de pago',
    'Meses con adeudo',
    'Tarifa mensual',
    'Adeudo total',
  ];

  const handleExportar = () => {
    if (!data || data.deudores.length === 0) {
      showMsg('No hay deudores para exportar.', 'error');
      return;
    }
    const filas = deudoresActivos.map(filaExport);
    const alcanceTexto =
      alcance === 'sede' ? `Sede: ${sedeNombre}` : `Grupo: ${grupoNombre(grupoSel)}`;
    const periodoLabel = data.soloLiga
      ? 'Solo Liga Local'
      : data.mesAdeudo
        ? `Mes ${data.mesAdeudo}`
        : data.meses === 0 && data.temporada
          ? `Temporada ${data.temporada.nombre}`
          : PERIODOS.find((p) => p.value === data.meses)?.label ?? `${data.meses} mes(es)`;

    const lineasPrevias = [
      ['Reporte de deudores — Academia'],
      ['Alcance', alcanceTexto],
      ['Filtro', periodoLabel],
      ['Meses incluidos', `${data.mesDesde} a ${data.mesHasta}`],
      ['Deudores', data.totalDeudores],
      ['Activos', deudoresActivos.length],
      ['Inactivos', deudoresInactivos.length],
      ['Adeudo total', formatMonto(data.totalAdeudoPendiente)],
    ];
    const lineasFinales = [
      ['', '', '', '', '', 'Total activos', sumaAdeudo(deudoresActivos)],
    ];

    const alcanceLabel =
      alcance === 'sede' ? `Sede ${sedeNombre}` : `Grupo ${grupoNombre(grupoSel)}`;
    const periodo = `${data.mesDesde}_a_${data.mesHasta}`;
    exportarExcel({
      nombreArchivo: `deudores_academia_${alcanceLabel.replace(/\s+/g, '-')}_${periodo}`,
      nombreHoja: 'Deudores',
      lineasPrevias: [...lineasPrevias, ['Activos']],
      encabezados: encabezadosExport,
      filas,
      lineasFinales,
      bloquesExtra: [
        {
          titulo: 'Inactivos',
          encabezados: encabezadosExport,
          filas: deudoresInactivos.map(filaExport),
          lineasFinales: [
            ['', '', '', '', '', 'Total inactivos', sumaAdeudo(deudoresInactivos)],
            ['', '', '', '', '', 'Total adeudado', data.totalAdeudoPendiente],
          ],
        },
      ],
    });
  };

  return (
    <div className="p-5 sm:p-6 space-y-5">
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
                onClick={() => setAlcance('sede')}
                className={`flex items-center gap-1.5 px-3 py-2 text-[11px] font-bold cursor-pointer ${
                  alcance === 'sede' ? 'bg-betis-green text-white' : 'text-gray-500 hover:bg-gray-50'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" /> Toda la sede
              </button>
              <button
                type="button"
                onClick={() => setAlcance('grupo')}
                className={`flex items-center gap-1.5 px-3 py-2 text-[11px] font-bold cursor-pointer ${
                  alcance === 'grupo' ? 'bg-betis-green text-white' : 'text-gray-500 hover:bg-gray-50'
                }`}
              >
                <Users className="w-3.5 h-3.5" /> Por grupo
              </button>
            </div>
          </div>

          {alcance === 'grupo' && (
            <div className="space-y-1">
              <label className="text-[9px] font-bold text-gray-400 uppercase tracking-wider block">
                Grupo
              </label>
              <select
                value={grupoSel}
                onChange={(e) => setGrupoSel(e.target.value)}
                className="py-2 px-3 border rounded-xl text-xs font-bold bg-white cursor-pointer min-w-[160px]"
              >
                {grupos.length === 0 && <option value="">Sin grupos</option>}
                {grupos.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-[9px] font-bold text-gray-400 uppercase tracking-wider block">
              Debe
            </label>
            <div className="flex rounded-xl border border-gray-200 overflow-hidden bg-white">
              {FILTROS_DEUDA.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => {
                    setFiltroDeuda(f.value);
                    if (f.value === 'mes') setMesAdeudo(mesActualIso());
                  }}
                  className={`px-3 py-2 text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                    filtroDeuda === f.value
                      ? 'bg-betis-green text-white'
                      : 'text-gray-500 hover:bg-gray-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filtroDeuda === 'mes' ? (
            <div className="space-y-1">
              <label className="text-[9px] font-bold text-gray-400 uppercase tracking-wider block">
                Mes adeudado
              </label>
              <input
                type="month"
                value={mesAdeudo}
                max={mesActualIso()}
                onChange={(e) => setMesAdeudo(e.target.value || mesActualIso())}
                className="py-2 px-3 border rounded-xl text-xs font-bold bg-white cursor-pointer"
              />
            </div>
          ) : null}

          {filtroDeuda === 'todos' ? (
            <>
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
            </>
          ) : null}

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
              className="py-2 px-4 bg-betis-green hover:bg-betis-dark disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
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
              {data.soloLiga
                ? 'Filtro: Liga Local'
                : data.mesAdeudo
                  ? `Filtro: mes ${data.mesAdeudo}`
                  : data.temporada
                    ? `${data.temporada.nombre} · ${data.mesDesde} → ${data.mesHasta}`
                    : `${data.mesDesde} → ${data.mesHasta}`}
            </span>
            <span className="inline-flex items-center gap-1.5 bg-rose-50 text-rose-700 border border-rose-100 rounded-full px-3 py-1 text-[11px] font-black">
              <AlertTriangle className="w-3.5 h-3.5" /> {data.totalDeudores} deudor(es)
            </span>
            <span className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-800 border border-emerald-100 rounded-full px-3 py-1 text-[11px] font-black">
              {deudoresActivos.length} activo(s)
            </span>
            <span className="inline-flex items-center gap-1.5 bg-gray-100 text-gray-700 border border-gray-200 rounded-full px-3 py-1 text-[11px] font-black">
              {deudoresInactivos.length} inactivo(s)
            </span>
            <span className="inline-flex items-center gap-1.5 bg-amber-50 text-amber-800 border border-amber-100 rounded-full px-3 py-1 text-[11px] font-black">
              Adeudo total: {formatMonto(data.totalAdeudoPendiente)}
            </span>
            <span className="text-[10px] text-gray-400 uppercase tracking-wider font-bold">
              {alcance === 'sede' ? `Sede: ${sedeNombre}` : `Grupo: ${grupoNombre(grupoSel)}`}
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
          {filtroDeuda === 'liga'
            ? 'Nadie debe Liga Local con el alcance seleccionado.'
            : filtroDeuda === 'mes'
              ? `Nadie debe la mensualidad de ${mesAdeudo}.`
              : 'No hay deudores en el periodo seleccionado.'}
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex border-b border-gray-100" role="tablist" aria-label="Deudores por estado">
            {(
              [
                { id: 'activos', label: 'Activos', count: deudoresActivos.length },
                { id: 'inactivos', label: 'Inactivos', count: deudoresInactivos.length },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={pestanaDeudores === tab.id}
                onClick={() => setPestanaDeudores(tab.id)}
                className={`px-5 py-3 text-[11px] font-black uppercase tracking-wider cursor-pointer border-b-2 whitespace-nowrap ${
                  pestanaDeudores === tab.id
                    ? 'border-betis-green text-betis-green'
                    : 'border-transparent text-gray-400 hover:text-gray-600'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>
          {(() => {
            const rows = pestanaDeudores === 'activos' ? deudoresActivos : deudoresInactivos;
            const titulo = pestanaDeudores === 'activos' ? 'activos' : 'inactivos';
            const vacio =
              pestanaDeudores === 'activos'
                ? 'No hay deudores activos en el periodo seleccionado.'
                : 'No hay deudores inactivos en el periodo seleccionado.';
            return (
              <section className="space-y-2" role="tabpanel">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center bg-rose-50 text-rose-700 border border-rose-100 rounded-full px-2.5 py-0.5 text-[10px] font-black">
                    {rows.length} deudor(es)
                  </span>
                  <span className="text-[11px] font-bold text-gray-500">
                    Adeudo: {formatMonto(sumaAdeudo(rows))}
                  </span>
                </div>
                {rows.length === 0 ? (
                  <p className="text-xs text-gray-400 italic py-4">{vacio}</p>
                ) : (
                  <div className="overflow-x-auto border border-gray-100 rounded-2xl">
                    <table className="w-full text-xs">
                      <thead className="bg-gray-50 text-gray-500">
                        <tr>
                          <th className="text-left py-2.5 px-3 font-bold">Alumno</th>
                          <th className="text-left py-2.5 px-3 font-bold">Grupo</th>
                          <th className="text-left py-2.5 px-3 font-bold">Teléfono</th>
                          <th className="text-left py-2.5 px-3 font-bold">Conceptos con adeudo</th>
                          <th className="text-right py-2.5 px-3 font-bold">Tarifa</th>
                          <th className="text-right py-2.5 px-3 font-bold">Deuda total</th>
                          {onIrACobrar ? <th className="w-10" /> : null}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((d) => {
                          const clickeable = !!onIrACobrar;
                          return (
                            <tr
                              key={d.alumnoId}
                              className={`border-t border-gray-100 align-top ${clickeable ? 'hover:bg-emerald-50/80 cursor-pointer' : ''}`}
                              onClick={clickeable ? () => onIrACobrar?.(d) : undefined}
                              onKeyDown={
                                clickeable
                                  ? (e) => {
                                      if (e.key === 'Enter') onIrACobrar?.(d);
                                    }
                                  : undefined
                              }
                              tabIndex={clickeable ? 0 : undefined}
                              role={clickeable ? 'button' : undefined}
                            >
                              <td className="py-2 px-3">
                                <p className="font-bold text-gray-800 flex items-center gap-1.5">
                                  <span>{d.nombreCompleto}</span>
                                  {(d.esPrueba || muestraIds.has(d.alumnoId)) && (
                                    <span className="shrink-0 text-[8px] font-black uppercase tracking-wider text-amber-700 bg-amber-100 border border-amber-200 rounded px-1 py-px">
                                      Muestra
                                    </span>
                                  )}
                                  {d.activo === false && (
                                    <span className="shrink-0 text-[8px] font-black uppercase tracking-wider text-gray-600 bg-gray-100 border border-gray-200 rounded px-1 py-px">
                                      Inactivo
                                    </span>
                                  )}
                                </p>
                                {d.estatusPago && (
                                  <span className="text-[10px] text-gray-400">{labelEstatusPago(d.estatusPago)}</span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-gray-600">
                                {d.grupo?.nombre || grupoNombre(d.grupo?.id) || '—'}
                              </td>
                              <td className="py-2 px-3 text-gray-600">
                                {d.telefono ? (
                                  <span className="inline-flex items-center gap-1">
                                    <Phone className="w-3 h-3 text-gray-400" /> {d.telefono}
                                  </span>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="py-2 px-3">
                                <div className="flex flex-wrap gap-1">
                                  {d.mesesAdeudo.length === 0 && (
                                    <span className="text-gray-400">{d.totalMesesConAdeudo}</span>
                                  )}
                                  {d.mesesAdeudo.map((m) => (
                                    <span
                                      key={m.mes}
                                      title={`${m.mesLabel}: ${formatMonto(m.montoExigible)}`}
                                      className="inline-flex items-center bg-rose-50 text-rose-700 border border-rose-100 rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                                    >
                                      {m.mesLabel}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td className="py-2 px-3 text-right text-gray-600">
                                {formatMonto(d.tarifaMensual)}
                              </td>
                              <td className="py-2 px-3 text-right font-black text-rose-700">
                                {formatMonto(d.totalAdeudoPendiente)}
                              </td>
                              {onIrACobrar ? (
                                <td className="py-2 px-2 text-center">
                                  <ArrowRight className="w-4 h-4 text-emerald-600 inline-block" />
                                </td>
                              ) : null}
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-gray-200 bg-gray-50">
                          <td
                            colSpan={onIrACobrar ? 6 : 5}
                            className="py-2.5 px-3 text-right font-bold text-gray-600 uppercase text-[10px] tracking-wider"
                          >
                            Total {titulo}
                          </td>
                          <td className="py-2.5 px-3 text-right font-black text-rose-700">
                            {formatMonto(sumaAdeudo(rows))}
                          </td>
                          {onIrACobrar ? <td /> : null}
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </section>
            );
          })()}
          <p className="text-right text-xs font-black text-rose-700">
            Total adeudo pendiente: {formatMonto(data.totalAdeudoPendiente)}
          </p>
        </div>
      )}

      {onIrACobrar && data && data.deudores.length > 0 && (
        <p className="text-xs text-gray-500 mt-3">
          Haz clic en una fila para ir a <strong>Buscar y cobrar</strong> con ese alumno.
        </p>
      )}
    </div>
  );
}
