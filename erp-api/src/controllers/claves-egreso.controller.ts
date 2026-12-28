import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import { ClavesEgresoService } from '../services/claves-egreso.service.js';
import {
  CreateClaveEgresoSchema,
  UpdateClaveEgresoSchema,
  ListClavesEgresoQuerySchema,
} from '../schema/clave-egreso.schema.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new ClavesEgresoService();

router.use(authenticate);

router.get(
  '/',
  authorizePermisos(Permiso.CLAVES_EGRESO_VER),
  asyncHandler(async (req, res) => {
    const query = ListClavesEgresoQuerySchema.parse(req.query);
    const filters: { activo?: boolean } = {};
    if (query.activo !== undefined) filters.activo = query.activo;
    const data = await service.listar(filters);
    successList(res, data);
  })
);

router.get(
  '/:id',
  authorizePermisos(Permiso.CLAVES_EGRESO_VER),
  asyncHandler(async (req, res) => {
    const data = await service.obtenerPorId(req.params.id as string);
    successResponse(res, data);
  })
);

router.post(
  '/',
  authorizePermisos(Permiso.CLAVES_EGRESO_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateClaveEgresoSchema.parse(req.body);
    const data = await service.crear(body);
    successResponse(res, data, 201, { message: 'Clave de egreso creada correctamente.' });
  })
);

router.patch(
  '/:id',
  authorizePermisos(Permiso.CLAVES_EGRESO_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateClaveEgresoSchema.parse(req.body);
    const payload: {
      clave?: string;
      categoria?: string;
      descripcion?: string;
      activo?: boolean;
    } = {};
    if (body.clave !== undefined) payload.clave = body.clave;
    if (body.categoria !== undefined) payload.categoria = body.categoria;
    if (body.descripcion !== undefined) payload.descripcion = body.descripcion;
    if (body.activo !== undefined) payload.activo = body.activo;
    const data = await service.actualizar(req.params.id as string, payload, req.user);
    successResponse(res, data, 200, { message: 'Clave de egreso actualizada correctamente.' });
  })
);

router.delete(
  '/:id',
  authorizePermisos(Permiso.CLAVES_EGRESO_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.eliminar(req.params.id as string, req.user);
    successResponse(res, data, 200, { message: 'Clave de egreso dada de baja correctamente.' });
  })
);

export default router;
