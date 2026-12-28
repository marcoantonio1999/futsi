import { z } from 'zod';
import { EstatusInscripcion, TipoMiembro } from '@prisma/client';
import { ModoDescuentoSchema } from './montos-descuento.schema.js';

const metodoPago = z.preprocess(
  (value) => (typeof value === 'string' ? value.toUpperCase().trim() : value),
  z.enum(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'])
);
const estatusPago = z.enum(['AL_CORRIENTE', 'DEUDOR', 'INACTIVO', 'PAUSA_AUTORIZADA']);
const modalidadAsistencia = z.enum(['SEMANAL', 'DIARIO']);
const conceptoPagoCurso = z.enum(['INSCRIPCION', 'SEMANAL', 'DIARIO', 'OTRO']);
const tipoValor = z.enum(['CANTIDAD', 'MONETARIO']);
const tipoMiembro = z.enum(Object.values(TipoMiembro) as [TipoMiembro, ...TipoMiembro[]]);
const estatusInscripcion = z.enum(
  Object.values(EstatusInscripcion) as [EstatusInscripcion, ...EstatusInscripcion[]]
);

const optionalText = z.string().trim().optional();
const optionalEmail = z
  .union([z.literal(''), z.string().trim().email({ message: 'Correo inválido' })])
  .optional();
const optionalNumeroLista = z.coerce
  .number()
  .int()
  .positive({ message: 'El número de lista debe ser positivo' })
  .optional();

/** Campos de perfil alineados con Alumno (sin grupoId). */
const perfilInscripcionFields = {
  numero: optionalNumeroLista,
  fechaNac: z.coerce.date({ message: 'Fecha de nacimiento inválida' }).optional(),
  tipoMiembro: tipoMiembro.optional(),
  padreTutor: optionalText,
  padreTutorEmail: optionalEmail,
  padreTutor2: optionalText,
  padreTutor2Telefono: optionalText,
  padreTutor2Email: optionalEmail,
  /** Teléfono del padre o tutor 1. */
  telefono: optionalText,
  clasificacionEP: optionalText,
  fotoUrl: optionalText,
  esPrueba: z.boolean().optional(),
  estatusInscripcion: estatusInscripcion.optional(),
} as const;

function coerceMontoDescuento(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    const limpio = value.trim().replace(/\$/g, '').replace(/,/g, '');
    if (limpio === '') return undefined;
    return limpio;
  }
  return value;
}

function normalizarItemDescuentoCurso(item: unknown): unknown {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) return item;
  const raw = item as Record<string, unknown>;
  const tipoDescuento = raw.tipoDescuento;
  const tipoDescuentoId =
    raw.tipoDescuentoId ??
    (typeof tipoDescuento === 'object' && tipoDescuento !== null
      ? (tipoDescuento as Record<string, unknown>).id
      : undefined);

  const modoRaw = raw.modoDescuento;
  const modoDescuento =
    typeof modoRaw === 'string' ? modoRaw.toUpperCase().trim() : modoRaw;

  const monto = coerceMontoDescuento(
    raw.monto ?? raw.valor ?? raw.importe ?? raw.montoDescuento
  );

  return { ...raw, tipoDescuentoId, modoDescuento, monto };
}

function normalizarUpsertDescuentosCursoVerano(input: unknown): unknown {
  if (Array.isArray(input)) {
    return { montos: input.map(normalizarItemDescuentoCurso) };
  }
  if (typeof input !== 'object' || input === null) return input;

  const raw = { ...(input as Record<string, unknown>) };
  if (raw.montos === undefined && raw.descuentos !== undefined) {
    raw.montos = raw.descuentos;
  }

  if (raw.montos === undefined && (raw.tipoDescuentoId || raw.tipoDescuento)) {
    return { montos: [normalizarItemDescuentoCurso(raw)] };
  }

  if (Array.isArray(raw.montos)) {
    raw.montos = raw.montos.map(normalizarItemDescuentoCurso);
  }

  return raw;
}

