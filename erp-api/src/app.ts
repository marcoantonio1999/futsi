import { authenticate } from './middleware/auth.middleware.js';
import express, { type Application, type Request, type Response, type NextFunction, type Router } from 'express';
import path from 'node:path';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { swaggerSpec } from './config/swagger.js';
import { corsOrigins, isProduction } from './config/security.js';
import { apiRateLimit } from './middleware/rateLimit.middleware.js';
import { ALUMNOS_FOTOS_DIR } from './middleware/uploadFotoAlumno.middleware.js';

// Importación de los Enrutadores (Controllers)
import authRouter from './controllers/auth.controller.js';
import alumnosRouter from './controllers/alumnos.controller.js';
import operacionRouter from './controllers/operacion.controllers.js';
import pagoRouter from './controllers/pago.controller.js';
import sedesRouter from './controllers/sedes.controller.js';
import gruposRouter from './controllers/grupos.controller.js';
import jugadoresRouter from './controllers/jugadores.controller.js';
import asistenciaRouter from './controllers/asistencia.controller.js';
import movimientosRouter from './controllers/movimientos.controller.js';
import clavesIngresoRouter from './controllers/claves-ingreso.controller.js';
import clavesEgresoRouter from './controllers/claves-egreso.controller.js';
import dashboardRouter from './controllers/dashboard.controller.js';
import egresosCorporativosRouter from './controllers/egresos-corporativos.controller.js';
import torneosRouter from './controllers/torneos.controller.js';
import descuentosRouter from './controllers/descuentos.controller.js';
import descuentosTorneoRouter from './controllers/descuentos-torneo.controller.js';
import inputsRouter from './controllers/inputs.controller.js';
import outputsRouter from './controllers/outputs.controller.js';
import estadoResultadosRouter from './controllers/estado-resultados.controller.js';
import deudaCobroRouter from './controllers/deuda-cobro.controller.js';
import cursosVeranoRouter from './controllers/cursos-verano.controller.js';
import notasPagoRouter from './controllers/notas-pago.controller.js';
import horariosEntrenamientoRouter from './controllers/horarios-entrenamiento.controller.js';
import temporadasRouter from './controllers/temporadas.controller.js';
import desempenoCoachesRouter from './controllers/desempeno-coaches.controller.js';
import logrosCompeticionRouter from './controllers/logros-competicion.controller.js';
import usuariosAdminRouter from './controllers/usuarios-admin.controller.js';
import usuariosRouter from './controllers/usuarios.controller.js';
import clavesRouter from './controllers/claves.controller.js';
import pagosCancelacionRouter from './controllers/pagos-cancelacion.controller.js';
import notificacionesRouter from './controllers/notificaciones.controller.js';
import emailRouter from './controllers/email.controller.js';
import nominaCoachesRouter from './controllers/nomina-coaches.controller.js';
import nominaAdminRouter from './controllers/nomina-admin.controller.js';
import rentaCanchaRouter from './controllers/renta-cancha.controller.js';
import verificacionDescuentoRouter from './controllers/verificacion-descuento.controller.js';
import pagoPrecargaRouter from './controllers/pago-precarga.controller.js';

const app: Application = express();

if (process.env.TRUST_PROXY === 'true') {
  app.set('trust proxy', 1);
}

app.disable('x-powered-by');
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false,
}));
app.use(apiRateLimit);

// ==========================================
// 1. MIDDLEWARES GLOBALES
// ==========================================

const allowedOrigins = corsOrigins();
app.use(cors({
  origin: allowedOrigins === false ? false : allowedOrigins,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Solo la comprobación de salud y el inicio de sesión admiten solicitudes anónimas.
app.use((req, res, next) => {
  if (req.method === 'GET' && req.path === '/health') return next();
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'POST' && req.path === '/api/v1/auth/login') return next();
  return authenticate(req, res, next);
});

const FOTO_PUBLICA_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpe?g|png|webp|gif)$/i;

app.get('/uploads/alumnos/:filename', (req: Request, res: Response) => {
  const filename = req.params.filename;
  if (typeof filename !== 'string' || !FOTO_PUBLICA_RE.test(filename)) {
    res.status(404).json({ status: 'error', message: 'Archivo no encontrado.' });
    return;
  }

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.sendFile(path.join(ALUMNOS_FOTOS_DIR, filename), (err) => {
    if (err && !res.headersSent) {
      res.status(404).json({ status: 'error', message: 'Archivo no encontrado.' });
    }
  });
});


// ==========================================
// 2. RUTA DE SALUD DEL SISTEMA (Health Check)
// ==========================================
app.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'success',
    timestamp: new Date().toISOString(),
  });
});


// ==========================================
// 3. DOCUMENTACIÓN SWAGGER (OpenAPI)
// ==========================================
if (!isProduction() || process.env.SWAGGER_ENABLED === 'true') {
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
  app.get('/api-docs.json', (_req: Request, res: Response) => {
    res.json(swaggerSpec);
  });
}


// ==========================================
// 4. MONTADO DE RUTAS DE LA API (Endpoints)
// ==========================================

// Módulo Financiero: Registro de ingresos y auditoría de descuentos
app.use('/api/v1/pagos', pagoRouter);

// Autenticación
app.use('/api/v1/auth', authRouter);

// Módulo Académico: CRUD de alumnos (ADMIN y COORDINADOR)
app.use('/api/v1/alumnos', alumnosRouter);

// Módulo Operativo: Lista de alumnos por grupo y pase de lista inmutable en cancha
app.use('/api/v1/operacion', operacionRouter);

// Catálogos y operación (rutas alineadas con el frontend)
const mountCatalogRoutes = (path: string, router: Router) => {
  app.use(`/api/v1${path}`, router);
  app.use(path, router);
};

