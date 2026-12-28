import { z } from 'zod';

export const ListCoachesQuerySchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
  activo: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
});

export type ListCoachesQuery = z.infer<typeof ListCoachesQuerySchema>;
