import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import {
  AsignarAlumnoEquipoSchema,
  AsignarJugadorEquipoSchema,
  BuscarTorneoQuerySchema,
  CreateEquipoTorneoSchema,
  DeudoresTorneoQuerySchema,
  CreateJugadorMayorSchema,
  CreatePartidoTorneoSchema,
  CreatePagoTorneoEquipoSchema,
  CreateIngresoTorneoSchema,
  CreateIngresoTorneoLibreSchema,
  CreatePartidoProgramadoSchema,
  ListPartidosProgramadosQuerySchema,
  OtrosIngresosTorneoQuerySchema,
  CreateTorneoSchema,
  ListTorneosQuerySchema,
  UpdateAlumnoEquipoSchema,
  UpdateEquipoTorneoSchema,
  UpdateJugadorEquipoSchema,
  UpdateTorneoSchema,
  SetEquipoActivoSchema,
} from '../schema/torneo.schema.js';
import { ResultadoEquipoTorneoSchema } from '../schema/logro-competicion.schema.js';
import {
  ListMontosTipoTorneoQuerySchema,
  ListTiposTorneoQuerySchema,
  UpdateTipoTorneoSchema,
  UpsertMontosTipoTorneoSchema,
} from '../schema/montos-tipo-torneo.schema.js';
import { MontosTipoTorneoService } from '../services/montos-tipo-torneo.service.js';
import { LogrosCompeticionService } from '../services/logros-competicion.service.js';
import { TorneosService } from '../services/torneos.service.js';
import { SolicitudesCancelacionService } from '../services/solicitudes-cancelacion.service.js';
import { CancelarPagoModuloSchema } from '../schema/pago-cancelacion.schema.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const service = new TorneosService();
const montosTipoTorneoService = new MontosTipoTorneoService();
const logrosService = new LogrosCompeticionService();
const solicitudesCancelacionService = new SolicitudesCancelacionService();

router.use(authenticate);

/** GET /torneos/tipos — catálogo de tipos (torneo, sanción, permiso, registro) */
router.get(
  '/tipos',
  authorizePermisos(Permiso.TORNEOS_VER),
  asyncHandler(async (req, res) => {
    const query = ListTiposTorneoQuerySchema.parse(req.query);
    const data = await montosTipoTorneoService.listarTipos(query.categoria, query.sedeId);
    successList(res, data);
  })
);

router.patch(
  '/tipos/:id',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateTipoTorneoSchema.parse(req.body);
    const data = await montosTipoTorneoService.actualizarTipo(req.params.id as string, body, req.user);
    successResponse(res, data, 200, { message: 'Tipo de torneo actualizado correctamente.' });
  })
);

router.delete(
  '/tipos/:id',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await montosTipoTorneoService.eliminarTipo(req.params.id as string, req.user);
    successResponse(res, data, 200, { message: 'Tipo de torneo eliminado correctamente.' });
  })
);

/** GET /torneos/montos — montos predefinidos por tipo y sede */
router.get(
  '/montos',
  authorizePermisos(Permiso.TORNEOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListMontosTipoTorneoQuerySchema.parse(req.query);
    const data = await montosTipoTorneoService.listar(req.user, query.sedeId, query.categoria);
    successResponse(res, data);
  })
);

/** PUT /torneos/montos — configurar montos predefinidos por tipo y sede */
router.put(
  '/montos',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpsertMontosTipoTorneoSchema.parse(req.body);
    const data = await montosTipoTorneoService.configurar(req.user, body.sedeId, body.montos);
    successResponse(res, data, 200, {
      message: 'Montos de torneo actualizados correctamente.',
    });
  })
);

/** GET /torneos/buscar?q=Ale — autocompletado equipos/jugadores */
router.get(
  '/buscar',
  authorizePermisos(Permiso.TORNEOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = BuscarTorneoQuerySchema.parse(req.query);
    const data = await service.buscar(req.user, query.q, query.limit, query.sedeId);
    successList(res, data);
  })
);

