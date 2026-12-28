import { z } from 'zod';

export const CajaFinalQuerySchema = z.object({
  sedeId: z.string().min(1).optional(),
  /** Fecha de corte (default: hoy). Calcula caja hasta ese día inclusive. */
  fecha: z.coerce.date().optional(),
});

export type CajaFinalQuery = z.infer<typeof CajaFinalQuerySchema>;

/** Módulo operativo del corte diario. */
export const ModuloCorteDiarioSchema = z.enum(['ACADEMIA', 'TORNEO', 'CURSO_VERANO', 'RENTA_CANCHA']);
export type ModuloCorteDiario = z.infer<typeof ModuloCorteDiarioSchema>;

/** Compatibilidad con paneles embebidos (academia / CV). */
export const OrigenCorteDiarioSchema = z.enum(['ACADEMIA', 'CURSO_VERANO', 'TODOS', 'TORNEO']);

function parseModulosQuery(value: unknown): ModuloCorteDiario[] | undefined {
  if (value == null || value === '') return undefined;
  const parts = Array.isArray(value)
    ? value.flatMap((v) => String(v).split(','))
    : String(value).split(',');
  const cleaned = parts
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean) as ModuloCorteDiario[];
  const valid = cleaned.filter((m) =>
    ['ACADEMIA', 'TORNEO', 'CURSO_VERANO', 'RENTA_CANCHA'].includes(m)
  ) as ModuloCorteDiario[];
  return valid.length ? [...new Set(valid)] : undefined;
}

export const CorteDiarioQuerySchema = z
  .object({
  sedeId: z.string().min(1, 'sedeId es obligatorio'),
  /** Día del corte (default: hoy). Ignorado si hay fechaDesde o fechaHasta. */
  fecha: z.coerce.date().optional(),
  /** Inicio del rango (inclusive). */
  fechaDesde: z.coerce.date().optional(),
  /** Fin del rango (inclusive). */
  fechaHasta: z.coerce.date().optional(),
  /**
   * Módulos a incluir (academia, torneo, curso de verano).
   * Query: `modulos=ACADEMIA,TORNEO` o `modulos=ACADEMIA&modulos=TORNEO`.
   */
  modulos: z.preprocess(parseModulosQuery, z.array(ModuloCorteDiarioSchema).optional()),
  /**
   * Compat: un solo origen. Si no hay `modulos`, se deriva de aquí.
   * TODOS = academia + curso de verano (sin torneo, para no romper paneles actuales).
   */
  origen: OrigenCorteDiarioSchema.optional(),
})
  .superRefine((data, ctx) => {
    if (data.fechaDesde && data.fechaHasta && data.fechaDesde > data.fechaHasta) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'fechaDesde no puede ser posterior a fechaHasta.',
        path: ['fechaDesde'],
      });
    }
  });

export type CorteDiarioQuery = z.infer<typeof CorteDiarioQuerySchema>;
export type OrigenCorteDiario = z.infer<typeof OrigenCorteDiarioSchema>;

export function resolverModulosCorte(query: CorteDiarioQuery): ModuloCorteDiario[] {
  if (query.modulos?.length) return query.modulos;
  if (query.origen === 'ACADEMIA') return ['ACADEMIA'];
  if (query.origen === 'CURSO_VERANO') return ['CURSO_VERANO'];
  if (query.origen === 'TORNEO') return ['TORNEO'];
  if (query.origen === 'TODOS') return ['ACADEMIA', 'CURSO_VERANO'];
  return ['ACADEMIA', 'TORNEO', 'CURSO_VERANO'];
}
