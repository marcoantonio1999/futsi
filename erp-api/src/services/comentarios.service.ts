import type { Prisma } from '@prisma/client';
import db from '../config/database.js';
import { tieneAccesoMultiSede } from '../constants/roles.js';
import type {
  ActualizarComentarioInput,
  CrearComentarioInput,
} from '../schema/comentario.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';
import { assertSedeAccess } from '../utils/sedeAccess.js';

const comentarioSelect = {
  id: true,
  claseId: true,
  texto: true,
  autorId: true,
  createdAt: true,
  updatedAt: true,
  autor: { select: { id: true, nombre: true } },
} satisfies Prisma.ComentarioSelect;

type ComentarioDb = Prisma.ComentarioGetPayload<{ select: typeof comentarioSelect }>;

export type ComentarioResponse = {
  id: string;
  claseId: string;
  texto: string;
  autorId: string;
  autorNombre: string;
  createdAt: string;
  updatedAt: string;
};

function formatComentario(c: ComentarioDb): ComentarioResponse {
  return {
    id: c.id,
    claseId: c.claseId,
    texto: c.texto,
    autorId: c.autorId,
    autorNombre: c.autor.nombre,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

export class ComentariosService {
  /**
   * Verifica que la clase exista, sea un pase de lista de doble revisión
   * (CHEQUEO) y que el usuario tenga acceso a la sede del grupo.
   */
  private async assertAccesoChequeo(user: AuthUser, claseId: string) {
    const clase = await db.clase.findUnique({
      where: { id: claseId },
      select: { id: true, tipoPase: true, grupo: { select: { sedeId: true } } },
    });
    if (!clase) throw httpError('Clase no encontrada.', 404);
    if (clase.tipoPase !== 'CHEQUEO') {
      throw httpError('Los comentarios solo aplican al pase de lista de doble revisión (chequeo).', 400);
    }
    assertSedeAccess(user, clase.grupo.sedeId);
  }

  async crear(user: AuthUser, input: CrearComentarioInput): Promise<ComentarioResponse> {
    await this.assertAccesoChequeo(user, input.claseId);

    const comentario = await db.comentario.create({
      data: { claseId: input.claseId, texto: input.texto, autorId: user.id },
      select: comentarioSelect,
    });
    return formatComentario(comentario);
  }

  async actualizar(
    user: AuthUser,
    id: string,
    input: ActualizarComentarioInput
  ): Promise<ComentarioResponse> {
    const existente = await db.comentario.findUnique({
      where: { id },
      select: { id: true, autorId: true },
    });
    if (!existente) throw httpError('Comentario no encontrado.', 404);

    // Solo el autor o un rol con acceso multi-sede (ADMIN/CONTADOR/GERENTE_ZONA) puede editarlo.
    if (existente.autorId !== user.id && !tieneAccesoMultiSede(user.rol)) {
      throw httpError('Solo el autor puede editar este comentario.', 403);
    }

    const comentario = await db.comentario.update({
      where: { id },
      data: { texto: input.texto },
      select: comentarioSelect,
    });
    return formatComentario(comentario);
  }

  async eliminar(user: AuthUser, id: string): Promise<void> {
    const existente = await db.comentario.findUnique({
      where: { id },
      select: { id: true, autorId: true },
    });
    if (!existente) throw httpError('Comentario no encontrado.', 404);

    if (existente.autorId !== user.id && !tieneAccesoMultiSede(user.rol)) {
      throw httpError('Solo el autor puede eliminar este comentario.', 403);
    }

    await db.comentario.delete({ where: { id } });
  }

  /** Comentarios de un chequeo (para embeber en la respuesta de doble revisión). */
  async listarPorClase(claseId: string): Promise<ComentarioResponse[]> {
    const comentarios = await db.comentario.findMany({
      where: { claseId },
      select: comentarioSelect,
      orderBy: { createdAt: 'asc' },
    });
    return comentarios.map(formatComentario);
  }
}
