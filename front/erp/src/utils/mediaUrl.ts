import { getApiConfig } from '../api';

const FOTO_RELATIVA_RE = /^\/uploads\/alumnos\/[0-9a-f-]{36}\.(jpe?g|png|webp|gif)$/i;

/** Convierte rutas relativas del API (ej. /uploads/alumnos/uuid.jpg) en URL absoluta. */
export function resolveMediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;

  const base = getApiConfig().apiBaseUrl.replace(/\/$/, '');
  if (path.startsWith('http://') || path.startsWith('https://')) {
    try {
      const url = new URL(path);
      const api = new URL(base);
      if (url.origin !== api.origin) return null;
      if (!FOTO_RELATIVA_RE.test(url.pathname)) return null;
      return url.toString();
    } catch {
      return null;
    }
  }

  const relativa = path.startsWith('/') ? path : `/${path}`;
  if (!FOTO_RELATIVA_RE.test(relativa)) return null;
  return `${base}${relativa}`;
}

export function isSafeMediaUrl(url: string): boolean {
  return resolveMediaUrl(url) !== null || FOTO_RELATIVA_RE.test(url);
}
