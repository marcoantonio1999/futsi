import { z } from 'zod';

const origenDeuda = z.enum(['ACADEMIA', 'CURSO_VERANO', 'TORNEO']);

export const CrearDeudaCobroSchema = z
  .object({
    origen: origenDeuda,
    sedeId: z.string().uuid().optional(),
    montoBruto: z.coerce.number().positive(),
    conceptoTexto: z.string().min(1).max(255),
    montoDescuento: z.coerce.number().nonnegative().optional(),
    motivoDescuento: z.string().trim().max(255).optional(),
    tipoDescuentoId: z.string().uuid().optional(),
    fecha: z.coerce.date().optional(),
    alumnoId: z.string().uuid().optional(),
    mesAplicado: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .optional(),
    conceptoAcademia: z.enum(['MENSUALIDAD', 'INSCRIPCION', 'UNIFORME', 'SANCION', 'OTRO']).optional(),
    inscripcionId: z.string().uuid().optional(),
    cursoVeranoId: z.string().uuid().optional(),
    conceptoCursoVerano: z.enum(['INSCRIPCION', 'SEMANAL', 'DIARIO', 'OTRO']).optional(),
    semana: z.string().max(8).optional().nullable(),
    cantidad: z.coerce.number().int().positive().optional(),
    fechaInicio: z.coerce.date().optional().nullable(),
    equipoTorneoId: z.string().uuid().optional(),
  })
  .superRefine((data, ctx) => {
    const desc = data.montoDescuento ?? 0;
    if (desc > data.montoBruto + 0.009) {
      ctx.addIssue({
        code: 'custom',
        message: 'El descuento no puede superar el monto bruto.',
        path: ['montoDescuento'],
      });
    }
    if (data.origen === 'ACADEMIA' && !data.alumnoId) {
      ctx.addIssue({
        code: 'custom',
        message: 'alumnoId es obligatorio para academia.',
        path: ['alumnoId'],
      });
    }
    if (data.origen === 'CURSO_VERANO' && (!data.inscripcionId || !data.cursoVeranoId)) {
      ctx.addIssue({
        code: 'custom',
        message: 'inscripcionId y cursoVeranoId son obligatorios para curso de verano.',
        path: ['inscripcionId'],
      });
    }
    if (data.origen === 'TORNEO' && !data.equipoTorneoId) {
      ctx.addIssue({
        code: 'custom',
        message: 'equipoTorneoId es obligatorio para torneo.',
        path: ['equipoTorneoId'],
      });
    }
  });

export const ActualizarDescuentoDeudaSchema = z
  .object({
    montoDescuento: z.coerce.number().nonnegative(),
    motivoDescuento: z.string().trim().max(255).optional(),
    tipoDescuentoId: z.string().uuid().optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.montoDescuento <= 0 && !data.motivoDescuento) {
      ctx.addIssue({
        code: 'custom',
        message: 'Indica un monto de descuento o un motivo.',
        path: ['montoDescuento'],
      });
    }
  });

export const ListarDeudasCobroQuerySchema = z.object({
  origen: origenDeuda.optional(),
  alumnoId: z.string().uuid().optional(),
  inscripcionId: z.string().uuid().optional(),
  equipoTorneoId: z.string().uuid().optional(),
  estado: z.enum(['PENDIENTE', 'ABIERTO', 'CUBIERTO', 'CANCELADO']).optional(),
});

export type CrearDeudaCobroInput = z.infer<typeof CrearDeudaCobroSchema>;
export type ActualizarDescuentoDeudaInput = z.infer<typeof ActualizarDescuentoDeudaSchema>;
