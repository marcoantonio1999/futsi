/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Admin — usuarios y permisos (Swagger Filial PostgreSQL API)
 * http://74.208.219.66:3000/api-docs/
 */

import { CURSO_VERANO_PERMISOS_CATALOGO } from '../utils/permisosCursoVerano';

export type ApiRolUsuario =
  | 'ADMIN'
  | 'CONTADOR'
  | 'COORDINADOR'
  | 'ENTRENADOR'
  | 'CAJERO'
  | 'GERENTE_ZONA'
  | 'PADRE';

export interface PermisoCatalogoItem {
  codigo: string;
  modulo: string;
  descripcion: string;
}

export interface UsuarioAdmin {
  id: string;
  email: string;
  nombre: string;
  rol: ApiRolUsuario;
  sedeId?: string | null;
  activo: boolean;
  permisosPersonalizados: boolean;
  esSuperUsuario?: boolean;
  permisos: string[];
  permisosPorDefectoRol: string[];
  createdAt?: string;
  /** Solo en respuesta de alta/promoción a ADMIN|COORDINADOR; no se vuelve a exponer. */
  claveAutorizacionTemporal?: string | null;
}

export interface UpdateUsuarioAdminPayload {
  nombre?: string;
  rol?: ApiRolUsuario;
  sedeId?: string | null;
  activo?: boolean;
}

export interface UpdatePermisosUsuarioPayload {
  usarPermisosRol: boolean;
  permisos?: string[];
}

/** POST /admin/usuarios — CreateUsuarioAdminRequest */
export interface CreateUsuarioAdminPayload {
  email: string;
  nombre: string;
  password: string;
  rol: ApiRolUsuario;
  sedeId?: string;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function parseRol(v: unknown): ApiRolUsuario {
  const s = String(v ?? 'COORDINADOR').toUpperCase();
  const roles: ApiRolUsuario[] = [
    'ADMIN',
    'CONTADOR',
    'COORDINADOR',
    'ENTRENADOR',
    'CAJERO',
    'GERENTE_ZONA',
    'PADRE',
  ];
  return roles.includes(s as ApiRolUsuario) ? (s as ApiRolUsuario) : 'COORDINADOR';
}

function parseStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => String(x)).filter(Boolean);
}

export function parseUsuarioAdmin(raw: unknown): UsuarioAdmin | null {
  const o = asRecord(raw);
  if (!o || !o.id) return null;
  return {
    id: String(o.id),
    email: String(o.email ?? ''),
    nombre: String(o.nombre ?? ''),
    rol: parseRol(o.rol),
    sedeId: o.sedeId != null ? String(o.sedeId) : null,
    activo: o.activo !== false,
    permisosPersonalizados: Boolean(o.permisosPersonalizados),
    esSuperUsuario: o.esSuperUsuario === true,
    permisos: parseStringArray(o.permisos),
    permisosPorDefectoRol: parseStringArray(o.permisosPorDefectoRol),
    createdAt: o.createdAt != null ? String(o.createdAt) : undefined,
    claveAutorizacionTemporal:
      typeof o.claveAutorizacionTemporal === 'string'
        ? o.claveAutorizacionTemporal
        : null,
  };
}

export function parseUsuariosAdminList(raw: unknown): UsuarioAdmin[] {
  if (Array.isArray(raw)) {
    return raw.map(parseUsuarioAdmin).filter((u): u is UsuarioAdmin => u !== null);
  }
  const o = asRecord(raw);
  if (!o) return [];
  const list = o.usuarios ?? o.items ?? o.data;
  if (Array.isArray(list)) {
    return list.map(parseUsuarioAdmin).filter((u): u is UsuarioAdmin => u !== null);
  }
  const nested = asRecord(o.data);
  if (nested && Array.isArray(nested.usuarios)) {
    return nested.usuarios
      .map(parseUsuarioAdmin)
      .filter((u): u is UsuarioAdmin => u !== null);
  }
  return [];
}

export function parsePermisoCatalogoItem(raw: unknown): PermisoCatalogoItem | null {
  const o = asRecord(raw);
  if (!o || !o.codigo) return null;
  return {
    codigo: String(o.codigo),
    modulo: String(o.modulo ?? 'General'),
    descripcion: String(o.descripcion ?? o.codigo),
  };
}

export function parsePermisosCatalogo(raw: unknown): PermisoCatalogoItem[] {
  if (Array.isArray(raw)) {
    return raw.map(parsePermisoCatalogoItem).filter((p): p is PermisoCatalogoItem => p !== null);
  }
  const o = asRecord(raw);
  if (!o) return [];
  const list = o.permisos ?? o.items ?? o.catalogo;
  if (Array.isArray(list)) {
    return list.map(parsePermisoCatalogoItem).filter((p): p is PermisoCatalogoItem => p !== null);
  }
  const nested = asRecord(o.data);
  if (nested) return parsePermisosCatalogo(nested);
  return [];
}

