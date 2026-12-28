/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState, type ReactNode } from 'react';
import { Printer, Loader2, Ban } from 'lucide-react';
import { formatMonto } from '../constants/pagos';
import {
  folioPago,
  labelMetodoPago,
} from '../utils/historialPagosDisplay';
import { abrirNotaPagoPdf, esFolioNotaComprobante, refNotaDesdeFilaHistorial } from '../utils/notaPagoPdf';
import { textoFechaPagoHistorial } from '../utils/imprimirEstadoCuenta';
import {
  ordenarFilasHistorial,
  type OrdenHistorial,
} from '../utils/ordenHistorial';
import SelectorOrdenHistorial from './SelectorOrdenHistorial';

export type { OrdenHistorial as OrdenHistorialPagos } from '../utils/ordenHistorial';

export interface FilaHistorialPago {
  id: string;
  monto: number;
  fecha: string;
  /** Timestamp ISO del registro (hora del pago). */
  hora?: string;
  metodoPago?: string;
  concepto: string;
  /** Usuario que registró el movimiento. */
  realizadoPor?: string;
  recibo?: string;
  notaPagoId?: string;
  /** Unificada persistida (NPU-/NEU-) — preferir este PDF en historial. */
  notaUnificadaId?: string;
  notaUnificadaFolio?: string;
  /** Descuento aplicado a este pago (tipo y valor), si lo hubo. */
  descuento?: { tipo: string; monto: number };
  /** Monto antes de descuento (para tachar en la columna Monto). */
  montoBruto?: number;
  /** Si false u omitido, no se ofrece cancelar aunque haya permiso. */
  cancelable?: boolean;
  /** Cobro múltiple consolidado: IDs reales a cancelar (misma clave). */
  pagoIds?: string[];
}

interface HistorialPagosTablaProps {
  filas: FilaHistorialPago[];
  loading?: boolean;
  titulo?: string;
  mensajeVacio?: string;
  maxHeightClass?: string;
  /** Sin borde superior ni padding extra (p. ej. dentro de un acordeón). */
  compacto?: boolean;
  /** Muestra botón de PDF cuando hay folio o id de nota. */
  mostrarAccionesNota?: boolean;
  /** Muestra la columna de quién registró el movimiento (egresos). */
  mostrarRealizadoPor?: boolean;
  /** Muestra botón cancelar en filas con cancelable !== false. */
  puedeCancelarPagos?: boolean;
  onCancelarPago?: (fila: FilaHistorialPago) => void;
  /** Orden inicial del listado (por defecto fecha más reciente). */
  ordenInicial?: OrdenHistorial;
  /** Si false, oculta el selector de ordenamiento. */
  mostrarOrdenamiento?: boolean;
  /** Acciones extra en el encabezado (p. ej. imprimir estado de cuenta). */
  accionesExtra?: ReactNode;
}

function BotonPdfNota({ fila }: { fila: FilaHistorialPago }) {
  const [cargando, setCargando] = useState(false);
  const ref = refNotaDesdeFilaHistorial(fila);

  if (!ref) return <span className="text-gray-300">—</span>;

  return (
    <button
      type="button"
      disabled={cargando}
      onClick={() => {
        setCargando(true);
        void abrirNotaPagoPdf(ref)
          .catch(() => {
            /* el usuario verá el error en consola; evitamos toast global aquí */
          })
          .finally(() => setCargando(false));
      }}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 text-[10px] font-bold hover:bg-gray-200 cursor-pointer disabled:opacity-50"
      title={
        fila.notaUnificadaId || fila.notaUnificadaFolio
          ? 'Ver / imprimir nota del pago'
          : 'Ver / imprimir nota de comprobante'
      }
    >
      {cargando ? <Loader2 className="w-3 h-3 animate-spin" /> : <Printer className="w-3 h-3" />}
      {fila.notaUnificadaId || fila.notaUnificadaFolio ? 'Nota' : 'PDF'}
    </button>
  );
}

