import { AccionCatalogo, EntidadCatalogo, type CategoriaTipoTorneo, type Prisma } from '@prisma/client';
import { requiereSedeAsignada, tieneAccesoMultiSede } from '../constants/roles.js';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import { assertConceptoDeSede, assertSedeAccess, filtroVisibleEnSede } from '../utils/sedeAccess.js';
import { httpError } from '../utils/httpError.js';
import { registrarBajaCatalogo } from './registro-baja-catalogo.service.js';

const tipoSelect = {
  id: true,
  codigo: true,
  descripcion: true,
  categoria: true,
  tipoPago: true,
  sedeId: true,
  activo: true,
} satisfies Prisma.TipoTorneoSelect;

export type MontoTipoTorneoItem = {
  tipoTorneo: Prisma.TipoTorneoGetPayload<{ select: typeof tipoSelect }>;
  monto: number | null;
  configuradoPor: string | null;
  updatedAt: string | null;
};

export type MontosTipoTorneoResponse = {
  sedeId: string;
  montos: MontoTipoTorneoItem[];
};

function resolverSedeId(user: AuthUser, sedeId?: string): string {
  if (requiereSedeAsignada(user.rol)) {
    if (!user.sedeId) throw httpError('El usuario no tiene una sede asignada.', 403);
    if (sedeId && sedeId !== user.sedeId) {
      throw httpError('No puedes gestionar montos de torneo de otra sede.', 403);
    }
    return user.sedeId;
  }

  if (tieneAccesoMultiSede(user.rol)) {
    if (!sedeId) throw httpError('Debes indicar la sede (sedeId).', 400);
    return sedeId;
  }

  throw httpError('No tienes permisos para esta operación.', 403);
}

export class MontosTipoTorneoService {
  async listarTipos(categoria?: CategoriaTipoTorneo, sedeId?: string) {
    return db.tipoTorneo.findMany({
      where: {
        activo: true,
        ...(categoria !== undefined && { categoria }),
        ...(sedeId ? filtroVisibleEnSede(sedeId) : {}),
      },
      select: tipoSelect,
      orderBy: [{ categoria: 'asc' }, { codigo: 'asc' }],
    });
  }

  async listar(
    user: AuthUser,
    sedeId?: string,
    categoria?: CategoriaTipoTorneo
  ): Promise<MontosTipoTorneoResponse> {
    const sedeResuelta = resolverSedeId(user, sedeId);
    assertSedeAccess(user, sedeResuelta);

    const sede = await db.sede.findUnique({
      where: { id: sedeResuelta },
      select: { id: true },
    });
    if (!sede) throw httpError('Sede no encontrada.', 404);

    const filtroCategoria = categoria !== undefined ? { categoria } : {};

    const [tipos, montosConfigurados] = await Promise.all([
      db.tipoTorneo.findMany({
        where: { activo: true, ...filtroCategoria, ...filtroVisibleEnSede(sedeResuelta) },
        select: tipoSelect,
        orderBy: [{ categoria: 'asc' }, { codigo: 'asc' }],
      }),
      db.montoTipoTorneo.findMany({
        where: { sedeId: sedeResuelta },
        select: {
          tipoTorneoId: true,
          monto: true,
          configuradoPor: true,
          updatedAt: true,
          tipoTorneo: { select: { categoria: true } },
        },
      }),
    ]);

    const montosPorTipo = new Map(
      montosConfigurados
        .filter((m) => categoria === undefined || m.tipoTorneo.categoria === categoria)
        .map((m) => [
          m.tipoTorneoId,
          {
            monto: Number(m.monto),
            configuradoPor: m.configuradoPor,
            updatedAt: m.updatedAt.toISOString(),
          },
        ])
    );

    return {
      sedeId: sedeResuelta,
      montos: tipos.map((tipo) => {
        const configurado = montosPorTipo.get(tipo.id);
        return {
          tipoTorneo: tipo,
          monto: configurado?.monto ?? null,
          configuradoPor: configurado?.configuradoPor ?? null,
          updatedAt: configurado?.updatedAt ?? null,
        };
      }),
    };
  }

  async configurar(
    user: AuthUser,
    sedeId: string | undefined,
    montos: { tipoTorneoId: string; monto: number }[]
  ): Promise<MontosTipoTorneoResponse> {
    const sedeResuelta = resolverSedeId(user, sedeId);
    assertSedeAccess(user, sedeResuelta);

    const sede = await db.sede.findUnique({
      where: { id: sedeResuelta },
      select: { id: true },
    });
    if (!sede) throw httpError('Sede no encontrada.', 404);

    const tipoIds = [...new Set(montos.map((m) => m.tipoTorneoId))];
    const tiposValidos = await db.tipoTorneo.findMany({
      where: { id: { in: tipoIds }, activo: true, ...filtroVisibleEnSede(sedeResuelta) },
      select: { id: true },
    });

    if (tiposValidos.length !== tipoIds.length) {
      throw httpError('Uno o más tipos de torneo no existen o están inactivos.', 400);
    }

    await db.$transaction(
      montos.map((item) =>
        db.montoTipoTorneo.upsert({
          where: {
            sedeId_tipoTorneoId: {
              sedeId: sedeResuelta,
              tipoTorneoId: item.tipoTorneoId,
            },
          },
          create: {
            sedeId: sedeResuelta,
            tipoTorneoId: item.tipoTorneoId,
            monto: item.monto,
            configuradoPor: user.id,
          },
          update: {
            monto: item.monto,
            configuradoPor: user.id,
          },
        })
      )
    );

    return this.listar(user, sedeResuelta);
  }

  async actualizarTipo(
    id: string,
    input: { codigo?: string | undefined; descripcion?: string | undefined; activo?: boolean | undefined },
    user: AuthUser
  ) {
    const tipo = await db.tipoTorneo.findUnique({
      where: { id },
      select: tipoSelect,
    });
    if (!tipo) throw httpError('Tipo de torneo no encontrado.', 404);
    assertConceptoDeSede(user, tipo.sedeId);

    if (input.codigo && input.codigo !== tipo.codigo) {
      const { assertCodigoCatalogoSedeDisponible } = await import('../utils/codigoCatalogoSede.js');
      await assertCodigoCatalogoSedeDisponible(
        'tipoTorneo',
        input.codigo,
        tipo.sedeId,
        id
      );
    }

    const actualizado = await db.tipoTorneo.update({
      where: { id },
      data: {
        ...(input.codigo !== undefined && { codigo: input.codigo.toUpperCase() }),
        ...(input.descripcion !== undefined && { descripcion: input.descripcion }),
        ...(input.activo !== undefined && { activo: input.activo }),
      },
      select: tipoSelect,
    });
    if (input.activo === false && tipo.activo) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.TIPO_TORNEO,
        entidadId: id,
        accion: AccionCatalogo.BAJA,
        nombre: actualizado.codigo,
        realizadoPor: user.id,
      });
    }
    return actualizado;
  }

  async eliminarTipo(id: string, user: AuthUser) {
    const tipo = await db.tipoTorneo.findUnique({
      where: { id },
      select: { id: true, sedeId: true, activo: true },
    });
    if (!tipo) throw httpError('Tipo de torneo no encontrado.', 404);
    assertConceptoDeSede(user, tipo.sedeId);
    const actualizado = await db.tipoTorneo.update({
      where: { id },
      data: { activo: false },
      select: tipoSelect,
    });
    if (tipo.activo) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.TIPO_TORNEO,
        entidadId: id,
        accion: AccionCatalogo.BAJA,
        nombre: actualizado.codigo,
        realizadoPor: user.id,
      });
    }
    return actualizado;
  }
}
