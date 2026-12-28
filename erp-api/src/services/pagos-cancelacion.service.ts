import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import type { CancelarPagoInput, CancelarPagoModuloInput, ListCancelacionesQuery } from '../schema/pago-cancelacion.schema.js';
import { sincronizarEstatusAdeudoAlumno } from './adeudos-sync.service.js';
import { ClavesAutorizacionService } from './claves-autorizacion.service.js';
import { TorneosService } from './torneos.service.js';
import {
  calcularAdeudosCursoVerano,
  estatusPagoDesdeAdeudosCursoVerano,
  mapPagosCursoVeranoRows,
} from '../utils/curso-verano-adeudos.js';
import { endOfDay, startOfDay } from '../utils/dateRange.js';
import { money } from '../utils/money.js';
import { assertSedeAccess } from '../utils/sedeAccess.js';
import { httpError } from '../utils/httpError.js';
import { formatFechaHoraCdmx } from '../utils/zona-horaria.js';
import {
  assertNoCancelacionPrevia,
  capturarSnapshotCancelacion,
  crearAuditoriaCancelacion,
  eliminarMovimientoSiExiste,
  marcarNotaCancelada,
  type SentidoCancelacion,
  type SnapshotCancelacion,
} from './pago-cancelacion-cascade.js';
import { reconciliarGrupoCobroTrasCancelarAbono } from './grupo-cobro.service.js';
import { puedeAutorizarDescuentoCobro } from './verificacion-descuento.service.js';

function camposSnapshotAuditoria(snap: SnapshotCancelacion) {
  return {
    folio: snap.folio,
    metodoPago: snap.metodoPago,
    fechaMovimiento: snap.fechaMovimiento,
    conceptoSnapshot: snap.conceptoSnapshot,
    personaSnapshot: snap.personaSnapshot,
    sentidoCancelacion: snap.sentidoCancelacion,
    notaPagoId: snap.notaPagoId,
  };
}

const usuarioResumenSelect = {
  id: true,
  nombre: true,
  email: true,
  rol: true,
} as const;

export class PagosCancelacionService {
  private readonly clavesAutorizacion = new ClavesAutorizacionService();
  private readonly torneosService = new TorneosService();

  private async resolveAutorizacion(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    input: CancelarPagoModuloInput
  ): Promise<{ id: string | null; autorizadoPor: string; canceladoPor: string; solicitudCancelacionId?: string }> {
    if (input.autorizacionPrevia) {
      return {
        id: null,
        autorizadoPor: input.autorizacionPrevia.autorizadoPor,
        canceladoPor: input.autorizacionPrevia.canceladoPor ?? user.id,
        ...(input.autorizacionPrevia.solicitudCancelacionId
          ? { solicitudCancelacionId: input.autorizacionPrevia.solicitudCancelacionId }
          : {}),
      };
    }
    // Admin/coord: cancelación directa por rol, sin clave.
    if (puedeAutorizarDescuentoCobro(user.rol)) {
      return { id: null, autorizadoPor: user.id, canceladoPor: user.id };
    }
    const clave = (input.claveAutorizacion ?? '').trim();
    if (!clave) {
      throw httpError('Se requiere autorización previa o clave personal de admin/coordinador.', 400);
    }
    const auth = await this.clavesAutorizacion.verificarYConsumir(tx, clave, user.id);
    return { id: auth.id, autorizadoPor: auth.autorizadoPor, canceladoPor: user.id };
  }


  async listarHistorial(_user: AuthUser, query: ListCancelacionesQuery) {
    const where: Prisma.PagoCancelacionWhereInput = {};

    if (query.tipo) where.tipo = query.tipo;
    if (query.pagoId) where.pagoId = query.pagoId;
    if (query.origenModulo) where.origenModulo = query.origenModulo;

    // TORNEO legacy: muchas auditorías se guardaron sin sedeId; al filtrar por sede
    // también se incluyen las de tipo TORNEO con sede nula para que no “desaparezcan”.
    if (query.sedeId) {
      if (query.tipo === 'TORNEO') {
        where.OR = [{ sedeId: query.sedeId }, { sedeId: null }];
      } else {
        where.sedeId = query.sedeId;
      }
    }

    if (query.fechaDesde || query.fechaHasta) {
      where.createdAt = {};
      if (query.fechaDesde) where.createdAt.gte = startOfDay(query.fechaDesde);
      if (query.fechaHasta) where.createdAt.lte = endOfDay(query.fechaHasta);
    }

    const filas = await db.pagoCancelacion.findMany({
      where,
      include: {
        cancelador: { select: usuarioResumenSelect },
        autorizador: { select: usuarioResumenSelect },
      },
      orderBy: { createdAt: 'desc' },
      take: query.limit,
    });

    return filas.map((fila) => ({
      id: fila.id,
      tipo: fila.tipo,
      pagoId: fila.pagoId,
      movimientoId: fila.movimientoId,
      notaPagoId: fila.notaPagoId,
      folio: fila.folio,
      metodoPago: fila.metodoPago,
      fechaMovimiento: fila.fechaMovimiento?.toISOString() ?? null,
      conceptoSnapshot: fila.conceptoSnapshot,
      personaSnapshot: fila.personaSnapshot,
      sentidoCancelacion: fila.sentidoCancelacion,
      loteId: fila.loteId,
      solicitudCancelacionId: fila.solicitudCancelacionId,
      claveAutorizacionId: fila.claveAutorizacionId,
      monto: money(fila.monto),
      montoDescuento: money(fila.montoDescuento),
      motivo: fila.motivo,
      origenModulo: fila.origenModulo,
      sedeId: fila.sedeId,
      canceladoPor: {
        id: fila.cancelador.id,
        nombre: fila.cancelador.nombre,
        email: fila.cancelador.email,
        rol: fila.cancelador.rol,
      },
      autorizadoPor: {
        id: fila.autorizador.id,
        nombre: fila.autorizador.nombre,
        email: fila.autorizador.email,
        rol: fila.autorizador.rol,
      },
      canceladoAt: fila.createdAt.toISOString(),
      canceladoAtTexto: formatFechaHoraCdmx(fila.createdAt),
    }));
  }

