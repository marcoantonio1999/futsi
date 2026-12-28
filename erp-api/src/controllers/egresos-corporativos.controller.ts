import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import {
  ListEgresosCorporativosQuerySchema,
  PostEgresoCorporativoSchema,
} from '../schema/egreso-corporativo.schema.js';
import { EgresosCorporativosService } from '../services/egresos-corporativos.service.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new EgresosCorporativosService();

router.use(authenticate, authorizePermisos(Permiso.EGRESOS_CORPORATIVOS));

router.get(
  '/claves',
  asyncHandler(async (_req, res) => {
    successResponse(res, { claves: service.obtenerClavesPermitidas() });
  })
);

router.get(
  '/resumen',
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListEgresosCorporativosQuerySchema.parse(req.query);
    const data = await service.obtenerResumen(req.user, query);
    successResponse(res, data, 200, {
      message: 'Resumen de egresos corporativos generado correctamente.',
    });
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListEgresosCorporativosQuerySchema.parse(req.query);
    const data = await service.listar(req.user, query);
    successList(res, data);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = PostEgresoCorporativoSchema.parse(req.body);
    const data = await service.registrar(body, req.user);
    successResponse(res, data, 201, {
      message: 'Egreso corporativo registrado correctamente.',
    });
  })
);

export default router;
