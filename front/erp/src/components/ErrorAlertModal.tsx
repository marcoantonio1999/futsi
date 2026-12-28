/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Aviso amigable cuando el API rechaza un pago (p. ej. monto que excede el adeudo).
 */

import { motion, AnimatePresence } from 'motion/react';
import { AlertCircle, Info, X } from 'lucide-react';
import { formatMonto } from '../constants/pagos';

interface ErrorAlertModalProps {
  message: string | null;
  title?: string;
  /** Monto sugerido para corregir (adeudo / pendiente del grupo). */
  suggestedMonto?: number | null;
  onUsarSugerido?: (monto: number) => void;
  onClose: () => void;
}

export function esErrorMontoPago(message: string): boolean {
  return /excede|exced|supera|mayor|pendiente|adeudo|m[aá]ximo|no puede|monto|abono|saldo/i.test(
    message
  );
}

export function tituloErrorPago(message: string): string {
  if (esErrorMontoPago(message)) return 'Revisa el monto';
  return 'No se pudo registrar el pago';
}

export function hintErrorPago(message: string): string | null {
  if (!esErrorMontoPago(message)) return null;
  return 'Puedes bajar el monto al pendiente, registrar un abono parcial o aplicar un descuento si corresponde.';
}

/** Extrae el mensaje legible de un error de registro de pago. */
export function mensajeErrorPago(err: unknown, fallback = 'No se pudo registrar el pago.'): string {
  let raw = '';
  if (err instanceof Error && err.message.trim()) raw = err.message.trim();
  else if (typeof err === 'string' && err.trim()) raw = err.trim();
  else return fallback;

  return raw
    .replace(/^Error:\s*/i, '')
    .replace(/^HTTP Error \d+:\s*/i, '')
    .replace(/^Bad Request\.?\s*/i, '')
    .trim() || fallback;
}

export default function ErrorAlertModal({
  message,
  title,
  suggestedMonto,
  onUsarSugerido,
  onClose,
}: ErrorAlertModalProps) {
  if (!message) return null;

  const esMonto = esErrorMontoPago(message);
  const titulo = title ?? tituloErrorPago(message);
  const hint = hintErrorPago(message);
  const sugerido =
    suggestedMonto != null && Number.isFinite(suggestedMonto) && suggestedMonto > 0
      ? suggestedMonto
      : null;

  const estilos = esMonto
    ? {
        header: 'border-amber-100 bg-amber-50/90',
        title: 'text-amber-950',
        icon: 'text-amber-600',
        close: 'text-amber-700 hover:bg-amber-100',
        hint: 'bg-amber-50 border-amber-100 text-amber-900',
        primary: 'bg-amber-600 hover:bg-amber-700',
        secondary: 'border-amber-200 text-amber-900 hover:bg-amber-50',
        Icon: Info,
      }
    : {
        header: 'border-red-100 bg-red-50/80',
        title: 'text-red-900',
        icon: 'text-red-600',
        close: 'text-red-700 hover:bg-red-100',
        hint: 'bg-red-50 border-red-100 text-red-800',
        primary: 'bg-red-600 hover:bg-red-700',
        secondary: 'border-red-200 text-red-800 hover:bg-red-50',
        Icon: AlertCircle,
      };

  const Icon = estilos.Icon;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/40"
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.96, opacity: 0, y: 8 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.96, opacity: 0, y: 8 }}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="error-alert-titulo"
          aria-describedby="error-alert-mensaje"
          className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-gray-100 overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className={`flex items-center justify-between px-5 py-4 border-b ${estilos.header}`}>
            <div className={`flex items-center gap-2 ${estilos.title}`}>
              <Icon className={`w-5 h-5 shrink-0 ${estilos.icon}`} />
              <h2 id="error-alert-titulo" className="text-sm font-black">
                {titulo}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className={`p-1.5 rounded-lg cursor-pointer ${estilos.close}`}
              aria-label="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="px-5 py-5 space-y-4">
            <p
              id="error-alert-mensaje"
              className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap"
            >
              {message}
            </p>

            {hint ? (
              <p className={`text-xs leading-relaxed rounded-xl border px-3 py-2.5 ${estilos.hint}`}>
                {hint}
              </p>
            ) : null}

            <div className="flex flex-col sm:flex-row gap-2">
              {sugerido != null && onUsarSugerido ? (
                <button
                  type="button"
                  onClick={() => {
                    onUsarSugerido(sugerido);
                    onClose();
                  }}
                  className={`flex-1 py-2.5 rounded-xl text-white text-sm font-bold cursor-pointer ${estilos.primary}`}
                >
                  Usar {formatMonto(sugerido)}
                </button>
              ) : null}
              <button
                type="button"
                onClick={onClose}
                className={`flex-1 py-2.5 rounded-xl border text-sm font-bold cursor-pointer ${
                  sugerido != null && onUsarSugerido
                    ? estilos.secondary
                    : `${estilos.primary} text-white border-transparent`
                }`}
              >
                {sugerido != null && onUsarSugerido ? 'Lo ajusto yo' : 'Entendido'}
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
