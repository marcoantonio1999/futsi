import type { MetodoPago, Prisma } from '@prisma/client';
import { httpError } from '../utils/httpError.js';

type Tx = Prisma.TransactionClient;
type TipoCancelacion = 'ACADEMIA' | 'CURSO_VERANO' | 'TORNEO' | 'EGRESO' | 'RENTA_CANCHA';

export type SentidoCancelacion = 'INGRESO' | 'EGRESO';

export type SnapshotCancelacion = {
  folio: string | null;
  metodoPago: MetodoPago | null;
  fechaMovimiento: Date | null;
  conceptoSnapshot: string | null;
  personaSnapshot: string | null;
  sentidoCancelacion: SentidoCancelacion;
  notaPagoId: string | null;
};

export async function assertNoCancelacionPrevia(
  dbOrTx: { pagoCancelacion: Tx['pagoCancelacion'] },
  tipo: TipoCancelacion,
  pagoId: string
): Promise<void> {
  const existente = await dbOrTx.pagoCancelacion.findFirst({
    where: { tipo, pagoId },
  });
  if (existente) {
    throw httpError(
      tipo === 'EGRESO'
        ? 'Este egreso ya fue cancelado anteriormente.'
        : 'Este pago ya fue cancelado anteriormente.',
      409
    );
  }
}

/** Lee folio/metodo/fecha de la nota o movimiento antes de cancelar. */
export async function capturarSnapshotCancelacion(
  tx: Tx,
  opts: {
    notaPagoId?: string | null | undefined;
    movimientoId?: string | null | undefined;
    sentido: SentidoCancelacion;
    conceptoFallback?: string | null | undefined;
    personaFallback?: string | null | undefined;
    metodoFallback?: MetodoPago | null | undefined;
    fechaFallback?: Date | null | undefined;
  }
): Promise<SnapshotCancelacion> {
  let nota: {
    id: string;
    folio: string;
    metodoPago: MetodoPago;
    fechaPago: Date;
    concepto: string;
    pagadorNombre: string;
    canceladaAt: Date | null;
  } | null = null;

  if (opts.notaPagoId) {
    nota = await tx.notaPago.findUnique({
      where: { id: opts.notaPagoId },
      select: {
        id: true,
        folio: true,
        metodoPago: true,
        fechaPago: true,
        concepto: true,
        pagadorNombre: true,
        canceladaAt: true,
      },
    });
  } else if (opts.movimientoId) {
    nota = await tx.notaPago.findFirst({
      where: { movimientoId: opts.movimientoId },
      select: {
        id: true,
        folio: true,
        metodoPago: true,
        fechaPago: true,
        concepto: true,
        pagadorNombre: true,
        canceladaAt: true,
      },
    });
  }

  let mov: {
    recibo: string | null;
    metodoPago: MetodoPago;
    fecha: Date;
    concepto: string;
    nombre: string | null;
    responsable: string | null;
  } | null = null;
  if (opts.movimientoId) {
    mov = await tx.movimientoFinanciero.findUnique({
      where: { id: opts.movimientoId },
      select: {
        recibo: true,
        metodoPago: true,
        fecha: true,
        concepto: true,
        nombre: true,
        responsable: true,
      },
    });
  }

  return {
    folio: nota?.folio?.trim() || mov?.recibo?.trim() || null,
    metodoPago: nota?.metodoPago ?? mov?.metodoPago ?? opts.metodoFallback ?? null,
    fechaMovimiento: nota?.fechaPago ?? mov?.fecha ?? opts.fechaFallback ?? null,
    conceptoSnapshot:
      nota?.concepto?.trim() ||
      mov?.concepto?.trim() ||
      opts.conceptoFallback?.trim() ||
      null,
    personaSnapshot:
      nota?.pagadorNombre?.trim() ||
      mov?.nombre?.trim() ||
      mov?.responsable?.trim() ||
      opts.personaFallback?.trim() ||
      null,
    sentidoCancelacion: opts.sentido,
    notaPagoId: nota?.id ?? opts.notaPagoId ?? null,
  };
}

/**
 * Marca la nota como cancelada (conserva folio) y la desliga del pago/movimiento.
 * También limpia notas unificadas que queden sin ítems.
 */
export async function marcarNotaCancelada(
  tx: Tx,
  opts: {
    notaPagoId?: string | null | undefined;
    movimientoId?: string | null | undefined;
    motivo?: string | null | undefined;
  }
): Promise<string[]> {
  const unificadaIds = new Set<string>();
  const notaIds: string[] = [];

  if (opts.notaPagoId) {
    notaIds.push(opts.notaPagoId);
  } else if (opts.movimientoId) {
    const notas = await tx.notaPago.findMany({
      where: { movimientoId: opts.movimientoId },
      select: { id: true },
    });
    notaIds.push(...notas.map((n) => n.id));
  }

  if (notaIds.length === 0) return [];

  const items = await tx.notaPagoUnificadaItem.findMany({
    where: { notaPagoId: { in: notaIds } },
    select: { notaUnificadaId: true },
  });
  for (const item of items) unificadaIds.add(item.notaUnificadaId);

  await tx.notaPagoUnificadaItem.deleteMany({ where: { notaPagoId: { in: notaIds } } });

  const motivo = opts.motivo?.trim() || null;
  await tx.notaPago.updateMany({
    where: { id: { in: notaIds } },
    data: {
      canceladaAt: new Date(),
      motivoCancelacion: motivo,
      pagoId: null,
      pagoCursoVeranoId: null,
      pagoRentaCanchaId: null,
      movimientoId: null,
      grupoCobroId: null,
    },
  });

  for (const unificadaId of unificadaIds) {
    const restantes = await tx.notaPagoUnificadaItem.count({
      where: { notaUnificadaId: unificadaId },
    });
    if (restantes === 0) {
      await tx.notaPagoUnificada.delete({ where: { id: unificadaId } }).catch(() => undefined);
    }
  }

  return notaIds;
}

/** @deprecated Preferir marcarNotaCancelada para conservar folio. */
export async function eliminarNotaAsociadaAPago(
  tx: Tx,
  opts: { notaPagoId?: string | null | undefined; movimientoId?: string | null | undefined; motivo?: string | null | undefined }
): Promise<void> {
  await marcarNotaCancelada(tx, opts);
}

export async function eliminarMovimientoSiExiste(
  tx: Tx,
  movimientoId: string | null | undefined
): Promise<void> {
  if (!movimientoId) return;
  await tx.movimientoFinanciero.delete({ where: { id: movimientoId } });
}

export async function crearAuditoriaCancelacion(
  tx: Tx,
  data: Prisma.PagoCancelacionUncheckedCreateInput
) {
  return tx.pagoCancelacion.create({ data });
}
