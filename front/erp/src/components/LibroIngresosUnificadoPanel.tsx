/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { ApiService } from '../api';
import { Jugador, MovimientoAlumno, RegistroFinanciero } from '../types';
import { formatDia, formatMonto, getLocalTodayISO } from '../constants/pagos';
import {
  construirLibroIngresosUnificado,
  totalLibroIngresos,
} from '../utils/libroIngresos';
import { formatHoraISO } from '../utils/fecha';
import {
  ordenarFilasHistorial,
  type OrdenHistorial,
} from '../utils/ordenHistorial';
import SelectorOrdenHistorial from './SelectorOrdenHistorial';
import { BookOpen } from 'lucide-react';

interface LibroIngresosUnificadoPanelProps {
  sedeId: string;
  grupoId: string;
  jugadores: Jugador[];
  refreshKey?: number;
}

function ResumenCelda({
  label,
  valor,
  positivo,
  destacado,
}: {
  label: string;
  valor: number;
  positivo: boolean;
  destacado?: boolean;
}) {
  return (
    <div
      className={`rounded-xl p-2.5 ${
        destacado ? 'bg-betis-green/10 border border-emerald-200' : 'bg-white border border-gray-100'
      }`}
    >
      <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">{label}</p>
      <p className={`text-sm font-black ${positivo ? 'text-betis-green' : 'text-red-500'}`}>
        {formatMonto(valor)}
      </p>
    </div>
  );
}

