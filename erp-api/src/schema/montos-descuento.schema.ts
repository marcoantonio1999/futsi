import { z } from 'zod';

export const ModoDescuentoSchema = z.enum(['MONTO', 'PORCENTAJE']);

export const ListMontosDescuentoQuerySchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
});

/** Misma query que montos, más la opción de ver tipos dados de baja en catálogos. */
export const ListTiposDescuentoQuerySchema = ListMontosDescuentoQuerySchema.extend({
  incluirInactivos: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((v) => v === true || v === 'true' || v === '1'),
});

export const CreateTipoDescuentoSchema = z.object({
  codigo: z
    .string()
    .trim()
    .min(1, { message: 'El código es obligatorio' })
    .max(10, { message: 'El código no puede exceder 10 caracteres' })
    .transform((v) => v.toUpperCase()),
  descripcion: z
    .string()
    .trim()
    .min(1, { message: 'La descripción es obligatoria' })
    .max(255, { message: 'La descripción no puede exceder 255 caracteres' }),
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
});

export const UpdateTipoDescuentoSchema = z
  .object({
    codigo: z
      .string()
      .trim()
      .min(1, { message: 'El código es obligatorio' })
      .max(10, { message: 'El código no puede exceder 10 caracteres' })
      .transform((v) => v.toUpperCase())
      .optional(),
    descripcion: z
      .string()
      .trim()
      .min(1, { message: 'La descripción es obligatoria' })
      .max(255, { message: 'La descripción no puede exceder 255 caracteres' })
      .optional(),
    activo: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Debes enviar al menos un campo para actualizar',
  });

const montoDescuentoItemSchema = z
  .object({
    tipoDescuentoId: z.string().uuid({ message: 'tipoDescuentoId debe ser un UUID válido' }),
    modoDescuento: ModoDescuentoSchema.default('MONTO'),
    monto: z.coerce.number().nonnegative({ message: 'El valor no puede ser negativo' }),
  })
  .superRefine((data, ctx) => {
    if (data.modoDescuento === 'PORCENTAJE' && data.monto > 100) {
      ctx.addIssue({
        code: 'custom',
        message: 'El porcentaje no puede ser mayor a 100',
        path: ['monto'],
      });
    }
  });

export const UpsertMontosDescuentoSchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
  montos: z
    .array(montoDescuentoItemSchema)
    .min(1, { message: 'Debes enviar al menos un monto de descuento' })
    .refine(
      (items) => new Set(items.map((i) => i.tipoDescuentoId)).size === items.length,
      { message: 'No puede haber tipos de descuento duplicados en montos' }
    ),
});

export type ModoDescuento = z.infer<typeof ModoDescuentoSchema>;
export type ListMontosDescuentoQuery = z.infer<typeof ListMontosDescuentoQuerySchema>;
export type UpsertMontosDescuentoInput = z.infer<typeof UpsertMontosDescuentoSchema>;
export type CreateTipoDescuentoInput = z.infer<typeof CreateTipoDescuentoSchema>;
export type UpdateTipoDescuentoInput = z.infer<typeof UpdateTipoDescuentoSchema>;