mountCatalogRoutes('/sedes', sedesRouter);
mountCatalogRoutes('/grupos', gruposRouter);
mountCatalogRoutes('/jugadores', jugadoresRouter);
mountCatalogRoutes('/asistencia', asistenciaRouter);
mountCatalogRoutes('/movimientos', movimientosRouter);
mountCatalogRoutes('/claves-ingreso', clavesIngresoRouter);
mountCatalogRoutes('/descuentos', descuentosRouter);
mountCatalogRoutes('/descuentos-torneos', descuentosTorneoRouter);
mountCatalogRoutes('/inputs', inputsRouter);
mountCatalogRoutes('/outputs', outputsRouter);
mountCatalogRoutes('/estado-resultados-esperados', estadoResultadosRouter);
mountCatalogRoutes('/deudas-cobro', deudaCobroRouter);
mountCatalogRoutes('/cursos-verano', cursosVeranoRouter);
mountCatalogRoutes('/notas-pago', notasPagoRouter);
mountCatalogRoutes('/correos', emailRouter);
mountCatalogRoutes('/horarios-entrenamiento', horariosEntrenamientoRouter);
mountCatalogRoutes('/temporadas', temporadasRouter);
mountCatalogRoutes('/desempeno-coaches', desempenoCoachesRouter);
mountCatalogRoutes('/logros-competicion', logrosCompeticionRouter);
mountCatalogRoutes('/nomina-coaches', nominaCoachesRouter);
mountCatalogRoutes('/nomina-admin', nominaAdminRouter);
mountCatalogRoutes('/claves-egreso', clavesEgresoRouter);
mountCatalogRoutes('/dashboard', dashboardRouter);
mountCatalogRoutes('/egresos-corporativos', egresosCorporativosRouter);
mountCatalogRoutes('/torneos', torneosRouter);
mountCatalogRoutes('/renta-canchas', rentaCanchaRouter);
mountCatalogRoutes('/usuarios', usuariosRouter);
mountCatalogRoutes('/admin/usuarios', usuariosAdminRouter);
mountCatalogRoutes('/admin/claves', clavesRouter);
mountCatalogRoutes('/pagos', pagosCancelacionRouter);
mountCatalogRoutes('/notificaciones', notificacionesRouter);
mountCatalogRoutes('/descuentos-verificacion', verificacionDescuentoRouter);
mountCatalogRoutes('/pagos-precarga', pagoPrecargaRouter);


// ==========================================
// 5. MANEJO DE RUTAS NO ENCONTRADAS (404)
// ==========================================
app.use((req: Request, res: Response, next: NextFunction) => {
  const error: any = new Error(`No se encontró la ruta solicitada: ${req.originalUrl}`);
  error.status = 404;
  next(error);
});


// ==========================================
// 6. MIDDLEWARE GLOBAL DE CONTROL DE ERRORES
// ==========================================
// Cualquier error lanzado con 'next(error)' o por fallas de Zod/Prisma caerá aquí
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  
  // Si el error viene de la validación estricta de Zod
  if (err.name === 'ZodError') {
    const issues = err.issues ?? err.errors ?? [];
    const mapped = issues.map((issue: { path?: Array<string | number>; message?: string }) => ({
      field: issue.path?.join('.') ?? '',
      message: issue.message ?? 'Valor inválido',
    }));
    const detalle = mapped
      .map((i: { message: string }) => i.message)
      .filter(Boolean)
      .join(' ');
    res.status(400).json({
      status: 'error',
      message: detalle || 'Fallo en la validación de los datos enviados.',
      errors: mapped,
    });
    return;
  }

  // Errores de Prisma (PostgreSQL)
  if (err.code && typeof err.code === 'string' && err.code.startsWith('P')) {
    if (err.code === 'P2022' || err.code === 'P2021') {
      res.status(500).json({
        status: 'error',
        message: isProduction()
          ? 'El servicio no está disponible temporalmente.'
          : err.code === 'P2021'
            ? 'Faltan tablas en la base de datos (migración pendiente). Ejecuta `npm run prisma:deploy` en el servidor y reinicia el backend.'
            : 'La base de datos no está sincronizada con el esquema. Ejecuta `npx prisma migrate deploy` y reinicia el servidor.',
        ...(isProduction() ? {} : { code: err.code }),
      });
      return;
    }
    if (err.code === 'P2002') {
      res.status(409).json({
        status: 'error',
        message: 'El registro ya existe (conflicto de unicidad).',
        code: err.code,
      });
      return;
    }
    if (err.code === 'P2003') {
      res.status(409).json({
        status: 'error',
        message: 'Referencia inválida: el registro relacionado no existe.',
        ...(isProduction() ? {} : { code: err.code, detail: err.meta?.field_name ?? err.meta?.constraint ?? undefined }),
      });
      return;
    }
    if (err.code.startsWith('P20')) {
      res.status(409).json({
        status: 'error',
        message: 'Error de conflicto o restricción de integridad en la base de datos.',
        ...(isProduction() ? {} : { code: err.code, detail: err.meta?.field_name ?? err.meta?.target ?? undefined }),
      });
      return;
    }
  }

  const statusCode = err.status || 500;
  const exposeMessage = statusCode < 500 || !isProduction();
  const message = exposeMessage
    ? err.message || 'Ocurrió un error inesperado en el servidor de la filial.'
    : 'Ocurrió un error inesperado en el servidor de la filial.';

  console.error(`[BACKEND_CRITICAL_ERROR] [${req.method} ${req.originalUrl}]:`, err);

  res.status(statusCode).json({
    status: 'error',
    message: message
  });
});

export default app;
