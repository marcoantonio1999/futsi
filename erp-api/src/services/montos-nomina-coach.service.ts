import bcrypt from 'bcryptjs';
import { Rol } from '../constants/roles.js';
import { requiereSedeAsignada, tieneAccesoMultiSede } from '../constants/roles.js';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import { assertSedeAccess } from '../utils/sedeAccess.js';
import { httpError } from '../utils/httpError.js';
import { generarClaveAleatoria } from '../utils/generar-clave.js';
import { rubrosNominaDesdeInput } from '../schema/montos-nomina-coach.schema.js';

export type MontoNominaCoachItem = {
  entrenadorId: string;
  nombre: string;
  email: string;
  activo: boolean;
  sedeAsignadaId: string | null;
  sedeAsignadaNombre: string | null;
  /** Total = sueldo + sueldoExtra + viaticos. */
  monto: number | null;
  sueldo: number | null;
  sueldoExtra: number | null;
  viaticos: number | null;
  notas: string | null;
  configuradoPor: string | null;
  updatedAt: string | null;
  /** True cuando ya está en el catálogo de la sede (fila MontoNominaCoach). */
  enCatalogo: boolean;
};

export type DisponibleNominaCoachItem = {
  entrenadorId: string;
  nombre: string;
  email: string;
  sedeAsignadaId: string | null;
  sedeAsignadaNombre: string | null;
};

export type MontosNominaCoachResponse = {
  sedeId: string;
  /** @deprecated Usar `catalogo`. Se mantiene por compatibilidad. */
  montos: MontoNominaCoachItem[];
  catalogo: MontoNominaCoachItem[];
  disponibles: DisponibleNominaCoachItem[];
};

type RubrosInput = {
  entrenadorId: string;
  monto?: number;
  sueldo?: number;
  sueldoExtra?: number;
  viaticos?: number;
  nombre?: string;
  notas?: string | null | undefined;
};

function resolverSedeId(user: AuthUser, sedeId?: string): string {
  if (requiereSedeAsignada(user.rol)) {
    if (!user.sedeId) throw httpError('El usuario no tiene una sede asignada.', 403);
    if (sedeId && sedeId !== user.sedeId) {
      throw httpError('No puedes gestionar nóminas de otra sede.', 403);
    }
    return user.sedeId;
  }

  if (tieneAccesoMultiSede(user.rol)) {
    if (!sedeId) throw httpError('Debes indicar la sede (sedeId).', 400);
    return sedeId;
  }

  throw httpError('No tienes permisos para esta operación.', 403);
}

function itemDesdeFila(m: {
  entrenadorId: string;
  monto: { toString(): string } | number;
  sueldo: { toString(): string } | number;
  sueldoExtra: { toString(): string } | number;
  viaticos: { toString(): string } | number;
  notas: string | null;
  configuradoPor: string;
  updatedAt: Date;
  entrenador: {
    id: string;
    nombre: string;
    email: string;
    activo: boolean;
    sedeId: string | null;
    sede: { id: string; nombre: string } | null;
  };
}): MontoNominaCoachItem {
  const coach = m.entrenador;
  return {
    entrenadorId: coach.id,
    nombre: coach.nombre,
    email: coach.email,
    activo: coach.activo,
    sedeAsignadaId: coach.sedeId,
    sedeAsignadaNombre: coach.sede?.nombre ?? null,
    monto: Number(m.monto),
    sueldo: Number(m.sueldo),
    sueldoExtra: Number(m.sueldoExtra),
    viaticos: Number(m.viaticos),
    notas: m.notas,
    configuradoPor: m.configuradoPor,
    updatedAt: m.updatedAt.toISOString(),
    enCatalogo: true,
  };
}

