import { AccionCatalogo, EntidadCatalogo, type ModoDescuento, type Prisma } from '@prisma/client';
import { adjuntarBaja, registrarBajaCatalogo } from './registro-baja-catalogo.service.js';
import {
  CATEGORIAS_CLAVE_INGRESO_TORNEO,
  esCategoriaClaveIngresoTorneo,
} from '../constants/claves-ingreso-torneo.js';
import { requiereSedeAsignada, tieneAccesoMultiSede } from '../constants/roles.js';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import { assertClaveIngresoCodigoDisponible } from '../utils/claveIngresoLookup.js';
import { assertConceptoDeSede, assertSedeAccess, filtroVisibleEnSede } from '../utils/sedeAccess.js';
import { httpError } from '../utils/httpError.js';

const claveSelect = {
  id: true,
  clave: true,
  categoria: true,
  descripcion: true,
  sedeId: true,
  activo: true,
} satisfies Prisma.ClaveIngresoSelect;

export type MontoDescuentoTorneoItem = {
  claveIngreso: Prisma.ClaveIngresoGetPayload<{ select: typeof claveSelect }>;
  modoDescuento: ModoDescuento | null;
  monto: number | null;
  configuradoPor: string | null;
  updatedAt: string | null;
};

export type MontosDescuentoTorneoResponse = {
  sedeId: string;
  montos: MontoDescuentoTorneoItem[];
};

function resolverSedeId(user: AuthUser, sedeId?: string): string {
  if (requiereSedeAsignada(user.rol)) {
    if (!user.sedeId) throw httpError('El usuario no tiene una sede asignada.', 403);
    if (sedeId && sedeId !== user.sedeId) {
      throw httpError('No puedes gestionar descuentos de torneo de otra sede.', 403);
    }
    return user.sedeId;
  }

  if (tieneAccesoMultiSede(user.rol)) {
    if (!sedeId) throw httpError('Debes indicar la sede (sedeId).', 400);
    return sedeId;
  }

  throw httpError('No tienes permisos para esta operación.', 403);
}

export class MontosDescuentoTorneoService {
  async listarClaves(incluirInactivos = false, sedeId?: string) {
    return adjuntarBaja(
      EntidadCatalogo.CLAVE_INGRESO,
      await db.claveIngreso.findMany({
        where: {
          ...(incluirInactivos ? {} : { activo: true }),
          categoria: { in: [...CATEGORIAS_CLAVE_INGRESO_TORNEO] },
          ...(sedeId ? filtroVisibleEnSede(sedeId) : {}),
        },
        select: claveSelect,
        orderBy: { clave: 'asc' },
      })
    );
  }

  async crearClave(
    input: { clave: string; descripcion: string; categoria: string; sedeId?: string | undefined },
    user?: AuthUser
  ) {
    if (!esCategoriaClaveIngresoTorneo(input.categoria)) {
      throw httpError('La categoría no corresponde a un torneo.', 400);
    }
    if (input.sedeId && user) assertSedeAccess(user, input.sedeId);

    await assertClaveIngresoCodigoDisponible(input.clave, input.sedeId ?? null);

    return db.claveIngreso.create({
      data: {
        clave: input.clave,
        categoria: input.categoria,
        descripcion: input.descripcion,
        ...(input.sedeId ? { sedeId: input.sedeId } : {}),
      },
      select: claveSelect,
    });
  }