  async cancelar(user: AuthUser, input: CancelarPagoInput) {
    const modulo: CancelarPagoModuloInput = {
      claveAutorizacion: input.claveAutorizacion,
      ...(input.motivo !== undefined ? { motivo: input.motivo } : {}),
    };

    const ids = [
      ...new Set(
        [input.pagoId, ...(input.pagoIds ?? [])].filter(Boolean)
      ),
    ];

    switch (input.tipo) {
      case 'ACADEMIA':
        return this.cancelarAcademiaIds(user, ids, modulo);
      case 'CURSO_VERANO':
        return this.cancelarCursoVerano(user, input.pagoId, modulo);
      case 'TORNEO':
        return this.ejecutarCancelarTorneo(user, input.pagoId, modulo);
      case 'RENTA_CANCHA':
        return this.ejecutarCancelarRenta(user, input.pagoId, modulo);
      case 'EGRESO':
        return this.cancelarEgresos(user, ids, modulo);
      default:
        throw httpError('Tipo de pago no soportado para cancelación.', 400);
    }
  }


  /** Ejecuta la cancelación real tras aprobar una solicitud (sin revalidar clave aleatoria). */
  async ejecutarCancelacionAprobada(
    solicitanteAsUser: AuthUser,
    input: CancelarPagoInput & { tipo: CancelarPagoInput['tipo'] },
    meta: { autorizadoPor: string; solicitudCancelacionId: string; canceladoPor: string }
  ) {
    const modulo: CancelarPagoModuloInput = {
      ...(input.motivo !== undefined ? { motivo: input.motivo } : {}),
      autorizacionPrevia: {
        autorizadoPor: meta.autorizadoPor,
        canceladoPor: meta.canceladoPor,
        solicitudCancelacionId: meta.solicitudCancelacionId,
      },
    };
    const ids = [...new Set([input.pagoId, ...(input.pagoIds ?? [])].filter(Boolean))];
    switch (input.tipo) {
      case 'ACADEMIA':
        return this.cancelarAcademiaIds(solicitanteAsUser, ids, modulo);
      case 'CURSO_VERANO':
        return this.cancelarCursoVerano(solicitanteAsUser, input.pagoId, modulo);
      case 'TORNEO':
        return this.ejecutarCancelarTorneo(
          solicitanteAsUser,
          input.pagoId,
          modulo,
          input.equipoId
        );
      case 'RENTA_CANCHA':
        return this.ejecutarCancelarRenta(solicitanteAsUser, input.pagoId, modulo);
      case 'EGRESO':
        return this.cancelarEgresos(solicitanteAsUser, ids, modulo);
      default:
        throw httpError('Tipo de pago no soportado para cancelación.', 400);
    }
  }

  /** Alias: cancelar un egreso por ID de MovimientoFinanciero. */
  async cancelarEgresoMovimiento(
    user: AuthUser,
    movimientoId: string,
    input: CancelarPagoModuloInput
  ) {
    return this.cancelarEgresos(user, [movimientoId], input);
  }

  async cancelarPagoAcademia(user: AuthUser, pagoId: string, input: CancelarPagoModuloInput) {
    return this.cancelarAcademiaIds(user, [pagoId], input);
  }

  async cancelarPagoCursoVerano(
    user: AuthUser,
    cursoId: string,
    pagoId: string,
    input: CancelarPagoModuloInput
  ) {
    const pago = await db.pagoCursoVerano.findUnique({
      where: { id: pagoId },
      select: { id: true, cursoVeranoId: true },
    });
    if (!pago) throw httpError('Pago de curso de verano no encontrado.', 404);
    if (pago.cursoVeranoId !== cursoId) {
      throw httpError('El pago no pertenece a este curso de verano.', 400);
    }
    return this.cancelarCursoVerano(user, pagoId, input);
  }

  async cancelarPagoTorneo(
    user: AuthUser,
    equipoId: string,
    pagoId: string,
    input: CancelarPagoModuloInput
  ) {
    const pago = await db.pagoTorneoEquipo.findUnique({
      where: { id: pagoId },
      select: { id: true, equipoTorneoId: true },
    });
    if (!pago) throw httpError('Pago de torneo no encontrado.', 404);
    if (pago.equipoTorneoId !== equipoId) {
      throw httpError('El pago no pertenece a este equipo de torneo.', 400);
    }
    return this.ejecutarCancelarTorneo(user, pagoId, input, equipoId);
  }

