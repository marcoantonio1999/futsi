import { z } from 'zod';

export const CategoriaTipoTorneoSchema = z.enum(['TORNEO', 'SANCION', 'PERMISO', 'REGISTRO']);

export const ListMontosTipoTorneoQuerySchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
  categoria: CategoriaTipoTorneoSchema.optional(),
});

export const ListTiposTorneoQuerySchema = z.object({
  categoria: CategoriaTipoTorneoSchema.optional(),
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
});

export const UpdateTipoTorneoSchema = z
  .object({
    codigo: z.string().trim().min(1).max(10).optional(),
    descripcion: z.string().trim().min(1).max(255).optional(),
    activo: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Debes enviar al menos un campo para actualizar',
  });

const montoTipoTorneoItemSchema = z.object({
  tipoTorneoId: z.string().uuid({ message: 'tipoTorneoId debe ser un UUID válido' }),
  monto: z.coerce.number().nonnegative({ message: 'El monto no puede ser negativo' }),
});

export const UpsertMontosTipoTorneoSchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
  montos: z
    .array(montoTipoTorneoItemSchema)
    .min(1, { message: 'Debes enviar al menos un monto de torneo' })
    .refine(
      (items) => new Set(items.map((i) => i.tipoTorneoId)).size === items.length,
      { message: 'No puede haber tipos de torneo duplicados en montos' }
    ),
});

export type CategoriaTipoTorneo = z.infer<typeof CategoriaTipoTorneoSchema>;
export type ListMontosTipoTorneoQuery = z.infer<typeof ListMontosTipoTorneoQuerySchema>;
export type ListTiposTorneoQuery = z.infer<typeof ListTiposTorneoQuerySchema>;
export type UpsertMontosTipoTorneoInput = z.infer<typeof UpsertMontosTipoTorneoSchema>;