const montoDescuentoCursoItemSchema = z
  .object({
    tipoDescuentoId: z.string().uuid({ message: 'tipoDescuentoId debe ser un UUID válido' }),
    modoDescuento: ModoDescuentoSchema.default('MONTO'),
    monto: z.coerce.number({ message: 'El monto debe ser un número válido' }),
  })
  .superRefine((data, ctx) => {
    if (Number.isNaN(data.monto)) {
      ctx.addIssue({
        code: 'custom',
        message: 'El monto debe ser un número válido',
        path: ['monto'],
      });
      return;
    }
    if (data.monto < 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'El valor no puede ser negativo',
        path: ['monto'],
      });
      return;
    }
    if (data.modoDescuento === 'MONTO' && data.monto <= 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'El monto debe ser mayor a cero',
        path: ['monto'],
      });
      return;
    }
    if (data.modoDescuento === 'PORCENTAJE' && data.monto > 100) {
      ctx.addIssue({
        code: 'custom',
        message: 'El porcentaje no puede ser mayor a 100',
        path: ['monto'],
      });
    }
  });

function normalizarFechaMovimientoCurso(input: unknown): unknown {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return input;
  const raw = input as Record<string, unknown>;
  if (raw.fecha === undefined && raw.fechaPago !== undefined) {
    return { ...raw, fecha: raw.fechaPago };
  }
  return input;
}

function normalizarClaveGastoCurso(input: unknown): unknown {
  const base = normalizarFechaMovimientoCurso(input);
  if (typeof base !== 'object' || base === null || Array.isArray(base)) return base;
  const raw = base as Record<string, unknown>;
  const clave = raw.clave ?? raw.claveEgreso;
  if (clave === undefined) return base;
  return { ...raw, clave };
}

function normalizarClaveIngresoCurso(input: unknown): unknown {
  const base = normalizarFechaMovimientoCurso(input);
  if (typeof base !== 'object' || base === null || Array.isArray(base)) return base;
  const raw = base as Record<string, unknown>;
  const clave = raw.clave ?? raw.claveIngreso;
  if (clave === undefined) return base;
  return { ...raw, clave };
}

export const ListCursosVeranoQuerySchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
  incluirInactivos: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const CreateCursoVeranoSchema = z.object({
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
  nombre: z
    .string()
    .trim()
    .min(1, { message: 'El nombre es obligatorio' })
    .max(120, { message: 'El nombre no puede exceder 120 caracteres' }),
  precioSemanal: z.coerce
    .number()
    .nonnegative({ message: 'El precio semanal no puede ser negativo' })
    .default(0),
  precioDiario: z.coerce
    .number()
    .nonnegative({ message: 'El precio diario no puede ser negativo' })
    .default(0),
  precioInscripcion: z.coerce
    .number()
    .nonnegative({ message: 'El precio de inscripción no puede ser negativo' })
    .default(0),
  fechaInicio: z.coerce.date().optional(),
  fechaFin: z.coerce.date().optional(),
});

export const UpdateCursoVeranoSchema = z
  .object({
    nombre: z.string().trim().min(1).max(120).optional(),
    precioSemanal: z.coerce.number().nonnegative().optional(),
    precioDiario: z.coerce.number().nonnegative().optional(),
    precioInscripcion: z.coerce.number().nonnegative().optional(),
    fechaInicio: z.coerce.date().optional(),
    fechaFin: z.coerce.date().optional(),
    activo: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Debes enviar al menos un campo para actualizar',
  });

/**
 * Inscribe un participante: o bien un alumno de academia (alumnoId),
 * o bien un externo con sus datos directos (nombre y apellido).
 * El perfil coincide con Alumno (sin grupoId); si hay alumnoId se copian sus datos.
 */
export const CreateInscripcionSchema = z
  .object({
    alumnoId: z.string().uuid({ message: 'alumnoId inválido' }).optional(),
    nombre: z.string().trim().min(1).max(120).optional(),
    apellido: z.string().trim().min(1).max(120).optional(),
    ...perfilInscripcionFields,
    modalidadAsistencia: modalidadAsistencia.default('SEMANAL'),
  })
  .refine((d) => Boolean(d.alumnoId) || (Boolean(d.nombre) && Boolean(d.apellido)), {
    message: 'Indica un alumnoId o bien nombre y apellido del participante.',
  });

/** Copia alumnos de academia (por ids individuales y/o grupo) al curso. */
export const CopiarAlumnosSchema = z
  .object({
    alumnoIds: z.array(z.string().uuid()).optional(),
    alumnos: z
      .array(
        z.object({
          alumnoId: z.string().uuid(),
          modalidadAsistencia: modalidadAsistencia.optional(),
        })
      )
      .optional(),
    grupoId: z.string().uuid({ message: 'grupoId inválido' }).optional(),
    modalidadAsistencia: modalidadAsistencia.default('SEMANAL'),
  })
  .refine(
    (d) =>
      (d.alumnoIds && d.alumnoIds.length > 0) ||
      (d.alumnos && d.alumnos.length > 0) ||
      Boolean(d.grupoId),
    { message: 'Indica alumnos, alumnoIds o un grupoId para copiar.' }
  );

