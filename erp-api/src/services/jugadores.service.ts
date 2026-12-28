import { AlumnosService } from './alumnos.service.js';
import type { AuthUser } from '../types/auth.types.js';
import type {
  CreateJugadorBody,
  CreateJugadorPruebaBody,
  UpdateJugadorBody,
} from '../schema/jugador.schema.js';

/** Jugadores = Alumnos (alias de dominio para el frontend). */
export class JugadoresService {
  private readonly alumnos = new AlumnosService();

  listar(
    user: AuthUser,
    filters: { grupoId?: string | undefined; sedeId?: string | undefined; activo?: boolean | undefined } = {}
  ) {
    return this.alumnos.listar(user, filters);
  }

  obtenerPorId(id: string, user: AuthUser) {
    return this.alumnos.obtenerPorId(id, user);
  }

  crear(data: CreateJugadorBody, user: AuthUser) {
    return this.alumnos.crear(data, user);
  }

  actualizar(id: string, data: UpdateJugadorBody, user: AuthUser) {
    return this.alumnos.actualizar(id, data, user);
  }

  eliminar(id: string, user: AuthUser) {
    return this.alumnos.eliminar(id, user);
  }

  setActivo(
    id: string,
    activo: boolean,
    user: AuthUser,
    comentarios?: string | null
  ) {
    return this.alumnos.setActivo(id, activo, user, comentarios);
  }

  listarHistorialActivo(id: string, user: AuthUser) {
    return this.alumnos.listarHistorialActivo(id, user);
  }

  subirFoto(id: string, filename: string, user: AuthUser) {
    return this.alumnos.subirFoto(id, filename, user);
  }

  eliminarFoto(id: string, user: AuthUser) {
    return this.alumnos.eliminarFoto(id, user);
  }

  importarDesdeExcel(buffer: Buffer, user: AuthUser, defaultGrupoId?: string) {
    return this.alumnos.importarDesdeExcel(buffer, user, defaultGrupoId);
  }

  crearPrueba(data: CreateJugadorPruebaBody, user: AuthUser) {
    return this.alumnos.crearPrueba(data, user);
  }

  listarPrueba(
    user: AuthUser,
    filters: { grupoId?: string | undefined; sedeId?: string | undefined; activo?: boolean | undefined } = {}
  ) {
    return this.alumnos.listarPrueba(user, filters);
  }

  darDeBajaPrueba(id: string, user: AuthUser) {
    return this.alumnos.darDeBajaPrueba(id, user);
  }

  eliminarPrueba(id: string, user: AuthUser) {
    return this.alumnos.eliminarPrueba(id, user);
  }
}