export const MOCK_PERMISOS_CATALOGO: PermisoCatalogoItem[] = [
  { codigo: 'alumnos.ver', modulo: 'Académico', descripcion: 'Ver listado y detalle de alumnos' },
  { codigo: 'alumnos.editar', modulo: 'Académico', descripcion: 'Crear y editar alumnos' },
  { codigo: 'asistencia.registrar', modulo: 'Académico', descripcion: 'Registrar asistencia' },
  {
    codigo: 'asistencia.chequeo.ver',
    modulo: 'Académico',
    descripcion: 'Ver chequeos de asistencia y resumen mensual',
  },
  {
    codigo: 'asistencia.chequeo.gestionar',
    modulo: 'Académico',
    descripcion: 'Registrar chequeo (double check) de asistencia',
  },
  { codigo: 'pagos.registrar', modulo: 'Finanzas', descripcion: 'Registrar pagos e ingresos' },
  { codigo: 'egresos.registrar', modulo: 'Finanzas', descripcion: 'Registrar egresos operativos' },
  { codigo: 'egresos.corporativos', modulo: 'Finanzas', descripcion: 'Gestionar egresos corporativos' },
  { codigo: 'caja.ver', modulo: 'Finanzas', descripcion: 'Consultar caja y movimientos' },
  { codigo: 'montos.configurar', modulo: 'Finanzas', descripcion: 'Configurar montos predefinidos' },
  {
    codigo: 'nomina-coaches.ver',
    modulo: 'Nómina coaches',
    descripcion: 'Ver montos de nómina configurados por coach',
  },
  {
    codigo: 'nomina-coaches.configurar',
    modulo: 'Nómina coaches',
    descripcion: 'Configurar montos de nómina individuales por coach',
  },
  { codigo: 'auditoria.ver', modulo: 'Administración', descripcion: 'Ver dashboard de auditoría' },
  { codigo: 'ventas.ver', modulo: 'Administración', descripcion: 'Ver estimación de ventas' },
  { codigo: 'usuarios.agregar', modulo: 'Administración', descripcion: 'Crear nuevas cuentas de usuario' },
  { codigo: 'usuarios.gestionar', modulo: 'Administración', descripcion: 'Gestionar usuarios y permisos' },
  { codigo: 'sedes.ver', modulo: 'Administración', descripcion: 'Ver sedes' },
  { codigo: 'sedes.gestionar', modulo: 'Administración', descripcion: 'Crear y editar sedes' },
  { codigo: 'grupos.ver', modulo: 'Académico', descripcion: 'Ver grupos' },
  { codigo: 'grupos.gestionar', modulo: 'Académico', descripcion: 'Crear y editar grupos' },
  { codigo: 'jugadores.ver', modulo: 'Académico', descripcion: 'Ver jugadores' },
  { codigo: 'jugadores.gestionar', modulo: 'Académico', descripcion: 'Registrar y editar jugadores' },
  { codigo: 'torneos.ver', modulo: 'Torneos', descripcion: 'Ver torneos' },
  { codigo: 'torneos.gestionar', modulo: 'Torneos', descripcion: 'Crear y administrar torneos' },
  {
    codigo: 'renta-canchas.ver',
    modulo: 'Renta de canchas',
    descripcion: 'Ver clientes, hojas y pagos de renta de canchas',
  },
  {
    codigo: 'renta-canchas.gestionar',
    modulo: 'Renta de canchas',
    descripcion: 'Registrar clientes, cargos y cobros de renta de canchas',
  },
  { codigo: 'claves-ingreso.ver', modulo: 'Finanzas', descripcion: 'Ver claves de ingreso' },
  { codigo: 'claves-ingreso.gestionar', modulo: 'Finanzas', descripcion: 'Crear claves de ingreso' },
  { codigo: 'claves-egreso.ver', modulo: 'Finanzas', descripcion: 'Ver claves de egreso' },
  { codigo: 'claves-egreso.gestionar', modulo: 'Finanzas', descripcion: 'Crear claves de egreso' },
  { codigo: 'descuentos.ver', modulo: 'Finanzas', descripcion: 'Ver tipos y montos de descuento' },
  { codigo: 'descuentos.configurar', modulo: 'Finanzas', descripcion: 'Configurar montos de descuento' },
  {
    codigo: 'claves.generar',
    modulo: 'Administración',
    descripcion: 'Generar claves de autorización para cancelar pagos',
  },
  {
    codigo: 'pagos.cancelar',
    modulo: 'Finanzas',
    descripcion: 'Cancelar pagos con clave de autorización',
  },
  {
    codigo: 'portal.cuenta.ver',
    modulo: 'Portal padres',
    descripcion: 'Ver estado de cuenta y calendario de pagos de hijos',
  },
  {
    codigo: 'portal.faltas.ver',
    modulo: 'Portal padres',
    descripcion: 'Ver faltas de asistencia de hijos',
  },
  ...CURSO_VERANO_PERMISOS_CATALOGO,
];

