import { Router, type Request, type Response, type NextFunction } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import { AlumnosService } from '../services/alumnos.service.js';
import {
  CreateAlumnoSchema,
  CreateAlumnoPruebaSchema,
  UpdateAlumnoSchema,
  ListAlumnosQuerySchema,
  SetAlumnoActivoSchema,
  ListDuplicadosAlumnoQuerySchema,
  PreviewFusionAlumnoSchema,
  MigrarFusionAlumnoSchema,
} from '../schema/alumno.schema.js';
import { ImportAlumnosExcelFormSchema } from '../schema/alumno-import.schema.js';
import {
  AdeudosMensualesQuerySchema,
  DeudoresAcademiaQuerySchema,
  JustificarAdeudoSchema,
} from '../schema/adeudos-alumno.schema.js';
import { AdeudosAlumnoService } from '../services/adeudos-alumno.service.js';
import { AlumnosFusionService } from '../services/alumnos-fusion.service.js';
import {
  listarHistorialDeudaBajaAlumno,
  listarHistorialDeudaBajaSede,
} from '../services/historial-deuda-baja.service.js';
import { uploadAlumnosExcel, requireUploadedExcel } from '../middleware/uploadExcel.middleware.js';
import { uploadFotoAlumno, requireUploadedFoto, requireUuidParam } from '../middleware/uploadFotoAlumno.middleware.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const alumnosService = new AlumnosService();
const adeudosAlumnoService = new AdeudosAlumnoService();
const alumnosFusionService = new AlumnosFusionService();

const rolesConsultaAlumnos = authorizePermisos(
  Permiso.ALUMNOS_VER,
  Permiso.ADEUDOS_VER
);
const rolesGestionAlumnos = authorizePermisos(Permiso.ALUMNOS_GESTIONAR);
const rolesImportarAlumnos = authorizePermisos(Permiso.ALUMNOS_IMPORTAR);
const rolesJustificarAdeudo = authorizePermisos(Permiso.ADEUDOS_JUSTIFICAR);

router.use(authenticate, rolesConsultaAlumnos);

/**
 * GET /api/v1/alumnos
 */
