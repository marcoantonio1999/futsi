import type { Prisma } from '@prisma/client';
import db from '../config/database.js';
import {
  MENSAJES_ALERTA,
  NIVEL_POR_TIPO,
  type NivelAlerta,
  type TipoAlerta,
} from '../constants/alertas-auditoria.js';
import type { DashboardAuditoriaQuery } from '../schema/dashboard-auditoria.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { endOfDay, endOfMonth, startOfDay, startOfMonth, toDateOnly } from '../utils/dateRange.js';
import { resolveSedeIdFilter } from '../utils/sedeAccess.js';

type PeriodoPago = {
  fecha: Date;
  monto: number;
  origen: 'pago' | 'movimiento';
};

type FilaCruce = {
  jugadorId: string;
  jugadorNombre: string;
  grupoId: string;
  grupoNombre: string;
  sedeId: string;
  sedeNombre: string;
  estatusPago: string;
  asistenciasEnPeriodo: number;
  ultimaAsistencia: Date;
};

export type AlertaAuditoria = {
  jugadorId: string;
  jugadorNombre: string;
  grupoId: string;
  grupoNombre: string;
  sedeId: string;
  sedeNombre: string;
  estatusPago: string;
  nivel: NivelAlerta;
  tipo: TipoAlerta;
  mensaje: string;
  asistenciasEnPeriodo: number;
  ultimaAsistencia: string;
  pagoEnPeriodo: boolean;
  ultimoPagoMensualidad: string | null;
  montoUltimoPago: number | null;
};

export type DashboardAuditoriaResponse = {
  resumen: {
    periodo: { desde: string; hasta: string };
    totalJugadoresConAsistencia: number;
    alertasRojas: number;
    alertasAmarillas: number;
    alertasVerdes: number;
    totalFiltrado: number;
  };
  paginacion: {
    page: number;
    limit: number;
    totalPaginas: number;
  };
  alertas: AlertaAuditoria[];
};

export class DashboardAuditoriaService {
  private resolverPeriodo(query: DashboardAuditoriaQuery) {
    const referencia = query.fechaDesde ?? query.fechaHasta ?? new Date();
    const desde = startOfDay(query.fechaDesde ?? startOfMonth(referencia));
    const hasta = endOfDay(query.fechaHasta ?? endOfMonth(referencia));
    return { desde, hasta };
  }

  private clasificarAlerta(
    fila: FilaCruce,
    pago: PeriodoPago | undefined
  ): { tipo: TipoAlerta; nivel: NivelAlerta } {
    if (pago) {
      return { tipo: 'AL_CORRIENTE', nivel: NIVEL_POR_TIPO.AL_CORRIENTE };
    }
    if (fila.estatusPago === 'AL_CORRIENTE') {
      return { tipo: 'DEUDOR_CON_ASISTENCIA', nivel: NIVEL_POR_TIPO.DEUDOR_CON_ASISTENCIA };
    }
    return { tipo: 'ASISTIO_SIN_PAGO', nivel: NIVEL_POR_TIPO.ASISTIO_SIN_PAGO };
  }

  private async obtenerFilasCruce(
    sedeId: string | undefined,
    grupoId: string | undefined,
    desde: Date,
    hasta: Date
  ): Promise<FilaCruce[]> {
    const claseWhere: Prisma.ClaseWhereInput = {
      fecha: { gte: desde, lte: hasta },
      grupo: { activo: true },
    };

    if (grupoId) {
      claseWhere.grupoId = grupoId;
    } else if (sedeId) {
      claseWhere.grupo = { activo: true, sedeId };
    }

    const registros = await db.registroAsistencia.findMany({
      where: {
        asistio: true,
        clase: claseWhere,
      },
      select: {
        timestamp: true,
        alumnoId: true,
        clase: {
          select: {
            fecha: true,
            grupo: {
              select: {
                id: true,
                nombre: true,
                sedeId: true,
                sede: { select: { id: true, nombre: true } },
              },
            },
          },
        },
        alumno: {
          select: {
            id: true,
            nombre: true,
            apellido: true,
            estatusPago: true,
            grupoId: true,
          },
        },
      },
    });

    const porJugador = new Map<string, FilaCruce>();

    for (const registro of registros) {
      const fechaAsistencia = registro.clase.fecha;
      const existente = porJugador.get(registro.alumnoId);

      if (!existente) {
        porJugador.set(registro.alumnoId, {
          jugadorId: registro.alumno.id,
          jugadorNombre: `${registro.alumno.nombre} ${registro.alumno.apellido}`.trim(),
          grupoId: registro.clase.grupo.id,
          grupoNombre: registro.clase.grupo.nombre,
          sedeId: registro.clase.grupo.sede.id,
          sedeNombre: registro.clase.grupo.sede.nombre,
          estatusPago: registro.alumno.estatusPago,
          asistenciasEnPeriodo: 1,
          ultimaAsistencia: fechaAsistencia,
        });
        continue;
      }

      existente.asistenciasEnPeriodo += 1;
      if (fechaAsistencia > existente.ultimaAsistencia) {
        existente.ultimaAsistencia = fechaAsistencia;
      }
    }

    return [...porJugador.values()].sort((a, b) =>
      b.ultimaAsistencia.getTime() - a.ultimaAsistencia.getTime()
    );
  }

