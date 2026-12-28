/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Snackbar global «Deshacer» con cuenta atrás.
 * - Acción ya aplicada (p. ej. inactivar): onUndo revierte al expirar o al descartar.
 * - Acción diferida (p. ej. cancelar pago): onCommit corre al expirar; Deshacer la cancela.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Undo2, Loader2 } from 'lucide-react';

const DEFAULT_DURATION_MS = 8000;

export type OfferUndoOptions = {
  message: string;
  /** Por defecto 8 s. */
  durationMs?: number;
  /** Se ejecuta si el usuario pulsa Deshacer. */
  onUndo?: () => void | Promise<void>;
  /**
   * Si existe, la acción aún no se aplicó: se ejecuta al agotar el tiempo
   * (o al ofrecer otra acción undo). Deshacer evita este commit.
   */
  onCommit?: () => void | Promise<void>;
  /** Tras un undo/commit fallido. */
  onError?: (err: unknown) => void;
};

type UndoState = {
  id: number;
  message: string;
  durationMs: number;
  startedAt: number;
  onUndo?: () => void | Promise<void>;
  onCommit?: () => void | Promise<void>;
  onError?: (err: unknown) => void;
};

type UndoContextValue = {
  offerUndo: (opts: OfferUndoOptions) => void;
  dismissUndo: () => void;
};

const UndoContext = createContext<UndoContextValue | null>(null);

export function useUndo(): UndoContextValue {
  const ctx = useContext(UndoContext);
  if (!ctx) {
    throw new Error('useUndo debe usarse dentro de <UndoProvider>.');
  }
  return ctx;
}

/** Versión segura: no falla fuera del provider (no-op). */
export function useUndoOptional(): UndoContextValue | null {
  return useContext(UndoContext);
}

export function UndoProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<UndoState | null>(null);
  const [progress, setProgress] = useState(1);
  const [busy, setBusy] = useState(false);
  const activeRef = useRef<UndoState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);
  const idRef = useRef(0);
  const flushedRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (timerRef.current != null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const runCommit = useCallback(async (state: UndoState) => {
    if (!state.onCommit || flushedRef.current) return;
    flushedRef.current = true;
    setBusy(true);
    try {
      await state.onCommit();
    } catch (err) {
      state.onError?.(err);
    } finally {
      setBusy(false);
      setActive(null);
      activeRef.current = null;
    }
  }, []);

  const schedule = useCallback(
    (state: UndoState) => {
      clearTimers();
      flushedRef.current = false;
      activeRef.current = state;
      setActive(state);
      setProgress(1);

      const tick = () => {
        const elapsed = Date.now() - state.startedAt;
        const left = Math.max(0, 1 - elapsed / state.durationMs);
        setProgress(left);
        if (left > 0 && activeRef.current?.id === state.id) {
          rafRef.current = requestAnimationFrame(tick);
        }
      };
      rafRef.current = requestAnimationFrame(tick);

      timerRef.current = setTimeout(() => {
        if (state.onCommit) {
          void runCommit(state);
          return;
        }
        // Acción ya aplicada: solo cierra la ventana de undo.
        setActive(null);
        activeRef.current = null;
      }, state.durationMs);
    },
    [clearTimers, runCommit]
  );

  const flushPendingCommit = useCallback(async () => {
    const cur = activeRef.current;
    if (!cur?.onCommit || flushedRef.current) {
      clearTimers();
      setActive(null);
      activeRef.current = null;
      return;
    }
    clearTimers();
    await runCommit(cur);
  }, [clearTimers, runCommit]);

  const offerUndo = useCallback(
    (opts: OfferUndoOptions) => {
      void (async () => {
        await flushPendingCommit();
        idRef.current += 1;
        schedule({
          id: idRef.current,
          message: opts.message,
          durationMs: opts.durationMs ?? DEFAULT_DURATION_MS,
          startedAt: Date.now(),
          onUndo: opts.onUndo,
          onCommit: opts.onCommit,
          onError: opts.onError,
        });
      })();
    },
    [flushPendingCommit, schedule]
  );

  const dismissUndo = useCallback(() => {
    void flushPendingCommit();
  }, [flushPendingCommit]);

  const handleUndoClick = useCallback(async () => {
    const cur = activeRef.current;
    if (!cur || busy) return;
    clearTimers();
    flushedRef.current = true;
    setBusy(true);
    try {
      await cur.onUndo?.();
    } catch (err) {
      cur.onError?.(err);
    } finally {
      setBusy(false);
      setActive(null);
      activeRef.current = null;
    }
  }, [busy, clearTimers]);

  useEffect(() => {
    return () => {
      clearTimers();
      // No auto-commit al desmontar (StrictMode / navegación): más seguro.
      activeRef.current = null;
    };
  }, [clearTimers]);

  const value = useMemo(() => ({ offerUndo, dismissUndo }), [offerUndo, dismissUndo]);

  const secondsLeft = active
    ? Math.max(1, Math.ceil((progress * active.durationMs) / 1000))
    : 0;

  return (
    <UndoContext.Provider value={value}>
      {children}
      <AnimatePresence>
        {active ? (
          <motion.div
            key={active.id}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="fixed bottom-5 left-1/2 z-[100] w-[min(440px,calc(100vw-1.5rem))] -translate-x-1/2"
            role="status"
            aria-live="polite"
          >
            <div className="relative overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 text-white shadow-2xl shadow-slate-900/40">
              <div
                className="absolute inset-x-0 bottom-0 h-1 bg-emerald-500/90 origin-left transition-[transform] duration-100 ease-linear"
                style={{ transform: `scaleX(${progress})` }}
              />
              <div className="flex items-center gap-3 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold leading-snug text-white/95">{active.message}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {active.onCommit
                      ? `Se confirma en ${secondsLeft}s`
                      : `Deshacer disponible ${secondsLeft}s`}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleUndoClick()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-black uppercase tracking-wide text-slate-900 hover:bg-emerald-50 disabled:opacity-60 cursor-pointer"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Undo2 className="h-3.5 w-3.5" />
                  )}
                  Undo
                </button>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </UndoContext.Provider>
  );
}
