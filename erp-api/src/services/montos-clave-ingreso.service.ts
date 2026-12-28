import type { Prisma } from '@prisma/client';
import { requiereSedeAsignada, tieneAccesoMultiSede } from '../constants/roles.js';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import { assertSedeAccess, filtroVisibleEnSede } from '../utils/sedeAccess.js';
import { httpError } from '../utils/httpError.js';
import { invalidarCacheTarifaMensualSede } from '../utils/tarifa-mensual-sede.js';

const claveSelect = {
  id: true,
  clave: true,
  categoria: true,
  descripcion: true,
  ambito: true,
  sedeId: true,
  activo: true,
  clasificacionId: true,
  clasificacion: { select: { id: true, nombre: true, orden: true } },
} satisfies Prisma.ClaveIngresoSelect;

export type MontoClaveIngresoItem = {
  claveIngreso: Prisma.ClaveIngresoGetPayload<{ select: typeof claveSelect }>;
  monto: number | null;
  configuradoPor: string | null;
  updatedAt: string | null;
};

export type MontosClaveIngresoResponse = {
  sedeId: string;
  montos: MontoClaveIngresoItem[];
};

function resolverSedeId(user: AuthUser, sedeId?: string): string {
  if (requiereSedeAsignada(user.rol)) {
    if (!user.sedeId) throw httpError('El usuario no tiene una sede asignada.', 403);
    if (sedeId && sedeId !== user.sedeId) {
      throw httpError('No puedes gestionar montos de otra sede.', 403);
    }
    return user.sedeId;
  }

  if (tieneAccesoMultiSede(user.rol)) {
    if (!sedeId) throw httpError('Debes indicar la sede (sedeId).', 400);
    return sedeId;
  }

  throw httpError('No tienes permisos para esta operación.', 403);
}

export class MontosClaveIngresoService {
  async listar(user: AuthUser, sedeId?: string): Promise<MontosClaveIngresoResponse> {
    const sedeResuelta = resolverSedeId(user, sedeId);
    assertSedeAccess(user, sedeResuelta);

    const sede = await db.sede.findUnique({
      where: { id: sedeResuelta },
      select: { id: true },
    });
    if (!sede) throw httpError('Sede no encontrada.', 404);

    const [claves, montosConfigurados] = await Promise.all([
      db.claveIngreso.findMany({
        where: { activo: true, ...filtroVisibleEnSede(sedeResuelta) },
        select: claveSelect,
        orderBy: { clave: 'asc' },
      }),
      db.montoClaveIngreso.findMany({
        where: { sedeId: sedeResuelta },
        select: {
          claveIngresoId: true,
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
    montos: { claveIngresoId: string; monto: number }[]
  ): Promise<MontosClaveIngresoResponse> {
    const sedeResuelta = resolverSedeId(user, sedeId);
    assertSedeAccess(user, sedeResuelta);

    const sede = await db.sede.findUnique({
      where: { id: sedeResuelta },
      select: { id: true },
    });
    if (!sede) throw httpError('Sede no encontrada.', 404);

    const claveIds = [...new Set(montos.map((m) => m.claveIngresoId))];
    const clavesValidas = await db.claveIngreso.findMany({
      where: { id: { in: claveIds }, activo: true, ...filtroVisibleEnSede(sedeResuelta) },
      select: { id: true },
    });

    if (clavesValidas.length !== claveIds.length) {
      throw httpError('Una o más claves de ingreso no existen o están inactivas.', 400);
    }

    await db.$transaction(
      montos.map((item) =>
        db.montoClaveIngreso.upsert({
          where: {
            sedeId_claveIngresoId: {
              sedeId: sedeResuelta,
              claveIngresoId: item.claveIngresoId,
            },
          },
          create: {
            sedeId: sedeResuelta,
            claveIngresoId: item.claveIngresoId,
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

    invalidarCacheTarifaMensualSede(sedeResuelta);

    return this.listar(user, sedeResuelta);
  }
}
