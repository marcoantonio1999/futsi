import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import { DashboardAuditoriaQuerySchema } from '../schema/dashboard-auditoria.schema.js';
import { VentasAdminQuerySchema } from '../schema/ventas-admin.schema.js';
import { CajaFinalQuerySchema, CorteDiarioQuerySchema } from '../schema/caja.schema.js';
import { DashboardAuditoriaService } from '../services/dashboard-auditoria.service.js';
import { VentasAdminService } from '../services/ventas-admin.service.js';
import { CajaService } from '../services/caja.service.js';
import { asyncHandler, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const auditoriaService = new DashboardAuditoriaService();
const ventasService = new VentasAdminService();
const cajaService = new CajaService();

router.use(authenticate);

router.get(
  '/auditoria/cruce-asistencia-pagos',
  authorizePermisos(Permiso.DASHBOARD_AUDITORIA),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);

    const query = DashboardAuditoriaQuerySchema.parse(req.query);
    const data = await auditoriaService.obtenerCruceAsistenciaPagos(req.user, query);

    successResponse(res, data, 200, {
      message: 'Reporte de auditoría generado correctamente.',
    });
  })
);

router.get(
  '/ventas/resumen',
  authorizePermisos(Permiso.DASHBOARD_VENTAS),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);

    const query = VentasAdminQuerySchema.parse(req.query);
    const data = await ventasService.obtenerResumenVentas(req.user, query);

    successResponse(res, data, 200, {
      message: 'Resumen de ventas generado correctamente.',
    });
  })
);

router.get(
  '/ventas/cuadre-efectivo',
  authorizePermisos(Permiso.DASHBOARD_VENTAS),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);

    const query = VentasAdminQuerySchema.parse(req.query);
    const data = await ventasService.obtenerCuadreEfectivo(req.user, query);

    successResponse(res, data, 200, {
      message: 'Cuadre de efectivo generado correctamente.',
    });
  })
);

router.get(
  '/ventas/utilidad-estimada',
  authorizePermisos(Permiso.DASHBOARD_VENTAS),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);

    const query = VentasAdminQuerySchema.parse(req.query);
    const data = await ventasService.obtenerUtilidadEstimada(req.user, query);

    successResponse(res, data, 200, {
      message: 'Utilidad estimada generada correctamente.',
    });
  })
);

router.get(
  '/caja/final',
  authorizePermisos(Permiso.CAJA_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);

    const query = CajaFinalQuerySchema.parse(req.query);
    const data = await cajaService.obtenerCajaFinal(req.user, query);

    successResponse(res, data, 200, {
      message: 'Cálculo de caja final generado correctamente.',
    });
  })
);

router.get(
  '/caja/corte-diario',
  authorizePermisos(Permiso.CAJA_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);

    const query = CorteDiarioQuerySchema.parse(req.query);
    const data = await cajaService.obtenerCorteDiario(req.user, query);

    successResponse(res, data, 200, {
      message: 'Corte diario generado correctamente.',
    });
  })
);

export default router;
