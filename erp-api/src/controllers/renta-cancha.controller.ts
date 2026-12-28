import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import {
  CreateCargoRentaSchema,
  CreateClienteRentaSchema,
  CreatePagoRentaSchema,
  ListClientesRentaQuerySchema,
  UpdateClienteRentaSchema,
} from '../schema/renta-cancha.schema.js';
import { RentaCanchaService } from '../services/renta-cancha.service.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new RentaCanchaService();

router.use(authenticate);

/** GET /renta-canchas/clientes */
router.get(
  '/clientes',
  authorizePermisos(Permiso.RENTA_CANCHAS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListClientesRentaQuerySchema.parse(req.query);
    const data = await service.listarClientes(req.user, query);
    successList(res, data);
  })
);

/** POST /renta-canchas/clientes */
router.post(
  '/clientes',
  authorizePermisos(Permiso.RENTA_CANCHAS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateClienteRentaSchema.parse(req.body);
    const data = await service.crearCliente(req.user, body);
    successResponse(res, data, 201, { message: 'Cliente registrado correctamente.' });
  })
);

/** GET /renta-canchas/clientes/:id */
router.get(
  '/clientes/:id',
  authorizePermisos(Permiso.RENTA_CANCHAS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.obtenerCliente(req.user, req.params.id as string);
    successResponse(res, data);
  })
);

/** PATCH /renta-canchas/clientes/:id */
router.patch(
  '/clientes/:id',
  authorizePermisos(Permiso.RENTA_CANCHAS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateClienteRentaSchema.parse(req.body);
    const data = await service.actualizarCliente(req.user, req.params.id as string, body);
    successResponse(res, data, 200, { message: 'Cliente actualizado correctamente.' });
  })
);

/** GET /renta-canchas/clientes/:id/hoja */
router.get(
  '/clientes/:id/hoja',
  authorizePermisos(Permiso.RENTA_CANCHAS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.obtenerHoja(req.user, req.params.id as string);
    successResponse(res, data);
  })
);

/** POST /renta-canchas/cargos */
router.post(
  '/cargos',
  authorizePermisos(Permiso.RENTA_CANCHAS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateCargoRentaSchema.parse(req.body);
    const data = await service.crearCargo(req.user, body);
    successResponse(res, data, 201, { message: 'Cargo registrado correctamente.' });
  })
);

/** POST /renta-canchas/pagos */
router.post(
  '/pagos',
  authorizePermisos(Permiso.RENTA_CANCHAS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreatePagoRentaSchema.parse(req.body);
    const data = await service.registrarPago(req.user, body);
    successResponse(res, data, 201, { message: 'Pago registrado correctamente.' });
  })
);

export default router;
