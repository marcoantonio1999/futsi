import { z } from 'zod';
import { estadosAsistenciaFrontend } from '../utils/asistencia-estado.js';

export const ListAsistenciaQuerySchema = z.object({
  grupoId: z.string().min(1, { message: 'ID de grupo inválido' }),
  fecha: z.coerce.date({ message: 'Fecha inválida (use YYYY-MM-DD)' }),
});

export const HistorialAsistenciaQuerySchema = z.object({
  grupoId: z.string().min(1, { message: 'ID de grupo inválido' }),
  mes: z.string().regex(/^\d{4}-\d{2}$/, { message: 'Mes inválido (use YYYY-MM)' }),
});

export const JugadorAsistenciaSchema = z.object({
  jugadorId: z.string().min(1, { message: 'ID de jugador inválido' }),
  estado: z.enum(estadosAsistenciaFrontend, {
    message: 'Estado inválido (presente o falta)',
  }),
});

/** Body del frontend: grupoId, fecha, creadoPor, jugadores[], bloqueado */
export const PostAsistenciaSchema = z.object({
  grupoId: z.string().min(1, { message: 'ID de grupo inválido' }),
  fecha: z.coerce.date({ message: 'Fecha inválida (use YYYY-MM-DD)' }),
  creadoPor: z.string().min(1).optional(),
  jugadores: z
    .array(JugadorAsistenciaSchema)
    .min(1, { message: 'Debes enviar al menos un jugador' }),
  bloqueado: z.boolean().default(false),
});

/** Formato legacy (API interna) */
export const CreateAsistenciaSchema = z.object({
  grupoId: z.string().min(1, { message: 'ID de grupo inválido' }),
  fecha: z.coerce.date({ message: 'Fecha inválida' }),
  registros: z
    .array(
      z.object({
        alumnoId: z.string().min(1, { message: 'ID de jugador inválido' }),
        asistio: z.boolean({ error: 'El estatus de asistencia es obligatorio' }),
      })
    )
    .min(1, { message: 'Debes enviar al menos un registro de asistencia' }),
  bloqueado: z.boolean().optional(),
});

export { estadoToAsistio, asistioToEstado } from '../utils/asistencia-estado.js';

export const UpdateRegistroAsistenciaSchema = z.object({
  asistio: z.boolean({ error: 'El estatus de asistencia es obligatorio' }),
});

export const UpdateBloqueoAsistenciaSchema = z.object({
  bloqueado: z.preprocess((v) => {
    if (v === 'true' || v === 1 || v === '1') return true;
    if (v === 'false' || v === 0 || v === '0') return false;
    return v;
  }, z.boolean({ error: 'El estado de bloqueo es obligatorio' })),
});
