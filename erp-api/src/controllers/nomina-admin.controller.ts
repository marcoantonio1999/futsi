import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import { MontosNominaAdminService } from '../services/montos-nomina-admin.service.js';
import {
  DeleteMontoNominaAdminParamsSchema,
  DeleteMontoNominaAdminQuerySchema,
  ListMontosNominaAdminQuerySchema,
  UpsertMontosNominaAdminSchema,
} from '../schema/montos-nomina-admin.schema.js';
import { asyncHandler, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new MontosNominaAdminService();

router.use(authenticate);

router.get(
  '/montos',
  authorizePermisos(Permiso.NOMINA_COACHES_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListMontosNominaAdminQuerySchema.parse(req.query);
    const data = await service.listar(req.user, query.sedeId);
    successResponse(res, data);
  })
);

router.put(
  '/montos',
  authorizePermisos(Permiso.NOMINA_COACHES_CONFIGURAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpsertMontosNominaAdminSchema.parse(req.body);
    const data = await service.configurar(
      req.user,
      body.sedeId,
      body.montos.map((m) => ({
        ...(m.id ? { id: m.id } : {}),
        ...(m.usuarioId !== undefined ? { usuarioId: m.usuarioId } : {}),
        nombre: m.nombre,
        monto: m.monto,
        ...(m.notas !== undefined ? { notas: m.notas } : {}),
      }))
    );
    successResponse(res, data, 200, {
      message: 'Nómina administrativa actualizada correctamente.',
    });
  })
);

router.delete(
  '/montos/:id',
  authorizePermisos(Permiso.NOMINA_COACHES_CONFIGURAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const params = DeleteMontoNominaAdminParamsSchema.parse(req.params);
    const query = DeleteMontoNominaAdminQuerySchema.parse(req.query);
    const data = await service.eliminar(req.user, params.id, query.sedeId);
    successResponse(res, data, 200, {
      message: 'Personal administrativo eliminado del catálogo.',
    });
  })
);

export default router;
