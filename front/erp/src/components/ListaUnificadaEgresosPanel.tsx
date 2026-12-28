/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { ApiService } from '../api';
import type { OrigenNotaPago } from '../api/notasPagoMappers';
import type { User } from '../types';
import type { FilaHistorialPago } from './HistorialPagosTabla';
import HistorialPagosTabla from './HistorialPagosTabla';
import BuscarNotaPagoPorFolio from './BuscarNotaPagoPorFolio';
import CancelarPagoModal, { type CancelarPagoTarget } from './CancelarPagoModal';
import { formatMonto, registroPerteneceOrigenEgreso } from '../constants/pagos';
import { consolidarFilasPorNotaUnificada } from '../utils/historialPagosDisplay';
import { List } from 'lucide-react';

interface ListaUnificadaEgresosPanelProps {
  sedeId: string;
  conceptoPresetIds: readonly string[];
  /** Filtra egresos del módulo (academia / torneos). */
  origen: OrigenNotaPago;
  titulo?: string;
  refreshKey?: number;
  user?: User;
  onMessage?: (text: string, type: 'success' | 'error') => void;
}

export default function ListaUnificadaEgresosPanel({
  sedeId,
  origen,
  titulo = 'Historial de egresos',
  refreshKey = 0,
  onMessage,
}: ListaUnificadaEgresosPanelProps) {
  const [loading, setLoading] = useState(false);
  const [registros, setRegistros] = useState<
    Awaited<ReturnType<typeof ApiService.getRegistrosFinancieros>>
  >([]);
  const [cancelarTarget, setCancelarTarget] = useState<CancelarPagoTarget | null>(null);

  // La clave de autorización es el control; quien ve el historial puede solicitar la cancelación.
  const puedeCancelar = true;

  const loadRegistros = useCallback(async () => {
    if (!sedeId) return;
    setLoading(true);
    try {
      const [todos, notas] = await Promise.all([
        ApiService.getRegistrosFinancieros(sedeId, 'gasto'),
        ApiService.listNotasPago({
          sedeId,
          tipoComprobante: 'EGRESO',
        }).catch(() => []),
      ]);

      const origenPorNotaId = new Map(
        notas.map((n) => [n.id, n.origen] as const)
      );
      const origenPorMovimientoId = new Map(
        notas
          .filter((n) => n.movimientoId)
          .map((n) => [String(n.movimientoId), n.origen] as const)
      );

      setRegistros(
        todos
          .map((r) => {
            if (r.origen) return r;
            const desdeNota =
              (r.notaPagoId ? origenPorNotaId.get(r.notaPagoId) : undefined) ??
              origenPorMovimientoId.get(r.id);
            return desdeNota ? { ...r, origen: desdeNota } : r;
          })
          .filter((r) => registroPerteneceOrigenEgreso(r, origen))
          .sort(
            (a, b) =>
              b.fecha.localeCompare(a.fecha) || b.creadoEn.localeCompare(a.creadoEn)
          )
      );
    } catch {
      setRegistros([]);
    } finally {
      setLoading(false);
    }
  }, [sedeId, origen]);

  useEffect(() => {
    void loadRegistros();
  }, [loadRegistros, refreshKey]);

  const total = useMemo(
    () => registros.reduce((acc, r) => acc + r.monto, 0),
    [registros]
  );

  const filasHistorial = useMemo(
    () =>
      consolidarFilasPorNotaUnificada(
        registros.map((r) => ({
          id: r.id,
          monto: r.monto,
          fecha: r.fecha,
          metodoPago: r.metodoPago,
          concepto: r.concepto,
          realizadoPor: r.registradoPor,
          recibo: r.recibo,
          notaPagoId: r.notaPagoId,
          notaUnificadaId: r.notaUnificadaId,
          notaUnificadaFolio: r.notaUnificadaFolio,
          creadoEn: r.creadoEn,
        }))
      ),
    [registros]
  );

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
    <div className="p-5 sm:p-6 space-y-4 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-red-50 text-red-700 flex items-center justify-center shrink-0">
            <List className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-black text-gray-800">{titulo}</h4>
            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">
              Historial completo · todos los meses
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
            Total acumulado
          </p>
          <p className="text-lg font-black text-red-700">{formatMonto(total)}</p>
          <p className="text-[10px] text-gray-400 font-bold">
            {filasHistorial.length}{' '}
            {filasHistorial.length === 1 ? 'transacción' : 'transacciones'}
          </p>
        </div>
      </div>

      <BuscarNotaPagoPorFolio sedeId={sedeId} origen={origen} />

      <HistorialPagosTabla
        titulo="Detalle de egresos"
        mostrarRealizadoPor
        mensajeVacio="Sin egresos registrados en esta categoría"
        loading={loading}
        maxHeightClass="max-h-[32rem]"
        filas={filasHistorial}
        puedeCancelarPagos={puedeCancelar}
        onCancelarPago={handleSolicitarCancelar}
      />

      <CancelarPagoModal
        target={cancelarTarget}
        onClose={() => setCancelarTarget(null)}
        onCancelado={(mensaje) => {
          setCancelarTarget(null);
          void loadRegistros();
          onMessage?.(mensaje || 'Egreso cancelado correctamente.', 'success');
        }}
        onError={(mensaje) => onMessage?.(mensaje, 'error')}
      />
    </div>
  );
}
