import { z } from 'zod';

const diaSemana = z.enum([
  'LUNES',
  'MARTES',
  'MIERCOLES',
  'JUEVES',
  'VIERNES',
  'SABADO',
  'DOMINGO',
]);

const horaRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const HorarioSlotSchema = z.object({
  diaSemana,
  horaInicio: z.string().regex(horaRegex, { message: 'horaInicio debe ser HH:mm (24h)' }),
  horaFin: z.string().regex(horaRegex, { message: 'horaFin debe ser HH:mm (24h)' }),
});

export const ListHorariosQuerySchema = z
  .object({
    sedeId: z.string().uuid({ message: 'sedeId inválido' }).optional(),
    grupoId: z.string().uuid({ message: 'grupoId inválido' }).optional(),
  })
  .refine((d) => Boolean(d.sedeId) !== Boolean(d.grupoId), {
    message: 'Indica sedeId o grupoId (uno solo).',
  });

export const ActualizarHorariosSchema = z.object({
  horarios: z
    .array(HorarioSlotSchema)
    .min(1, { message: 'Debes enviar al menos un horario' }),
  /** Al actualizar sede, replica los horarios a todos sus grupos (default true). */
  sincronizarGrupos: z.boolean().optional().default(true),
});

export type HorarioSlotInput = z.infer<typeof HorarioSlotSchema>;
export type ListHorariosQuery = z.infer<typeof ListHorariosQuerySchema>;
export type ActualizarHorariosInput = z.infer<typeof ActualizarHorariosSchema>;
