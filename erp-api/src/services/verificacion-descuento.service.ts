import type { Prisma, TipoJustificacionCobro } from '@prisma/client';
import db from '../config/database.js';
import { Rol, requiereSedeAsignada } from '../constants/roles.js';
import type { AuthUser } from '../types/auth.types.js';
import { isoMes } from '../utils/adeudos-alumno.js';
import { httpError } from '../utils/httpError.js';
import { ClavesAutorizacionService } from './claves-autorizacion.service.js';

export const TIPOS_JUSTIFICACION_COBRO = ['PERMISO', 'LESION', 'INGRESO_TARDIO'] as const;
export type TipoJustificacionCobroInput = (typeof TIPOS_JUSTIFICACION_COBRO)[number];

export function esTipoJustificacionCobro(value: unknown): value is TipoJustificacionCobroInput {
  return (
    value === 'PERMISO' || value === 'LESION' || value === 'INGRESO_TARDIO'
  );
}

export function puedeAutorizarDescuentoCobro(rol: Rol): boolean {
  return rol === Rol.ADMIN || rol === Rol.COORDINADOR;
}

const verificacionInclude = {
  alumno: { select: { id: true, nombre: true, apellido: true } },
  notaPago: { select: { id: true, folio: true, concepto: true, montoNeto: true } },
  solicitante: { select: { id: true, nombre: true, rol: true } },
  autorizador: { select: { id: true, nombre: true, rol: true } },
  sede: { select: { id: true, nombre: true } },
} satisfies Prisma.VerificacionDescuentoPagoInclude;

type VerificacionDb = Prisma.VerificacionDescuentoPagoGetPayload<{
  include: typeof verificacionInclude;
}>;

export function serializarVerificacionDescuento(row: VerificacionDb) {
  return {
    id: row.id,
    estado: row.estado,
    tipoJustificacion: row.tipoJustificacion,
    comentarios: row.comentarios,
    montoDescuento: Number(row.montoDescuento),
    alumnoId: row.alumnoId,
    alumno: row.alumno
      ? {
          id: row.alumno.id,
          nombre: `${row.alumno.nombre} ${row.alumno.apellido}`.trim(),
        }
      : null,
    notaPagoId: row.notaPagoId,
    folio: row.notaPago?.folio ?? null,
    concepto: row.notaPago?.concepto ?? null,
    montoCobrado: row.notaPago ? Number(row.notaPago.montoNeto) : null,
    movimientoId: row.movimientoId,
    sedeId: row.sedeId,
    sedeNombre: row.sede.nombre,
    solicitadoPor: {
      id: row.solicitante.id,
      nombre: row.solicitante.nombre,
      rol: row.solicitante.rol,
    },
    autorizadoPor: row.autorizador
      ? { id: row.autorizador.id, nombre: row.autorizador.nombre, rol: row.autorizador.rol }
      : null,
    autorizadoEn: row.autorizadoEn?.toISOString() ?? null,
    creadoEn: row.createdAt.toISOString(),
  };
}

/** Marca lesión, permiso o ingreso tardío en la ficha del jugador. */
export async function aplicarJustificacionAlumnoEnTx(
  tx: Prisma.TransactionClient,
  alumnoId: string | null | undefined,
  tipo: TipoJustificacionCobro
): Promise<void> {
  if (!alumnoId) return;
  if (tipo === 'INGRESO_TARDIO') {
    await tx.alumno.update({
      where: { id: alumnoId },
      data: { ingresoTardio: true, justificacion: 'INGRESO_TARDIO', justificacionVigenteMes: null },
    });
    return;
  }
  await tx.alumno.update({
    where: { id: alumnoId },
    data: { justificacion: tipo, justificacionVigenteMes: isoMes(new Date()) },
  });
}

