import type { Prisma, TipoMovimientoFinanciero } from '@prisma/client';
import db from '../config/database.js';
import type { CajaFinalQuery, CorteDiarioQuery, ModuloCorteDiario } from '../schema/caja.schema.js';
import { resolverModulosCorte } from '../schema/caja.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { endOfDay, endOfMonth, startOfDay, startOfMonth, toDateOnly } from '../utils/dateRange.js';
import {
  fechaCalendarioOperativa,
  finDiaOperativo,
  inicioDiaOperativo,
  partesFechaHoraCdmx,
} from '../utils/zona-horaria.js';
import { resolveSedeIdFilter } from '../utils/sedeAccess.js';
import { redondear2 } from '../utils/ventas-math.js';
import { httpError } from '../utils/httpError.js';

const TIPOS_GASTO = ['EGRESO', 'GASTO', 'NOMINA', 'RETIRO'] as const;

type TotalesCaja = {
  ventas: number;
  aportaciones: number;
  gastos: number;
};

type SedeCajaFinal = {
  sedeId: string;
  sedeNombre: string;
  cajaMesPasado: number;
  ventasMesActual: number;
  aportacionesMesActual: number;
  gastosMesActual: number;
  cajaFinal: number;
};

export type CajaFinalResponse = {
  fechaConsulta: string;
  mesActual: string;
  mesAnterior: string;
  periodoMesActual: { desde: string; hasta: string };
  cierreMesAnterior: string;
  sedes: SedeCajaFinal[];
  totales: Omit<SedeCajaFinal, 'sedeId' | 'sedeNombre'>;
};

export type OrigenMovimientoCorte = 'ACADEMIA' | 'CURSO_VERANO' | 'TORNEO' | 'RENTA_CANCHA' | 'OTRO';

export type TipoLineaCorte =
  | 'INGRESO'
  | 'EGRESO'
  | 'CANCELACION_INGRESO'
  | 'CANCELACION_EGRESO';

export type LineaCorteDiario = {
  id: string;
  fecha: string;
  hora: string | null;
  tipo: TipoLineaCorte;
  origen: OrigenMovimientoCorte;
  concepto: string;
  monto: number;
  metodoPago: 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA';
  folio: string | null;
  persona: string | null;
  detalle: string | null;
  registradoPor: string | null;
  /** Usuario que registró el cobro o el egreso. */
  cobradoPorId: string | null;
  cobradoPor: string | null;
  /** Motivo de la cancelación (solo líneas CANCELACION_*). */
  motivoCancelacion?: string | null;
  cancelado?: boolean;
};

export type TotalesMetodoCorte = {
  efectivo: number;
  transferencia: number;
  tarjeta: number;
  total: number;
  cantidad: number;
};

export type CorteDiarioResponse = {
  /** Compat: primer día del periodo (o único día). */
  fecha: string;
  fechaDesde: string;
  fechaHasta: string;
  sedeId: string;
  sedeNombre: string;
  /** Compat: resumen del filtro (TODOS si hay varios). */
  origen: 'ACADEMIA' | 'CURSO_VERANO' | 'TORNEO' | 'RENTA_CANCHA' | 'TODOS';
  /** Módulos efectivamente incluidos en el corte. */
  modulos: ModuloCorteDiario[];
  /** Totales de cobros (ingresos) del día. */
  totales: TotalesMetodoCorte;
  /** Totales de egresos/gastos del día. */
  totalesEgresos: TotalesMetodoCorte;
  /** ingresos − egresos. */
  neto: number;
  movimientos: LineaCorteDiario[];
  /** Cancelaciones PENDIENTES de la sede: bloquean el corte. */
  cancelacionesPendientes: number;
  corteBloqueado: boolean;
  mensajeBloqueo?: string;
};

const TIPOS_EGRESO_CORTE = ['EGRESO', 'GASTO', 'NOMINA'] as const;

