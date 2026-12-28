/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { permisosDefectoRol, type ApiRolUsuario } from '../api/adminUsuariosMappers';
import type { User, Role, AppView } from '../types';
import { CV, expandirPermisosImplicitos } from './permisosCursoVerano';

export const PERMISO_USUARIOS_GESTIONAR = 'usuarios.gestionar';
/** POST /admin/usuarios — Swagger: usuarios.agregar */
export const PERMISO_USUARIOS_AGREGAR = 'usuarios.agregar';
/** GET /asistencia/chequeo, GET /asistencia/chequeo/resumen-mensual */
export const PERMISO_ASISTENCIA_CHEQUEO_VER = 'asistencia.chequeo.ver';
/** POST /asistencia/chequeo */
export const PERMISO_ASISTENCIA_CHEQUEO_GESTIONAR = 'asistencia.chequeo.gestionar';
export const PERMISO_ASISTENCIA_REGISTRAR = 'asistencia.registrar';
export const PERMISO_PAGOS_REGISTRAR = 'pagos.registrar';
export const PERMISO_CAJA_VER = 'caja.ver';
export const PERMISO_EGRESOS_REGISTRAR = 'egresos.registrar';
export const PERMISO_EGRESOS_CORPORATIVOS = 'egresos.corporativos';
export const PERMISO_MONTOS_CONFIGURAR = 'montos.configurar';
export const PERMISO_NOMINA_COACHES_VER = 'nomina-coaches.ver';
export const PERMISO_NOMINA_COACHES_CONFIGURAR = 'nomina-coaches.configurar';
export const PERMISO_VENTAS_VER = 'ventas.ver';
export const PERMISO_AUDITORIA_VER = 'auditoria.ver';
export const PERMISO_DESEMPENO_COACHES_VER = 'desempeno-coaches.ver';
export const PERMISO_TEMPORADAS_GESTIONAR = 'temporadas.gestionar';
/** POST /admin/claves/generar y /admin/claves/autorizar-cancelacion */
export const PERMISO_CLAVES_GENERAR = 'claves.generar';
/** POST /pagos/cancelar */
export const PERMISO_PAGOS_CANCELAR = 'pagos.cancelar';
export const PERMISO_PORTAL_CUENTA_VER = 'portal.cuenta.ver';
export const PERMISO_PORTAL_FALTAS_VER = 'portal.faltas.ver';

function rolToApiRol(rol: Role): ApiRolUsuario {
  switch (rol) {
    case 'administrador':
      return 'ADMIN';
    case 'coordinador':
      return 'COORDINADOR';
    case 'cajero':
      return 'CAJERO';
    case 'contador':
      return 'CONTADOR';
    case 'gerente_zona':
      return 'GERENTE_ZONA';
    case 'padre':
      return 'PADRE';
    default:
      return 'ENTRENADOR';
  }
}

/** Permisos efectivos del usuario en sesión (API o por defecto del rol). */
export function permisosEfectivos(user: User): string[] {
  if (user.permisos && user.permisos.length > 0) return user.permisos;
  return permisosDefectoRol(rolToApiRol(user.rol));
}

/**
 * Equivalencias entre los códigos que consulta el frontend (clave) y los
 * códigos reales que devuelve el backend (valores). El backend agrupa varias
 * acciones bajo otros nombres (p. ej. los pagos son "movimientos"), por lo que
 * un permiso se considera concedido si el usuario posee el código solicitado
 * o cualquiera de sus equivalentes.
 */
const PERMISO_ALIASES: Record<string, string[]> = {
  'asistencia.registrar': ['asistencia.gestionar', 'asistencia.ver'],
  'asistencia.chequeo.ver': ['asistencia.chequeo.gestionar'],
  'pagos.registrar': ['movimientos.registrar'],
  'caja.ver': ['movimientos.ver', 'movimientos.registrar'],
  'egresos.registrar': ['movimientos.registrar'],
  'movimientos.registrar': ['pagos.registrar', 'egresos.registrar'],
  'montos.configurar': ['claves-ingreso.montos.configurar', 'claves-ingreso.montos.ver'],
  'nomina-coaches.ver': ['nomina-coaches.configurar'],
  'ventas.ver': ['dashboard.ventas'],
  'auditoria.ver': ['dashboard.auditoria'],
  'alumnos.editar': ['alumnos.gestionar'],
  'alumnos.gestionar': ['alumnos.editar', 'alumnos.ver'],
  'usuarios.agregar': ['usuario.agregar'],
  'pagos.cancelar': ['movimientos.cancelar'],
  'claves.generar': ['admin.claves.generar'],
};

