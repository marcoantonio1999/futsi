import type { Prisma } from '@prisma/client';
import db from '../config/database.js';
import {
  CLAVES_EGRESOS_CORPORATIVOS,
  esClaveEgresoCorporativo,
} from '../constants/ventas-secciones.js';
import type { PostEgresoCorporativoInput, ListEgresosCorporativosQuery } from '../schema/egreso-corporativo.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { endOfDay, startOfDay } from '../utils/dateRange.js';
import { httpError } from '../utils/httpError.js';
import { resolveSedeIdFilter } from '../utils/sedeAccess.js';
import { redondear2, sumarEnMapa } from '../utils/ventas-math.js';

type MontosPorClave = Record<string, number>;
import { MovimientosService } from './movimientos.service.js';

const movimientoSelect = {
  id: true,
  tipo: true,
  categoria: true,
  concepto: true,
  clave: true,
  nombre: true,
  monto: true,
  fecha: true,
  metodoPago: true,
  recibo: true,
  responsable: true,
  conciliado: true,
  sedeId: true,
  registradoPor: true,
  createdAt: true,
  sede: { select: { id: true, nombre: true } },
  usuario: { select: { nombre: true } },
} satisfies Prisma.MovimientoFinancieroSelect;

export type EgresoCorporativoItem = {
  id: string;
  clave: string;
  categoria: string;
  concepto: string;
  monto: number;
  fecha: string;
  metodoPago: string;
  conciliado: boolean;
  sedeId: string;
  sedeNombre: string;
  registradoPor: string;
  recibo: string | null;
  responsable: string | null;
};

export type EgresosCorporativosResumenSede = {
  sedeId: string;
  sedeNombre: string;
  total: number;
  transacciones: number;
  porClave: MontosPorClave;
};

export type EgresosCorporativosResumenResponse = {
  periodo: { desde: string; hasta: string };
  clavesPermitidas: readonly string[];
  sedes: EgresosCorporativosResumenSede[];
  totales: { total: number; transacciones: number; porClave: MontosPorClave };
};

export class EgresosCorporativosService {
  private movimientosService = new MovimientosService();

  private formatItem(
    m: Prisma.MovimientoFinancieroGetPayload<{ select: typeof movimientoSelect }>
  ): EgresoCorporativoItem {
    return {
      id: m.id,
      clave: m.clave!,
      categoria: m.categoria,
      concepto: m.concepto,
      monto: Number(m.monto),
      fecha: m.fecha.toISOString().slice(0, 10),
      metodoPago: m.metodoPago,
      conciliado: m.conciliado,
      sedeId: m.sedeId,
      sedeNombre: m.sede.nombre,
      registradoPor: m.usuario.nombre,
      recibo: m.recibo,
      responsable: m.responsable,
    };
  }

  private buildWhere(
    user: AuthUser,
    query: ListEgresosCorporativosQuery
  ): Prisma.MovimientoFinancieroWhereInput {
    const sedeId = resolveSedeIdFilter(user, query.sedeId);
    const where: Prisma.MovimientoFinancieroWhereInput = {
      tipo: { in: ['EGRESO', 'GASTO', 'NOMINA', 'RETIRO'] },
      clave: { in: [...CLAVES_EGRESOS_CORPORATIVOS] },
    };

    if (sedeId) where.sedeId = sedeId;

    if (query.fechaDesde || query.fechaHasta) {
      where.fecha = {};
      if (query.fechaDesde) where.fecha.gte = startOfDay(query.fechaDesde);
      if (query.fechaHasta) where.fecha.lte = endOfDay(query.fechaHasta);
    }

    return where;
  }

  obtenerClavesPermitidas() {
    return [...CLAVES_EGRESOS_CORPORATIVOS];
  }

  async listar(user: AuthUser, query: ListEgresosCorporativosQuery): Promise<EgresoCorporativoItem[]> {
    const movimientos = await db.movimientoFinanciero.findMany({
      where: this.buildWhere(user, query),
      select: movimientoSelect,
      orderBy: { fecha: 'desc' },
    });

    return movimientos.map((m) => this.formatItem(m));
  }

  async registrar(input: PostEgresoCorporativoInput, user: AuthUser) {
    const clave = input.clave.toUpperCase().trim();
    if (!esClaveEgresoCorporativo(clave)) {
      throw httpError(
        `La clave "${clave}" no es un egreso corporativo. Claves válidas: ${CLAVES_EGRESOS_CORPORATIVOS.join(', ')}`,
        400
      );
    }

    const payload: Parameters<MovimientosService['registrar']>[0] = {
      tipo: 'gasto',
      clave,
      concepto: input.concepto,
      monto: input.monto,
      fecha: input.fecha,
      sedeId: input.sedeId,
    };

    if (input.metodoPago !== undefined) payload.metodoPago = input.metodoPago;
    if (input.recibo !== undefined) payload.recibo = input.recibo;
    if (input.responsable !== undefined) payload.responsable = input.responsable;
    if (input.registradoPor !== undefined) payload.registradoPorLabel = input.registradoPor;

    return this.movimientosService.registrar(payload, user);
  }

  async obtenerResumen(
    user: AuthUser,
    query: ListEgresosCorporativosQuery
  ): Promise<EgresosCorporativosResumenResponse> {
    const desde = startOfDay(query.fechaDesde ?? new Date());
    const hasta = endOfDay(query.fechaHasta ?? new Date());
    const items = await this.listar(user, { ...query, fechaDesde: desde, fechaHasta: hasta });

    const porSede = new Map<string, EgresosCorporativosResumenSede>();

    for (const item of items) {
      let sede = porSede.get(item.sedeId);
      if (!sede) {
        sede = {
          sedeId: item.sedeId,
          sedeNombre: item.sedeNombre,
          total: 0,
          transacciones: 0,
          porClave: {},
        };
        porSede.set(item.sedeId, sede);
      }
      sede.transacciones += 1;
      sede.total = redondear2(sede.total + item.monto);
      sumarEnMapa(sede.porClave, item.clave, item.monto);
    }

    const sedes = [...porSede.values()].sort((a, b) => a.sedeNombre.localeCompare(b.sedeNombre));
    const totales = sedes.reduce(
      (acc, s) => {
        acc.transacciones += s.transacciones;
        acc.total = redondear2(acc.total + s.total);
        for (const [clave, monto] of Object.entries(s.porClave)) {
          sumarEnMapa(acc.porClave, clave, monto);
        }
        return acc;
      },
      { total: 0, transacciones: 0, porClave: {} as MontosPorClave }
    );

    return {
      periodo: {
        desde: desde.toISOString().slice(0, 10),
        hasta: hasta.toISOString().slice(0, 10),
      },
      clavesPermitidas: CLAVES_EGRESOS_CORPORATIVOS,
      sedes,
      totales,
    };
  }
}
