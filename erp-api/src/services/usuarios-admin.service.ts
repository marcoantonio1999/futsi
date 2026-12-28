import { generarClaveAleatoria } from '../utils/generar-clave.js';
import bcrypt from 'bcryptjs';
import type { Prisma } from '@prisma/client';
import db from '../config/database.js';
import { permisosPorDefectoRol, type Permiso } from '../constants/permisos.js';
import { requiereSedeAsignada, type Rol as RolType } from '../constants/roles.js';
import {
  ClavesAutorizacionService,
  rolTieneClaveAutorizacion,
} from './claves-autorizacion.service.js';
import { PermisosUsuarioService } from './permisos-usuario.service.js';
import { httpError } from '../utils/httpError.js';

const usuarioSelect = {
  id: true,
  email: true,
  nombre: true,
  rol: true,
  sedeId: true,
  activo: true,
  permisosPersonalizados: true,
  esSuperUsuario: true,
  createdAt: true,
  sede: { select: { id: true, nombre: true } },
} satisfies Prisma.UsuarioSelect;

export type UsuarioAdminResponse = {
  id: string;
  email: string;
  nombre: string;
  rol: RolType;
  sedeId: string | null;
  sede: { id: string; nombre: string } | null;
  activo: boolean;
  permisosPersonalizados: boolean;
  esSuperUsuario: boolean;
  permisos: Permiso[];
  permisosPorDefectoRol: Permiso[];
  createdAt: string;
  /** Solo se devuelve al crear/promover a admin-coord o al regenerar. */
  claveAutorizacionTemporal?: string;
  tieneClaveAutorizacion?: boolean;
};

export class UsuariosAdminService {
  private permisosService = new PermisosUsuarioService();
  private clavesAutorizacion = new ClavesAutorizacionService();

  private async toResponse(
    usuario: Prisma.UsuarioGetPayload<{ select: typeof usuarioSelect }>,
    extra?: { claveAutorizacionTemporal?: string; tieneClaveAutorizacion?: boolean }
  ): Promise<UsuarioAdminResponse> {
    const permisos = await this.permisosService.obtenerPermisosEfectivos(
      usuario.id,
      usuario.rol,
      usuario.permisosPersonalizados
    );

    let tieneClave = extra?.tieneClaveAutorizacion;
    if (tieneClave === undefined && rolTieneClaveAutorizacion(usuario.rol)) {
      const row = await db.usuario.findUnique({
        where: { id: usuario.id },
        select: { claveAutorizacionHash: true },
      });
      tieneClave = Boolean(row?.claveAutorizacionHash);
    }

    return {
      id: usuario.id,
      email: usuario.email,
      nombre: usuario.nombre,
      rol: usuario.rol,
      sedeId: usuario.sedeId,
      sede: usuario.sede,
      activo: usuario.activo,
      permisosPersonalizados: usuario.permisosPersonalizados,
      esSuperUsuario: usuario.esSuperUsuario === true,
      permisos,
      permisosPorDefectoRol: permisosPorDefectoRol(usuario.rol),
      createdAt: usuario.createdAt.toISOString(),
      ...(extra?.claveAutorizacionTemporal
        ? { claveAutorizacionTemporal: extra.claveAutorizacionTemporal }
        : {}),
      ...(rolTieneClaveAutorizacion(usuario.rol)
        ? { tieneClaveAutorizacion: Boolean(tieneClave) }
        : {}),
    };
  }

  async listar(filters: { activo?: boolean | undefined; rol?: RolType | undefined }) {
    const where: Prisma.UsuarioWhereInput = {};
    if (filters.activo !== undefined) where.activo = filters.activo;
    if (filters.rol) where.rol = filters.rol;

    const usuarios = await db.usuario.findMany({
      where,
      select: usuarioSelect,
      orderBy: [{ activo: 'desc' }, { nombre: 'asc' }],
    });

    return Promise.all(usuarios.map((u) => this.toResponse(u)));
  }

  async obtenerPorId(id: string): Promise<UsuarioAdminResponse> {
    const usuario = await db.usuario.findUnique({ where: { id }, select: usuarioSelect });
    if (!usuario) throw httpError('Usuario no encontrado.', 404);
    return this.toResponse(usuario);
  }

