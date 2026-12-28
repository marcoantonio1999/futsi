import { z } from 'zod';

export const ListMontosNominaAdminQuerySchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
});

const itemSchema = z
  .object({
    id: z.string().uuid().optional(),
    usuarioId: z.string().uuid({ message: 'usuarioId debe ser un UUID válido' }).optional().nullable(),
    nombre: z.string().trim().min(1, { message: 'El nombre es obligatorio' }).max(120),
    monto: z.coerce.number().nonnegative({ message: 'El monto no puede ser negativo' }),
    notas: z.string().trim().max(255).optional().nullable(),
  })
  .superRefine((item, ctx) => {
    if (!item.nombre.trim()) {
      ctx.addIssue({ code: 'custom', message: 'El nombre es obligatorio', path: ['nombre'] });
    }
  });

export const UpsertMontosNominaAdminSchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
  montos: z.array(itemSchema).min(1, { message: 'Debes enviar al menos un monto' }),
});

export const DeleteMontoNominaAdminParamsSchema = z.object({
  id: z.string().uuid({ message: 'id debe ser un UUID válido' }),
});

export const DeleteMontoNominaAdminQuerySchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
});

export type ListMontosNominaAdminQuery = z.infer<typeof ListMontosNominaAdminQuerySchema>;
export type UpsertMontosNominaAdminInput = z.infer<typeof UpsertMontosNominaAdminSchema>;
