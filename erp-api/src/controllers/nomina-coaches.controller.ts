import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import { MontosNominaCoachService } from '../services/montos-nomina-coach.service.js';
import {
  DeleteMontoNominaCoachParamsSchema,
  DeleteMontoNominaCoachQuerySchema,
  ListMontosNominaCoachQuerySchema,
  RegistrarCoachNominaSchema,
  UpsertMontosNominaCoachSchema,
} from '../schema/montos-nomina-coach.schema.js';
import { asyncHandler, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new MontosNominaCoachService();

router.use(authenticate);

router.get(
  '/montos',
  authorizePermisos(Permiso.NOMINA_COACHES_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListMontosNominaCoachQuerySchema.parse(req.query);
    const data = await service.listar(req.user, query.sedeId);
    successResponse(res, data);
  })
);

router.put(
  '/montos',
  authorizePermisos(Permiso.NOMINA_COACHES_CONFIGURAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpsertMontosNominaCoachSchema.parse(req.body);
    const data = await service.configurar(
      req.user,
      body.sedeId,
      body.montos.map((m) => ({
        entrenadorId: m.entrenadorId,
        ...(m.monto != null ? { monto: m.monto } : {}),
        ...(m.sueldo != null ? { sueldo: m.sueldo } : {}),
        ...(m.sueldoExtra != null ? { sueldoExtra: m.sueldoExtra } : {}),
        ...(m.viaticos != null ? { viaticos: m.viaticos } : {}),
        ...(m.nombre !== undefined ? { nombre: m.nombre } : {}),
        ...(m.notas !== undefined ? { notas: m.notas } : {}),
      }))
    );
    successResponse(res, data, 200, {
      message: 'Nóminas de coaches actualizadas correctamente.',
    });
  })
);

router.post(
  '/registrar',
  authorizePermisos(Permiso.NOMINA_COACHES_CONFIGURAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = RegistrarCoachNominaSchema.parse(req.body);
    const data = await service.registrarCoach(req.user, {
      nombre: body.nombre,
      email: body.email,
      ...(body.monto != null ? { monto: body.monto } : {}),
      ...(body.sueldo != null ? { sueldo: body.sueldo } : {}),
      ...(body.sueldoExtra != null ? { sueldoExtra: body.sueldoExtra } : {}),
      ...(body.viaticos != null ? { viaticos: body.viaticos } : {}),
      ...(body.sedeId ? { sedeId: body.sedeId } : {}),
      ...(body.password ? { password: body.password } : {}),
      ...(body.notas !== undefined ? { notas: body.notas } : {}),
    });
    successResponse(res, data, 201, {
      message: data.passwordTemporal
        ? 'Coach registrado. Guarda la contraseña temporal.'
        : 'Coach registrado en el catálogo de la sede.',
    });
  })
);

router.delete(
  '/montos/:entrenadorId',
  authorizePermisos(Permiso.NOMINA_COACHES_CONFIGURAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const params = DeleteMontoNominaCoachParamsSchema.parse(req.params);
    const query = DeleteMontoNominaCoachQuerySchema.parse(req.query);
    const data = await service.eliminar(req.user, params.entrenadorId, query.sedeId);
    successResponse(res, data, 200, {
      message: 'Coach eliminado del catálogo de nómina.',
    });
  })
);

export default router;