  async crearUsuario(input: {
    email: string;
    nombre: string;
    password: string;
    rol: RolType;
    sedeId?: string;
  }): Promise<UsuarioAdminResponse> {
    const emailExistente = await db.usuario.findUnique({
      where: { email: input.email },
      select: { id: true },
    });

    if (emailExistente) {
      throw httpError('Ya existe un usuario con ese correo electrónico.', 409);
    }

    if (input.sedeId) {
      const sede = await db.sede.findFirst({
        where: { id: input.sedeId, activo: true },
        select: { id: true },
      });
      if (!sede) throw httpError('La sede seleccionada no existe o está inactiva.', 404);
    }

    if (requiereSedeAsignada(input.rol) && !input.sedeId) {
      throw httpError('Este rol debe tener una sede asignada.', 400);
    }

    const passwordHash = await bcrypt.hash(input.password, 10);

    const createData: Prisma.UsuarioCreateInput = {
      email: input.email,
      nombre: input.nombre,
      password: passwordHash,
      rol: input.rol,
    };

    if (input.sedeId !== undefined) {
      createData.sede = { connect: { id: input.sedeId } };
    }

    const creado = await db.usuario.create({
      data: createData,
      select: usuarioSelect,
    });

    let claveAutorizacionTemporal: string | undefined;
    if (rolTieneClaveAutorizacion(creado.rol)) {
      const generada = await this.clavesAutorizacion.asignarClavePorDefecto(creado.id);
      claveAutorizacionTemporal = generada?.clavePlano;
    }

    return this.toResponse(creado, {
      ...(claveAutorizacionTemporal ? { claveAutorizacionTemporal } : {}),
      tieneClaveAutorizacion: Boolean(claveAutorizacionTemporal),
    });
  }

  obtenerCatalogoPermisos(modulo?: string, agrupado?: boolean) {
    if (agrupado) {
      return this.permisosService.obtenerCatalogoAgrupado(modulo);
    }
    return this.permisosService.obtenerCatalogo(modulo);
  }

  obtenerModulosPermisos() {
    return this.permisosService.obtenerModulosPermisos();
  }

  async actualizarUsuario(
    id: string,
    data: {
      nombre?: string | undefined;
      rol?: RolType | undefined;
      sedeId?: string | null | undefined;
      activo?: boolean | undefined;
    }
  ): Promise<UsuarioAdminResponse> {
    const usuario = await db.usuario.findUnique({ where: { id }, select: { id: true, rol: true } });
    if (!usuario) throw httpError('Usuario no encontrado.', 404);

    const rolFinal = data.rol ?? usuario.rol;

    if (requiereSedeAsignada(rolFinal)) {
      const sedeId = data.sedeId !== undefined ? data.sedeId : undefined;
      if (sedeId === null || sedeId === undefined) {
        const actual = await db.usuario.findUnique({ where: { id }, select: { sedeId: true } });
        if (!actual?.sedeId) {
          throw httpError('Este rol debe tener una sede asignada.', 400);
        }
      }
    }

    if (data.sedeId) {
      const sede = await db.sede.findFirst({
        where: { id: data.sedeId, activo: true },
        select: { id: true },
      });
      if (!sede) throw httpError('La sede seleccionada no existe o está inactiva.', 404);
    }

    const updateData: Prisma.UsuarioUpdateInput = {};
    if (data.nombre !== undefined) updateData.nombre = data.nombre;
    if (data.rol !== undefined) updateData.rol = data.rol;
    if (data.activo !== undefined) updateData.activo = data.activo;
    if (data.sedeId !== undefined) updateData.sede = data.sedeId ? { connect: { id: data.sedeId } } : { disconnect: true };

    const actualizado = await db.usuario.update({
      where: { id },
      data: updateData,
      select: usuarioSelect,
    });

    let claveAutorizacionTemporal: string | undefined;
    if (rolTieneClaveAutorizacion(actualizado.rol)) {
      const generada = await this.clavesAutorizacion.asignarClavePorDefecto(actualizado.id);
      claveAutorizacionTemporal = generada?.clavePlano;
    }

    return this.toResponse(actualizado, {
      ...(claveAutorizacionTemporal ? { claveAutorizacionTemporal } : {}),
    });
  }

  async actualizarPermisos(
    id: string,
    options: { usarPermisosRol: boolean; permisos?: Permiso[] }
  ): Promise<UsuarioAdminResponse> {
    await this.permisosService.actualizarPermisos(id, options);
    return this.obtenerPorId(id);
  }

  /**
   * Solo superusuario: genera una contraseña nueva, la guarda hasheada
   * y la devuelve en claro una sola vez (no se pueden leer las actuales).
   */
  async resetearPasswordTemporal(
    actor: { id: string; esSuperUsuario?: boolean },
    usuarioId: string
  ): Promise<{
    usuarioId: string;
    email: string;
    nombre: string;
    passwordTemporal: string;
  }> {
    if (!actor.esSuperUsuario) {
      throw httpError(
        'Solo el superusuario puede resetear y ver contraseñas temporales.',
        403
      );
    }

    const alvo = await db.usuario.findUnique({
      where: { id: usuarioId },
      select: { id: true, email: true, nombre: true, activo: true },
    });
    if (!alvo) throw httpError('Usuario no encontrado.', 404);
    if (!alvo.activo) throw httpError('El usuario está inactivo.', 400);

    const passwordTemporal = generarClaveAleatoria({ longitud: 12, incluirSimbolos: true });
    const passwordHash = await bcrypt.hash(passwordTemporal, 10);

    await db.usuario.update({
      where: { id: alvo.id },
      data: { password: passwordHash },
    });

    return {
      usuarioId: alvo.id,
      email: alvo.email,
      nombre: alvo.nombre,
      passwordTemporal,
    };
  }
}
