import type { EstadoSolicitudCancelacion, Prisma, TipoPagoCancelable } from '@prisma/client';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import type {
  CancelarPagoModuloInput,
  ListSolicitudesCancelacionQuery,
  ResolverSolicitudCancelacionInput,
  SolicitarCancelacionInput,
} from '../schema/pago-cancelacion.schema.js';
import { ClavesAutorizacionService } from './claves-autorizacion.service.js';
import { NotificacionesInAppService } from './notificaciones-inapp.service.js';
import { PagosCancelacionService } from './pagos-cancelacion.service.js';
import { puedeAutorizarDescuentoCobro } from './verificacion-descuento.service.js';
import { money } from '../utils/money.js';
import { httpError } from '../utils/httpError.js';
import { formatFechaHoraCdmx } from '../utils/zona-horaria.js';

const usuarioResumenSelect = {
  id: true,
  nombre: true,
  email: true,
  rol: true,
} as const;

function assertPuedeResolver(user: AuthUser) {
  if (!puedeAutorizarDescuentoCobro(user.rol)) {
    throw httpError('Solo un administrador o coordinador puede autorizar cancelaciones.', 403);
  }
}

export class SolicitudesCancelacionService {
  private readonly claves = new ClavesAutorizacionService();
  private readonly notificaciones = new NotificacionesInAppService();
  private readonly pagosCancelacion = new PagosCancelacionService();

  async solicitar(user: AuthUser, input: SolicitarCancelacionInput) {
    const ids = [...new Set([input.pagoId, ...(input.pagoIds ?? [])].filter(Boolean))];
    if (ids.length === 0) throw httpError('pagoId es obligatorio.', 400);

    for (const pagoId of ids) {
      const pendiente = await db.solicitudCancelacion.findFirst({
        where: { tipo: input.tipo, pagoId, estado: 'PENDIENTE' },
        select: { id: true },
      });
      if (pendiente) {
        throw httpError('Ya existe una solicitud de cancelación pendiente para este movimiento.', 409);
      }
      const cancelada = await db.pagoCancelacion.findFirst({
        where: { tipo: input.tipo, pagoId },
        select: { id: true },
      });
      if (cancelada) {
        throw httpError(
          input.tipo === 'EGRESO'
            ? 'Este egreso ya fue cancelado anteriormente.'
            : 'Este pago ya fue cancelado anteriormente.',
          409
        );
      }
    }

    let fechaPago: Date | null = null;
    if (input.fechaPago) {
      const d = new Date(input.fechaPago);
      if (!Number.isNaN(d.getTime())) fechaPago = d;
    }

    const solicitanteNombre =
      (
        await db.usuario.findUnique({
          where: { id: user.id },
          select: { nombre: true },
        })
      )?.nombre ?? 'Usuario';

    // Admin/coord: cancelación directa (sin solicitud ni autorización).
    if (puedeAutorizarDescuentoCobro(user.rol)) {
      const resultado = await this.pagosCancelacion.cancelar(user, {
        tipo: input.tipo,
        pagoId: ids[0]!,
        ...(ids.length > 1 ? { pagoIds: ids } : {}),
        ...(input.motivo ? { motivo: input.motivo } : {}),
        ...(input.equipoId ? { equipoId: input.equipoId } : {}),
        ...(input.sedeId ? { sedeId: input.sedeId } : {}),
        ...(input.origenModulo ? { origenModulo: input.origenModulo } : {}),
        concepto: input.concepto,
        monto: input.monto,
      });
      const resObj = (resultado ?? {}) as { id?: string; mensaje?: string };
      return {
        id: String(resObj.id ?? ids[0]),
        estado: 'APROBADA' as const,
        tipo: input.tipo,
        pagoId: ids[0]!,
        concepto: input.concepto,
        monto: input.monto,
        mensaje:
          resObj.mensaje ||
          (input.tipo === 'EGRESO' ? 'Egreso cancelado.' : 'Pago cancelado.'),
      };
    }

    const solicitud = await db.solicitudCancelacion.create({
      data: {
        estado: 'PENDIENTE',
        tipo: input.tipo,
        pagoId: ids[0]!,
        ...(ids.length > 1 ? { pagoIds: ids } : {}),
        equipoId: input.equipoId ?? null,
        monto: input.monto,
        montoDescuento: input.montoDescuento ?? 0,
        concepto: input.concepto.trim(),
        fechaPago,
        motivo: input.motivo?.trim() || null,
        sedeId: input.sedeId ?? null,
        origenModulo: input.origenModulo ?? null,
        solicitadoPor: user.id,
      },
      include: {
        solicitante: { select: usuarioResumenSelect },
        sede: { select: { id: true, nombre: true } },
      },
    });

    const destinatarios = await db.usuario.findMany({
      where: {
        activo: true,
        rol: { in: ['ADMIN', 'COORDINADOR'] },
      },
      select: { id: true, sedeId: true, rol: true },
    });

    const entidad = input.tipo === 'EGRESO' ? 'egreso' : 'pago';
    const titulo = `Cancelación pendiente · ${solicitud.concepto}`;
    const mensaje = `${solicitanteNombre} solicita cancelar ${entidad} (${money(input.monto)}). Autorízala o deniégala para liberar el corte de caja.`;

    await this.notificaciones.crearMuchas(
      db,
      destinatarios
        .filter((d) => d.id !== user.id)
        .filter((d) => d.rol === 'ADMIN' || !solicitud.sedeId || !d.sedeId || d.sedeId === solicitud.sedeId)
        .map((d) => ({
          usuarioId: d.id,
          tipo: 'CANCELACION_PENDIENTE' as const,
          titulo,
          mensaje,
          referenciaTipo: 'SOLICITUD_CANCELACION',
          referenciaId: solicitud.id,
          sedeId: solicitud.sedeId,
        }))
    );

    return {
      ...this.serializar(solicitud),
      mensaje: 'Solicitud de cancelación enviada. Pendiente de autorización de admin/coordinador.',
    };
  }

