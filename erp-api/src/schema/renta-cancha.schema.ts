import { z } from 'zod';

const metodoPago = z.enum(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA']);

export const CreateClienteRentaSchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId inválido' }),
  nombre: z.string().trim().min(1, { message: 'El nombre es obligatorio' }).max(160),
  telefono: z.string().trim().max(40).optional(),
  email: z
    .string()
    .trim()
    .email({ message: 'email inválido' })
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : undefined)),
  notas: z.string().optional(),
});

export const UpdateClienteRentaSchema = z
  .object({
    nombre: z.string().trim().min(1).max(160).optional(),
    telefono: z.string().trim().max(40).nullable().optional(),
    email: z.email({ message: 'email inválido' }).nullable().optional(),
    notas: z.string().nullable().optional(),
    activo: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Envíe al menos un campo para actualizar',
  });

export const ListClientesRentaQuerySchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId inválido' }).optional(),
  q: z.string().optional(),
  activo: z.enum(['true', 'false']).optional(),
});

export const CreateCargoRentaSchema = z.object({
  clienteId: z.string().uuid({ message: 'clienteId inválido' }),
  montoBruto: z.coerce.number().positive({ message: 'montoBruto debe ser mayor a cero' }),
  montoDescuento: z.coerce.number().nonnegative().optional().default(0),
  conceptoTexto: z.string().trim().min(1, { message: 'conceptoTexto es obligatorio' }),
  fechaInicio: z.coerce.date().optional(),
});

export const CreatePagoRentaSchema = z.object({
  clienteId: z.string().uuid({ message: 'clienteId inválido' }),
  monto: z.coerce.number().positive({ message: 'El monto debe ser mayor a cero' }),
  metodoPago,
  fecha: z.coerce.date(),
  concepto: z.string().optional(),
  /** Si falta, se aplica a la deuda abierta/pendiente más antigua del cliente. */
  grupoCobroId: z.string().uuid({ message: 'grupoCobroId inválido' }).optional(),
  montoDescuento: z.coerce.number().nonnegative().optional().default(0),
  /** Usar saldo a favor del cliente contra la deuda antes del efectivo. */
  aplicarSaldoAFavor: z.boolean().optional().default(true),
  /**
   * Pago sin cargo: no crea ni aplica a deudas; todo el monto va a saldo a favor.
   * Ignora grupoCobroId y la deuda más antigua.
   */
  soloAnticipo: z.boolean().optional().default(false),
});

export type CreateClienteRentaInput = z.infer<typeof CreateClienteRentaSchema>;
export type UpdateClienteRentaInput = z.infer<typeof UpdateClienteRentaSchema>;
export type ListClientesRentaQuery = z.infer<typeof ListClientesRentaQuerySchema>;
export type CreateCargoRentaInput = z.infer<typeof CreateCargoRentaSchema>;
export type CreatePagoRentaInput = z.infer<typeof CreatePagoRentaSchema>;
