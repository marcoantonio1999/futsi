import { EstadoPagoPrecarga, type MetodoPago } from '@prisma/client';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';
import { money } from '../utils/money.js';
import { assertSedeAccess } from '../utils/sedeAccess.js';
import { sedePermitePrecargaPagos } from '../utils/sede-precarga-pagos.js';
import { MovimientosService } from './movimientos.service.js';
import type { CreatePagoPrecargaInput, ListPagoPrecargaQuery } from '../schema/pago-precarga.schema.js';

const movimientosService = new MovimientosService();

function serializar(row: {
  id: string;
  sedeId: string;
  alumnoId: string;
  grupoId: string | null;
  monto: unknown;
  metodoPago: MetodoPago;
  concepto: string;
  fechaPago: Date;
  mesAplicado: string | null;
  montoDescuento: unknown;
  motivoDescuento: string | null;
  grupoCobroId: string | null;
  notas: string | null;
  responsable: string | null;
  estado: EstadoPagoPrecarga;
  registradoPor: string;
  confirmadoPor: string | null;
  confirmadoEn: Date | null;
  canceladoEn: Date | null;
  movimientoId: string | null;
  pagoId: string | null;
  createdAt: Date;
  updatedAt: Date;
  sede?: { id: string; nombre: string } | null;
  alumno?: { id: string; nombre: string; apellido: string; numeroCliente: string } | null;
  creador?: { id: string; nombre: string } | null;
  confirmador?: { id: string; nombre: string } | null;
}) {
  return {
    id: row.id,
    sedeId: row.sedeId,
    sedeNombre: row.sede?.nombre ?? null,
    alumnoId: row.alumnoId,
    alumnoNombre: row.alumno
      ? `${row.alumno.nombre} ${row.alumno.apellido}`.trim()
      : null,
    numeroCliente: row.alumno?.numeroCliente ?? null,
    grupoId: row.grupoId,
    monto: money(Number(row.monto)),
    metodoPago: row.metodoPago,
    concepto: row.concepto,
    fechaPago: row.fechaPago.toISOString(),
    mesAplicado: row.mesAplicado,
    montoDescuento: money(Number(row.montoDescuento)),
    motivoDescuento: row.motivoDescuento,
    grupoCobroId: row.grupoCobroId,
    notas: row.notas,
    responsable: row.responsable,
    estado: row.estado,
    registradoPor: row.creador
      ? { id: row.creador.id, nombre: row.creador.nombre }
      : { id: row.registradoPor, nombre: '' },
    confirmadoPor: row.confirmador
      ? { id: row.confirmador.id, nombre: row.confirmador.nombre }
      : null,
    confirmadoEn: row.confirmadoEn?.toISOString() ?? null,
    canceladoEn: row.canceladoEn?.toISOString() ?? null,
    movimientoId: row.movimientoId,
    pagoId: row.pagoId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const includeDetalle = {
  sede: { select: { id: true, nombre: true } },
  alumno: { select: { id: true, nombre: true, apellido: true, numeroCliente: true } },
  creador: { select: { id: true, nombre: true } },
  confirmador: { select: { id: true, nombre: true } },
} as const;

async function assertSedeNaval(sedeId: string, user: AuthUser) {
  assertSedeAccess(user, sedeId);
  const sede = await db.sede.findUnique({
    where: { id: sedeId },
    select: { id: true, nombre: true, activo: true },
  });
  if (!sede) throw httpError('La sede no existe.', 404);
  if (!sedePermitePrecargaPagos(sede.nombre)) {
    throw httpError('La precarga de pagos solo está disponible en Club Naval.', 400);
  }
  return sede;
}

export class PagoPrecargaService {
  async listar(user: AuthUser, query: ListPagoPrecargaQuery) {
    await assertSedeNaval(query.sedeId, user);
    const estado =
      query.estado === 'TODOS' ? undefined : (query.estado as EstadoPagoPrecarga);

    const rows = await db.pagoPrecarga.findMany({
      where: {
        sedeId: query.sedeId,
        ...(estado ? { estado } : {}),
      },
      include: includeDetalle,
      orderBy: [{ createdAt: 'desc' }],
      take: 200,
    });
    return rows.map(serializar);
  }

  async conteoPendientes(user: AuthUser, sedeId: string) {
    await assertSedeNaval(sedeId, user);
    const pendientes = await db.pagoPrecarga.count({
      where: { sedeId, estado: EstadoPagoPrecarga.PENDIENTE },
    });
    return { pendientes };
  }

  async crear(user: AuthUser, data: CreatePagoPrecargaInput) {
    const sede = await assertSedeNaval(data.sedeId, user);
    const alumno = await db.alumno.findUnique({
      where: { id: data.alumnoId },
      select: {
        id: true,
        grupoId: true,
        activo: true,
        grupo: { select: { sedeId: true } },
      },
    });
    if (!alumno) throw httpError('El alumno no existe.', 404);
    if (alumno.grupo.sedeId !== sede.id) {
      throw httpError('El alumno no pertenece a esta sede.', 400);
    }

    const montoDesc = money(data.montoDescuento ?? 0);
    if (montoDesc > 0.009 && !(data.motivoDescuento ?? '').trim()) {
      throw httpError('Si hay descuento en la precarga, el motivo es obligatorio.', 400);
    }

    const row = await db.pagoPrecarga.create({
      data: {
        sedeId: sede.id,
        alumnoId: alumno.id,
        grupoId: data.grupoId ?? alumno.grupoId,
        monto: money(data.monto),
        metodoPago: data.metodoPago ?? 'EFECTIVO',
        concepto: data.concepto.trim(),
        fechaPago: data.fecha,
        mesAplicado: data.mesAplicado?.trim() || null,
        montoDescuento: montoDesc,
        motivoDescuento: data.motivoDescuento?.trim() || null,
        grupoCobroId: data.grupoCobroId || null,
        notas: data.notas?.trim() || null,
        responsable: data.responsable?.trim() || null,
        estado: EstadoPagoPrecarga.PENDIENTE,
        registradoPor: user.id,
      },
      include: includeDetalle,
    });

    return serializar(row);
  }

  async cancelar(user: AuthUser, id: string) {
    const row = await db.pagoPrecarga.findUnique({
      where: { id },
      include: includeDetalle,
    });
    if (!row) throw httpError('Precarga no encontrada.', 404);
    await assertSedeNaval(row.sedeId, user);
    if (row.estado !== EstadoPagoPrecarga.PENDIENTE) {
      throw httpError('Solo se pueden cancelar precargas pendientes.', 400);
    }

    const updated = await db.pagoPrecarga.update({
      where: { id },
      data: {
        estado: EstadoPagoPrecarga.CANCELADO,
        canceladoEn: new Date(),
      },
      include: includeDetalle,
    });
    return serializar(updated);
  }

  async confirmar(user: AuthUser, id: string) {
    const row = await db.pagoPrecarga.findUnique({
      where: { id },
      include: includeDetalle,
    });
    if (!row) throw httpError('Precarga no encontrada.', 404);
    await assertSedeNaval(row.sedeId, user);
    if (row.estado !== EstadoPagoPrecarga.PENDIENTE) {
      throw httpError('La precarga ya fue confirmada o cancelada.', 400);
    }

    const montoDesc = money(row.montoDescuento);
    const resultado = await movimientosService.registrar(
      {
        tipo: 'pago',
        concepto: row.concepto,
        monto: money(row.monto),
        fecha: row.fechaPago,
        sedeId: row.sedeId,
        grupoId: row.grupoId ?? undefined,
        jugadorId: row.alumnoId,
        metodoPago: row.metodoPago,
        registradoPorLabel: row.responsable || row.creador?.nombre || undefined,
        responsable: row.responsable || undefined,
        ...(row.mesAplicado ? { mesAplicado: row.mesAplicado } : {}),
        ...(montoDesc > 0.009
          ? {
              montoDescuento: montoDesc,
              motivoDescuento: row.motivoDescuento || 'Descuento precarga',
            }
          : {}),
        ...(row.grupoCobroId ? { grupoCobroId: row.grupoCobroId } : {}),
      },
      user
    );

    const movimientoId =
      resultado && typeof resultado === 'object' && 'id' in resultado
        ? String((resultado as { id: string }).id)
        : null;

    let pagoId: string | null = null;
    if (movimientoId) {
      const pago = await db.pago.findUnique({
        where: { movimientoId },
        select: { id: true },
      });
      pagoId = pago?.id ?? null;
    }

    const updated = await db.pagoPrecarga.update({
      where: { id },
      data: {
        estado: EstadoPagoPrecarga.CONFIRMADO,
        confirmadoPor: user.id,
        confirmadoEn: new Date(),
        movimientoId,
        pagoId,
      },
      include: includeDetalle,
    });

    return {
      precarga: serializar(updated),
      movimiento: resultado,
    };
  }
}
