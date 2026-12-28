import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import { AsistenciaCrudService } from '../services/asistencia-crud.service.js';
import { AsistenciaChequeoService } from '../services/asistencia-chequeo.service.js';
import {
  ListAsistenciaQuerySchema,
  HistorialAsistenciaQuerySchema,
  PostAsistenciaSchema,
  CreateAsistenciaSchema,
  UpdateRegistroAsistenciaSchema,
  UpdateBloqueoAsistenciaSchema,
} from '../schema/asistencia-crud.schema.js';
import {
  ListChequeoAsistenciaQuerySchema,
  PostChequeoAsistenciaSchema,
  ResumenChequeoMensualQuerySchema,
} from '../schema/asistencia-chequeo.schema.js';
import {
  ActualizarComentarioSchema,
  CrearComentarioSchema,
} from '../schema/comentario.schema.js';
import { ComentariosService } from '../services/comentarios.service.js';
import { asyncHandler, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new AsistenciaCrudService();
const chequeoService = new AsistenciaChequeoService();
const comentariosService = new ComentariosService();

router.use(authenticate);

/** GET /asistencia/chequeo/resumen-mensual — conteo de chequeos por mes y responsable */
router.get(
  '/chequeo/resumen-mensual',
  authorizePermisos(Permiso.ASISTENCIA_CHEQUEO_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ResumenChequeoMensualQuerySchema.parse(req.query);
    const filters: { sedeId?: string; grupoId?: string } = {};
    if (query.sedeId) filters.sedeId = query.sedeId;
    if (query.grupoId) filters.grupoId = query.grupoId;
    const data = await chequeoService.resumenMensual(query.mes, req.user, filters);
    successResponse(res, data, 200, { results: data.totalChequeos });
  })
);

/** GET /asistencia/chequeo — consultar chequeo vs pase de lista */
router.get(
  '/chequeo',
  authorizePermisos(Permiso.ASISTENCIA_CHEQUEO_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const { grupoId, fecha } = ListChequeoAsistenciaQuerySchema.parse(req.query);
    const data = await chequeoService.obtenerChequeo(grupoId, fecha, req.user);
    successResponse(res, data, 200, { results: data.jugadores.length });
  })
);

/** POST /asistencia/chequeo — guardar chequeo y devolver diferencias con el pase de lista */
router.post(
  '/chequeo',
  authorizePermisos(Permiso.ASISTENCIA_CHEQUEO_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = PostChequeoAsistenciaSchema.parse(req.body);
    const data = await chequeoService.crearChequeo(
      {
        grupoId: body.grupoId,
        fecha: body.fecha,
        jugadores: body.jugadores,
        bloqueado: body.bloqueado,
      },
      req.user
    );
    const msg = data.comparacion.tieneDiferencias
      ? `Chequeo registrado con ${data.comparacion.diferencias.length} diferencia(s) respecto al pase de lista.`
      : 'Chequeo registrado: coincide con el pase de lista.';
    successResponse(res, data, 201, {
      message: msg,
      results: data.jugadores.length,
    });
  })
);

// ── Comentarios del pase de lista de doble revisión (chequeo) ──

/** POST /asistencia/chequeo/comentarios — agregar comentario a un chequeo */
router.post(
  '/chequeo/comentarios',
  authorizePermisos(Permiso.ASISTENCIA_CHEQUEO_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CrearComentarioSchema.parse(req.body);
    const data = await comentariosService.crear(req.user, body);
    successResponse(res, data, 201, { message: 'Comentario agregado correctamente.' });
  })
);

/** PATCH /asistencia/chequeo/comentarios/:id — editar comentario */
router.patch(
  '/chequeo/comentarios/:id',
  authorizePermisos(Permiso.ASISTENCIA_CHEQUEO_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = ActualizarComentarioSchema.parse(req.body);
    const data = await comentariosService.actualizar(req.user, req.params.id as string, body);
    successResponse(res, data, 200, { message: 'Comentario actualizado correctamente.' });
  })
);

