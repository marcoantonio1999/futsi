import { z } from 'zod';
import { CATEGORIAS_INGRESO } from '../constants/movimientos-categorias.js';

export const AMBITOS_CLAVE_INGRESO = ['ACADEMIA', 'TORNEO', 'AMBOS'] as const;

const claveField = z
  .string()
  .min(2, { message: 'La clave debe tener al menos 2 caracteres' })
  .max(10, { message: 'La clave no puede exceder 10 caracteres' })
  .regex(/^[A-Za-z0-9]+$/, { message: 'La clave solo puede contener letras y números' })
  .transform((v) => v.toUpperCase());

export const CreateClaveIngresoSchema = z.object({
  clave: claveField,
  categoria: z.enum(CATEGORIAS_INGRESO, {
    message: 'Categoría de ingreso inválida',
  }),
  descripcion: z.string().min(1, { message: 'La descripción es obligatoria' }),
  ambito: z.enum(AMBITOS_CLAVE_INGRESO).optional().default('AMBOS'),
  activo: z.boolean().optional(),
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
  clasificacionId: z.string().uuid({ message: 'clasificacionId debe ser un UUID válido' }),
});

export const UpdateClaveIngresoSchema = z
  .object({
    clave: claveField.optional(),
    categoria: z.enum(CATEGORIAS_INGRESO).optional(),
    descripcion: z.string().min(1).optional(),
    ambito: z.enum(AMBITOS_CLAVE_INGRESO).optional(),
    activo: z.boolean().optional(),
    clasificacionId: z.string().uuid({ message: 'clasificacionId debe ser un UUID válido' }).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Debes enviar al menos un campo para actualizar',
  });

export const ListClavesIngresoQuerySchema = z.object({
  activo: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  ambito: z.enum(AMBITOS_CLAVE_INGRESO).optional(),
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
});

export type CreateClaveIngresoInput = z.infer<typeof CreateClaveIngresoSchema>;
export type UpdateClaveIngresoInput = z.infer<typeof UpdateClaveIngresoSchema>;