/**
 * Pasa un inscrito de curso de verano a academia:
 * - crea un Alumno con los datos de la inscripción, o
 * - vincula un alumnoId existente.
 */
export const AltaAcademiaDesdeInscripcionSchema = z
  .object({
    /** Grupo de academia destino (obligatorio al crear alumno nuevo). */
    grupoId: z.uuid({ message: 'ID de grupo inválido' }).optional(),
    /** Si se indica, vincula este alumno en lugar de crear uno nuevo. */
    alumnoId: z.uuid({ message: 'alumnoId inválido' }).optional(),
    nombre: z.string().trim().min(1).max(120).optional(),
    apellido: z.string().trim().min(1).max(120).optional(),
    ...perfilInscripcionFields,
    /** Actualiza notas de pago CV sin alumnoId para vincularlas al alumno. Default true. */
    vincularNotas: z.boolean().optional().default(true),
  })
  .refine((d) => Boolean(d.alumnoId) || Boolean(d.grupoId), {
    message: 'Indica grupoId para crear el alumno, o alumnoId para vincular uno existente.',
  });

export type AltaAcademiaDesdeInscripcionInput = z.infer<typeof AltaAcademiaDesdeInscripcionSchema>;

export const UpdateInscripcionSchema = z
  .object({
    nombre: z.string().trim().min(1).max(120).optional(),
    apellido: z.string().trim().min(1).max(120).optional(),
    ...perfilInscripcionFields,
    modalidadAsistencia: modalidadAsistencia.optional(),
    estatusPago: estatusPago.optional(),
    kitBienvenidaEntregado: z.boolean().optional(),
    activo: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Debes enviar al menos un campo para actualizar',
  });

export const ListInscripcionesQuerySchema = z.object({
  incluirInactivos: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  modalidadAsistencia: modalidadAsistencia.optional(),
  q: z.string().trim().min(1).optional(),
  estatusPago: estatusPago.optional(),
  kitBienvenidaEntregado: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
});

export const BuscarAlumnosAcademiaQuerySchema = z.object({
  q: z.string().trim().min(1, { message: 'Escribe al menos un carácter para buscar' }),
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
  grupoId: z.string().uuid({ message: 'grupoId inválido' }).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  excluirInscritos: z
    .enum(['true', 'false'])
    .optional()
    .default('true')
    .transform((v) => v === 'true'),
});

/** Registra un ingreso del curso (cuota u otro). Por defecto usa la clave CUV. */
export const CreateIngresoCursoSchema = z.preprocess(
  normalizarClaveIngresoCurso,
  z.object({
    monto: z.coerce.number().positive().optional(),
    fecha: z.coerce.date({ message: 'fecha inválida (use YYYY-MM-DD o YYYY-MM-DDTHH:mm:ss)' }),
    inscripcionId: z.string().uuid({ message: 'inscripcionId inválido' }).optional(),
    clave: z.string().trim().min(1).max(10).optional(),
    concepto: z.string().trim().max(255).optional(),
    nombre: z.string().trim().max(120).optional(),
    responsable: z.string().trim().max(120).optional(),
    recibo: z.string().trim().max(120).optional(),
    metodoPago: metodoPago.optional(),
  })
);

/** Registra un gasto del curso. La clave de egreso es obligatoria. */
export const CreateGastoCursoSchema = z.preprocess(
  normalizarClaveGastoCurso,
  z.object({
    monto: z.coerce.number().positive({ message: 'El monto debe ser mayor a cero' }),
    fecha: z.coerce.date({ message: 'fecha inválida (use YYYY-MM-DD o YYYY-MM-DDTHH:mm:ss)' }),
    clave: z.string().trim().min(1, { message: 'La clave de egreso es obligatoria' }).max(10),
    concepto: z.string().trim().max(255).optional(),
    nombre: z.string().trim().max(120).optional(),
    responsable: z.string().trim().max(120).optional(),
    recibo: z.string().trim().max(120).optional(),
    metodoPago: metodoPago.optional(),
    /** Detalle para la nota (p. ej. semana pagada en nómina coaches). */
    conceptoDetalle: z.string().trim().max(500).optional(),
  })
);

