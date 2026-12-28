/**
 * Resolución y unicidad de claves de ingreso por sede.
 * - Catálogo base (sedeId null): visible en todas las sedes.
 * - Clave de sede: solo en esa sede; el mismo código puede existir en otra sede.
 * - No puede coexistir una clave de sede con una base del mismo código (ambas serían visibles ahí).
 */

import type { Prisma } from '@prisma/client';
import db from '../config/database.js';
import { httpError } from './httpError.js';

type DbClient = Prisma.TransactionClient | typeof db;

const claveResolveSelect = {
  id: true,
  clave: true,
  categoria: true,
  descripcion: true,
  activo: true,
  sedeId: true,
  ambito: true,
} satisfies Prisma.ClaveIngresoSelect;

export type ClaveIngresoResuelta = Prisma.ClaveIngresoGetPayload<{
  select: typeof claveResolveSelect;
}>;

/**
 * Busca la clave visible en la sede: primero la de esa sede, luego la base global.
 * Sin sedeId, solo catálogo base.
 */
export async function resolverClaveIngresoPorCodigo(
  codigo: string,
  sedeId?: string | null,
  client: DbClient = db
): Promise<ClaveIngresoResuelta | null> {
  const clave = codigo.toUpperCase().trim();

  if (sedeId) {
    const deSede = await client.claveIngreso.findFirst({
      where: { clave, sedeId },
      select: claveResolveSelect,
    });
    if (deSede) return deSede;
  }

  return client.claveIngreso.findFirst({
    where: { clave, sedeId: null },
    select: claveResolveSelect,
  });
}

/**
 * Valida que el código pueda usarse al crear/actualizar.
 * @param sedeId destino (null/undefined = catálogo base)
 */
export async function assertClaveIngresoCodigoDisponible(
  codigo: string,
  sedeId: string | null | undefined,
  excludeId?: string,
  client: DbClient = db
): Promise<void> {
  const clave = codigo.toUpperCase().trim();
  const exclude = excludeId ? { NOT: { id: excludeId } } : {};

  if (sedeId) {
    const conflicto = await client.claveIngreso.findFirst({
      where: {
        clave,
        OR: [{ sedeId: null }, { sedeId }],
        ...exclude,
      },
      select: { id: true, sedeId: true },
    });
    if (conflicto) {
      const donde = conflicto.sedeId ? 'en esta sede' : 'en el catálogo base (todas las sedes)';
      throw httpError(`La clave "${clave}" ya está registrada ${donde}.`, 409);
    }
    return;
  }

  // Catálogo base: no puede repetir el código en ninguna sede.
  const cualquiera = await client.claveIngreso.findFirst({
    where: { clave, ...exclude },
    select: { id: true },
  });
  if (cualquiera) {
    throw httpError(
      `La clave "${clave}" ya está registrada. El catálogo base no puede reutilizar códigos de sedes.`,
      409
    );
  }
}
