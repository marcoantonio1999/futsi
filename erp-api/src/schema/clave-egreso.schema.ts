import { z } from 'zod';
import { CATEGORIAS_EGRESO } from '../constants/movimientos-categorias.js';

const claveField = z
  .string()
  .min(2, { message: 'La clave debe tener al menos 2 caracteres' })
  .max(10, { message: 'La clave no puede exceder 10 caracteres' })
  .regex(/^[A-Za-z0-9]+$/, { message: 'La clave solo puede contener letras y números' })
  .transform((v) => v.toUpperCase());

export const CreateClaveEgresoSchema = z.object({
  clave: claveField,
  categoria: z.enum(CATEGORIAS_EGRESO, {
    message: 'Categoría de egreso inválida',
  }),
  descripcion: z.string().min(1, { message: 'La descripción es obligatoria' }),
  activo: z.boolean().optional(),
});

export const UpdateClaveEgresoSchema = z
  .object({
    clave: claveField.optional(),
    categoria: z.enum(CATEGORIAS_EGRESO).optional(),
    descripcion: z.string().min(1).optional(),
    activo: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Debes enviar al menos un campo para actualizar',
  });

export const ListClavesEgresoQuerySchema = z.object({
  activo: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export type CreateClaveEgresoInput = z.infer<typeof CreateClaveEgresoSchema>;
export type UpdateClaveEgresoInput = z.infer<typeof UpdateClaveEgresoSchema>;