const PERMISOS_POR_ROL: Record<ApiRolUsuario, string[]> = {
  ADMIN: MOCK_PERMISOS_CATALOGO.map((p) => p.codigo),
  CONTADOR: [
    'pagos.registrar',
    'egresos.registrar',
    'caja.ver',
    'montos.configurar',
    'nomina-coaches.ver',
  ],
  COORDINADOR: [
    'alumnos.ver',
    'alumnos.editar',
    'asistencia.registrar',
    'asistencia.chequeo.ver',
    'asistencia.chequeo.gestionar',
    'grupos.ver',
    'grupos.gestionar',
    'jugadores.ver',
    'jugadores.gestionar',
    'torneos.ver',
    'renta-canchas.ver',
    'renta-canchas.gestionar',
    'descuentos.ver',
    'descuentos.configurar',
    'pagos.registrar',
    'pagos.cancelar',
    'egresos.registrar',
    'caja.ver',
    'montos.configurar',
    'nomina-coaches.configurar',
    'claves.generar',
  ],
  ENTRENADOR: ['alumnos.ver', 'asistencia.registrar', 'asistencia.chequeo.ver'],
  CAJERO: [
    'alumnos.ver',
    'alumnos.gestionar',
    'adeudos.ver',
    'sedes.ver',
    'grupos.ver',
    'jugadores.ver',
    'jugadores.gestionar',
    'cursos-verano.gestionar',
    'torneos.ver',
    'torneos.gestionar',
    'renta-canchas.ver',
    'renta-canchas.gestionar',
    'horarios-entrenamiento.gestionar',
    'pagos.registrar',
    'pagos.cancelar',
    'egresos.registrar',
    'caja.ver',
    'movimientos.registrar',
    'movimientos.ver',
    'nomina-coaches.ver',
  ],
  GERENTE_ZONA: [
    'alumnos.ver',
    'asistencia.registrar',
    'pagos.registrar',
    'pagos.cancelar',
    'egresos.registrar',
    'caja.ver',
    'auditoria.ver',
    'ventas.ver',
    'montos.configurar',
    'nomina-coaches.configurar',
    'renta-canchas.ver',
    'renta-canchas.gestionar',
    'torneos.ver',
    'torneos.gestionar',
  ],
  PADRE: ['portal.cuenta.ver', 'portal.faltas.ver'],
};

export function permisosDefectoRol(rol: ApiRolUsuario): string[] {
  return [...(PERMISOS_POR_ROL[rol] ?? [])];
}

export function mockUsuariosAdminIniciales(): UsuarioAdmin[] {
  const now = new Date().toISOString();
  const mk = (
    id: string,
    email: string,
    nombre: string,
    rol: ApiRolUsuario,
    sedeId?: string | null
  ): UsuarioAdmin => ({
    id,
    email,
    nombre,
    rol,
    sedeId: sedeId ?? null,
    activo: true,
    permisosPersonalizados: false,
    permisos: permisosDefectoRol(rol),
    permisosPorDefectoRol: permisosDefectoRol(rol),
    createdAt: now,
  });

  return [
    mk('usr-4', 'admin@filial.com', 'Administrador General', 'ADMIN'),
    mk('usr-3', 'dueno@betis.mx', 'Dueño / Administrador', 'ADMIN'),
    mk('usr-2', 'sofia@betis.mx', 'Coord. Sofía Reyes', 'COORDINADOR', 'sede-gdl'),
    mk('usr-1', 'joaquin@betis.mx', 'Entrenador Joaquín Díaz', 'ENTRENADOR', 'sede-cdmx'),
    mk('usr-padre-1', 'padre@betis.mx', 'Laura Méndez (madre)', 'PADRE', 'sede-cdmx'),
  ];
}

export function labelRolApi(rol: ApiRolUsuario): string {
  const labels: Record<ApiRolUsuario, string> = {
    ADMIN: 'Administrador',
    CONTADOR: 'Contador',
    COORDINADOR: 'Coordinador',
    ENTRENADOR: 'Entrenador',
    CAJERO: 'Cajero',
    GERENTE_ZONA: 'Gerente de zona',
    PADRE: 'Padre / tutor',
  };
  return labels[rol] ?? rol;
}