export default function LibroIngresosUnificadoPanel({
  sedeId,
  grupoId,
  jugadores,
  refreshKey = 0,
}: LibroIngresosUnificadoPanelProps) {
  const [movimientos, setMovimientos] = useState<MovimientoAlumno[]>([]);
  const [registrosNomina, setRegistrosNomina] = useState<RegistroFinanciero[]>([]);
  const [registrosGasto, setRegistrosGasto] = useState<RegistroFinanciero[]>([]);
  const [mesLibro, setMesLibro] = useState(() => getLocalTodayISO().slice(0, 7));
  const [loading, setLoading] = useState(false);
  const [orden, setOrden] = useState<OrdenHistorial>('fecha-desc');

  const recargar = useCallback(async () => {
    if (!sedeId || !grupoId) {
      setMovimientos([]);
      setRegistrosNomina([]);
      setRegistrosGasto([]);
      return;
    }
    setLoading(true);
    try {
      const [movs, regsNomina, regsGasto] = await Promise.all([
        ApiService.getMovimientos(undefined, grupoId),
        ApiService.getRegistrosFinancieros(sedeId, 'nomina', mesLibro),
        ApiService.getRegistrosFinancieros(sedeId, 'gasto', mesLibro),
      ]);
      setMovimientos(movs);
      setRegistrosNomina(regsNomina);
      setRegistrosGasto(regsGasto);
    } catch {
      setMovimientos([]);
      setRegistrosNomina([]);
      setRegistrosGasto([]);
    } finally {
      setLoading(false);
    }
  }, [sedeId, grupoId, mesLibro]);

  useEffect(() => {
    void recargar();
  }, [recargar, refreshKey]);

  const movimientosMes = useMemo(
    () => movimientos.filter((m) => m.fecha.startsWith(mesLibro)),
    [movimientos, mesLibro]
  );

  const filasLibro = useMemo(() => {
    const base = construirLibroIngresosUnificado(movimientosMes, registrosNomina, jugadores);
    return ordenarFilasHistorial(base, orden);
  }, [movimientosMes, registrosNomina, jugadores, orden]);

  const totalLibro = useMemo(() => totalLibroIngresos(filasLibro), [filasLibro]);

  const totalIngresos = useMemo(() => {
    const ingresosAlumno = movimientosMes
      .filter((m) => m.tipo === 'pago')
      .reduce((acc, m) => acc + m.monto, 0);
    const ingresosNomina = registrosNomina.reduce((acc, r) => acc + r.monto, 0);
    return ingresosAlumno + ingresosNomina;
  }, [movimientosMes, registrosNomina]);

  const totalEgresos = useMemo(
    () => registrosGasto.reduce((acc, r) => acc + r.monto, 0),
    [registrosGasto]
  );

  const descuentosAlumno = useMemo(
    () =>
      movimientosMes
        .filter((m) => m.tipo === 'descuento')
        .reduce((acc, m) => acc + m.monto, 0),
    [movimientosMes]
  );

  const utilidadOperativa = totalIngresos - totalEgresos - descuentosAlumno;

  return (
    <div className="border-t-4 border-betis-green">
      <div className="bg-neutral-800 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs font-black uppercase tracking-wider">
          <BookOpen className="w-4 h-4 text-emerald-300" />
          Libro de ingresos unificado
        </span>
        <div className="flex flex-wrap items-center gap-3">
          {filasLibro.length > 1 ? (
            <SelectorOrdenHistorial
              value={orden}
              onChange={setOrden}
              className="text-emerald-100 [&_select]:bg-neutral-700 [&_select]:border-neutral-600 [&_select]:text-white"
            />
          ) : null}
          <span className="text-[10px] font-bold text-emerald-300">
            Total ingresos netos: {formatMonto(totalLibro)}
          </span>
        </div>
      </div>

      <div className="px-4 py-3 bg-gray-50 border-b border-gray-100 grid grid-cols-2 sm:grid-cols-4 gap-3">
        <ResumenCelda label="Ingresos mes" valor={totalIngresos} positivo />
        <ResumenCelda label="Egresos mes" valor={totalEgresos} positivo={false} />
        <ResumenCelda
          label="Utilidad operativa"
          valor={utilidadOperativa}
          positivo={utilidadOperativa >= 0}
          destacado
        />
        <div className="space-y-1">
          <label className="text-[9px] font-bold text-gray-400 uppercase tracking-wider block">
            Mes del listado
          </label>
          <input
            type="month"
            value={mesLibro}
            onChange={(e) => setMesLibro(e.target.value)}
            className="w-full px-2 py-1.5 border border-gray-200 rounded-lg text-xs font-bold focus:outline-none focus:ring-1 focus:ring-betis-green"
          />
        </div>
      </div>

      <div className="overflow-x-auto max-h-[480px]">
        <table className="w-full text-[10px]">
          <thead className="bg-gray-100 sticky top-0 z-10">
            <tr className="text-gray-500 uppercase tracking-wider">
              <th className="px-2 py-1.5 text-left">Día</th>
              <th className="px-2 py-1.5 text-left">Hora</th>
              <th className="px-2 py-1.5 text-left">Origen</th>
              <th className="px-2 py-1.5 text-left">Clave</th>
              <th className="px-2 py-1.5 text-left">Nombre</th>
              <th className="px-2 py-1.5 text-left">Concepto</th>
              <th className="px-2 py-1.5 text-left">Folio</th>
              <th className="px-2 py-1.5 text-left">Resp.</th>
              <th className="px-2 py-1.5 text-left">Método</th>
              <th className="px-2 py-1.5 text-right">$</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={10} className="py-12 text-center text-gray-400">
                  Cargando libro...
                </td>
              </tr>
            ) : filasLibro.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-12 text-center text-gray-400">
                  Sin movimientos en el periodo
                </td>
              </tr>
            ) : (
              filasLibro.map((f, i) => (
                <tr key={f.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                  <td className="px-2 py-1.5 font-mono font-bold text-gray-500">
                    {formatDia(f.fecha)}
                  </td>
                  <td className="px-2 py-1.5 font-mono text-gray-500 whitespace-nowrap">
                    {formatHoraISO(f.creadoEn)}
                  </td>
                  <td className="px-2 py-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase ${
                        f.origen === 'alumno'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-sky-100 text-sky-800'
                      }`}
                    >
                      {f.origen === 'alumno' ? 'Alumno' : 'Oper.'}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 font-mono">{f.clave || '—'}</td>
                  <td className="px-2 py-1.5 truncate max-w-[90px]">{f.nombre || '—'}</td>
                  <td className="px-2 py-1.5 truncate max-w-[120px]">{f.concepto}</td>
                  <td
                    className="px-2 py-1.5 font-mono text-[9px] text-gray-600 whitespace-nowrap max-w-[100px] truncate"
                    title={f.folio || undefined}
                  >
                    {f.folio || '—'}
                  </td>
                  <td className="px-2 py-1.5 truncate max-w-[70px]">{f.responsable || '—'}</td>
                  <td className="px-2 py-1.5">{f.metodoPago?.slice(0, 4) || '—'}</td>
                  <td
                    className={`px-2 py-1.5 text-right font-black ${
                      f.esDescuento ? 'text-amber-600' : 'text-betis-green'
                    }`}
                  >
                    {f.esDescuento ? '−' : ''}
                    {formatMonto(f.monto)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