function permisosExpandidos(user: User): Set<string> {
  return expandirPermisosImplicitos(permisosEfectivos(user));
}

export function hasPermiso(user: User, codigo: string): boolean {
  if (user.rol === 'administrador') return true;
  const permisos = permisosExpandidos(user);
  if (permisos.has(codigo)) return true;
  const aliases = PERMISO_ALIASES[codigo];
  if (aliases && aliases.some((a) => permisos.has(a))) return true;
  return false;
}

/** GET/PATCH permisos — listado y edición completa (usuarios.gestionar). */
export function canGestionarUsuarios(user: User): boolean {
  return user.rol === 'administrador' || hasPermiso(user, PERMISO_USUARIOS_GESTIONAR);
}

/** POST /admin/usuarios — crear cuenta (usuarios.agregar o gestionar). */
export function canAgregarUsuarios(user: User): boolean {
  return (
    canGestionarUsuarios(user) ||
    hasPermiso(user, PERMISO_USUARIOS_AGREGAR)
  );
}

/** Solo alta, sin listado ni edición de permisos. */
export function isSoloAgregarUsuarios(user: User): boolean {
  return canAgregarUsuarios(user) && !canGestionarUsuarios(user);
}

export function canVerUsuariosEnGerencia(user: User): boolean {
  return canGestionarUsuarios(user) || isSoloAgregarUsuarios(user);
}

/** Gerencia → lista de revisión (double check). Requiere asistencia.chequeo.ver */
export function canVerListaRevision(user: User): boolean {
  return hasPermiso(user, PERMISO_ASISTENCIA_CHEQUEO_VER);
}

/** Registrar chequeo de asistencia (POST /asistencia/chequeo). */
export function canGestionarListaRevision(user: User): boolean {
  return hasPermiso(user, PERMISO_ASISTENCIA_CHEQUEO_GESTIONAR);
}

/** Sección Pagos (registrar pagos/ingresos o consultar caja). */
export function canVerPagos(user: User): boolean {
  return (
    hasPermiso(user, PERMISO_PAGOS_REGISTRAR) ||
    hasPermiso(user, PERMISO_CAJA_VER) ||
    canAccederPagosCursoVerano(user) ||
    hasPermiso(user, 'renta-canchas.ver') ||
    hasPermiso(user, 'renta-canchas.gestionar')
  );
}

/** Sección Gastos / egresos operativos. */
export function canVerGastos(user: User): boolean {
  return hasPermiso(user, PERMISO_EGRESOS_REGISTRAR) || canAccederEgresosCursoVerano(user);
}

/** Módulo curso de verano dentro de Ingresos. */
export function canAccederPagosCursoVerano(user: User): boolean {
  if (user.rol === 'administrador') return true;
  return (
    hasPermiso(user, CV.CURSOS_VER) &&
    (hasPermiso(user, CV.INSCRIPCIONES_VER) ||
      hasPermiso(user, CV.PAGOS_VER) ||
      hasPermiso(user, CV.PAGOS_REGISTRAR) ||
      hasPermiso(user, CV.MOVIMIENTOS_VER))
  );
}

/** Módulo curso de verano dentro de Egresos. */
export function canAccederEgresosCursoVerano(user: User): boolean {
  if (user.rol === 'administrador') return true;
  return (
    hasPermiso(user, CV.CURSOS_VER) &&
    (hasPermiso(user, CV.GASTOS_GESTIONAR) || hasPermiso(user, CV.MOVIMIENTOS_VER))
  );
}

/** Gerencia → proyección / estado esperado del curso de verano. */
export function canVerEstimacionCursoVerano(user: User): boolean {
  return (
    hasPermiso(user, CV.REPORTES_VER) ||
    hasPermiso(user, CV.INPUTS_VER) ||
    hasPermiso(user, CV.OUTPUTS_VER)
  );
}

export function canVerCursosVeranoCursos(user: User): boolean {
  return hasPermiso(user, CV.CURSOS_VER);
}

export function canCrearCursoVerano(user: User): boolean {
  return hasPermiso(user, CV.CURSOS_CREAR);
}

export function canEditarCursoVerano(user: User): boolean {
  return hasPermiso(user, CV.CURSOS_EDITAR);
}

export function canVerInscripcionesCursoVerano(user: User): boolean {
  return hasPermiso(user, CV.INSCRIPCIONES_VER);
}

export function canGestionarInscripcionesCursoVerano(user: User): boolean {
  return hasPermiso(user, CV.INSCRIPCIONES_GESTIONAR);
}

export function canVerMovimientosCursoVerano(user: User): boolean {
  return hasPermiso(user, CV.MOVIMIENTOS_VER);
}

