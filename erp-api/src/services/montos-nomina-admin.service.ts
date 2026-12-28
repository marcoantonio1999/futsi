import { Rol } from '../constants/roles.js';
import { requiereSedeAsignada, tieneAccesoMultiSede } from '../constants/roles.js';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import { assertSedeAccess } from '../utils/sedeAccess.js';
import { httpError } from '../utils/httpError.js';
import { nombreClave } from '../utils/nombre-clave.js';

const ROLES_ADMIN_SEDE: Rol[] = [Rol.CAJERO, Rol.COORDINADOR];

export type MontoNominaAdminItem = {
  id: string;
  usuarioId: string | null;
  nombre: string;
  email: string | null;
  rol: string | null;
  monto: number;
  notas: string | null;
  configuradoPor: string | null;
  updatedAt: string;
};

export type DisponibleNominaAdminItem = {
  usuarioId: string;
  nombre: string;
  email: string;
  rol: string;
};

export type MontosNominaAdminResponse = {
  sedeId: string;
  catalogo: MontoNominaAdminItem[];
  disponibles: DisponibleNominaAdminItem[];
};

function resolverSedeId(user: AuthUser, sedeId?: string): string {
  if (requiereSedeAsignada(user.rol)) {
    if (!user.sedeId) throw httpError('El usuario no tiene una sede asignada.', 403);
    if (sedeId && sedeId !== user.sedeId) {
      throw httpError('No puedes gestionar nóminas de otra sede.', 403);
    }
    return user.sedeId;
  }

  if (tieneAccesoMultiSede(user.rol)) {
    if (!sedeId) throw httpError('Debes indicar la sede (sedeId).', 400);
    return sedeId;
  }

  throw httpError('No tienes permisos para esta operación.', 403);
}

export class MontosNominaAdminService {
  async listar(user: AuthUser, sedeId?: string): Promise<MontosNominaAdminResponse> {
    const sedeResuelta = resolverSedeId(user, sedeId);
    assertSedeAccess(user, sedeResuelta);

    const sede = await db.sede.findUnique({
      where: { id: sedeResuelta },
      select: { id: true },
    });
    if (!sede) throw httpError('Sede no encontrada.', 404);

    const [catalogoRows, candidatos] = await Promise.all([
      db.montoNominaAdmin.findMany({
        where: { sedeId: sedeResuelta },
        include: {
          usuario: { select: { id: true, nombre: true, email: true, rol: true } },
        },
        orderBy: { nombre: 'asc' },
      }),
      db.usuario.findMany({
        where: {
          activo: true,
          rol: { in: ROLES_ADMIN_SEDE },
          OR: [{ sedeId: sedeResuelta }, { sedeId: null }],
        },
        select: { id: true, nombre: true, email: true, rol: true, sedeId: true },
        orderBy: { nombre: 'asc' },
      }),
    ]);

    const enCatalogo = new Set(
      catalogoRows.map((r) => r.usuarioId).filter((id): id is string => Boolean(id))
    );

    const disponibles = candidatos
      .filter((u) => !enCatalogo.has(u.id))
      .sort((a, b) => {
        const aLocal = a.sedeId === sedeResuelta ? 0 : 1;
        const bLocal = b.sedeId === sedeResuelta ? 0 : 1;
        if (aLocal !== bLocal) return aLocal - bLocal;
        return a.nombre.localeCompare(b.nombre, 'es');
      })
      .map((u) => ({
        usuarioId: u.id,
        nombre: u.nombre,
        email: u.email,
        rol: u.rol,
      }));

    return {
      sedeId: sedeResuelta,
      catalogo: catalogoRows.map((r) => ({
        id: r.id,
        usuarioId: r.usuarioId,
        nombre: r.nombre,
        email: r.usuario?.email ?? null,
        rol: r.usuario?.rol ?? null,
        monto: Number(r.monto),
        notas: r.notas,
        configuradoPor: r.configuradoPor,
        updatedAt: r.updatedAt.toISOString(),
      })),
      disponibles,
    };
  }

