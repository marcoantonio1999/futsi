import { AccionCatalogo, EntidadCatalogo, type Prisma } from '@prisma/client';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';
import { adjuntarBaja, registrarBajaCatalogo } from './registro-baja-catalogo.service.js';

const claveSelect = {
  id: true,
  clave: true,
  categoria: true,
  descripcion: true,
  activo: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ClaveEgresoSelect;

export type ClaveEgresoResponse = Prisma.ClaveEgresoGetPayload<{ select: typeof claveSelect }>;

type CreateInput = {
  clave: string;
  categoria: string;
  descripcion: string;
  activo?: boolean | undefined;
};

type UpdateInput = Partial<CreateInput>;

export class ClavesEgresoService {
  async listar(filters: { activo?: boolean | undefined } = {}) {
    const where: Prisma.ClaveEgresoWhereInput = {};
    if (filters.activo !== undefined) where.activo = filters.activo;

    return adjuntarBaja(
      EntidadCatalogo.CLAVE_EGRESO,
      await db.claveEgreso.findMany({
        where,
        select: claveSelect,
        orderBy: { clave: 'asc' },
      })
    );
  }

  async obtenerPorId(id: string): Promise<ClaveEgresoResponse> {
    const clave = await db.claveEgreso.findUnique({ where: { id }, select: claveSelect });
    if (!clave) throw httpError('Clave de egreso no encontrada.', 404);
    return clave;
  }

  async resolverPorClave(clave: string): Promise<ClaveEgresoResponse | null> {
    return db.claveEgreso.findFirst({
      where: { clave: clave.toUpperCase().trim(), activo: true },
      select: claveSelect,
    });
  }

  async crear(data: CreateInput): Promise<ClaveEgresoResponse> {
    const claveNormalizada = data.clave.toUpperCase().trim();

    const existente = await db.claveEgreso.findUnique({
      where: { clave: claveNormalizada },
      select: { id: true },
    });
    if (existente) throw httpError(`La clave "${claveNormalizada}" ya está registrada.`, 409);

    return db.claveEgreso.create({
      data: {
        clave: claveNormalizada,
        categoria: data.categoria,
        descripcion: data.descripcion,
        activo: data.activo ?? true,
      },
      select: claveSelect,
    });
  }

  async actualizar(id: string, data: UpdateInput, user?: AuthUser): Promise<ClaveEgresoResponse> {
    const previa = await this.obtenerPorId(id);

    if (data.clave) {
      const claveNormalizada = data.clave.toUpperCase().trim();
      const duplicada = await db.claveEgreso.findFirst({
        where: { clave: claveNormalizada, NOT: { id } },
        select: { id: true },
      });
      if (duplicada) throw httpError(`La clave "${claveNormalizada}" ya está registrada.`, 409);
    }

    const updateData: Prisma.ClaveEgresoUpdateInput = {};
    if (data.clave !== undefined) updateData.clave = data.clave.toUpperCase().trim();
    if (data.categoria !== undefined) updateData.categoria = data.categoria;
    if (data.descripcion !== undefined) updateData.descripcion = data.descripcion;
    if (data.activo !== undefined) updateData.activo = data.activo;

    const actualizada = await db.claveEgreso.update({
      where: { id },
      data: updateData,
      select: claveSelect,
    });
    if (user && data.activo === false && previa.activo) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.CLAVE_EGRESO,
        entidadId: id,
        accion: AccionCatalogo.BAJA,
        nombre: actualizada.clave,
        realizadoPor: user.id,
      });
    }
    return actualizada;
  }

  async eliminar(id: string, user: AuthUser): Promise<ClaveEgresoResponse> {
    const previa = await this.obtenerPorId(id);
    const actualizada = await db.claveEgreso.update({
      where: { id },
      data: { activo: false },
      select: claveSelect,
    });
    if (previa.activo) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.CLAVE_EGRESO,
        entidadId: id,
        accion: AccionCatalogo.BAJA,
        nombre: actualizada.clave,
        realizadoPor: user.id,
      });
    }
    return actualizada;
  }
}
