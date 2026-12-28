import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import {
  CreateClaveDescuentoTorneoSchema,
  ListMontosDescuentoTorneoQuerySchema,
  UpdateClaveDescuentoTorneoSchema,
  UpsertMontosDescuentoTorneoSchema,
} from '../schema/montos-descuento-torneo.schema.js';
import { MontosDescuentoTorneoService } from '../services/montos-descuento-torneo.service.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new MontosDescuentoTorneoService();

router.use(authenticate);

router.get(
  '/claves',
  authorizePermisos(Permiso.DESCUENTOS_VER),
  asyncHandler(async (req, res) => {
    const incluirInactivos =
      req.query.incluirInactivos === '1' || req.query.incluirInactivos === 'true';
    const query = ListMontosDescuentoTorneoQuerySchema.parse(req.query);
    const data = await service.listarClaves(incluirInactivos, query.sedeId);
    successList(res, data);
  })
);

router.post(
  '/claves',
  authorizePermisos(Permiso.DESCUENTOS_CONFIGURAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateClaveDescuentoTorneoSchema.parse(req.body);
    const data = await service.crearClave(body, req.user);
    successResponse(res, data, 201, {
      message: 'Clave de descuento de torneo creada correctamente.',
    });
  })
);

router.patch(
  '/claves/:id',
  authorizePermisos(Permiso.DESCUENTOS_CONFIGURAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateClaveDescuentoTorneoSchema.parse(req.body);
    const data = await service.actualizarClave(req.params.id as string, body, req.user);
    successResponse(res, data, 200, {
      message: 'Clave de descuento de torneo actualizada correctamente.',
    });
  })
);

router.delete(
  '/claves/:id',
  authorizePermisos(Permiso.DESCUENTOS_CONFIGURAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.eliminarClave(req.params.id as string, req.user);
    successResponse(res, data, 200, {
      message: 'Clave de descuento de torneo eliminada correctamente.',
    });
  })
);

router.get(
  '/montos',
  authorizePermisos(Permiso.DESCUENTOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListMontosDescuentoTorneoQuerySchema.parse(req.query);
    const data = await service.listar(req.user, query.sedeId);
    successResponse(res, data);
  })
);

router.put(
  '/montos',
  authorizePermisos(Permiso.DESCUENTOS_CONFIGURAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpsertMontosDescuentoTorneoSchema.parse(req.body);
    const data = await service.configurar(req.user, body.sedeId, body.montos);
    successResponse(res, data, 200, {
      message: 'Descuentos de torneo actualizados correctamente.',
    });
  })
);

export default router;