/** DELETE /asistencia/chequeo/comentarios/:id — eliminar comentario */
router.delete(
  '/chequeo/comentarios/:id',
  authorizePermisos(Permiso.ASISTENCIA_CHEQUEO_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    await comentariosService.eliminar(req.user, req.params.id as string);
    successResponse(res, { id: req.params.id }, 200, {
      message: 'Comentario eliminado correctamente.',
    });
  })
);

router.get(
  '/',
  authorizePermisos(Permiso.ASISTENCIA_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const { grupoId, fecha } = ListAsistenciaQuerySchema.parse(req.query);
    const data = await service.listarPorGrupoYFecha(grupoId, fecha, req.user);
    successResponse(res, data, 200, {
      results: data.jugadores.length,
    });
  })
);

router.get(
  '/historial',
  authorizePermisos(Permiso.ASISTENCIA_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const { grupoId, mes } = HistorialAsistenciaQuerySchema.parse(req.query);
    const data = await service.listarHistorialPorGrupo(grupoId, mes, req.user);
    successResponse(res, data, 200, { results: data.length });
  })
);

router.get(
  '/:claseId',
  authorizePermisos(Permiso.ASISTENCIA_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.obtenerPorId(req.params.claseId as string, req.user);
    successResponse(res, data, 200, { results: data.jugadores.length });
  })
);

router.post(
  '/',
  authorizePermisos(Permiso.ASISTENCIA_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);

    const frontendBody = PostAsistenciaSchema.safeParse(req.body);

    if (frontendBody.success) {
      const body = frontendBody.data;
      const data = await service.crearDesdeFrontend(
        {
          grupoId: body.grupoId,
          fecha: body.fecha,
          jugadores: body.jugadores,
          bloqueado: body.bloqueado,
          creadoPorLabel: body.creadoPor,
        },
        req.user
      );
      const creado = data.creado !== false;
      successResponse(res, data, creado ? 201 : 200, {
        message: creado
          ? 'Pase de lista registrado correctamente.'
          : 'Pase de lista actualizado correctamente.',
        results: data.jugadores.length,
      });
      return;
    }

    const legacyBody = CreateAsistenciaSchema.parse(req.body);
    const data = await service.crear(
      {
        grupoId: legacyBody.grupoId,
        fecha: legacyBody.fecha,
        registros: legacyBody.registros,
        bloqueado: legacyBody.bloqueado,
      },
      req.user
    );
    successResponse(res, data, 201, {
      message: 'Pase de lista registrado correctamente.',
      results: data.jugadores.length,
    });
  })
);

router.patch(
  '/:claseId/bloqueo',
  authorizePermisos(Permiso.ASISTENCIA_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const { bloqueado } = UpdateBloqueoAsistenciaSchema.parse(req.body);
    const data = await service.cambiarBloqueo(req.params.claseId as string, bloqueado, req.user);
    const msg = bloqueado
      ? 'Pase de lista bloqueado correctamente.'
      : 'Pase de lista desbloqueado. Puede editarlo durante el horario de entrenamiento.';
    successResponse(res, data, 200, { message: msg });
  })
);

router.patch(
  '/:claseId/registros/:registroId',
  authorizePermisos(Permiso.ASISTENCIA_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const { asistio } = UpdateRegistroAsistenciaSchema.parse(req.body);
    const data = await service.actualizarRegistro(
      req.params.claseId as string,
      req.params.registroId as string,
      asistio,
      req.user
    );
    successResponse(res, data, 200, { message: 'Registro actualizado correctamente.' });
  })
);

router.delete(
  '/:claseId',
  authorizePermisos(Permiso.ASISTENCIA_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.eliminar(req.params.claseId as string, req.user);
    successResponse(res, data, 200, { message: 'Asistencia eliminada correctamente.' });
  })
);

export default router;
