import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import {
  SendEmailSchema,
  SendNotaPagoEmailSchema,
  SendTestEmailSchema,
} from '../schema/email.schema.js';
import { EmailService } from '../services/email.service.js';
import { asyncHandler, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';
import { emailRateLimit } from '../middleware/rateLimit.middleware.js';

const router = Router();
const service = new EmailService();

router.use(authenticate);

router.get(
  '/estado',
  authorizePermisos(Permiso.CORREOS_VER),
  asyncHandler(async (_req, res) => {
    successResponse(res, service.obtenerEstado());
  })
);

router.post(
  '/verificar',
  emailRateLimit,
  authorizePermisos(Permiso.CORREOS_ENVIAR),
  asyncHandler(async (_req, res) => {
    successResponse(res, await service.verificarConexion(), 200, {
      message: 'Conexión SMTP verificada correctamente.',
    });
  })
);

router.post(
  '/prueba',
  emailRateLimit,
  authorizePermisos(Permiso.CORREOS_ENVIAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = SendTestEmailSchema.parse(req.body);
    const data = await service.enviarPrueba(req.user, body);
    successResponse(res, data, 200, { message: 'Correo de prueba enviado correctamente.' });
  })
);

router.post(
  '/enviar',
  emailRateLimit,
  authorizePermisos(Permiso.CORREOS_ENVIAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = SendEmailSchema.parse(req.body);
    const data = await service.enviar(req.user, body);
    successResponse(res, data, 200, { message: 'Correo enviado correctamente.' });
  })
);

router.post(
  '/notas-pago/:id/enviar',
  emailRateLimit,
  authorizePermisos(Permiso.CORREOS_ENVIAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = SendNotaPagoEmailSchema.parse(req.body);
    const data = await service.enviarNotaPago(req.user, req.params.id as string, body);
    successResponse(res, data, 200, { message: 'Nota de pago enviada por correo correctamente.' });
  })
);

export default router;
