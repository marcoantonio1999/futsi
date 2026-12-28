import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { LoginSchema, MisPermisosQuerySchema, UpdateMiPasswordSchema } from '../schema/auth.schema.js';
import { loginRateLimit } from '../middleware/rateLimit.middleware.js';
import { AuthService } from '../services/auth.service.js';
import { asyncHandler, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';


const router = Router();
const authService = new AuthService();

router.post('/login', loginRateLimit, asyncHandler(async (req, res) => {
  const {email, password} = LoginSchema.parse(req.body);
  const {token} = await authService.login(email, password);
  successResponse(res, {token});
}));

/**
 * GET /api/v1/auth/me — perfil del usuario autenticado
 */
router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await authService.obtenerMiPerfil(req.user);
    successResponse(res, data);
  })
);

/**
 * GET /api/v1/auth/permisos — permisos efectivos del usuario autenticado
 */
router.get(
  '/permisos',
  authenticate,
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = MisPermisosQuerySchema.parse(req.query);
    const data = await authService.obtenerMisPermisos(req.user, query.agrupado ?? false);
    successResponse(res, data);
  })
);

/**
 * PATCH /api/v1/auth/me — actualizar contraseña del usuario autenticado
 */
router.patch(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateMiPasswordSchema.parse(req.body);
    const data = await authService.actualizarMiPassword(
      req.user,
      body.passwordActual,
      body.passwordNuevo
    );
    successResponse(res, data, 200, { message: 'Contraseña actualizada correctamente.' });
  })
);

export default router;
