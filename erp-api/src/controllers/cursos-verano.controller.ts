import { Router } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos, authorizePermisosTodos } from '../middleware/authorizePermisos.middleware.js';
import {
  AdeudosInscripcionQuerySchema,
  AltaAcademiaDesdeInscripcionSchema,
  BuscarAlumnosAcademiaQuerySchema,
  CopiarAlumnosSchema,
  CreateCursoVeranoSchema,
  CreateGastoCursoSchema,
  CreateIngresoCursoSchema,
  CreateInscripcionSchema,
  CreateInputCursoVeranoSchema,
  CreateOutputCursoVeranoSchema,
  CreatePagoCursoSchema,
  EstadoResultadosCursoVeranoQuerySchema,
  ListCursosVeranoQuerySchema,
  ListInscripcionesQuerySchema,
  ListPagosCursoQuerySchema,
  MovimientosCursoQuerySchema,
  ResumenFinancieroCursoQuerySchema,
  UpdateCursoVeranoSchema,
  UpdateInscripcionSchema,
  UpdateInputCursoVeranoSchema,
  UpdateOutputCursoVeranoSchema,
  UpsertDescuentosCursoVeranoSchema,
  DeudoresCursoVeranoQuerySchema,
} from '../schema/curso-verano.schema.js';
import { CursosVeranoService } from '../services/cursos-verano.service.js';
import { CursoVeranoEstadoResultadosService } from '../services/curso-verano-estado-resultados.service.js';
import { CursoVeranoPagosService } from '../services/curso-verano-pagos.service.js';
import { GrupoCobroService } from '../services/grupo-cobro.service.js';
import { CursoVeranoVariablesService } from '../services/curso-verano-variables.service.js';
import { SolicitudesCancelacionService } from '../services/solicitudes-cancelacion.service.js';
import { CancelarPagoModuloSchema } from '../schema/pago-cancelacion.schema.js';
import { asyncHandler, successList, successResponse } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';
import { assertSedeAccess } from '../utils/sedeAccess.js';

const router = Router();
const service = new CursosVeranoService();
const pagosService = new CursoVeranoPagosService();
const grupoCobroService = new GrupoCobroService();
const variablesService = new CursoVeranoVariablesService();
const estadoService = new CursoVeranoEstadoResultadosService();
const solicitudesCancelacionService = new SolicitudesCancelacionService();

const P = Permiso;

router.use(authenticate);

// ── Reportes globales (antes de /:id) ─────────────────────────

router.get(
  '/estado-resultados-esperados',
  authorizePermisos(P.CURSOS_VERANO_REPORTES_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = EstadoResultadosCursoVeranoQuerySchema.parse(req.query);
    const data = await estadoService.calcularEsperado(req.user, query);
    successResponse(res, data);
  })
);

router.get(
  '/resumen-financiero',
  authorizePermisos(P.CURSOS_VERANO_REPORTES_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ResumenFinancieroCursoQuerySchema.parse(req.query);
    const data = await estadoService.resumenReal(req.user, query);
    successResponse(res, data);
  })
);

router.get(
  '/deudores',
  authorizePermisos(P.CURSOS_VERANO_CURSOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = DeudoresCursoVeranoQuerySchema.parse(req.query);
    const data = await pagosService.listarDeudores(req.user, query);
    successResponse(res, data);
  })
);

// ── Cursos ──────────────────────────────────────────────────────

router.get(
  '/',
  authorizePermisos(P.CURSOS_VERANO_CURSOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListCursosVeranoQuerySchema.parse(req.query);
    const data = await service.listar(req.user, query.sedeId, query.incluirInactivos);
    successList(res, data);
  })
);

router.post(
  '/',
  authorizePermisos(P.CURSOS_VERANO_CURSOS_CREAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateCursoVeranoSchema.parse(req.body);
    const data = await service.crear(req.user, body);
    successResponse(res, data, 201, { message: 'Curso de verano creado correctamente.' });
  })
);

router.get(
  '/:id',
  authorizePermisos(P.CURSOS_VERANO_CURSOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.obtener(req.user, req.params.id as string);
    successResponse(res, data);
  })
);

router.patch(
  '/:id',
  authorizePermisos(P.CURSOS_VERANO_CURSOS_EDITAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateCursoVeranoSchema.parse(req.body);
    const data = await service.actualizar(req.user, req.params.id as string, body);
    successResponse(res, data, 200, { message: 'Curso de verano actualizado correctamente.' });
  })
);

router.delete(
  '/:id',
  authorizePermisos(P.CURSOS_VERANO_CURSOS_EDITAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.eliminar(req.user, req.params.id as string);
    successResponse(res, data, 200, { message: 'Curso de verano dado de baja correctamente.' });
  })
);

// ── Búsqueda alumnos academia (copiar individualmente) ──────────

router.get(
  '/:id/alumnos-academia/buscar',
  authorizePermisos(P.CURSOS_VERANO_INSCRIPCIONES_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = BuscarAlumnosAcademiaQuerySchema.parse(req.query);
    const data = await service.buscarAlumnosAcademia(req.user, req.params.id as string, query);
    successList(res, data);
  })
);

