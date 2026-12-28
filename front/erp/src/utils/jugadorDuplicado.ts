/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Detección de jugadores ya existentes (activos o inactivos) al dar de alta.
 */

import { ApiService } from '../api';
import type { Jugador } from '../types';

/** Normaliza nombre para comparar (sin acentos, minúsculas, espacios colapsados). */
export function normalizarNombrePersona(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ');
}

export function nombreCompletoJugador(j: Pick<Jugador, 'nombre' | 'apellido'>): string {
  const n = (j.nombre || '').trim();
  const a = (j.apellido || '').trim();
  if (a && n.toLowerCase().endsWith(a.toLowerCase())) return n;
  return [n, a].filter(Boolean).join(' ').trim();
}

/** Nombre de pila. `mapApiJugador` deja el nombre completo en `nombre`. */
export function nombreDePilaJugador(j: Pick<Jugador, 'nombre' | 'apellido'>): string {
  const n = (j.nombre || '').trim();
  const a = (j.apellido || '').trim();
  if (!a) return n;
  const nl = n.toLowerCase();
  const al = a.toLowerCase();
  if (nl === al) return '';
  if (nl.endsWith(` ${al}`)) return n.slice(0, n.length - a.length).trim();
  return n;
}

export function mensajeJugadorYaExiste(j: Pick<Jugador, 'nombre' | 'apellido' | 'activo'>): string {
  const nombre = nombreCompletoJugador(j) || 'Este jugador';
  if (j.activo === false) {
    return `${nombre} ya existe en la base de datos, pero está de baja. Búscalo en Pagos, edítalo y actívalo desde Catálogos.`;
  }
  return `${nombre} ya existe en la base de datos. Búscalo en Pagos en lugar de registrarlo de nuevo.`;
}

/** Jugador de la sede cuyo nombre y apellido coinciden exactamente con lo escrito. */
export function jugadorCoincidente(
  lista: Jugador[],
  nombre: string,
  apellido: string
): Jugador | null {
  const n = nombre.trim();
  const a = apellido.trim();
  if (n.length < 2 || !a) return null;
  const objetivo = normalizarNombrePersona(`${n} ${a}`);
  return (
    lista.find((j) => normalizarNombrePersona(nombreCompletoJugador(j)) === objetivo) ?? null
  );
}

/** Jugadores cuyo nombre o apellido contiene el texto, para el autocompletado. */
export function sugerenciasJugador(lista: Jugador[], query: string, limite = 12): Jugador[] {
  const q = normalizarNombrePersona(query);
  if (q.length < 1) return [];
  const vistos = new Set<string>();
  const coinciden: Jugador[] = [];
  for (const j of lista) {
    const completo = normalizarNombrePersona(nombreCompletoJugador(j));
    const pila = normalizarNombrePersona(nombreDePilaJugador(j));
    if (!completo.includes(q) && !pila.includes(q)) continue;
    if (vistos.has(j.id)) continue;
    vistos.add(j.id);
    coinciden.push(j);
  }
  coinciden.sort((a, b) => {
    const aEmpieza =
      normalizarNombrePersona(nombreDePilaJugador(a)).startsWith(q) ||
      normalizarNombrePersona(nombreCompletoJugador(a)).startsWith(q);
    const bEmpieza =
      normalizarNombrePersona(nombreDePilaJugador(b)).startsWith(q) ||
      normalizarNombrePersona(nombreCompletoJugador(b)).startsWith(q);
    if (aEmpieza !== bEmpieza) return aEmpieza ? -1 : 1;
    return nombreCompletoJugador(a).localeCompare(nombreCompletoJugador(b), 'es');
  });
  return coinciden.slice(0, limite);
}

/** Apellidos registrados que contienen el texto. */
export function sugerenciasApellido(lista: Jugador[], query: string, limite = 12): string[] {
  const q = normalizarNombrePersona(query);
  if (q.length < 1) return [];
  const unicos = new Map<string, string>();
  for (const j of lista) {
    const ape = (j.apellido || '').trim();
    if (!ape || ape === '—') continue;
    const clave = normalizarNombrePersona(ape);
    if (!clave.includes(q) || unicos.has(clave)) continue;
    unicos.set(clave, ape);
  }
  return [...unicos.values()]
    .sort((a, b) => {
      const aEmpieza = normalizarNombrePersona(a).startsWith(q);
      const bEmpieza = normalizarNombrePersona(b).startsWith(q);
      if (aEmpieza !== bEmpieza) return aEmpieza ? -1 : 1;
      return a.localeCompare(b, 'es');
    })
    .slice(0, limite);
}

/**
 * Busca en la sede un jugador con el mismo nombre (incluye inactivos).
 * `apellido` opcional: si falta, se compara solo el texto completo en `nombre`.
 */
export async function encontrarJugadorPorNombreEnSede(
  sedeId: string,
  nombre: string,
  apellido?: string
): Promise<Jugador | null> {
  if (!sedeId) return null;
  const objetivo = normalizarNombrePersona(
    [nombre, apellido].filter((p) => (p || '').trim()).join(' ')
  );
  if (objetivo.length < 2) return null;

  const lista = await ApiService.getAlumnos({ sedeId }).catch(() => [] as Jugador[]);
  return (
    lista.find((j) => normalizarNombrePersona(nombreCompletoJugador(j)) === objetivo) ?? null
  );
}
