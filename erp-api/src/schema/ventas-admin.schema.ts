import { z } from 'zod';

export const VentasAdminQuerySchema = z.object({
  sedeId: z.string().min(1).optional(),
  fechaDesde: z.coerce.date().optional(),
  fechaHasta: z.coerce.date().optional(),
});

export type VentasAdminQuery = z.infer<typeof VentasAdminQuerySchema>;
