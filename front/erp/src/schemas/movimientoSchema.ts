/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { z } from 'zod';
import { getLocalTodayISO } from '../constants/pagos';

export { getLocalTodayISO };

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const movimientoFormSchema = z
  .object({
    sedeId: z.string().min(1, 'Selecciona una sede.'),
    grupoId: z.string().min(1, 'Selecciona un grupo.'),
    jugadorId: z.string().min(1, 'Selecciona un alumno.'),
    tipo: z.enum(['pago', 'descuento'], {
      message: 'El tipo debe ser pago o descuento.',
    }),
    concepto: z
      .string()
      .trim()
      .min(3, 'El concepto debe tener al menos 3 caracteres.')
      .max(120, 'El concepto no puede exceder 120 caracteres.'),
    monto: z.coerce
      .number({ message: 'Ingresa un monto válido.' })
      .positive('El monto debe ser mayor a cero.')
      .max(50000, 'El monto supera el límite permitido ($50,000 MXN).'),
    fecha: z
      .string()
      .regex(DATE_REGEX, 'La fecha debe tener formato YYYY-MM-DD.')
      .refine((value) => {
        const [year, month, day] = value.split('-').map(Number);
        const parsed = new Date(year, month - 1, day);
        return (
          parsed.getFullYear() === year &&
          parsed.getMonth() === month - 1 &&
          parsed.getDate() === day
        );
      }, 'La fecha no es válida.'),
    // Provisional: se permite fecha futura para registrar el día en que se realizará el pago.
    notas: z.string().max(300, 'Las notas no pueden exceder 300 caracteres.').optional(),
    conceptoPresetId: z.string().optional(),
    responsable: z
      .string()
      .trim()
      .min(2, 'Indica el responsable del cobro.')
      .max(80, 'El responsable no puede exceder 80 caracteres.'),
    metodoPago: z.enum(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'], {
      message: 'Selecciona un método de pago.',
    }),
  })
  .superRefine((data, ctx) => {
    const becaCompleta =
      data.tipo === 'descuento' &&
      (data.conceptoPresetId === 'beca-completa' ||
        /beca completa/i.test(data.concepto));

    if (becaCompleta && (!data.notas || data.notas.trim().length < 10)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['notas'],
        message: 'Las becas completas requieren una justificación de al menos 10 caracteres.',
      });
    }

    const cortesia =
      data.tipo === 'descuento' &&
      (data.conceptoPresetId === 'cortesia' || /cortesía/i.test(data.concepto));

    if (cortesia && (!data.notas || data.notas.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['notas'],
        message: 'Las cortesías institucionales requieren una nota explicativa.',
      });
    }
  });

export type MovimientoFormValues = z.infer<typeof movimientoFormSchema>;

export function getFieldErrors(
  error: z.ZodError
): Partial<Record<keyof MovimientoFormValues, string>> {
  const fieldErrors: Partial<Record<keyof MovimientoFormValues, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0] as keyof MovimientoFormValues | undefined;
    if (field && !fieldErrors[field]) {
      fieldErrors[field] = issue.message;
    }
  }
  return fieldErrors;
}