/** GET /torneos/deudores — deudores por torneo, por equipo o de todos los torneos */
router.get(
  '/deudores',
  authorizePermisos(Permiso.TORNEOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = DeudoresTorneoQuerySchema.parse(req.query);
    const data = await service.listarDeudores(req.user, query);
    successResponse(res, data, 200, { results: data.totalDeudores });
  })
);

/** GET /torneos/ingresos — historial de otros ingresos de torneo (distintos a la mensualidad) */
router.get(
  '/ingresos',
  authorizePermisos(Permiso.TORNEOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = OtrosIngresosTorneoQuerySchema.parse(req.query);
    const data = await service.listarOtrosIngresos(req.user, query);
    successResponse(res, data, 200, { results: data.totalIngresos });
  })
);

/** GET /torneos/equipos-semanales — equipos de torneo SEMANAL (dropdown enfrentamientos) */
router.get(
  '/equipos-semanales',
  authorizePermisos(Permiso.TORNEOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const sedeId =
      typeof req.query.sedeId === 'string' && req.query.sedeId ? req.query.sedeId : undefined;
    const torneoId =
      typeof req.query.torneoId === 'string' && req.query.torneoId
        ? req.query.torneoId
        : undefined;
    const data = await service.listarEquiposSemanales(req.user, {
      ...(sedeId ? { sedeId } : {}),
      ...(torneoId ? { torneoId } : {}),
    });
    successList(res, data);
  })
);

/** GET /torneos/partidos-programados */
router.get(
  '/partidos-programados',
  authorizePermisos(Permiso.TORNEOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListPartidosProgramadosQuerySchema.parse(req.query);
    const data = await service.listarPartidosProgramados(req.user, query);
    successList(res, data);
  })
);

/** POST /torneos/partidos-programados — programa enfrentamiento y carga deuda a ambos */
router.post(
  '/partidos-programados',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreatePartidoProgramadoSchema.parse(req.body);
    const data = await service.crearPartidoProgramado(body, req.user);
    successResponse(res, data, 201, {
      message: 'Partido programado y adeudo cargado a ambos equipos.',
    });
  })
);

/** POST /torneos/partidos-programados/:id/cancelar — cancela partido y elimina deudas */
router.post(
  '/partidos-programados/:id/cancelar',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.cancelarPartidoProgramado(
      req.params.id as string,
      req.user
    );
    successResponse(res, data, 200, {
      message: 'Partido cancelado y deudas eliminadas.',
    });
  })
);

/** POST /torneos/ingresos — ingreso libre (con o sin equipo) */
router.post(
  '/ingresos',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateIngresoTorneoLibreSchema.parse(req.body);
    const data = await service.registrarIngresoLibre(body, req.user);
    successResponse(res, data, 201, { message: 'Ingreso de torneo registrado.' });
  })
);

/** GET /torneos/equipos/:equipoId/hoja — ficha financiera del equipo */
router.get(
  '/equipos/:equipoId/hoja',
  authorizePermisos(Permiso.TORNEOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.obtenerHojaEquipo(req.params.equipoId as string, req.user);
    successResponse(res, data);
  })
);

/** POST /torneos/equipos/:equipoId/pagos */
router.post(
  '/equipos/:equipoId/pagos',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreatePagoTorneoEquipoSchema.parse(req.body);
    const data = await service.registrarPago(req.params.equipoId as string, body, req.user);
    successResponse(res, data, 201, { message: 'Pago de torneo registrado.' });
  })
);

/** POST /torneos/equipos/:equipoId/pagos/:pagoId/cancelar */
router.post(
  '/equipos/:equipoId/pagos/:pagoId/cancelar',
  authorizePermisos(Permiso.PAGOS_CANCELAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CancelarPagoModuloSchema.parse(req.body ?? {});
    const data = await solicitudesCancelacionService.solicitarDesdeModulo(
      req.user,
      'TORNEO',
      req.params.pagoId as string,
      body,
      { equipoId: req.params.equipoId as string }
    );
    successResponse(res, data, 201, {
      message: 'Solicitud de cancelación creada. Pendiente de autorización.',
    });
  })
);

