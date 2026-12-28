import { z } from 'zod';

export const AdeudosMensualesQuerySchema = z.object({
  /** Si se omite, usa la tarifa del grupo del alumno. */
  tarifaMensual: z.coerce.number().positive().optional(),
  mesHasta: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'mesHasta debe ser YYYY-MM')
    .optional(),
  mesesMaximos: z.coerce.number().int().min(1).max(36).optional(),
});

export const DeudoresAcademiaQuerySchema = z.object({
  sedeId: z.uuid({ message: 'sedeId inválido' }).optional(),
  grupoId: z.uuid({ message: 'grupoId inválido' }).optional(),
  mesHasta: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'mesHasta debe ser YYYY-MM')
    .optional(),
  /**
   * Cantidad de meses hacia atrás (incluyendo mesHasta). Máximo 36.
   * Si se omite, se usa el historial completo desde el alta del alumno.
   */
  meses: z.coerce.number().int().min(1).max(36).optional(),
  /**
   * Solo alumnos con adeudo de mensualidad en este mes (YYYY-MM).
   * El total reportado es el de ese mes (no suma otros conceptos).
   */
  mesAdeudo: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'mesAdeudo debe ser YYYY-MM')
    .optional(),
  /**
   * Solo alumnos con deuda pendiente de Liga Local.
   * Query string: soloLiga=true|1
   */
  soloLiga: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((v) => v === true || v === 'true' || v === '1'),
});

export const JustificarAdeudoSchema = z.object({
  mes: z.string().regex(/^\d{4}-\d{2}$/, 'mes debe ser YYYY-MM'),
  /** Comentarios / motivo de la justificación de pago. */
  comentarios: z
    .string()
    .trim()
    .min(3, 'Los comentarios deben tener al menos 3 caracteres')
    .max(500, 'Los comentarios no pueden exceder 500 caracteres')
    .optional(),
  /** Compatibilidad con clientes que aún envían `razon`. */
  razon: z
    .string()
    .trim()
    .min(3, 'La razón debe tener al menos 3 caracteres')
    .max(500, 'La razón no puede exceder 500 caracteres')
    .optional(),
  /** Lesión, permiso o ingreso tardío. Si se omite, usa la justificación vigente del alumno. */
  tipo: z.enum(['PERMISO', 'LESION', 'INGRESO_TARDIO']).optional(),
  /** PORCENTAJE usa `porcentajeDescuento`. MONTO usa `montoDescuento` en pesos. */
  modo: z.enum(['PORCENTAJE', 'MONTO']).optional(),
  /** Porcentaje entero sobre el adeudo del mes (1–100). Se puede capturar a mano. */
  porcentajeDescuento: z.coerce
    .number()
    .int('El porcentaje debe ser un número entero')
    .min(1, 'El porcentaje mínimo es 1%')
    .max(100, 'El porcentaje máximo es 100%')
    .optional(),
  /** Pesos a descontar del adeudo del mes. No puede superar ese adeudo. */
  montoDescuento: z.coerce
    .number()
    .positive('El valor a descontar debe ser mayor a 0')
    .optional(),
}).superRefine((val, ctx) => {
  const texto = (val.comentarios ?? val.razon ?? '').trim();
  if (texto.length < 3) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Indica comentarios de la justificación (mín. 3 caracteres).',
      path: ['comentarios'],
    });
  }
  const modo =
    val.modo ??
    (val.montoDescuento != null && val.porcentajeDescuento == null ? 'MONTO' : 'PORCENTAJE');
  if (modo === 'MONTO' && !(val.montoDescuento != null && val.montoDescuento > 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Indica el valor a descontar.',
      path: ['montoDescuento'],
    });
  }
  if (modo === 'PORCENTAJE' && val.porcentajeDescuento == null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Indica el porcentaje de descuento (1 a 100).',
      path: ['porcentajeDescuento'],
    });
  }
});

export type AdeudosMensualesQuery = z.infer<typeof AdeudosMensualesQuerySchema>;
export type DeudoresAcademiaQuery = z.infer<typeof DeudoresAcademiaQuerySchema>;
export type JustificarAdeudoInput = z.infer<typeof JustificarAdeudoSchema>;
