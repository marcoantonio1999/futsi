/**
 * Promoción automática de jugador de prueba → inscrito tras pagos frecuentes.
 */

import db from '../config/database.js';
import { asegurarDeudaLigaLocalAlumno } from './deuda-liga-local.service.js';

/** Cantidad de pagos con monto > 0 para dejar de ser “prueba”. */
export const PAGOS_PARA_PROMOVER_PRUEBA = 2;

/**
 * Si el alumno es de prueba y ya tiene pagos frecuentes, lo marca como inscrito.
 * @returns true si se promovió en esta llamada.
 */
export async function promoverAlumnoPruebaSiPagosFrecuentes(
  alumnoId: string
): Promise<boolean> {
  if (!alumnoId?.trim()) return false;

  const alumno = await db.alumno.findUnique({
    where: { id: alumnoId },
    select: { id: true, esPrueba: true },
  });
  if (!alumno?.esPrueba) return false;

  const pagos = await db.pago.count({
    where: {
      alumnoId,
      monto: { gt: 0 },
    },
  });
  if (pagos < PAGOS_PARA_PROMOVER_PRUEBA) return false;

  await db.alumno.update({
    where: { id: alumnoId },
    data: {
      esPrueba: false,
      estatusInscripcion: 'INSCRITO',
    },
  });

  // Quien registró el último pago sirve como auditor de la deuda automática.
  const ultimoPago = await db.pago.findFirst({
    where: { alumnoId, monto: { gt: 0 } },
    orderBy: { fechaPago: 'desc' },
    select: { registradoPor: true },
  });
  if (ultimoPago?.registradoPor) {
    await asegurarDeudaLigaLocalAlumno(alumnoId, ultimoPago.registradoPor);
  }

  return true;
}