  private async obtenerPagosMensualidadPorJugador(
    jugadorIds: string[],
    desde: Date,
    hasta: Date
  ): Promise<Map<string, PeriodoPago>> {
    const pagosPorJugador = new Map<string, PeriodoPago>();
    if (jugadorIds.length === 0) return pagosPorJugador;

    const [pagos, movimientos] = await Promise.all([
      db.pago.findMany({
        where: {
          alumnoId: { in: jugadorIds },
          concepto: 'MENSUALIDAD',
          descuentoAplicado: false,
          fechaPago: { gte: desde, lte: hasta },
        },
        select: { alumnoId: true, fechaPago: true, monto: true },
        orderBy: { fechaPago: 'desc' },
      }),
      db.movimientoFinanciero.findMany({
        where: {
          jugadorId: { in: jugadorIds },
          tipo: 'INGRESO',
          categoria: 'MENSUALIDAD',
          fecha: { gte: desde, lte: hasta },
        },
        select: { jugadorId: true, fecha: true, monto: true },
        orderBy: { fecha: 'desc' },
      }),
    ]);

    for (const pago of pagos) {
      const actual = pagosPorJugador.get(pago.alumnoId);
      if (!actual || pago.fechaPago > actual.fecha) {
        pagosPorJugador.set(pago.alumnoId, {
          fecha: pago.fechaPago,
          monto: Number(pago.monto),
          origen: 'pago',
        });
      }
    }

    for (const mov of movimientos) {
      if (!mov.jugadorId) continue;
      const actual = pagosPorJugador.get(mov.jugadorId);
      if (!actual || mov.fecha > actual.fecha) {
        pagosPorJugador.set(mov.jugadorId, {
          fecha: mov.fecha,
          monto: Number(mov.monto),
          origen: 'movimiento',
        });
      }
    }

    return pagosPorJugador;
  }

  async obtenerCruceAsistenciaPagos(
    user: AuthUser,
    query: DashboardAuditoriaQuery
  ): Promise<DashboardAuditoriaResponse> {
    const sedeId = resolveSedeIdFilter(user, query.sedeId);
    const { desde, hasta } = this.resolverPeriodo(query);

    const filas = await this.obtenerFilasCruce(sedeId, query.grupoId, desde, hasta);
    const jugadorIds = filas.map((f) => f.jugadorId);
    const pagosPorJugador = await this.obtenerPagosMensualidadPorJugador(jugadorIds, desde, hasta);

    let alertas: AlertaAuditoria[] = filas.map((fila) => {
      const pago = pagosPorJugador.get(fila.jugadorId);
      const { tipo, nivel } = this.clasificarAlerta(fila, pago);

      return {
        jugadorId: fila.jugadorId,
        jugadorNombre: fila.jugadorNombre,
        grupoId: fila.grupoId,
        grupoNombre: fila.grupoNombre,
        sedeId: fila.sedeId,
        sedeNombre: fila.sedeNombre,
        estatusPago: fila.estatusPago,
        nivel,
        tipo,
        mensaje: MENSAJES_ALERTA[tipo],
        asistenciasEnPeriodo: fila.asistenciasEnPeriodo,
        ultimaAsistencia: toDateOnly(fila.ultimaAsistencia),
        pagoEnPeriodo: Boolean(pago),
        ultimoPagoMensualidad: pago ? toDateOnly(pago.fecha) : null,
        montoUltimoPago: pago?.monto ?? null,
      };
    });

    const todasLasAlertas = filas.map((fila) => {
      const pago = pagosPorJugador.get(fila.jugadorId);
      const { nivel } = this.clasificarAlerta(fila, pago);
      return { nivel, estatusPago: fila.estatusPago };
    });

    let alertasFiltradas = alertas;
    if (query.estatusPago) {
      alertasFiltradas = alertasFiltradas.filter((a) => a.estatusPago === query.estatusPago);
    }
    if (query.nivel && query.nivel !== 'todos') {
      alertasFiltradas = alertasFiltradas.filter((a) => a.nivel === query.nivel);
    }

    const resumenBase = todasLasAlertas.filter(
      (a) => !query.estatusPago || a.estatusPago === query.estatusPago
    );

    const resumen = {
      periodo: { desde: toDateOnly(desde), hasta: toDateOnly(hasta) },
      totalJugadoresConAsistencia: filas.length,
      alertasRojas: resumenBase.filter((a) => a.nivel === 'rojo').length,
      alertasAmarillas: resumenBase.filter((a) => a.nivel === 'amarillo').length,
      alertasVerdes: resumenBase.filter((a) => a.nivel === 'verde').length,
      totalFiltrado: alertasFiltradas.length,
    };

    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const totalPaginas = Math.max(1, Math.ceil(alertasFiltradas.length / limit));
    const offset = (page - 1) * limit;

    return {
      resumen,
      paginacion: { page, limit, totalPaginas },
      alertas: alertasFiltradas.slice(offset, offset + limit),
    };
  }
}
