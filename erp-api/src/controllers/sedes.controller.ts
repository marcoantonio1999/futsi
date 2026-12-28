import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import { SedesService } from '../services/sedes.service.js';
import { CreateSedeSchema, UpdateSedeSchema, ListSedesQuerySchema, SetSedeActivoSchema } from '../schema/sede.schema.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new SedesService();

router.use(authenticate);

router.get(
  '/',
  authorizePermisos(Permiso.SEDES_VER),
  asyncHandler(async (req, res) => {
    const query = ListSedesQuerySchema.parse(req.query);
    const filters: { activo?: boolean; incluirInactivas?: boolean } = {};
    if (query.incluirInactivas) filters.incluirInactivas = true;
    if (query.activo !== undefined) filters.activo = query.activo;
    const data = await service.listar(filters);
    successList(res, data);
  })
);

router.get(
  '/:id',
  authorizePermisos(Permiso.SEDES_VER),
  asyncHandler(async (req, res) => {
    const data = await service.obtenerPorId(req.params.id as string);
    successResponse(res, data);
  })
);

router.post(
  '/',
  authorizePermisos(Permiso.SEDES_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateSedeSchema.parse(req.body);
    const payload: { nombre: string; direccion?: string; activo?: boolean } = {
      nombre: body.nombre,
    };
    if (body.direccion !== undefined) payload.direccion = body.direccion;
    if (body.activo !== undefined) payload.activo = body.activo;
    const data = await service.crear(payload, req.user);
    successResponse(res, data, 201, { message: 'Sede creada correctamente.' });
  })
);

router.patch(
  '/:id/activo',
  authorizePermisos(Permiso.SEDES_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const { activo } = SetSedeActivoSchema.parse(req.body);
    const data = await service.setActivo(req.params.id as string, activo, req.user);
    successResponse(res, data, 200, {
      message: activo ? 'Sede activada correctamente.' : 'Sede inactivada correctamente.',
    });
  })
);

router.patch(
  '/:id',
  authorizePermisos(Permiso.SEDES_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateSedeSchema.parse(req.body);
    const payload: { nombre?: string; direccion?: string; activo?: boolean } = {};
    if (body.nombre !== undefined) payload.nombre = body.nombre;
    if (body.direccion !== undefined) payload.direccion = body.direccion;
    if (body.activo !== undefined) payload.activo = body.activo;
    const data = await service.actualizar(req.params.id as string, payload, req.user);
    successResponse(res, data, 200, { message: 'Sede actualizada correctamente.' });
  })
);

router.delete(
  '/:id',
  authorizePermisos(Permiso.SEDES_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.eliminar(req.params.id as string, req.user);
    successResponse(res, data, 200, { message: 'Sede dada de baja correctamente.' });
  })
);

export default router;
