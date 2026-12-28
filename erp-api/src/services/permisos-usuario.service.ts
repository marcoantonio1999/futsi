import db from '../config/database.js';
import {
  esPermisoValido,
  permisosPorDefectoRol,
  catalogoPermisosAgrupado,
  filtrarCatalogoPermisos,
  MODULOS_PERMISOS,
  Permiso,
  type PermisoCatalogoItem,
} from '../constants/permisos.js';
import { Rol } from '../constants/roles.js';
import { httpError } from '../utils/httpError.js';

export class PermisosUsuarioService {
  async obtenerCodigosPersonalizados(usuarioId: string): Promise<Permiso[]> {
    const rows = await db.permisoUsuario.findMany({
      where: { usuarioId },
      select: { codigo: true },
      orderBy: { codigo: 'asc' },
    });
    return rows.map((r) => r.codigo as Permiso);
  }

  async obtenerPermisosEfectivos(
    usuarioId: string,
    rol: Rol,
    permisosPersonalizados: boolean
  ): Promise<Permiso[]> {
    if (!permisosPersonalizados) {
      return permisosPorDefectoRol(rol);
    }
    const personalizados = await this.obtenerCodigosPersonalizados(usuarioId);
    if (
      rol === Rol.COORDINADOR &&
      !personalizados.includes(Permiso.CLAVES_INGRESO_GESTIONAR)
    ) {
      return [...personalizados, Permiso.CLAVES_INGRESO_GESTIONAR];
    }
    return personalizados;
  }

  async resolverPermisosUsuario(usuarioId: string): Promise<Permiso[]> {
    const usuario = await db.usuario.findUnique({
      where: { id: usuarioId },
      select: { rol: true, permisosPersonalizados: true, activo: true },
    });

    if (!usuario || !usuario.activo) {
      throw httpError('Usuario no encontrado o inactivo.', 404);
    }

    return this.obtenerPermisosEfectivos(
      usuarioId,
      usuario.rol,
      usuario.permisosPersonalizados
    );
  }

  obtenerCatalogo(modulo?: string): PermisoCatalogoItem[] {
    return filtrarCatalogoPermisos(modulo);
  }

  obtenerCatalogoAgrupado(modulo?: string) {
    return catalogoPermisosAgrupado(modulo);
  }

  obtenerModulosPermisos() {
    return [...MODULOS_PERMISOS];
  }

  validarListaPermisos(permisos: string[]): Permiso[] {
    const invalidos = permisos.filter((p) => !esPermisoValido(p));
    if (invalidos.length > 0) {
      throw httpError(`Permisos inválidos: ${invalidos.join(', ')}`, 400);
    }
    return [...new Set(permisos)] as Permiso[];
  }

  async actualizarPermisos(
    usuarioId: string,
    options: { usarPermisosRol: boolean; permisos?: Permiso[] }
  ): Promise<{ permisosPersonalizados: boolean; permisos: Permiso[]; permisosPorDefectoRol: Permiso[] }> {
    const usuario = await db.usuario.findUnique({
      where: { id: usuarioId },
      select: { id: true, rol: true },
    });
    if (!usuario) throw httpError('Usuario no encontrado.', 404);

    if (options.usarPermisosRol) {
      await db.$transaction([
        db.permisoUsuario.deleteMany({ where: { usuarioId } }),
        db.usuario.update({
          where: { id: usuarioId },
          data: { permisosPersonalizados: false },
        }),
      ]);

      return {
        permisosPersonalizados: false,
        permisos: permisosPorDefectoRol(usuario.rol),
        permisosPorDefectoRol: permisosPorDefectoRol(usuario.rol),
      };
    }

    if (!options.permisos || options.permisos.length === 0) {
      throw httpError('Debes indicar al menos un permiso o usar permisos del rol.', 400);
    }

    const permisosValidados = this.validarListaPermisos(options.permisos);

    await db.$transaction(async (tx) => {
      await tx.permisoUsuario.deleteMany({ where: { usuarioId } });
      await tx.permisoUsuario.createMany({
        data: permisosValidados.map((codigo) => ({ usuarioId, codigo })),
      });
      await tx.usuario.update({
        where: { id: usuarioId },
        data: { permisosPersonalizados: true },
      });
    });

    return {
      permisosPersonalizados: true,
      permisos: permisosValidados,
      permisosPorDefectoRol: permisosPorDefectoRol(usuario.rol),
    };
  }
}
