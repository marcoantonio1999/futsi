import type { Permiso } from '../constants/permisos.js';
import type { Rol } from '../constants/roles.js';

export interface AuthUser {
  id: string;
  rol: Rol;
  sedeId: string | null;
  permisos: Permiso[];
  esSuperUsuario: boolean;
}

export interface JwtPayload {
  sub: string;
  rol: Rol;
  sedeId: string | null;
}
