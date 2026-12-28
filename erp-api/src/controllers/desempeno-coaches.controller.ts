import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import { CompararDesempenoQuerySchema } from '../schema/desempeno-coaches.schema.js';
import { DesempenoCoachesService } from '../services/desempeno-coaches.service.js';
import { asyncHandler, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new DesempenoCoachesService();

router.use(authenticate);

router.get(
  '/',
  authorizePermisos(Permiso.DESEMPENO_COACHES_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = CompararDesempenoQuerySchema.parse(req.query);
    const data = await service.comparar(req.user, query);
    successResponse(res, data, 200, { results: data.totalCoaches });
  })
);

router.get(
  '/:entrenadorId',
  authorizePermisos(Permiso.DESEMPENO_COACHES_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const temporadaId =
      typeof req.query.temporadaId === 'string' ? req.query.temporadaId : undefined;
    const data = await service.detalleCoach(req.user, req.params.entrenadorId as string, temporadaId);
    successResponse(res, data);
  })
);

export default router;
