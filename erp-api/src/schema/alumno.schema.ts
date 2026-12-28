import { z } from 'zod';
import {
  EstatusInscripcion,
  EstatusMatricula,
  TipoJustificacionAlumno,
  TipoMiembro,
} from '@prisma/client';

const estatusMatriculaEnum = z.enum(
  Object.values(EstatusMatricula) as [EstatusMatricula, ...EstatusMatricula[]]
);

const tipoMiembroEnum = z.enum(
  Object.values(TipoMiembro) as [TipoMiembro, ...TipoMiembro[]]
);

const estatusInscripcionEnum = z.enum(
  Object.values(EstatusInscripcion) as [EstatusInscripcion, ...EstatusInscripcion[]]
);

const tipoJustificacionEnum = z.enum(
  Object.values(TipoJustificacionAlumno) as [
    TipoJustificacionAlumno,
    ...TipoJustificacionAlumno[],
  ]
);

const optionalText = z.string().trim().optional();
const optionalEmail = z
  .union([z.literal(''), z.string().trim().email({ message: 'Correo inválido' })])
  .optional();

export const ListDuplicadosAlumnoQuerySchema = z.object({
  sedeId: z.string().uuid().optional(),
});

export const PreviewFusionAlumnoSchema = z.object({
  alumnoIdA: z.string().uuid(),
  alumnoIdB: z.string().uuid(),
});

export const MigrarFusionAlumnoSchema = z.object({
  alumnoIdA: z.string().uuid(),
  alumnoIdB: z.string().uuid(),
  claveAutorizacion: z.string().trim().min(8, {
    message: 'La clave de autorización debe tener al menos 8 caracteres.',
  }),
});

const CreateAlumnoBaseSchema = z.object({
  numero: z.coerce
    .number()
    .int()
    .positive({ message: 'El número de lista debe ser positivo' })
    .optional(),
  nombre: z.string().min(1, { message: 'El nombre es obligatorio' }),
  apellido: z.string().min(1, { message: 'El apellido es obligatorio' }),
  fechaNac: z.coerce.date({ message: 'Fecha de nacimiento inválida' }).optional(),
  tipoMiembro: tipoMiembroEnum.optional(),
  padreTutor: optionalText,
  padreTutorEmail: optionalEmail,
  padreTutor2: optionalText,
  padreTutor2Telefono: optionalText,
  padreTutor2Email: optionalEmail,
  /** Teléfono del padre o tutor 1. */
  telefono: optionalText,
  clasificacionEP: optionalText,
  fotoUrl: optionalText,
  grupoId: z.uuid({ message: 'ID de grupo inválido' }),
  estatusPago: estatusMatriculaEnum.optional(),
  estatusInscripcion: estatusInscripcionEnum.optional(),
  justificacion: tipoJustificacionEnum.optional(),
  /** true = clase muestra / prueba; false = ya inscrito. */
  esPrueba: z.boolean().optional(),
  /** true = Liga Local perdonada (no genera ni exige deuda). */
  ligaLocalPerdonada: z.boolean().optional(),
});

export const CreateAlumnoSchema = CreateAlumnoBaseSchema.superRefine((data, ctx) => {
  if (data.esPrueba === true) return;
  if (!data.padreTutor?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['padreTutor'],
      message: 'El tutor es obligatorio',
    });
  }
  if (!data.telefono?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['telefono'],
      message: 'El teléfono del tutor es obligatorio',
    });
  }
});

export const UpdateAlumnoSchema = CreateAlumnoBaseSchema.partial();

/** Clase muestra: el tutor y su teléfono no son obligatorios. */
export const CreateAlumnoPruebaSchema = CreateAlumnoBaseSchema.extend({
  padreTutor: optionalText,
  telefono: optionalText,
  esPrueba: z.literal(true).optional(),
});

export type CreateAlumnoBody = z.infer<typeof CreateAlumnoBaseSchema>;
export type UpdateAlumnoBody = z.infer<typeof UpdateAlumnoSchema>;

export const SetAlumnoActivoSchema = z.object({
  activo: z.boolean({ error: 'activo debe ser true o false' }),
  /** Obligatorio al desactivar; opcional al activar. */
  comentarios: z
    .string()
    .trim()
    .max(1000, { message: 'Los comentarios no pueden superar 1000 caracteres' })
    .optional(),
});

export const ListAlumnosQuerySchema = z.object({
  grupoId: z.uuid({ message: 'ID de grupo inválido' }).optional(),
  sedeId: z.uuid({ message: 'ID de sede inválido' }).optional(),
  activo: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
});
