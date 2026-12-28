import { z } from 'zod';
import { estadosAsistenciaFrontend } from '../utils/asistencia-estado.js';

export const ListChequeoAsistenciaQuerySchema = z.object({
  grupoId: z.string().min(1, { message: 'ID de grupo inválido' }),
  fecha: z.coerce.date({ message: 'Fecha inválida (use YYYY-MM-DD)' }),
});

export const PostChequeoAsistenciaSchema = z.object({
  grupoId: z.string().min(1, { message: 'ID de grupo inválido' }),
  fecha: z.coerce.date({ message: 'Fecha inválida (use YYYY-MM-DD)' }),
  jugadores: z
    .array(
      z.object({
        jugadorId: z.string().min(1),
        estado: z.enum(estadosAsistenciaFrontend, {
          message: 'Estado inválido (presente o falta)',
        }),
      })
    )
    .min(1, { message: 'Debes enviar al menos un jugador' }),
  bloqueado: z.boolean().default(true),
  observaciones: z.string().max(500).optional(),
});

export const ResumenChequeoMensualQuerySchema = z.object({
  mes: z.string().regex(/^\d{4}-\d{2}$/, { message: 'Mes inválido (use YYYY-MM)' }),
  sedeId: z.string().uuid({ message: 'sedeId debe ser un UUID válido' }).optional(),
  grupoId: z.string().min(1).optional(),
});

export type ListChequeoAsistenciaQuery = z.infer<typeof ListChequeoAsistenciaQuerySchema>;
export type PostChequeoAsistenciaInput = z.infer<typeof PostChequeoAsistenciaSchema>;
export type ResumenChequeoMensualQuery = z.infer<typeof ResumenChequeoMensualQuerySchema>;
