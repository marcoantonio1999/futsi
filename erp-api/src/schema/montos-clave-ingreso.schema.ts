import { z } from 'zod';

export const ListMontosClaveIngresoQuerySchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
});

const montoItemSchema = z.object({
  claveIngresoId: z.string().uuid({ message: 'claveIngresoId debe ser un UUID válido' }),
  monto: z.coerce.number().nonnegative({ message: 'El monto no puede ser negativo' }),
});

export const UpsertMontosClaveIngresoSchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
  montos: z
    .array(montoItemSchema)
    .min(1, { message: 'Debes enviar al menos un monto' })
    .refine(
      (items) => new Set(items.map((i) => i.claveIngresoId)).size === items.length,
      { message: 'No puede haber claves de ingreso duplicadas en montos' }
    ),
});

export type ListMontosClaveIngresoQuery = z.infer<typeof ListMontosClaveIngresoQuerySchema>;
export type UpsertMontosClaveIngresoInput = z.infer<typeof UpsertMontosClaveIngresoSchema>;