export const MovimientosCursoQuerySchema = z
  .object({
    tipo: z.string().trim().optional(),
    flujo: z.enum(['ingreso', 'egreso']).optional(),
    desde: z.coerce.date().optional(),
    hasta: z.coerce.date().optional(),
    semana: z
      .string()
      .regex(/^\d{4}-W\d{2}$/i, 'semana debe ser YYYY-Www')
      .optional(),
    clave: z.string().trim().max(10).optional(),
    metodoPago: metodoPago.optional(),
    inscripcionId: z.string().uuid().optional(),
    q: z.string().trim().min(1).optional(),
  })
  .transform((query) => {
    let tipo: 'INGRESO' | 'EGRESO' | undefined;
    const raw = query.tipo?.toUpperCase();
    if (raw === 'INGRESO' || raw === 'IN') tipo = 'INGRESO';
    else if (raw === 'EGRESO' || raw === 'GASTO' || raw === 'OUT') tipo = 'EGRESO';
    else if (query.flujo === 'ingreso') tipo = 'INGRESO';
    else if (query.flujo === 'egreso') tipo = 'EGRESO';

    return { ...query, tipo };
  });

export const ListPagosCursoQuerySchema = z.object({
  inscripcionId: z.string().uuid().optional(),
  concepto: conceptoPagoCurso.optional(),
  semana: z
    .string()
    .regex(/^\d{4}-W\d{2}$/i, 'semana debe ser YYYY-Www')
    .optional(),
  desde: z.coerce.date().optional(),
  hasta: z.coerce.date().optional(),
  q: z.string().trim().min(1).optional(),
});

export const CreatePagoCursoSchema = z.preprocess(
  (input) => {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) return input;
    const raw = input as Record<string, unknown>;
    const soloDescuento = raw.soloDescuento === true || raw.esDescuento === true;
    return { ...raw, soloDescuento };
  },
  z
    .object({
      inscripcionId: z.string().uuid({ message: 'inscripcionId inválido' }),
      concepto: conceptoPagoCurso,
      monto: z.coerce.number().nonnegative().optional(),
      cantidad: z.coerce.number().int().positive().optional(),
      semana: z
        .string()
        .regex(/^\d{4}-W\d{2}$/i, 'semana debe ser YYYY-Www')
        .optional(),
      fechaInicio: z.coerce.date().optional(),
      fecha: z.coerce.date().optional(),
      metodoPago: metodoPago.optional(),
      tipoDescuentoId: z.string().uuid().optional(),
      montoDescuento: z.coerce.number().nonnegative().optional(),
      motivoDescuento: z.string().trim().max(255).optional(),
      clave: z.string().trim().max(10).optional(),
      conceptoMovimiento: z.string().trim().max(255).optional(),
      /** Continúa un cobro parcial / con descuento ya iniciado. */
      grupoCobroId: z.string().uuid().optional(),
      /** Solo reduce adeudo; no cobra efectivo ni movimiento financiero. */
      soloDescuento: z.boolean().optional().default(false),
    })
    .superRefine((data, ctx) => {
      if (data.grupoCobroId && data.soloDescuento) {
        ctx.addIssue({
          code: 'custom',
          message: 'No combines grupoCobroId con soloDescuento',
          path: ['grupoCobroId'],
        });
      }
      if (data.grupoCobroId && data.monto === undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'Con grupoCobroId debes enviar el monto del abono',
          path: ['monto'],
        });
      }
      if (
        data.soloDescuento &&
        !data.tipoDescuentoId &&
        (data.montoDescuento === undefined || data.montoDescuento <= 0)
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'soloDescuento requiere tipoDescuentoId o montoDescuento mayor a cero',
          path: ['soloDescuento'],
        });
      }
      if (data.soloDescuento && data.monto !== undefined && data.monto > 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'Con soloDescuento no debe enviarse monto de cobro en efectivo',
          path: ['monto'],
        });
      }
    })
);

export const AdeudosInscripcionQuerySchema = z.object({
  semana: z
    .string()
    .regex(/^\d{4}-W\d{2}$/i, 'semana debe ser YYYY-Www')
    .optional(),
  fecha: z.coerce.date().optional(),
  concepto: conceptoPagoCurso.optional(),
  tipoDescuentoId: z.string().uuid().optional(),
  montoDescuento: z.coerce.number().nonnegative().optional(),
  monto: z.coerce.number().positive().optional(),
  soloDescuento: z.coerce.boolean().optional().default(false),
});

