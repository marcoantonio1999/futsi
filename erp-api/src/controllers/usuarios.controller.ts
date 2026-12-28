import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { ListCoachesQuerySchema } from '../schema/usuarios.schema.js';
import { UsuariosService } from '../services/usuarios.service.js';
import { asyncHandler, successList } from '../utils/asyncHandler.js';

const router = Router();
const service = new UsuariosService();

router.use(authenticate);

/**
 * GET /usuarios/coaches
 * Lista usuarios con rol ENTRENADOR. Accesible a cualquier usuario autenticado.
 */
router.get(
  '/coaches',
  asyncHandler(async (req, res) => {
    const query = ListCoachesQuerySchema.parse(req.query);
    const data = await service.listarCoaches(query);
    successList(res, data);
  })
);

export default router;
