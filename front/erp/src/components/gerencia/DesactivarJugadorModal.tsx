/**
 * Modal para indicar el motivo al desactivar un jugador.
 */

import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, X } from 'lucide-react';

interface DesactivarJugadorModalProps {
  open: boolean;
  nombreJugador: string;
  submitting?: boolean;
  onClose: () => void;
  onConfirm: (comentarios: string) => void;
}

export default function DesactivarJugadorModal({
  open,
  nombreJugador,
  submitting = false,
  onClose,
  onConfirm,
}: DesactivarJugadorModalProps) {
  const [comentarios, setComentarios] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setComentarios('');
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trim = comentarios.trim();
    if (!trim) {
      setError('Escribe el motivo de la baja.');
      return;
    }
    if (trim.length > 1000) {
      setError('El motivo no puede superar 1000 caracteres.');
      return;
    }
    onConfirm(trim);
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/40">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="desactivar-jugador-title"
        className="w-full max-w-md rounded-2xl bg-white shadow-xl border border-gray-100 overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-gray-100">
          <div>
            <h2
              id="desactivar-jugador-title"
              className="text-sm font-black text-gray-900"
            >
              Dar de baja
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Indica por qué se da de baja a{' '}
              <span className="font-semibold text-gray-700">{nombreJugador}</span>.
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 cursor-pointer disabled:opacity-40"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="px-4 py-3 space-y-3">
          <label className="block">
            <span className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
              Motivo / comentarios
            </span>
            <textarea
              value={comentarios}
              onChange={(e) => {
                setComentarios(e.target.value);
                if (error) setError(null);
              }}
              rows={4}
              maxLength={1000}
              disabled={submitting}
              placeholder="Ej. Baja temporal por lesión, cambio de sede, solicitud del tutor…"
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-800 placeholder:text-gray-300 focus:outline-none focus:ring-2 focus:ring-betis-green/30 focus:border-betis-green resize-y min-h-[96px]"
              autoFocus
            />
            <span className="mt-1 block text-right text-[10px] text-gray-400">
              {comentarios.trim().length}/1000
            </span>
          </label>
          {error ? <p className="text-xs font-semibold text-red-600">{error}</p> : null}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-3 py-2 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-100 cursor-pointer disabled:opacity-40"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !comentarios.trim()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black text-white bg-gray-800 hover:bg-gray-900 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              Dar de baja
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
