import type { Prisma } from '@prisma/client';
import db from '../config/database.js';
import { requiereSedeAsignada } from '../constants/roles.js';
import type {
  CreateCargoRentaInput,
  CreateClienteRentaInput,
  CreatePagoRentaInput,
  ListClientesRentaQuery,
  UpdateClienteRentaInput,
} from '../schema/renta-cancha.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';
import { conciliadoDesdeMetodo } from '../utils/metodo-pago.js';
import { money } from '../utils/money.js';
import { assertSedeAccess, resolveSedeIdFilter, resolverSedeObligatoria } from '../utils/sedeAccess.js';
import {
  formatFechaHoraCdmx,
  isoLocalCdmx,
  normalizarFechaPagoRegistro,
} from '../utils/zona-horaria.js';
import {
  crearDeudaPendienteEnTx,
  grupoCobroInclude,
  obtenerGrupoCobroActivo,
  registrarAbonoGrupoEnTx,
  serializarGrupoCobro,
} from './grupo-cobro.service.js';
import {
  crearNotaDesdePagoRenta,
  notaPagoResumenSelect,
  serializarNotaPago,
  serializarNotaPagoResumen,
} from './nota-pago.service.js';

const CLAVE_RENTA = 'REN';
const CATEGORIA_RENTA = 'RENTA_CANCHA';

type ClienteRentaRow = {
  id: string;
  sedeId: string;
  nombre: string;
  telefono: string | null;
  email: string | null;
  notas: string | null;
  activo: boolean;
  saldoAFavor: Prisma.Decimal;
  createdAt: Date;
  updatedAt: Date;
  sede?: { id: string; nombre: string } | null;
};

type PagoRentaRow = {
  id: string;
  clienteId: string;
  sedeId: string;
  monto: Prisma.Decimal;
  montoDescuento: Prisma.Decimal;
  montoExcedente: Prisma.Decimal;
  montoDesdeSaldo: Prisma.Decimal;
  concepto: string;
  metodoPago: string;
  fecha: Date;
  recibo: string | null;
  movimientoId: string | null;
  grupoCobroId: string | null;
  numeroAbono: number | null;
  registradoPor: string;
  createdAt: Date;
};

export class RentaCanchaService {
  private serializarCliente(c: ClienteRentaRow) {
    return {
      id: c.id,
      sedeId: c.sedeId,
      ...(c.sede ? { sede: c.sede } : {}),
      nombre: c.nombre,
      telefono: c.telefono,
      email: c.email,
      notas: c.notas,
      activo: c.activo,
      saldoAFavor: money(c.saldoAFavor),
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    };
  }

  private serializarPago(
    p: PagoRentaRow,
    notaPago?: ReturnType<typeof serializarNotaPago> | null
  ) {
    return {
      id: p.id,
      clienteId: p.clienteId,
      sedeId: p.sedeId,
      monto: money(p.monto),
      montoDescuento: money(p.montoDescuento),
      montoExcedente: money(p.montoExcedente),
      montoDesdeSaldo: money(p.montoDesdeSaldo),
      concepto: p.concepto,
      metodoPago: p.metodoPago,
      fecha: isoLocalCdmx(p.fecha),
      fechaTexto: formatFechaHoraCdmx(p.fecha),
      recibo: notaPago?.folio ?? p.recibo,
      movimientoId: p.movimientoId,
      grupoCobroId: p.grupoCobroId,
      numeroAbono: p.numeroAbono,
      registradoPor: p.registradoPor,
      createdAt: p.createdAt.toISOString(),
      ...(notaPago ? { notaPago } : {}),
    };
  }

  private async getClienteConAcceso(clienteId: string, user: AuthUser) {
    const cliente = await db.clienteRentaCancha.findUnique({
      where: { id: clienteId },
      include: { sede: { select: { id: true, nombre: true } } },
    });
    if (!cliente) throw httpError('Cliente de renta de cancha no encontrado.', 404);
    assertSedeAccess(user, cliente.sedeId);
    return cliente;
  }