  private async cancelarAcademia(user: AuthUser, pagoId: string, input: CancelarPagoModuloInput) {
    return this.cancelarAcademiaIds(user, [pagoId], input);
  }

  /**
   * El historial de academia expone IDs de MovimientoFinanciero; la tabla Pago
   * tiene su propio UUID (ligado por movimientoId). Aceptamos ambos.
   */
  private async resolverPagosAcademiaPorIds(
    ids: string[],
    opts?: { allowMissing?: boolean }
  ) {
    const unique = [...new Set(ids.filter(Boolean))];
    if (unique.length === 0) throw httpError('ID de pago inválido.', 400);

    const pagoInclude = {
      alumno: {
        select: { id: true, nombre: true, apellido: true, grupo: { select: { sedeId: true } } },
      },
      notaPago: { select: { id: true, folio: true } },
      movimiento: {
        select: {
          id: true,
          sedeId: true,
          recibo: true,
          metodoPago: true,
          fecha: true,
          concepto: true,
          nombre: true,
          responsable: true,
        },
      },
      grupoCobro: { select: { id: true } },
    } as const;

    const encontrados = await db.pago.findMany({
      where: {
        OR: [{ id: { in: unique } }, { movimientoId: { in: unique } }],
      },
      include: pagoInclude,
    });

    const porClave = new Map<string, (typeof encontrados)[number]>();
    for (const p of encontrados) {
      porClave.set(p.id, p);
      if (p.movimientoId) porClave.set(p.movimientoId, p);
    }

    const pagos: Array<(typeof encontrados)[number]> = [];
    const vistos = new Set<string>();
    for (const id of unique) {
      const pago = porClave.get(id);
      if (!pago) {
        if (opts?.allowMissing) continue;
        throw httpError('Pago de academia no encontrado.', 404);
      }
      if (vistos.has(pago.id)) continue;
      vistos.add(pago.id);
      pagos.push(pago);
    }

    return pagos;
  }

  private async cancelarAcademiaIds(
    user: AuthUser,
    ids: string[],
    input: CancelarPagoModuloInput
  ) {
    // Al aprobar solicitud: si los pagos ya no están, no fallar (idempotente).
    const allowMissing = Boolean(input.autorizacionPrevia?.solicitudCancelacionId);
    let pagos = await this.resolverPagosAcademiaPorIds(ids, { allowMissing });

    // Si algún pago pertenece a una NPU, cancelar TODOS los pagos de esa nota unificada
    // (una sola nota del cobro → se limpia el comprobante completo).
    const notaIds = pagos.map((p) => p.notaPago?.id).filter(Boolean) as string[];
    if (notaIds.length > 0) {
      const items = await db.notaPagoUnificadaItem.findMany({
        where: { notaPagoId: { in: notaIds } },
        select: { notaUnificadaId: true },
      });
      const npuIds = [...new Set(items.map((i) => i.notaUnificadaId))];
      if (npuIds.length > 0) {
        const hermanos = await db.notaPagoUnificadaItem.findMany({
          where: { notaUnificadaId: { in: npuIds } },
          select: {
            notaPago: {
              select: { pagoId: true, movimientoId: true },
            },
          },
        });
        const extraIds = hermanos.flatMap((h) =>
          [h.notaPago?.pagoId, h.notaPago?.movimientoId].filter(Boolean)
        ) as string[];
        if (extraIds.length > 0) {
          pagos = await this.resolverPagosAcademiaPorIds(
            [...pagos.map((p) => p.id), ...extraIds],
            { allowMissing }
          );
        }
      }
    }

    if (pagos.length === 0) {
      if (allowMissing) return [];
      throw httpError('Pago de academia no encontrado.', 404);
    }

    for (const pago of pagos) {
      const sedeId = pago.movimiento?.sedeId ?? pago.alumno.grupo.sedeId;
      assertSedeAccess(user, sedeId);
      await assertNoCancelacionPrevia(db, 'ACADEMIA', pago.id);
    }

    const alumnoIdsMensualidad = new Set(
      pagos.filter((p) => p.concepto === 'MENSUALIDAD').map((p) => p.alumnoId)
    );

    const loteId = randomUUID();
    const resultado = await db.$transaction(async (tx) => {
      const autorizacion = await this.resolveAutorizacion(tx, user, input);

      const auditorias = [];
      const gruposAReconciliar = new Set<string>();
      for (const pago of pagos) {
        if (pago.grupoCobroId) gruposAReconciliar.add(pago.grupoCobroId);

        const snap = await capturarSnapshotCancelacion(tx, {
          notaPagoId: pago.notaPago?.id,
          movimientoId: pago.movimientoId,
          sentido: 'INGRESO',
          conceptoFallback: pago.concepto,
          personaFallback: `${pago.alumno.nombre} ${pago.alumno.apellido}`.trim(),
          metodoFallback: pago.metodoPago,
          fechaFallback: pago.fechaPago,
        });

        await marcarNotaCancelada(tx, {
          notaPagoId: pago.notaPago?.id,
          movimientoId: pago.movimientoId,
          motivo: input.motivo,
        });

        await tx.pago.delete({ where: { id: pago.id } });
        await eliminarMovimientoSiExiste(tx, pago.movimientoId);

        auditorias.push(
          await crearAuditoriaCancelacion(tx, {
            tipo: 'ACADEMIA',
            pagoId: pago.id,
            movimientoId: pago.movimientoId,
            ...camposSnapshotAuditoria(snap),
            loteId,
            monto: pago.monto,
            montoDescuento: pago.montoDescuento,
            motivo: input.motivo ?? null,
            ...(autorizacion.id ? { claveAutorizacionId: autorizacion.id } : {}),
            // 1 solicitud → N auditorías (el unique legacy ya se eliminó).
            ...(autorizacion.solicitudCancelacionId
              ? { solicitudCancelacionId: autorizacion.solicitudCancelacionId }
              : {}),
            canceladoPor: autorizacion.canceladoPor,
            autorizadoPor: autorizacion.autorizadoPor,
            origenModulo: 'ACADEMIA',
            sedeId: pago.movimiento?.sedeId ?? pago.alumno.grupo.sedeId,
          })
        );
      }

      for (const grupoId of gruposAReconciliar) {
        await reconciliarGrupoCobroTrasCancelarAbono(tx, grupoId);
      }

      return auditorias;
    });

    for (const alumnoId of alumnoIdsMensualidad) {
      await sincronizarEstatusAdeudoAlumno(alumnoId);
    }

    const primero = pagos[0]!;
    const base = this.serializarCancelacion(resultado[0]!, {
      tipo: 'ACADEMIA',
      alumno: `${primero.alumno.nombre} ${primero.alumno.apellido}`.trim(),
      concepto: primero.concepto,
    });

    if (pagos.length === 1) return base;

    const totalMonto = pagos.reduce((s, p) => s + money(p.monto), 0);
    return {
      ...base,
      monto: totalMonto,
      mensaje: `Cobro múltiple cancelado (${pagos.length} pagos).`,
      cancelados: pagos.length,
    };
  }

