import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import {
  CreateOutputSchema,
  ListOutputsQuerySchema,
  UpdateOutputSchema,
} from '../schema/output.schema.js';
import { ReplicarVariablesSedeSchema } from '../schema/replicar-variables.schema.js';
import { OutputsService } from '../services/outputs.service.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new OutputsService();

router.use(authenticate);

router.get(
  '/',
  authorizePermisos(Permiso.OUTPUTS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListOutputsQuerySchema.parse(req.query);
    const data = await service.listar(req.user, query.sedeId, query.incluirInactivos);
    successList(res, data);
  })
);

router.post(
  '/replicar',
  authorizePermisos(Permiso.OUTPUTS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = ReplicarVariablesSedeSchema.parse(req.body);
    const data = await service.replicar(req.user, body);
    successResponse(res, data, 200, {
      message: `Outputs replicados: ${data.totales.creados} creados, ${data.totales.actualizados} actualizados.`,
    });
  })
);

router.get(
  '/:id',
  authorizePermisos(Permiso.OUTPUTS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.obtener(req.user, req.params.id as string);
    successResponse(res, data);
  })
);

router.post(
  '/',
  authorizePermisos(Permiso.OUTPUTS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateOutputSchema.parse(req.body);
    const data = await service.crear(req.user, body);
    successResponse(res, data, 201, { message: 'Output creado correctamente.' });
  })
);

router.patch(
  '/:id',
  authorizePermisos(Permiso.OUTPUTS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateOutputSchema.parse(req.body);
    const data = await service.actualizar(req.user, req.params.id as string, body);
    successResponse(res, data, 200, { message: 'Output actualizado correctamente.' });
  })
);

router.delete(
  '/:id',
  authorizePermisos(Permiso.OUTPUTS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.eliminar(req.user, req.params.id as string);
    successResponse(res, data, 200, { message: 'Output eliminado correctamente.' });
  })
);

export default router;
