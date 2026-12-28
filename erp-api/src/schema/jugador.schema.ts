import { z } from 'zod';
import {
  EstatusInscripcion,
  EstatusMatricula,
  TipoJustificacionAlumno,
  TipoMiembro,
} from '@prisma/client';

const estatusEnum = z.enum(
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

const CreateJugadorBaseSchema = z.object({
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
  estatusPago: estatusEnum.optional(),
  estatusInscripcion: estatusInscripcionEnum.optional(),
  justificacion: tipoJustificacionEnum.optional(),
  /** true = clase muestra / prueba; false = ya inscrito. */
  esPrueba: z.boolean().optional(),
  /** true = Liga Local perdonada (no genera ni exige deuda). */
  ligaLocalPerdonada: z.boolean().optional(),
});

export const CreateJugadorSchema = CreateJugadorBaseSchema.superRefine((data, ctx) => {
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

export const UpdateJugadorSchema = CreateJugadorBaseSchema.partial();

/** Clase muestra: el tutor y su teléfono no son obligatorios. */
export const CreateJugadorPruebaSchema = CreateJugadorBaseSchema.extend({
  padreTutor: optionalText,
  telefono: optionalText,
  esPrueba: z.literal(true).optional(),
});

export type CreateJugadorBody = z.infer<typeof CreateJugadorBaseSchema>;
export type CreateJugadorPruebaBody = z.infer<typeof CreateJugadorPruebaSchema>;
export type UpdateJugadorBody = z.infer<typeof UpdateJugadorSchema>;

export const SetJugadorActivoSchema = z.object({
  activo: z.boolean({ error: 'activo debe ser true o false' }),
  /** Obligatorio al desactivar; opcional al activar. */
  comentarios: z
    .string()
    .trim()
    .max(1000, { message: 'Los comentarios no pueden superar 1000 caracteres' })
    .optional(),
});

export const ListJugadoresQuerySchema = z.object({
  grupoId: z.uuid({ message: 'ID de grupo inválido' }).optional(),
  sedeId: z.uuid({ message: 'ID de sede inválido' }).optional(),
  activo: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
});
