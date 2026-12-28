import type { Prisma, TipoNotificacionInApp } from '@prisma/client';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';

type DbClient = Prisma.TransactionClient | typeof db;

export class NotificacionesInAppService {
  async crearMuchas(
    client: DbClient,
    items: Array<{
      usuarioId: string;
      tipo: TipoNotificacionInApp;
      titulo: string;
      mensaje: string;
      referenciaTipo?: string | null;
      referenciaId?: string | null;
      sedeId?: string | null;
    }>
  ) {
    if (items.length === 0) return;
    await client.notificacionInApp.createMany({
      data: items.map((i) => ({
        usuarioId: i.usuarioId,
        tipo: i.tipo,
        titulo: i.titulo,
        mensaje: i.mensaje,
        referenciaTipo: i.referenciaTipo ?? null,
        referenciaId: i.referenciaId ?? null,
        sedeId: i.sedeId ?? null,
      })),
    });
  }

  async listar(user: AuthUser, opts?: { soloNoLeidas?: boolean; limit?: number }) {
    const limit = Math.min(100, Math.max(1, opts?.limit ?? 50));
    const filas = await db.notificacionInApp.findMany({
      where: {
        usuarioId: user.id,
        ...(opts?.soloNoLeidas ? { leida: false } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return filas.map((n) => ({
      id: n.id,
      tipo: n.tipo,
      titulo: n.titulo,
      mensaje: n.mensaje,
      referenciaTipo: n.referenciaTipo,
      referenciaId: n.referenciaId,
      sedeId: n.sedeId,
      leida: n.leida,
      createdAt: n.createdAt.toISOString(),
    }));
  }

  async conteoNoLeidas(user: AuthUser) {
    const noLeidas = await db.notificacionInApp.count({
      where: { usuarioId: user.id, leida: false },
    });
    return { noLeidas };
  }

  async marcarLeida(user: AuthUser, id: string) {
    const n = await db.notificacionInApp.findFirst({
      where: { id, usuarioId: user.id },
      select: { id: true },
    });
    if (!n) throw httpError('Notificación no encontrada.', 404);
    await db.notificacionInApp.update({
      where: { id },
      data: { leida: true },
    });
    return { id, leida: true };
  }

  async marcarTodasLeidas(user: AuthUser) {
    const r = await db.notificacionInApp.updateMany({
      where: { usuarioId: user.id, leida: false },
      data: { leida: true },
    });
    return { actualizadas: r.count };
  }

  async marcarLeidasPorReferencia(
    client: DbClient,
    referenciaTipo: string,
    referenciaId: string
  ) {
    await client.notificacionInApp.updateMany({
      where: { referenciaTipo, referenciaId, leida: false },
      data: { leida: true },
    });
  }
}
