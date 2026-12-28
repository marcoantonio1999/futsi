/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Vista compartida del estado de resultados esperado semanal (curso de verano).
 */

import type { EstadoResultadosEsperadosCurso } from '../api/cursoVeranoExtrasMappers';
import { formatMonto } from '../constants/pagos';

interface EstadoResultadosCursoVeranoVistaProps {
  estado: EstadoResultadosEsperadosCurso;
  cursoNombre?: string;
}

export default function EstadoResultadosCursoVeranoVista({
  estado,
  cursoNombre,
}: EstadoResultadosCursoVeranoVistaProps) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
          <p className="text-[10px] uppercase font-bold text-emerald-700 tracking-wider">Ingresos esperados</p>
          <p className="text-2xl font-black text-emerald-900">{formatMonto(estado.ingresos.total)}</p>
        </div>
        <div className="rounded-2xl border border-rose-100 bg-rose-50/60 p-4">
          <p className="text-[10px] uppercase font-bold text-rose-700 tracking-wider">Egresos esperados</p>
          <p className="text-2xl font-black text-rose-900">{formatMonto(estado.egresos.total)}</p>
        </div>
        <div className="rounded-2xl border-2 border-amber-200 bg-amber-50/80 p-4">
          <p className="text-[10px] uppercase font-bold text-amber-800 tracking-wider">Utilidad esperada</p>
          <p className="text-2xl font-black text-amber-900">{formatMonto(estado.utilidadEsperada)}</p>
          {estado.margenUtilidad != null && (
            <p className="text-xs font-bold text-amber-700 mt-0.5">
              Margen {estado.margenUtilidad.toFixed(1)}%
            </p>
          )}
        </div>
      </div>

      {(cursoNombre || estado.cursoNombre) && (
        <p className="text-xs text-gray-500 font-semibold">
          Curso: <span className="text-gray-800">{cursoNombre ?? estado.cursoNombre}</span>
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-emerald-100 overflow-hidden">
          <div className="px-4 py-2 bg-emerald-50 border-b border-emerald-100">
            <h5 className="text-xs font-black text-emerald-800 uppercase">Detalle ingresos</h5>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-emerald-50 text-[10px] uppercase text-emerald-700">
                <th className="px-4 py-2 text-left font-bold">Concepto</th>
                <th className="px-4 py-2 text-right font-bold">Cant. / Ticket</th>
                <th className="px-4 py-2 text-right font-bold">Total</th>
              </tr>
            </thead>
            <tbody>
              {estado.ingresos.lineas.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-gray-400">
                    Sin líneas de ingreso configuradas.
                  </td>
                </tr>
              ) : (
                estado.ingresos.lineas.map((l) => (
                  <tr key={l.concepto} className="border-t border-gray-50">
                    <td className="px-4 py-2 font-semibold text-gray-700">{l.concepto}</td>
                    <td className="px-4 py-2 text-right text-gray-500">
                      {l.cantidad != null ? `${l.cantidad} × ` : ''}
                      {l.ticketPromedio != null ? formatMonto(l.ticketPromedio) : '—'}
                    </td>
                    <td className="px-4 py-2 text-right font-bold">{formatMonto(l.total)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="rounded-2xl border border-rose-100 overflow-hidden">
          <div className="px-4 py-2 bg-rose-50 border-b border-rose-100">
            <h5 className="text-xs font-black text-rose-800 uppercase">Detalle egresos</h5>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-rose-50 text-[10px] uppercase text-rose-700">
                <th className="px-4 py-2 text-left font-bold">Concepto</th>
                <th className="px-4 py-2 text-right font-bold">Valor</th>
              </tr>
            </thead>
            <tbody>
              {estado.egresos.lineas.length === 0 ? (
                <tr>
                  <td colSpan={2} className="px-4 py-6 text-center text-gray-400">
                    Sin outputs configurados.
                  </td>
                </tr>
              ) : (
                estado.egresos.lineas.map((l) => (
                  <tr key={l.id ?? l.descripcion} className="border-t border-gray-50">
                    <td className="px-4 py-2 font-semibold text-gray-700">{l.descripcion}</td>
                    <td className="px-4 py-2 text-right font-bold">{formatMonto(l.valor)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