export const EstadoResultadosCursoVeranoQuerySchema = z.object({
  sedeId: z.string().uuid().optional(),
  cursoVeranoId: z.string().uuid().optional(),
  semana: z
    .string()
    .regex(/^\d{4}-W\d{2}$/i, 'semana debe ser YYYY-Www')
    .optional(),
});

export const ResumenFinancieroCursoQuerySchema = z.object({
  sedeId: z.string().uuid().optional(),
  cursoVeranoId: z.string().uuid().optional(),
  semana: z
    .string()
    .regex(/^\d{4}-W\d{2}$/i, 'semana debe ser YYYY-Www')
    .optional(),
  desde: z.coerce.date().optional(),
  hasta: z.coerce.date().optional(),
});

export const CreateInputCursoVeranoSchema = z.object({
  descripcion: z.string().trim().min(1).max(255),
  valor: z.coerce.number().nonnegative().default(0),
  tipoValor: tipoValor.default('MONETARIO'),
});

export const UpdateInputCursoVeranoSchema = CreateInputCursoVeranoSchema.partial()
  .extend({ activo: z.boolean().optional() })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Debes enviar al menos un campo para actualizar',
  });

export const CreateOutputCursoVeranoSchema = CreateInputCursoVeranoSchema;
export const UpdateOutputCursoVeranoSchema = UpdateInputCursoVeranoSchema;

export const UpsertDescuentosCursoVeranoSchema = z.preprocess(
  normalizarUpsertDescuentosCursoVerano,
  z.object({
    montos: z
      .array(montoDescuentoCursoItemSchema)
      .min(1, { message: 'Debes enviar al menos un monto de descuento' })
      .refine(
        (items) => new Set(items.map((i) => i.tipoDescuentoId)).size === items.length,
        { message: 'No puede haber tipos de descuento duplicados en montos' }
      ),
  })
);

export const DeudoresCursoVeranoQuerySchema = z.object({
  sedeId: z.string().uuid(),
  cursoVeranoId: z.string().uuid().optional(),
  mesHasta: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'mesHasta debe ser YYYY-MM')
    .optional(),
  meses: z.coerce.number().int().min(1).max(6).optional(),
});

export type ListCursosVeranoQuery = z.infer<typeof ListCursosVeranoQuerySchema>;
export type CreateCursoVeranoInput = z.infer<typeof CreateCursoVeranoSchema>;
export type UpdateCursoVeranoInput = z.infer<typeof UpdateCursoVeranoSchema>;
export type CreateInscripcionInput = z.infer<typeof CreateInscripcionSchema>;
export type CopiarAlumnosInput = z.infer<typeof CopiarAlumnosSchema>;
export type UpdateInscripcionInput = z.infer<typeof UpdateInscripcionSchema>;
export type CreateIngresoCursoInput = z.infer<typeof CreateIngresoCursoSchema>;
export type CreateGastoCursoInput = z.infer<typeof CreateGastoCursoSchema>;
export type MovimientosCursoQuery = z.infer<typeof MovimientosCursoQuerySchema>;
export type ListInscripcionesQuery = z.infer<typeof ListInscripcionesQuerySchema>;
export type BuscarAlumnosAcademiaQuery = z.infer<typeof BuscarAlumnosAcademiaQuerySchema>;
export type ListPagosCursoQuery = z.infer<typeof ListPagosCursoQuerySchema>;
export type CreatePagoCursoInput = z.infer<typeof CreatePagoCursoSchema>;
export type AdeudosInscripcionQuery = z.infer<typeof AdeudosInscripcionQuerySchema>;
export type EstadoResultadosCursoVeranoQuery = z.infer<typeof EstadoResultadosCursoVeranoQuerySchema>;
export type ResumenFinancieroCursoQuery = z.infer<typeof ResumenFinancieroCursoQuerySchema>;
export type DeudoresCursoVeranoQuery = z.infer<typeof DeudoresCursoVeranoQuerySchema>;
export type CreateInputCursoVeranoInput = z.infer<typeof CreateInputCursoVeranoSchema>;
export type UpdateInputCursoVeranoInput = z.infer<typeof UpdateInputCursoVeranoSchema>;
export type CreateOutputCursoVeranoInput = z.infer<typeof CreateOutputCursoVeranoSchema>;
export type UpdateOutputCursoVeranoInput = z.infer<typeof UpdateOutputCursoVeranoSchema>;
export type UpsertDescuentosCursoVeranoInput = z.infer<typeof UpsertDescuentosCursoVeranoSchema>;
