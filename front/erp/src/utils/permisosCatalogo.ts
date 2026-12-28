/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Permisos de catálogo — alineados con backend /constants/permisos.ts
 */

import {
  hasPermiso,
  canVerCursosVeranoCursos,
  canCrearCursoVerano,
  canEditarCursoVerano,
  canVerInscripcionesCursoVerano,
  canGestionarInscripcionesCursoVerano,
} from './permisos';
import type { User } from '../types';

export const PERMISO_SEDES_VER = 'sedes.ver';
export const PERMISO_SEDES_GESTIONAR = 'sedes.gestionar';
export const PERMISO_GRUPOS_VER = 'grupos.ver';
export const PERMISO_GRUPOS_GESTIONAR = 'grupos.gestionar';
export const PERMISO_JUGADORES_VER = 'jugadores.ver';
export const PERMISO_JUGADORES_GESTIONAR = 'jugadores.gestionar';
export const PERMISO_TORNEOS_VER = 'torneos.ver';
export const PERMISO_TORNEOS_GESTIONAR = 'torneos.gestionar';
export const PERMISO_RENTA_CANCHAS_VER = 'renta-canchas.ver';
export const PERMISO_RENTA_CANCHAS_GESTIONAR = 'renta-canchas.gestionar';
export const PERMISO_CLAVES_INGRESO_VER = 'claves-ingreso.ver';
export const PERMISO_CLAVES_INGRESO_GESTIONAR = 'claves-ingreso.gestionar';
export const PERMISO_CLAVES_EGRESO_VER = 'claves-egreso.ver';
export const PERMISO_CLAVES_EGRESO_GESTIONAR = 'claves-egreso.gestionar';
export const PERMISO_DESCUENTOS_VER = 'descuentos.ver';
export const PERMISO_DESCUENTOS_CONFIGURAR = 'descuentos.configurar';
export const PERMISO_HORARIOS_ENTRENAMIENTO_VER = 'horarios-entrenamiento.ver';
export const PERMISO_HORARIOS_ENTRENAMIENTO_GESTIONAR = 'horarios-entrenamiento.gestionar';

export type CatalogoGerenciaTab =
  | 'sedes'
  | 'grupos'
  | 'jugadores'
  | 'jugadores-curso-verano'
  | 'torneos'
  | 'equipos'
  | 'claves'
  | 'descuentos'
  | 'horarios'
  | 'cursos-verano';

export function canVerSedesCatalogo(user: User): boolean {
  return hasPermiso(user, PERMISO_SEDES_VER) || hasPermiso(user, PERMISO_SEDES_GESTIONAR);
}

export function canGestionarSedes(user: User): boolean {
  return hasPermiso(user, PERMISO_SEDES_GESTIONAR);
}

export function canVerGruposCatalogo(user: User): boolean {
  return hasPermiso(user, PERMISO_GRUPOS_VER) || hasPermiso(user, PERMISO_GRUPOS_GESTIONAR);
}

export function canGestionarGrupos(user: User): boolean {
  return hasPermiso(user, PERMISO_GRUPOS_GESTIONAR);
}

export function canVerJugadoresCatalogo(user: User): boolean {
  return (
    hasPermiso(user, PERMISO_JUGADORES_VER) ||
    hasPermiso(user, PERMISO_JUGADORES_GESTIONAR) ||
    hasPermiso(user, 'alumnos.ver') ||
    hasPermiso(user, 'alumnos.gestionar')
  );
}

export function canGestionarJugadores(user: User): boolean {
  return (
    hasPermiso(user, PERMISO_JUGADORES_GESTIONAR) || hasPermiso(user, 'alumnos.gestionar')
  );
}

export function canVerTorneosCatalogo(user: User): boolean {
  return hasPermiso(user, PERMISO_TORNEOS_VER) || hasPermiso(user, PERMISO_TORNEOS_GESTIONAR);
}

export function canGestionarTorneos(user: User): boolean {
  return hasPermiso(user, PERMISO_TORNEOS_GESTIONAR);
}

export function canVerRentaCanchas(user: User): boolean {
  return (
    hasPermiso(user, PERMISO_RENTA_CANCHAS_VER) ||
    hasPermiso(user, PERMISO_RENTA_CANCHAS_GESTIONAR)
  );
}

export function canGestionarRentaCanchas(user: User): boolean {
  return hasPermiso(user, PERMISO_RENTA_CANCHAS_GESTIONAR);
}