  async listarClientes(user: AuthUser, query: ListClientesRentaQuery) {
    if (requiereSedeAsignada(user.rol) && !user.sedeId) {
      throw httpError('El usuario no tiene una sede asignada.', 403);
    }
    const sedeId = resolveSedeIdFilter(user, query.sedeId);
    const q = query.q?.trim();

    const where: Prisma.ClienteRentaCanchaWhereInput = {
      ...(sedeId ? { sedeId } : {}),
      ...(query.activo === 'true' ? { activo: true } : {}),
      ...(query.activo === 'false' ? { activo: false } : {}),
      ...(q
        ? {
            OR: [
              { nombre: { contains: q, mode: 'insensitive' } },
              { telefono: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const clientes = await db.clienteRentaCancha.findMany({
      where,
      include: { sede: { select: { id: true, nombre: true } } },
      orderBy: [{ nombre: 'asc' }],
    });

    return clientes.map((c) => this.serializarCliente(c));
  }

  async crearCliente(user: AuthUser, data: CreateClienteRentaInput) {
    const sedeId = resolverSedeObligatoria(user, data.sedeId);
    assertSedeAccess(user, sedeId);

    const sede = await db.sede.findFirst({
      where: { id: sedeId, activo: true },
      select: { id: true, nombre: true },
    });
    if (!sede) throw httpError('Sede no encontrada o inactiva.', 404);

    const cliente = await db.clienteRentaCancha.create({
      data: {
        sedeId,
        nombre: data.nombre.trim(),
        telefono: data.telefono?.trim() || null,
        email: data.email?.trim() || null,
        notas: data.notas?.trim() || null,
      },
      include: { sede: { select: { id: true, nombre: true } } },
    });

    return this.serializarCliente(cliente);
  }

  async actualizarCliente(user: AuthUser, id: string, data: UpdateClienteRentaInput) {
    await this.getClienteConAcceso(id, user);

    const cliente = await db.clienteRentaCancha.update({
      where: { id },
      data: {
        ...(data.nombre !== undefined ? { nombre: data.nombre.trim() } : {}),
        ...(data.telefono !== undefined
          ? { telefono: data.telefono?.trim() || null }
          : {}),
        ...(data.email !== undefined ? { email: data.email?.trim() || null } : {}),
        ...(data.notas !== undefined ? { notas: data.notas?.trim() || null } : {}),
        ...(data.activo !== undefined ? { activo: data.activo } : {}),
      },
      include: { sede: { select: { id: true, nombre: true } } },
    });

    return this.serializarCliente(cliente);
  }

  async obtenerCliente(user: AuthUser, id: string) {
    const cliente = await this.getClienteConAcceso(id, user);
    return this.serializarCliente(cliente);
  }

  async obtenerHoja(user: AuthUser, clienteId: string) {
    const cliente = await this.getClienteConAcceso(clienteId, user);

    const [deudasRaw, pagos] = await Promise.all([
      db.grupoCobro.findMany({
        where: {
          origen: 'RENTA_CANCHA',
          clienteRentaCanchaId: clienteId,
          estado: { in: ['PENDIENTE', 'ABIERTO'] },
        },
        include: grupoCobroInclude,
        orderBy: [{ createdAt: 'asc' }],
      }),
      db.pagoRentaCancha.findMany({
        where: { clienteId },
        include: {
          notaPago: { select: notaPagoResumenSelect },
          movimiento: { select: { id: true, recibo: true } },
        },
        orderBy: { fecha: 'asc' },
      }),
    ]);

    const deudas = deudasRaw.map((g) => serializarGrupoCobro(g));
    const totalAdeudo = money(deudas.reduce((s, d) => s + d.montoPendiente, 0));

    const historial = pagos.map((p) => {
      const nota = p.notaPago ? serializarNotaPagoResumen(p.notaPago) : null;
      return {
        id: p.id,
        monto: money(p.monto),
        montoDescuento: money(p.montoDescuento),
        montoExcedente: money(p.montoExcedente),
        fecha: isoLocalCdmx(p.fecha),
        fechaTexto: formatFechaHoraCdmx(p.fecha),
        folio: nota?.folio ?? p.movimiento?.recibo ?? p.recibo ?? null,
        metodoPago: p.metodoPago,
        concepto: p.concepto,
        grupoCobroId: p.grupoCobroId,
        numeroAbono: p.numeroAbono,
        ...(nota ? { notaPago: nota } : {}),
        createdAt: p.createdAt.toISOString(),
      };
    });

    const montoPagado = money(pagos.reduce((s, p) => s + Number(p.monto), 0));
    const montoDescuentos = money(pagos.reduce((s, p) => s + Number(p.montoDescuento), 0));

    return {
      cliente: this.serializarCliente(cliente),
      saldoAFavor: money(cliente.saldoAFavor),
      deudas,
      totalAdeudo,
      historial,
      resumen: {
        montoPagado,
        montoDescuentos,
        totalAdeudo,
        saldoAFavor: money(cliente.saldoAFavor),
      },
    };
  }

  async crearCargo(user: AuthUser, data: CreateCargoRentaInput) {
    const cliente = await this.getClienteConAcceso(data.clienteId, user);
    if (!cliente.activo) throw httpError('El cliente está de baja.', 400);

    const montoBruto = money(data.montoBruto);
    const montoDescuento = money(Math.min(money(data.montoDescuento ?? 0), montoBruto));
    const montoNeto = money(montoBruto - montoDescuento);
    const fecha = data.fechaInicio ? normalizarFechaPagoRegistro(data.fechaInicio) : new Date();

    const grupo = await db.$transaction(async (tx) =>
      crearDeudaPendienteEnTx(tx, {
        origen: 'RENTA_CANCHA',
        sedeId: cliente.sedeId,
        clienteRentaCanchaId: cliente.id,
        montoBruto,
        montoDescuento,
        motivoDescuento: null,
        tipoDescuentoId: null,
        montoNeto,
        registradoPor: user.id,
        fecha,
        conceptoTexto: data.conceptoTexto.trim(),
        fechaInicio: data.fechaInicio ? normalizarFechaPagoRegistro(data.fechaInicio) : null,
      })
    );

    return serializarGrupoCobro(grupo);
  }

  async registrarPago(user: AuthUser, data: CreatePagoRentaInput) {
    const cliente = await this.getClienteConAcceso(data.clienteId, user);
    if (!cliente.activo) throw httpError('El cliente está de baja.', 400);

    const metodoPago = data.metodoPago;
    const conciliado = conciliadoDesdeMetodo(metodoPago);
    const monto = money(data.monto);
    const montoDescuento = money(data.montoDescuento ?? 0);
    const fecha = normalizarFechaPagoRegistro(data.fecha);
    const aplicarSaldo = data.aplicarSaldoAFavor !== false;
    const sedeId = cliente.sedeId;

    const resultado = await db.$transaction(async (tx) => {
      let saldoActual = money(cliente.saldoAFavor);
      let grupoDeuda: Awaited<ReturnType<typeof obtenerGrupoCobroActivo>> | null = null;
      let abonoGrupo: Awaited<ReturnType<typeof registrarAbonoGrupoEnTx>> | null = null;
      let montoExcedente = 0;
      let montoDesdeSaldo = 0;

      if (data.soloAnticipo) {
        grupoDeuda = null;
      } else if (data.grupoCobroId) {
        grupoDeuda = await obtenerGrupoCobroActivo(tx, data.grupoCobroId);
        if (grupoDeuda.origen !== 'RENTA_CANCHA') {
          throw httpError('La deuda no corresponde a renta de cancha.', 400);
        }
        if (grupoDeuda.clienteRentaCanchaId !== cliente.id) {
          throw httpError('La deuda no pertenece a este cliente.', 400);
        }
      } else {
        const masAntigua = await tx.grupoCobro.findFirst({
          where: {
            origen: 'RENTA_CANCHA',
            clienteRentaCanchaId: cliente.id,
            estado: { in: ['PENDIENTE', 'ABIERTO'] },
          },
          orderBy: [{ createdAt: 'asc' }],
          include: grupoCobroInclude,
        });
        grupoDeuda = masAntigua;
      }

      if (grupoDeuda) {
        const pendiente = money(money(grupoDeuda.montoNeto) - money(grupoDeuda.montoPagado));

        // Efectivo primero: cubre el cargo; el sobrante es excedente.
        // El saldo a favor solo completa si el efectivo no alcanza.
        const fromCash = money(Math.min(monto, Math.max(0, pendiente)));
        montoExcedente = money(monto - fromCash);
        const pendienteTrasCash = money(pendiente - fromCash);

        if (aplicarSaldo && saldoActual > 0.009 && pendienteTrasCash > 0.009) {
          montoDesdeSaldo = money(Math.min(saldoActual, pendienteTrasCash));
        }

        const abonoTotal = money(montoDesdeSaldo + fromCash);

        if (abonoTotal > 0.009) {
          abonoGrupo = await registrarAbonoGrupoEnTx(tx, grupoDeuda, abonoTotal);
          grupoDeuda = abonoGrupo.grupo;
        }

        saldoActual = money(saldoActual - montoDesdeSaldo + montoExcedente);
      } else {
        // Sin deuda: todo el pago es anticipo / saldo a favor.
        montoExcedente = monto;
        saldoActual = money(saldoActual + monto);
      }

      if (money(saldoActual) !== money(cliente.saldoAFavor)) {
        await tx.clienteRentaCancha.update({
          where: { id: cliente.id },
          data: { saldoAFavor: Math.max(0, money(saldoActual)) },
        });
      }

      const conceptoPago =
        data.concepto?.trim() ||
        grupoDeuda?.conceptoTexto?.trim() ||
        (grupoDeuda ? `Pago renta cancha: ${cliente.nombre}` : `Anticipo renta cancha: ${cliente.nombre}`);

      const ingreso = await tx.movimientoFinanciero.create({
        data: {
          tipo: 'INGRESO',
          categoria: CATEGORIA_RENTA,
          clave: CLAVE_RENTA,
          concepto: conceptoPago,
          nombre: cliente.nombre,
          monto,
          fecha,
          metodoPago,
          conciliado,
          sedeId,
          clienteRentaCanchaId: cliente.id,
          registradoPor: user.id,
        },
        select: { id: true, recibo: true },
      });

      if (montoDescuento > 0) {
        await tx.movimientoFinanciero.create({
          data: {
            tipo: 'DESCUENTO',
            categoria: 'BECAS',
            clave: CLAVE_RENTA,
            concepto: `Descuento renta cancha: ${cliente.nombre}`,
            nombre: cliente.nombre,
            monto: montoDescuento,
            fecha,
            metodoPago,
            conciliado,
            sedeId,
            clienteRentaCanchaId: cliente.id,
            registradoPor: user.id,
          },
        });
      }

      const pago = await tx.pagoRentaCancha.create({
        data: {
          clienteId: cliente.id,
          sedeId,
          monto,
          montoDescuento,
          montoExcedente,
          montoDesdeSaldo,
          concepto: conceptoPago,
          metodoPago,
          fecha,
          movimientoId: ingreso.id,
          ...(grupoDeuda?.id
            ? {
                grupoCobroId: grupoDeuda.id,
                numeroAbono: abonoGrupo?.numeroAbono ?? null,
              }
            : {}),
          registradoPor: user.id,
        },
      });

      const montoNeto = money(pago.monto);
      const montoBrutoNota = money(montoNeto + montoDescuento);
      const nota = await crearNotaDesdePagoRenta(tx, {
        movimientoId: ingreso.id,
        sedeId,
        pagadorNombre: cliente.nombre,
        concepto: conceptoPago,
        ...(montoDescuento > 0 ? { conceptoDetalle: `Descuento: $${montoDescuento}` } : {}),
        montoBruto: montoBrutoNota,
        montoDescuento,
        montoNeto,
        metodoPago,
        fechaPago: fecha,
        registradoPor: user.id,
        clienteRentaCanchaId: cliente.id,
        pagoRentaCanchaId: pago.id,
        ...(grupoDeuda?.id
          ? { grupoCobroId: grupoDeuda.id, numeroAbono: abonoGrupo?.numeroAbono ?? null }
          : {}),
      });

      return {
        pago,
        notaPago: serializarNotaPago(nota),
      };
    });

    const hoja = await this.obtenerHoja(user, cliente.id);

    return {
      pago: this.serializarPago(resultado.pago, resultado.notaPago),
      notaPago: resultado.notaPago,
      hoja,
    };
  }
}
