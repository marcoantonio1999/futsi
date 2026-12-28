/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Deudores del curso de verano: sede completa o un curso, periodo hasta 6 meses, export Excel.
 */

import { useState, useEffect, useCallback } from 'react';
import { ApiService } from '../api';
import type { CursoVerano, InscripcionCursoVerano } from '../api/cursosVeranoMappers';
import type { DeudorCursoVerano, DeudoresCursoVeranoResult } from '../api/deudoresCursoVeranoMappers';
import { formatMonto } from '../constants/pagos';
import { exportarExcel } from '../utils/exportarExcel';
import { labelEstatusPago } from '../utils/pagosAlumno';
import {
  mesActualIso,
  PERIODOS_DEUDORES_CV,
} from '../utils/deudoresCursoVerano';
import {
  AlertTriangle,
  Loader2,
  Building2,
  Sun,
  CalendarRange,
  Phone,
  RefreshCw,
  FileSpreadsheet,
  ChevronRight,
} from 'lucide-react';

interface CursoVeranoDeudoresPanelProps {
  sedeId: string;
  sedeNombre: string;
  refreshKey?: number;
  showMsg?: (text: string, type: 'success' | 'error') => void;
  onIrACobrar?: (insc: InscripcionCursoVerano) => void;
}

function deudorAInscripcion(d: DeudorCursoVerano): InscripcionCursoVerano {
  return {
    id: d.inscripcionId,
    cursoVeranoId: d.cursoVeranoId,
    alumnoId: null,
    esAlumnoAcademia: d.esAlumnoAcademia,
    nombre: d.nombre,
    apellido: d.apellido,
    fechaNac: null,
    telefono: d.telefono ?? null,
    padreTutor: d.padreTutor ?? null,
    padreTutor2: null,
    padreTutor2Telefono: null,
    modalidadAsistencia: d.modalidadLabel.toLowerCase().includes('día') ? 'DIARIO' : 'SEMANAL',
    modalidadLabel: d.modalidadLabel,
    precioReferencia: d.totalAdeudoPendiente,
    estatusPago: 'DEUDOR',
    kitBienvenidaEntregado: false,
    kitBienvenidaLabel: 'Pendiente',
    activo: true,
  };
}