// ── Inscripciones ───────────────────────────────────────────────

router.get(
  '/:id/inscripciones',
  authorizePermisos(P.CURSOS_VERANO_INSCRIPCIONES_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListInscripcionesQuerySchema.parse(req.query);
    const data = await service.listarInscripciones(req.user, req.params.id as string, query);
    successResponse(res, data, 200, { results: data.inscripciones.length });
  })
);

router.post(
  '/:id/inscripciones',
  authorizePermisos(P.CURSOS_VERANO_INSCRIPCIONES_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateInscripcionSchema.parse(req.body);
    const data = await service.agregarInscripcion(req.user, req.params.id as string, body);
    successResponse(res, data, 201, { message: 'Inscripción agregada correctamente.' });
  })
);

router.post(
  '/:id/inscripciones/copiar',
  authorizePermisos(P.CURSOS_VERANO_INSCRIPCIONES_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CopiarAlumnosSchema.parse(req.body);
    const data = await service.copiarAlumnos(req.user, req.params.id as string, body);
    successResponse(res, data, 201, { message: 'Alumnos copiados al curso de verano.' });
  })
);

router.post(
  '/:id/inscripciones/:inscripcionId/alta-academia',
  authorizePermisosTodos(P.CURSOS_VERANO_INSCRIPCIONES_GESTIONAR, P.ALUMNOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = AltaAcademiaDesdeInscripcionSchema.parse(req.body);
    const data = await service.altaAcademiaDesdeInscripcion(
      req.user,
      req.params.id as string,
      req.params.inscripcionId as string,
      body
    );
    successResponse(res, data, 201, {
      message: data.creado
        ? 'Alumno creado en academia y vinculado a la inscripción.'
        : 'Inscripción vinculada a alumno de academia.',
    });
  })
);

router.get(
  '/:id/inscripciones/:inscripcionId',
  authorizePermisos(P.CURSOS_VERANO_INSCRIPCIONES_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.obtenerInscripcion(
      req.user,
      req.params.id as string,
      req.params.inscripcionId as string
    );
    successResponse(res, data);
  })
);

router.patch(
  '/:id/inscripciones/:inscripcionId',
  authorizePermisos(P.CURSOS_VERANO_INSCRIPCIONES_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateInscripcionSchema.parse(req.body);
    const data = await service.actualizarInscripcion(
      req.user,
      req.params.id as string,
      req.params.inscripcionId as string,
      body
    );
    successResponse(res, data, 200, { message: 'Inscripción actualizada correctamente.' });
  })
);

router.delete(
  '/:id/inscripciones/:inscripcionId',
  authorizePermisos(P.CURSOS_VERANO_INSCRIPCIONES_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await service.eliminarInscripcion(
      req.user,
      req.params.id as string,
      req.params.inscripcionId as string
    );
    successResponse(res, data, 200, { message: 'Inscripción eliminada correctamente.' });
  })
);

// ── Pagos (inscripción, semanal, diario) ────────────────────────

router.get(
  '/:id/pagos',
  authorizePermisos(P.CURSOS_VERANO_PAGOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = ListPagosCursoQuerySchema.parse(req.query);
    const data = await pagosService.listar(req.user, req.params.id as string, query);
    successResponse(res, data, 200, { results: data.cantidad });
  })
);

router.post(
  '/:id/pagos',
  authorizePermisos(P.CURSOS_VERANO_PAGOS_REGISTRAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreatePagoCursoSchema.parse(req.body);
    const data = await pagosService.registrar(req.user, req.params.id as string, body);
    const message = data.soloDescuento
      ? 'Descuento aplicado correctamente.'
      : 'Pago registrado correctamente.';
    successResponse(res, data, 201, { message });
  })
);

router.post(
  '/:id/pagos/:pagoId/cancelar',
  authorizePermisos(P.PAGOS_CANCELAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CancelarPagoModuloSchema.parse(req.body ?? {});
    const data = await solicitudesCancelacionService.solicitarDesdeModulo(
      req.user,
      'CURSO_VERANO',
      req.params.pagoId as string,
      body
    );
    successResponse(res, data, 201, {
      message: 'Solicitud de cancelación creada. Pendiente de autorización.',
    });
  })
);

router.get(
  '/:id/grupos-cobro/:grupoId',
  authorizePermisos(P.CURSOS_VERANO_PAGOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await grupoCobroService.obtenerPorId(
      (sedeId) => assertSedeAccess(req.user!, sedeId),
      req.params.grupoId as string
    );
    successResponse(res, data);
  })
);

router.get(
  '/:id/inscripciones/:inscripcionId/adeudos',
  authorizePermisos(P.CURSOS_VERANO_PAGOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = AdeudosInscripcionQuerySchema.parse(req.query);
    const data = await pagosService.obtenerAdeudos(
      req.user,
      req.params.id as string,
      req.params.inscripcionId as string,
      query
    );
    successResponse(res, data);
  })
);