/** POST /torneos/equipos/:equipoId/ingresos — ingreso de torneo distinto a la mensualidad */
router.post(
  '/equipos/:equipoId/ingresos',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateIngresoTorneoSchema.parse(req.body);
    const data = await service.registrarIngreso(req.params.equipoId as string, body, req.user);
    successResponse(res, data, 201, { message: 'Ingreso de torneo registrado.' });
  })
);

/** POST /torneos/equipos/:equipoId/partidos */
router.post(
  '/equipos/:equipoId/partidos',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreatePartidoTorneoSchema.parse(req.body);
    const data = await service.registrarPartido(req.params.equipoId as string, body, req.user);
    successResponse(res, data, 201, { message: 'Partido registrado.' });
  })
);

/** GET /torneos/equipos/:equipoId/jugadores — jugadores del equipo */
router.get(
  '/equipos/:equipoId/jugadores',
  authorizePermisos(Permiso.TORNEOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.listarJugadoresEquipo(req.params.equipoId as string, req.user);
    successList(res, data);
  })
);

/** POST /torneos/equipos/:equipoId/jugadores */
router.post(
  '/equipos/:equipoId/jugadores',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = AsignarJugadorEquipoSchema.parse(req.body);
    const data = await service.asignarJugadorEquipo(req.params.equipoId as string, body, req.user);
    successResponse(res, data, 201, { message: 'Jugador asignado al equipo.' });
  })
);

/** PATCH /torneos/equipos/:equipoId/jugadores/:jugadorMayorId — actualizar jugador del equipo */
router.patch(
  '/equipos/:equipoId/jugadores/:jugadorMayorId',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateJugadorEquipoSchema.parse(req.body);
    const data = await service.actualizarJugadorEquipo(
      req.params.equipoId as string,
      req.params.jugadorMayorId as string,
      body,
      req.user
    );
    successResponse(res, data, 200, { message: 'Jugador del equipo actualizado.' });
  })
);

/** DELETE /torneos/equipos/:equipoId/jugadores/:jugadorMayorId — quitar jugador del equipo */
router.delete(
  '/equipos/:equipoId/jugadores/:jugadorMayorId',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.quitarJugadorEquipo(
      req.params.equipoId as string,
      req.params.jugadorMayorId as string,
      req.user
    );
    successResponse(res, data, 200, { message: 'Jugador removido del equipo.' });
  })
);

/** GET /torneos/equipos/:equipoId/alumnos — alumnos de academia del equipo */
router.get(
  '/equipos/:equipoId/alumnos',
  authorizePermisos(Permiso.TORNEOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.listarAlumnosEquipo(req.params.equipoId as string, req.user);
    successList(res, data);
  })
);

/** POST /torneos/equipos/:equipoId/alumnos — relacionar alumno de academia al equipo */
router.post(
  '/equipos/:equipoId/alumnos',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = AsignarAlumnoEquipoSchema.parse(req.body);
    const data = await service.asignarAlumnoEquipo(req.params.equipoId as string, body, req.user);
    successResponse(res, data, 201, { message: 'Alumno asignado al equipo.' });
  })
);

/** PATCH /torneos/equipos/:equipoId/alumnos/:alumnoId — actualizar alumno del equipo */
router.patch(
  '/equipos/:equipoId/alumnos/:alumnoId',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateAlumnoEquipoSchema.parse(req.body);
    const data = await service.actualizarAlumnoEquipo(
      req.params.equipoId as string,
      req.params.alumnoId as string,
      body,
      req.user
    );
    successResponse(res, data, 200, { message: 'Alumno del equipo actualizado.' });
  })
);

/** DELETE /torneos/equipos/:equipoId/alumnos/:alumnoId — quitar alumno del equipo */
router.delete(
  '/equipos/:equipoId/alumnos/:alumnoId',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.quitarAlumnoEquipo(
      req.params.equipoId as string,
      req.params.alumnoId as string,
      req.user
    );
    successResponse(res, data, 200, { message: 'Alumno removido del equipo.' });
  })
);