  async configurar(
    user: AuthUser,
    sedeId: string | undefined,
    montos: Array<{
      id?: string;
      usuarioId?: string | null;
      nombre: string;
      monto: number;
      notas?: string | null;
    }>
  ): Promise<MontosNominaAdminResponse> {
    const sedeResuelta = resolverSedeId(user, sedeId);
    assertSedeAccess(user, sedeResuelta);

    const sede = await db.sede.findUnique({
      where: { id: sedeResuelta },
      select: { id: true },
    });
    if (!sede) throw httpError('Sede no encontrada.', 404);

    const usuarioIds = [
      ...new Set(
        montos
          .map((m) => m.usuarioId)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
      ),
    ];

    if (usuarioIds.length) {
      const validos = await db.usuario.findMany({
        where: {
          id: { in: usuarioIds },
          activo: true,
          rol: { in: ROLES_ADMIN_SEDE },
        },
        select: { id: true, nombre: true },
      });
      if (validos.length !== usuarioIds.length) {
        throw httpError(
          'Uno o más usuarios no existen, no son personal administrativo o están inactivos.',
          400
        );
      }
    }

    const clavesEnBatch = new Set<string>();
    const usuariosEnBatch = new Set<string>();

    for (const item of montos) {
      const nombre = item.nombre.trim();
      const clave = nombreClave(nombre);
      if (!clave) throw httpError('El nombre es obligatorio.', 400);

      if (clavesEnBatch.has(clave)) {
        throw httpError(`Nombre duplicado en la solicitud: ${nombre}`, 400);
      }
      clavesEnBatch.add(clave);

      if (item.usuarioId) {
        if (usuariosEnBatch.has(item.usuarioId)) {
          throw httpError('Usuario duplicado en la solicitud.', 400);
        }
        usuariosEnBatch.add(item.usuarioId);
      }

      const notas =
        item.notas === undefined ? undefined : item.notas?.trim() ? item.notas.trim() : null;

      if (item.id) {
        const existente = await db.montoNominaAdmin.findFirst({
          where: { id: item.id, sedeId: sedeResuelta },
        });
        if (!existente) throw httpError('Registro de nómina admin no encontrado.', 404);

        const choqueNombre = await db.montoNominaAdmin.findFirst({
          where: {
            sedeId: sedeResuelta,
            nombreClave: clave,
            NOT: { id: item.id },
          },
        });
        if (choqueNombre) {
          throw httpError(`Ya existe personal administrativo «${nombre}» en esta sede.`, 409);
        }

        if (item.usuarioId) {
          const choqueUsuario = await db.montoNominaAdmin.findFirst({
            where: {
              sedeId: sedeResuelta,
              usuarioId: item.usuarioId,
              NOT: { id: item.id },
            },
          });
          if (choqueUsuario) {
            throw httpError('Ese usuario ya está en el catálogo de esta sede.', 409);
          }
        }

        await db.montoNominaAdmin.update({
          where: { id: item.id },
          data: {
            nombre,
            nombreClave: clave,
            monto: item.monto,
            usuarioId: item.usuarioId ?? null,
            configuradoPor: user.id,
            ...(notas !== undefined ? { notas } : {}),
          },
        });
        continue;
      }

      if (item.usuarioId) {
        const choqueUsuario = await db.montoNominaAdmin.findFirst({
          where: { sedeId: sedeResuelta, usuarioId: item.usuarioId },
        });
        if (choqueUsuario) {
          throw httpError('Ese usuario ya está en el catálogo de esta sede.', 409);
        }
      }

      const choqueNombre = await db.montoNominaAdmin.findFirst({
        where: { sedeId: sedeResuelta, nombreClave: clave },
      });
      if (choqueNombre) {
        throw httpError(`Ya existe personal administrativo «${nombre}» en esta sede.`, 409);
      }

      await db.montoNominaAdmin.create({
        data: {
          sedeId: sedeResuelta,
          usuarioId: item.usuarioId ?? null,
          nombre,
          nombreClave: clave,
          monto: item.monto,
          notas: notas ?? null,
          configuradoPor: user.id,
        },
      });
    }

    return this.listar(user, sedeResuelta);
  }

  async eliminar(user: AuthUser, id: string, sedeId?: string): Promise<MontosNominaAdminResponse> {
    const sedeResuelta = resolverSedeId(user, sedeId);
    assertSedeAccess(user, sedeResuelta);

    const row = await db.montoNominaAdmin.findFirst({
      where: { id, sedeId: sedeResuelta },
      select: { id: true },
    });
    if (!row) throw httpError('Registro de nómina admin no encontrado.', 404);

    await db.montoNominaAdmin.delete({ where: { id: row.id } });
    return this.listar(user, sedeResuelta);
  }
}
