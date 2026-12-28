import { Router, type Request, type Response, type NextFunction } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import { OperacionService } from '../services/operacion.service.js';
import { GuardarAsistenciaSchema } from '../schema/asistencia.schema.js';
import { httpError } from '../utils/httpError.js';
import { isUuid } from '../utils/safeIds.js';

const router = Router();
const operacionService = new OperacionService();

router.use(authenticate);

/**
 * GET /api/v1/operacion/alumnos/:grupoId
 * Lista los alumnos de un grupo específico para la tableta de la cancha
 */
router.get(
  '/alumnos/:grupoId',
  authorizePermisos(Permiso.ASISTENCIA_VER, Permiso.ALUMNOS_VER, Permiso.JUGADORES_VER),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const grupoId = req.params.grupoId;
      if (typeof grupoId !== 'string' || !isUuid(grupoId)) {
        next(httpError('grupoId inválido.', 400));
        return;
      }
      const alumnos = await operacionService.listarAlumnosPorGrupo(grupoId);

      res.status(200).json({
        status: 'success',
        results: alumnos.length,
        data: alumnos,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/operacion/asistencia
 * Guarda las asistencias del día y bloquea el registro
 */
router.post(
  '/asistencia',
  authorizePermisos(Permiso.ASISTENCIA_GESTIONAR),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }

      const payloadValidador = GuardarAsistenciaSchema.parse(req.body);
      const claseCerrada = await operacionService.guardarAsistenciaClase(
        payloadValidador.claseId,
        payloadValidador.asistencias,
        req.user.id
      );

      res.status(201).json({
        status: 'success',
        message: 'Asistencia guardada de manera inmutable. Registro de clase bloqueado.',
        data: claseCerrada,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
