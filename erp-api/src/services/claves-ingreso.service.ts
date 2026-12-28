import { AccionCatalogo, EntidadCatalogo, type Prisma } from '@prisma/client';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import {
  assertClaveIngresoCodigoDisponible,
  resolverClaveIngresoPorCodigo,
} from '../utils/claveIngresoLookup.js';
import { httpError } from '../utils/httpError.js';
import { assertConceptoDeSede, assertSedeAccess, filtroVisibleEnSede } from '../utils/sedeAccess.js';
import { adjuntarBaja, registrarBajaCatalogo } from './registro-baja-catalogo.service.js';

const clasificacionSelect = {
  id: true,
  nombre: true,
  orden: true,
} satisfies Prisma.ClasificacionConceptoSelect;

const claveSelect = {
  id: true,
  clave: true,
  categoria: true,
  descripcion: true,
  ambito: true,
  sedeId: true,
  clasificacionId: true,
  clasificacion: { select: clasificacionSelect },
  activo: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ClaveIngresoSelect;

export type ClaveIngresoResponse = Prisma.ClaveIngresoGetPayload<{ select: typeof claveSelect }>;

type CreateInput = {
  clave: string;
  categoria: string;
  descripcion: string;
  ambito?: 'ACADEMIA' | 'TORNEO' | 'AMBOS' | undefined;
  activo?: boolean | undefined;
  sedeId?: string | undefined;
  clasificacionId?: string | undefined;
};

type UpdateInput = Partial<CreateInput>;

export class ClavesIngresoService {
  async listarClasificaciones() {
    return db.clasificacionConcepto.findMany({
      where: { activo: true },
      select: clasificacionSelect,
      orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
    });
  }

  private async exigirClasificacion(id: string) {
    const clasificacion = await db.clasificacionConcepto.findFirst({
      where: { id, activo: true },
      select: { id: true },
    });
    if (!clasificacion) throw httpError('Clasificación no encontrada.', 404);
    return clasificacion;
  }

  async listar(
    filters: {
      activo?: boolean | undefined;
      ambito?: 'ACADEMIA' | 'TORNEO' | 'AMBOS' | undefined;
      sedeId?: string | undefined;
    } = {},
    user?: AuthUser
  ) {
    if (filters.sedeId && user) assertSedeAccess(user, filters.sedeId);
    const where: Prisma.ClaveIngresoWhereInput = {};
    if (filters.activo !== undefined) where.activo = filters.activo;
    if (filters.sedeId) Object.assign(where, filtroVisibleEnSede(filters.sedeId));
    if (filters.ambito === 'ACADEMIA') {
      where.ambito = { in: ['ACADEMIA', 'AMBOS'] };
    } else if (filters.ambito === 'TORNEO') {
      where.ambito = { in: ['TORNEO', 'AMBOS'] };
    } else if (filters.ambito === 'AMBOS') {
      where.ambito = 'AMBOS';
    }

    return adjuntarBaja(
      EntidadCatalogo.CLAVE_INGRESO,
      await db.claveIngreso.findMany({
        where,
        select: claveSelect,
        orderBy: { clave: 'asc' },
      })
    );
  }

  async obtenerPorId(id: string): Promise<ClaveIngresoResponse> {
    const clave = await db.claveIngreso.findUnique({ where: { id }, select: claveSelect });
    if (!clave) throw httpError('Clave de ingreso no encontrada.', 404);
    return clave;
  }

  async resolverPorClave(
    clave: string,
    sedeId?: string | null
  ): Promise<ClaveIngresoResponse | null> {
    const resuelta = await resolverClaveIngresoPorCodigo(clave, sedeId);
    if (!resuelta || !resuelta.activo) return null;
    return this.obtenerPorId(resuelta.id);
  }

  async crear(data: CreateInput, user?: AuthUser): Promise<ClaveIngresoResponse> {
    const claveNormalizada = data.clave.toUpperCase().trim();
    if (data.sedeId) {
      if (user) assertSedeAccess(user, data.sedeId);
      const sede = await db.sede.findUnique({ where: { id: data.sedeId }, select: { id: true } });
      if (!sede) throw httpError('Sede no encontrada.', 404);
    }

    await assertClaveIngresoCodigoDisponible(claveNormalizada, data.sedeId ?? null);
    if (!data.clasificacionId) throw httpError('Debes indicar la clasificación del concepto.', 400);
    await this.exigirClasificacion(data.clasificacionId);

    return db.claveIngreso.create({
      data: {
        clave: claveNormalizada,
        categoria: data.categoria,
        descripcion: data.descripcion,
        ambito: data.ambito ?? 'AMBOS',
        activo: data.activo ?? true,
        clasificacionId: data.clasificacionId,
        ...(data.sedeId ? { sedeId: data.sedeId } : {}),
      },
      select: claveSelect,
    });
  }

  async actualizar(id: string, data: UpdateInput, user?: AuthUser): Promise<ClaveIngresoResponse> {
    const previa = await this.obtenerPorId(id);
    if (user) assertConceptoDeSede(user, previa.sedeId);

    if (data.clave) {
      const claveNormalizada = data.clave.toUpperCase().trim();
      await assertClaveIngresoCodigoDisponible(claveNormalizada, previa.sedeId, id);
    }

    const updateData: Prisma.ClaveIngresoUpdateInput = {};
    if (data.clave !== undefined) updateData.clave = data.clave.toUpperCase().trim();
    if (data.categoria !== undefined) updateData.categoria = data.categoria;
    if (data.descripcion !== undefined) updateData.descripcion = data.descripcion;
    if (data.ambito !== undefined) updateData.ambito = data.ambito;
    if (data.activo !== undefined) updateData.activo = data.activo;
    if (data.clasificacionId !== undefined) {
      await this.exigirClasificacion(data.clasificacionId);
      updateData.clasificacion = { connect: { id: data.clasificacionId } };
    }

    const actualizada = await db.claveIngreso.update({
      where: { id },
      data: updateData,
      select: claveSelect,
    });
    if (user && data.activo === false && previa.activo) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.CLAVE_INGRESO,
        entidadId: id,
        accion: AccionCatalogo.BAJA,
        nombre: actualizada.clave,
        realizadoPor: user.id,
      });
    }
    return actualizada;
  }

  async eliminar(id: string, user: AuthUser): Promise<ClaveIngresoResponse> {
    const previa = await this.obtenerPorId(id);
    assertConceptoDeSede(user, previa.sedeId);
    const actualizada = await db.claveIngreso.update({
      where: { id },
      data: { activo: false },
      select: claveSelect,
    });
    if (previa.activo) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.CLAVE_INGRESO,
        entidadId: id,
        accion: AccionCatalogo.BAJA,
        nombre: actualizada.clave,
        realizadoPor: user.id,
      });
    }
    return actualizada;
  }
}
