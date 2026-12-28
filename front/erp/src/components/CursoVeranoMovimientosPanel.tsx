/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Historial de movimientos del curso de verano: sede o un curso, periodo hasta 6 meses.
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { ApiService } from '../api';
import type { CursoVerano, MovimientoCursoVerano } from '../api/cursosVeranoMappers';
import { formatMonto } from '../constants/pagos';
import { exportarExcel } from '../utils/exportarExcel';
import { formatHoraISO } from '../utils/fecha';
import {
  mesActualIso,
  PERIODOS_DEUDORES_CV,
  rangoMesesDeudores,
} from '../utils/deudoresCursoVerano';
import {
  compararFilasOrdenHistorial,
  type OrdenHistorial,
} from '../utils/ordenHistorial';
import SelectorOrdenHistorial from './SelectorOrdenHistorial';
import {
  ArrowUpCircle,
  ArrowDownCircle,
  Scale,
  Building2,
  Sun,
  CalendarRange,
  RefreshCw,
  FileSpreadsheet,
  Loader2,
} from 'lucide-react';

interface MovimientoFila extends MovimientoCursoVerano {
  cursoNombre: string;
}

interface CursoVeranoMovimientosPanelProps {
  sedeId: string;
  sedeNombre: string;
  refreshKey?: number;
  showMsg?: (text: string, type: 'success' | 'error') => void;
}

type FiltroTipo = 'todos' | 'ingreso' | 'egreso';

