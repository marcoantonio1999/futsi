import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import { ListNotasPagoQuerySchema, NotasPagoMultiplesSchema, ListNotasUnificadasQuerySchema, GuardarSnapshotTicketNotaSchema } from '../schema/nota-pago.schema.js';
import { NotaPagoService } from '../services/nota-pago.service.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new NotaPagoService();

const permisosNotas = [
  Permiso.MOVIMIENTOS_VER,
  Permiso.CURSOS_VERANO_PAGOS_VER,
  Permiso.CURSOS_VERANO_GASTOS_GESTIONAR,
  Permiso.CURSOS_VERANO_MOVIMIENTOS_VER,
] as const;

function enviarPdf(
  res: import('express').Response,
  pdf: Buffer,
  filename: string,
  inline: boolean
) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Length', pdf.length);
  const safeName = filename.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120) || 'nota.pdf';
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`
  );
  res.send(pdf);
}

router.use(authenticate);

router.get(
  '/',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);

    const query = ListNotasPagoQuerySchema.parse(req.query);
    const filters: Parameters<typeof service.listar>[1] = {};

    if (query.sedeId !== undefined) filters.sedeId = query.sedeId;
    if (query.alumnoId !== undefined) filters.alumnoId = query.alumnoId;
    if (query.inscripcionCursoVeranoId !== undefined) {
      filters.inscripcionCursoVeranoId = query.inscripcionCursoVeranoId;
    }
    if (query.cursoVeranoId !== undefined) filters.cursoVeranoId = query.cursoVeranoId;
    if (query.movimientoId !== undefined) filters.movimientoId = query.movimientoId;
    if (query.origen !== undefined) filters.origen = query.origen;
    if (query.tipoComprobante !== undefined) filters.tipoComprobante = query.tipoComprobante;
    if (query.fechaDesde !== undefined) filters.fechaDesde = query.fechaDesde;
    if (query.fechaHasta !== undefined) filters.fechaHasta = query.fechaHasta;

    successList(res, await service.listar(req.user, filters));
  })
);

router.post(
  '/multiples/pdf',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = NotasPagoMultiplesSchema.parse(req.body);
    const inline = req.query.inline === 'true';
    const { pdf, filename } = await service.generarPdfMultiples(req.user, body);
    enviarPdf(res, pdf, filename, inline);
  })
);

router.post(
  '/multiples',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = NotasPagoMultiplesSchema.parse(req.body);
    const data = await service.obtenerMultiples(req.user, body);
    successList(res, data);
  })
);

/** Crea (o reutiliza) una nota unificada persistida y la enlaza al historial. */
router.post(
  '/unificar/pdf',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = NotasPagoMultiplesSchema.parse(req.body);
    const inline = req.query.inline === 'true';
    const { pdf, filename } = await service.generarPdfUnificada(req.user, body);
    enviarPdf(res, pdf, filename, inline);
  })
);

router.post(
  '/unificar',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = NotasPagoMultiplesSchema.parse(req.body);
    const data = await service.obtenerUnificada(req.user, body);
    successResponse(res, data, 201, {
      message: 'Nota unificada creada y enlazada al historial de pagos/egresos.',
    });
  })
);

router.get(
  '/unificadas',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListNotasUnificadasQuerySchema.parse(req.query);
    const filters: Parameters<typeof service.listarUnificadas>[1] = {};
    if (query.sedeId !== undefined) filters.sedeId = query.sedeId;
    if (query.tipoComprobante !== undefined) filters.tipoComprobante = query.tipoComprobante;
    if (query.origen !== undefined) filters.origen = query.origen;
    if (query.alumnoId !== undefined) filters.alumnoId = query.alumnoId;
    if (query.inscripcionCursoVeranoId !== undefined) {
      filters.inscripcionCursoVeranoId = query.inscripcionCursoVeranoId;
    }
    if (query.fechaDesde !== undefined) filters.fechaDesde = query.fechaDesde;
    if (query.fechaHasta !== undefined) filters.fechaHasta = query.fechaHasta;
    successList(res, await service.listarUnificadas(req.user, filters));
  })
);

router.get(
  '/unificadas/folio/:folio/pdf',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const unificada = await service.obtenerUnificadaPorFolio(req.user, req.params.folio as string);
    const inline = req.query.inline === 'true';
    const { pdf, filename } = await service.generarPdfUnificadaPorId(req.user, unificada.id);
    enviarPdf(res, pdf, filename, inline);
  })
);

router.get(
  '/unificadas/folio/:folio',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    successResponse(res, await service.obtenerUnificadaPorFolio(req.user, req.params.folio as string));
  })
);

router.get(
  '/unificadas/:id/pdf',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const inline = req.query.inline === 'true';
    const { pdf, filename } = await service.generarPdfUnificadaPorId(req.user, req.params.id as string);
    enviarPdf(res, pdf, filename, inline);
  })
);

router.get(
  '/unificadas/:id',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    successResponse(res, await service.obtenerUnificadaPorId(req.user, req.params.id as string));
  })
);

router.get(
  '/movimiento/:movimientoId/pdf',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const inline = req.query.inline === 'true';
    const { pdf, filename } = await service.generarPdfPorMovimientoId(
      req.user,
      req.params.movimientoId as string
    );
    enviarPdf(res, pdf, filename, inline);
  })
);

router.get(
  '/movimiento/:movimientoId',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    successResponse(res, await service.obtenerPorMovimientoId(req.user, req.params.movimientoId as string));
  })
);

router.get(
  '/folio/:folio/pdf',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const inline = req.query.inline === 'true';
    const { pdf, filename } = await service.generarPdfPorFolio(req.user, req.params.folio as string);
    enviarPdf(res, pdf, filename, inline);
  })
);

router.get(
  '/folio/:folio',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    successResponse(res, await service.obtenerPorFolio(req.user, req.params.folio as string));
  })
);

router.patch(
  '/:id/ticket-snapshot',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = GuardarSnapshotTicketNotaSchema.parse(req.body);
    successResponse(
      res,
      await service.guardarSnapshotTicketNota(req.user, req.params.id as string, body)
    );
  })
);

router.get(
  '/:id/pdf',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const inline = req.query.inline === 'true';
    const { pdf, filename } = await service.generarPdfPorId(req.user, req.params.id as string);
    enviarPdf(res, pdf, filename, inline);
  })
);

router.get(
  '/:id',
  authorizePermisos(...permisosNotas),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    successResponse(res, await service.obtenerPorId(req.user, req.params.id as string));
  })
);

export default router;
