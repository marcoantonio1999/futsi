/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { z } from 'zod';
import {
  CLAVES_EGRESO_CORPORATIVO,
  SECCIONES_CONTABLES,
} from '../constants/pagos';
import { esClaveEgresoPermitida } from '../utils/clavesEgresoCatalogo';
import { esClaveIngresoPermitida } from '../utils/clavesIngresoCatalogo';
import { getLocalTodayISO } from './movimientoSchema';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const registroFinancieroSchema = z
  .object({
    sedeId: z.string().min(1, 'Selecciona una sede.'),
    seccion: z.enum(['nomina', 'gasto', 'gasto_corporativo', 'aportacion', 'retiro_efectivo']),
    fecha: z
      .string()
      .regex(DATE_REGEX, 'La fecha debe tener formato YYYY-MM-DD.')
      .refine((value) => value <= getLocalTodayISO(), 'La fecha no puede ser futura.'),
    clave: z.string().max(20, 'La clave no puede exceder 20 caracteres.').optional(),
    nombre: z.string().max(120, 'El nombre no puede exceder 120 caracteres.').optional(),
    concepto: z
      .string()
      .trim()
      .min(2, 'El concepto debe tener al menos 2 caracteres.')
      .max(120, 'El concepto no puede exceder 120 caracteres.'),
    conceptoPresetId: z.string().optional(),
    monto: z.coerce
      .number({ message: 'Ingresa un monto válido.' })
      .positive('El monto debe ser mayor a cero.')
      .max(500000, 'El monto supera el límite permitido.'),
    recibo: z.string().max(40, 'El recibo no puede exceder 40 caracteres.').optional(),
    responsable: z.string().max(80, 'El responsable no puede exceder 80 caracteres.').optional(),
    metodoPago: z.enum(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA']).optional(),
    notas: z.string().max(300, 'Las notas no pueden exceder 300 caracteres.').optional(),
  })
  .superRefine((data, ctx) => {
    const config = SECCIONES_CONTABLES[data.seccion];

    if (
      config.campos.nombre &&
      data.seccion !== 'gasto' &&
      data.seccion !== 'gasto_corporativo' &&
      !data.nombre?.trim()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['nombre'],
        message: 'El nombre es obligatorio para esta sección.',
      });
    }

    if (
      (data.clave === 'COA' || data.conceptoPresetId === 'coa') &&
      !data.nombre?.trim()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['nombre'],
        message: 'Selecciona el coach correspondiente a la nómina.',
      });
    }

    if (config.campos.responsable && !data.responsable?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['responsable'],
        message: 'El responsable es obligatorio para esta sección.',
      });
    }

    if (data.seccion === 'nomina' || data.seccion === 'aportacion') {
      if (!data.responsable?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['responsable'],
          message: 'El responsable es obligatorio.',
        });
      }
    }

    if (data.seccion === 'nomina') {
      if (!data.clave?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['clave'],
          message: 'Selecciona una clave de ingreso oficial.',
        });
      } else if (!esClaveIngresoPermitida(data.clave)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['clave'],
          message: 'La clave no existe en el catálogo de ingresos.',
        });
      }
    }

    if (data.seccion === 'gasto') {
      if (!data.clave?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['clave'],
          message: 'Selecciona una clave de egreso oficial.',
        });
      } else if (!esClaveEgresoPermitida(data.clave)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['clave'],
          message: 'La clave no existe en el catálogo de egresos.',
        });
      }
    }

    if (data.seccion === 'gasto_corporativo') {
      if (!data.clave?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['clave'],
          message: 'Selecciona una clave de egreso corporativo.',
        });
      } else if (!CLAVES_EGRESO_CORPORATIVO.some((c) => c.clave === data.clave)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['clave'],
          message: 'La clave no existe en el catálogo de egresos corporativos.',
        });
      }
    }

    const preset = config.conceptos.find((c) => c.id === data.conceptoPresetId);
    if (preset?.requiereNotas && (!data.notas || data.notas.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['notas'],
        message: 'Este concepto requiere una nota explicativa.',
      });
    }
  });

export type RegistroFinancieroFormValues = z.infer<typeof registroFinancieroSchema>;

export function getRegistroFieldErrors(
  error: z.ZodError
): Partial<Record<keyof RegistroFinancieroFormValues, string>> {
  const fieldErrors: Partial<Record<keyof RegistroFinancieroFormValues, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0] as keyof RegistroFinancieroFormValues | undefined;
    if (field && !fieldErrors[field]) {
      fieldErrors[field] = issue.message;
    }
  }
  return fieldErrors;
}
