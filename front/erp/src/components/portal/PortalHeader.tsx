/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, LogOut, Mail, UserRound } from 'lucide-react';
import type { User } from '../../types';
import BrandLogo from '../BrandLogo';

interface PortalHeaderProps {
  user: User;
  onLogout: () => void;
}

function iniciales(nombre: string): string {
  const parts = nombre.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

export default function PortalHeader({ user, onLogout }: PortalHeaderProps) {
  const [perfilAbierto, setPerfilAbierto] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!perfilAbierto) return;
    const onPointer = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setPerfilAbierto(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPerfilAbierto(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [perfilAbierto]);

  return (
    <header className="sticky top-0 z-40 border-b border-emerald-900/10 bg-white/85 backdrop-blur-md">
      <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <BrandLogo compact className="origin-left" />
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-700/80 mt-0.5 pl-[3.25rem]">
            Portal familias
          </p>
        </div>

        <div className="relative shrink-0" ref={menuRef}>
          <button
            type="button"
            aria-expanded={perfilAbierto}
            aria-controls={menuId}
            aria-haspopup="menu"
            onClick={() => setPerfilAbierto((v) => !v)}
            className={`inline-flex items-center gap-2 max-w-[min(100vw-9rem,220px)] pl-1.5 pr-2.5 py-1.5 rounded-full border transition cursor-pointer ${
              perfilAbierto
                ? 'border-emerald-300 bg-emerald-50 shadow-sm'
                : 'border-slate-200 bg-white hover:border-emerald-200 hover:bg-emerald-50/50'
            }`}
          >
            <span
              className="w-8 h-8 rounded-full bg-gradient-to-br from-emerald-600 to-teal-700 text-white text-[11px] font-black flex items-center justify-center shrink-0 shadow-sm"
              aria-hidden
            >
              {iniciales(user.nombre)}
            </span>
            <span className="min-w-0 text-left hidden sm:block">
              <span className="block text-xs font-bold text-slate-800 truncate leading-tight">
                {user.nombre.split(' ')[0]}
              </span>
              <span className="block text-[10px] text-slate-500 truncate leading-tight">
                Mi perfil
              </span>
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                perfilAbierto ? 'rotate-180' : ''
              }`}
            />
          </button>

          {perfilAbierto ? (
            <div
              id={menuId}
              role="menu"
              className="absolute right-0 mt-2 w-72 rounded-2xl border border-slate-200/80 bg-white shadow-xl shadow-emerald-900/10 overflow-hidden"
            >
              <div className="bg-gradient-to-br from-emerald-700 via-emerald-600 to-teal-700 px-4 py-4 text-white">
                <div className="flex items-center gap-3">
                  <span className="w-11 h-11 rounded-full bg-white/15 border border-white/25 flex items-center justify-center text-sm font-black">
                    {iniciales(user.nombre)}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{user.nombre}</p>
                    <p className="text-[11px] text-emerald-100/90 flex items-center gap-1 mt-0.5 truncate">
                      <Mail className="w-3 h-3 shrink-0" />
                      {user.email}
                    </p>
                  </div>
                </div>
              </div>
              <div className="px-4 py-3 space-y-2">
                <p className="text-[11px] text-slate-500 leading-relaxed flex gap-2">
                  <UserRound className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  Cuenta de padre o tutor. Aquí solo consultas pagos y asistencia de tus
                  alumnos.
                </p>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setPerfilAbierto(false);
                    onLogout();
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 mt-1 px-3 py-2.5 rounded-xl text-xs font-bold text-slate-700 bg-slate-50 hover:bg-red-50 hover:text-red-700 border border-slate-100 cursor-pointer transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Cerrar sesión
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