export default function CursoVeranoMovimientosPanel({
  sedeId,
  sedeNombre,
  refreshKey = 0,
  showMsg,
}: CursoVeranoMovimientosPanelProps) {
  const [alcance, setAlcance] = useState<'sede' | 'curso'>('sede');
  const [cursos, setCursos] = useState<CursoVerano[]>([]);
  const [cursoSel, setCursoSel] = useState('');
  const [meses, setMeses] = useState(1);
  const [mesHasta, setMesHasta] = useState(mesActualIso());
  const [filtro, setFiltro] = useState<FiltroTipo>('todos');
  const [orden, setOrden] = useState<OrdenHistorial>('fecha-desc');

  const [movs, setMovs] = useState<MovimientoFila[]>([]);
  const [totales, setTotales] = useState({ ingresos: 0, egresos: 0, neto: 0 });
  const [mesDesde, setMesDesde] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void ApiService.listCursosVerano({ sedeId })
      .then((lista) => setCursos(lista.filter((c) => c.activo)))
      .catch(() => setCursos([]));
  }, [sedeId, refreshKey]);

  useEffect(() => {
    if (cursos.length > 0 && !cursos.some((c) => c.id === cursoSel)) {
      setCursoSel(cursos[0].id);
    }
  }, [cursos, cursoSel]);

  const cargar = useCallback(async () => {
    if (!sedeId) return;
    if (alcance === 'curso' && !cursoSel) {
      setMovs([]);
      setTotales({ ingresos: 0, egresos: 0, neto: 0 });
      return;
    }
    setLoading(true);
    const { mesDesde: md, mesHasta: mh, desde, hasta } = rangoMesesDeudores(mesHasta, meses);
    setMesDesde(md);
    try {
      const listaCursos =
        alcance === 'curso'
          ? cursos.filter((c) => c.id === cursoSel)
          : cursos;

      const resultados = await Promise.all(
        listaCursos.map(async (c) => {
          try {
            const res = await ApiService.getMovimientosCurso(c.id, { desde, hasta });
            return res.movimientos.map((m) => ({ ...m, cursoNombre: c.nombre }));
          } catch {
            return [] as MovimientoFila[];
          }
        })
      );

      const todos = resultados
        .flat()
        .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id.localeCompare(a.id));

      let ingresos = 0;
      let egresos = 0;
      for (const m of todos) {
        if (m.esEgreso) egresos += m.monto;
        else ingresos += m.monto;
      }
      setMovs(todos);
      setTotales({ ingresos, egresos, neto: ingresos - egresos });
      void mh;
    } catch {
      setMovs([]);
      setTotales({ ingresos: 0, egresos: 0, neto: 0 });
    } finally {
      setLoading(false);
    }
  }, [sedeId, alcance, cursoSel, cursos, mesHasta, meses]);

  useEffect(() => {
    void cargar();
  }, [cargar, refreshKey]);

  const visibles = useMemo(() => {
    const filtrados = movs.filter((m) =>
      filtro === 'todos' ? true : filtro === 'egreso' ? m.esEgreso : !m.esEgreso
    );
    return [...filtrados].sort((a, b) =>
      compararFilasOrdenHistorial(
        {
          id: a.id,
          fecha: a.fecha,
          monto: a.monto,
          concepto: [a.clave, a.concepto].filter(Boolean).join(' · ') || '—',
        },
        {
          id: b.id,
          fecha: b.fecha,
          monto: b.monto,
          concepto: [b.clave, b.concepto].filter(Boolean).join(' · ') || '—',
        },
        orden
      )
    );
  }, [movs, filtro, orden]);

  const cursoNombre = (id: string) => cursos.find((c) => c.id === id)?.nombre ?? id;

  const handleExportar = () => {
    if (visibles.length === 0) {
      showMsg?.('No hay movimientos para exportar.', 'error');
      return;
    }
    const alcanceTexto =
      alcance === 'sede'
        ? `Todos los cursos — Sede: ${sedeNombre}`
        : `Curso: ${cursoNombre(cursoSel)}`;
    const periodoLabel =
      PERIODOS_DEUDORES_CV.find((p) => p.value === meses)?.label ?? `${meses} mes(es)`;

    exportarExcel({
      nombreArchivo: `historial_curso_verano_${alcance === 'sede' ? 'sede' : cursoSel}_${mesDesde}_a_${mesHasta}`,
      nombreHoja: 'Movimientos',
      lineasPrevias: [
        ['Historial de movimientos — Curso de verano'],
        ['Alcance', alcanceTexto],
        ['Periodo', periodoLabel],
        ['Meses', `${mesDesde} a ${mesHasta}`],
        ['Ingresos', totales.ingresos],
        ['Egresos', totales.egresos],
        ['Neto', totales.neto],
      ],
      encabezados: ['Fecha', 'Hora', 'Curso', 'Tipo', 'Concepto', 'Nombre', 'Folio', 'Monto'],
      filas: visibles.map((m) => [
        m.fecha,
        formatHoraISO(m.createdAt),
        m.cursoNombre,
        m.esEgreso ? 'Egreso' : 'Ingreso',
        [m.clave, m.concepto].filter(Boolean).join(' · ') || '—',
        m.responsable || m.nombre || '—',
        m.recibo || m.notaPago?.folio || '—',
        m.esEgreso ? -m.monto : m.monto,
      ]),
      lineasFinales: [
        ['', '', '', '', '', '', 'Ingresos', totales.ingresos],
        ['', '', '', '', '', '', 'Egresos', totales.egresos],
        ['', '', '', '', '', '', 'Neto', totales.neto],
      ],
    });
  };

  return (
    <div className="space-y-5 w-full">
      <div className="rounded-2xl border border-gray-200 bg-gray-50/60 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1">
            <label className="text-xs font-bold text-gray-500 uppercase tracking-wide block">
              Alcance
            </label>
            <div className="flex rounded-xl border border-gray-200 overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => setAlcance('sede')}
                className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-bold cursor-pointer ${
                  alcance === 'sede'
                    ? 'bg-amber-500 text-white'
                    : 'text-gray-600 hover:bg-gray-50'
                }`}
              >
                <Building2 className="w-4 h-4" /> Todos los cursos
              </button>
              <button
                type="button"
                onClick={() => setAlcance('curso')}
                className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-bold cursor-pointer ${
                  alcance === 'curso'
                    ? 'bg-amber-500 text-white'
                    : 'text-gray-600 hover:bg-gray-50'
                }`}
              >
                <Sun className="w-4 h-4" /> Un curso
              </button>
            </div>
          </div>

          {alcance === 'curso' && (
            <div className="space-y-1 min-w-[200px]">
              <label className="text-xs font-bold text-gray-500 uppercase tracking-wide block">
                Curso
              </label>
              <select
                value={cursoSel}
                onChange={(e) => setCursoSel(e.target.value)}
                className="w-full py-2.5 px-3 border-2 border-gray-200 rounded-xl text-sm font-medium bg-white cursor-pointer"
              >
                {cursos.length === 0 && <option value="">Sin cursos activos</option>}
                {cursos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-bold text-gray-500 uppercase tracking-wide block">
              Periodo
            </label>
            <select
              value={meses}
              onChange={(e) => setMeses(Number(e.target.value))}
              className="py-2.5 px-3 border-2 border-gray-200 rounded-xl text-sm font-medium bg-white cursor-pointer min-w-[180px]"
            >
              {PERIODOS_DEUDORES_CV.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-gray-500 uppercase tracking-wide block">
              Mes final
            </label>
            <input
              type="month"
              value={mesHasta}
              max={mesActualIso()}
              onChange={(e) => setMesHasta(e.target.value || mesActualIso())}
              className="py-2.5 px-3 border-2 border-gray-200 rounded-xl text-sm font-medium bg-white cursor-pointer"
            />
          </div>

          <div className="ml-auto flex flex-wrap items-end gap-2">
            <button
              type="button"
              onClick={handleExportar}
              disabled={loading || visibles.length === 0}
              className="py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Exportar Excel
            </button>
            <button
              type="button"
              onClick={() => void cargar()}
              disabled={loading}
              className="py-2.5 px-4 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              Actualizar
            </button>
          </div>
        </div>

        {mesDesde && (
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-sm text-gray-600">
              <CalendarRange className="w-4 h-4" />
              {mesDesde} → {mesHasta}
            </span>
            <span className="text-xs text-gray-500">
              {alcance === 'sede' ? `Sede: ${sedeNombre}` : `Curso: ${cursoNombre(cursoSel)}`}
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
          <div className="flex items-center gap-1.5 text-xs uppercase font-bold text-emerald-700">
            <ArrowUpCircle className="w-4 h-4" /> Ingresos
          </div>
          <p className="text-xl font-black text-emerald-700 mt-1">{formatMonto(totales.ingresos)}</p>
        </div>
        <div className="rounded-2xl border border-red-100 bg-red-50/60 p-4">
          <div className="flex items-center gap-1.5 text-xs uppercase font-bold text-red-700">
            <ArrowDownCircle className="w-4 h-4" /> Egresos
          </div>
          <p className="text-xl font-black text-red-700 mt-1">{formatMonto(totales.egresos)}</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
          <div className="flex items-center gap-1.5 text-xs uppercase font-bold text-gray-600">
            <Scale className="w-4 h-4" /> Neto
          </div>
          <p
            className={`text-xl font-black mt-1 ${
              totales.neto >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatMonto(totales.neto)}
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-gray-100 bg-gray-50">
          <h4 className="text-sm font-bold text-gray-800">Movimientos del periodo</h4>
          <div className="flex flex-wrap items-center gap-2">
            {visibles.length > 1 || movs.length > 1 ? (
              <SelectorOrdenHistorial value={orden} onChange={setOrden} />
            ) : null}
            <div className="flex gap-1.5">
              {(['todos', 'ingreso', 'egreso'] as FiltroTipo[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFiltro(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                    filtro === f ? 'bg-amber-500 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {f === 'todos' ? 'Todos' : f}
                </button>
              ))}
            </div>
          </div>
        </div>
        {loading ? (
          <p className="text-sm text-gray-400 py-12 text-center flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin" /> Cargando historial…
          </p>
        ) : visibles.length === 0 ? (
          <p className="text-sm text-gray-500 py-12 text-center">Sin movimientos en este periodo.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[860px]">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-gray-500 border-b border-gray-100">
                  <th className="px-4 py-3 font-bold">Fecha</th>
                  <th className="px-4 py-3 font-bold">Hora</th>
                  {alcance === 'sede' && <th className="px-4 py-3 font-bold">Curso</th>}
                  <th className="px-4 py-3 font-bold">Tipo</th>
                  <th className="px-4 py-3 font-bold">Concepto</th>
                  <th className="px-4 py-3 font-bold">Nombre</th>
                  <th className="px-4 py-3 font-bold">Folio</th>
                  <th className="px-4 py-3 font-bold text-right">Monto</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((m) => (
                  <tr key={`${m.cursoNombre}-${m.id}`} className="border-b border-gray-50">
                    <td className="px-4 py-2.5 text-gray-500 whitespace-nowrap">{m.fecha}</td>
                    <td className="px-4 py-2.5 text-gray-500 whitespace-nowrap font-mono text-xs">
                      {formatHoraISO(m.createdAt)}
                    </td>
                    {alcance === 'sede' && (
                      <td className="px-4 py-2.5 text-gray-700">{m.cursoNombre}</td>
                    )}
                    <td className="px-4 py-2.5">
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                          m.esEgreso
                            ? 'bg-red-50 text-red-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {m.esEgreso ? 'Egreso' : 'Ingreso'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-gray-700">
                      {[m.clave, m.concepto].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-gray-500">{m.responsable || m.nombre || '—'}</td>
                    <td
                      className="px-4 py-2.5 text-gray-600 font-mono text-xs whitespace-nowrap"
                      title={m.recibo || m.notaPago?.folio || undefined}
                    >
                      {m.recibo || m.notaPago?.folio || '—'}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-bold ${
                        m.esEgreso ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {m.esEgreso ? '−' : '+'}
                      {formatMonto(m.monto)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
