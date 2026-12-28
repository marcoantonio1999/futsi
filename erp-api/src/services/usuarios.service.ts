import type { Prisma } from '@prisma/client';
import db from '../config/database.js';
import { Rol } from '../constants/roles.js';
import type { ListCoachesQuery } from '../schema/usuarios.schema.js';

const coachSelect = {
  id: true,
  email: true,
  nombre: true,
  rol: true,
  sedeId: true,
  activo: true,
  sede: { select: { id: true, nombre: true } },
} satisfies Prisma.UsuarioSelect;

export type CoachPublico = {
  id: string;
  email: string;
  nombre: string;
  rol: 'ENTRENADOR';
  sedeId: string | null;
  sede: { id: string; nombre: string } | null;
  activo: boolean;
};

export class UsuariosService {
  async listarCoaches(query: Partial<ListCoachesQuery> = {}): Promise<CoachPublico[]> {
    const where: Prisma.UsuarioWhereInput = {
      rol: Rol.ENTRENADOR,
      activo: query.activo ?? true,
    };
    if (query.sedeId) where.sedeId = query.sedeId;

    const coaches = await db.usuario.findMany({
      where,
      select: coachSelect,
      orderBy: [{ nombre: 'asc' }],
    });

    return coaches.map((c) => ({
      id: c.id,
      email: c.email,
      nombre: c.nombre,
      rol: 'ENTRENADOR' as const,
      sedeId: c.sedeId,
      sede: c.sede,
      activo: c.activo,
    }));
  }
}