  private async cancelarCursoVerano(user: AuthUser, pagoId: string, input: CancelarPagoModuloInput) {
    const pago = await db.pagoCursoVerano.findUnique({
      where: { id: pagoId },
      include: {
        inscripcion: {
          select: {
            id: true,
            nombre: true,
            apellido: true,
            modalidadAsistencia: true,
            estatusPago: true,
          },
        },
        cursoVerano: {
          select: {
            id: true,
            nombre: true,
            sedeId: true,
            precioInscripcion: true,
            precioSemanal: true,
            precioDiario: true,
          },
        },
        notaPago: { select: { id: true, folio: true } },
      },
    });

    if (!pago) throw httpError('Pago de curso de verano no encontrado.', 404);
    assertSedeAccess(user, pago.cursoVerano.sedeId);

    await assertNoCancelacionPrevia(db, 'CURSO_VERANO', pago.id);

    const curso = pago.cursoVerano;
    const inscripcion = pago.inscripcion;

    const resultado = await db.$transaction(async (tx) => {
      const autorizacion = await this.resolveAutorizacion(tx, user, input);

      const snap = await capturarSnapshotCancelacion(tx, {
        notaPagoId: pago.notaPago?.id,
        movimientoId: pago.movimientoId,
        sentido: 'INGRESO',
        conceptoFallback: pago.concepto,
        personaFallback: `${inscripcion.nombre} ${inscripcion.apellido}`.trim(),
        metodoFallback: pago.metodoPago,
        fechaFallback: pago.fechaPago,
      });

      await marcarNotaCancelada(tx, {
        notaPagoId: pago.notaPago?.id,
        movimientoId: pago.movimientoId,
        motivo: input.motivo,
      });

      const grupoCobroId = pago.grupoCobroId;
      await tx.pagoCursoVerano.delete({ where: { id: pago.id } });
      await eliminarMovimientoSiExiste(tx, pago.movimientoId);
      await reconciliarGrupoCobroTrasCancelarAbono(tx, grupoCobroId);

      const auditoria = await crearAuditoriaCancelacion(tx, {
        tipo: 'CURSO_VERANO',
        pagoId: pago.id,
        movimientoId: pago.movimientoId,
        ...camposSnapshotAuditoria(snap),
        loteId: randomUUID(),
        monto: pago.monto,
        montoDescuento: pago.montoDescuento,
        motivo: input.motivo ?? null,
        ...(autorizacion.id ? { claveAutorizacionId: autorizacion.id } : {}),
            ...(autorizacion.solicitudCancelacionId
              ? { solicitudCancelacionId: autorizacion.solicitudCancelacionId }
              : {}),
        canceladoPor: autorizacion.canceladoPor,
        autorizadoPor: autorizacion.autorizadoPor,
        origenModulo: 'CURSO_VERANO',
        sedeId: curso.sedeId,
      });

      const pagosRestantes = await tx.pagoCursoVerano.findMany({
        where: { inscripcionId: inscripcion.id },
        select: {
          concepto: true,
          monto: true,
          montoDescuento: true,
          semana: true,
          cantidad: true,
          fechaInicio: true,
          fechaPago: true,
        },
        orderBy: { fechaPago: 'asc' },
      });

      const adeudos = calcularAdeudosCursoVerano({
        pagos: mapPagosCursoVeranoRows(pagosRestantes),
        precioInscripcion: money(curso.precioInscripcion),
        precioSemanal: money(curso.precioSemanal),
        precioDiario: money(curso.precioDiario),
        modalidad: inscripcion.modalidadAsistencia,
      });

      const nuevoEstatus = estatusPagoDesdeAdeudosCursoVerano(adeudos);
      if (nuevoEstatus !== inscripcion.estatusPago) {
        await tx.inscripcionCursoVerano.update({
          where: { id: inscripcion.id },
          data: { estatusPago: nuevoEstatus },
        });
      }

      return { auditoria, adeudos, estatusPago: nuevoEstatus };
    });

    const pagador = `${inscripcion.nombre} ${inscripcion.apellido}`.trim();

    return {
      ...this.serializarCancelacion(resultado.auditoria, {
        tipo: 'CURSO_VERANO',
        curso: curso.nombre,
        inscrito: pagador,
        concepto: pago.concepto,
      }),
      estatusPago: resultado.estatusPago,
      adeudos: resultado.adeudos,
    };
  }

