import type { Prisma, TipoValor } from '@prisma/client';
import db from '../config/database.js';
import type {
  CreateOutputInput,
  UpdateOutputInput,
} from '../schema/output.schema.js';
import type { ReplicarVariablesSedeInput } from '../schema/replicar-variables.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';
import { assertSedeAccess, resolverSedeObligatoria } from '../utils/sedeAccess.js';

const outputSelect = {
  id: true,
  sedeId: true,
  descripcion: true,
  valor: true,
  tipoValor: true,
  activo: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.OutputSelect;

type OutputDb = Prisma.OutputGetPayload<{ select: typeof outputSelect }>;

export type OutputResponse = {
  id: string;
  sedeId: string;
  descripcion: string;
  valor: number;
  tipoValor: TipoValor;
  activo: boolean;
  createdAt: string;
  updatedAt: string;
};

function formatOutput(o: OutputDb): OutputResponse {
  return {
    id: o.id,
    sedeId: o.sedeId,
    descripcion: o.descripcion,
    valor: Number(o.valor),
    tipoValor: o.tipoValor,
    activo: o.activo,
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
  };
}

async function assertSedeExiste(sedeId: string) {
  const sede = await db.sede.findUnique({ where: { id: sedeId }, select: { id: true } });
  if (!sede) throw httpError('Sede no encontrada.', 404);
}

export class OutputsService {
  async listar(
    user: AuthUser,
    sedeId?: string,
    incluirInactivos = false
  ): Promise<OutputResponse[]> {
    const sede = resolverSedeObligatoria(user, sedeId);
    assertSedeAccess(user, sede);

    const outputs = await db.output.findMany({
      where: { sedeId: sede, ...(incluirInactivos ? {} : { activo: true }) },
      select: outputSelect,
      orderBy: { descripcion: 'asc' },
    });
    return outputs.map(formatOutput);
  }

  async obtener(user: AuthUser, id: string): Promise<OutputResponse> {
    const output = await db.output.findUnique({ where: { id }, select: outputSelect });
    if (!output) throw httpError('Output no encontrado.', 404);
    assertSedeAccess(user, output.sedeId);
    return formatOutput(output);
  }

  async crear(user: AuthUser, data: CreateOutputInput): Promise<OutputResponse> {
    const sede = resolverSedeObligatoria(user, data.sedeId);
    assertSedeAccess(user, sede);
    await assertSedeExiste(sede);

    const output = await db.output.create({
      data: {
        sedeId: sede,
        descripcion: data.descripcion,
        valor: data.valor,
        tipoValor: data.tipoValor,
      },
      select: outputSelect,
    });
    return formatOutput(output);
  }

  async actualizar(user: AuthUser, id: string, data: UpdateOutputInput): Promise<OutputResponse> {
    const existente = await db.output.findUnique({
      where: { id },
      select: { id: true, sedeId: true },
    });
    if (!existente) throw httpError('Output no encontrado.', 404);
    assertSedeAccess(user, existente.sedeId);

    const update: Prisma.OutputUpdateInput = {};
    if (data.descripcion !== undefined) update.descripcion = data.descripcion;
    if (data.valor !== undefined) update.valor = data.valor;
    if (data.tipoValor !== undefined) update.tipoValor = data.tipoValor;
    if (data.activo !== undefined) update.activo = data.activo;

    const output = await db.output.update({ where: { id }, data: update, select: outputSelect });
    return formatOutput(output);
  }

  async eliminar(user: AuthUser, id: string): Promise<OutputResponse> {
    const existente = await db.output.findUnique({
      where: { id },
      select: { id: true, sedeId: true },
    });
    if (!existente) throw httpError('Output no encontrado.', 404);
    assertSedeAccess(user, existente.sedeId);

    const output = await db.output.delete({ where: { id }, select: outputSelect });
    return formatOutput(output);
  }

  /** Replica outputs activos de una sede a otras (upsert por descripción). */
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

    const where: Prisma.OutputWhereInput = {
      sedeId: data.sedeOrigenId,
      activo: true,
    };

    if (data.variableIds && data.variableIds.length > 0) {
      where.id = { in: data.variableIds };
    }

    const origen = await db.output.findMany({
      where,
      select: outputSelect,
    });

    if (data.variableIds && origen.length !== data.variableIds.length) {
      const encontrados = new Set(origen.map((o) => o.id));
      const faltantes = data.variableIds.filter((id) => !encontrados.has(id));
      throw httpError(
        `Algunos outputs no existen, están inactivos o no pertenecen a la sede origen: ${faltantes.join(', ')}`,
        400
      );
    }

    if (origen.length === 0) {
      throw httpError('No hay outputs activos para replicar con los criterios indicados.', 404);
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

        for (const output of origen) {
          const existente = await tx.output.findFirst({
            where: { sedeId: sedeDestinoId, descripcion: output.descripcion },
            select: { id: true },
          });

          if (existente) {
            await tx.output.update({
              where: { id: existente.id },
              data: {
                valor: output.valor,
                tipoValor: output.tipoValor,
                activo: true,
              },
            });
            stats.actualizados += 1;
          } else {
            await tx.output.create({
              data: {
                sedeId: sedeDestinoId,
                descripcion: output.descripcion,
                valor: output.valor,
                tipoValor: output.tipoValor,
              },
            });
            stats.creados += 1;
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
      variableIds: data.variableIds ?? null,
      variablesReplicadas: origen.map((o) => ({
        id: o.id,
        descripcion: o.descripcion,
      })),
      variablesOrigen: origen.length,
      sedesDestino: detalle,
      totales,
    };
  }
}
