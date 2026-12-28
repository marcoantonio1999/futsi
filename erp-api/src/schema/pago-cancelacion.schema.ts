import { z } from 'zod';

export const TipoPagoCancelableSchema = z.enum([
  'ACADEMIA',
  'CURSO_VERANO',
  'TORNEO',
  'EGRESO',
  'RENTA_CANCHA',
]);

/** Solicitud de cancelación (sin clave). Queda PENDIENTE hasta autorización. */
export const SolicitarCancelacionSchema = z.object({
  tipo: TipoPagoCancelableSchema,
  pagoId: z.uuid({ message: 'ID de pago/egreso inválido' }),
  pagoIds: z.array(z.uuid({ message: 'ID inválido' })).max(50).optional(),
  equipoId: z.uuid({ message: 'equipoId inválido' }).optional(),
  concepto: z.string().trim().min(1).max(300),
  monto: z.coerce.number().nonnegative(),
  montoDescuento: z.coerce.number().nonnegative().optional(),
  fechaPago: z.string().optional(),
  motivo: z.string().trim().min(3).max(500).optional(),
  sedeId: z.string().uuid({ message: 'sedeId inválido' }).optional(),
  origenModulo: z.enum(['ACADEMIA', 'TORNEO', 'CURSO_VERANO', 'RENTA_CANCHA']).optional(),
});

export const ResolverSolicitudCancelacionSchema = z.object({
  accion: z.enum(['APROBAR', 'RECHAZAR']),
  /** Opcional: admin/coord ya pueden resolver por rol, sin clave personal. */
  claveAutorizacion: z
    .string()
    .min(8, { message: 'Ingresa tu clave personal de autorización' })
    .max(64)
    .optional(),
  motivoResolucion: z.string().trim().min(3).max(500).optional(),
});

export const ListSolicitudesCancelacionQuerySchema = z.object({
  estado: z.enum(['PENDIENTE', 'APROBADA', 'RECHAZADA', 'TODAS']).optional().default('PENDIENTE'),
  sedeId: z.string().uuid({ message: 'sedeId inválido' }).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export const ConteoSolicitudesCancelacionQuerySchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId inválido' }).optional(),
});

/** @deprecated La cancelación ya no es inmediata; usar SolicitarCancelacionSchema. */
export const CancelarPagoSchema = z.object({
  tipo: TipoPagoCancelableSchema,
  pagoId: z.uuid({ message: 'ID de pago/egreso inválido' }),
  pagoIds: z.array(z.uuid({ message: 'ID inválido' })).max(50).optional(),
  claveAutorizacion: z.string().min(8).max(64).optional(),
  motivo: z.string().trim().min(3).max(500).optional(),
  concepto: z.string().trim().min(1).max(300).optional(),
  monto: z.coerce.number().nonnegative().optional(),
  equipoId: z.uuid().optional(),
  sedeId: z.string().uuid().optional(),
  origenModulo: z.enum(['ACADEMIA', 'TORNEO', 'CURSO_VERANO', 'RENTA_CANCHA']).optional(),
});

export const CancelarPagoModuloSchema = z.object({
  claveAutorizacion: z.string().min(8).max(64).optional(),
  motivo: z.string().trim().min(3).max(500).optional(),
  concepto: z.string().trim().min(1).max(300).optional(),
  monto: z.coerce.number().nonnegative().optional(),
});

export const ListCancelacionesQuerySchema = z.object({
  tipo: TipoPagoCancelableSchema.optional(),
  pagoId: z.uuid({ message: 'ID de pago/egreso inválido' }).optional(),
  origenModulo: z.enum(['ACADEMIA', 'TORNEO', 'CURSO_VERANO', 'RENTA_CANCHA']).optional(),
  sedeId: z.string().uuid({ message: 'sedeId inválido' }).optional(),
  fechaDesde: z.coerce.date({ message: 'fechaDesde inválida' }).optional(),
  fechaHasta: z.coerce.date({ message: 'fechaHasta inválida' }).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export type SolicitarCancelacionInput = z.infer<typeof SolicitarCancelacionSchema>;
export type ResolverSolicitudCancelacionInput = z.infer<typeof ResolverSolicitudCancelacionSchema>;
export type ListSolicitudesCancelacionQuery = z.infer<typeof ListSolicitudesCancelacionQuerySchema>;
export type CancelarPagoInput = z.infer<typeof CancelarPagoSchema>;
export type CancelarPagoModuloInput = z.infer<typeof CancelarPagoModuloSchema> & {
  /** Uso interno al aprobar una solicitud. */
  autorizacionPrevia?: {
    autorizadoPor: string;
    canceladoPor?: string;
    solicitudCancelacionId?: string;
  };
};
export type ListCancelacionesQuery = z.infer<typeof ListCancelacionesQuerySchema>;
