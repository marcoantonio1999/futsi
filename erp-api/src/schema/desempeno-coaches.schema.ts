import { z } from 'zod';

export const CompararDesempenoQuerySchema = z.object({
  temporadaId: z.uuid({ message: 'temporadaId inválido' }).optional(),
  sedeId: z.uuid({ message: 'sedeId inválido' }).optional(),
  entrenadorId: z.uuid({ message: 'entrenadorId inválido' }).optional(),
});

export type CompararDesempenoQuery = z.infer<typeof CompararDesempenoQuerySchema>;
