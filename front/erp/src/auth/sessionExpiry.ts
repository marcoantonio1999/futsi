/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Logout centralizado cuando el JWT expira (401 o claim exp).
 */

export const STORAGE_USER = 'betis_mexico_user';
export const STORAGE_TOKEN = 'betis_mexico_token';
export const LOGOUT_REASON_KEY = 'betis_logout_reason';

const AUTH_EXEMPT_PATHS = new Set([
  '/api/v1/auth/login',
  '/auth/login',
  '/api/v1/auth/register',
  '/auth/register',
]);

type LogoutHandler = () => void;

let logoutHandler: LogoutHandler | null = null;
let logoutTriggered = false;

export function registerAuthLogoutHandler(handler: LogoutHandler): () => void {
  logoutHandler = handler;
  logoutTriggered = false;
  return () => {
    if (logoutHandler === handler) logoutHandler = null;
  };
}

export function resetLogoutTriggered(): void {
  logoutTriggered = false;
}

export function clearAuthSessionStorage(): void {
  localStorage.removeItem(STORAGE_USER);
  currentToken = null;
}

let currentToken: string | null = null;
export function setErpToken(token: string) { currentToken = token; }
export function getStoredToken(): string | null {
  return currentToken;
}

export function isAuthExemptEndpoint(endpoint: string): boolean {
  const path = endpoint.split('?')[0];
  return AUTH_EXEMPT_PATHS.has(path);
}

export function getJwtExpiryMs(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64)) as { exp?: unknown };
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isTokenExpired(token: string, skewMs = 0): boolean {
  const expMs = getJwtExpiryMs(token);
  if (expMs == null) return false;
  return Date.now() + skewMs >= expMs;
}

export function consumeLogoutReason(): string | null {
  const reason = sessionStorage.getItem(LOGOUT_REASON_KEY);
  if (reason) sessionStorage.removeItem(LOGOUT_REASON_KEY);
  return reason;
}

export function triggerSessionExpiredLogout(
  reason = 'Tu sesión expiró. Inicia sesión de nuevo.'
): void {
  if (logoutTriggered) return;
  logoutTriggered = true;
  sessionStorage.setItem(LOGOUT_REASON_KEY, reason);
  clearAuthSessionStorage();
  logoutHandler?.();
  window.dispatchEvent(new CustomEvent('betis_session_expired', { detail: { reason } }));
}

export function assertValidSessionToken(endpoint: string): void {
  if (isAuthExemptEndpoint(endpoint)) return;
  const token = getStoredToken();
  if (!token) return;
  if (isTokenExpired(token)) {
    triggerSessionExpiredLogout();
    throw new Error('Tu sesión expiró. Inicia sesión de nuevo.');
  }
}

export function handleAuthHttpFailure(
  status: number,
  endpoint: string,
  message?: string
): boolean {
  if (isAuthExemptEndpoint(endpoint)) return false;
  if (status !== 401) return false;
  triggerSessionExpiredLogout(message || 'Tu sesión expiró. Inicia sesión de nuevo.');
  return true;
}
