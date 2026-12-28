import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisosTodos } from '../middleware/authorizePermisos.middleware.js';
import { EstadoResultadosService } from '../services/estado-resultados.service.js';
import { EstadoResultadosQuerySchema } from '../schema/estado-resultados.schema.js';
import { asyncHandler, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new EstadoResultadosService();

router.use(authenticate);

/** GET /estado-resultados-esperados — proyección de utilidad con inputs y outputs por sede */
router.get(
  '/',
  authorizePermisosTodos(Permiso.INPUTS_VER, Permiso.OUTPUTS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = EstadoResultadosQuerySchema.parse(req.query);
    const data = await service.calcular(req.user, query.sedeId);
    successResponse(res, data);
  })
);

export default router;
