/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Sede, User } from '../types';

/** Entrenadores, coordinadores y cajeros operan únicamente en su sede asignada. */
export function isSedeLocked(user: User): boolean {
  return (
    user.rol === 'entrenador' ||
    user.rol === 'coordinador' ||
    user.rol === 'cajero'
  );
}

/** Entrenadores, coordinadores y administradores pueden pasar lista. */
export function canTakeAttendance(user: User): boolean {
  return (
    user.rol === 'entrenador' ||
    user.rol === 'coordinador' ||
    user.rol === 'administrador'
  );
}

export function filterSedesForUser(user: User, sedes: Sede[]): Sede[] {
  if (!isSedeLocked(user)) return sedes;
  if (!user.sedeId) return [];
  return sedes.filter((s) => s.id === user.sedeId);
}

/** Sedes operativas en módulos de cobro (solo activas en catálogo). */
export function filterSedesActivas(sedes: Sede[]): Sede[] {
  return sedes.filter((s) => s.activo !== false);
}

/**
 * Sedes que el usuario puede operar: solo activas.
 * Quien tiene sede fija ve únicamente la suya si está activa. No se sustituye por otra sede.
 */
export function sedesOperativasForUser(user: User, sedes: Sede[]): Sede[] {
  return filterSedesForUser(user, filterSedesActivas(sedes));
}

export function resolveInitialSedeId(user: User, sedes: Sede[]): string {
  if (user.sedeId && sedes.some((s) => s.id === user.sedeId)) {
    return user.sedeId;
  }
  if (isSedeLocked(user)) return '';
  return sedes[0]?.id || '';
}

/** Solo el administrador puede desbloquear registros de asistencia cerrados. */
export function canUnlockAttendance(user: User): boolean {
  return user.rol === 'administrador';
}

/** Libro de ingresos unificado: coordinador y administrador. */
export function canViewLibroIngresos(user: User): boolean {
  return user.rol === 'coordinador' || user.rol === 'administrador';
}

/** Justificar adeudo mensual de alumno. */
export function canJustificarAdeudoAlumno(user: User): boolean {
  return (
    user.rol === 'coordinador' ||
    user.rol === 'administrador' ||
    user.rol === 'gerente_zona'
  );
}

/** Autorizar descuentos de caja pendientes (pagos por verificar). */
export function canAutorizarDescuentoCobro(user: User): boolean {
  return user.rol === 'coordinador' || user.rol === 'administrador';
}
