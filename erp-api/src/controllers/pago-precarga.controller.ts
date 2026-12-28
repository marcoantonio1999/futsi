import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import { Permiso } from '../constants/permisos.js';
import { PagoPrecargaService } from '../services/pago-precarga.service.js';
import {
  CreatePagoPrecargaSchema,
  ListPagoPrecargaQuerySchema,
} from '../schema/pago-precarga.schema.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new PagoPrecargaService();

router.use(authenticate);

router.get(
  '/',
  authorizePermisos(Permiso.MOVIMIENTOS_VER, Permiso.MOVIMIENTOS_REGISTRAR, Permiso.CAJA_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListPagoPrecargaQuerySchema.parse(req.query);
    const data = await service.listar(req.user, query);
    successList(res, data);
  })
);

router.get(
  '/conteo',
  authorizePermisos(Permiso.MOVIMIENTOS_VER, Permiso.MOVIMIENTOS_REGISTRAR, Permiso.CAJA_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const sedeId = String(req.query.sedeId ?? '');
    if (!sedeId) throw httpError('sedeId es obligatorio.', 400);
    const data = await service.conteoPendientes(req.user, sedeId);
    successResponse(res, data);
  })
);

router.post(
  '/',
  authorizePermisos(Permiso.MOVIMIENTOS_REGISTRAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreatePagoPrecargaSchema.parse(req.body);
    const data = await service.crear(req.user, body);
    successResponse(res, data, 201, { message: 'Pago precargado. Pendiente de confirmación.' });
  })
);

router.post(
  '/:id/confirmar',
  authorizePermisos(Permiso.MOVIMIENTOS_REGISTRAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.confirmar(req.user, String(req.params.id));
    successResponse(res, data, 200, { message: 'Pago confirmado y registrado como verificado.' });
  })
);

router.post(
  '/:id/cancelar',
  authorizePermisos(Permiso.MOVIMIENTOS_REGISTRAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.cancelar(req.user, String(req.params.id));
    successResponse(res, data, 200, { message: 'Precarga cancelada.' });
  })
);

export default router;