export class MontosNominaCoachService {
  async listar(user: AuthUser, sedeId?: string): Promise<MontosNominaCoachResponse> {
    const sedeResuelta = resolverSedeId(user, sedeId);
    assertSedeAccess(user, sedeResuelta);

    const sede = await db.sede.findUnique({
      where: { id: sedeResuelta },
      select: { id: true },
    });
    if (!sede) throw httpError('Sede no encontrada.', 404);

    const [coaches, montosConfigurados] = await Promise.all([
      db.usuario.findMany({
        where: {
          rol: Rol.ENTRENADOR,
          activo: true,
          OR: [{ sedeId: sedeResuelta }, { sedeId: null }],
        },
        select: {
          id: true,
          nombre: true,
          email: true,
          activo: true,
          sedeId: true,
          sede: { select: { id: true, nombre: true } },
        },
        orderBy: { nombre: 'asc' },
      }),
      db.montoNominaCoach.findMany({
        where: { sedeId: sedeResuelta },
        select: {
          entrenadorId: true,
          monto: true,
          sueldo: true,
          sueldoExtra: true,
          viaticos: true,
          notas: true,
          configuradoPor: true,
          updatedAt: true,
          entrenador: {
            select: {
              id: true,
              nombre: true,
              email: true,
              activo: true,
              sedeId: true,
              sede: { select: { id: true, nombre: true } },
            },
          },
        },
      }),
    ]);

    const montosPorCoach = new Map(montosConfigurados.map((m) => [m.entrenadorId, m]));

    const catalogo: MontoNominaCoachItem[] = montosConfigurados
      .map((m) => itemDesdeFila(m))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

    const disponibles: DisponibleNominaCoachItem[] = coaches
      .filter((c) => !montosPorCoach.has(c.id))
      .sort((a, b) => {
        const aLocal = a.sedeId === sedeResuelta ? 0 : 1;
        const bLocal = b.sedeId === sedeResuelta ? 0 : 1;
        if (aLocal !== bLocal) return aLocal - bLocal;
        return a.nombre.localeCompare(b.nombre, 'es');
      })
      .map((c) => ({
        entrenadorId: c.id,
        nombre: c.nombre,
        email: c.email,
        sedeAsignadaId: c.sedeId,
        sedeAsignadaNombre: c.sede?.nombre ?? null,
      }));

    const montosLegacy: MontoNominaCoachItem[] = [
      ...catalogo,
      ...disponibles.map((d) => ({
        entrenadorId: d.entrenadorId,
        nombre: d.nombre,
        email: d.email,
        activo: true,
        sedeAsignadaId: d.sedeAsignadaId,
        sedeAsignadaNombre: d.sedeAsignadaNombre,
        monto: null,
        sueldo: null,
        sueldoExtra: null,
        viaticos: null,
        notas: null,
        configuradoPor: null,
        updatedAt: null,
        enCatalogo: false,
      })),
    ];

    return {
      sedeId: sedeResuelta,
      montos: montosLegacy,
      catalogo,
      disponibles,
    };
  }

  async configurar(
    user: AuthUser,
    sedeId: string | undefined,
    montos: RubrosInput[]
  ): Promise<MontosNominaCoachResponse> {
    const sedeResuelta = resolverSedeId(user, sedeId);
    assertSedeAccess(user, sedeResuelta);

    const sede = await db.sede.findUnique({
      where: { id: sedeResuelta },
      select: { id: true },
    });
    if (!sede) throw httpError('Sede no encontrada.', 404);

    const coachIds = [...new Set(montos.map((m) => m.entrenadorId))];
    if (coachIds.length !== montos.length) {
      throw httpError('No puede haber coaches duplicados en la solicitud.', 400);
    }

    const coachesValidos = await db.usuario.findMany({
      where: {
        id: { in: coachIds },
        rol: Rol.ENTRENADOR,
        activo: true,
      },
      select: { id: true },
    });

    if (coachesValidos.length !== coachIds.length) {
      throw httpError('Uno o más coaches no existen, no son entrenadores o están inactivos.', 400);
    }

    await db.$transaction(async (tx) => {
      for (const item of montos) {
        const rubros = rubrosNominaDesdeInput(item);
        const notas =
          item.notas === undefined ? undefined : item.notas?.trim() ? item.notas.trim() : null;
        const nombre = item.nombre?.trim();
        if (nombre) {
          await tx.usuario.update({
            where: { id: item.entrenadorId },
            data: { nombre },
          });
        }
        await tx.montoNominaCoach.upsert({
          where: {
            sedeId_entrenadorId: {
              sedeId: sedeResuelta,
              entrenadorId: item.entrenadorId,
            },
          },
          create: {
            sedeId: sedeResuelta,
            entrenadorId: item.entrenadorId,
            monto: rubros.monto,
            sueldo: rubros.sueldo,
            sueldoExtra: rubros.sueldoExtra,
            viaticos: rubros.viaticos,
            notas: notas ?? null,
            configuradoPor: user.id,
          },
          update: {
            monto: rubros.monto,
            sueldo: rubros.sueldo,
            sueldoExtra: rubros.sueldoExtra,
            viaticos: rubros.viaticos,
            configuradoPor: user.id,
            ...(notas !== undefined ? { notas } : {}),
          },
        });
      }
    });

    return this.listar(user, sedeResuelta);
  }

