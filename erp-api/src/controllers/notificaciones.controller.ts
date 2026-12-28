import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.middleware.js';
import { NotificacionesInAppService } from '../services/notificaciones-inapp.service.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new NotificacionesInAppService();

router.use(authenticate);

router.get(
  '/conteo',
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    successResponse(res, await service.conteoNoLeidas(req.user));
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = z
      .object({
        soloNoLeidas: z
          .enum(['true', 'false', '1', '0'])
          .transform((v) => v === 'true' || v === '1')
          .optional(),
        limit: z.coerce.number().int().min(1).max(100).optional(),
      })
      .parse(req.query);
    const data = await service.listar(req.user, {
      ...(query.soloNoLeidas !== undefined ? { soloNoLeidas: query.soloNoLeidas } : {}),
      ...(query.limit !== undefined ? { limit: query.limit } : {}),
    });
    successList(res, data);
  })
);

router.post(
  '/leer-todas',
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    successResponse(res, await service.marcarTodasLeidas(req.user));
  })
);

router.post(
  '/:id/leer',
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    successResponse(res, await service.marcarLeida(req.user, String(req.params.id)));
  })
);

export default router;
