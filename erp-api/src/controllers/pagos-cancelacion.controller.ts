import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import {
  CancelarPagoSchema,
  ConteoSolicitudesCancelacionQuerySchema,
  ListCancelacionesQuerySchema,
  ListSolicitudesCancelacionQuerySchema,
  ResolverSolicitudCancelacionSchema,
  SolicitarCancelacionSchema,
} from '../schema/pago-cancelacion.schema.js';
import { PagosCancelacionService } from '../services/pagos-cancelacion.service.js';
import { SolicitudesCancelacionService } from '../services/solicitudes-cancelacion.service.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new PagosCancelacionService();
const solicitudes = new SolicitudesCancelacionService();

router.use(authenticate);

router.get(
  '/cancelaciones',
  authorizePermisos(Permiso.PAGOS_CANCELAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListCancelacionesQuerySchema.parse(req.query);
    const data = await service.listarHistorial(req.user, query);
    successList(res, data);
  })
);

router.get(
  '/solicitudes-cancelacion/conteo',
  authorizePermisos(Permiso.PAGOS_CANCELAR),
  asyncHandler(async (req, res) => {
    const query = ConteoSolicitudesCancelacionQuerySchema.parse(req.query);
    const data = await solicitudes.conteoPendientes(query.sedeId);
    successResponse(res, data);
  })
);

router.get(
  '/solicitudes-cancelacion',
  authorizePermisos(Permiso.CLAVES_GENERAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListSolicitudesCancelacionQuerySchema.parse(req.query);
    const data = await solicitudes.listar(req.user, query);
    successList(res, data);
  })
);

router.post(
  '/solicitudes-cancelacion',
  authorizePermisos(Permiso.PAGOS_CANCELAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = SolicitarCancelacionSchema.parse(req.body);
    const data = await solicitudes.solicitar(req.user, body);
    successResponse(res, data, 201, {
      message: data.mensaje || 'Solicitud de cancelación creada.',
    });
  })
);

router.post(
  '/solicitudes-cancelacion/:id/resolver',
  authorizePermisos(Permiso.CLAVES_GENERAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = ResolverSolicitudCancelacionSchema.parse(req.body);
    const data = await solicitudes.resolver(req.user, String(req.params.id), body);
    successResponse(res, data, 200, {
      message: data.mensaje || 'Solicitud resuelta.',
    });
  })
);

/**
 * Cancelar pago:
 * - Admin/coord → cancelación directa (sin solicitud ni clave).
 * - Resto → crea solicitud pendiente de autorización.
 */
router.post(
  '/cancelar',
  authorizePermisos(Permiso.PAGOS_CANCELAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CancelarPagoSchema.parse(req.body);
    const data = await solicitudes.solicitar(req.user, {
      tipo: body.tipo,
      pagoId: body.pagoId,
      pagoIds: body.pagoIds,
      concepto: body.concepto?.trim() || `Cancelación ${body.tipo}`,
      monto: body.monto ?? 0,
      ...(body.motivo ? { motivo: body.motivo } : {}),
      ...(body.equipoId ? { equipoId: body.equipoId } : {}),
      ...(body.sedeId ? { sedeId: body.sedeId } : {}),
      ...(body.origenModulo ? { origenModulo: body.origenModulo } : {}),
    });
    const directo = String((data as { estado?: string }).estado || '') === 'APROBADA';
    successResponse(res, data, directo ? 200 : 201, {
      message:
        data.mensaje ||
        (directo
          ? 'Cancelación aplicada.'
          : 'Solicitud de cancelación creada. Pendiente de autorización.'),
    });
  })
);

export default router;