router.get('/', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!req.user) {
      next(httpError('Usuario no autenticado.', 401));
      return;
    }

    const query = ListAlumnosQuerySchema.parse(req.query);
    const filters: { grupoId?: string; sedeId?: string; activo?: boolean } = {};
    if (query.grupoId !== undefined) filters.grupoId = query.grupoId;
    if (query.sedeId !== undefined) filters.sedeId = query.sedeId;
    if (query.activo !== undefined) filters.activo = query.activo;

    const alumnos = await alumnosService.listar(req.user, filters);

    res.status(200).json({
      status: 'success',
      results: alumnos.length,
      data: alumnos,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/alumnos/duplicados
 * Sugiere fichas con el mismo nombre+apellido en la sede (candidatos a fusión).
 */
router.get(
  '/duplicados',
  rolesGestionAlumnos,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }
      const query = ListDuplicadosAlumnoQuerySchema.parse(req.query);
      const data = await alumnosFusionService.listarDuplicadosSugeridos({
        ...(query.sedeId ? { sedeId: query.sedeId } : {}),
      });
      res.status(200).json({
        status: 'success',
        results: data.totalGrupos,
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/alumnos/duplicados/preview
 * Previsualiza migración hacia la ficha creada primero.
 */
router.post(
  '/duplicados/preview',
  rolesGestionAlumnos,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }
      const body = PreviewFusionAlumnoSchema.parse(req.body);
      const data = await alumnosFusionService.previsualizar(body.alumnoIdA, body.alumnoIdB);
      res.status(200).json({ status: 'success', data });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/alumnos/duplicados/migrar
 * Migra datos del duplicado a la ficha más antigua y da de baja el duplicado.
 * Requiere clave personal de admin/coordinador.
 */
router.post(
  '/duplicados/migrar',
  rolesGestionAlumnos,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }
      const body = MigrarFusionAlumnoSchema.parse(req.body);
      const data = await alumnosFusionService.migrar(
        body.alumnoIdA,
        body.alumnoIdB,
        body.claveAutorizacion,
        req.user
      );
      res.status(200).json({ status: 'success', data, message: data.mensaje });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/alumnos/deudores
 * Deudores de la academia por sede completa o por grupo, con rango de meses (máx 6).
 */
router.get(
  '/deudores',
  authorizePermisos(Permiso.ADEUDOS_VER),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }
      const query = DeudoresAcademiaQuerySchema.parse(req.query);
      const data = await adeudosAlumnoService.listarDeudores(req.user, query);
      res.status(200).json({
        status: 'success',
        results: data.totalDeudores,
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/alumnos/prueba
 * Lista jugadores de clase muestra (prueba), por sede o grupo.
 */
router.get('/prueba', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!req.user) {
      next(httpError('Usuario no autenticado.', 401));
      return;
    }

    const query = ListAlumnosQuerySchema.parse(req.query);
    const filters: { grupoId?: string; sedeId?: string; activo?: boolean } = {};
    if (query.grupoId !== undefined) filters.grupoId = query.grupoId;
    if (query.sedeId !== undefined) filters.sedeId = query.sedeId;
    if (query.activo !== undefined) filters.activo = query.activo;

    const alumnos = await alumnosService.listarPrueba(req.user, filters);

    res.status(200).json({
      status: 'success',
      results: alumnos.length,
      data: alumnos,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/alumnos/historial-deuda-baja?sedeId=
 * Deudas registradas al dar de baja. Admin o coordinador.
 */
router.get(
  '/historial-deuda-baja',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }
      const sedeId = typeof req.query.sedeId === 'string' ? req.query.sedeId : '';
      const data = await listarHistorialDeudaBajaSede(sedeId, req.user);
      res.status(200).json({ status: 'success', results: data.length, data });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/alumnos/prueba
 * Registra un jugador de clase muestra (prueba).
 */
router.post('/prueba', rolesGestionAlumnos, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!req.user) {
      next(httpError('Usuario no autenticado.', 401));
      return;
    }

    const parsed = CreateAlumnoPruebaSchema.parse(req.body);
    const alumno = await alumnosService.crearPrueba(parsed, req.user);

    res.status(201).json({
      status: 'success',
      message: 'Jugador de prueba registrado correctamente.',
      data: alumno,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PATCH /api/v1/alumnos/prueba/:id/baja
 * Da de baja un jugador de prueba (estatus de inscripción = BAJA).
 */
router.patch(
  '/prueba/:id/baja',
  rolesGestionAlumnos,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }

      const alumno = await alumnosService.darDeBajaPrueba(req.params.id as string, req.user);

      res.status(200).json({
        status: 'success',
        message: 'Jugador de prueba dado de baja correctamente.',
        data: alumno,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * DELETE /api/v1/alumnos/prueba/:id
 * Elimina definitivamente un jugador de prueba.
 */
router.delete(
  '/prueba/:id',
  rolesGestionAlumnos,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }

      const data = await alumnosService.eliminarPrueba(req.params.id as string, req.user);

      res.status(200).json({
        status: 'success',
        message: 'Jugador de prueba eliminado correctamente.',
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/alumnos/importar-excel
 * Carga masiva desde Excel (.xlsx / .xls)
 */
router.post(
  '/importar-excel',
  rolesImportarAlumnos,
  uploadAlumnosExcel,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }

      const file = requireUploadedExcel(req);
      const form = ImportAlumnosExcelFormSchema.parse(req.body);
      const resultado = await alumnosService.importarDesdeExcel(
        file.buffer,
        req.user,
        form.grupoId
      );

      const statusCode = resultado.insertados > 0 ? 201 : 400;

      res.status(statusCode).json({
        status: resultado.insertados > 0 ? 'success' : 'error',
        message:
          resultado.insertados > 0
            ? `Importación completada: ${resultado.insertados} alumno(s) registrado(s).`
            : 'No se insertó ningún alumno. Revise los errores por fila.',
        data: resultado,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/alumnos/:alumnoId/adeudos-mensuales
 */
router.get(
  '/:alumnoId/adeudos-mensuales',
  authorizePermisos(Permiso.ADEUDOS_VER),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }
      const query = AdeudosMensualesQuerySchema.parse(req.query);
      const data = await adeudosAlumnoService.obtenerAdeudosMensuales(
        req.params.alumnoId as string,
        req.user,
        query
      );
      res.status(200).json({ status: 'success', data });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/alumnos/:alumnoId/historial-deuda-baja
 * Historial de la deuda al dar de baja. Admin o coordinador pueden justificar esos meses.
 */
router.get(
  '/:alumnoId/historial-deuda-baja',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }
      const data = await listarHistorialDeudaBajaAlumno(
        req.params.alumnoId as string,
        req.user
      );
      res.status(200).json({ status: 'success', results: data.length, data });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/alumnos/:alumnoId/justificaciones-adeudo
 */
router.get(
  '/:alumnoId/justificaciones-adeudo',
  authorizePermisos(Permiso.ADEUDOS_VER),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }
      const data = await adeudosAlumnoService.listarJustificaciones(
        req.params.alumnoId as string,
        req.user
      );
      res.status(200).json({ status: 'success', results: data.length, data });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/alumnos/:alumnoId/justificaciones-adeudo
 */
router.post(
  '/:alumnoId/justificaciones-adeudo',
  rolesJustificarAdeudo,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }
      const body = JustificarAdeudoSchema.parse(req.body);
      const query = AdeudosMensualesQuerySchema.parse(req.query);
      const data = await adeudosAlumnoService.justificarAdeudo(
        req.params.alumnoId as string,
        req.user,
        body,
        query
      );
      res.status(201).json({
        status: 'success',
        message: 'Mes justificado correctamente.',
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/alumnos/:id/foto
 * Subir o reemplazar foto del alumno (multipart, campo "foto")
 */
router.post(
  '/:id/foto',
  rolesGestionAlumnos,
  requireUuidParam,
  (req, res, next) => {
    uploadFotoAlumno(req, res, next);
  },
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }

      const file = requireUploadedFoto(req);
      const alumno = await alumnosService.subirFoto(
        req.params.id as string,
        file.filename,
        req.user
      );

      res.status(200).json({
        status: 'success',
        message: 'Foto del alumno actualizada correctamente.',
        data: alumno,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * DELETE /api/v1/alumnos/:id/foto
 */
router.delete(
  '/:id/foto',
  rolesGestionAlumnos,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }

      const alumno = await alumnosService.eliminarFoto(req.params.id as string, req.user);

      res.status(200).json({
        status: 'success',
        message: 'Foto del alumno eliminada correctamente.',
        data: alumno,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/alumnos/:id
 */
router.get('/:id', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!req.user) {
      next(httpError('Usuario no autenticado.', 401));
      return;
    }

    const alumno = await alumnosService.obtenerPorId(req.params.id as string, req.user);
    const adeudos = await adeudosAlumnoService.obtenerAdeudosMensuales(
      alumno.id,
      req.user,
      {}
    );

    res.status(200).json({
      status: 'success',
      data: { ...alumno, adeudos },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/alumnos
 */
router.post('/', rolesGestionAlumnos, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!req.user) {
      next(httpError('Usuario no autenticado.', 401));
      return;
    }

    const parsed = CreateAlumnoSchema.parse(req.body);
    const alumno = await alumnosService.crear(parsed, req.user);

    res.status(201).json({
      status: 'success',
      message: 'Alumno registrado correctamente.',
      data: alumno,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PATCH /api/v1/alumnos/:id/activo
 * Activa o inactiva un alumno y guarda fechaActivacion / fechaDesactivacion.
 */
router.patch(
  '/:id/activo',
  rolesGestionAlumnos,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }

      const { activo, comentarios } = SetAlumnoActivoSchema.parse(req.body);
      const alumno = await alumnosService.setActivo(
        req.params.id as string,
        activo,
        req.user,
        comentarios
      );

      res.status(200).json({
        status: 'success',
        message: activo ? 'Alumno activado correctamente.' : 'Alumno dado de baja correctamente.',
        data: alumno,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/alumnos/:id/historial-activo
 * Historial de activaciones, desactivaciones y comentarios.
 */
router.get(
  '/:id/historial-activo',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }

      const historial = await alumnosService.listarHistorialActivo(
        req.params.id as string,
        req.user
      );

      res.status(200).json({
        status: 'success',
        results: historial.length,
        data: historial,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * PATCH /api/v1/alumnos/:id
 */
router.patch('/:id', rolesGestionAlumnos, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!req.user) {
      next(httpError('Usuario no autenticado.', 401));
      return;
    }

    const parsed = UpdateAlumnoSchema.parse(req.body);
    const alumno = await alumnosService.actualizar(req.params.id as string, parsed, req.user);

    res.status(200).json({
      status: 'success',
      message: 'Alumno actualizado correctamente.',
      data: alumno,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/v1/alumnos/:id
 * Baja lógica: estatus INACTIVO
 */
router.delete('/:id', rolesGestionAlumnos, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!req.user) {
      next(httpError('Usuario no autenticado.', 401));
      return;
    }

    const alumno = await alumnosService.eliminar(req.params.id as string, req.user);

    res.status(200).json({
      status: 'success',
      message: 'Alumno dado de baja correctamente.',
      data: alumno,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
