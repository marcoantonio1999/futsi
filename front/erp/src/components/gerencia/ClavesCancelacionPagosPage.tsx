/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Gerencia → Clave personal de autorización (admin / coordinador).
 */

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { User } from '../../types';
import { ApiService } from '../../api';
import { motion, AnimatePresence } from 'motion/react';
import {
  KeyRound,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Shield,
  RefreshCw,
  Eye,
  EyeOff,
  Copy,
} from 'lucide-react';

interface ClavesCancelacionPagosPageProps {
  user: User;
}

function fmtFechaHora(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('es-MX', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

export default function ClavesCancelacionPagosPage({ user }: ClavesCancelacionPagosPageProps) {
  const [configurada, setConfigurada] = useState(false);
  const [actualizadaAt, setActualizadaAt] = useState<string | null>(null);
  const [claveVisible, setClaveVisible] = useState<string | null>(null);
  const [mostrarClave, setMostrarClave] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [claveActual, setClaveActual] = useState('');
  const [claveNueva, setClaveNueva] = useState('');
  const [claveConfirmar, setClaveConfirmar] = useState('');
  const [actionMessage, setActionMessage] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);

  const showMsg = (text: string, type: 'success' | 'error') => {
    setActionMessage({ text, type });
    window.setTimeout(() => setActionMessage(null), 6000);
  };

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const estado = await ApiService.estadoMiClaveAutorizacion();
      setConfigurada(Boolean(estado.configurada));
      setActualizadaAt(estado.actualizadaAt ?? null);
      setClaveVisible(estado.clave ?? estado.clavePorDefecto ?? null);
    } catch (err: unknown) {
      showMsg(
        err instanceof Error ? err.message : 'No se pudo cargar el estado de tu clave.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nueva = claveNueva.trim();
    const confirmar = claveConfirmar.trim();
    if (nueva.length < 8) {
      showMsg('La clave debe tener al menos 8 caracteres.', 'error');
      return;
    }
    if (nueva !== confirmar) {
      showMsg('La confirmación no coincide con la clave nueva.', 'error');
      return;
    }
    if (configurada && !claveActual.trim()) {
      showMsg('Ingresa tu clave actual para poder cambiarla.', 'error');
      return;
    }

    setSaving(true);
    try {
      const estado = await ApiService.establecerMiClaveAutorizacion({
        claveNueva: nueva,
        ...(configurada ? { claveActual: claveActual.trim() } : {}),
      });
      setConfigurada(Boolean(estado.configurada));
      setActualizadaAt(estado.actualizadaAt ?? null);
      setClaveVisible(estado.clave ?? nueva);
      setMostrarClave(true);
      setClaveActual('');
      setClaveNueva('');
      setClaveConfirmar('');
      showMsg(
        configurada
          ? 'Clave de autorización actualizada.'
          : 'Clave configurada. Úsala para autorizar cancelaciones y descuentos.',
        'success'
      );
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo guardar la clave.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="w-full max-w-xl mx-auto bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-emerald-700" />
            Mi clave de autorización
          </h1>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Consulta o cambia tu clave personal. Sirve para autorizar cancelaciones y descuentos.
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Sesión: {user.nombre}</p>
        </div>
        <button
          type="button"
          onClick={() => void cargar()}
          disabled={loading}
          className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          title="Actualizar"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <AnimatePresence>
        {actionMessage ? (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className={`mx-5 mt-4 px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 ${
              actionMessage.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-100'
                : 'bg-red-50 text-red-800 border border-red-100'
            }`}
          >
            {actionMessage.type === 'success' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            )}
            {actionMessage.text}
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="p-5 space-y-4">
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500 py-8 justify-center">
            <Loader2 className="w-4 h-4 animate-spin" /> Cargando…
          </div>
        ) : (
          <>
            <div
              className={`rounded-xl border px-3 py-2.5 text-xs flex items-center gap-2 ${
                configurada
                  ? 'bg-emerald-50 border-emerald-100 text-emerald-900'
                  : 'bg-amber-50 border-amber-100 text-amber-900'
              }`}
            >
              <Shield className="w-4 h-4 shrink-0" />
              <div>
                <p className="font-bold">
                  {configurada ? 'Clave personal activa' : 'Aún no tienes clave'}
                </p>
                <p className="opacity-80">
                  {configurada
                    ? `Última actualización: ${fmtFechaHora(actualizadaAt)}`
                    : 'Se generará una clave única al cargar esta pantalla.'}
                </p>
              </div>
            </div>

            {claveVisible ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 space-y-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-emerald-900">
                  Tu clave actual
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-sm font-bold font-mono text-emerald-950 break-all bg-white/80 rounded-lg px-2 py-1.5 border border-emerald-100">
                    {mostrarClave ? claveVisible : '••••••••••••'}
                  </code>
                  <button
                    type="button"
                    onClick={() => setMostrarClave((v) => !v)}
                    className="shrink-0 p-2 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 cursor-pointer"
                    title={mostrarClave ? 'Ocultar' : 'Mostrar'}
                  >
                    {mostrarClave ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(claveVisible);
                      showMsg('Clave copiada.', 'success');
                    }}
                    className="shrink-0 p-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
                    title="Copiar"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-[10px] text-emerald-800/90">
                  Solo tú puedes verla aquí. No la compartas fuera del equipo autorizado.
                </p>
              </div>
            ) : configurada ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                Tu clave está activa pero aún no es consultable en pantalla. Cámbiala abajo para
                poder verla después, o pide a gerencia el backfill de consulta.
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="space-y-3">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Cambiar clave
              </p>
              {configurada ? (
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500">
                  Clave actual
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={claveActual}
                    onChange={(e) => setClaveActual(e.target.value)}
                    disabled={saving}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-mono"
                    placeholder="Tu clave vigente"
                  />
                </label>
              ) : null}

              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500">
                Clave nueva
                <input
                  type="password"
                  autoComplete="new-password"
                  value={claveNueva}
                  onChange={(e) => setClaveNueva(e.target.value)}
                  disabled={saving}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-mono"
                  placeholder="Mínimo 8 caracteres"
                />
              </label>

              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500">
                Confirmar clave
                <input
                  type="password"
                  autoComplete="new-password"
                  value={claveConfirmar}
                  onChange={(e) => setClaveConfirmar(e.target.value)}
                  disabled={saving}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-mono"
                  placeholder="Repite la clave"
                />
              </label>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                {configurada ? 'Cambiar clave' : 'Guardar clave'}
              </button>
            </form>
          </>
        )}
      </div>
    </section>
  );
}