  private async ejecutarCancelarTorneo(
    user: AuthUser,
    pagoId: string,
    input: CancelarPagoModuloInput,
    equipoIdEsperado?: string
  ) {
    const pago = await db.pagoTorneoEquipo.findFirst({
      where: {
        OR: [{ id: pagoId }, { movimientoId: pagoId }],
      },
      include: {
        equipoTorneo: {
          select: {
            id: true,
            nombre: true,
            representanteNombre: true,
            torneo: { select: { id: true, nombre: true, sedeId: true } },
          },
        },
      },
    });

    if (!pago) {
      return this.ejecutarCancelarOtroIngresoTorneo(user, pagoId, input, equipoIdEsperado);
    }
    if (equipoIdEsperado && pago.equipoTorneo.id !== equipoIdEsperado) {
      throw httpError('El pago no pertenece a este equipo de torneo.', 400);
    }

    const equipo = pago.equipoTorneo;
    const equipoId = equipo.id;
    const sedeId = equipo.torneo.sedeId;
    if (sedeId) assertSedeAccess(user, sedeId);
    const etiquetaEquipoTorneo = `${equipo.nombre} - ${equipo.torneo.nombre}`;
    const montoDescuento = money(pago.montoDescuento);

    await assertNoCancelacionPrevia(db, 'TORNEO', pago.id);

    const resultado = await db.$transaction(async (tx) => {
      const autorizacion = await this.resolveAutorizacion(tx, user, input);

      const snap = await capturarSnapshotCancelacion(tx, {
        movimientoId: pago.movimientoId,
        sentido: 'INGRESO',
        conceptoFallback: pago.concepto,
        personaFallback: equipo.representanteNombre,
        metodoFallback: pago.metodoPago,
        fechaFallback: pago.fecha,
      });

      await marcarNotaCancelada(tx, {
        movimientoId: pago.movimientoId,
        motivo: input.motivo,
      });
      await eliminarMovimientoSiExiste(tx, pago.movimientoId);

      if (montoDescuento > 0 && sedeId) {
        await tx.movimientoFinanciero.deleteMany({
          where: {
            tipo: 'DESCUENTO',
            sedeId,
            fecha: pago.fecha,
            monto: montoDescuento,
            concepto: { contains: etiquetaEquipoTorneo },
          },
        });
      }

      await tx.pagoTorneoEquipo.delete({ where: { id: pago.id } });

      return crearAuditoriaCancelacion(tx, {
        tipo: 'TORNEO',
        pagoId: pago.id,
        movimientoId: pago.movimientoId,
        ...camposSnapshotAuditoria(snap),
        loteId: randomUUID(),
        monto: pago.monto,
        montoDescuento,
        motivo: input.motivo ?? null,
        ...(autorizacion.id ? { claveAutorizacionId: autorizacion.id } : {}),
            ...(autorizacion.solicitudCancelacionId
              ? { solicitudCancelacionId: autorizacion.solicitudCancelacionId }
              : {}),
        canceladoPor: autorizacion.canceladoPor,
        autorizadoPor: autorizacion.autorizadoPor,
        origenModulo: 'TORNEO',
        ...(sedeId ? { sedeId } : {}),
      });
    });

    const hoja = await this.torneosService.obtenerHojaEquipo(equipoId, user);

    return {
      ...this.serializarCancelacion(resultado, {
        tipo: 'TORNEO',
        equipo: equipo.nombre,
        torneo: equipo.torneo.nombre,
        representante: equipo.representanteNombre,
      }),
      equipoId,
      resumenFinanciero: hoja.resumenFinanciero,
    };
  }

