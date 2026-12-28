import type { Request, Response, NextFunction } from 'express';
import { Rol } from '../constants/roles.js';
import { tieneAlgunPermiso, expandirPermisosImplicitos, type Permiso } from '../constants/permisos.js';
import { httpError } from '../utils/httpError.js';

export function authorizePermisos(...permisosRequeridos: Permiso[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(httpError('Usuario no autenticado.', 401));
      return;
    }

    if (req.user.rol === Rol.ADMIN) {
      next();
      return;
    }

    if (!tieneAlgunPermiso(req.user.permisos, permisosRequeridos)) {
      next(httpError('No tienes permisos para acceder a este recurso.', 403));
      return;
    }

    next();
  };
}

/** Requiere todos los permisos indicados (AND). */
export function authorizePermisosTodos(...permisosRequeridos: Permiso[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(httpError('Usuario no autenticado.', 401));
      return;
    }

    if (req.user.rol === Rol.ADMIN) {
      next();
      return;
    }

    const expandidos = expandirPermisosImplicitos(req.user.permisos);
    const faltantes = permisosRequeridos.filter((p) => !expandidos.has(p));
    if (faltantes.length > 0) {
      next(httpError('No tienes permisos para acceder a este recurso.', 403));
      return;
    }

    next();
  };
}
