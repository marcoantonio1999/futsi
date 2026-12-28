import { z } from 'zod';

const TemporadaBaseSchema = z.object({
  nombre: z.string().min(1, { message: 'El nombre es obligatorio' }),
  fechaInicio: z.coerce.date(),
  fechaFin: z.coerce.date(),
  activa: z.boolean().optional(),
});

function validarRangoFechas(d: {
  nombre?: string | undefined;
  fechaInicio?: Date | undefined;
  fechaFin?: Date | undefined;
  activa?: boolean | undefined;
}) {
  if (d.fechaInicio && d.fechaFin && d.fechaFin < d.fechaInicio) {
    return false;
  }
  return true;
}

export const CreateTemporadaSchema = TemporadaBaseSchema.refine(
  (d) => d.fechaFin >= d.fechaInicio,
  {
    message: 'fechaFin debe ser posterior o igual a fechaInicio',
    path: ['fechaFin'],
  }
);

export const UpdateTemporadaSchema = TemporadaBaseSchema.partial().refine(validarRangoFechas, {
  message: 'fechaFin debe ser posterior o igual a fechaInicio',
  path: ['fechaFin'],
});

export const ListTemporadasQuerySchema = z.object({
  activa: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});

export const UpsertAsignacionesSchema = z.object({
  asignaciones: z
    .array(
      z.object({
        entrenadorId: z.uuid({ message: 'entrenadorId inválido' }),
        grupoId: z.uuid({ message: 'grupoId inválido' }),
      })
    )
    .min(1, { message: 'Indica al menos una asignación' }),
});

export type CreateTemporadaInput = z.infer<typeof CreateTemporadaSchema>;
export type UpdateTemporadaInput = z.infer<typeof UpdateTemporadaSchema>;
export type UpsertAsignacionesInput = z.infer<typeof UpsertAsignacionesSchema>;
