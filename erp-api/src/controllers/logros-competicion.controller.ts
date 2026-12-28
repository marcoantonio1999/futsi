import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import {
  CreateLogroCompeticionSchema,
  ListLogrosQuerySchema,
  UpdateLogroCompeticionSchema,
} from '../schema/logro-competicion.schema.js';
import { LogrosCompeticionService } from '../services/logros-competicion.service.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new LogrosCompeticionService();

router.use(authenticate);

router.get(
  '/',
  authorizePermisos(Permiso.LOGROS_COMPETICION_VER, Permiso.DESEMPENO_COACHES_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListLogrosQuerySchema.parse(req.query);
    const data = await service.listar(req.user, query);
    successList(res, data);
  })
);

router.post(
  '/',
  authorizePermisos(Permiso.LOGROS_COMPETICION_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateLogroCompeticionSchema.parse(req.body);
    const data = await service.crear(body, req.user);
    successResponse(res, data, 201, { message: 'Logro registrado.' });
  })
);

router.patch(
  '/:id',
  authorizePermisos(Permiso.LOGROS_COMPETICION_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateLogroCompeticionSchema.parse(req.body);
    const data = await service.actualizar(req.params.id as string, body, req.user);
    successResponse(res, data, 200, { message: 'Logro actualizado.' });
  })
);

router.delete(
  '/:id',
  authorizePermisos(Permiso.LOGROS_COMPETICION_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.eliminar(req.params.id as string, req.user);
    successResponse(res, data, 200, { message: 'Logro eliminado.' });
  })
);

export default router;
