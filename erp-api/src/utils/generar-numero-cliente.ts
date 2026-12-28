import { randomInt } from 'node:crypto';
import db from '../config/database.js';
import { httpError } from './httpError.js';

/** Número de cliente: 8 dígitos (10_000_000 – 99_999_999). */
export function generarNumeroClienteCandidato(): string {
  return String(randomInt(10_000_000, 100_000_000));
}

/**
 * Genera un número de cliente único en Alumno e InscripcionCursoVerano
 * (mismo identificador de cliente en ambos dominios).
 */
export async function generarNumeroClienteUnico(intentos = 25): Promise<string> {
  for (let i = 0; i < intentos; i++) {
    const candidato = generarNumeroClienteCandidato();
    const [enAlumno, enInscripcion] = await Promise.all([
      db.alumno.findUnique({ where: { numeroCliente: candidato }, select: { id: true } }),
      db.inscripcionCursoVerano.findUnique({
        where: { numeroCliente: candidato },
        select: { id: true },
      }),
    ]);
    if (!enAlumno && !enInscripcion) return candidato;
  }
  throw httpError('No se pudo generar un número de cliente único. Intenta de nuevo.', 500);
}
