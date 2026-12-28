import { z } from 'zod';

export const TipoValorSchema = z.enum(['CANTIDAD', 'MONETARIO']);

export const ListOutputsQuerySchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
  incluirInactivos: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const CreateOutputSchema = z.object({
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

export const UpdateOutputSchema = z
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

export type ListOutputsQuery = z.infer<typeof ListOutputsQuerySchema>;
export type CreateOutputInput = z.infer<typeof CreateOutputSchema>;
export type UpdateOutputInput = z.infer<typeof UpdateOutputSchema>;
