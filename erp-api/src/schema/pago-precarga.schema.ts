import { z } from 'zod';

const metodoPago = z.enum(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA']);

export const ListPagoPrecargaQuerySchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId inválido' }),
  estado: z.enum(['PENDIENTE', 'CONFIRMADO', 'CANCELADO', 'TODOS']).optional().default('PENDIENTE'),
});

export const CreatePagoPrecargaSchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId inválido' }),
  alumnoId: z.string().uuid({ message: 'alumnoId inválido' }),
  grupoId: z.string().uuid().optional(),
  monto: z.coerce.number().positive({ message: 'El monto debe ser mayor a 0' }),
  metodoPago: metodoPago.optional().default('EFECTIVO'),
  concepto: z.string().trim().min(1, { message: 'El concepto es obligatorio' }).max(255),
  fecha: z.coerce.date({ message: 'Fecha inválida' }),
  mesAplicado: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'mesAplicado debe ser YYYY-MM' })
    .optional()
    .nullable(),
  montoDescuento: z.coerce.number().nonnegative().optional(),
  motivoDescuento: z.string().trim().max(255).optional().nullable(),
  grupoCobroId: z.string().uuid().optional().nullable(),
  notas: z.string().trim().max(500).optional().nullable(),
  responsable: z.string().trim().max(120).optional().nullable(),
});

export type CreatePagoPrecargaInput = z.infer<typeof CreatePagoPrecargaSchema>;
export type ListPagoPrecargaQuery = z.infer<typeof ListPagoPrecargaQuerySchema>;