function mesLabel(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function finMesAnterior(date: Date): Date {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth();
  const ref = m === 0 ? new Date(Date.UTC(y - 1, 11, 1)) : new Date(Date.UTC(y, m - 1, 1));
  return endOfMonth(ref);
}

function rangoFecha(
  desde: Date | undefined,
  hasta: Date
): { gte?: Date; lte: Date } {
  if (desde) return { gte: desde, lte: hasta };
  return { lte: hasta };
}

function nombreCompleto(nombre?: string | null, apellido?: string | null): string | null {
  const full = [nombre, apellido].filter(Boolean).join(' ').trim();
  return full || null;
}

function clasificarOrigenMovimiento(m: {
  jugadorId: string | null;
  cursoVeranoId: string | null;
  equipoTorneoId: string | null;
  clienteRentaCanchaId?: string | null;
}): OrigenMovimientoCorte {
  if (m.clienteRentaCanchaId) return 'RENTA_CANCHA';
  if (m.cursoVeranoId) return 'CURSO_VERANO';
  if (m.equipoTorneoId) return 'TORNEO';
  if (m.jugadorId) return 'ACADEMIA';
  return 'OTRO';
}

function vaciosTotalesMetodo(): TotalesMetodoCorte {
  return { efectivo: 0, transferencia: 0, tarjeta: 0, total: 0, cantidad: 0 };
}

function acumularMetodo(
  t: TotalesMetodoCorte,
  metodo: 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA',
  monto: number
) {
  const m = redondear2(monto);
  if (metodo === 'EFECTIVO') t.efectivo = redondear2(t.efectivo + m);
  else if (metodo === 'TRANSFERENCIA') t.transferencia = redondear2(t.transferencia + m);
  else t.tarjeta = redondear2(t.tarjeta + m);
  t.total = redondear2(t.total + m);
  t.cantidad += 1;
}

/** Rango calendario del corte (inclusive, hora operativa CDMX). */
function resolverRangoCorteDiario(query: CorteDiarioQuery): {
  diaDesde: string;
  diaHasta: string;
  desde: Date;
  hasta: Date;
} {
  const hoy = fechaCalendarioOperativa(new Date());

  if (query.fechaDesde ?? query.fechaHasta) {
    const refDesde = query.fechaDesde ?? query.fechaHasta!;
    const refHasta = query.fechaHasta ?? query.fechaDesde!;
    let diaDesde = fechaCalendarioOperativa(refDesde);
    let diaHasta = fechaCalendarioOperativa(refHasta);
    if (diaDesde > diaHasta) {
      const tmp = diaDesde;
      diaDesde = diaHasta;
      diaHasta = tmp;
    }
    if (diaHasta > hoy) diaHasta = hoy;
    if (diaDesde > hoy) diaDesde = hoy;
    if (diaDesde > diaHasta) diaDesde = diaHasta;
    return {
      diaDesde,
      diaHasta,
      desde: inicioDiaOperativo(diaDesde),
      hasta: finDiaOperativo(diaHasta),
    };
  }

  const fechaDia = fechaCalendarioOperativa(query.fecha ?? new Date());
  const dia = fechaDia > hoy ? hoy : fechaDia;
  return {
    diaDesde: dia,
    diaHasta: dia,
    desde: inicioDiaOperativo(dia),
    hasta: finDiaOperativo(dia),
  };
}

export class CajaService {
  private async obtenerSedes(user: AuthUser, sedeIdFiltro?: string) {
    const sedeId = resolveSedeIdFilter(user, sedeIdFiltro);
    return db.sede.findMany({
      where: { activo: true, ...(sedeId ? { id: sedeId } : {}) },
      select: { id: true, nombre: true },
      orderBy: { nombre: 'asc' },
    });
  }

  private async sumarPorTipo(
    sedeIds: string[],
    tipos: TipoMovimientoFinanciero[],
    desde: Date | undefined,
    hasta: Date
  ): Promise<Map<string, number>> {
    const rows = await db.movimientoFinanciero.groupBy({
      by: ['sedeId'],
      where: {
        sedeId: { in: sedeIds },
        tipo: { in: tipos },
        fecha: rangoFecha(desde, hasta),
      },
      _sum: { monto: true },
    });

    const map = new Map<string, number>(sedeIds.map((id) => [id, 0]));
    for (const row of rows) {
      map.set(row.sedeId, redondear2(Number(row._sum?.monto ?? 0)));
    }
    return map;
  }

  /** Ventas = ingresos (movimientos INGRESO + pagos legacy sin duplicar). */
  private async sumarVentasPorSede(
    sedeIds: string[],
    desde: Date | undefined,
    hasta: Date
  ): Promise<Map<string, number>> {
    const fecha = rangoFecha(desde, hasta);

    const [movimientos, pagos] = await Promise.all([
      db.movimientoFinanciero.findMany({
        where: {
          sedeId: { in: sedeIds },
          tipo: 'INGRESO',
          fecha,
        },
        select: { sedeId: true, monto: true },
      }),
      // Solo pagos operativos sin movimiento espejo para no duplicar ingresos.
      db.pago.findMany({
        where: {
          descuentoAplicado: false,
          movimientoId: null,
          fechaPago: fecha,
          alumno: { grupo: { sedeId: { in: sedeIds } } },
        },
        select: {
          monto: true,
          alumnoId: true,
          fechaPago: true,
          alumno: { select: { grupo: { select: { sedeId: true } } } },
        },
      }),
    ]);

    const totales = new Map<string, number>(sedeIds.map((id) => [id, 0]));

    for (const mov of movimientos) {
      totales.set(mov.sedeId, redondear2((totales.get(mov.sedeId) ?? 0) + Number(mov.monto)));
    }

    for (const pago of pagos) {
      const sedeId = pago.alumno.grupo.sedeId;
      totales.set(sedeId, redondear2((totales.get(sedeId) ?? 0) + Number(pago.monto)));
    }

    return totales;
  }

  private async calcularTotalesPorSede(
    sedeIds: string[],
    desde: Date | undefined,
    hasta: Date
  ): Promise<Map<string, TotalesCaja>> {
    const [ventas, aportaciones, gastos] = await Promise.all([
      this.sumarVentasPorSede(sedeIds, desde, hasta),
      this.sumarPorTipo(sedeIds, ['APORTACION'], desde, hasta),
      this.sumarPorTipo(sedeIds, [...TIPOS_GASTO], desde, hasta),
    ]);

    const map = new Map<string, TotalesCaja>();
    for (const sedeId of sedeIds) {
      map.set(sedeId, {
        ventas: ventas.get(sedeId) ?? 0,
        aportaciones: aportaciones.get(sedeId) ?? 0,
        gastos: gastos.get(sedeId) ?? 0,
      });
    }
    return map;
  }

  private construirSedeCaja(
    sedeId: string,
    sedeNombre: string,
    historico: TotalesCaja,
    mesActual: TotalesCaja
  ): SedeCajaFinal {
    const cajaMesPasado = redondear2(
      historico.ventas + historico.aportaciones - historico.gastos
    );
    const cajaFinal = redondear2(
      cajaMesPasado + mesActual.ventas + mesActual.aportaciones - mesActual.gastos
    );

    return {
      sedeId,
      sedeNombre,
      cajaMesPasado,
      ventasMesActual: mesActual.ventas,
      aportacionesMesActual: mesActual.aportaciones,
      gastosMesActual: mesActual.gastos,
      cajaFinal,
    };
  }

  async obtenerCajaFinal(user: AuthUser, query: CajaFinalQuery): Promise<CajaFinalResponse> {
    const fechaRef = startOfDay(query.fecha ?? new Date());
    const inicioMes = startOfMonth(fechaRef);
    const finHastaHoy = endOfDay(fechaRef);
    const cierreAnterior = finMesAnterior(fechaRef);

    const sedes = await this.obtenerSedes(user, query.sedeId);
    const sedeIds = sedes.map((s) => s.id);

    if (sedeIds.length === 0) {
      return {
        fechaConsulta: toDateOnly(fechaRef),
        mesActual: mesLabel(fechaRef),
        mesAnterior: mesLabel(cierreAnterior),
        periodoMesActual: { desde: toDateOnly(inicioMes), hasta: toDateOnly(finHastaHoy) },
        cierreMesAnterior: toDateOnly(cierreAnterior),
        sedes: [],
        totales: {
          cajaMesPasado: 0,
          ventasMesActual: 0,
          aportacionesMesActual: 0,
          gastosMesActual: 0,
          cajaFinal: 0,
        },
      };
    }

    const [historicoPorSede, mesActualPorSede] = await Promise.all([
      this.calcularTotalesPorSede(sedeIds, undefined, cierreAnterior),
      this.calcularTotalesPorSede(sedeIds, inicioMes, finHastaHoy),
    ]);

    const sedesCaja = sedes.map((sede) =>
      this.construirSedeCaja(
        sede.id,
        sede.nombre,
        historicoPorSede.get(sede.id)!,
        mesActualPorSede.get(sede.id)!
      )
    );

    const totales = sedesCaja.reduce(
      (acc, sede) => ({
        cajaMesPasado: redondear2(acc.cajaMesPasado + sede.cajaMesPasado),
        ventasMesActual: redondear2(acc.ventasMesActual + sede.ventasMesActual),
        aportacionesMesActual: redondear2(acc.aportacionesMesActual + sede.aportacionesMesActual),
        gastosMesActual: redondear2(acc.gastosMesActual + sede.gastosMesActual),
        cajaFinal: redondear2(acc.cajaFinal + sede.cajaFinal),
      }),
      {
        cajaMesPasado: 0,
        ventasMesActual: 0,
        aportacionesMesActual: 0,
        gastosMesActual: 0,
        cajaFinal: 0,
      }
    );

    return {
      fechaConsulta: toDateOnly(fechaRef),
      mesActual: mesLabel(fechaRef),
      mesAnterior: mesLabel(cierreAnterior),
      periodoMesActual: { desde: toDateOnly(inicioMes), hasta: toDateOnly(finHastaHoy) },
      cierreMesAnterior: toDateOnly(cierreAnterior),
      sedes: sedesCaja,
      totales,
    };
  }

  /**
   * Corte diario de cobros y egresos (efectivo / transferencia / tarjeta)
   * por academia, torneos y/o curso de verano en una sede y día.
   */
  async obtenerCorteDiario(user: AuthUser, query: CorteDiarioQuery): Promise<CorteDiarioResponse> {
    const sedeId = resolveSedeIdFilter(user, query.sedeId);
    if (!sedeId) throw httpError('sedeId es obligatorio.', 400);

    const sede = await db.sede.findFirst({
      where: { id: sedeId, activo: true },
      select: { id: true, nombre: true },
    });
    if (!sede) throw httpError('Sede no encontrada o inactiva.', 404);

    const { diaDesde, diaHasta, desde, hasta } = resolverRangoCorteDiario(query);
    const modulos = resolverModulosCorte(query);
    const incluye = (m: ModuloCorteDiario) => modulos.includes(m);
    const origenCompat: CorteDiarioResponse['origen'] =
      modulos.length === 1 ? modulos[0]! : 'TODOS';

    const orIngresos: Prisma.MovimientoFinancieroWhereInput[] = [];
    const orEgresos: Prisma.MovimientoFinancieroWhereInput[] = [];

    if (incluye('ACADEMIA')) {
      orIngresos.push({
        AND: [
          { cursoVeranoId: null },
          { equipoTorneoId: null },
          { clienteRentaCanchaId: null },
          { OR: [{ jugadorId: { not: null } }, { notaPago: { origen: 'ACADEMIA' } }] },
        ],
      });
      orEgresos.push({
        AND: [
          { cursoVeranoId: null },
          { equipoTorneoId: null },
          { clienteRentaCanchaId: null },
          {
            OR: [{ notaPago: { origen: 'ACADEMIA' } }, { notaPago: { is: null } }],
          },
        ],
      });
    }
    if (incluye('CURSO_VERANO')) {
      orIngresos.push({ cursoVeranoId: { not: null } });
      orEgresos.push({ cursoVeranoId: { not: null } });
    }
    if (incluye('TORNEO')) {
      orIngresos.push({
        OR: [{ equipoTorneoId: { not: null } }, { notaPago: { origen: 'TORNEO' } }],
      });
      orEgresos.push({
        OR: [{ equipoTorneoId: { not: null } }, { notaPago: { origen: 'TORNEO' } }],
      });
    }
    if (incluye('RENTA_CANCHA')) {
      orIngresos.push({
        OR: [
          { clienteRentaCanchaId: { not: null } },
          { notaPago: { origen: 'RENTA_CANCHA' } },
        ],
      });
      orEgresos.push({
        OR: [
          { clienteRentaCanchaId: { not: null } },
          { notaPago: { origen: 'RENTA_CANCHA' } },
        ],
      });
    }

    const whereIngresos: Prisma.MovimientoFinancieroWhereInput = {
      sedeId,
      tipo: 'INGRESO',
      fecha: { gte: desde, lte: hasta },
      monto: { gt: 0 },
      ...(orIngresos.length ? { OR: orIngresos } : { id: '__none__' }),
    };

    const whereEgresos: Prisma.MovimientoFinancieroWhereInput = {
      sedeId,
      tipo: { in: [...TIPOS_EGRESO_CORTE] },
      fecha: { gte: desde, lte: hasta },
      monto: { gt: 0 },
      ...(orEgresos.length ? { OR: orEgresos } : { id: '__none__' }),
    };

    const selectMov = {
      id: true,
      tipo: true,
      concepto: true,
      monto: true,
      fecha: true,
      createdAt: true,
      metodoPago: true,
      recibo: true,
      responsable: true,
      registradoPor: true,
      nombre: true,
      clave: true,
      jugadorId: true,
      cursoVeranoId: true,
      equipoTorneoId: true,
      clienteRentaCanchaId: true,
      jugador: { select: { nombre: true, apellido: true, grupo: { select: { nombre: true } } } },
      cursoVerano: { select: { nombre: true } },
      equipoTorneo: { select: { nombre: true, torneo: { select: { nombre: true } } } },
      inscripcionCursoVerano: {
        select: { nombre: true, apellido: true },
      },
      notaPago: { select: { folio: true, origen: true, tipoComprobante: true } },
      usuario: { select: { id: true, nombre: true } },
    } as const;

    const [movimientosIngreso, movimientosEgreso] = await Promise.all([
      db.movimientoFinanciero.findMany({
        where: whereIngresos,
        select: selectMov,
        orderBy: [{ createdAt: 'asc' }, { fecha: 'asc' }],
      }),
      db.movimientoFinanciero.findMany({
        where: whereEgresos,
        select: selectMov,
        orderBy: [{ createdAt: 'asc' }, { fecha: 'asc' }],
      }),
    ]);

    const lineas: LineaCorteDiario[] = [];
    const totales = vaciosTotalesMetodo();
    const totalesEgresos = vaciosTotalesMetodo();

    const pushLinea = (
      m: (typeof movimientosIngreso)[number],
      tipoLinea: TipoLineaCorte
    ) => {
      let origen = clasificarOrigenMovimiento(m);
      if (m.notaPago?.origen === 'ACADEMIA') origen = 'ACADEMIA';
      if (m.notaPago?.origen === 'CURSO_VERANO') origen = 'CURSO_VERANO';
      if (m.notaPago?.origen === 'TORNEO') origen = 'TORNEO';
      if (m.notaPago?.origen === 'RENTA_CANCHA') origen = 'RENTA_CANCHA';

      // Egresos academia sin nota: clasificar como ACADEMIA si no son torneo/CV/renta.
      if (
        tipoLinea === 'EGRESO' &&
        origen === 'OTRO' &&
        !m.cursoVeranoId &&
        !m.equipoTorneoId &&
        !m.clienteRentaCanchaId
      ) {
        origen = 'ACADEMIA';
      }

      const origenComoModulo =
        origen === 'ACADEMIA' ||
        origen === 'CURSO_VERANO' ||
        origen === 'TORNEO' ||
        origen === 'RENTA_CANCHA'
          ? origen
          : null;
      if (!origenComoModulo || !incluye(origenComoModulo)) return;

      const persona =
        nombreCompleto(m.jugador?.nombre, m.jugador?.apellido) ||
        nombreCompleto(m.inscripcionCursoVerano?.nombre, m.inscripcionCursoVerano?.apellido) ||
        m.nombre ||
        null;
      const detalle =
        m.jugador?.grupo?.nombre ||
        m.cursoVerano?.nombre ||
        (m.equipoTorneo
          ? `${m.equipoTorneo.nombre}${m.equipoTorneo.torneo?.nombre ? ` · ${m.equipoTorneo.torneo.nombre}` : ''}`
          : null) ||
        m.clave ||
        null;
      const metodo = m.metodoPago as LineaCorteDiario['metodoPago'];
      const monto = redondear2(Number(m.monto));

      lineas.push({
        id: m.id,
        fecha: partesFechaHoraCdmx(m.fecha).fecha,
        hora: (m.fecha ?? m.createdAt)?.toISOString() ?? null,
        tipo: tipoLinea,
        origen,
        concepto: m.concepto,
        monto,
        metodoPago: metodo,
        folio: m.notaPago?.folio || m.recibo || null,
        persona,
        detalle,
        registradoPor: m.responsable || m.usuario?.nombre || null,
        cobradoPorId: m.registradoPor || m.usuario?.id || null,
        cobradoPor: m.usuario?.nombre || null,
        cancelado: false,
        motivoCancelacion: null,
      });
      if (tipoLinea === 'INGRESO') acumularMetodo(totales, metodo, monto);
      else acumularMetodo(totalesEgresos, metodo, monto);
    };

    for (const m of movimientosIngreso) pushLinea(m, 'INGRESO');
    for (const m of movimientosEgreso) pushLinea(m, 'EGRESO');

    if (incluye('ACADEMIA')) {
      const pagosLegacy = await db.pago.findMany({
        where: {
          descuentoAplicado: false,
          movimientoId: null,
          monto: { gt: 0 },
          fechaPago: { gte: desde, lte: hasta },
          alumno: { grupo: { sedeId } },
        },
        select: {
          id: true,
          monto: true,
          concepto: true,
          metodoPago: true,
          fechaPago: true,
          alumno: {
            select: {
              nombre: true,
              apellido: true,
              grupo: { select: { nombre: true } },
            },
          },
          notaPago: { select: { folio: true } },
          registradoPor: true,
          usuario: { select: { id: true, nombre: true } },
        },
        orderBy: { fechaPago: 'asc' },
      });

      for (const p of pagosLegacy) {
        const metodo = p.metodoPago as LineaCorteDiario['metodoPago'];
        const monto = redondear2(Number(p.monto));
        lineas.push({
          id: `pago-legacy-${p.id}`,
          fecha: partesFechaHoraCdmx(p.fechaPago).fecha,
          hora: p.fechaPago?.toISOString() ?? null,
          tipo: 'INGRESO',
          origen: 'ACADEMIA',
          concepto: String(p.concepto),
          monto,
          metodoPago: metodo,
          folio: p.notaPago?.folio ?? null,
          persona: nombreCompleto(p.alumno.nombre, p.alumno.apellido),
          detalle: p.alumno.grupo?.nombre ?? null,
          registradoPor: p.usuario?.nombre ?? null,
          cobradoPorId: p.registradoPor || p.usuario?.id || null,
          cobradoPor: p.usuario?.nombre ?? null,
        });
        acumularMetodo(totales, metodo, monto);
      }
    }

    if (incluye('CURSO_VERANO')) {
      const pagosCv = await db.pagoCursoVerano.findMany({
        where: {
          movimientoId: null,
          monto: { gt: 0 },
          fechaPago: { gte: desde, lte: hasta },
          cursoVerano: { sedeId },
        },
        select: {
          id: true,
          monto: true,
          concepto: true,
          metodoPago: true,
          fechaPago: true,
          createdAt: true,
          cursoVerano: { select: { nombre: true } },
          inscripcion: { select: { nombre: true, apellido: true } },
          notaPago: { select: { folio: true } },
          registradoPor: true,
          usuario: { select: { id: true, nombre: true } },
        },
        orderBy: { createdAt: 'asc' },
      });

      for (const p of pagosCv) {
        const metodo = p.metodoPago as LineaCorteDiario['metodoPago'];
        const monto = redondear2(Number(p.monto));
        const horaRef = p.fechaPago ?? p.createdAt;
        lineas.push({
          id: `pago-cv-legacy-${p.id}`,
          fecha: partesFechaHoraCdmx(horaRef).fecha,
          hora: horaRef?.toISOString() ?? null,
          tipo: 'INGRESO',
          origen: 'CURSO_VERANO',
          concepto: String(p.concepto),
          monto,
          metodoPago: metodo,
          folio: p.notaPago?.folio ?? null,
          persona: nombreCompleto(p.inscripcion?.nombre, p.inscripcion?.apellido),
          detalle: p.cursoVerano?.nombre ?? null,
          registradoPor: p.usuario?.nombre ?? null,
          cobradoPorId: p.registradoPor || p.usuario?.id || null,
          cobradoPor: p.usuario?.nombre ?? null,
        });
        acumularMetodo(totales, metodo, monto);
      }
    }

    // Cancelaciones ya ejecutadas (conservan folio + motivo) para el periodo.
    const origenesModulo = modulos.filter(
      (m): m is 'ACADEMIA' | 'CURSO_VERANO' | 'TORNEO' | 'RENTA_CANCHA' =>
        m === 'ACADEMIA' || m === 'CURSO_VERANO' || m === 'TORNEO' || m === 'RENTA_CANCHA'
    );
    const cancelaciones = await db.pagoCancelacion.findMany({
      where: {
        sedeId: sede.id,
        AND: [
          {
            OR: [
              { fechaMovimiento: { gte: desde, lte: hasta } },
              { fechaMovimiento: null, createdAt: { gte: desde, lte: hasta } },
            ],
          },
          ...(origenesModulo.length
            ? [
                {
                  OR: [
                    { origenModulo: { in: origenesModulo } },
                    ...(incluye('ACADEMIA')
                      ? [{ tipo: 'EGRESO' as const, origenModulo: null }]
                      : []),
                  ],
                },
              ]
            : []),
        ],
      },
      include: {
        cancelador: { select: { id: true, nombre: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    for (const c of cancelaciones) {
      const sentido =
        c.sentidoCancelacion === 'EGRESO' || c.tipo === 'EGRESO' ? 'EGRESO' : 'INGRESO';
      const origenRaw = c.origenModulo;
      const origen: OrigenMovimientoCorte =
        origenRaw === 'ACADEMIA' ||
        origenRaw === 'CURSO_VERANO' ||
        origenRaw === 'TORNEO' ||
        origenRaw === 'RENTA_CANCHA'
          ? origenRaw
          : c.tipo === 'EGRESO'
            ? 'ACADEMIA'
            : c.tipo === 'CURSO_VERANO'
              ? 'CURSO_VERANO'
              : c.tipo === 'TORNEO'
                ? 'TORNEO'
                : c.tipo === 'RENTA_CANCHA'
                  ? 'RENTA_CANCHA'
                  : 'ACADEMIA';
      if (!incluye(origen)) continue;

      const fechaRef = c.fechaMovimiento ?? c.createdAt;
      const metodo = (c.metodoPago ?? 'EFECTIVO') as LineaCorteDiario['metodoPago'];
      const monto = redondear2(Number(c.monto));
      const tipoLinea: TipoLineaCorte =
        sentido === 'EGRESO' ? 'CANCELACION_EGRESO' : 'CANCELACION_INGRESO';

      lineas.push({
        id: `cancel-${c.id}`,
        fecha: partesFechaHoraCdmx(fechaRef).fecha,
        hora: fechaRef.toISOString(),
        tipo: tipoLinea,
        origen,
        concepto: c.conceptoSnapshot?.trim() || 'Movimiento cancelado',
        monto,
        metodoPago: metodo,
        folio: c.folio?.trim() || null,
        persona: c.personaSnapshot?.trim() || null,
        detalle: c.motivo?.trim()
          ? `Cancelación · ${c.motivo.trim()}`
          : 'Cancelación',
        registradoPor: c.cancelador.nombre,
        cobradoPorId: c.cancelador.id,
        cobradoPor: c.cancelador.nombre,
        cancelado: true,
        motivoCancelacion: c.motivo?.trim() || null,
      });
    }

    lineas.sort((a, b) => {
      const ha = a.hora || a.fecha;
      const hb = b.hora || b.fecha;
      return ha.localeCompare(hb);
    });

    const cancelacionesPendientes = await db.solicitudCancelacion.count({
      where: { estado: 'PENDIENTE', sedeId: sede.id },
    });
    const corteBloqueado = cancelacionesPendientes > 0;

    return {
      fecha: diaDesde,
      fechaDesde: diaDesde,
      fechaHasta: diaHasta,
      sedeId: sede.id,
      sedeNombre: sede.nombre,
      origen: origenCompat,
      modulos,
      totales,
      totalesEgresos,
      neto: redondear2(totales.total - totalesEgresos.total),
      movimientos: lineas,
      cancelacionesPendientes,
      corteBloqueado,
      ...(corteBloqueado
        ? {
            mensajeBloqueo: `Hay ${cancelacionesPendientes} cancelación(es) pendiente(s) de autorización. Resuélvelas antes de hacer el corte de caja.`,
          }
        : {}),
    };
  }
}