  /**
   * Cancela "otros ingresos" de torneo (MovimientoFinanciero INGRESO sin
   * PagoTorneoEquipo). Acepta id de movimiento; si pertenece a NPU, cancela todos.
   */
  private async ejecutarCancelarOtroIngresoTorneo(
    user: AuthUser,
    movimientoId: string,
    input: CancelarPagoModuloInput,
    equipoIdEsperado?: string
  ) {
    const seed = await db.movimientoFinanciero.findUnique({
      where: { id: movimientoId },
      include: {
        notaPago: { select: { id: true, origen: true, folio: true } },
        pagoTorneoVinculado: { select: { id: true } },
        pagoVinculado: { select: { id: true } },
        pagoCursoVeranoVinculado: { select: { id: true } },
        pagoRentaCanchaVinculado: { select: { id: true } },
        equipoTorneo: {
          select: {
            id: true,
            nombre: true,
            representanteNombre: true,
            torneo: { select: { id: true, nombre: true, sedeId: true } },
          },
        },
        sede: { select: { id: true, nombre: true } },
      },
    });

    if (!seed) throw httpError('Ingreso de torneo no encontrado.', 404);
    if (seed.tipo !== 'INGRESO') {
      throw httpError('Solo se pueden cancelar ingresos de torneo por esta vía.', 400);
    }
    if (
      seed.pagoTorneoVinculado ||
      seed.pagoVinculado ||
      seed.pagoCursoVeranoVinculado ||
      seed.pagoRentaCanchaVinculado
    ) {
      throw httpError(
        'Este movimiento está vinculado a un pago de cuota. Cancélalo desde la hoja del equipo.',
        400
      );
    }
    const esTorneo =
      seed.equipoTorneoId != null || seed.notaPago?.origen === 'TORNEO';
    if (!esTorneo) {
      throw httpError('El movimiento no corresponde a otros ingresos de torneo.', 400);
    }
    if (equipoIdEsperado && seed.equipoTorneoId && seed.equipoTorneoId !== equipoIdEsperado) {
      throw httpError('El ingreso no pertenece a este equipo de torneo.', 400);
    }
    assertSedeAccess(user, seed.sedeId);

    let ids = [seed.id];
    if (seed.notaPago?.id) {
      const items = await db.notaPagoUnificadaItem.findMany({
        where: { notaPagoId: seed.notaPago.id },
        select: { notaUnificadaId: true },
      });
      const npuIds = [...new Set(items.map((i) => i.notaUnificadaId))];
      if (npuIds.length > 0) {
        const hermanos = await db.notaPagoUnificadaItem.findMany({
          where: { notaUnificadaId: { in: npuIds } },
          select: { notaPago: { select: { movimientoId: true } } },
        });
        const extra = hermanos
          .map((h) => h.notaPago?.movimientoId)
          .filter(Boolean) as string[];
        ids = [...new Set([...ids, ...extra])];
      }
    }

    const movimientos = await db.movimientoFinanciero.findMany({
      where: { id: { in: ids } },
      include: {
        notaPago: { select: { id: true, origen: true } },
        pagoTorneoVinculado: { select: { id: true } },
        equipoTorneo: {
          select: {
            id: true,
            nombre: true,
            representanteNombre: true,
            torneo: { select: { nombre: true } },
          },
        },
        sede: { select: { nombre: true } },
      },
    });

    for (const mov of movimientos) {
      if (mov.tipo !== 'INGRESO' || mov.pagoTorneoVinculado) {
        throw httpError('Uno de los movimientos del cobro no es un otro ingreso cancelable.', 400);
      }
      assertSedeAccess(user, mov.sedeId);
      await assertNoCancelacionPrevia(db, 'TORNEO', mov.id);
    }

    const loteId = randomUUID();
    const resultado = await db.$transaction(async (tx) => {
      const autorizacion = await this.resolveAutorizacion(tx, user, input);

      const auditorias = [];
      for (const mov of movimientos) {
        const snap = await capturarSnapshotCancelacion(tx, {
          notaPagoId: mov.notaPago?.id,
          movimientoId: mov.id,
          sentido: 'INGRESO',
          conceptoFallback: mov.concepto,
          personaFallback: mov.equipoTorneo?.representanteNombre,
          metodoFallback: mov.metodoPago,
          fechaFallback: mov.fecha,
        });
        await marcarNotaCancelada(tx, {
          notaPagoId: mov.notaPago?.id,
          movimientoId: mov.id,
          motivo: input.motivo,
        });
        await tx.movimientoFinanciero.delete({ where: { id: mov.id } });

        auditorias.push(
          await crearAuditoriaCancelacion(tx, {
            tipo: 'TORNEO',
            pagoId: mov.id,
            movimientoId: mov.id,
            ...camposSnapshotAuditoria(snap),
            loteId,
            monto: mov.monto,
            montoDescuento: 0,
            motivo: input.motivo ?? null,
            ...(autorizacion.id ? { claveAutorizacionId: autorizacion.id } : {}),
            ...(autorizacion.solicitudCancelacionId
              ? { solicitudCancelacionId: autorizacion.solicitudCancelacionId }
              : {}),
            canceladoPor: autorizacion.canceladoPor,
            autorizadoPor: autorizacion.autorizadoPor,
            origenModulo: 'TORNEO',
            sedeId: mov.sedeId,
          })
        );
      }
      return auditorias;
    });

    const primero = movimientos[0]!;
    const totalMonto = movimientos.reduce((s, m) => s + money(m.monto), 0);
    const base = this.serializarCancelacion(resultado[0]!, {
      tipo: 'TORNEO',
      concepto: primero.concepto,
      sede: primero.sede.nombre,
      ...(primero.equipoTorneo
        ? {
            equipo: primero.equipoTorneo.nombre,
            torneo: primero.equipoTorneo.torneo.nombre,
            representante: primero.equipoTorneo.representanteNombre,
          }
        : { equipo: 'Sin equipo', torneo: 'Otros ingresos' }),
    });

    return {
      ...base,
      monto: totalMonto,
      mensaje:
        movimientos.length > 1
          ? `Cobro múltiple cancelado (${movimientos.length} ingresos).`
          : 'Otro ingreso de torneo cancelado correctamente.',
      ...(primero.equipoTorneoId ? { equipoId: primero.equipoTorneoId } : {}),
    };
  }

