import { AccionCatalogo, EntidadCatalogo, type Prisma } from '@prisma/client';
import db from '../config/database.js';
import { adjuntarBaja, registrarBajaCatalogo } from './registro-baja-catalogo.service.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';
import { copiarHorariosSedeAGrupo } from '../utils/horario-entrenamiento.js';
import { assertSedeAccess, resolveSedeIdFilter } from '../utils/sedeAccess.js';

const grupoSelect = {
  id: true,
  nombre: true,
  sedeId: true,
  activo: true,
  fechaActivacion: true,
  fechaDesactivacion: true,
  createdAt: true,
  sede: { select: { id: true, nombre: true } },
  _count: { select: { alumnos: true, clases: true } },
} satisfies Prisma.GrupoSelect;

type CreateGrupoInput = { nombre: string; sedeId: string; activo?: boolean | undefined };
type UpdateGrupoInput = Partial<CreateGrupoInput>;

function datosCambioActivo(activo: boolean, ahora = new Date()): Prisma.GrupoUncheckedUpdateInput {
  return activo
    ? { activo: true, fechaActivacion: ahora, fechaDesactivacion: null }
    : { activo: false, fechaDesactivacion: ahora };
}

export class GruposService {
  private async getSedeActiva(sedeId: string) {
    const sede = await db.sede.findFirst({ where: { id: sedeId, activo: true }, select: { id: true } });
    if (!sede) throw httpError('La sede no existe o está inactiva.', 404);
    return sede;
  }

  async listar(
    user: AuthUser,
    filters: { sedeId?: string | undefined; activo?: boolean | undefined } = {}
  ) {
    const sedeId = resolveSedeIdFilter(user, filters.sedeId);

    const where: Prisma.GrupoWhereInput = {};
    if (sedeId) where.sedeId = sedeId;
    if (filters.activo !== undefined) where.activo = filters.activo;

    return adjuntarBaja(
      EntidadCatalogo.GRUPO,
      await db.grupo.findMany({
        where,
        select: grupoSelect,
        orderBy: { nombre: 'asc' },
      })
    );
  }

  async obtenerPorId(id: string, user: AuthUser) {
    const grupo = await db.grupo.findUnique({ where: { id }, select: grupoSelect });
    if (!grupo) throw httpError('Grupo no encontrado.', 404);
    assertSedeAccess(user, grupo.sedeId);
    return grupo;
  }

  async crear(data: CreateGrupoInput, user: AuthUser) {
    await this.getSedeActiva(data.sedeId);
    assertSedeAccess(user, data.sedeId);

    const activo = data.activo ?? true;
    const ahora = new Date();

    return db.$transaction(async (tx) => {
      const grupo = await tx.grupo.create({
        data: {
          nombre: data.nombre,
          sedeId: data.sedeId,
          activo,
          fechaActivacion: activo ? ahora : null,
          fechaDesactivacion: activo ? null : ahora,
        },
        select: grupoSelect,
      });

      await copiarHorariosSedeAGrupo(tx, data.sedeId, grupo.id);
      return grupo;
    });
  }

  async actualizar(id: string, data: UpdateGrupoInput, user: AuthUser) {
    const grupo = await this.obtenerPorId(id, user);

    if (data.sedeId) {
      await this.getSedeActiva(data.sedeId);
      assertSedeAccess(user, data.sedeId);
    }

    const updateData: Prisma.GrupoUncheckedUpdateInput = {};
    if (data.nombre !== undefined) updateData.nombre = data.nombre;
    if (data.sedeId !== undefined) updateData.sedeId = data.sedeId;
    if (data.activo !== undefined && data.activo !== grupo.activo) {
      Object.assign(updateData, datosCambioActivo(data.activo));
    }

    if (data.sedeId && data.sedeId !== grupo.sedeId) {
      assertSedeAccess(user, data.sedeId);
    }

    const actualizado = await db.grupo.update({ where: { id }, data: updateData, select: grupoSelect });
    if (data.activo === false && grupo.activo) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.GRUPO,
        entidadId: id,
        accion: AccionCatalogo.BAJA,
        nombre: actualizado.nombre,
        realizadoPor: user.id,
      });
    }
    return actualizado;
  }

  async setActivo(
    id: string,
    activo: boolean,
    user: AuthUser,
    accion: AccionCatalogo = AccionCatalogo.BAJA
  ) {
    const grupo = await this.obtenerPorId(id, user);

    if (grupo.activo === activo) return grupo;

    const actualizado = await db.grupo.update({
      where: { id },
      data: datosCambioActivo(activo),
      select: grupoSelect,
    });
    if (activo) return { ...actualizado, bajaRegistro: null };
    const bajaRegistro = await registrarBajaCatalogo({
      entidad: EntidadCatalogo.GRUPO,
      entidadId: id,
      accion,
      nombre: actualizado.nombre,
      realizadoPor: user.id,
    });
    return { ...actualizado, bajaRegistro };
  }

  async eliminar(id: string, user: AuthUser) {
    return this.setActivo(id, false, user, AccionCatalogo.BAJA);
  }
}
