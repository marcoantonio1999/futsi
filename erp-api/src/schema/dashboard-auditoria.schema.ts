import { z } from 'zod';
import { NIVELES_ALERTA } from '../constants/alertas-auditoria.js';

export const DashboardAuditoriaQuerySchema = z.object({
  sedeId: z.string().min(1).optional(),
  grupoId: z.string().min(1).optional(),
  fechaDesde: z.coerce.date().optional(),
  fechaHasta: z.coerce.date().optional(),
  nivel: z.enum([...NIVELES_ALERTA, 'todos']).optional().default('rojo'),
  estatusPago: z
    .enum(['AL_CORRIENTE', 'DEUDOR', 'INACTIVO', 'PAUSA_AUTORIZADA'])
    .optional(),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export type DashboardAuditoriaQuery = z.infer<typeof DashboardAuditoriaQuerySchema>;
