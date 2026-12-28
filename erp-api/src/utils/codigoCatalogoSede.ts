/**
 * Unicidad de códigos de catálogo con sede opcional (tipos descuento / torneo).
 * Misma regla que claves de ingreso: mismo código OK entre sedes distintas;
 * conflicto con catálogo base o con la misma sede.
 */

import db from '../config/database.js';
import { httpError } from './httpError.js';

async function assertDisponible(
  findFirst: (args: {
    where: Record<string, unknown>;
    select: { id: true; sedeId?: true };
  }) => Promise<{ id: string; sedeId?: string | null } | null>,
  codigo: string,
  sedeId: string | null | undefined,
  excludeId: string | undefined,
  label: string
): Promise<void> {
  const code = codigo.toUpperCase().trim();
  const exclude = excludeId ? { NOT: { id: excludeId } } : {};

  if (sedeId) {
    const conflicto = await findFirst({
      where: {
        codigo: code,
        OR: [{ sedeId: null }, { sedeId }],
        ...exclude,
      },
      select: { id: true, sedeId: true },
    });
    if (conflicto) {
      const donde = conflicto.sedeId ? 'en esta sede' : 'en el catálogo base (todas las sedes)';
      throw httpError(`Ya existe un ${label} con la clave "${code}" ${donde}.`, 409);
    }
    return;
  }

  const cualquiera = await findFirst({
    where: { codigo: code, ...exclude },
    select: { id: true },
  });
  if (cualquiera) {
    throw httpError(
      `Ya existe un ${label} con la clave "${code}". El catálogo base no puede reutilizar códigos de sedes.`,
      409
    );
  }
}

export async function assertCodigoCatalogoSedeDisponible(
  entidad: 'tipoDescuento' | 'tipoTorneo',
  codigo: string,
  sedeId: string | null | undefined,
  excludeId?: string
): Promise<void> {
  if (entidad === 'tipoDescuento') {
    await assertDisponible(
      (args) => db.tipoDescuento.findFirst(args as never),
      codigo,
      sedeId,
      excludeId,
      'tipo de descuento'
    );
    return;
  }

  await assertDisponible(
    (args) => db.tipoTorneo.findFirst(args as never),
    codigo,
    sedeId,
    excludeId,
    'tipo de torneo'
  );
}
