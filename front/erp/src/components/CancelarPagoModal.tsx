/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cancela un pago/egreso.
 * - Admin/coord: aplica al momento (sin clave).
 * - Resto: envía solicitud pendiente de autorización.
 */

import { useState, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Loader2, AlertTriangle, Bell } from 'lucide-react';
import { ApiService } from '../api';
import type { TipoPagoCancelable } from '../api/clavesCancelacionMappers';
import { useSession } from '../auth/AuthProvider';
import { formatMonto } from '../constants/pagos';
import { formatFechaPago } from '../utils/historialPagosDisplay';
import { canAutorizarDescuentoCobro } from '../utils/roles';
import ErrorAlertModal, { mensajeErrorPago } from './ErrorAlertModal';

export interface CancelarPagoTarget {
  pagoId: string;
  pagoIds?: string[];
  tipo: TipoPagoCancelable;
  monto: number;
  fecha: string;
  concepto: string;
  equipoId?: string;
  sedeId?: string;
  origenModulo?: 'ACADEMIA' | 'TORNEO' | 'CURSO_VERANO' | 'RENTA_CANCHA';
  montoDescuento?: number;
}

interface CancelarPagoModalProps {
  target: CancelarPagoTarget | null;
  onClose: () => void;
  onCancelado: (mensaje?: string) => void;
  onError?: (mensaje: string) => void;
}

export default function CancelarPagoModal({
  target,
  onClose,
  onCancelado,
  onError,
}: CancelarPagoModalProps) {
  const { session } = useSession();
  const cancelaDirecto = Boolean(
    session?.user && canAutorizarDescuentoCobro(session.user)
  );
  const [motivo, setMotivo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alertError, setAlertError] = useState<string | null>(null);

  const esEgreso = target?.tipo === 'EGRESO';
  const entidad = esEgreso ? 'egreso' : 'pago';

  const reset = () => {
    setMotivo('');
    setError(null);
    setSubmitting(false);
  };

  const handleClose = () => {
    if (submitting) return;
    reset();
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!target) return;
    const motivoTrim = motivo.trim();
    if (motivoTrim.length > 0 && motivoTrim.length < 3) {
      setError('El motivo debe tener al menos 3 caracteres.');
      return;
    }

    const ids = [
      ...new Set(
        (target.pagoIds?.length ? target.pagoIds : [target.pagoId]).filter(Boolean)
      ),
    ];
    if (ids.length === 0) {
      setError(`Falta el ID del ${entidad}.`);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      // Admin/coord → POST /pagos/cancelar (directo).
      // Cajero → solicitud pendiente (mismo endpoint; backend decide).
      const res = await ApiService.cancelarPago({
        tipo: target.tipo,
        pagoId: ids[0]!,
        pagoIds: ids.length > 1 ? ids : undefined,
        equipoId: target.equipoId,
        motivo: motivoTrim || undefined,
        concepto: target.concepto,
        monto: target.monto,
        montoDescuento: target.montoDescuento,
        fechaPago: target.fecha || undefined,
        sedeId: target.sedeId,
        origenModulo: target.origenModulo,
      });
      reset();
      onClose();
      const estado = (res.estado || '').toUpperCase();
      const aplicado =
        cancelaDirecto || estado === 'APROBADA' || /cancelad/i.test(res.mensaje || '');
      onCancelado(
        res.mensaje ||
          (aplicado
            ? esEgreso
              ? 'Egreso cancelado.'
              : 'Pago cancelado.'
            : 'Solicitud enviada. Un admin o coordinador debe autorizarla.')
      );
    } catch (err: unknown) {
      const msg = mensajeErrorPago(
        err,
        esEgreso
          ? 'No se pudo cancelar el egreso.'
          : 'No se pudo cancelar el pago.'
      );
      setSubmitting(false);
      setError(msg);
      setAlertError(msg);
      onError?.(msg);
    }
  };

  return (
    <>
      <AnimatePresence>
        {target ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/50"
            onClick={handleClose}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="cancelar-pago-titulo"
              className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-gray-100 overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-amber-50/90">
                <div className="flex items-center gap-2 text-amber-950">
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                  <h2
                    id="cancelar-pago-titulo"
                    className="text-sm font-black uppercase tracking-wide"
                  >
                    {cancelaDirecto
                      ? esEgreso
                        ? 'Cancelar egreso'
                        : 'Cancelar pago'
                      : esEgreso
                        ? 'Solicitar cancelación de egreso'
                        : 'Solicitar cancelación'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={submitting}
                  className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-white/80 cursor-pointer disabled:opacity-50"
                  aria-label="Cerrar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-5 space-y-4">
                <div className="rounded-xl border border-gray-100 bg-gray-50/80 p-3 text-xs space-y-1">
                  <p className="font-bold text-gray-800">{target.concepto}</p>
                  <p className="text-gray-600">
                    {formatMonto(target.monto)} · {formatFechaPago(target.fecha)}
                  </p>
                </div>

                {cancelaDirecto ? (
                  <p className="text-xs text-gray-600 leading-relaxed">
                    La cancelación se aplica <strong>de inmediato</strong>. No requiere
                    autorización ni clave.
                  </p>
                ) : (
                  <p className="text-xs text-gray-600 leading-relaxed flex gap-2">
                    <Bell className="w-4 h-4 shrink-0 text-amber-700 mt-0.5" />
                    <span>
                      Se notificará a administración/coordinación. El {entidad}{' '}
                      <strong>no se cancela</strong> hasta que lo autoricen. El corte de caja
                      queda bloqueado mientras haya cancelaciones pendientes.
                    </span>
                  </p>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="motivo-cancelar-pago"
                    className="text-[10px] font-black uppercase text-gray-500 tracking-wider"
                  >
                    Motivo (recomendado)
                  </label>
                  <textarea
                    id="motivo-cancelar-pago"
                    rows={2}
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                    disabled={submitting}
                    placeholder={
                      esEgreso
                        ? 'Ej. egreso duplicado, error de caja…'
                        : 'Ej. error de caja, pago duplicado…'
                    }
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm resize-none focus:ring-2 focus:ring-amber-200 focus:border-amber-300 outline-none disabled:opacity-50"
                  />
                </div>

                {error ? (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                    {error}
                  </p>
                ) : null}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleClose}
                    disabled={submitting}
                    className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-bold text-gray-600 hover:bg-gray-50 cursor-pointer disabled:opacity-50"
                  >
                    Volver
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    {cancelaDirecto ? 'Cancelar ahora' : 'Enviar solicitud'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <ErrorAlertModal
        message={alertError}
        title={cancelaDirecto ? 'No se pudo cancelar' : 'No se pudo solicitar la cancelación'}
        onClose={() => setAlertError(null)}
      />
    </>
  );
}
