import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import { ClavesIngresoService } from '../services/claves-ingreso.service.js';
import { MontosClaveIngresoService } from '../services/montos-clave-ingreso.service.js';
import {
  CreateClaveIngresoSchema,
  UpdateClaveIngresoSchema,
  ListClavesIngresoQuerySchema,
} from '../schema/clave-ingreso.schema.js';
import {
  ListMontosClaveIngresoQuerySchema,
  UpsertMontosClaveIngresoSchema,
} from '../schema/montos-clave-ingreso.schema.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new ClavesIngresoService();
const montosService = new MontosClaveIngresoService();

router.use(authenticate);

router.get(
  '/montos',
  authorizePermisos(Permiso.CLAVES_INGRESO_MONTOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListMontosClaveIngresoQuerySchema.parse(req.query);
    const data = await montosService.listar(req.user, query.sedeId);
    successResponse(res, data);
  })
);

router.put(
  '/montos',
  authorizePermisos(Permiso.CLAVES_INGRESO_MONTOS_CONFIGURAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpsertMontosClaveIngresoSchema.parse(req.body);
    const data = await montosService.configurar(req.user, body.sedeId, body.montos);
    successResponse(res, data, 200, {
      message: 'Montos predefinidos actualizados correctamente.',
    });
  })
);

router.get(
  '/clasificaciones',
  authorizePermisos(Permiso.CLAVES_INGRESO_VER),
  asyncHandler(async (_req, res) => {
    const data = await service.listarClasificaciones();
    successList(res, data);
  })
);

router.get(
  '/',
  authorizePermisos(Permiso.CLAVES_INGRESO_VER),
  asyncHandler(async (req, res) => {
    const query = ListClavesIngresoQuerySchema.parse(req.query);
    const filters: {
      activo?: boolean;
      ambito?: 'ACADEMIA' | 'TORNEO' | 'AMBOS';
      sedeId?: string;
    } = {};
    if (query.activo !== undefined) filters.activo = query.activo;
    if (query.ambito !== undefined) filters.ambito = query.ambito;
    if (query.sedeId !== undefined) filters.sedeId = query.sedeId;
    const data = await service.listar(filters, req.user);
    successList(res, data);
  })
);

router.get(
  '/:id',
  authorizePermisos(Permiso.CLAVES_INGRESO_VER),
  asyncHandler(async (req, res) => {
    const data = await service.obtenerPorId(req.params.id as string);
    successResponse(res, data);
  })
);

router.post(
  '/',
  authorizePermisos(Permiso.CLAVES_INGRESO_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateClaveIngresoSchema.parse(req.body);
    const data = await service.crear(body, req.user);
    successResponse(res, data, 201, { message: 'Clave de ingreso creada correctamente.' });
  })
);

router.patch(
  '/:id',
  authorizePermisos(Permiso.CLAVES_INGRESO_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateClaveIngresoSchema.parse(req.body);
    const payload: {
      clave?: string;
      categoria?: string;
      descripcion?: string;
      ambito?: 'ACADEMIA' | 'TORNEO' | 'AMBOS';
      activo?: boolean;
      clasificacionId?: string;
    } = {};
    if (body.clave !== undefined) payload.clave = body.clave;
    if (body.categoria !== undefined) payload.categoria = body.categoria;
    if (body.descripcion !== undefined) payload.descripcion = body.descripcion;
    if (body.ambito !== undefined) payload.ambito = body.ambito;
    if (body.activo !== undefined) payload.activo = body.activo;
    if (body.clasificacionId !== undefined) payload.clasificacionId = body.clasificacionId;
    const data = await service.actualizar(req.params.id as string, payload, req.user);
    successResponse(res, data, 200, { message: 'Clave de ingreso actualizada correctamente.' });
  })
);

router.delete(
  '/:id',
  authorizePermisos(Permiso.CLAVES_INGRESO_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.eliminar(req.params.id as string, req.user);
    successResponse(res, data, 200, { message: 'Clave de ingreso dada de baja correctamente.' });
  })
);

export default router;
