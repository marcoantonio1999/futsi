import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import {
  CreateInputSchema,
  ListInputsQuerySchema,
  UpdateInputSchema,
} from '../schema/input.schema.js';
import { ReplicarVariablesSedeSchema } from '../schema/replicar-variables.schema.js';
import { InputsService } from '../services/inputs.service.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new InputsService();

router.use(authenticate);

router.get(
  '/',
  authorizePermisos(Permiso.INPUTS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListInputsQuerySchema.parse(req.query);
    const data = await service.listar(req.user, query.sedeId, query.incluirInactivos);
    successList(res, data);
  })
);

router.post(
  '/replicar',
  authorizePermisos(Permiso.INPUTS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = ReplicarVariablesSedeSchema.parse(req.body);
    const data = await service.replicar(req.user, body);
    successResponse(res, data, 200, {
      message: `Inputs replicados: ${data.totales.creados} creados, ${data.totales.actualizados} actualizados.`,
    });
  })
);

router.get(
  '/:id',
  authorizePermisos(Permiso.INPUTS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.obtener(req.user, req.params.id as string);
    successResponse(res, data);
  })
);

router.post(
  '/',
  authorizePermisos(Permiso.INPUTS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateInputSchema.parse(req.body);
    const data = await service.crear(req.user, body);
    successResponse(res, data, 201, { message: 'Input creado correctamente.' });
  })
);

router.patch(
  '/:id',
  authorizePermisos(Permiso.INPUTS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateInputSchema.parse(req.body);
    const data = await service.actualizar(req.user, req.params.id as string, body);
    successResponse(res, data, 200, { message: 'Input actualizado correctamente.' });
  })
);

router.delete(
  '/:id',
  authorizePermisos(Permiso.INPUTS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.eliminar(req.user, req.params.id as string);
    successResponse(res, data, 200, { message: 'Input eliminado correctamente.' });
  })
);

export default router;