/** GET /torneos/equipos/:equipoId — detalle del equipo con jugadores mayores y de academia */
router.get(
  '/equipos/:equipoId',
  authorizePermisos(Permiso.TORNEOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.obtenerEquipo(req.params.equipoId as string, req.user);
    successResponse(res, data);
  })
);

/** PATCH /torneos/equipos/:equipoId/resultado — campeón, posición y sync de logro */
router.patch(
  '/equipos/:equipoId/resultado',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR, Permiso.LOGROS_COMPETICION_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = ResultadoEquipoTorneoSchema.parse(req.body);
    const data = await logrosService.registrarResultadoEquipo(
      req.params.equipoId as string,
      body,
      req.user
    );
    successResponse(res, data, 200, { message: 'Resultado del equipo registrado.' });
  })
);

/** PATCH /torneos/equipos/:equipoId/activo — activar o inactivar equipo */
router.patch(
  '/equipos/:equipoId/activo',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const { activo } = SetEquipoActivoSchema.parse(req.body);
    const data = await service.setActivoEquipo(req.params.equipoId as string, activo, req.user);
    successResponse(res, data, 200, {
      message: activo ? 'Equipo activado correctamente.' : 'Equipo inactivado correctamente.',
    });
  })
);

/** PATCH /torneos/equipos/:equipoId */
router.patch(
  '/equipos/:equipoId',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateEquipoTorneoSchema.parse(req.body);
    const data = await service.actualizarEquipo(req.params.equipoId as string, body, req.user);
    successResponse(res, data, 200, { message: 'Equipo actualizado.' });
  })
);

/** DELETE /torneos/equipos/:equipoId — baja lógica del equipo */
router.delete(
  '/equipos/:equipoId',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.eliminarEquipo(req.params.equipoId as string, req.user);
    successResponse(res, data, 200, { message: 'Equipo eliminado.' });
  })
);

/** GET /torneos/jugadores-mayores */
router.get(
  '/jugadores-mayores',
  authorizePermisos(Permiso.TORNEOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const data = await service.listarJugadoresMayores(req.user, q);
    successList(res, data);
  })
);

/** POST /torneos/jugadores-mayores */
router.post(
  '/jugadores-mayores',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateJugadorMayorSchema.parse(req.body);
    const data = await service.crearJugadorMayor(body, req.user);
    successResponse(res, data, 201, { message: 'Jugador mayor registrado.' });
  })
);

/** GET /torneos */
router.get(
  '/',
  authorizePermisos(Permiso.TORNEOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListTorneosQuerySchema.parse(req.query);
    const filters: { sedeId?: string; activo?: boolean } = {};
    if (query.sedeId) filters.sedeId = query.sedeId;
    if (query.activo !== undefined) filters.activo = query.activo === 'true';
    const data = await service.listarTorneos(req.user, filters);
    successList(res, data);
  })
);

/** POST /torneos */
router.post(
  '/',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateTorneoSchema.parse(req.body);
    const data = await service.crearTorneo(body, req.user);
    successResponse(res, data, 201, { message: 'Torneo creado correctamente.' });
  })
);

/** GET /torneos/:id */
router.get(
  '/:id',
  authorizePermisos(Permiso.TORNEOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const incluirInactivos =
      req.query.incluirInactivos === '1' || req.query.incluirInactivos === 'true';
    const data = await service.obtenerTorneo(
      req.params.id as string,
      req.user,
      incluirInactivos
    );
    successResponse(res, data);
  })
);

/** PATCH /torneos/:id */
router.patch(
  '/:id',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateTorneoSchema.parse(req.body);
    const data = await service.actualizarTorneo(req.params.id as string, body, req.user);
    successResponse(res, data, 200, { message: 'Torneo actualizado.' });
  })
);

/** POST /torneos/:id/equipos */
router.post(
  '/:id/equipos',
  authorizePermisos(Permiso.TORNEOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateEquipoTorneoSchema.parse(req.body);
    const data = await service.crearEquipo(req.params.id as string, body, req.user);
    successResponse(res, data, 201, { message: 'Equipo registrado en el torneo.' });
  })
);

export default router;
