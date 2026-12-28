import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.middleware.js';
import { VerificacionDescuentoService } from '../services/verificacion-descuento.service.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new VerificacionDescuentoService();

router.use(authenticate);

const AutorizarDescuentoSchema = z.object({
  claveAutorizacion: z
    .string()
    .min(8, { message: 'Ingresa tu clave personal de autorización' })
    .max(64),
});

router.get(
  '/conteo',
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.conteoPendientes(req.user);
    successResponse(res, data);
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const estadoRaw = String(req.query.estado ?? 'PENDIENTE').toUpperCase();
    const estado =
      estadoRaw === 'AUTORIZADO' || estadoRaw === 'TODOS' ? estadoRaw : 'PENDIENTE';
    const data = await service.listar(req.user, estado);
    successList(res, data);
  })
);

router.post(
  '/:id/autorizar',
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = AutorizarDescuentoSchema.parse(req.body ?? {});
    const data = await service.autorizar(
      req.user,
      String(req.params.id),
      body.claveAutorizacion
    );
    successResponse(res, data, 200, { message: 'Descuento autorizado.' });
  })
);

export default router;
