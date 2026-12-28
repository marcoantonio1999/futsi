/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Historial de gastos del curso de verano: sede o un curso, periodo hasta 6 meses.
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { ApiService } from '../api';
import type { CursoVerano, MovimientoCursoVerano } from '../api/cursosVeranoMappers';
import { filaHistorialMovimientoCurso } from '../api/cursosVeranoMappers';
import HistorialPagosTabla from './HistorialPagosTabla';
import BuscarNotaPagoPorFolio from './BuscarNotaPagoPorFolio';
import {
  formatMonto,
  IDS_EGRESO_CURSO_VERANO,
} from '../constants/pagos';
import { useConceptosEgresoModulo } from '../hooks/useConceptosEgresoModulo';
import { exportarExcel } from '../utils/exportarExcel';
import {
  mesActualIso,
  PERIODOS_DEUDORES_CV,
  rangoMesesDeudores,
} from '../utils/deudoresCursoVerano';
import {
  ArrowDownCircle,
  Building2,
  Sun,
  CalendarRange,
  RefreshCw,
  FileSpreadsheet,
  Loader2,
  Search,
} from 'lucide-react';
import { consolidarFilasPorNotaUnificada } from '../utils/historialPagosDisplay';
import CancelarPagoModal, { type CancelarPagoTarget } from './CancelarPagoModal';
import type { FilaHistorialPago } from './HistorialPagosTabla';
import type { User } from '../types';
import { canCancelarPagos } from '../utils/permisos';

interface GastoFila extends MovimientoCursoVerano {
  cursoNombre: string;
}

interface CursoVeranoEgresosHistorialPanelProps {
  sedeId: string;
  sedeNombre: string;
  refreshKey?: number;
  showMsg?: (text: string, type: 'success' | 'error') => void;
  user?: User;
}

