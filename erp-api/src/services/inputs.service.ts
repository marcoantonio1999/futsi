import type { Prisma, TipoValor } from '@prisma/client';
import db from '../config/database.js';
import type {
  CreateInputInput,
  UpdateInputInput,
} from '../schema/input.schema.js';
import type { ReplicarVariablesSedeInput } from '../schema/replicar-variables.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';
import { assertSedeAccess, resolverSedeObligatoria } from '../utils/sedeAccess.js';

const inputSelect = {
  id: true,
  sedeId: true,
  codigo: true,
  descripcion: true,
  valor: true,
  tipoValor: true,
  activo: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.InputSelect;

type InputDb = Prisma.InputGetPayload<{ select: typeof inputSelect }>;

export type InputResponse = {
  id: string;
  sedeId: string;
  codigo: string | null;
  descripcion: string;
  valor: number;
  tipoValor: TipoValor;
  predefinido: boolean;
  activo: boolean;
  createdAt: string;
  updatedAt: string;
};

function formatInput(i: InputDb): InputResponse {
  return {
    id: i.id,
    sedeId: i.sedeId,
    codigo: i.codigo,
    descripcion: i.descripcion,
    valor: Number(i.valor),
    tipoValor: i.tipoValor,
    predefinido: i.codigo !== null,
    activo: i.activo,
    createdAt: i.createdAt.toISOString(),
    updatedAt: i.updatedAt.toISOString(),
  };
}

async function assertSedeExiste(sedeId: string) {
  const sede = await db.sede.findUnique({ where: { id: sedeId }, select: { id: true } });
  if (!sede) throw httpError('Sede no encontrada.', 404);
}

export class InputsService {
  async listar(
    user: AuthUser,
    sedeId?: string,
    incluirInactivos = false
  ): Promise<InputResponse[]> {
    const sede = resolverSedeObligatoria(user, sedeId);
    assertSedeAccess(user, sede);

    const inputs = await db.input.findMany({
      where: { sedeId: sede, ...(incluirInactivos ? {} : { activo: true }) },
      select: inputSelect,
      // Predefinidos primero (codigo no nulo), luego por descripción.
      orderBy: [{ codigo: 'asc' }, { descripcion: 'asc' }],
    });
    return inputs.map(formatInput);
  }

  async obtener(user: AuthUser, id: string): Promise<InputResponse> {
    const input = await db.input.findUnique({ where: { id }, select: inputSelect });
    if (!input) throw httpError('Input no encontrado.', 404);
    assertSedeAccess(user, input.sedeId);
    return formatInput(input);
  }

  async crear(user: AuthUser, data: CreateInputInput): Promise<InputResponse> {
    const sede = resolverSedeObligatoria(user, data.sedeId);
    assertSedeAccess(user, sede);
    await assertSedeExiste(sede);

    const input = await db.input.create({
      data: {
        sedeId: sede,
        descripcion: data.descripcion,
        valor: data.valor,
        tipoValor: data.tipoValor,
      },
      select: inputSelect,
    });
    return formatInput(input);
  }

  async actualizar(user: AuthUser, id: string, data: UpdateInputInput): Promise<InputResponse> {
    const existente = await db.input.findUnique({
      where: { id },
      select: { id: true, sedeId: true },
    });
    if (!existente) throw httpError('Input no encontrado.', 404);
    assertSedeAccess(user, existente.sedeId);

    const update: Prisma.InputUpdateInput = {};
    if (data.descripcion !== undefined) update.descripcion = data.descripcion;
    if (data.valor !== undefined) update.valor = data.valor;
    if (data.tipoValor !== undefined) update.tipoValor = data.tipoValor;
    if (data.activo !== undefined) update.activo = data.activo;

    const input = await db.input.update({ where: { id }, data: update, select: inputSelect });
    return formatInput(input);
  }

  async eliminar(user: AuthUser, id: string): Promise<InputResponse> {
    const existente = await db.input.findUnique({
      where: { id },
      select: { id: true, sedeId: true, codigo: true },
    });
    if (!existente) throw httpError('Input no encontrado.', 404);
    assertSedeAccess(user, existente.sedeId);

    // Los inputs predefinidos no se eliminan físicamente: se desactivan
    // para no perder los valores de referencia de las proyecciones.
    if (existente.codigo !== null) {
      const input = await db.input.update({
        where: { id },
        data: { activo: false },
        select: inputSelect,
      });
      return formatInput(input);
    }

    const input = await db.input.delete({ where: { id }, select: inputSelect });
    return formatInput(input);
  }

  /**
   * Replica inputs activos de una sede a otras.
   * - Predefinidos (con código): upsert por sede + código.
   * - Manuales: upsert por sede + descripción.
   */
  async replicar(user: AuthUser, data: ReplicarVariablesSedeInput) {
    assertSedeAccess(user, data.sedeOrigenId);
    await assertSedeExiste(data.sedeOrigenId);

    const destinos = [...new Set(data.sedeDestinoIds.filter((id) => id !== data.sedeOrigenId))];
    if (destinos.length === 0) {
      throw httpError('Indica al menos una sede destino distinta a la sede origen.', 400);
    }

    for (const sedeId of destinos) {
      assertSedeAccess(user, sedeId);
      await assertSedeExiste(sedeId);
    }

    const where: Prisma.InputWhereInput = {
      sedeId: data.sedeOrigenId,
      activo: true,
    };

    if (data.variableIds && data.variableIds.length > 0) {
      where.id = { in: data.variableIds };
    } else if (data.soloManuales) {
      where.codigo = null;
    }

    const origen = await db.input.findMany({
      where,
      select: inputSelect,
    });

    if (data.variableIds && origen.length !== data.variableIds.length) {
      const encontrados = new Set(origen.map((i) => i.id));
      const faltantes = data.variableIds.filter((id) => !encontrados.has(id));
      throw httpError(
        `Algunos inputs no existen, están inactivos o no pertenecen a la sede origen: ${faltantes.join(', ')}`,
        400
      );
    }

    if (origen.length === 0) {
      throw httpError('No hay inputs activos para replicar con los criterios indicados.', 404);
    }

    type DetalleSede = { sedeId: string; creados: number; actualizados: number };
    const detalle: DetalleSede[] = destinos.map((sedeId) => ({
      sedeId,
      creados: 0,
      actualizados: 0,
    }));
    const detalleMap = new Map(detalle.map((d) => [d.sedeId, d]));

    await db.$transaction(async (tx) => {
      for (const sedeDestinoId of destinos) {
        const stats = detalleMap.get(sedeDestinoId)!;

        for (const input of origen) {
          if (input.codigo) {
            const existente = await tx.input.findUnique({
              where: { sedeId_codigo: { sedeId: sedeDestinoId, codigo: input.codigo } },
              select: { id: true },
            });
            await tx.input.upsert({
              where: { sedeId_codigo: { sedeId: sedeDestinoId, codigo: input.codigo } },
              create: {
                sedeId: sedeDestinoId,
                codigo: input.codigo,
                descripcion: input.descripcion,
                valor: input.valor,
                tipoValor: input.tipoValor,
                activo: true,
              },
              update: {
                descripcion: input.descripcion,
                valor: input.valor,
                tipoValor: input.tipoValor,
                activo: true,
              },
            });
            if (existente) stats.actualizados += 1;
            else stats.creados += 1;
          } else {
            const existente = await tx.input.findFirst({
              where: { sedeId: sedeDestinoId, codigo: null, descripcion: input.descripcion },
              select: { id: true },
            });
            if (existente) {
              await tx.input.update({
                where: { id: existente.id },
                data: {
                  valor: input.valor,
                  tipoValor: input.tipoValor,
                  activo: true,
                },
              });
              stats.actualizados += 1;
            } else {
              await tx.input.create({
                data: {
                  sedeId: sedeDestinoId,
                  descripcion: input.descripcion,
                  valor: input.valor,
                  tipoValor: input.tipoValor,
                },
              });
              stats.creados += 1;
            }
          }
        }
      }
    });

    const totales = detalle.reduce(
      (acc, d) => ({ creados: acc.creados + d.creados, actualizados: acc.actualizados + d.actualizados }),
      { creados: 0, actualizados: 0 }
    );

    return {
      sedeOrigenId: data.sedeOrigenId,
      soloManuales: data.variableIds ? null : data.soloManuales,
      variableIds: data.variableIds ?? null,
      variablesReplicadas: origen.map((i) => ({
        id: i.id,
        descripcion: i.descripcion,
        predefinido: i.codigo !== null,
      })),
      variablesOrigen: origen.length,
      sedesDestino: detalle,
      totales,
    };
  }
}
