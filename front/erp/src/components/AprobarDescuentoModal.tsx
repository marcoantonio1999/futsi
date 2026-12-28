/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Modal: cajero ingresa la clave personal de un admin/coordinador
 * para aprobar descuento (inscripción tardía academia / alta tardía torneo).
 */

import { useState, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Loader2, KeyRound, Percent } from 'lucide-react';
import { formatMonto } from '../constants/pagos';

export interface AprobarDescuentoContext {
  titulo: string;
  detalle: string;
  montoDescuento: number;
  montoCobro?: number;
}

interface AprobarDescuentoModalProps {
  open: boolean;
  context: AprobarDescuentoContext | null;
  onClose: () => void;
  /** Devuelve la clave ingresada para continuar el cobro. */
  onAprobado: (claveAutorizacion: string) => void | Promise<void>;
}

export default function AprobarDescuentoModal({
  open,
  context,
  onClose,
  onAprobado,
}: AprobarDescuentoModalProps) {
  const [clave, setClave] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const reset = () => {
    setClave('');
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
    const claveTrim = clave.trim();
    if (!claveTrim) {
      setError('Ingresa la clave personal del administrador o coordinador.');
      return;
    }
    if (claveTrim.length < 8) {
      setError('La clave debe tener al menos 8 caracteres.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onAprobado(claveTrim);
      reset();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo validar la llave.');
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && context ? (
        <motion.div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/40"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={handleClose}
        >
          <motion.form
            onSubmit={(e) => void handleSubmit(e)}
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-amber-100 overflow-hidden"
          >
            <div className="px-5 py-4 bg-gradient-to-r from-amber-700 to-orange-800 text-white flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                  <Percent className="w-4 h-4" />
                  Aprobar descuento
                </p>
                <p className="text-sm font-bold mt-1">{context.titulo}</p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <p className="text-xs text-gray-600 leading-relaxed">{context.detalle}</p>
              <div className="rounded-xl border border-amber-100 bg-amber-50/60 px-3 py-2 text-xs space-y-1">
                <p>
                  Descuento:{' '}
                  <strong className="text-amber-900">{formatMonto(context.montoDescuento)}</strong>
                </p>
                {context.montoCobro != null && context.montoCobro > 0 ? (
                  <p>
                    Cobro neto:{' '}
                    <strong className="text-gray-800">{formatMonto(context.montoCobro)}</strong>
                  </p>
                ) : null}
              </div>

              <label className="block text-[10px] font-bold text-gray-500 uppercase">
                Llave de autorización
                <div className="relative mt-1">
                  <KeyRound className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-amber-700" />
                  <input
                    type="password"
                    autoComplete="off"
                    value={clave}
                    onChange={(e) => setClave(e.target.value)}
                    disabled={submitting}
                    placeholder="Clave personal admin/coord"
                    className="w-full pl-8 pr-3 py-2.5 border border-amber-200 rounded-xl text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-amber-300"
                  />
                </div>
              </label>

              {error ? (
                <p className="text-[11px] text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                  {error}
                </p>
              ) : (
                <p className="text-[10px] text-gray-500">
                  Usa la clave personal del administrador o coordinador (Gerencia → Mi clave
                  autorización).
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={submitting}
                  className="px-3 py-2 text-xs font-bold text-gray-600 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting || clave.trim().length < 8}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
                >
                  {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
                  Autorizar y cobrar
                </button>
              </div>
            </div>
          </motion.form>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
