import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import { GruposService } from '../services/grupos.service.js';
import { CreateGrupoSchema, UpdateGrupoSchema, ListGruposQuerySchema, SetGrupoActivoSchema } from '../schema/grupo.schema.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new GruposService();

router.use(authenticate);

router.get(
  '/',
  authorizePermisos(Permiso.GRUPOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListGruposQuerySchema.parse(req.query);
    const filters: { sedeId?: string; activo?: boolean } = {};
    if (query.sedeId !== undefined) filters.sedeId = query.sedeId;
    if (query.activo !== undefined) filters.activo = query.activo;
    const data = await service.listar(req.user, filters);
    successList(res, data);
  })
);

router.get(
  '/:id',
  authorizePermisos(Permiso.GRUPOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.obtenerPorId(req.params.id as string, req.user);
    successResponse(res, data);
  })
);

router.post(
  '/',
  authorizePermisos(Permiso.GRUPOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateGrupoSchema.parse(req.body);
    const payload: { nombre: string; sedeId: string; activo?: boolean } = {
      nombre: body.nombre,
      sedeId: body.sedeId,
    };
    if (body.activo !== undefined) payload.activo = body.activo;
    const data = await service.crear(payload, req.user);
    successResponse(res, data, 201, { message: 'Grupo creado correctamente.' });
  })
);

router.patch(
  '/:id/activo',
  authorizePermisos(Permiso.GRUPOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const { activo } = SetGrupoActivoSchema.parse(req.body);
    const data = await service.setActivo(req.params.id as string, activo, req.user);
    successResponse(res, data, 200, {
      message: activo ? 'Grupo activado correctamente.' : 'Grupo inactivado correctamente.',
    });
  })
);

router.patch(
  '/:id',
  authorizePermisos(Permiso.GRUPOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateGrupoSchema.parse(req.body);
    const payload: { nombre?: string; sedeId?: string; activo?: boolean } = {};
    if (body.nombre !== undefined) payload.nombre = body.nombre;
    if (body.sedeId !== undefined) payload.sedeId = body.sedeId;
    if (body.activo !== undefined) payload.activo = body.activo;
    const data = await service.actualizar(req.params.id as string, payload, req.user);
    successResponse(res, data, 200, { message: 'Grupo actualizado correctamente.' });
  })
);

router.delete(
  '/:id',
  authorizePermisos(Permiso.GRUPOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.eliminar(req.params.id as string, req.user);
    successResponse(res, data, 200, { message: 'Grupo dado de baja correctamente.' });
  })
);

export default router;