  async actualizarClave(
    id: string,
    input: {
      clave?: string | undefined;
      descripcion?: string | undefined;
      categoria?: string | undefined;
      activo?: boolean | undefined;
    },
    user?: AuthUser
  ) {
    const clave = await db.claveIngreso.findUnique({
      where: { id },
      select: { id: true, clave: true, categoria: true, activo: true, sedeId: true },
    });
    if (!clave) throw httpError('Clave de ingreso no encontrada.', 404);
    if (user) assertConceptoDeSede(user, clave.sedeId);
    if (!esCategoriaClaveIngresoTorneo(clave.categoria)) {
      throw httpError('La clave no corresponde a un torneo.', 400);
    }
    if (input.categoria && !esCategoriaClaveIngresoTorneo(input.categoria)) {
      throw httpError('La categoría no corresponde a un torneo.', 400);
    }

    if (input.clave && input.clave !== clave.clave) {
      await assertClaveIngresoCodigoDisponible(input.clave, clave.sedeId, id);
    }

    const data: Prisma.ClaveIngresoUpdateInput = {};
    if (input.clave !== undefined) data.clave = input.clave;
    if (input.descripcion !== undefined) data.descripcion = input.descripcion;
    if (input.categoria !== undefined) data.categoria = input.categoria;
    if (input.activo !== undefined) data.activo = input.activo;

    const actualizada = await db.claveIngreso.update({ where: { id }, data, select: claveSelect });
    if (user && input.activo === false && clave.activo) {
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

  async eliminarClave(id: string, user: AuthUser) {
    const clave = await db.claveIngreso.findUnique({
      where: { id },
      select: { id: true, categoria: true, clave: true, activo: true, sedeId: true },
    });
    if (!clave) throw httpError('Clave de ingreso no encontrada.', 404);
    assertConceptoDeSede(user, clave.sedeId);
    if (!esCategoriaClaveIngresoTorneo(clave.categoria)) {
      throw httpError('La clave no corresponde a un torneo.', 400);
    }

    // Baja lógica: conserva los descuentos configurados y el histórico relacionado.
    const actualizada = await db.claveIngreso.update({
      where: { id },
      data: { activo: false },
      select: claveSelect,
    });
    if (clave.activo) {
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

  async listar(user: AuthUser, sedeId?: string): Promise<MontosDescuentoTorneoResponse> {
    const sedeResuelta = resolverSedeId(user, sedeId);
    assertSedeAccess(user, sedeResuelta);

    const sede = await db.sede.findUnique({
      where: { id: sedeResuelta },
      select: { id: true },
    });
    if (!sede) throw httpError('Sede no encontrada.', 404);

    const [claves, montosConfigurados] = await Promise.all([
      this.listarClaves(false, sedeResuelta),
      db.montoDescuentoTorneo.findMany({
        where: { sedeId: sedeResuelta },
        select: {
          claveIngresoId: true,
          modoDescuento: true,
          monto: true,
          configuradoPor: true,
          updatedAt: true,
        },
      }),
    ]);

    const montosPorClave = new Map(
      montosConfigurados.map((m) => [
        m.claveIngresoId,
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
      montos: claves.map((clave) => {
        const configurado = montosPorClave.get(clave.id);
        return {
          claveIngreso: clave,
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
    montos: { claveIngresoId: string; modoDescuento: ModoDescuento; monto: number }[]
  ): Promise<MontosDescuentoTorneoResponse> {
    const sedeResuelta = resolverSedeId(user, sedeId);
    assertSedeAccess(user, sedeResuelta);

    const sede = await db.sede.findUnique({
      where: { id: sedeResuelta },
      select: { id: true },
    });
    if (!sede) throw httpError('Sede no encontrada.', 404);

    const claveIds = [...new Set(montos.map((m) => m.claveIngresoId))];
    const clavesValidas = await db.claveIngreso.findMany({
      where: {
        id: { in: claveIds },
        activo: true,
        categoria: { in: [...CATEGORIAS_CLAVE_INGRESO_TORNEO] },
      },
      select: { id: true },
    });

    if (clavesValidas.length !== claveIds.length) {
      throw httpError(
        'Una o más claves de ingreso no existen, están inactivas o no corresponden a torneos.',
        400
      );
    }

    await db.$transaction(
      montos.map((item) =>
        db.montoDescuentoTorneo.upsert({
          where: {
            sedeId_claveIngresoId: {
              sedeId: sedeResuelta,
              claveIngresoId: item.claveIngresoId,
            },
          },
          create: {
            sedeId: sedeResuelta,
            claveIngresoId: item.claveIngresoId,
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
