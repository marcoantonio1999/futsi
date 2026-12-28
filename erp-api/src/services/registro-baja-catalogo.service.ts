import { AccionCatalogo, EntidadCatalogo, type Prisma } from '@prisma/client';
import db from '../config/database.js';

export type BajaRegistroVista = {
  accion: AccionCatalogo;
  nombreUsuario: string;
  creadoEn: string;
  comentarios?: string | null;
};

export type HistorialActivoVista = BajaRegistroVista & {
  id: string;
  nombre: string;
};

type DbClient = Prisma.TransactionClient | typeof db;

function aVista(row: {
  accion: AccionCatalogo;
  createdAt: Date;
  comentarios?: string | null;
  usuario: { nombre: string };
}): BajaRegistroVista {
  const comentarios =
    row.comentarios != null && String(row.comentarios).trim()
      ? String(row.comentarios).trim()
      : null;
  return {
    accion: row.accion,
    nombreUsuario: row.usuario.nombre.trim(),
    creadoEn: row.createdAt.toISOString(),
    comentarios,
  };
}

export async function registrarBajaCatalogo(
  input: {
    entidad: EntidadCatalogo;
    entidadId: string;
    accion: AccionCatalogo;
    nombre: string;
    realizadoPor: string;
    referenciaId?: string | null;
    comentarios?: string | null;
  },
  tx: DbClient = db
): Promise<BajaRegistroVista> {
  const comentarios =
    input.comentarios != null && String(input.comentarios).trim()
      ? String(input.comentarios).trim().slice(0, 1000)
      : null;
  const row = await tx.registroBajaCatalogo.create({
    data: {
      entidad: input.entidad,
      entidadId: input.entidadId,
      accion: input.accion,
      nombre: input.nombre.trim().slice(0, 300),
      comentarios,
      referenciaId: input.referenciaId ?? null,
      realizadoPor: input.realizadoPor,
    },
    select: {
      accion: true,
      comentarios: true,
      createdAt: true,
      usuario: { select: { nombre: true } },
    },
  });
  return aVista(row);
}

/** Historial cronológico de activaciones / bajas de una entidad. */
export async function listarHistorialActivoCatalogo(
  entidad: EntidadCatalogo,
  entidadId: string,
  take = 50
): Promise<HistorialActivoVista[]> {
  const rows = await db.registroBajaCatalogo.findMany({
    where: {
      entidad,
      entidadId,
      accion: { in: [AccionCatalogo.BAJA, AccionCatalogo.ACTIVACION, AccionCatalogo.ELIMINACION] },
    },
    orderBy: { createdAt: 'desc' },
    take,
    select: {
      id: true,
      accion: true,
      nombre: true,
      comentarios: true,
      createdAt: true,
      usuario: { select: { nombre: true } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    nombre: row.nombre,
    ...aVista(row),
  }));
}

/** Adjunta la baja o eliminación más reciente de cada id. */
export async function adjuntarBaja<T extends { id: string }>(
  entidad: EntidadCatalogo,
  items: T[]
): Promise<Array<T & { bajaRegistro: BajaRegistroVista | null }>> {
  if (items.length === 0) return [];
  const ids = items.map((item) => item.id);
  const rows = await db.registroBajaCatalogo.findMany({
    where: {
      entidad,
      entidadId: { in: ids },
      // La leyenda de «baja» usa el último evento de inactivación/eliminación.
      accion: { in: [AccionCatalogo.BAJA, AccionCatalogo.ELIMINACION] },
    },
    orderBy: { createdAt: 'desc' },
    select: {
      entidadId: true,
      accion: true,
      comentarios: true,
      createdAt: true,
      usuario: { select: { nombre: true } },
    },
  });
  const latest = new Map<string, BajaRegistroVista>();
  for (const row of rows) {
    if (latest.has(row.entidadId)) continue;
    latest.set(row.entidadId, aVista(row));
  }
  return items.map((item) => ({
    ...item,
    bajaRegistro: latest.get(item.id) ?? null,
  }));
}

export async function listarBajasPorReferencia(
  entidad: EntidadCatalogo,
  referenciaId: string,
  take = 8
): Promise<Array<BajaRegistroVista & { nombre: string }>> {
  const rows = await db.registroBajaCatalogo.findMany({
    where: { entidad, referenciaId },
    orderBy: { createdAt: 'desc' },
    take,
    select: {
      accion: true,
      nombre: true,
      comentarios: true,
      createdAt: true,
      usuario: { select: { nombre: true } },
    },
  });
  return rows.map((row) => ({
    ...aVista(row),
    nombre: row.nombre,
  }));
}