export default function CursoVeranoDeudoresPanel({
  sedeId,
  sedeNombre,
  refreshKey = 0,
  showMsg,
  onIrACobrar,
}: CursoVeranoDeudoresPanelProps) {
  const [alcance, setAlcance] = useState<'sede' | 'curso'>('sede');
  const [cursos, setCursos] = useState<CursoVerano[]>([]);
  const [cursoSel, setCursoSel] = useState('');
  const [meses, setMeses] = useState(1);
  const [mesHasta, setMesHasta] = useState(mesActualIso());

  const [data, setData] = useState<DeudoresCursoVeranoResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [cargandoId, setCargandoId] = useState<string | null>(null);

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
      setData(null);
      return;
    }
    setLoading(true);
    try {
      const result = await ApiService.getDeudoresCursoVerano({
        sedeId,
        cursoVeranoId: alcance === 'curso' ? cursoSel : undefined,
        mesHasta,
        meses,
      });
      setData(result);
    } catch (err: unknown) {
      setData(null);
      showMsg?.(
        err instanceof Error ? err.message : 'No se pudieron cargar los deudores.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [sedeId, alcance, cursoSel, mesHasta, meses, showMsg]);

  useEffect(() => {
    void cargar();
  }, [cargar, refreshKey]);

  const cursoNombre = (id: string) => cursos.find((c) => c.id === id)?.nombre ?? id;

  const handleExportar = () => {
    if (!data || data.deudores.length === 0) {
      showMsg?.('No hay deudores para exportar.', 'error');
      return;
    }
    const filas = data.deudores.map((d) => [
      d.nombreCompleto,
      d.cursoNombre,
      d.modalidadLabel,
      d.telefono || '',
      d.estatusPago ? labelEstatusPago(d.estatusPago) : '',
      d.conceptosPendientes.join(', '),
      d.adeudoInscripcion,
      d.adeudoCuota,
      d.totalAdeudoPendiente,
    ]);
    const alcanceTexto =
      alcance === 'sede'
        ? `Todos los cursos — Sede: ${sedeNombre}`
        : `Curso: ${cursoNombre(cursoSel)}`;
    const periodoLabel =
      PERIODOS_DEUDORES_CV.find((p) => p.value === data.meses)?.label ?? `${data.meses} mes(es)`;

    exportarExcel({
      nombreArchivo: `deudores_curso_verano_${alcance === 'sede' ? 'sede' : cursoSel}_${data.mesDesde}_a_${data.mesHasta}`,
      nombreHoja: 'Deudores',
      lineasPrevias: [
        ['Reporte de deudores — Curso de verano'],
        ['Alcance', alcanceTexto],
        ['Periodo', periodoLabel],
        ['Meses incluidos', `${data.mesDesde} a ${data.mesHasta}`],
        ['Deudores', data.totalDeudores],
        ['Adeudo total', formatMonto(data.totalAdeudoPendiente)],
      ],
      encabezados: [
        'Participante',
        'Curso',
        'Modalidad',
        'Teléfono',
        'Estatus',
        'Conceptos pendientes',
        'Adeudo inscripción',
        'Adeudo cuota',
        'Adeudo total',
      ],
      filas,
      lineasFinales: [
        ['', '', '', '', '', '', '', 'Total adeudado', data.totalAdeudoPendiente],
      ],
    });
  };

  const elegir = (d: DeudorCursoVerano) => {
    if (!onIrACobrar) return;
    setCargandoId(d.inscripcionId);
    try {
      onIrACobrar(deudorAInscripcion(d));
    } finally {
      setCargandoId(null);
    }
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
              disabled={loading || !data || data.deudores.length === 0}
              className="py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer"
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

        {data && (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <span className="inline-flex items-center gap-1.5 text-sm text-gray-600">
              <CalendarRange className="w-4 h-4" />
              {data.mesDesde} → {data.mesHasta}
            </span>
            <span className="inline-flex items-center gap-1.5 bg-red-50 text-red-700 border border-red-100 rounded-full px-3 py-1 text-sm font-bold">
              <AlertTriangle className="w-4 h-4" /> {data.totalDeudores} deudor
              {data.totalDeudores !== 1 ? 'es' : ''}
            </span>
            <span className="inline-flex items-center gap-1.5 bg-amber-50 text-amber-900 border border-amber-100 rounded-full px-3 py-1 text-sm font-bold">
              Adeudo total: {formatMonto(data.totalAdeudoPendiente)}
            </span>
            <span className="text-xs text-gray-500">
              {alcance === 'sede'
                ? `Sede: ${sedeNombre}`
                : `Curso: ${cursoNombre(cursoSel)}`}
            </span>
          </div>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-gray-400 flex items-center justify-center gap-2 py-16">
          <Loader2 className="w-5 h-5 animate-spin" /> Cargando deudores…
        </p>
      ) : !data || data.deudores.length === 0 ? (
        <p className="text-sm text-gray-500 py-12 text-center rounded-xl border border-dashed border-gray-200 bg-gray-50/50">
          No hay participantes con adeudo en el periodo seleccionado.
        </p>
      ) : (
        <div className="overflow-x-auto border border-gray-200 rounded-2xl bg-white">
          <table className="w-full text-sm min-w-[640px]">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="text-left py-3 px-4 font-bold">Participante</th>
                <th className="text-left py-3 px-4 font-bold">Curso</th>
                <th className="text-left py-3 px-4 font-bold">Modalidad</th>
                <th className="text-left py-3 px-4 font-bold">Teléfono</th>
                <th className="text-left py-3 px-4 font-bold">Pendiente</th>
                <th className="text-right py-3 px-4 font-bold">Adeudo total</th>
                {onIrACobrar && <th className="w-10" />}
              </tr>
            </thead>
            <tbody>
              {data.deudores.map((d) => {
                const clickeable = !!onIrACobrar;
                const cargando = cargandoId === d.inscripcionId;
                return (
                  <tr
                    key={`${d.cursoVeranoId}-${d.inscripcionId}`}
                    className={`border-t border-gray-100 align-middle ${
                      clickeable ? 'hover:bg-amber-50/80 cursor-pointer' : ''
                    }`}
                    onClick={clickeable ? () => elegir(d) : undefined}
                    onKeyDown={
                      clickeable
                        ? (e) => {
                            if (e.key === 'Enter') elegir(d);
                          }
                        : undefined
                    }
                    tabIndex={clickeable ? 0 : undefined}
                    role={clickeable ? 'button' : undefined}
                  >
                    <td className="py-3 px-4">
                      <p className="font-semibold text-gray-900">{d.nombreCompleto}</p>
                      {d.estatusPago && (
                        <span className="text-xs text-gray-500">
                          {labelEstatusPago(d.estatusPago)}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-gray-700">{d.cursoNombre}</td>
                    <td className="py-3 px-4 text-gray-600">{d.modalidadLabel}</td>
                    <td className="py-3 px-4 text-gray-600">
                      {d.telefono ? (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5 text-gray-400" />
                          {d.telefono}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {d.conceptosPendientes.map((c) => (
                          <span
                            key={c}
                            className="text-[10px] font-bold bg-red-50 text-red-700 border border-red-100 rounded px-1.5 py-0.5"
                          >
                            {c}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-red-600">
                      {(d.totalDescuentos ?? 0) > 0 ? (
                        <span className="inline-flex flex-col items-end gap-0.5">
                          <span className="text-[10px] text-gray-400 line-through font-medium">
                            {formatMonto(d.totalAdeudoBruto ?? d.totalAdeudoPendiente)}
                          </span>
                          <span className="text-[10px] text-violet-700 font-semibold">
                            −{formatMonto(d.totalDescuentos!)}
                          </span>
                          <span>{formatMonto(d.totalAdeudoPendiente)}</span>
                        </span>
                      ) : (
                        formatMonto(d.totalAdeudoPendiente)
                      )}
                    </td>
                    {onIrACobrar && (
                      <td className="py-3 px-2 text-gray-300">
                        {cargando ? (
                          <Loader2 className="w-5 h-5 text-amber-500 animate-spin" />
                        ) : (
                          <ChevronRight className="w-5 h-5" />
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-gray-200 bg-gray-50">
                <td
                  colSpan={onIrACobrar ? 6 : 5}
                  className="py-3 px-4 text-right font-bold text-gray-600 uppercase text-xs tracking-wide"
                >
                  Total adeudo pendiente
                </td>
                <td className="py-3 px-4 text-right font-black text-red-700 text-base">
                  {formatMonto(data.totalAdeudoPendiente)}
                </td>
                {onIrACobrar && <td />}
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {onIrACobrar && data && data.deudores.length > 0 && (
        <p className="text-xs text-gray-500 text-center">
          Toca una fila para ir a cobrarle al participante.
        </p>
      )}
    </div>
  );
}
