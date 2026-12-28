export const Rol = {
  ADMIN: 'ADMIN',
  CONTADOR: 'CONTADOR',
  COORDINADOR: 'COORDINADOR',
  ENTRENADOR: 'ENTRENADOR',
  CAJERO: 'CAJERO',
  GERENTE_ZONA: 'GERENTE_ZONA',
} as const;

export type Rol = (typeof Rol)[keyof typeof Rol];

/** Roles ligados a una sola sede (sedeId obligatorio). */
export const ROLES_SEDE_FIJADA: Rol[] = [Rol.COORDINADOR, Rol.ENTRENADOR, Rol.CAJERO];

/** Roles con acceso a cualquier sede (filtran por query cuando aplica). */
export const ROLES_MULTI_SEDE: Rol[] = [Rol.ADMIN, Rol.CONTADOR, Rol.GERENTE_ZONA];

export function requiereSedeAsignada(rol: Rol): boolean {
  return ROLES_SEDE_FIJADA.includes(rol);
}

export function tieneAccesoMultiSede(rol: Rol): boolean {
  return ROLES_MULTI_SEDE.includes(rol);
}
