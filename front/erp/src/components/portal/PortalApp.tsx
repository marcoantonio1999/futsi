/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shell del portal para padres/tutores — una página amigable sin pestañas.
 */

import { useEffect, useMemo, useState } from 'react';
import { ApiService } from '../../api';
import type { HijoPortal } from '../../api/portalPadresMappers';
import type { User } from '../../types';
import { getLocalTodayISO } from '../../constants/pagos';
import { canVerPortalFaltas } from '../../utils/permisos';
import PortalHeader from './PortalHeader';
import PortalPagina from './PortalPagina';

interface PortalAppProps {
  user: User;
  onLogout: () => void;
}

export default function PortalApp({ user, onLogout }: PortalAppProps) {
  const [hijos, setHijos] = useState<HijoPortal[]>([]);
  const [hijoId, setHijoId] = useState('');
  const [loadingHijos, setLoadingHijos] = useState(true);
  const [errorHijos, setErrorHijos] = useState<string | null>(null);
  const mesActual = useMemo(() => getLocalTodayISO().slice(0, 7), []);
  const saludoNombre = user.nombre.trim().split(/\s+/)[0] || 'familia';

  useEffect(() => {
    let cancelled = false;
    setLoadingHijos(true);
    setErrorHijos(null);
    void ApiService.getMisHijosPortal()
      .then((lista) => {
        if (cancelled) return;
        setHijos(lista);
        setHijoId((prev) => prev || lista[0]?.id || '');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorHijos(err instanceof Error ? err.message : 'No se pudieron cargar los alumnos.');
        setHijos([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingHijos(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const hijoActivo = hijos.find((h) => h.id === hijoId) ?? hijos[0] ?? null;

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#ecfdf5_0%,_#f8fafc_45%,_#f1f5f9_100%)] text-slate-900 flex flex-col">
      <PortalHeader user={user} onLogout={onLogout} />

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-6 sm:py-8 pb-14">
        {hijos.length > 1 ? (
          <div className="mb-6 rounded-2xl bg-white/80 border border-emerald-100/80 px-4 py-3 shadow-sm backdrop-blur-sm">
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400 mb-2">
              ¿De quién quieres ver la info?
            </p>
            <div className="flex flex-wrap gap-2">
              {hijos.map((h) => {
                const activo = (hijoActivo?.id ?? '') === h.id;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setHijoId(h.id)}
                    className={`px-3.5 py-2 rounded-full text-xs font-bold cursor-pointer transition-all ${
                      activo
                        ? 'bg-emerald-700 text-white shadow-md shadow-emerald-900/20 scale-[1.02]'
                        : 'bg-slate-50 border border-slate-200 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50'
                    }`}
                  >
                    {h.nombre}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {loadingHijos ? (
          <p className="text-sm text-slate-500 py-20 text-center">Preparando tu portal…</p>
        ) : errorHijos ? (
          <p className="text-sm text-rose-700 bg-rose-50 border border-rose-100 rounded-2xl px-4 py-3">
            {errorHijos}
          </p>
        ) : !hijoActivo ? (
          <div className="bg-white border border-slate-100 rounded-3xl px-6 py-12 text-center shadow-sm">
            <p className="text-base font-semibold text-slate-800">Aún no hay alumnos vinculados</p>
            <p className="text-sm text-slate-500 mt-2 max-w-sm mx-auto">
              Contacta a la academia para asociar a tus hijos con esta cuenta.
            </p>
          </div>
        ) : (
          <PortalPagina
            hijo={hijoActivo}
            mesActual={mesActual}
            mostrarFaltas={canVerPortalFaltas(user)}
            saludoNombre={saludoNombre}
          />
        )}
      </main>
    </div>
  );
}
