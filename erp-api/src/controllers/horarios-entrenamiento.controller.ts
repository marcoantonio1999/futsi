import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import {
  ActualizarHorariosSchema,
  ListHorariosQuerySchema,
} from '../schema/horario-entrenamiento.schema.js';
import { HorariosEntrenamientoService } from '../services/horarios-entrenamiento.service.js';
import { asyncHandler, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new HorariosEntrenamientoService();

router.use(authenticate);

router.get(
  '/',
  authorizePermisos(Permiso.HORARIOS_ENTRENAMIENTO_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListHorariosQuerySchema.parse(req.query);
    const data = query.sedeId
      ? await service.listarPorSede(query.sedeId, req.user)
      : await service.listarPorGrupo(query.grupoId!, req.user);
    successResponse(res, data);
  })
);

router.put(
  '/sede/:sedeId',
  authorizePermisos(Permiso.HORARIOS_ENTRENAMIENTO_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = ActualizarHorariosSchema.parse(req.body);
    const data = await service.actualizarSede(req.params.sedeId as string, body, req.user);
    successResponse(res, data, 200, { message: 'Horarios de la sede actualizados correctamente.' });
  })
);

router.put(
  '/grupo/:grupoId',
  authorizePermisos(Permiso.HORARIOS_ENTRENAMIENTO_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = ActualizarHorariosSchema.parse(req.body);
    const data = await service.actualizarGrupo(req.params.grupoId as string, body, req.user);
    successResponse(res, data, 200, { message: 'Horarios del grupo actualizados correctamente.' });
  })
);

export default router;
