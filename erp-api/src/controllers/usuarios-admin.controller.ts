import { Router } from 'express';
import { Permiso, type PermisoCatalogoItem } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import {
  CreateUsuarioAdminSchema,
  CatalogoPermisosQuerySchema,
  ListUsuariosAdminQuerySchema,
  UpdatePermisosUsuarioSchema,
  UpdateUsuarioAdminSchema,
} from '../schema/usuarios-admin.schema.js';
import { UsuariosAdminService } from '../services/usuarios-admin.service.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new UsuariosAdminService();

router.use(authenticate);

router.post(
  '/',
  authorizePermisos(Permiso.USUARIOS_AGREGAR),
  asyncHandler(async (req, res) => {
    const body = CreateUsuarioAdminSchema.parse(req.body);
    const payload: {
      email: string;
      nombre: string;
      password: string;
      rol: (typeof body)['rol'];
      sedeId?: string;
    } = {
      email: body.email,
      nombre: body.nombre,
      password: body.password,
      rol: body.rol,
    };
    if (body.sedeId !== undefined) payload.sedeId = body.sedeId;

    const data = await service.crearUsuario(payload);
    successResponse(res, data, 201, { message: 'Usuario creado correctamente.' });
  })
);

router.get(
  '/permisos/modulos',
  authorizePermisos(Permiso.USUARIOS_GESTIONAR),
  asyncHandler(async (_req, res) => {
    const data = service.obtenerModulosPermisos();
    successList(res, data);
  })
);

router.get(
  '/permisos/catalogo',
  authorizePermisos(Permiso.USUARIOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    const query = CatalogoPermisosQuerySchema.parse(req.query);
    const data = service.obtenerCatalogoPermisos(query.modulo, query.agrupado);
    if (query.agrupado) {
      successResponse(res, data);
      return;
    }
    successList(res, data as PermisoCatalogoItem[]);
  })
);

router.get(
  '/',
  authorizePermisos(Permiso.USUARIOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    const query = ListUsuariosAdminQuerySchema.parse(req.query);
    const filters: { activo?: boolean; rol?: (typeof query)['rol'] } = {};
    if (query.activo !== undefined) filters.activo = query.activo;
    if (query.rol !== undefined) filters.rol = query.rol;
    const data = await service.listar(filters);
    successList(res, data);
  })
);

router.get(
  '/:id',
  authorizePermisos(Permiso.USUARIOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    const data = await service.obtenerPorId(req.params.id as string);
    successResponse(res, data);
  })
);

router.patch(
  '/:id',
  authorizePermisos(Permiso.USUARIOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    if (req.params.id === req.user.id && req.body?.activo === false) {
      throw httpError('No puedes desactivar tu propia cuenta.', 400);
    }

    const body = UpdateUsuarioAdminSchema.parse(req.body);
    const payload: {
      nombre?: string;
      rol?: (typeof body)['rol'];
      sedeId?: string | null;
      activo?: boolean;
    } = {};

    if (body.nombre !== undefined) payload.nombre = body.nombre;
    if (body.rol !== undefined) payload.rol = body.rol;
    if (body.sedeId !== undefined) payload.sedeId = body.sedeId;
    if (body.activo !== undefined) payload.activo = body.activo;

    const data = await service.actualizarUsuario(req.params.id as string, payload);
    successResponse(res, data, 200, { message: 'Usuario actualizado correctamente.' });
  })
);

router.put(
  '/:id/permisos',
  authorizePermisos(Permiso.USUARIOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    const body = UpdatePermisosUsuarioSchema.parse(req.body);
    const options: { usarPermisosRol: boolean; permisos?: Permiso[] } = {
      usarPermisosRol: body.usarPermisosRol,
    };
    if (body.permisos !== undefined) options.permisos = body.permisos as Permiso[];
    const data = await service.actualizarPermisos(req.params.id as string, options);
    successResponse(res, data, 200, { message: 'Permisos actualizados correctamente.' });
  })
);

/**
 * POST /admin/usuarios/:id/resetear-password
 * Solo superusuario: genera contraseña temporal y la muestra una vez.
 */
router.post(
  '/:id/resetear-password',
  authorizePermisos(Permiso.USUARIOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.resetearPasswordTemporal(req.user, req.params.id as string);
    successResponse(res, data, 200, {
      message:
        'Contraseña temporal generada. Cópiala ahora: no se podrá volver a consultar.',
    });
  })
);

export default router;
