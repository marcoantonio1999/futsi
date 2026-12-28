import { z } from 'zod';

export const EstadoResultadosQuerySchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
});

export type EstadoResultadosQuery = z.infer<typeof EstadoResultadosQuerySchema>;
