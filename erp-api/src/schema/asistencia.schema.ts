import { z } from 'zod';

// Esquema para validar el pase de lista de una clase
export const GuardarAsistenciaSchema = z.object({
  claseId: z.string().uuid({ message: "ID de clase inválido (Debe ser UUID)" }),
  asistencias: z.array(
    z.object({
      alumnoId: z.string().uuid({ message: "ID de alumno inválido" }),
      asistio: z.boolean({ error: "El estatus de asistencia es obligatorio" })
    })
  ).min(1, { message: "Debes enviar al menos la asistencia de un alumno" })
});