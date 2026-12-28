import { Router } from 'express';
import { Permiso as P } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import {
  ActualizarDescuentoDeudaSchema,
  CrearDeudaCobroSchema,
  ListarDeudasCobroQuerySchema,
} from '../schema/deuda-cobro.schema.js';
import { DeudaCobroService } from '../services/deuda-cobro.service.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new DeudaCobroService();

router.use(authenticate);

router.get(
  '/',
  authorizePermisos(P.MOVIMIENTOS_VER, P.CURSOS_VERANO_PAGOS_VER, P.TORNEOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListarDeudasCobroQuerySchema.parse(req.query);
    const data = await service.listar(req.user, {
      ...(query.origen !== undefined ? { origen: query.origen } : {}),
      ...(query.alumnoId !== undefined ? { alumnoId: query.alumnoId } : {}),
      ...(query.inscripcionId !== undefined ? { inscripcionId: query.inscripcionId } : {}),
      ...(query.equipoTorneoId !== undefined ? { equipoTorneoId: query.equipoTorneoId } : {}),
      ...(query.estado !== undefined ? { estado: query.estado } : {}),
    });
    successList(res, data);
  })
);

router.post(
  '/',
  authorizePermisos(P.MOVIMIENTOS_REGISTRAR, P.CURSOS_VERANO_PAGOS_REGISTRAR, P.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CrearDeudaCobroSchema.parse(req.body);
    const data = await service.crear(req.user, body);
    successResponse(res, data, 201, { message: 'Deuda registrada correctamente.' });
  })
);

router.get(
  '/:id',
  authorizePermisos(P.MOVIMIENTOS_VER, P.CURSOS_VERANO_PAGOS_VER, P.TORNEOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.obtener(req.user, req.params.id as string);
    successResponse(res, data);
  })
);

router.patch(
  '/:id/descuento',
  authorizePermisos(P.MOVIMIENTOS_REGISTRAR, P.CURSOS_VERANO_PAGOS_REGISTRAR, P.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = ActualizarDescuentoDeudaSchema.parse(req.body);
    const data = await service.actualizarDescuento(req.user, req.params.id as string, body);
    successResponse(res, data, 200, { message: 'Descuento actualizado.' });
  })
);

export default router;
