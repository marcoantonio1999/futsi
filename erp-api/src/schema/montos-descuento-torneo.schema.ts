import { z } from 'zod';
import { ModoDescuentoSchema } from './montos-descuento.schema.js';
import { CATEGORIAS_CLAVE_INGRESO_TORNEO } from '../constants/claves-ingreso-torneo.js';

export const ListMontosDescuentoTorneoQuerySchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
});

export const CreateClaveDescuentoTorneoSchema = z.object({
  clave: z
    .string()
    .trim()
    .min(1, { message: 'La clave es obligatoria' })
    .max(10, { message: 'La clave no puede exceder 10 caracteres' })
    .transform((v) => v.toUpperCase()),
  descripcion: z
    .string()
    .trim()
    .min(1, { message: 'La descripción es obligatoria' })
    .max(255, { message: 'La descripción no puede exceder 255 caracteres' }),
  categoria: z.enum(
    [...CATEGORIAS_CLAVE_INGRESO_TORNEO] as [string, ...string[]],
    { message: 'La categoría debe corresponder a un torneo' }
  ),
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
});

export const UpdateClaveDescuentoTorneoSchema = z
  .object({
    clave: z
      .string()
      .trim()
      .min(1, { message: 'La clave es obligatoria' })
      .max(10, { message: 'La clave no puede exceder 10 caracteres' })
      .transform((v) => v.toUpperCase())
      .optional(),
    descripcion: z
      .string()
      .trim()
      .min(1, { message: 'La descripción es obligatoria' })
      .max(255, { message: 'La descripción no puede exceder 255 caracteres' })
      .optional(),
    categoria: z
      .enum([...CATEGORIAS_CLAVE_INGRESO_TORNEO] as [string, ...string[]], {
        message: 'La categoría debe corresponder a un torneo',
      })
      .optional(),
    activo: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Debes enviar al menos un campo para actualizar',
  });

const montoDescuentoTorneoItemSchema = z
  .object({
    claveIngresoId: z.string().uuid({ message: 'claveIngresoId debe ser un UUID válido' }),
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

export const UpsertMontosDescuentoTorneoSchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
  montos: z
    .array(montoDescuentoTorneoItemSchema)
    .min(1, { message: 'Debes enviar al menos un descuento de torneo' })
    .refine(
      (items) => new Set(items.map((i) => i.claveIngresoId)).size === items.length,
      { message: 'No puede haber claves de ingreso duplicadas en montos' }
    ),
});

export type ListMontosDescuentoTorneoQuery = z.infer<typeof ListMontosDescuentoTorneoQuerySchema>;
export type UpsertMontosDescuentoTorneoInput = z.infer<typeof UpsertMontosDescuentoTorneoSchema>;
export type CreateClaveDescuentoTorneoInput = z.infer<typeof CreateClaveDescuentoTorneoSchema>;
export type UpdateClaveDescuentoTorneoInput = z.infer<typeof UpdateClaveDescuentoTorneoSchema>;
