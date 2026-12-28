import type { Request, Response, NextFunction } from 'express';
import { createHash } from 'node:crypto';
import db from '../config/database.js';

import { PermisosUsuarioService } from '../services/permisos-usuario.service.js';
import { httpError } from '../utils/httpError.js';

const permisosService = new PermisosUsuarioService();

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  if (req.user) return next();
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    next(httpError('Token de autenticación no proporcionado.', 401));
    return;
  }

  try {
    const digest = createHash('sha256').update(authHeader.slice(7)).digest('hex');
    const [link] = await db.$queryRaw<{id:string|null}[]>`SELECT erp_bpower_20261218.resolve_session(${digest}) AS id`;
    if (!link?.id) return next(httpError('Inicia sesión desde Futsi.', 401));
    const usuarioDb = await db.usuario.findUnique({
      where: { id: link.id },
      select: { esSuperUsuario: true, activo: true, rol: true, sedeId: true },
    });
    if (!usuarioDb?.activo || usuarioDb.rol !== 'ADMIN') {
      next(httpError('Usuario no encontrado o inactivo.', 401));
      return;
    }

    const permisos = await permisosService.resolverPermisosUsuario(link.id);

    req.user = {
      id: link.id,
      rol: usuarioDb.rol,
      sedeId: usuarioDb.sedeId,
      permisos,
      esSuperUsuario: usuarioDb.esSuperUsuario === true,
    };

    next();
  } catch (error) {
    if (error instanceof Error && 'status' in error) {
      next(error);
      return;
    }
    next(httpError('No se pudo verificar la sesión.', 503));
  }
}
