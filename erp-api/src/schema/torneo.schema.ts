import { z } from 'zod';

const tipoPagoTorneo = z.enum(['SEMANAL', 'TORNEO_COMPLETO']);
const tipoCompeticion = z.enum(['LIGA', 'COPA', 'TORNEO']);
const metodoPago = z.enum(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA']);

export const BuscarTorneoQuerySchema = z.object({
  q: z.string().min(1, { message: 'Escriba al menos un carácter para buscar' }),
  limit: z.coerce.number().int().min(1).max(30).optional().default(15),
  sedeId: z.string().uuid({ message: 'sedeId inválido' }).optional(),
});

export const ListTorneosQuerySchema = z.object({
  sedeId: z.string().min(1).optional(),
  activo: z.enum(['true', 'false']).optional(),
});

export const CreateTorneoSchema = z.object({
  nombre: z.string().min(1),
  descripcion: z.string().optional(),
  tipoPago: tipoPagoTorneo,
  tipoCompeticion: tipoCompeticion.optional().default('TORNEO'),
  /** Puede ser 0 (torneo sin costo de inscripción). */
  montoInscripcion: z.coerce.number().nonnegative(),
  montoPartido: z.coerce.number().positive().optional(),
  fechaInicio: z.coerce.date().optional(),
  fechaFin: z.coerce.date().optional(),
  sedeId: z.uuid().optional(),
  activo: z.boolean().optional(),
});

export const UpdateTorneoSchema = CreateTorneoSchema.partial();

export const CreateEquipoTorneoSchema = z.object({
  nombre: z.string().min(1),
  representanteNombre: z.string().min(1),
  representanteTelefono: z.string().optional(),
  representanteEmail: z.email().optional(),
  montoTotalPactado: z.coerce.number().positive().optional(),
  activo: z.boolean().optional(),
});

export const UpdateEquipoTorneoSchema = CreateEquipoTorneoSchema.partial().extend({
  torneoId: z.uuid({ message: 'torneoId inválido' }).optional(),
  campeon: z.boolean().optional(),
  posicionFinal: z.coerce.number().int().min(1).nullable().optional(),
});

export const SetEquipoActivoSchema = z.object({
  activo: z.boolean({ error: 'activo debe ser true o false' }),
});

export const CreateJugadorMayorSchema = z.object({
  nombre: z.string().min(1),
  apellido: z.string().min(1),
  telefono: z.string().optional(),
  email: z.email().optional(),
  activo: z.boolean().optional(),
});

export const AsignarJugadorEquipoSchema = z.object({
  jugadorMayorId: z.uuid().optional(),
  nombre: z.string().min(1).optional(),
  apellido: z.string().min(1).optional(),
  telefono: z.string().optional(),
  email: z.email().optional(),
  numeroCamiseta: z.coerce.number().int().positive().optional(),
}).refine((d) => d.jugadorMayorId || (d.nombre && d.apellido), {
  message: 'Indique jugadorMayorId o nombre y apellido para crear/asignar',
});

export const UpdateJugadorEquipoSchema = z
  .object({
    numeroCamiseta: z.coerce.number().int().positive().nullable().optional(),
    activo: z.boolean().optional(),
    nombre: z.string().min(1).optional(),
    apellido: z.string().min(1).optional(),
    telefono: z.string().nullable().optional(),
    email: z.email().nullable().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Envíe al menos un campo para actualizar',
  });

export const AsignarAlumnoEquipoSchema = z.object({
  alumnoId: z.uuid({ message: 'alumnoId inválido' }),
  numeroCamiseta: z.coerce.number().int().positive().optional(),
});

export const UpdateAlumnoEquipoSchema = z
  .object({
    numeroCamiseta: z.coerce.number().int().positive().nullable().optional(),
    activo: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Envíe al menos un campo para actualizar',
  });

export const CreatePagoTorneoEquipoSchema = z
  .object({
    monto: z.coerce.number().nonnegative(),
    fecha: z.coerce.date(),
    metodoPago: metodoPago.optional(),
    concepto: z.string().optional(),
    /** Descuento aplicado al pago (cubre adeudo y genera movimiento DESCUENTO). */
    montoDescuento: z.coerce.number().nonnegative().optional(),
    motivoDescuento: z.string().optional(),
    /** Llave admin/coord para aprobar descuento por alta tardía. */
    claveAutorizacion: z.string().trim().min(8).max(64).optional(),
    /** Cobro contra deuda persistida (deudas-cobro). */
    grupoCobroId: z.string().uuid().optional(),
  })
  .refine((d) => d.monto > 0 || (d.montoDescuento ?? 0) > 0, {
    message: 'Indica un monto a cobrar y/o un descuento mayor a cero.',
    path: ['monto'],
  });

/**
 * Ingreso de torneo distinto a la mensualidad/cuota (inscripción, uniformes,
 * registros, sanciones, etc.). No reduce el adeudo del equipo; solo registra
 * un ingreso en el ledger financiero, clasificado por su clave de ingreso.
 */
export const CreateIngresoTorneoSchema = z.object({
  monto: z.coerce.number().positive(),
  fecha: z.coerce.date(),
  clave: z
    .string()
    .trim()
    .min(1, { message: 'La clave de ingreso es obligatoria' })
    .max(10, { message: 'La clave no puede exceder 10 caracteres' })
    .transform((v) => v.toUpperCase()),
  concepto: z.string().optional(),
  nombre: z.string().optional(),
  metodoPago: metodoPago.optional(),
});

/**
 * Ingreso libre de torneo: puede ir ligado a un equipo o solo a la sede.
 * Si no hay equipoId, sedeId es obligatorio.
 */
export const CreateIngresoTorneoLibreSchema = CreateIngresoTorneoSchema.extend({
  sedeId: z.uuid({ message: 'sedeId inválido' }).optional(),
  equipoId: z.uuid({ message: 'equipoId inválido' }).optional(),
}).superRefine((v, ctx) => {
  if (!v.equipoId && !v.sedeId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Indica sedeId o equipoId para registrar el ingreso.',
      path: ['sedeId'],
    });
  }
});