/** Crear/editar el catálogo de torneos (no equipos). El cajero solo da de alta equipos. */
export function canCrearEditarTorneoCatalogo(user: User): boolean {
  return canGestionarTorneos(user) && user.rol !== 'cajero';
}

export function canVerClavesCatalogo(user: User): boolean {
  return (
    hasPermiso(user, PERMISO_CLAVES_INGRESO_VER) ||
    hasPermiso(user, PERMISO_CLAVES_INGRESO_GESTIONAR) ||
    hasPermiso(user, PERMISO_CLAVES_EGRESO_VER) ||
    hasPermiso(user, PERMISO_CLAVES_EGRESO_GESTIONAR)
  );
}

export function canGestionarClavesIngreso(user: User): boolean {
  return (
    user.rol === 'administrador' ||
    user.rol === 'coordinador' ||
    hasPermiso(user, PERMISO_CLAVES_INGRESO_GESTIONAR)
  );
}

export function canGestionarClavesEgreso(user: User): boolean {
  return hasPermiso(user, PERMISO_CLAVES_EGRESO_GESTIONAR);
}

export function canVerDescuentosCatalogo(user: User): boolean {
  return (
    hasPermiso(user, PERMISO_DESCUENTOS_VER) || hasPermiso(user, PERMISO_DESCUENTOS_CONFIGURAR)
  );
}

export function canConfigurarDescuentos(user: User): boolean {
  return hasPermiso(user, PERMISO_DESCUENTOS_CONFIGURAR);
}

export function canVerHorariosEntrenamiento(user: User): boolean {
  return (
    hasPermiso(user, PERMISO_HORARIOS_ENTRENAMIENTO_VER) ||
    hasPermiso(user, PERMISO_HORARIOS_ENTRENAMIENTO_GESTIONAR)
  );
}

export function canGestionarHorariosEntrenamiento(user: User): boolean {
  return hasPermiso(user, PERMISO_HORARIOS_ENTRENAMIENTO_GESTIONAR);
}

export function canVerCursosVeranoCatalogo(user: User): boolean {
  return (
    canVerCursosVeranoCursos(user) ||
    canCrearCursoVerano(user) ||
    canEditarCursoVerano(user)
  );
}

export function canVerJugadoresCursoVeranoCatalogo(user: User): boolean {
  return canVerInscripcionesCursoVerano(user) || canGestionarInscripcionesCursoVerano(user);
}

export function canGestionarCursosVeranoCatalogo(user: User): boolean {
  return canCrearCursoVerano(user) || canEditarCursoVerano(user);
}

export function canVerGerenciaCatalogos(user: User): boolean {
  return (
    canVerSedesCatalogo(user) ||
    canVerGruposCatalogo(user) ||
    canVerJugadoresCatalogo(user) ||
    canVerJugadoresCursoVeranoCatalogo(user) ||
    canVerTorneosCatalogo(user) ||
    canVerClavesCatalogo(user) ||
    canVerDescuentosCatalogo(user) ||
    canVerHorariosEntrenamiento(user) ||
    canVerCursosVeranoCatalogo(user)
  );
}

export function catalogoTabsForUser(user: User): CatalogoGerenciaTab[] {
  const tabs: CatalogoGerenciaTab[] = [];
  if (canVerSedesCatalogo(user)) tabs.push('sedes');
  if (canVerGruposCatalogo(user)) tabs.push('grupos');
  if (canVerJugadoresCatalogo(user)) tabs.push('jugadores');
  if (canVerJugadoresCursoVeranoCatalogo(user)) tabs.push('jugadores-curso-verano');
  if (canVerTorneosCatalogo(user)) tabs.push('torneos');
  if (canVerTorneosCatalogo(user)) tabs.push('equipos');
  if (canVerClavesCatalogo(user)) tabs.push('claves');
  if (canVerDescuentosCatalogo(user)) tabs.push('descuentos');
  if (canVerHorariosEntrenamiento(user)) tabs.push('horarios');
  if (canVerCursosVeranoCatalogo(user)) tabs.push('cursos-verano');
  return tabs;
}

export const CATALOGO_TAB_LABELS: Record<CatalogoGerenciaTab, string> = {
  sedes: 'Sedes',
  grupos: 'Grupos',
  jugadores: 'Jugadores',
  'jugadores-curso-verano': 'Jugadores curso verano',
  torneos: 'Torneos',
  equipos: 'Equipos',
  claves: 'Claves',
  descuentos: 'Descuentos',
  horarios: 'Horarios',
  'cursos-verano': 'Cursos de verano',
};
