import { z } from 'zod';

const precioCv = z.coerce.number().nonnegative().optional();

export const CreateSedeSchema = z.object({
  nombre: z.string().min(1, { message: 'El nombre es obligatorio' }),
  direccion: z.string().optional(),
  activo: z.boolean().optional(),
  precioInscripcionCv: precioCv,
  precioSemanalCv: precioCv,
  precioDiarioCv: precioCv,
});

export const UpdateSedeSchema = CreateSedeSchema.partial();

export const SetSedeActivoSchema = z.object({
  activo: z.boolean({ error: 'activo debe ser true o false' }),
});

export const ListSedesQuerySchema = z.object({
  activo: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  /** Incluye sedes inactivas (p. ej. catálogo de gerencia). Sin este flag, solo activas. */
  incluirInactivas: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
