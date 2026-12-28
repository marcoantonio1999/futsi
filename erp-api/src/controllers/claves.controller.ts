import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import {
  AutorizarClaveCancelacionSchema,
  EstablecerClavePersonalSchema,
  GenerarClaveSchema,
  ListClavesAutorizacionQuerySchema,
} from '../schema/clave.schema.js';
import { ClavesAutorizacionService } from '../services/claves-autorizacion.service.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const autorizacionService = new ClavesAutorizacionService();

router.use(authenticate);

const MSG_DEPRECATED =
  'Las claves aleatorias ya no se usan. Configura tu clave personal en Gerencia → Clave autorización.';

router.get(
  '/mi-clave',
  authorizePermisos(Permiso.CLAVES_GENERAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await autorizacionService.estadoClavePersonal(req.user);
    successResponse(res, data);
  })
);

router.post(
  '/mi-clave',
  authorizePermisos(Permiso.CLAVES_GENERAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = EstablecerClavePersonalSchema.parse(req.body);
    const data = await autorizacionService.establecerClavePersonal(req.user, body);
    successResponse(res, data, 200, { message: data.mensaje });
  })
);

router.post(
  '/generar',
  authorizePermisos(Permiso.CLAVES_GENERAR),
  asyncHandler(async (_req, res) => {
    GenerarClaveSchema.parse(_req.body ?? {});
    throw httpError(MSG_DEPRECATED, 410);
  })
);

router.post(
  '/autorizar-cancelacion',
  authorizePermisos(Permiso.CLAVES_GENERAR),
  asyncHandler(async (req, res) => {
    AutorizarClaveCancelacionSchema.parse(req.body);
    throw httpError(MSG_DEPRECATED, 410);
  })
);

router.post(
  '/autorizar-descuento-cobro',
  authorizePermisos(Permiso.CLAVES_GENERAR),
  asyncHandler(async (req, res) => {
    AutorizarClaveCancelacionSchema.parse(req.body);
    throw httpError(MSG_DEPRECATED, 410);
  })
);

router.get(
  '/autorizaciones',
  authorizePermisos(Permiso.CLAVES_GENERAR),
  asyncHandler(async (req, res) => {
    ListClavesAutorizacionQuerySchema.parse(req.query);
    successList(res, await autorizacionService.listar());
  })
);

router.post(
  '/autorizaciones/:id/revocar',
  authorizePermisos(Permiso.CLAVES_GENERAR),
  asyncHandler(async () => {
    throw httpError(MSG_DEPRECATED, 410);
  })
);

export default router;
