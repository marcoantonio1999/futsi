import { z } from 'zod';

export const CrearComentarioSchema = z.object({
  claseId: z.string().uuid({ message: 'claseId debe ser un UUID válido' }),
  texto: z
    .string()
    .trim()
    .min(1, { message: 'El comentario no puede estar vacío' })
    .max(1000, { message: 'El comentario no puede exceder 1000 caracteres' }),
});

export const ActualizarComentarioSchema = z.object({
  texto: z
    .string()
    .trim()
    .min(1, { message: 'El comentario no puede estar vacío' })
    .max(1000, { message: 'El comentario no puede exceder 1000 caracteres' }),
});

export type CrearComentarioInput = z.infer<typeof CrearComentarioSchema>;
export type ActualizarComentarioInput = z.infer<typeof ActualizarComentarioSchema>;