export default function CursoVeranoEgresosHistorialPanel({
  sedeId,
  sedeNombre,
  refreshKey = 0,
  showMsg,
  user,
}: CursoVeranoEgresosHistorialPanelProps) {
  const [alcance, setAlcance] = useState<'sede' | 'curso'>('sede');
  const [cursos, setCursos] = useState<CursoVerano[]>([]);
  const [cursoSel, setCursoSel] = useState('');
  const [meses, setMeses] = useState(1);
  const [mesHasta, setMesHasta] = useState(mesActualIso());
  const [busqueda, setBusqueda] = useState('');

  const [gastos, setGastos] = useState<GastoFila[]>([]);
  const [total, setTotal] = useState(0);
  const [mesDesde, setMesDesde] = useState('');
  const [loading, setLoading] = useState(false);
  const [cancelarTarget, setCancelarTarget] = useState<CancelarPagoTarget | null>(null);

  const puedeCancelar = user ? canCancelarPagos(user) : false;

  const conceptos = useConceptosEgresoModulo(IDS_EGRESO_CURSO_VERANO) ?? [];
  const clavesPermitidas = useMemo(
    () => new Set(conceptos.map((c) => c.clave).filter(Boolean)),
    [conceptos]
  );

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
      setGastos([]);
      setTotal(0);
      return;
    }
    setLoading(true);
    const { mesDesde: md, mesHasta: mh, desde, hasta } = rangoMesesDeudores(mesHasta, meses);
    setMesDesde(md);
    try {
      const listaCursos =
        alcance === 'curso' ? cursos.filter((c) => c.id === cursoSel) : cursos;

      const q = busqueda.trim().length >= 2 ? busqueda.trim() : undefined;

      const resultados = await Promise.all(
        listaCursos.map(async (c) => {
          try {
            const res = await ApiService.getGastosCurso(c.id, { desde, hasta, q });
            return res.gastos
              .filter((g) => (g.clave ? clavesPermitidas.has(g.clave) : true))
              .map((g) => ({ ...g, cursoNombre: c.nombre }));
          } catch {
            return [] as GastoFila[];
          }
        })
      );

      const todos = resultados
        .flat()
        .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id.localeCompare(a.id));

      setGastos(todos);
      setTotal(todos.reduce((acc, g) => acc + g.monto, 0));
      void mh;
    } catch {
      setGastos([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [sedeId, alcance, cursoSel, cursos, mesHasta, meses, busqueda, clavesPermitidas]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), busqueda ? 300 : 0);
    return () => clearTimeout(t);
  }, [cargar, refreshKey]);

  const cursoNombre = (id: string) => cursos.find((c) => c.id === id)?.nombre ?? id;

  const filasHistorial = useMemo(
    () =>
      consolidarFilasPorNotaUnificada(
        gastos.map((g) => ({
          ...filaHistorialMovimientoCurso(g),
          concepto:
            alcance === 'sede'
              ? `${g.cursoNombre} · ${[g.clave, g.concepto].filter(Boolean).join(' · ') || '—'}`
              : filaHistorialMovimientoCurso(g).concepto,
        }))
      ),
    [gastos, alcance]
  );

  const handleExportar = () => {
    if (gastos.length === 0) {
      showMsg?.('No hay gastos para exportar.', 'error');
      return;
    }
    const alcanceTexto =
      alcance === 'sede'
        ? `Todos los cursos — Sede: ${sedeNombre}`
        : `Curso: ${cursoNombre(cursoSel)}`;
    const periodoLabel =
      PERIODOS_DEUDORES_CV.find((p) => p.value === meses)?.label ?? `${meses} mes(es)`;

    exportarExcel({
      nombreArchivo: `gastos_curso_verano_${alcance === 'sede' ? 'sede' : cursoSel}_${mesDesde}_a_${mesHasta}`,
      nombreHoja: 'Gastos',
      lineasPrevias: [
        ['Historial de gastos — Curso de verano'],
        ['Alcance', alcanceTexto],
        ['Periodo', periodoLabel],
        ['Meses', `${mesDesde} a ${mesHasta}`],
        ['Total egresos', total],
      ],
      encabezados: ['Fecha', 'Curso', 'Concepto', 'Realizó', 'Nombre', 'Recibo', 'Monto'],
      filas: gastos.map((g) => [
        g.fecha,
        g.cursoNombre,
        [g.clave, g.concepto].filter(Boolean).join(' · ') || '—',
        g.registradoPor || '—',
        g.responsable || g.nombre || '—',
        g.recibo || '—',
        g.monto,
      ]),
      lineasFinales: [['', '', '', '', '', 'Total', total]],
    });
  };

  const handleSolicitarCancelar = (fila: FilaHistorialPago) => {
    const ids =
      fila.pagoIds?.length && fila.pagoIds.length > 0
        ? fila.pagoIds
        : [fila.id].filter((id) => id && !String(id).startsWith('uni-'));
    if (ids.length === 0) return;
    setCancelarTarget({
      pagoId: ids[0]!,
      pagoIds: ids.length > 1 ? ids : undefined,
      tipo: 'EGRESO',
      monto: fila.monto,
      fecha: fila.fecha,
      concepto: fila.concepto,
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
                    ? 'bg-red-600 text-white'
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
                    ? 'bg-red-600 text-white'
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
              disabled={loading || gastos.length === 0}
              className="py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Exportar Excel
            </button>
            <button
              type="button"
              onClick={() => void cargar()}
              disabled={loading}
              className="py-2.5 px-4 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer"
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

      <div className="rounded-2xl border border-red-100 bg-red-50/60 p-4">
        <div className="flex items-center gap-1.5 text-xs uppercase font-bold text-red-700">
          <ArrowDownCircle className="w-4 h-4" /> Total egresos del periodo
        </div>
        <p className="text-2xl font-black text-red-700 mt-1">{formatMonto(total)}</p>
        <p className="text-xs text-gray-500 mt-0.5">
          {filasHistorial.length}{' '}
          {filasHistorial.length === 1 ? 'transacción' : 'transacciones'}
        </p>
      </div>

      <BuscarNotaPagoPorFolio sedeId={sedeId} origen="CURSO_VERANO" />

      <div className="relative">
        <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
        <input
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por concepto, responsable o recibo…"
          className="w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-1 focus:ring-red-300"
        />
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-gray-100 bg-gray-50">
          <h4 className="text-sm font-bold text-gray-800">Gastos del periodo</h4>
        </div>
        {loading ? (
          <p className="text-sm text-gray-400 py-12 text-center flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin" /> Cargando gastos…
          </p>
        ) : (
          <div className="p-3 sm:p-4">
            <HistorialPagosTabla
              titulo=""
              compacto
              mostrarAccionesNota
              mostrarRealizadoPor
              mensajeVacio={
                busqueda.trim()
                  ? 'Sin resultados para tu búsqueda'
                  : 'Sin gastos en este periodo.'
              }
              maxHeightClass="max-h-[36rem]"
              filas={filasHistorial}
              puedeCancelarPagos={puedeCancelar}
              onCancelarPago={handleSolicitarCancelar}
            />
          </div>
        )}
      </div>

      <CancelarPagoModal
        target={cancelarTarget}
        onClose={() => setCancelarTarget(null)}
        onCancelado={(mensaje) => {
          setCancelarTarget(null);
          void cargar();
          showMsg?.(mensaje || 'Egreso cancelado correctamente.', 'success');
        }}
        onError={(mensaje) => showMsg?.(mensaje, 'error')}
      />
    </div>
  );
}