export async function crearVerificacionDescuentoEnTx(
  tx: Prisma.TransactionClient,
  input: {
    estado: 'PENDIENTE' | 'AUTORIZADO';
    tipoJustificacion: TipoJustificacionCobro;
    comentarios: string;
    montoDescuento: number;
    alumnoId?: string | null;
    notaPagoId: string;
    movimientoId?: string | null;
    sedeId: string;
    solicitadoPor: string;
    autorizadoPor?: string | null;
  }
) {
  await aplicarJustificacionAlumnoEnTx(tx, input.alumnoId, input.tipoJustificacion);
  return tx.verificacionDescuentoPago.create({
    data: {
      estado: input.estado,
      tipoJustificacion: input.tipoJustificacion,
      comentarios: input.comentarios.trim(),
      montoDescuento: input.montoDescuento,
      alumnoId: input.alumnoId ?? null,
      notaPagoId: input.notaPagoId,
      movimientoId: input.movimientoId ?? null,
      sedeId: input.sedeId,
      solicitadoPor: input.solicitadoPor,
      autorizadoPor: input.estado === 'AUTORIZADO' ? input.autorizadoPor ?? input.solicitadoPor : null,
      autorizadoEn: input.estado === 'AUTORIZADO' ? new Date() : null,
    },
  });
}

function assertPuedeVerificar(user: AuthUser) {
  if (!puedeAutorizarDescuentoCobro(user.rol)) {
    throw httpError('Solo un coordinador o administrador puede verificar estos pagos.', 403);
  }
}

export class VerificacionDescuentoService {
  async conteoPendientes(user: AuthUser): Promise<{ pendientes: number }> {
    assertPuedeVerificar(user);
    const sedeId = requiereSedeAsignada(user.rol) ? user.sedeId : null;
    if (requiereSedeAsignada(user.rol) && !sedeId) {
      throw httpError('El usuario no tiene una sede asignada.', 403);
    }
    const pendientes = await db.verificacionDescuentoPago.count({
      where: {
        estado: 'PENDIENTE',
        ...(sedeId ? { sedeId } : {}),
      },
    });
    return { pendientes };
  }

  async listar(user: AuthUser, estado: 'PENDIENTE' | 'AUTORIZADO' | 'TODOS' = 'PENDIENTE') {
    assertPuedeVerificar(user);
    const sedeId = requiereSedeAsignada(user.rol) ? user.sedeId : null;
    if (requiereSedeAsignada(user.rol) && !sedeId) {
      throw httpError('El usuario no tiene una sede asignada.', 403);
    }
    const rows = await db.verificacionDescuentoPago.findMany({
      where: {
        ...(estado === 'TODOS' ? {} : { estado }),
        ...(sedeId ? { sedeId } : {}),
      },
      include: verificacionInclude,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map(serializarVerificacionDescuento);
  }

  async autorizar(user: AuthUser, id: string, claveAutorizacion: string) {
    assertPuedeVerificar(user);
    await new ClavesAutorizacionService().verificarClavePersonal(claveAutorizacion, {
      soloUsuarioId: user.id,
    });
    const row = await db.verificacionDescuentoPago.findUnique({
      where: { id },
      include: verificacionInclude,
    });
    if (!row) throw httpError('Pago por verificar no encontrado.', 404);

    // sedeId fresco de BD (el JWT puede venir sin sede tras cambios de perfil).
    const autorizadorDb = await db.usuario.findUnique({
      where: { id: user.id },
      select: { sedeId: true },
    });
    const sedeUsuario = autorizadorDb?.sedeId ?? user.sedeId;
    if (requiereSedeAsignada(user.rol)) {
      if (!sedeUsuario) throw httpError('El usuario no tiene una sede asignada.', 403);
      if (sedeUsuario !== row.sedeId) {
        throw httpError('No puedes autorizar un pago de otra sede.', 403);
      }
    }
    if (row.estado === 'AUTORIZADO') return serializarVerificacionDescuento(row);

    const actualizado = await db.verificacionDescuentoPago.update({
      where: { id },
      data: {
        estado: 'AUTORIZADO',
        autorizadoPor: user.id,
        autorizadoEn: new Date(),
      },
      include: verificacionInclude,
    });
    return serializarVerificacionDescuento(actualizado);
  }
}