export function canGestionarGastosCursoVerano(user: User): boolean {
  return hasPermiso(user, CV.GASTOS_GESTIONAR);
}

export function canVerPagosCursoVerano(user: User): boolean {
  return hasPermiso(user, CV.PAGOS_VER);
}

export function canRegistrarPagosCursoVerano(user: User): boolean {
  return hasPermiso(user, CV.PAGOS_REGISTRAR);
}

export function canVerInputsCursoVerano(user: User): boolean {
  return hasPermiso(user, CV.INPUTS_VER);
}

export function canGestionarInputsCursoVerano(user: User): boolean {
  return hasPermiso(user, CV.INPUTS_GESTIONAR);
}

export function canVerOutputsCursoVerano(user: User): boolean {
  return hasPermiso(user, CV.OUTPUTS_VER);
}

export function canGestionarOutputsCursoVerano(user: User): boolean {
  return hasPermiso(user, CV.OUTPUTS_GESTIONAR);
}

export function canVerReportesCursoVerano(user: User): boolean {
  return hasPermiso(user, CV.REPORTES_VER);
}

/** Toma de lista de asistencia. */
export function canVerAsistencia(user: User): boolean {
  return hasPermiso(user, PERMISO_ASISTENCIA_REGISTRAR);
}

/** Gerencia → Ventas (estimación de ventas / estados de resultados). */
export function canVerVentas(user: User): boolean {
  return hasPermiso(user, PERMISO_VENTAS_VER);
}

/** Gerencia → Auditoría. */
export function canVerAuditoria(user: User): boolean {
  return hasPermiso(user, PERMISO_AUDITORIA_VER);
}

/** Gerencia → Desempeño de coaches. */
export function canVerDesempenoCoaches(user: User): boolean {
  return hasPermiso(user, PERMISO_DESEMPENO_COACHES_VER);
}

/** Crear / editar temporadas académicas (fechas inicio-fin). */
export function canGestionarTemporadas(user: User): boolean {
  return hasPermiso(user, PERMISO_TEMPORADAS_GESTIONAR);
}

/** Gerencia → Temporadas academia (módulo de configuración). */
export function canVerTemporadasAcademia(user: User): boolean {
  return canGestionarTemporadas(user);
}

/** Gerencia → Corporativo (egresos corporativos). */
export function canVerCorporativo(user: User): boolean {
  return hasPermiso(user, PERMISO_EGRESOS_CORPORATIVOS);
}

/** Gerencia → Montos predefinidos. */
export function canVerMontos(user: User): boolean {
  return hasPermiso(user, PERMISO_MONTOS_CONFIGURAR);
}

/** Gerencia → Nómina individual por coach. */
export function canVerNominaCoaches(user: User): boolean {
  return hasPermiso(user, PERMISO_NOMINA_COACHES_CONFIGURAR);
}

/** Gerencia → generar y autorizar claves para cancelar pagos. */
export function canGenerarClavesCancelacion(user: User): boolean {
  return hasPermiso(user, PERMISO_CLAVES_GENERAR);
}

/** Cancelar pagos o egresos (requiere clave de gerencia). */
export function canCancelarPagos(user: User): boolean {
  if (user.rol === 'administrador') return true;
  // Quien registra o consulta caja puede iniciar la cancelación; la clave autoriza el efecto.
  return (
    hasPermiso(user, PERMISO_PAGOS_CANCELAR) ||
    hasPermiso(user, PERMISO_PAGOS_REGISTRAR) ||
    hasPermiso(user, PERMISO_EGRESOS_REGISTRAR) ||
    hasPermiso(user, PERMISO_CAJA_VER)
  );
}

/** Ver historial GET /pagos/cancelaciones (permiso exacto del endpoint). */
export function canVerCancelacionesPagos(user: User): boolean {
  if (user.rol === 'administrador') return true;
  return hasPermiso(user, PERMISO_PAGOS_CANCELAR);
}

/** Usuario del portal de padres (cliente), no del ERP staff. */
export function isPortalUser(user: User | null | undefined): boolean {
  return user?.rol === 'padre';
}

export function canVerPortalFaltas(user: User): boolean {
  return isPortalUser(user) || hasPermiso(user, PERMISO_PORTAL_FALTAS_VER);
}

/** Vista inicial tras iniciar sesión según rol y permisos. */
export function vistaInicialTrasLogin(user: User): AppView {
  if (isPortalUser(user)) return 'perfil';
  if (user.rol === 'administrador' || canVerAuditoria(user)) return 'auditoria';
  if (canVerPagos(user)) return 'pagos';
  if (canVerGastos(user)) return 'egresos';
  if (canVerAsistencia(user)) return 'attendance';
  return 'attendance';
}
