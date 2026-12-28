import { AccionCatalogo, EntidadCatalogo, type ModoDescuento, type Prisma } from '@prisma/client';
import { adjuntarBaja, registrarBajaCatalogo } from './registro-baja-catalogo.service.js';
import { requiereSedeAsignada, tieneAccesoMultiSede } from '../constants/roles.js';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import { assertConceptoDeSede, assertSedeAccess, filtroVisibleEnSede } from '../utils/sedeAccess.js';
import { httpError } from '../utils/httpError.js';

const tipoSelect = {
  id: true,
  codigo: true,
  descripcion: true,
  sedeId: true,
  activo: true,
} satisfies Prisma.TipoDescuentoSelect;

export type MontoDescuentoItem = {
  tipoDescuento: Prisma.TipoDescuentoGetPayload<{ select: typeof tipoSelect }>;
  modoDescuento: ModoDescuento | null;
  monto: number | null;
  configuradoPor: string | null;
  updatedAt: string | null;
};

export type MontosDescuentoResponse = {
  sedeId: string;
  montos: MontoDescuentoItem[];
};

function resolverSedeId(user: AuthUser, sedeId?: string): string {
  if (requiereSedeAsignada(user.rol)) {
    if (!user.sedeId) throw httpError('El usuario no tiene una sede asignada.', 403);
    if (sedeId && sedeId !== user.sedeId) {
      throw httpError('No puedes gestionar montos de descuento de otra sede.', 403);
    }
    return user.sedeId;
  }

  if (tieneAccesoMultiSede(user.rol)) {
    if (!sedeId) throw httpError('Debes indicar la sede (sedeId).', 400);
    return sedeId;
  }

  throw httpError('No tienes permisos para esta operación.', 403);
}

export type TipoDescuentoConMonto = {
  id: string;
  codigo: string;
  descripcion: string;
  activo: boolean;
  modoDescuento: ModoDescuento | null;
  monto: number | null;
  sedeId: string | null;
};

export class MontosDescuentoService {
  async listarTipos(
    user?: AuthUser,
    sedeId?: string,
    incluirInactivos = false
  ): Promise<TipoDescuentoConMonto[]> {
    let sedeResuelta: string | null = null;
    if (user) {
      if (requiereSedeAsignada(user.rol) && user.sedeId) {
        sedeResuelta = resolverSedeId(user, sedeId);
      } else if (tieneAccesoMultiSede(user.rol) && sedeId) {
        sedeResuelta = resolverSedeId(user, sedeId);
      }
      if (sedeResuelta) assertSedeAccess(user, sedeResuelta);
    }

    const tipos = await db.tipoDescuento.findMany({
      where: {
        ...(incluirInactivos ? {} : { activo: true }),
        ...(sedeResuelta ? filtroVisibleEnSede(sedeResuelta) : {}),
      },
      select: tipoSelect,
      orderBy: { codigo: 'asc' },
    });

    if (!sedeResuelta) {
      return adjuntarBaja(
        EntidadCatalogo.DESCUENTO,
        tipos.map((t) => ({
          ...t,
          modoDescuento: null,
          monto: null,
          sedeId: null,
        }))
      );
    }

    const montosConfigurados = await db.montoDescuento.findMany({
      where: { sedeId: sedeResuelta },
      select: {
        tipoDescuentoId: true,
        modoDescuento: true,
        monto: true,
      },
    });

    const montosPorTipo = new Map(
      montosConfigurados.map((m) => [
        m.tipoDescuentoId,
        { modoDescuento: m.modoDescuento, monto: Number(m.monto) },
      ])
    );

    return adjuntarBaja(
      EntidadCatalogo.DESCUENTO,
      tipos.map((t) => {
        const cfg = montosPorTipo.get(t.id);
        return {
          ...t,
          modoDescuento: cfg?.modoDescuento ?? null,
          monto: cfg?.monto ?? null,
          sedeId: sedeResuelta,
        };
      })
    );
  }

  async crearTipo(
    input: { codigo: string; descripcion: string; sedeId?: string | undefined },
    user?: AuthUser
  ) {
    if (input.sedeId && user) assertSedeAccess(user, input.sedeId);
    const { assertCodigoCatalogoSedeDisponible } = await import('../utils/codigoCatalogoSede.js');
    await assertCodigoCatalogoSedeDisponible(
      'tipoDescuento',
      input.codigo,
      input.sedeId ?? null
    );

    return db.tipoDescuento.create({
      data: {
        codigo: input.codigo,
        descripcion: input.descripcion,
        ...(input.sedeId ? { sedeId: input.sedeId } : {}),
      },
      select: tipoSelect,
    });
  }

