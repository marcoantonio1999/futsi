import { Router, type Request, type Response, type NextFunction } from 'express';
import { Permiso } from '../constants/permisos.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizePermisos } from '../middleware/authorizePermisos.middleware.js';
import { PagoService } from '../services/pago.service.js';
import { RegistroPagoSchema } from '../schema/pago.schema.js';
import { httpError } from '../utils/httpError.js';

const router = Router();
const pagoService = new PagoService();

router.use(authenticate);

/**
 * POST /api/v1/pagos
 * Registra un cobro en ventanilla o transferencia recibida
 */
router.post(
  '/',
  authorizePermisos(Permiso.MOVIMIENTOS_REGISTRAR),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        next(httpError('Usuario no autenticado.', 401));
        return;
      }

      const datosValidados = RegistroPagoSchema.parse(req.body);
      const pagoProcesado = await pagoService.registrarPagoOperativo({
        ...datosValidados,
        registradoPor: req.user.id,
      });

      res.status(201).json({
        status: 'success',
        message: 'Ingreso registrado en el flujo de caja con auditoría.',
        data: pagoProcesado,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
