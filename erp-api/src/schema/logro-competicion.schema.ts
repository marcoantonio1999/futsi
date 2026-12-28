import { z } from 'zod';

const tipoCompeticion = z.enum(['LIGA', 'COPA', 'TORNEO']);

export const ListLogrosQuerySchema = z.object({
  temporadaId: z.uuid({ message: 'temporadaId inválido' }),
  entrenadorId: z.uuid({ message: 'entrenadorId inválido' }).optional(),
  sedeId: z.uuid({ message: 'sedeId inválido' }).optional(),
});

export const CreateLogroCompeticionSchema = z.object({
  temporadaId: z.uuid({ message: 'temporadaId inválido' }),
  entrenadorId: z.uuid({ message: 'entrenadorId inválido' }),
  grupoId: z.uuid({ message: 'grupoId inválido' }).optional(),
  torneoId: z.uuid({ message: 'torneoId inválido' }).optional(),
  equipoTorneoId: z.uuid({ message: 'equipoTorneoId inválido' }).optional(),
  tipoCompeticion,
  nombre: z.string().min(1),
  posicion: z.coerce.number().int().min(1).optional().default(1),
  fecha: z.coerce.date().optional(),
});

export const UpdateLogroCompeticionSchema = CreateLogroCompeticionSchema.partial().omit({
  temporadaId: true,
});

export const ResultadoEquipoTorneoSchema = z.object({
  campeon: z.boolean().optional(),
  posicionFinal: z.coerce.number().int().min(1).nullable().optional(),
  temporadaId: z.uuid({ message: 'temporadaId inválido' }).optional(),
  entrenadorId: z.uuid({ message: 'entrenadorId inválido' }).optional(),
  grupoId: z.uuid({ message: 'grupoId inválido' }).optional(),
  sincronizarLogro: z.boolean().optional().default(true),
}).refine((d) => d.campeon !== undefined || d.posicionFinal !== undefined, {
  message: 'Indica campeon y/o posicionFinal',
});

export type CreateLogroCompeticionInput = z.infer<typeof CreateLogroCompeticionSchema>;
export type UpdateLogroCompeticionInput = z.infer<typeof UpdateLogroCompeticionSchema>;
export type ResultadoEquipoTorneoInput = z.infer<typeof ResultadoEquipoTorneoSchema>;
