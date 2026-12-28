import { z } from 'zod';

export const ListNotasPagoQuerySchema = z.object({
  sedeId: z.string().min(1).optional(),
  alumnoId: z.string().min(1).optional(),
  inscripcionCursoVeranoId: z.string().min(1).optional(),
  cursoVeranoId: z.string().uuid().optional(),
  movimientoId: z.string().uuid().optional(),
  origen: z.enum(['ACADEMIA', 'CURSO_VERANO', 'TORNEO', 'RENTA_CANCHA']).optional(),
  tipoComprobante: z.preprocess(
    (value) => (typeof value === 'string' ? value.toUpperCase() : value),
    z.enum(['PAGO', 'EGRESO']).optional()
  ),
  fechaDesde: z.coerce.date().optional(),
  fechaHasta: z.coerce.date().optional(),
});

const MAX_NOTAS_MULTIPLES = 50;

const DetalleAdeudoTicketSchema = z.object({
  mes: z.string().min(1),
  mesLabel: z.string().optional(),
  monto: z.number(),
});

const LineaTicketSnapshotSchema = z.object({
  concepto: z.string().min(1),
  monto: z.number(),
  montoNeto: z.number().optional(),
  detalle: z.string().nullable().optional(),
  saldoPendiente: z.number().nullable().optional(),
  esExcedente: z.boolean().optional(),
});

export const TicketSnapshotSchema = z.object({
  adeudoPendiente: z.number().min(0).optional(),
  adeudoDetalle: z.array(DetalleAdeudoTicketSchema).optional(),
  lineasTicket: z.array(LineaTicketSnapshotSchema).optional(),
  /** Deuda total de referencia al cobrar (p. ej. descuento sobre deuda total). */
  montoBruto: z.number().min(0).optional(),
  montoDescuento: z.number().min(0).optional(),
});

export type TicketSnapshotInput = z.infer<typeof TicketSnapshotSchema>;

export const NotasPagoMultiplesSchema = z
  .object({
    ids: z.array(z.string().uuid()).max(MAX_NOTAS_MULTIPLES).optional(),
    folios: z
      .array(z.string().trim().min(1).transform((v) => v.toUpperCase()))
      .max(MAX_NOTAS_MULTIPLES)
      .optional(),
    grupoCobroId: z.string().uuid().optional(),
    adeudoPendiente: z.number().min(0).optional(),
    adeudoDetalle: z.array(DetalleAdeudoTicketSchema).optional(),
    lineasTicket: z.array(LineaTicketSnapshotSchema).optional(),
  })
  .superRefine((data, ctx) => {
    const tieneIds = (data.ids?.length ?? 0) > 0;
    const tieneFolios = (data.folios?.length ?? 0) > 0;
    const tieneGrupo = Boolean(data.grupoCobroId);
    if (!tieneIds && !tieneFolios && !tieneGrupo) {
      ctx.addIssue({
        code: 'custom',
        message: 'Envía ids, folios o grupoCobroId',
        path: ['ids'],
      });
    }
  });

export const GuardarSnapshotTicketNotaSchema = TicketSnapshotSchema;

export type NotasPagoMultiplesInput = z.infer<typeof NotasPagoMultiplesSchema>;
export { MAX_NOTAS_MULTIPLES };

export const ListNotasUnificadasQuerySchema = z.object({
  sedeId: z.string().min(1).optional(),
  origen: z.enum(['ACADEMIA', 'CURSO_VERANO', 'TORNEO', 'RENTA_CANCHA']).optional(),
  tipoComprobante: z.preprocess(
    (value) => (typeof value === 'string' ? value.toUpperCase() : value),
    z.enum(['PAGO', 'EGRESO']).optional()
  ),
  alumnoId: z.string().min(1).optional(),
  inscripcionCursoVeranoId: z.string().min(1).optional(),
  fechaDesde: z.coerce.date().optional(),
  fechaHasta: z.coerce.date().optional(),
});

export type ListNotasUnificadasQuery = z.infer<typeof ListNotasUnificadasQuerySchema>;