  private async ejecutarCancelarRenta(
    user: AuthUser,
    pagoId: string,
    input: CancelarPagoModuloInput
  ) {
    const pago = await db.pagoRentaCancha.findFirst({
      where: {
        OR: [{ id: pagoId }, { movimientoId: pagoId }],
      },
      include: {
        cliente: { select: { id: true, nombre: true, sedeId: true, saldoAFavor: true } },
        notaPago: { select: { id: true } },
        movimiento: { select: { id: true, sedeId: true } },
      },
    });
    if (!pago) throw httpError('Pago de renta de cancha no encontrado.', 404);

    const sedeId = pago.movimiento?.sedeId ?? pago.sedeId ?? pago.cliente.sedeId;
    assertSedeAccess(user, sedeId);
    await assertNoCancelacionPrevia(db, 'RENTA_CANCHA', pago.id);

    const montoDescuento = money(pago.montoDescuento);
    const montoExcedente = money(pago.montoExcedente);
    const montoDesdeSaldo = money(pago.montoDesdeSaldo);

    const resultado = await db.$transaction(async (tx) => {
      const autorizacion = await this.resolveAutorizacion(tx, user, input);

      const snap = await capturarSnapshotCancelacion(tx, {
        notaPagoId: pago.notaPago?.id,
        movimientoId: pago.movimientoId,
        sentido: 'INGRESO',
        conceptoFallback: pago.concepto,
        personaFallback: pago.cliente.nombre,
        metodoFallback: pago.metodoPago,
        fechaFallback: pago.fecha,
      });

      await marcarNotaCancelada(tx, {
        notaPagoId: pago.notaPago?.id,
        movimientoId: pago.movimientoId,
        motivo: input.motivo,
      });

      if (montoDescuento > 0 && sedeId) {
        await tx.movimientoFinanciero.deleteMany({
          where: {
            tipo: 'DESCUENTO',
            sedeId,
            fecha: pago.fecha,
            monto: montoDescuento,
            clienteRentaCanchaId: pago.clienteId,
            concepto: { contains: pago.cliente.nombre },
          },
        });
      }

      await tx.pagoRentaCancha.delete({ where: { id: pago.id } });
      await eliminarMovimientoSiExiste(tx, pago.movimientoId);

      if (pago.grupoCobroId) {
        await reconciliarGrupoCobroTrasCancelarAbono(tx, pago.grupoCobroId);
      }

      const saldoActual = money(pago.cliente.saldoAFavor);
      const saldoNuevo = money(Math.max(0, saldoActual - montoExcedente + montoDesdeSaldo));
      if (saldoNuevo !== saldoActual) {
        await tx.clienteRentaCancha.update({
          where: { id: pago.clienteId },
          data: { saldoAFavor: saldoNuevo },
        });
      }

      return crearAuditoriaCancelacion(tx, {
        tipo: 'RENTA_CANCHA',
        pagoId: pago.id,
        movimientoId: pago.movimientoId,
        ...camposSnapshotAuditoria(snap),
        loteId: randomUUID(),
        monto: pago.monto,
        montoDescuento,
        motivo: input.motivo ?? null,
        ...(autorizacion.id ? { claveAutorizacionId: autorizacion.id } : {}),
            ...(autorizacion.solicitudCancelacionId
              ? { solicitudCancelacionId: autorizacion.solicitudCancelacionId }
              : {}),
        canceladoPor: autorizacion.canceladoPor,
        autorizadoPor: autorizacion.autorizadoPor,
        origenModulo: 'RENTA_CANCHA',
        sedeId,
      });
    });

    return this.serializarCancelacion(resultado, {
      tipo: 'RENTA_CANCHA',
      cliente: pago.cliente.nombre,
      concepto: pago.concepto,
    });
  }

  private static readonly TIPOS_EGRESO = ['EGRESO', 'GASTO', 'NOMINA', 'RETIRO'] as const;