  /** Rutas de módulo (movimientos/torneos/curso): crean solicitud con datos mínimos. */
  async solicitarDesdeModulo(
    user: AuthUser,
    tipo: TipoPagoCancelable,
    pagoId: string,
    body: CancelarPagoModuloInput,
    extra?: { equipoId?: string }
  ) {
    return this.solicitar(user, {
      tipo,
      pagoId,
      concepto: body.concepto?.trim() || `Cancelación ${tipo}`,
      monto: body.monto ?? 0,
      ...(body.motivo ? { motivo: body.motivo } : {}),
      ...(extra?.equipoId ? { equipoId: extra.equipoId } : {}),
    });
  }

  async conteoPendientes(sedeId?: string) {
    const pendientes = await db.solicitudCancelacion.count({
      where: {
        estado: 'PENDIENTE',
        ...(sedeId ? { sedeId } : {}),
      },
    });
    return { pendientes };
  }

  async listar(user: AuthUser, query: ListSolicitudesCancelacionQuery) {
    assertPuedeResolver(user);
    const where: Prisma.SolicitudCancelacionWhereInput = {};
    if (query.estado && query.estado !== 'TODAS') {
      where.estado = query.estado as EstadoSolicitudCancelacion;
    }
    if (query.sedeId) where.sedeId = query.sedeId;

    const filas = await db.solicitudCancelacion.findMany({
      where,
      include: {
        solicitante: { select: usuarioResumenSelect },
        resolver: { select: usuarioResumenSelect },
        sede: { select: { id: true, nombre: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: query.limit,
    });
    return filas.map((f) => this.serializar(f));
  }

  async resolver(user: AuthUser, id: string, input: ResolverSolicitudCancelacionInput) {
    assertPuedeResolver(user);
    // Clave opcional: admin/coord resuelven por rol. Si envían clave, se valida.
    const clave = input.claveAutorizacion?.trim();
    if (clave) {
      await this.claves.verificarClavePersonal(clave, { soloUsuarioId: user.id });
    }

    const solicitud = await db.solicitudCancelacion.findUnique({
      where: { id },
      include: { solicitante: { select: usuarioResumenSelect } },
    });
    if (!solicitud) throw httpError('Solicitud de cancelación no encontrada.', 404);
    if (solicitud.estado !== 'PENDIENTE') {
      throw httpError('Esta solicitud ya fue resuelta.', 409);
    }

    if (input.accion === 'RECHAZAR') {
      const actualizada = await db.solicitudCancelacion.update({
        where: { id },
        data: {
          estado: 'RECHAZADA',
          resueltoPor: user.id,
          resueltoAt: new Date(),
          motivoResolucion: input.motivoResolucion?.trim() || null,
        },
        include: {
          solicitante: { select: usuarioResumenSelect },
          resolver: { select: usuarioResumenSelect },
          sede: { select: { id: true, nombre: true } },
        },
      });
      await this.notificaciones.marcarLeidasPorReferencia(db, 'SOLICITUD_CANCELACION', id);
      await this.notificaciones.crearMuchas(db, [
        {
          usuarioId: solicitud.solicitadoPor,
          tipo: 'CANCELACION_RESUELTA',
          titulo: 'Cancelación denegada',
          mensaje: `Se denegó la cancelación de «${solicitud.concepto}».`,
          referenciaTipo: 'SOLICITUD_CANCELACION',
          referenciaId: id,
          sedeId: solicitud.sedeId,
        },
      ]);
      return {
        ...this.serializar(actualizada),
        mensaje: 'Solicitud de cancelación denegada.',
      };
    }

    const aplicada = await this.aplicarCancelacionAprobada(user, solicitud, {
      motivoResolucion: input.motivoResolucion,
    });
    return {
      ...aplicada,
      mensaje: 'Cancelación autorizada y aplicada.',
    };
  }

  /** Ejecuta la cancelación real y marca la solicitud APROBADA. */
  private async aplicarCancelacionAprobada(
    user: AuthUser,
    solicitud: {
      id: string;
      tipo: TipoPagoCancelable;
      pagoId: string;
      pagoIds: Prisma.JsonValue;
      equipoId: string | null;
      motivo: string | null;
      sedeId: string | null;
      concepto: string;
      solicitadoPor: string;
      solicitante?: { id: string; nombre: string; email: string; rol: string };
    },
    opts?: { motivoResolucion?: string | undefined }
  ) {
    const pagoIdsRaw = solicitud.pagoIds;
    const pagoIds = Array.isArray(pagoIdsRaw)
      ? pagoIdsRaw.map(String).filter(Boolean)
      : [solicitud.pagoId];

    const autorizadorDb = await db.usuario.findUnique({
      where: { id: user.id },
      select: { sedeId: true },
    });
    const executorUser: AuthUser = {
      ...user,
      sedeId: autorizadorDb?.sedeId ?? user.sedeId,
    };

    try {
      await this.pagosCancelacion.ejecutarCancelacionAprobada(
        executorUser,
        {
          tipo: solicitud.tipo,
          pagoId: solicitud.pagoId,
          pagoIds: pagoIds.length > 1 ? pagoIds : undefined,
          motivo: solicitud.motivo ?? undefined,
          ...(solicitud.equipoId ? { equipoId: solicitud.equipoId } : {}),
        },
        {
          autorizadoPor: user.id,
          canceladoPor: solicitud.solicitadoPor,
          solicitudCancelacionId: solicitud.id,
        }
      );
    } catch (err) {
      // Pagos ya borrados / ya cancelados: igual cerramos la solicitud como APROBADA.
      const status = (err as { status?: number })?.status;
      const msg = err instanceof Error ? err.message : String(err);
      const yaResuelto =
        status === 404 ||
        status === 409 ||
        /no encontrado/i.test(msg) ||
        /ya fue cancelado/i.test(msg);
      if (!yaResuelto) throw err;
    }

    const actualizada = await db.solicitudCancelacion.update({
      where: { id: solicitud.id },
      data: {
        estado: 'APROBADA',
        resueltoPor: user.id,
        resueltoAt: new Date(),
        motivoResolucion: opts?.motivoResolucion?.trim() || null,
      },
      include: {
        solicitante: { select: usuarioResumenSelect },
        resolver: { select: usuarioResumenSelect },
        sede: { select: { id: true, nombre: true } },
      },
    });

    await this.notificaciones.marcarLeidasPorReferencia(db, 'SOLICITUD_CANCELACION', solicitud.id);
    if (solicitud.solicitadoPor !== user.id) {
      await this.notificaciones.crearMuchas(db, [
        {
          usuarioId: solicitud.solicitadoPor,
          tipo: 'CANCELACION_RESUELTA',
          titulo: 'Cancelación autorizada',
          mensaje: `Se autorizó la cancelación de «${solicitud.concepto}».`,
          referenciaTipo: 'SOLICITUD_CANCELACION',
          referenciaId: solicitud.id,
          sedeId: solicitud.sedeId,
        },
      ]);
    }

    return this.serializar(actualizada);
  }

  private serializar(
    fila: {
      id: string;
      estado: EstadoSolicitudCancelacion;
      tipo: TipoPagoCancelable;
      pagoId: string;
      pagoIds: Prisma.JsonValue;
      equipoId: string | null;
      monto: Prisma.Decimal | number;
      montoDescuento: Prisma.Decimal | number;
      concepto: string;
      fechaPago: Date | null;
      motivo: string | null;
      sedeId: string | null;
      origenModulo: string | null;
      solicitadoPor: string;
      resueltoPor: string | null;
      resueltoAt: Date | null;
      motivoResolucion: string | null;
      createdAt: Date;
      solicitante?: { id: string; nombre: string; email: string; rol: string };
      resolver?: { id: string; nombre: string; email: string; rol: string } | null;
      sede?: { id: string; nombre: string } | null;
    }
  ) {
    return {
      id: fila.id,
      estado: fila.estado,
      tipo: fila.tipo,
      pagoId: fila.pagoId,
      pagoIds: Array.isArray(fila.pagoIds) ? fila.pagoIds : null,
      equipoId: fila.equipoId,
      monto: money(fila.monto),
      montoDescuento: money(fila.montoDescuento),
      concepto: fila.concepto,
      fechaPago: fila.fechaPago?.toISOString() ?? null,
      motivo: fila.motivo,
      sedeId: fila.sedeId,
      sedeNombre: fila.sede?.nombre ?? '',
      origenModulo: fila.origenModulo,
      solicitadoPor: fila.solicitante
        ? {
            id: fila.solicitante.id,
            nombre: fila.solicitante.nombre,
            email: fila.solicitante.email,
            rol: fila.solicitante.rol,
          }
        : { id: fila.solicitadoPor, nombre: '—', email: '', rol: '' },
      solicitadoPorNombre: fila.solicitante?.nombre ?? '—',
      resueltoPor: fila.resolver
        ? {
            id: fila.resolver.id,
            nombre: fila.resolver.nombre,
            email: fila.resolver.email,
            rol: fila.resolver.rol,
          }
        : null,
      resueltoAt: fila.resueltoAt?.toISOString() ?? null,
      resueltoAtTexto: fila.resueltoAt ? formatFechaHoraCdmx(fila.resueltoAt) : null,
      motivoResolucion: fila.motivoResolucion,
      createdAt: fila.createdAt.toISOString(),
      creadoEn: fila.createdAt.toISOString(),
      createdAtTexto: formatFechaHoraCdmx(fila.createdAt),
    };
  }
}
