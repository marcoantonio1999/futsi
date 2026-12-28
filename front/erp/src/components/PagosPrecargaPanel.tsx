/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Inbox de precargas (Club Naval): confirmar → pago verificado, o cancelar.
 */

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardList, Loader2, XCircle } from 'lucide-react';
import { ApiService } from '../api';
import type { PagoPrecargaItem } from '../api/services/pagosAcademiaService';
import { formatMonto } from '../constants/pagos';
import { labelMetodoPago } from '../utils/historialPagosDisplay';

interface PagosPrecargaPanelProps {
  sedeId: string;
  sedeNombre: string;
  showMsg: (text: string, type: 'success' | 'error') => void;
  onCambio?: () => void;
  refreshKey?: number;
}

function fechaCorta(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  return d.toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function PagosPrecargaPanel({
  sedeId,
  sedeNombre,
  showMsg,
  onCambio,
  refreshKey = 0,
}: PagosPrecargaPanelProps) {
  const [filtro, setFiltro] = useState<'PENDIENTE' | 'CONFIRMADO' | 'CANCELADO' | 'TODOS'>(
    'PENDIENTE'
  );
  const [items, setItems] = useState<PagoPrecargaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [accionId, setAccionId] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!sedeId) return;
    setLoading(true);
    setError('');
    try {
      const lista = await ApiService.listarPagosPrecarga({ sedeId, estado: filtro });
      setItems(lista);
    } catch (err: unknown) {
      setItems([]);
      setError(err instanceof Error ? err.message : 'No se pudieron cargar las precargas.');
    } finally {
      setLoading(false);
    }
  }, [sedeId, filtro]);

  useEffect(() => {
    void cargar();
  }, [cargar, refreshKey]);

  const confirmar = async (id: string) => {
    setAccionId(`confirmar-${id}`);
    setError('');
    try {
      await ApiService.confirmarPagoPrecarga(id);
      showMsg('Pago confirmado y registrado como verificado.', 'success');
      onCambio?.();
      await cargar();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo confirmar la precarga.');
    } finally {
      setAccionId(null);
    }
  };

  const cancelar = async (id: string) => {
    setAccionId(`cancelar-${id}`);
    setError('');
    try {
      await ApiService.cancelarPagoPrecarga(id);
      showMsg('Precarga cancelada.', 'success');
      onCambio?.();
      await cargar();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo cancelar la precarga.');
    } finally {
      setAccionId(null);
    }
  };

  return (
    <section className="w-full bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 space-y-3">
        <div>
          <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-sky-700" />
            Precargas · {sedeNombre}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Pagos capturados sin afectar caja ni adeudos. Al confirmar se registran como pagos
            verificados.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['PENDIENTE', 'Pendientes'],
              ['CONFIRMADO', 'Confirmados'],
              ['CANCELADO', 'Cancelados'],
              ['TODOS', 'Todos'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFiltro(id)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                filtro === id
                  ? 'bg-sky-700 text-white border-sky-700'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-sky-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="mx-5 mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      ) : null}

      <div className="p-4 sm:p-5">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-slate-500 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            Cargando precargas…
          </div>
        ) : items.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-10">
            No hay precargas {filtro === 'TODOS' ? '' : filtro.toLowerCase() + 's '}en esta sede.
          </p>
        ) : (
          <ul className="space-y-3">
            {items.map((item) => {
              const pendiente = item.estado === 'PENDIENTE';
              const busy = accionId?.endsWith(item.id);
              return (
                <li
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-black text-slate-900">
                        {item.alumnoNombre || 'Alumno'}
                        {item.numeroCliente ? (
                          <span className="ml-2 text-[11px] font-bold text-slate-500">
                            #{item.numeroCliente}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-xs text-slate-600">
                        {item.concepto}
                        {item.mesAplicado ? ` · ${item.mesAplicado}` : ''}
                      </p>
                      <p className="text-sm font-black text-emerald-800">
                        {formatMonto(item.monto)}
                        {item.montoDescuento > 0 ? (
                          <span className="ml-2 text-[11px] font-bold text-violet-700">
                            desc. {formatMonto(item.montoDescuento)}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {labelMetodoPago(item.metodoPago as 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA')}{' '}
                        · {fechaCorta(item.fechaPago)} · precargó{' '}
                        {item.registradoPor.nombre || '—'} · {fechaCorta(item.createdAt)}
                      </p>
                      {item.estado !== 'PENDIENTE' ? (
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          {item.estado}
                          {item.confirmadoPor?.nombre
                            ? ` · ${item.confirmadoPor.nombre}`
                            : ''}
                        </p>
                      ) : null}
                    </div>
                    {pendiente ? (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={Boolean(busy)}
                          onClick={() => void confirmar(item.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-black bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-60"
                        >
                          {accionId === `confirmar-${item.id}` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          Confirmar
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busy)}
                          onClick={() => void cancelar(item.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-black border border-slate-300 text-slate-700 hover:bg-white disabled:opacity-60"
                        >
                          {accionId === `cancelar-${item.id}` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" />
                          )}
                          Cancelar
                        </button>
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
