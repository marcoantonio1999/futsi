import { z } from 'zod';

export const CreateGrupoSchema = z.object({
  nombre: z.string().min(1, { message: 'El nombre es obligatorio' }),
  sedeId: z.uuid({ message: 'ID de sede inválido' }),
  activo: z.boolean().optional(),
});

export const UpdateGrupoSchema = CreateGrupoSchema.partial();

export const SetGrupoActivoSchema = z.object({
  activo: z.boolean({ error: 'activo debe ser true o false' }),
});

export const ListGruposQuerySchema = z.object({
  sedeId: z.uuid({ message: 'ID de sede inválido' }).optional(),
  activo: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
