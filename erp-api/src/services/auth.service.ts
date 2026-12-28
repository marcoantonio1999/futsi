import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { Prisma } from '@prisma/client';
import db from '../config/database.js';
import type { Permiso } from '../constants/permisos.js';
import { catalogoPermisosAgrupado, permisosPorDefectoRol } from '../constants/permisos.js';
import type { Rol } from '../constants/roles.js';
import type { AuthUser } from '../types/auth.types.js';
import { PermisosUsuarioService } from './permisos-usuario.service.js';
import { httpError } from '../utils/httpError.js';
import { jwtExpiresIn } from '../config/security.js';

const miPerfilSelect = {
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

export type MiPerfilResponse = {
  id: string;
  email: string;
  nombre: string;
  rol: Rol;
  sedeId: string | null;
  sede: { id: string; nombre: string } | null;
  activo: boolean;
  permisosPersonalizados: boolean;
  esSuperUsuario: boolean;
  permisos: Permiso[];
  permisosPorDefectoRol: Permiso[];
  createdAt: string;
};

export class AuthService {
  private permisosService = new PermisosUsuarioService();

  async login(email: string, password: string) {
    const emailNormalizado = email.trim().toLowerCase();
    const usuario = await db.usuario.findFirst({
      where: { email: { equals: emailNormalizado, mode: 'insensitive' } },
      select: {
        id: true,
        email: true,
        nombre: true,
        password: true,
        rol: true,
        sedeId: true,
        activo: true,
        esSuperUsuario: true,
      },
    });

    if (!usuario || !usuario.activo) {
      throw httpError('Credenciales inválidas.', 401);
    }

    const passwordValida = await bcrypt.compare(password, usuario.password);
    if (!passwordValida) {
      throw httpError('Credenciales inválidas.', 401);
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw httpError('JWT_SECRET no está configurado en el servidor.', 500);
    }

    const token = jwt.sign(
      {
        sub: usuario.id,
        rol: usuario.rol,
        sedeId: usuario.sedeId,
      },
      secret,
      { expiresIn: jwtExpiresIn(), algorithm: 'HS256' }
    );

    const permisos = await this.permisosService.obtenerPermisosEfectivos(
      usuario.id,
      usuario.rol,
      (
        await db.usuario.findUnique({
          where: { id: usuario.id },
          select: { permisosPersonalizados: true },
        })
      )?.permisosPersonalizados ?? false
    );

    return {
      token,
      usuario: {
        id: usuario.id,
        email: usuario.email,
        nombre: usuario.nombre,
        rol: usuario.rol,
        sedeId: usuario.sedeId,
        esSuperUsuario: usuario.esSuperUsuario === true,
        permisos,
      },
    };
  }

  private async toMiPerfil(
    usuario: Prisma.UsuarioGetPayload<{ select: typeof miPerfilSelect }>
  ): Promise<MiPerfilResponse> {
    const permisos = await this.permisosService.obtenerPermisosEfectivos(
      usuario.id,
      usuario.rol,
      usuario.permisosPersonalizados
    );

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
    };
  }

  async obtenerMiPerfil(user: AuthUser): Promise<MiPerfilResponse> {
    const usuario = await db.usuario.findUnique({
      where: { id: user.id },
      select: miPerfilSelect,
    });

    if (!usuario || !usuario.activo) {
      throw httpError('Usuario no encontrado o inactivo.', 404);
    }

    return this.toMiPerfil(usuario);
  }

  async actualizarMiPassword(
    user: AuthUser,
    passwordActual: string,
    passwordNuevo: string
  ): Promise<MiPerfilResponse> {
    const usuario = await db.usuario.findUnique({
      where: { id: user.id },
      select: { ...miPerfilSelect, password: true },
    });

    if (!usuario || !usuario.activo) {
      throw httpError('Usuario no encontrado o inactivo.', 404);
    }

    const passwordValida = await bcrypt.compare(passwordActual, usuario.password);
    if (!passwordValida) {
      throw httpError('La contraseña actual es incorrecta.', 400);
    }

    const mismoPassword = await bcrypt.compare(passwordNuevo, usuario.password);
    if (mismoPassword) {
      throw httpError('La nueva contraseña debe ser diferente a la actual.', 400);
    }

    const passwordHash = await bcrypt.hash(passwordNuevo, 10);

    const actualizado = await db.usuario.update({
      where: { id: user.id },
      data: { password: passwordHash },
      select: miPerfilSelect,
    });

    return this.toMiPerfil(actualizado);
  }

  async obtenerMisPermisos(user: AuthUser, agrupado = false) {
    const permisos = user.permisos;
    const permisosPorDefecto = permisosPorDefectoRol(user.rol);

    if (!agrupado) {
      return {
        permisos,
        permisosPorDefectoRol: permisosPorDefecto,
      };
    }

    const catalogo = catalogoPermisosAgrupado();
    const asignados = new Set(permisos);

    return {
      permisos,
      permisosPorDefectoRol: permisosPorDefecto,
      modulos: catalogo.map((grupo) => ({
        modulo: grupo.modulo,
        permisos: grupo.permisos.map((item) => ({
          ...item,
          asignado: asignados.has(item.codigo),
        })),
      })),
    };
  }

  static toAuthUser(user: AuthUser): AuthUser {
    return user;
  }
}