export default function HistorialPagosTabla({
  filas,
  loading,
  titulo = 'Historial de pagos',
  mensajeVacio = 'Sin pagos registrados',
  maxHeightClass = 'max-h-[32rem]',
  compacto = false,
  mostrarAccionesNota = true,
  mostrarRealizadoPor = false,
  puedeCancelarPagos = false,
  onCancelarPago,
  ordenInicial = 'fecha-desc',
  mostrarOrdenamiento = true,
  accionesExtra,
}: HistorialPagosTablaProps) {
  const [orden, setOrden] = useState<OrdenHistorial>(ordenInicial);
  const filasSeguras = filas ?? [];
  const filasOrdenadas = useMemo(
    () => ordenarFilasHistorial(filasSeguras, orden),
    [filasSeguras, orden]
  );
  const mostrarDescuento = (filas ?? []).some((f) => f.descuento);
  const hayNotas =
    mostrarAccionesNota &&
    filasSeguras.some(
      (f) =>
        f.notaUnificadaId ||
        f.notaUnificadaFolio ||
        f.notaPagoId ||
        esFolioNotaComprobante(f.recibo) ||
        !!f.id
    );
  // Mostrar columna siempre que el módulo active cancelación (aunque alguna fila no sea cancelable).
  const hayCancelar = puedeCancelarPagos && Boolean(onCancelarPago);
  const mostrarSelectorOrden = mostrarOrdenamiento && !loading && filasSeguras.length > 1;
  const mostrarHeader = Boolean(titulo || mostrarSelectorOrden || accionesExtra);
  const scrollHistorial = filasSeguras.length > 6;

  return (
    <div className={compacto ? 'space-y-2' : 'pt-4 border-t border-gray-100 space-y-2'}>
      {mostrarHeader ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {titulo ? (
            <p className="text-xs font-black uppercase text-gray-400 tracking-wider">{titulo}</p>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {accionesExtra}
            {mostrarSelectorOrden ? (
              <SelectorOrdenHistorial value={orden} onChange={setOrden} />
            ) : null}
          </div>
        </div>
      ) : null}
      <div className="rounded-xl border border-gray-100 bg-gray-50/50 overflow-hidden">
        {loading ? (
          <p className="text-xs text-gray-400 py-6 text-center">Cargando historial…</p>
        ) : filasSeguras.length === 0 ? (
          <p className="text-xs text-gray-400 py-6 text-center">{mensajeVacio}</p>
        ) : (
          <div
            className={`overflow-x-auto ${
              scrollHistorial ? `${maxHeightClass} overflow-y-auto` : ''
            }`}
          >
            <table className="w-full text-xs">
              <thead className="bg-gray-100/80 sticky top-0">
                <tr className="text-gray-500 uppercase tracking-wider text-[9px]">
                  <th className="px-3 py-2 text-right font-black">Monto</th>
                  <th className="px-3 py-2 text-left font-black">Fecha de pago</th>
                  <th className="px-3 py-2 text-left font-black">Método de pago</th>
                  <th className="px-3 py-2 text-left font-black">Concepto</th>
                  {mostrarRealizadoPor ? (
                    <th className="px-3 py-2 text-left font-black">Realizó</th>
                  ) : null}
                  {mostrarDescuento && (
                    <th className="px-3 py-2 text-left font-black">Descuento</th>
                  )}
                  <th className="px-3 py-2 text-left font-black">Folio</th>
                  {hayNotas ? (
                    <th className="px-3 py-2 text-left font-black">Nota</th>
                  ) : null}
                  {hayCancelar ? (
                    <th className="px-3 py-2 text-left font-black">Acción</th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {filasOrdenadas.map((fila) => (
                  <tr key={fila.id} className="border-t border-gray-100 bg-white">
                    <td className="px-3 py-2 text-right font-bold text-gray-900 whitespace-nowrap">
                      {fila.montoBruto != null &&
                      fila.montoBruto > fila.monto &&
                      fila.descuento ? (
                        <span className="inline-flex flex-col items-end gap-0.5">
                          <span className="text-[10px] text-gray-400 line-through font-medium">
                            {formatMonto(fila.montoBruto)}
                          </span>
                          <span>{formatMonto(fila.monto)}</span>
                        </span>
                      ) : (
                        formatMonto(fila.monto)
                      )}
                    </td>
                    <td className="px-3 py-2 text-gray-700 whitespace-nowrap">
                      <span className="block font-semibold">{textoFechaPagoHistorial(fila)}</span>
                    </td>
                    <td className="px-3 py-2 text-gray-700 whitespace-nowrap">
                      {labelMetodoPago(fila.metodoPago)}
                    </td>
                    <td className="px-3 py-2 text-gray-600 max-w-[180px] truncate" title={fila.concepto}>
                      {fila.concepto}
                    </td>
                    {mostrarRealizadoPor ? (
                      <td
                        className="px-3 py-2 text-gray-700 max-w-[140px] truncate"
                        title={fila.realizadoPor || undefined}
                      >
                        {fila.realizadoPor?.trim() || '—'}
                      </td>
                    ) : null}
                    {mostrarDescuento && (
                      <td className="px-3 py-2 whitespace-nowrap">
                        {fila.descuento ? (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold"
                            title={`${fila.descuento.tipo}: ${formatMonto(fila.descuento.monto)}`}
                          >
                            {fila.descuento.tipo} · {formatMonto(fila.descuento.monto)}
                          </span>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                    )}
                    <td className="px-3 py-2 text-gray-500 font-mono text-[10px] whitespace-nowrap">
                      {fila.notaUnificadaFolio ? (
                        <span className="font-bold text-red-800" title="Nota del pago">
                          {fila.notaUnificadaFolio}
                        </span>
                      ) : (
                        folioPago(fila.id, fila.recibo)
                      )}
                    </td>
                    {hayNotas ? (
                      <td className="px-3 py-2 whitespace-nowrap">
                        <BotonPdfNota fila={fila} />
                      </td>
                    ) : null}
                    {hayCancelar ? (
                      <td className="px-3 py-2 whitespace-nowrap">
                        {fila.cancelable !== false ? (
                          <button
                            type="button"
                            onClick={() => onCancelarPago?.(fila)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 text-red-700 text-[10px] font-bold hover:bg-red-100 cursor-pointer border border-red-100"
                            title="Cancelar pago (requiere clave de autorización)"
                          >
                            <Ban className="w-3 h-3" />
                            Cancelar
                          </button>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                    ) : null}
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
