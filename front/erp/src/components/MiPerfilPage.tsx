/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Mi perfil — GET/PATCH /api/v1/auth/me
 */

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { ApiService } from '../api';
import {
  labelRolApi,
  type ApiRolUsuario,
} from '../api/adminUsuariosMappers';
import {
  MiPerfil,
  validateUpdatePasswordPayload,
} from '../api/perfilMappers';
import { motion, AnimatePresence } from 'motion/react';
import {
  UserRound,
  Mail,
  Shield,
  MapPin,
  Calendar,
  Loader2,
  Lock,
  CheckCircle2,
  AlertCircle,
  KeyRound,
} from 'lucide-react';

export default function MiPerfilPage() {
  const [perfil, setPerfil] = useState<MiPerfil | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [passwordActual, setPasswordActual] = useState('');
  const [passwordNuevo, setPasswordNuevo] = useState('');
  const [passwordConfirmacion, setPasswordConfirmacion] = useState('');

  const [actionMessage, setActionMessage] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);

  const showMsg = useCallback((text: string, type: 'success' | 'error') => {
    setActionMessage({ text, type });
    setTimeout(() => setActionMessage(null), 6000);
  }, []);

  const cargarPerfil = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await ApiService.getMiPerfil();
      setPerfil(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo cargar tu perfil.';
      setLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void cargarPerfil();
  }, [cargarPerfil]);

  const handleCambiarPassword = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      passwordActual,
      passwordNuevo,
      passwordNuevoConfirmacion: passwordConfirmacion,
    };
    const validationError = validateUpdatePasswordPayload(payload);
    if (validationError) {
      showMsg(validationError, 'error');
      return;
    }

    setSaving(true);
    try {
      await ApiService.actualizarMiPassword(payload);
      setPasswordActual('');
      setPasswordNuevo('');
      setPasswordConfirmacion('');
      showMsg('Contraseña actualizada correctamente.', 'success');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo actualizar la contraseña.';
      showMsg(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const fechaAlta = perfil?.createdAt
    ? new Date(perfil.createdAt).toLocaleDateString('es-MX', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : '—';

  return (
    <div className="w-full max-w-lg mx-auto space-y-5 text-gray-900">
      <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-950 via-emerald-900 to-neutral-900 p-5 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
            <UserRound className="w-6 h-6 text-emerald-200" />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
              Cuenta
            </p>
            <h2 className="text-xl font-black text-white">Mi perfil</h2>
            <p className="text-xs text-emerald-100/80 mt-0.5">
              Consulta tus datos. Solo puedes cambiar tu contraseña.
            </p>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {actionMessage && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className={`rounded-xl px-4 py-3 text-xs flex items-center gap-2 border ${
              actionMessage.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-100'
                : 'bg-red-50 text-red-800 border-red-100'
            }`}
          >
            {actionMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            {actionMessage.text}
          </motion.div>
        )}
      </AnimatePresence>

      <section className="rounded-2xl bg-white border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100">
          <h3 className="text-sm font-black text-gray-800">Datos de la cuenta</h3>
          <p className="text-[10px] text-gray-400 mt-0.5">Solo lectura</p>
        </div>

        {loading ? (
          <div className="px-5 py-12 flex flex-col items-center gap-2 text-gray-400">
            <Loader2 className="w-6 h-6 animate-spin" />
            <span className="text-xs">Cargando perfil…</span>
          </div>
        ) : loadError ? (
          <div className="px-5 py-8 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
            <p className="text-xs text-gray-600">{loadError}</p>
            <button
              type="button"
              onClick={() => void cargarPerfil()}
              className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        ) : perfil ? (
          <dl className="divide-y divide-gray-50 text-sm">
            <div className="px-5 py-3 flex items-start gap-3">
              <UserRound className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <dt className="text-[9px] font-bold uppercase text-gray-400">Nombre</dt>
                <dd className="font-semibold text-gray-900">{perfil.nombre}</dd>
              </div>
            </div>
            <div className="px-5 py-3 flex items-start gap-3">
              <Mail className="w-4 h-4 text-sky-600 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <dt className="text-[9px] font-bold uppercase text-gray-400">Correo</dt>
                <dd className="font-mono text-gray-800 break-all">{perfil.email}</dd>
              </div>
            </div>
            <div className="px-5 py-3 flex items-start gap-3">
              <Shield className="w-4 h-4 text-violet-600 mt-0.5 shrink-0" />
              <div>
                <dt className="text-[9px] font-bold uppercase text-gray-400">Rol</dt>
                <dd className="font-semibold text-gray-900">
                  {labelRolApi(perfil.rol as ApiRolUsuario)}
                </dd>
              </div>
            </div>
            {(perfil.sede?.nombre || perfil.sedeId) && (
              <div className="px-5 py-3 flex items-start gap-3">
                <MapPin className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                <div>
                  <dt className="text-[9px] font-bold uppercase text-gray-400">Sede</dt>
                  <dd className="font-semibold text-gray-900">
                    {perfil.sede?.nombre ?? perfil.sedeId}
                  </dd>
                </div>
              </div>
            )}
            <div className="px-5 py-3 flex items-start gap-3">
              <Calendar className="w-4 h-4 text-gray-500 mt-0.5 shrink-0" />
              <div>
                <dt className="text-[9px] font-bold uppercase text-gray-400">Alta en el sistema</dt>
                <dd className="text-gray-800">{fechaAlta}</dd>
              </div>
            </div>
            <div className="px-5 py-3 flex items-center justify-between gap-3">
              <div>
                <dt className="text-[9px] font-bold uppercase text-gray-400">Estado</dt>
                <dd className="mt-0.5">
                  <span
                    className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-black border ${
                      perfil.activo
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-gray-100 text-gray-600 border-gray-200'
                    }`}
                  >
                    {perfil.activo ? 'Activo' : 'Inactivo'}
                  </span>
                </dd>
              </div>
              {perfil.permisosPersonalizados && (
                <span className="text-[9px] font-bold text-violet-600 bg-violet-50 px-2 py-1 rounded border border-violet-100">
                  Permisos personalizados
                </span>
              )}
            </div>
            {perfil.permisos.length > 0 && (
              <div className="px-5 py-3">
                <dt className="text-[9px] font-bold uppercase text-gray-400 mb-2">
                  Permisos efectivos ({perfil.permisos.length})
                </dt>
                <dd className="flex flex-wrap gap-1">
                  {perfil.permisos.map((p) => (
                    <span
                      key={p}
                      className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-gray-50 text-gray-600 border border-gray-100"
                    >
                      {p}
                    </span>
                  ))}
                </dd>
              </div>
            )}
          </dl>
        ) : null}
      </section>

      <section className="rounded-2xl bg-white border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-emerald-600" />
          <div>
            <h3 className="text-sm font-black text-gray-800">Cambiar contraseña</h3>
            <p className="text-[10px] text-gray-400 mt-0.5">
              Requiere tu contraseña actual (mín. 8 caracteres la nueva)
            </p>
          </div>
        </div>

        <form onSubmit={handleCambiarPassword} className="p-5 space-y-4">
          <label className="block text-[9px] font-bold text-gray-400 uppercase">
            Contraseña actual
            <div className="relative mt-1">
              <Lock className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-400" />
              <input
                type="password"
                autoComplete="current-password"
                value={passwordActual}
                onChange={(e) => setPasswordActual(e.target.value)}
                disabled={saving || loading}
                className="w-full pl-8 py-2 border rounded-lg text-xs font-medium text-gray-900 disabled:opacity-60"
                placeholder="••••••••"
              />
            </div>
          </label>

          <label className="block text-[9px] font-bold text-gray-400 uppercase">
            Nueva contraseña
            <div className="relative mt-1">
              <Lock className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-400" />
              <input
                type="password"
                autoComplete="new-password"
                value={passwordNuevo}
                onChange={(e) => setPasswordNuevo(e.target.value)}
                disabled={saving || loading}
                minLength={8}
                className="w-full pl-8 py-2 border rounded-lg text-xs font-medium text-gray-900 disabled:opacity-60"
                placeholder="Mínimo 8 caracteres"
              />
            </div>
          </label>

          <label className="block text-[9px] font-bold text-gray-400 uppercase">
            Confirmar nueva contraseña
            <div className="relative mt-1">
              <Lock className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-400" />
              <input
                type="password"
                autoComplete="new-password"
                value={passwordConfirmacion}
                onChange={(e) => setPasswordConfirmacion(e.target.value)}
                disabled={saving || loading}
                minLength={8}
                className="w-full pl-8 py-2 border rounded-lg text-xs font-medium text-gray-900 disabled:opacity-60"
                placeholder="Repite la nueva contraseña"
              />
            </div>
          </label>

          <button
            type="submit"
            disabled={saving || loading}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-black transition cursor-pointer"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Guardando…
              </>
            ) : (
              <>
                <KeyRound className="w-4 h-4" />
                Actualizar contraseña
              </>
            )}
          </button>
        </form>
      </section>
    </div>
  );
}
