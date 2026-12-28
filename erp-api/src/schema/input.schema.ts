import { z } from 'zod';

export const TipoValorSchema = z.enum(['CANTIDAD', 'MONETARIO']);

export const ListInputsQuerySchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
  incluirInactivos: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const CreateInputSchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
  descripcion: z
    .string()
    .trim()
    .min(1, { message: 'La descripción es obligatoria' })
    .max(255, { message: 'La descripción no puede exceder 255 caracteres' }),
  valor: z.coerce
    .number()
    .nonnegative({ message: 'El valor no puede ser negativo' })
    .default(0),
  tipoValor: TipoValorSchema.default('MONETARIO'),
});

export const UpdateInputSchema = z
  .object({
    descripcion: z
      .string()
      .trim()
      .min(1, { message: 'La descripción es obligatoria' })
      .max(255, { message: 'La descripción no puede exceder 255 caracteres' })
      .optional(),
    valor: z.coerce
      .number()
      .nonnegative({ message: 'El valor no puede ser negativo' })
      .optional(),
    tipoValor: TipoValorSchema.optional(),
    activo: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Debes enviar al menos un campo para actualizar',
  });

export type ListInputsQuery = z.infer<typeof ListInputsQuerySchema>;
export type CreateInputInput = z.infer<typeof CreateInputSchema>;
export type UpdateInputInput = z.infer<typeof UpdateInputSchema>;