/** Filtros del historial de otros ingresos de torneo. */
export const OtrosIngresosTorneoQuerySchema = z.object({
  equipoId: z.uuid({ message: 'equipoId inválido' }).optional(),
  torneoId: z.uuid({ message: 'torneoId inválido' }).optional(),
  sedeId: z.uuid({ message: 'sedeId inválido' }).optional(),
  desde: z.coerce.date().optional(),
  hasta: z.coerce.date().optional(),
});

export const DeudoresTorneoQuerySchema = z.object({
  torneoId: z.uuid({ message: 'torneoId inválido' }).optional(),
  equipoId: z.uuid({ message: 'equipoId inválido' }).optional(),
  sedeId: z.uuid({ message: 'sedeId inválido' }).optional(),
  mesHasta: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'mesHasta debe ser YYYY-MM')
    .optional(),
  /** Cantidad de meses hacia atrás (incluyendo mesHasta). Máximo 6. */
  meses: z.coerce.number().int().min(1).max(6).optional(),
});

export const CreatePartidoTorneoSchema = z.object({
  fecha: z.coerce.date(),
  rival: z.string().optional(),
  monto: z.coerce.number().positive().optional(),
  jugado: z.boolean().optional(),
});

/** Enfrentamiento programado (torneo SEMANAL): local vs visitante + fecha/hora. */
export const CreatePartidoProgramadoSchema = z
  .object({
    torneoId: z.uuid({ message: 'torneoId inválido' }),
    equipoLocalId: z.uuid({ message: 'equipoLocalId inválido' }),
    equipoVisitanteId: z.uuid({ message: 'equipoVisitanteId inválido' }),
    fechaHora: z.coerce.date(),
  })
  .superRefine((v, ctx) => {
    if (v.equipoLocalId === v.equipoVisitanteId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'El equipo local y visitante deben ser distintos.',
        path: ['equipoVisitanteId'],
      });
    }
  });

export const ListPartidosProgramadosQuerySchema = z.object({
  sedeId: z.uuid({ message: 'sedeId inválido' }).optional(),
  torneoId: z.uuid({ message: 'torneoId inválido' }).optional(),
  incluirCancelados: z
    .union([z.literal('true'), z.literal('false'), z.boolean()])
    .optional()
    .transform((v) => v === true || v === 'true'),
});

export type CreateTorneoInput = z.infer<typeof CreateTorneoSchema>;
export type UpdateTorneoInput = z.infer<typeof UpdateTorneoSchema>;
export type CreateEquipoTorneoInput = z.infer<typeof CreateEquipoTorneoSchema>;
export type UpdateEquipoTorneoInput = z.infer<typeof UpdateEquipoTorneoSchema>;
export type CreateJugadorMayorInput = z.infer<typeof CreateJugadorMayorSchema>;
export type AsignarJugadorEquipoInput = z.infer<typeof AsignarJugadorEquipoSchema>;
export type UpdateJugadorEquipoInput = z.infer<typeof UpdateJugadorEquipoSchema>;
export type AsignarAlumnoEquipoInput = z.infer<typeof AsignarAlumnoEquipoSchema>;
export type UpdateAlumnoEquipoInput = z.infer<typeof UpdateAlumnoEquipoSchema>;
export type CreatePagoTorneoEquipoInput = z.infer<typeof CreatePagoTorneoEquipoSchema>;
export type CreateIngresoTorneoInput = z.infer<typeof CreateIngresoTorneoSchema>;
export type CreateIngresoTorneoLibreInput = z.infer<typeof CreateIngresoTorneoLibreSchema>;
export type OtrosIngresosTorneoQuery = z.infer<typeof OtrosIngresosTorneoQuerySchema>;
export type CreatePartidoTorneoInput = z.infer<typeof CreatePartidoTorneoSchema>;
export type CreatePartidoProgramadoInput = z.infer<typeof CreatePartidoProgramadoSchema>;
export type ListPartidosProgramadosQuery = z.infer<typeof ListPartidosProgramadosQuerySchema>;
export type DeudoresTorneoQuery = z.infer<typeof DeudoresTorneoQuerySchema>;
