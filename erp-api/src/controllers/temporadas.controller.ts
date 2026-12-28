import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import {
  CreateTemporadaSchema,
  ListTemporadasQuerySchema,
  UpdateTemporadaSchema,
  UpsertAsignacionesSchema,
} from '../schema/temporada.schema.js';
import { TemporadasService } from '../services/temporadas.service.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new TemporadasService();

router.use(authenticate);

router.get(
  '/activa',
  authorizePermisos(Permiso.TEMPORADAS_VER, Permiso.DESEMPENO_COACHES_VER),
  asyncHandler(async (_req, res) => {
    const data = await service.obtenerActiva();
    successResponse(res, data);
  })
);

router.get(
  '/',
  authorizePermisos(Permiso.TEMPORADAS_VER, Permiso.DESEMPENO_COACHES_VER),
  asyncHandler(async (req, res) => {
    const query = ListTemporadasQuerySchema.parse(req.query);
    const data = await service.listar(query);
    successList(res, data);
  })
);

router.get(
  '/:id',
  authorizePermisos(Permiso.TEMPORADAS_VER, Permiso.DESEMPENO_COACHES_VER),
  asyncHandler(async (req, res) => {
    const data = await service.obtenerPorId(req.params.id as string);
    successResponse(res, data);
  })
);

router.post(
  '/',
  authorizePermisos(Permiso.TEMPORADAS_GESTIONAR),
  asyncHandler(async (req, res) => {
    const body = CreateTemporadaSchema.parse(req.body);
    const data = await service.crear(body);
    successResponse(res, data, 201, { message: 'Temporada creada.' });
  })
);

router.patch(
  '/:id',
  authorizePermisos(Permiso.TEMPORADAS_GESTIONAR),
  asyncHandler(async (req, res) => {
    const body = UpdateTemporadaSchema.parse(req.body);
    const data = await service.actualizar(req.params.id as string, body);
    successResponse(res, data, 200, { message: 'Temporada actualizada.' });
  })
);

router.get(
  '/:id/asignaciones',
  authorizePermisos(Permiso.TEMPORADAS_VER, Permiso.DESEMPENO_COACHES_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const sedeId = typeof req.query.sedeId === 'string' ? req.query.sedeId : undefined;
    const data = await service.listarAsignaciones(req.params.id as string, req.user, sedeId);
    successList(res, data);
  })
);

router.put(
  '/:id/asignaciones',
  authorizePermisos(Permiso.TEMPORADAS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpsertAsignacionesSchema.parse(req.body);
    const data = await service.reemplazarAsignaciones(req.params.id as string, body, req.user);
    successResponse(res, data, 200, { message: 'Asignaciones actualizadas.' });
  })
);

router.post(
  '/:id/snapshot/:momento',
  authorizePermisos(Permiso.TEMPORADAS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const momento = req.params.momento as string;
    if (momento !== 'inicio' && momento !== 'cierre') {
      throw httpError('momento debe ser inicio o cierre.', 400);
    }
    const data = await service.generarSnapshot(req.params.id as string, momento, req.user);
    successResponse(res, data, 201, { message: `Snapshot de ${momento} generado.` });
  })
);

export default router;
