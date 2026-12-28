import { z } from 'zod';

export const ListMontosNominaCoachQuerySchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
});

const rubroNoNeg = z.coerce
  .number()
  .nonnegative({ message: 'El rubro no puede ser negativo' })
  .optional();

const montoNominaItemSchema = z
  .object({
    entrenadorId: z.string().uuid({ message: 'entrenadorId debe ser un UUID válido' }),
    /** @deprecated Preferir sueldo + sueldoExtra + viaticos. Si solo viene monto, se toma como sueldo. */
    monto: z.coerce.number().nonnegative({ message: 'El monto no puede ser negativo' }).optional(),
    sueldo: rubroNoNeg,
    sueldoExtra: rubroNoNeg,
    viaticos: rubroNoNeg,
    nombre: z.string().trim().min(1).max(120).optional(),
    notas: z.string().trim().max(255).optional().nullable(),
  })
  .superRefine((item, ctx) => {
    const tieneRubros =
      item.sueldo != null || item.sueldoExtra != null || item.viaticos != null;
    if (!tieneRubros && item.monto == null) {
      ctx.addIssue({
        code: 'custom',
        message: 'Indica sueldo, sueldo extra, viáticos o monto total.',
        path: ['sueldo'],
      });
    }
  });

export const UpsertMontosNominaCoachSchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
  montos: z
    .array(montoNominaItemSchema)
    .min(1, { message: 'Debes enviar al menos un monto' })
    .refine((items) => new Set(items.map((i) => i.entrenadorId)).size === items.length, {
      message: 'No puede haber coaches duplicados en montos',
    }),
});

export const DeleteMontoNominaCoachParamsSchema = z.object({
  entrenadorId: z.string().uuid({ message: 'entrenadorId debe ser un UUID válido' }),
});

export const DeleteMontoNominaCoachQuerySchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
});

export const RegistrarCoachNominaSchema = z
  .object({
    sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
    nombre: z.string().trim().min(1, { message: 'El nombre es obligatorio' }).max(120),
    email: z.email({ message: 'Correo electrónico inválido' }),
    password: z
      .string()
      .min(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
      .optional(),
    /** @deprecated Preferir rubros. Si solo viene monto, se toma como sueldo. */
    monto: z.coerce.number().nonnegative({ message: 'El monto no puede ser negativo' }).optional(),
    sueldo: rubroNoNeg,
    sueldoExtra: rubroNoNeg,
    viaticos: rubroNoNeg,
    notas: z.string().trim().max(255).optional().nullable(),
  })
  .superRefine((body, ctx) => {
    const sueldo = Number(body.sueldo) || 0;
    const extra = Number(body.sueldoExtra) || 0;
    const viaticos = Number(body.viaticos) || 0;
    const tieneRubros =
      body.sueldo != null || body.sueldoExtra != null || body.viaticos != null;
    const total = tieneRubros
      ? Math.round((sueldo + extra + viaticos) * 100) / 100
      : Math.round((Number(body.monto) || 0) * 100) / 100;
    if (!(total > 0)) {
      ctx.addIssue({
        code: 'custom',
        message: 'El sueldo total debe ser mayor a 0.',
        path: ['sueldo'],
      });
    }
  });

export type ListMontosNominaCoachQuery = z.infer<typeof ListMontosNominaCoachQuerySchema>;
export type UpsertMontosNominaCoachInput = z.infer<typeof UpsertMontosNominaCoachSchema>;
export type RegistrarCoachNominaInput = z.infer<typeof RegistrarCoachNominaSchema>;

/** Normaliza rubros: si no vienen, el monto legacy cuenta como sueldo. */
export function rubrosNominaDesdeInput(input: {
  monto?: number | null;
  sueldo?: number | null;
  sueldoExtra?: number | null;
  viaticos?: number | null;
}): { sueldo: number; sueldoExtra: number; viaticos: number; monto: number } {
  const tieneRubros =
    input.sueldo != null || input.sueldoExtra != null || input.viaticos != null;
  const sueldo = Math.max(
    0,
    Math.round((tieneRubros ? Number(input.sueldo) || 0 : Number(input.monto) || 0) * 100) / 100
  );
  const sueldoExtra = Math.max(
    0,
    Math.round((tieneRubros ? Number(input.sueldoExtra) || 0 : 0) * 100) / 100
  );
  const viaticos = Math.max(
    0,
    Math.round((tieneRubros ? Number(input.viaticos) || 0 : 0) * 100) / 100
  );
  const monto = Math.round((sueldo + sueldoExtra + viaticos) * 100) / 100;
  return { sueldo, sueldoExtra, viaticos, monto };
}