// ── Inputs / outputs del curso ──────────────────────────────────

router.get(
  '/:id/inputs',
  authorizePermisos(P.CURSOS_VERANO_INPUTS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const incluirInactivos = req.query.incluirInactivos === 'true';
    const data = await variablesService.listarInputs(req.user, req.params.id as string, incluirInactivos);
    successList(res, data);
  })
);

router.post(
  '/:id/inputs',
  authorizePermisos(P.CURSOS_VERANO_INPUTS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateInputCursoVeranoSchema.parse(req.body);
    const data = await variablesService.crearInput(req.user, req.params.id as string, body);
    successResponse(res, data, 201, { message: 'Input creado.' });
  })
);

router.patch(
  '/:id/inputs/:inputId',
  authorizePermisos(P.CURSOS_VERANO_INPUTS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateInputCursoVeranoSchema.parse(req.body);
    const data = await variablesService.actualizarInput(
      req.user,
      req.params.id as string,
      req.params.inputId as string,
      body
    );
    successResponse(res, data, 200, { message: 'Input actualizado.' });
  })
);

router.get(
  '/:id/outputs',
  authorizePermisos(P.CURSOS_VERANO_OUTPUTS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const incluirInactivos = req.query.incluirInactivos === 'true';
    const data = await variablesService.listarOutputs(req.user, req.params.id as string, incluirInactivos);
    successList(res, data);
  })
);

router.post(
  '/:id/outputs',
  authorizePermisos(P.CURSOS_VERANO_OUTPUTS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateOutputCursoVeranoSchema.parse(req.body);
    const data = await variablesService.crearOutput(req.user, req.params.id as string, body);
    successResponse(res, data, 201, { message: 'Output creado.' });
  })
);

router.patch(
  '/:id/outputs/:outputId',
  authorizePermisos(P.CURSOS_VERANO_OUTPUTS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpdateOutputCursoVeranoSchema.parse(req.body);
    const data = await variablesService.actualizarOutput(
      req.user,
      req.params.id as string,
      req.params.outputId as string,
      body
    );
    successResponse(res, data, 200, { message: 'Output actualizado.' });
  })
);

// ── Descuentos por curso ────────────────────────────────────────

router.get(
  '/:id/descuentos',
  authorizePermisos(P.CURSOS_VERANO_DESCUENTOS_VER, P.DESCUENTOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const data = await variablesService.listarDescuentos(req.user, req.params.id as string);
    successResponse(res, data);
  })
);

router.put(
  '/:id/descuentos',
  authorizePermisos(P.CURSOS_VERANO_DESCUENTOS_CONFIGURAR, P.DESCUENTOS_CONFIGURAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = UpsertDescuentosCursoVeranoSchema.parse(req.body);
    const data = await variablesService.configurarDescuentos(req.user, req.params.id as string, body);
    successResponse(res, data, 200, { message: 'Descuentos del curso actualizados.' });
  })
);

// ── Ingresos y gastos (movimientos) ─────────────────────────────

router.get(
  '/:id/ingresos',
  authorizePermisos(P.CURSOS_VERANO_MOVIMIENTOS_VER, P.CURSOS_VERANO_INGRESOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = MovimientosCursoQuerySchema.parse(req.query);
    const data = await service.listarIngresosMovimientos(req.user, req.params.id as string, query);
    successResponse(res, data, 200, { results: data.cantidad });
  })
);

router.post(
  '/:id/ingresos',
  authorizePermisos(P.CURSOS_VERANO_INGRESOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateIngresoCursoSchema.parse(req.body);
    const data = await service.registrarIngreso(req.user, req.params.id as string, body);
    successResponse(res, data, 201, { message: 'Ingreso registrado correctamente.' });
  })
);

router.get(
  '/:id/gastos',
  authorizePermisos(P.CURSOS_VERANO_MOVIMIENTOS_VER, P.CURSOS_VERANO_GASTOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = MovimientosCursoQuerySchema.parse(req.query);
    const data = await service.listarGastos(req.user, req.params.id as string, query);
    successResponse(res, data, 200, { results: data.cantidad });
  })
);

router.post(
  '/:id/gastos',
  authorizePermisos(P.CURSOS_VERANO_GASTOS_GESTIONAR),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const body = CreateGastoCursoSchema.parse(req.body);
    const data = await service.registrarGasto(req.user, req.params.id as string, body);
    successResponse(res, data, 201, { message: 'Gasto registrado correctamente.' });
  })
);

router.get(
  '/:id/movimientos',
  authorizePermisos(P.CURSOS_VERANO_MOVIMIENTOS_VER),
  asyncHandler(async (req, res) => {
    if (!req.user) throw httpError('Usuario no autenticado.', 401);
    const query = MovimientosCursoQuerySchema.parse(req.query);
    const data = await service.listarMovimientos(req.user, req.params.id as string, query);
    successResponse(res, data, 200, { results: data.cantidad });
  })
);

export default router;
