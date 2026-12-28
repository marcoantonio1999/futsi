import {makeRequest, mapApiUsuarioToUser, type ApiUsuario} from '../api/client';
import {getStoredToken} from './sessionExpiry';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Proveedor de sesión inspirado en NextAuth (adaptado a Vite + React).
 * Expone useSession(), signIn() y signOut() para proteger rutas por rol.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { User, Role } from '../types';
import {
  clearAuthSessionStorage,
  getJwtExpiryMs,
  isTokenExpired,
  registerAuthLogoutHandler,
  resetLogoutTriggered,
  STORAGE_TOKEN,
  STORAGE_USER,
  triggerSessionExpiredLogout,
} from './sessionExpiry';

export interface Session {
  user: User;
  token: string;
}

interface AuthContextValue {
  session: Session | null;
  status: 'loading' | 'authenticated' | 'unauthenticated';

  signOut: () => void;
  hasRole: (...roles: Role[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<'loading' | 'authenticated' | 'unauthenticated'>('loading');

  useEffect(() => {
    const unregister = registerAuthLogoutHandler(() => {
      window.parent.postMessage({erpLogout:true}, location.origin);
      setSession(null);
      setStatus('unauthenticated');
    });
    return unregister;
  }, []);

  useEffect(() => {
    let active = true;
    makeRequest<ApiUsuario>('GET', '/api/v1/auth/me').then(data => {
      if (!active) return;
      setSession({user:mapApiUsuarioToUser(data), token:getStoredToken()!});
      setStatus('authenticated');
    }).catch(() => { if (active) setStatus('unauthenticated'); });
    return () => { active = false; };
  }, []);

  const signOut = useCallback(() => {
    clearAuthSessionStorage();
    setSession(null);
    setStatus('unauthenticated');
  }, []);

  useEffect(() => {
    if (!session?.token) return;
    const expMs = getJwtExpiryMs(session.token);
    if (expMs == null) return;

    const delay = expMs - Date.now();
    if (delay <= 0) {
      triggerSessionExpiredLogout();
      return;
    }

    const timer = window.setTimeout(() => {
      triggerSessionExpiredLogout();
    }, delay);

    return () => window.clearTimeout(timer);
  }, [session?.token]);

  const hasRole = useCallback(
    (...roles: Role[]) => {
      if (!session?.user) return false;
      return roles.includes(session.user.rol);
    },
    [session]
  );

  const value = useMemo(
    () => ({ session, status, signOut, hasRole }),
    [session, status, signOut, hasRole]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useSession() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useSession debe usarse dentro de AuthProvider');
  }
  return ctx;
}

export function useRequireRole(...roles: Role[]): { allowed: boolean; session: Session | null; status: string } {
  const { session, status, hasRole } = useSession();
  return {
    allowed: status === 'authenticated' && hasRole(...roles),
    session,
    status,
  };
}
