import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import { MovimientosService } from '../services/movimientos.service.js';
import { SolicitudesCancelacionService } from '../services/solicitudes-cancelacion.service.js';
import { ListMovimientosQuerySchema, PostMovimientoSchema } from '../schema/movimiento.schema.js';
import { CancelarPagoModuloSchema } from '../schema/pago-cancelacion.schema.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new MovimientosService();
const solicitudesCancelacionService = new SolicitudesCancelacionService();

router.use(authenticate);

router.get(
  '/categorias',
  authorizePermisos(Permiso.MOVIMIENTOS_VER),
  asyncHandler(async (_req, res) => {
    successResponse(res, await service.obtenerCatalogos());
  })
);

router.get(
  '/',
  authorizePermisos(Permiso.MOVIMIENTOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);

    const query = ListMovimientosQuerySchema.parse(req.query);
    const filters: {
      jugadorId?: string;
      grupoId?: string;
      sedeId?: string;
      tipo?: (typeof query)['tipo'];
      fechaDesde?: Date;
      fechaHasta?: Date;
    } = {};

    if (query.jugadorId !== undefined) filters.jugadorId = query.jugadorId;
    if (query.grupoId !== undefined) filters.grupoId = query.grupoId;
    if (query.sedeId !== undefined) filters.sedeId = query.sedeId;
    if (query.tipo !== undefined) filters.tipo = query.tipo;
    if (query.fechaDesde !== undefined) filters.fechaDesde = query.fechaDesde;
    if (query.fechaHasta !== undefined) filters.fechaHasta = query.fechaHasta;

    const data = await service.listar(req.user, filters);
    successList(res, data);
  })
);

router.post(
  '/',
  authorizePermisos(Permiso.MOVIMIENTOS_REGISTRAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);

    const body = PostMovimientoSchema.parse(req.body);

    const payload: Parameters<typeof service.registrar>[0] = {
      tipo: body.tipo,
      concepto: body.concepto,
      monto: body.monto,
      fecha: body.fecha,
    };

    if (body.categoria !== undefined) payload.categoria = body.categoria;
    if (body.sedeId !== undefined) payload.sedeId = body.sedeId;
    if (body.grupoId !== undefined) payload.grupoId = body.grupoId;
    if (body.jugadorId !== undefined) payload.jugadorId = body.jugadorId;
    if (body.clave !== undefined) payload.clave = body.clave;
    if (body.nombre !== undefined) payload.nombre = body.nombre;
    if (body.recibo !== undefined) payload.recibo = body.recibo;
    if (body.responsable !== undefined) payload.responsable = body.responsable;
    if (body.registradoPor !== undefined) payload.registradoPorLabel = body.registradoPor;
    if (body.metodoPago !== undefined) payload.metodoPago = body.metodoPago;
    if (body.montoDescuento !== undefined) payload.montoDescuento = body.montoDescuento;
    if (body.motivoDescuento !== undefined) payload.motivoDescuento = body.motivoDescuento;
    if (body.claveAutorizacion !== undefined) payload.claveAutorizacion = body.claveAutorizacion;
    if (body.requiereAutorizacionDescuento !== undefined) {
      payload.requiereAutorizacionDescuento = body.requiereAutorizacionDescuento;
    }
    if (body.mesAplicado) payload.mesAplicado = body.mesAplicado;
    if (body.grupoCobroId) payload.grupoCobroId = body.grupoCobroId;
    if (body.origen !== undefined) payload.origen = body.origen;
    if (body.tipoJustificacion !== undefined) payload.tipoJustificacion = body.tipoJustificacion;
    if (body.comentariosJustificacion !== undefined) {
      payload.comentariosJustificacion = body.comentariosJustificacion;
    }
    if (body.conceptoDetalle !== undefined) payload.conceptoDetalle = body.conceptoDetalle;

    const data = await service.registrar(payload, req.user);

    successResponse(res, data, 201, {
      message: 'Movimiento registrado correctamente.',
    });
  })
);

router.post(
  '/pagos/:pagoId/cancelar',
  authorizePermisos(Permiso.PAGOS_CANCELAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CancelarPagoModuloSchema.parse(req.body ?? {});
    const data = await solicitudesCancelacionService.solicitarDesdeModulo(
      req.user,
      'ACADEMIA',
      req.params.pagoId as string,
      body
    );
    successResponse(res, data, 201, {
      message: 'Solicitud de cancelación creada. Pendiente de autorización.',
    });
  })
);

/**
 * POST /api/v1/movimientos/:movimientoId/cancelar
 * Cancela un egreso (gasto / nómina / retiro) con clave de autorización.
 */
router.post(
  '/:movimientoId/cancelar',
  authorizePermisos(Permiso.PAGOS_CANCELAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CancelarPagoModuloSchema.parse(req.body ?? {});
    const data = await solicitudesCancelacionService.solicitarDesdeModulo(
      req.user,
      'EGRESO',
      req.params.movimientoId as string,
      body
    );
    successResponse(res, data, 201, {
      message: 'Solicitud de cancelación creada. Pendiente de autorización.',
    });
  })
);

export default router;
