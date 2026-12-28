import { z } from 'zod';

export const RegistroPagoSchema = z.object({
  alumnoId: z.string().uuid({ message: "ID de alumno inválido" }),
  monto: z.number().positive({ message: "El monto cobrado debe ser mayor a 0" }),
  metodoPago: z.enum(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'], {
    message: 'Método de pago no válido (EFECTIVO, TRANSFERENCIA o TARJETA)',
  }),
  concepto: z.enum(['MENSUALIDAD', 'INSCRIPCION', 'UNIFORME', 'SANCION', 'OTRO'], {
    message: 'Concepto de pago no válido',
  }),
  /** Fecha/hora del pago. Si solo envías fecha, se completa con la hora actual CDMX. */
  fecha: z.coerce.date({ message: 'Fecha inválida (use YYYY-MM-DD o YYYY-MM-DDTHH:mm:ss)' }).optional(),
  descuentoAplicado: z.boolean().default(false),
  montoDescuento: z.number().min(0).default(0),
  motivoDescuento: z.string().optional(),
}).refine((data) => {
  // Candado: Si hay descuento, el motivo no puede estar vacío ni ser puros espacios
  if (data.descuentoAplicado && (!data.motivoDescuento || data.motivoDescuento.trim() === '')) {
    return false;
  }
  return true;
}, {
  message: "Alerta de Control: Si se aplica un descuento, es obligatorio capturar el motivo.",
  path: ["motivoDescuento"], // El error se amarra directamente a este campo
});