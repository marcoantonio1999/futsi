import { z } from 'zod';
import { CLAVES_EGRESOS_CORPORATIVOS } from '../constants/ventas-secciones.js';

const clavesCorporativas = z.enum(CLAVES_EGRESOS_CORPORATIVOS, {
  message: `Clave corporativa inválida. Permitidas: ${CLAVES_EGRESOS_CORPORATIVOS.join(', ')}`,
});

export const ListEgresosCorporativosQuerySchema = z.object({
  sedeId: z.string().min(1).optional(),
  fechaDesde: z.coerce.date().optional(),
  fechaHasta: z.coerce.date().optional(),
});

export const PostEgresoCorporativoSchema = z.object({
  clave: clavesCorporativas,
  concepto: z.string().min(1, { message: 'El concepto es obligatorio' }),
  monto: z.coerce.number().positive({ message: 'El monto debe ser mayor a cero' }),
  fecha: z.coerce.date(),
  sedeId: z.string().min(1, { message: 'sedeId es obligatorio' }),
  metodoPago: z.enum(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA']).optional(),
  recibo: z.string().optional(),
  responsable: z.string().optional(),
  registradoPor: z.string().optional(),
});

export type ListEgresosCorporativosQuery = z.infer<typeof ListEgresosCorporativosQuerySchema>;
export type PostEgresoCorporativoInput = z.infer<typeof PostEgresoCorporativoSchema>;