  async actualizarTipo(
    id: string,
    input: { codigo?: string | undefined; descripcion?: string | undefined; activo?: boolean | undefined },
    user?: AuthUser
  ) {
    const tipo = await db.tipoDescuento.findUnique({
      where: { id },
      select: { id: true, codigo: true, descripcion: true, activo: true, sedeId: true },
    });
    if (!tipo) throw httpError('Tipo de descuento no encontrado.', 404);
    if (user) assertConceptoDeSede(user, tipo.sedeId);

    if (input.codigo && input.codigo !== tipo.codigo) {
      const { assertCodigoCatalogoSedeDisponible } = await import('../utils/codigoCatalogoSede.js');
      await assertCodigoCatalogoSedeDisponible(
        'tipoDescuento',
        input.codigo,
        tipo.sedeId,
        id
      );
    }

    const data: Prisma.TipoDescuentoUpdateInput = {};
    if (input.codigo !== undefined) data.codigo = input.codigo;
    if (input.descripcion !== undefined) data.descripcion = input.descripcion;
    if (input.activo !== undefined) data.activo = input.activo;

    const actualizado = await db.tipoDescuento.update({ where: { id }, data, select: tipoSelect });
    if (user && input.activo === false && tipo.activo) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.DESCUENTO,
        entidadId: id,
        accion: AccionCatalogo.BAJA,
        nombre: actualizado.codigo,
        realizadoPor: user.id,
      });
    }
    return actualizado;
  }

  async eliminarTipo(id: string, user: AuthUser) {
    const tipo = await db.tipoDescuento.findUnique({
      where: { id },
      select: { id: true, codigo: true, activo: true, sedeId: true },
    });
    if (!tipo) throw httpError('Tipo de descuento no encontrado.', 404);
    assertConceptoDeSede(user, tipo.sedeId);

    // Baja lógica: conserva los montos configurados y el histórico relacionado.
    const actualizado = await db.tipoDescuento.update({
      where: { id },
      data: { activo: false },
      select: tipoSelect,
    });
    if (tipo.activo) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.DESCUENTO,
        entidadId: id,
        accion: AccionCatalogo.BAJA,
        nombre: actualizado.codigo,
        realizadoPor: user.id,
      });
    }
    return actualizado;
  }

  async listar(user: AuthUser, sedeId?: string): Promise<MontosDescuentoResponse> {
    const sedeResuelta = resolverSedeId(user, sedeId);
    assertSedeAccess(user, sedeResuelta);

    const sede = await db.sede.findUnique({
      where: { id: sedeResuelta },
      select: { id: true },
    });
    if (!sede) throw httpError('Sede no encontrada.', 404);

    const [tipos, montosConfigurados] = await Promise.all([
      db.tipoDescuento.findMany({
        where: { activo: true, ...filtroVisibleEnSede(sedeResuelta) },
        select: tipoSelect,
        orderBy: { codigo: 'asc' },
      }),
      db.montoDescuento.findMany({
        where: { sedeId: sedeResuelta },
        select: {
          tipoDescuentoId: true,
          modoDescuento: true,
          monto: true,
          configuradoPor: true,
          updatedAt: true,
        },
      }),
    ]);

    const montosPorTipo = new Map(
      montosConfigurados.map((m) => [
        m.tipoDescuentoId,
        {
          modoDescuento: m.modoDescuento,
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
          tipoDescuento: tipo,
          modoDescuento: configurado?.modoDescuento ?? null,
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
    montos: { tipoDescuentoId: string; modoDescuento: ModoDescuento; monto: number }[]
  ): Promise<MontosDescuentoResponse> {
    const sedeResuelta = resolverSedeId(user, sedeId);
    assertSedeAccess(user, sedeResuelta);

    const sede = await db.sede.findUnique({
      where: { id: sedeResuelta },
      select: { id: true },
    });
    if (!sede) throw httpError('Sede no encontrada.', 404);

    const tipoIds = [...new Set(montos.map((m) => m.tipoDescuentoId))];
    const tiposValidos = await db.tipoDescuento.findMany({
      where: { id: { in: tipoIds }, activo: true },
      select: { id: true },
    });

    if (tiposValidos.length !== tipoIds.length) {
      throw httpError('Uno o más tipos de descuento no existen o están inactivos.', 400);
    }

    await db.$transaction(
      montos.map((item) =>
        db.montoDescuento.upsert({
          where: {
            sedeId_tipoDescuentoId: {
              sedeId: sedeResuelta,
              tipoDescuentoId: item.tipoDescuentoId,
            },
          },
          create: {
            sedeId: sedeResuelta,
            tipoDescuentoId: item.tipoDescuentoId,
            modoDescuento: item.modoDescuento,
            monto: item.monto,
            configuradoPor: user.id,
          },
          update: {
            modoDescuento: item.modoDescuento,
            monto: item.monto,
            configuradoPor: user.id,
          },
        })
      )
    );

    return this.listar(user, sedeResuelta);
  }
}
