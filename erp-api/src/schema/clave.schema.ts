import { z } from 'zod';

export const GenerarClaveSchema = z.object({
  longitud: z.coerce.number().int().min(8).max(64).default(12),
  incluirSimbolos: z.boolean().default(true),
});

export const AutorizarClaveCancelacionSchema = z.object({
  clave: z.string().min(8, { message: 'La clave debe tener al menos 8 caracteres' }).max(64),
  horasValidez: z.coerce.number().int().min(1).max(72).default(8),
});

export const ListClavesAutorizacionQuerySchema = z.object({
  incluirHistorial: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  estado: z.enum(['PENDIENTE', 'USADA', 'EXPIRADA', 'REVOCADA']).optional(),
  proposito: z.enum(['CANCELACION_PAGO', 'DESCUENTO_COBRO']).optional(),
});

export const EstablecerClavePersonalSchema = z.object({
  claveNueva: z
    .string()
    .min(8, { message: 'La clave debe tener al menos 8 caracteres' })
    .max(64),
  claveActual: z.string().min(8).max(64).optional(),
});

export type GenerarClaveInput = z.infer<typeof GenerarClaveSchema>;
export type AutorizarClaveCancelacionInput = z.infer<typeof AutorizarClaveCancelacionSchema>;
export type ListClavesAutorizacionQuery = z.infer<typeof ListClavesAutorizacionQuerySchema>;
export type EstablecerClavePersonalInput = z.infer<typeof EstablecerClavePersonalSchema>;
