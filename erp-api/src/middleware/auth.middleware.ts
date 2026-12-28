import type { Request, Response, NextFunction } from 'express';
import { createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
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
    const token = authHeader.slice(7);
    const local = token.includes('.');
    let id: string | null | undefined;
    if (local) {
      const secret = process.env.JWT_SECRET;
      if (!secret) return next(httpError('Servicio no disponible.', 503));
      const claim = jwt.verify(token, secret, {
        algorithms: ['HS256'], audience: 'erp-bpower', issuer: 'erp-login',
      });
      if (typeof claim === 'string' || !claim.sub || !claim.exp) return next(httpError('Sesión inválida.', 401));
      const [account] = await db.$queryRaw<{erp_id:string}[]>`SELECT erp_id FROM erp_bpower_20261218.erp_login_accounts WHERE erp_id = ${claim.sub}`;
      id = account?.erp_id;
    } else {
      const digest = createHash('sha256').update(token).digest('hex');
      const [link] = await db.$queryRaw<{id:string|null}[]>`SELECT erp_bpower_20261218.resolve_session(${digest}) AS id`;
      id = link?.id;
    }
    if (!id) return next(httpError('Inicia sesión de nuevo.', 401));
    const usuarioDb = await db.usuario.findUnique({
      where: { id },
      select: { esSuperUsuario: true, activo: true, rol: true, sedeId: true },
    });
    if (!usuarioDb?.activo || (!local && usuarioDb.rol !== 'ADMIN')) {
      next(httpError('Usuario no encontrado o inactivo.', 401));
      return;
    }

    const permisos = await permisosService.resolverPermisosUsuario(id);

    req.user = {
      id,
      rol: usuarioDb.rol,
      sedeId: usuarioDb.sedeId,
      permisos,
      esSuperUsuario: usuarioDb.esSuperUsuario === true,
    };

    next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) return next(httpError('Sesión inválida o vencida.', 401));
    if (error instanceof Error && 'status' in error) {
      next(error);
      return;
    }
    next(httpError('No se pudo verificar la sesión.', 503));
  }
}
