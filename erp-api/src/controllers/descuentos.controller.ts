import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import {
  CreateTipoDescuentoSchema,
  ListMontosDescuentoQuerySchema,
  ListTiposDescuentoQuerySchema,
  UpdateTipoDescuentoSchema,
  UpsertMontosDescuentoSchema,
} from '../schema/montos-descuento.schema.js';
import { MontosDescuentoService } from '../services/montos-descuento.service.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new MontosDescuentoService();

router.use(authenticate);

router.get(
  '/tipos',
  authorizePermisos(Permiso.DESCUENTOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListTiposDescuentoQuerySchema.parse(req.query);
    const data = await service.listarTipos(req.user, query.sedeId, query.incluirInactivos);
    successList(res, data);
  })
);

router.post(
  '/tipos',
  authorizePermisos(Permiso.DESCUENTOS_CONFIGURAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateTipoDescuentoSchema.parse(req.body);
    const data = await service.crearTipo(body, req.user);
    successResponse(res, data, 201, {
      message: 'Tipo de descuento de academia creado correctamente.',
    });
  })
);

router.patch(
  '/tipos/:id',
  authorizePermisos(Permiso.DESCUENTOS_CONFIGURAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateTipoDescuentoSchema.parse(req.body);
    const data = await service.actualizarTipo(req.params.id as string, body, req.user);
    successResponse(res, data, 200, {
      message: 'Tipo de descuento de academia actualizado correctamente.',
    });
  })
);

router.delete(
  '/tipos/:id',
  authorizePermisos(Permiso.DESCUENTOS_CONFIGURAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.eliminarTipo(req.params.id as string, req.user);
    successResponse(res, data, 200, {
      message: 'Tipo de descuento de academia eliminado correctamente.',
    });
  })
);

router.get(
  '/montos',
  authorizePermisos(Permiso.DESCUENTOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListMontosDescuentoQuerySchema.parse(req.query);
    const data = await service.listar(req.user, query.sedeId);
    successResponse(res, data);
  })
);

router.put(
  '/montos',
  authorizePermisos(Permiso.DESCUENTOS_CONFIGURAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpsertMontosDescuentoSchema.parse(req.body);
    const data = await service.configurar(req.user, body.sedeId, body.montos);
    successResponse(res, data, 200, {
      message: 'Montos de descuento actualizados correctamente.',
    });
  })
);

export default router;