  /**
   * Cancela uno o varios egresos (MovimientoFinanciero) con una sola clave.
   * En auditoría, pagoId = movimientoId y tipo = EGRESO.
   */
  private async cancelarEgresos(
    user: AuthUser,
    movimientoIds: string[],
    input: CancelarPagoModuloInput
  ) {
    const ids = [...new Set(movimientoIds.filter(Boolean))];
    if (ids.length === 0) throw httpError('ID de egreso inválido.', 400);

    // Al aprobar solicitud: si los egresos ya no están, no fallar (idempotente).
    const allowMissing = Boolean(input.autorizacionPrevia?.solicitudCancelacionId);

    const movimientos = await db.movimientoFinanciero.findMany({
      where: { id: { in: ids } },
      include: {
        notaPago: { select: { id: true, origen: true } },
        pagoVinculado: { select: { id: true } },
        pagoTorneoVinculado: { select: { id: true } },
        pagoCursoVeranoVinculado: { select: { id: true } },
        pagoRentaCanchaVinculado: { select: { id: true } },
        sede: { select: { id: true, nombre: true } },
      },
    });

    if (movimientos.length !== ids.length && !allowMissing) {
      throw httpError('Uno o más egresos no fueron encontrados.', 404);
    }

    if (movimientos.length === 0) {
      if (allowMissing) return [];
      throw httpError('Uno o más egresos no fueron encontrados.', 404);
    }

    for (const mov of movimientos) {
      if (!PagosCancelacionService.TIPOS_EGRESO.includes(mov.tipo as (typeof PagosCancelacionService.TIPOS_EGRESO)[number])) {
        throw httpError('Solo se pueden cancelar movimientos de tipo egreso (gasto, nómina o retiro).', 400);
      }
      if (
        mov.pagoVinculado ||
        mov.pagoTorneoVinculado ||
        mov.pagoCursoVeranoVinculado ||
        mov.pagoRentaCanchaVinculado
      ) {
        throw httpError(
          'Este movimiento está vinculado a un pago. Cancélalo desde el historial de pagos.',
          400
        );
      }
      assertSedeAccess(user, mov.sedeId);
      await assertNoCancelacionPrevia(db, 'EGRESO', mov.id);
    }

    const loteId = randomUUID();
    const resultado = await db.$transaction(async (tx) => {
      const autorizacion = await this.resolveAutorizacion(tx, user, input);

      const auditorias = [];
      for (const mov of movimientos) {
        const snap = await capturarSnapshotCancelacion(tx, {
          notaPagoId: mov.notaPago?.id,
          movimientoId: mov.id,
          sentido: 'EGRESO' satisfies SentidoCancelacion,
          conceptoFallback: mov.concepto,
          personaFallback: mov.nombre || mov.responsable,
          metodoFallback: mov.metodoPago,
          fechaFallback: mov.fecha,
        });
        await marcarNotaCancelada(tx, {
          notaPagoId: mov.notaPago?.id,
          movimientoId: mov.id,
          motivo: input.motivo,
        });
        await tx.movimientoFinanciero.delete({ where: { id: mov.id } });

        auditorias.push(
          await crearAuditoriaCancelacion(tx, {
            tipo: 'EGRESO',
            pagoId: mov.id,
            movimientoId: mov.id,
            ...camposSnapshotAuditoria(snap),
            loteId,
            monto: mov.monto,
            montoDescuento: 0,
            motivo: input.motivo ?? null,
            ...(autorizacion.id ? { claveAutorizacionId: autorizacion.id } : {}),
            // 1 solicitud → N auditorías (índice no-único en solicitudCancelacionId).
            ...(autorizacion.solicitudCancelacionId
              ? { solicitudCancelacionId: autorizacion.solicitudCancelacionId }
              : {}),
            canceladoPor: autorizacion.canceladoPor,
            autorizadoPor: autorizacion.autorizadoPor,
            origenModulo: mov.notaPago?.origen ?? 'ACADEMIA',
            sedeId: mov.sedeId,
          })
        );
      }

      return auditorias;
    });

    const primero = movimientos[0]!;
    const totalMonto = movimientos.reduce((s, m) => s + money(m.monto), 0);
    const base = this.serializarCancelacion(resultado[0]!, {
      tipo: 'EGRESO',
      concepto: primero.concepto,
      sede: primero.sede.nombre,
      clave: primero.clave ?? '',
    });

    return {
      ...base,
      monto: totalMonto,
      cancelados: resultado.length,
      movimientoIds: ids,
      mensaje:
        resultado.length > 1
          ? `Egreso múltiple cancelado (${resultado.length} movimientos).`
          : 'Egreso cancelado correctamente.',
    };
  }

  private serializarCancelacion(
    registro: {
      id: string;
      tipo: string;
      pagoId: string;
      movimientoId: string | null;
      notaPagoId: string | null;
      monto: Prisma.Decimal;
      montoDescuento: Prisma.Decimal;
      motivo: string | null;
      canceladoPor: string;
      autorizadoPor: string;
      createdAt: Date;
    },
    contexto: Record<string, string>
  ) {
    return {
      id: registro.id,
      tipo: registro.tipo,
      pagoId: registro.pagoId,
      movimientoId: registro.movimientoId,
      notaPagoId: registro.notaPagoId,
      monto: money(registro.monto),
      montoDescuento: money(registro.montoDescuento),
      motivo: registro.motivo,
      canceladoPor: registro.canceladoPor,
      autorizadoPor: registro.autorizadoPor,
      canceladoAt: registro.createdAt.toISOString(),
      ...contexto,
    };
  }
}
