import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import { JugadoresService } from '../services/jugadores.service.js';
import {
  CreateJugadorSchema,
  CreateJugadorPruebaSchema,
  UpdateJugadorSchema,
  ListJugadoresQuerySchema,
  SetJugadorActivoSchema,
} from '../schema/jugador.schema.js';
import { ImportAlumnosExcelFormSchema } from '../schema/alumno-import.schema.js';
import { uploadAlumnosExcel, requireUploadedExcel } from '../middleware/uploadExcel.middleware.js';
import { uploadFotoAlumno, requireUploadedFoto, requireUuidParam } from '../middleware/uploadFotoAlumno.middleware.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new JugadoresService();

router.use(authenticate);

router.get(
  '/',
  authorizePermisos(Permiso.JUGADORES_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListJugadoresQuerySchema.parse(req.query);
    const filters: { grupoId?: string; sedeId?: string; activo?: boolean } = {};
    if (query.grupoId !== undefined) filters.grupoId = query.grupoId;
    if (query.sedeId !== undefined) filters.sedeId = query.sedeId;
    if (query.activo !== undefined) filters.activo = query.activo;
    const data = await service.listar(req.user, filters);
    successList(res, data);
  })
);

router.post(
  '/importar-excel',
  authorizePermisos(Permiso.JUGADORES_GESTIONAR),
  uploadAlumnosExcel,
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const file = requireUploadedExcel(req);
    const form = ImportAlumnosExcelFormSchema.parse(req.body);
    const resultado = await service.importarDesdeExcel(file.buffer, req.user, form.grupoId);
    const statusCode = resultado.insertados > 0 ? 201 : 400;
    res.status(statusCode).json({
      status: resultado.insertados > 0 ? 'success' : 'error',
      message:
        resultado.insertados > 0
          ? `Importación completada: ${resultado.insertados} jugador(es) registrado(s).`
          : 'No se insertó ningún jugador. Revise los errores por fila.',
      data: resultado,
    });
  })
);

router.get(
  '/prueba',
  authorizePermisos(Permiso.JUGADORES_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListJugadoresQuerySchema.parse(req.query);
    const filters: { grupoId?: string; sedeId?: string; activo?: boolean } = {};
    if (query.grupoId !== undefined) filters.grupoId = query.grupoId;
    if (query.sedeId !== undefined) filters.sedeId = query.sedeId;
    if (query.activo !== undefined) filters.activo = query.activo;
    const data = await service.listarPrueba(req.user, filters);
    successList(res, data);
  })
);

router.post(
  '/prueba',
  authorizePermisos(Permiso.JUGADORES_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateJugadorPruebaSchema.parse(req.body);
    const data = await service.crearPrueba(body, req.user);
    successResponse(res, data, 201, { message: 'Jugador de prueba registrado correctamente.' });
  })
);

router.patch(
  '/prueba/:id/baja',
  authorizePermisos(Permiso.JUGADORES_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.darDeBajaPrueba(req.params.id as string, req.user);
    successResponse(res, data, 200, { message: 'Jugador de prueba dado de baja correctamente.' });
  })
);

router.delete(
  '/prueba/:id',
  authorizePermisos(Permiso.JUGADORES_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.eliminarPrueba(req.params.id as string, req.user);
    successResponse(res, data, 200, { message: 'Jugador de prueba eliminado correctamente.' });
  })
);

router.post(
  '/:id/foto',
  authorizePermisos(Permiso.JUGADORES_GESTIONAR),
  requireUuidParam,
  (req, res, next) => {
    uploadFotoAlumno(req, res, next);
  },
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const file = requireUploadedFoto(req);
    const data = await service.subirFoto(req.params.id as string, file.filename, req.user);
    successResponse(res, data, 200, { message: 'Foto del jugador actualizada correctamente.' });
  })
);

router.delete(
  '/:id/foto',
  authorizePermisos(Permiso.JUGADORES_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.eliminarFoto(req.params.id as string, req.user);
    successResponse(res, data, 200, { message: 'Foto del jugador eliminada correctamente.' });
  })
);

router.get(
  '/:id',
  authorizePermisos(Permiso.JUGADORES_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.obtenerPorId(req.params.id as string, req.user);
    successResponse(res, data);
  })
);

router.post(
  '/',
  // Jugadores = alumnos; cajero suele tener alumnos.gestionar (a veces sin jugadores.gestionar).
  authorizePermisos(Permiso.JUGADORES_GESTIONAR, Permiso.ALUMNOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateJugadorSchema.parse(req.body);
    const data = await service.crear(body, req.user);
    successResponse(res, data, 201, { message: 'Jugador registrado correctamente.' });
  })
);

router.patch(
  '/:id/activo',
  authorizePermisos(Permiso.JUGADORES_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const { activo, comentarios } = SetJugadorActivoSchema.parse(req.body);
    const data = await service.setActivo(
      req.params.id as string,
      activo,
      req.user,
      comentarios
    );
    successResponse(res, data, 200, {
      message: activo ? 'Jugador activado correctamente.' : 'Jugador dado de baja correctamente.',
    });
  })
);

router.get(
  '/:id/historial-activo',
  authorizePermisos(Permiso.JUGADORES_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.listarHistorialActivo(req.params.id as string, req.user);
    successList(res, data);
  })
);

router.patch(
  '/:id',
  authorizePermisos(Permiso.JUGADORES_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateJugadorSchema.parse(req.body);
    const data = await service.actualizar(req.params.id as string, body, req.user);
    successResponse(res, data, 200, { message: 'Jugador actualizado correctamente.' });
  })
);

router.delete(
  '/:id',
  authorizePermisos(Permiso.JUGADORES_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.eliminar(req.params.id as string, req.user);
    successResponse(res, data, 200, { message: 'Jugador dado de baja correctamente.' });
  })
);

export default router;