  async eliminar(
    user: AuthUser,
    entrenadorId: string,
    sedeId?: string
  ): Promise<MontosNominaCoachResponse> {
    const sedeResuelta = resolverSedeId(user, sedeId);
    assertSedeAccess(user, sedeResuelta);

    const row = await db.montoNominaCoach.findUnique({
      where: {
        sedeId_entrenadorId: { sedeId: sedeResuelta, entrenadorId },
      },
      select: { id: true },
    });
    if (!row) throw httpError('El coach no está en el catálogo de esta sede.', 404);

    await db.montoNominaCoach.delete({ where: { id: row.id } });
    return this.listar(user, sedeResuelta);
  }

  /**
   * Alta de coach (usuario ENTRENADOR) + rubros de nómina en el catálogo de la sede.
   */
  async registrarCoach(
    user: AuthUser,
    input: {
      sedeId?: string;
      nombre: string;
      email: string;
      password?: string;
      monto?: number;
      sueldo?: number;
      sueldoExtra?: number;
      viaticos?: number;
      notas?: string | null;
    }
  ): Promise<MontosNominaCoachResponse & { passwordTemporal?: string; entrenadorId: string }> {
    const sedeResuelta = resolverSedeId(user, input.sedeId);
    assertSedeAccess(user, sedeResuelta);

    const sede = await db.sede.findUnique({
      where: { id: sedeResuelta },
      select: { id: true, activo: true },
    });
    if (!sede || !sede.activo) throw httpError('Sede no encontrada o inactiva.', 404);

    const nombre = input.nombre.trim();
    const email = input.email.trim().toLowerCase();
    if (!nombre) throw httpError('El nombre es obligatorio.', 400);

    const rubros = rubrosNominaDesdeInput(input);
    if (!(rubros.monto > 0)) throw httpError('El sueldo total debe ser mayor a 0.', 400);

    const emailExistente = await db.usuario.findUnique({
      where: { email },
      select: { id: true, rol: true, activo: true },
    });
    if (emailExistente) {
      throw httpError('Ya existe un usuario con ese correo electrónico.', 409);
    }

    const passwordPlano = input.password?.trim() || generarClaveAleatoria({ longitud: 12 });
    const passwordHash = await bcrypt.hash(passwordPlano, 10);
    const notas =
      input.notas === undefined
        ? null
        : input.notas?.trim()
          ? input.notas.trim()
          : null;

    const coach = await db.$transaction(async (tx) => {
      const creado = await tx.usuario.create({
        data: {
          email,
          nombre,
          password: passwordHash,
          rol: Rol.ENTRENADOR,
          sedeId: sedeResuelta,
          activo: true,
        },
        select: { id: true },
      });

      await tx.montoNominaCoach.create({
        data: {
          sedeId: sedeResuelta,
          entrenadorId: creado.id,
          monto: rubros.monto,
          sueldo: rubros.sueldo,
          sueldoExtra: rubros.sueldoExtra,
          viaticos: rubros.viaticos,
          notas,
          configuradoPor: user.id,
        },
      });

      return creado;
    });

    const listado = await this.listar(user, sedeResuelta);
    return {
      ...listado,
      entrenadorId: coach.id,
      ...(input.password?.trim() ? {} : { passwordTemporal: passwordPlano }),
    };
  }
}
