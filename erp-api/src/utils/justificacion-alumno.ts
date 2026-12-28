import type { TipoJustificacionAlumno } from '@prisma/client';
import db from '../config/database.js';
import { isoMes } from './adeudos-alumno.js';

export type JustificacionAlumnoTipo = TipoJustificacionAlumno;

/** Resetea a NO_APLICA si la justificación quedó de un mes anterior. */
export async function asegurarJustificacionVigente(alumnoId: string): Promise<{
  justificacion: JustificacionAlumnoTipo;
  justificacionVigenteMes: string | null;
  reseteada: boolean;
}> {
  const mesActual = isoMes(new Date());
  const alumno = await db.alumno.findUnique({
    where: { id: alumnoId },
    select: { justificacion: true, justificacionVigenteMes: true },
  });

  if (!alumno) {
    return { justificacion: 'NO_APLICA', justificacionVigenteMes: null, reseteada: false };
  }

  const esMensual =
    alumno.justificacion === 'PERMISO' || alumno.justificacion === 'LESION';
  if (
    esMensual &&
    alumno.justificacionVigenteMes != null &&
    alumno.justificacionVigenteMes !== mesActual
  ) {
    await db.alumno.update({
      where: { id: alumnoId },
      data: { justificacion: 'NO_APLICA', justificacionVigenteMes: null },
    });
    return { justificacion: 'NO_APLICA', justificacionVigenteMes: null, reseteada: true };
  }

  // Sin mes vigente y distinta de NO_APLICA: también reset (dato legado/incompleto).
  // Ingreso tardío se conserva en el jugador.
  if (esMensual && !alumno.justificacionVigenteMes) {
    await db.alumno.update({
      where: { id: alumnoId },
      data: { justificacion: 'NO_APLICA', justificacionVigenteMes: null },
    });
    return { justificacion: 'NO_APLICA', justificacionVigenteMes: null, reseteada: true };
  }

  return {
    justificacion: alumno.justificacion,
    justificacionVigenteMes: alumno.justificacionVigenteMes,
    reseteada: false,
  };
}

/** Reseteo en lote al listar alumnos (evita N+1 con updateMany). */
export async function resetJustificacionesVencidas(alumnoIds?: string[]): Promise<number> {
  const mesActual = isoMes(new Date());
  const result = await db.alumno.updateMany({
    where: {
      justificacion: { in: ['PERMISO', 'LESION'] },
      OR: [
        { justificacionVigenteMes: null },
        { justificacionVigenteMes: { not: mesActual } },
      ],
      ...(alumnoIds && alumnoIds.length > 0 ? { id: { in: alumnoIds } } : {}),
    },
    data: {
      justificacion: 'NO_APLICA',
      justificacionVigenteMes: null,
    },
  });
  return result.count;
}
