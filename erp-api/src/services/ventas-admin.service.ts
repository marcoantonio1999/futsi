import type { Prisma } from '@prisma/client';
import db from '../config/database.js';
import {
  CLAVES_EGRESOS_CORPORATIVOS,
  CLAVES_PAGOS_DIRECTOS,
  CONCEPTO_PAGO_A_CLAVE,
  type SeccionVenta,
  type TipoGastoUtilidad,
  esClaveEgresoCorporativo,
  resolverSeccionPorCategoria,
  resolverSeccionPorClave,
  resolverTipoGastoUtilidad,
} from '../constants/ventas-secciones.js';
import type { VentasAdminQuery } from '../schema/ventas-admin.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { endOfDay, endOfMonth, startOfDay, startOfMonth, toDateOnly } from '../utils/dateRange.js';
import { resolveSedeIdFilter } from '../utils/sedeAccess.js';
import {
  acumularPorMetodo,
  combinarVentasPorMetodo,
  crearVentasPorMetodoVacio,
  estimarPorMetodo,
  ratioReportadoSobreEstimado,
  redondear2,
  restarVentasPorMetodo,
  sumarEnMapa,
  type MetodoPagoVenta,
  type VentasPorMetodo,
} from '../utils/ventas-math.js';

type MontosPorClave = Record<string, number>;

type SeccionVentas = {
  transacciones: number;
  ticketPromedio: number;
  ventaReportada: number;
  ventaEsperada: number;
  porcentajeVenta: number | null;
  porClave: MontosPorClave;
};

type PagosDirectos = {
  renta: number;
  arbitros: number;
  nomina: number;
  total: number;
  porClave: MontosPorClave;
};

type EgresosCorporativosResumen = {
  total: number;
  transacciones: number;
  porClave: MontosPorClave;
};

type SedeVentas = {
  sedeId: string;
  sedeNombre: string;
  ninos: number;
  academia: SeccionVentas;
  torneosPagoCompleto: SeccionVentas;
  torneosPagoSemanal: SeccionVentas;
  otrosIngresos: SeccionVentas;
  resumenFinanciero: {
    academiaEsperada: number;
    torneosEsperados: number;
    totalEsperado: number;
    ventasReportadas: number;
    porcentajeVentaTotal: number | null;
    pagosDirectos: PagosDirectos;
    netoDespuesDirectos: number;
    egresosCorporativos: EgresosCorporativosResumen;
    netoDespuesCorporativos: number;
  };
};

export type VentasAdminResponse = {
  periodo: { desde: string; hasta: string };
  sedes: SedeVentas[];
  totales: {
    ninos: number;
    academia: SeccionVentas;
    torneosPagoCompleto: SeccionVentas;
    torneosPagoSemanal: SeccionVentas;
    otrosIngresos: SeccionVentas;
    resumenFinanciero: SedeVentas['resumenFinanciero'];
  };
};

type RatioVentas = VentasPorMetodo & {
  efectivoPct: number | null;
  transferenciasPct: number | null;
  tarjetasPct: number | null;
  totalPct: number | null;
};

export type CuadreEfectivoSede = {
  sedeId: string;
  sedeNombre: string;
  ventaAcumuladaEsperada: number;
  ventasEstimadas: VentasPorMetodo;
  ventasReportadas: VentasPorMetodo;
  diferenciaEstimadoVsReportado: VentasPorMetodo;
  ratioReportadoSobreEstimado: RatioVentas;
  ventasConciliadas: VentasPorMetodo;
  diferenciaReportadoVsConciliado: VentasPorMetodo;
};

export type CuadreEfectivoResponse = {
  periodo: { desde: string; hasta: string };
  sedes: CuadreEfectivoSede[];
  totales: Omit<CuadreEfectivoSede, 'sedeId' | 'sedeNombre'>;
};

type GastosUtilidad = {
  nominaCoaches: number;
  nominaAdmin: number;
  arbitros: number;
  publicidad: number;
  corporativo: number;
  rentas: number;
  totalGastosGenerales: number;
  porClave: MontosPorClave;
};

export type UtilidadEstimadaSede = {
  sedeId: string;
  sedeNombre: string;
  ventasEsperadas: number;
  ventasReportadas: number;
  gastos: GastosUtilidad;
  utilidadConVentaEsperada: number;
  utilidadConVentaReportada: number;
};

export type UtilidadEstimadaResponse = {
  periodo: { desde: string; hasta: string };
  sedes: UtilidadEstimadaSede[];
  totales: Omit<UtilidadEstimadaSede, 'sedeId' | 'sedeNombre'>;
};

type IngresoRegistro = {
  sedeId: string;
  clave: string;
  seccion: SeccionVenta;
  monto: number;
  metodoPago: MetodoPagoVenta;
  conciliado: boolean;
};

type EgresoRegistro = {
  sedeId: string;
  clave: string;
  tipo: keyof typeof CLAVES_PAGOS_DIRECTOS;
  monto: number;
};

type EgresoUtilidadRegistro = {
  sedeId: string;
  clave: string;
  tipo: TipoGastoUtilidad;
  monto: number;
};

type EgresoCorporativoRegistro = {
  sedeId: string;
  clave: string;
  monto: number;
};

function crearSeccionVacia(): SeccionVentas {
  return {
    transacciones: 0,
    ticketPromedio: 0,
    ventaReportada: 0,
    ventaEsperada: 0,
    porcentajeVenta: null,
    porClave: {},
  };
}

function calcularSeccion(
  registros: IngresoRegistro[],
  ninosReferencia: number,
  usarNinosParaEsperada: boolean
): SeccionVentas {
  const seccion = crearSeccionVacia();
  if (registros.length === 0) return seccion;

  for (const reg of registros) {
    seccion.transacciones += 1;
    seccion.ventaReportada += reg.monto;
    sumarEnMapa(seccion.porClave, reg.clave, reg.monto);
  }

  seccion.ventaReportada = redondear2(seccion.ventaReportada);
  seccion.ticketPromedio =
    seccion.transacciones > 0
      ? redondear2(seccion.ventaReportada / seccion.transacciones)
      : 0;

  if (usarNinosParaEsperada && ninosReferencia > 0 && seccion.ticketPromedio > 0) {
    seccion.ventaEsperada = redondear2(ninosReferencia * seccion.ticketPromedio);
  } else {
    seccion.ventaEsperada = seccion.ventaReportada;
  }

  seccion.porcentajeVenta =
    seccion.ventaEsperada > 0
      ? redondear2((seccion.ventaReportada / seccion.ventaEsperada) * 100)
      : null;

  return seccion;
}

function combinarSecciones(a: SeccionVentas, b: SeccionVentas): SeccionVentas {
  const porClave: MontosPorClave = { ...a.porClave };
  for (const [clave, monto] of Object.entries(b.porClave)) {
    sumarEnMapa(porClave, clave, monto);
  }

  const transacciones = a.transacciones + b.transacciones;
  const ventaReportada = redondear2(a.ventaReportada + b.ventaReportada);
  const ventaEsperada = redondear2(a.ventaEsperada + b.ventaEsperada);

  return {
    transacciones,
    ventaReportada,
    ventaEsperada,
    ticketPromedio: transacciones > 0 ? redondear2(ventaReportada / transacciones) : 0,
    porcentajeVenta: ventaEsperada > 0 ? redondear2((ventaReportada / ventaEsperada) * 100) : null,
    porClave,
  };
}

function agruparVentasPorMetodo(
  ingresos: IngresoRegistro[],
  sedeId: string,
  soloConciliados = false
): VentasPorMetodo {
  const acum = crearVentasPorMetodoVacio();
  for (const reg of ingresos) {
    if (reg.sedeId !== sedeId) continue;
    if (soloConciliados && !reg.conciliado) continue;
    acumularPorMetodo(acum, reg.metodoPago, reg.monto);
  }
  return acum;
}

function crearGastosUtilidadVacio(): GastosUtilidad {
  return {
    nominaCoaches: 0,
    nominaAdmin: 0,
    arbitros: 0,
    publicidad: 0,
    corporativo: 0,
    rentas: 0,
    totalGastosGenerales: 0,
    porClave: {},
  };
}

function combinarGastosUtilidad(a: GastosUtilidad, b: GastosUtilidad): GastosUtilidad {
  const porClave = { ...a.porClave };
  for (const [clave, monto] of Object.entries(b.porClave)) {
    sumarEnMapa(porClave, clave, monto);
  }
  return {
    nominaCoaches: redondear2(a.nominaCoaches + b.nominaCoaches),
    nominaAdmin: redondear2(a.nominaAdmin + b.nominaAdmin),
    arbitros: redondear2(a.arbitros + b.arbitros),
    publicidad: redondear2(a.publicidad + b.publicidad),
    corporativo: redondear2(a.corporativo + b.corporativo),
    rentas: redondear2(a.rentas + b.rentas),
    totalGastosGenerales: redondear2(a.totalGastosGenerales + b.totalGastosGenerales),
    porClave,
  };
}

export class VentasAdminService {
  private resolverPeriodo(query: VentasAdminQuery) {
    const referencia = query.fechaDesde ?? query.fechaHasta ?? new Date();
    const desde = startOfDay(query.fechaDesde ?? startOfMonth(referencia));
    const hasta = endOfDay(query.fechaHasta ?? endOfMonth(referencia));
    return { desde, hasta };
  }

  private async obtenerSedes(user: AuthUser, sedeIdFiltro?: string) {
    return db.sede.findMany({
      where: {
        activo: true,
        ...(sedeIdFiltro ? { id: sedeIdFiltro } : {}),
      },
      select: { id: true, nombre: true },
      orderBy: { nombre: 'asc' },
    });
  }

  private async obtenerIngresos(
    sedeIds: string[],
    desde: Date,
    hasta: Date
  ): Promise<IngresoRegistro[]> {
    const movimientoWhere: Prisma.MovimientoFinancieroWhereInput = {
      sedeId: { in: sedeIds },
      fecha: { gte: desde, lte: hasta },
      tipo: { in: ['INGRESO', 'APORTACION'] },
    };

    const [movimientos, pagos] = await Promise.all([
      db.movimientoFinanciero.findMany({
        where: movimientoWhere,
        select: {
          sedeId: true,
          clave: true,
          categoria: true,
          monto: true,
          jugadorId: true,
          fecha: true,
          metodoPago: true,
          conciliado: true,
        },
      }),
      // Solo pagos operativos sin movimiento espejo para no duplicar ingresos.
      db.pago.findMany({
        where: {
          descuentoAplicado: false,
          movimientoId: null,
          fechaPago: { gte: desde, lte: hasta },
          alumno: { grupo: { sedeId: { in: sedeIds } } },
        },
        select: {
          monto: true,
          concepto: true,
          fechaPago: true,
          alumnoId: true,
          metodoPago: true,
          conciliado: true,
          alumno: { select: { grupo: { select: { sedeId: true } } } },
        },
      }),
    ]);

    const registros: IngresoRegistro[] = [];

    for (const mov of movimientos) {
      const clave = (mov.clave ?? mov.categoria.slice(0, 3)).toUpperCase();
      registros.push({
        sedeId: mov.sedeId,
        clave,
        seccion: mov.clave
          ? resolverSeccionPorClave(mov.clave)
          : resolverSeccionPorCategoria(mov.categoria),
        monto: Number(mov.monto),
        metodoPago: mov.metodoPago as MetodoPagoVenta,
        conciliado: mov.conciliado,
      });
    }

    for (const pago of pagos) {
      const clave = CONCEPTO_PAGO_A_CLAVE[pago.concepto] ?? 'OTR';
      registros.push({
        sedeId: pago.alumno.grupo.sedeId,
        clave,
        seccion: resolverSeccionPorClave(clave),
        monto: Number(pago.monto),
        metodoPago: pago.metodoPago as MetodoPagoVenta,
        conciliado: pago.conciliado,
      });
    }

    return registros;
  }

  private async obtenerEgresosDirectos(
    sedeIds: string[],
    desde: Date,
    hasta: Date
  ): Promise<EgresoRegistro[]> {
    const movimientos = await db.movimientoFinanciero.findMany({
      where: {
        sedeId: { in: sedeIds },
        fecha: { gte: desde, lte: hasta },
        tipo: { in: ['EGRESO', 'GASTO', 'NOMINA', 'RETIRO'] },
        clave: { not: null },
      },
      select: { sedeId: true, clave: true, monto: true },
    });

    const registros: EgresoRegistro[] = [];

    for (const mov of movimientos) {
      const clave = mov.clave!.toUpperCase();
      let tipo: keyof typeof CLAVES_PAGOS_DIRECTOS | null = null;

      if ((CLAVES_PAGOS_DIRECTOS.renta as readonly string[]).includes(clave)) tipo = 'renta';
      else if ((CLAVES_PAGOS_DIRECTOS.arbitros as readonly string[]).includes(clave)) tipo = 'arbitros';
      else if ((CLAVES_PAGOS_DIRECTOS.nomina as readonly string[]).includes(clave)) tipo = 'nomina';

      if (!tipo) continue;

      registros.push({ sedeId: mov.sedeId, clave, tipo, monto: Number(mov.monto) });
    }

    return registros;
  }

  private async obtenerEgresosUtilidad(
    sedeIds: string[],
    desde: Date,
    hasta: Date
  ): Promise<EgresoUtilidadRegistro[]> {
    const movimientos = await db.movimientoFinanciero.findMany({
      where: {
        sedeId: { in: sedeIds },
        fecha: { gte: desde, lte: hasta },
        tipo: { in: ['EGRESO', 'GASTO', 'NOMINA', 'RETIRO'] },
        clave: { not: null },
      },
      select: { sedeId: true, clave: true, monto: true },
    });

    const registros: EgresoUtilidadRegistro[] = [];

    for (const mov of movimientos) {
      const clave = mov.clave!.toUpperCase();
      const tipo = resolverTipoGastoUtilidad(clave);
      if (!tipo) continue;
      registros.push({ sedeId: mov.sedeId, clave, tipo, monto: Number(mov.monto) });
    }

    return registros;
  }

  private async obtenerEgresosCorporativos(
    sedeIds: string[],
    desde: Date,
    hasta: Date
  ): Promise<EgresoCorporativoRegistro[]> {
    const movimientos = await db.movimientoFinanciero.findMany({
      where: {
        sedeId: { in: sedeIds },
        fecha: { gte: desde, lte: hasta },
        tipo: { in: ['EGRESO', 'GASTO', 'NOMINA', 'RETIRO'] },
        clave: { in: [...CLAVES_EGRESOS_CORPORATIVOS] },
      },
      select: { sedeId: true, clave: true, monto: true },
    });

    return movimientos
      .filter((mov) => mov.clave && esClaveEgresoCorporativo(mov.clave))
      .map((mov) => ({
        sedeId: mov.sedeId,
        clave: mov.clave!.toUpperCase(),
        monto: Number(mov.monto),
      }));
  }

  private construirEgresosCorporativos(
    sedeId: string,
    egresos: EgresoCorporativoRegistro[]
  ): EgresosCorporativosResumen {
    const resumen: EgresosCorporativosResumen = {
      total: 0,
      transacciones: 0,
      porClave: {},
    };

    for (const eg of egresos.filter((e) => e.sedeId === sedeId)) {
      resumen.transacciones += 1;
      resumen.total = redondear2(resumen.total + eg.monto);
      sumarEnMapa(resumen.porClave, eg.clave, eg.monto);
    }

    return resumen;
  }

  private combinarEgresosCorporativos(
    a: EgresosCorporativosResumen,
    b: EgresosCorporativosResumen
  ): EgresosCorporativosResumen {
    const porClave = { ...a.porClave };
    for (const [clave, monto] of Object.entries(b.porClave)) {
      sumarEnMapa(porClave, clave, monto);
    }
    return {
      transacciones: a.transacciones + b.transacciones,
      total: redondear2(a.total + b.total),
      porClave,
    };
  }

  private async contarNinosPorSede(sedeIds: string[]): Promise<Map<string, number>> {
    const filas = await db.alumno.groupBy({
      by: ['grupoId'],
      where: {
        estatusPago: { not: 'INACTIVO' },
        grupo: { sedeId: { in: sedeIds }, activo: true },
      },
      _count: { id: true },
    });

    if (filas.length === 0) return new Map(sedeIds.map((id) => [id, 0]));

    const grupos = await db.grupo.findMany({
      where: { id: { in: filas.map((f) => f.grupoId) } },
      select: { id: true, sedeId: true },
    });

    const sedePorGrupo = new Map(grupos.map((g) => [g.id, g.sedeId]));
    const conteo = new Map<string, number>(sedeIds.map((id) => [id, 0]));

    for (const fila of filas) {
      const sedeId = sedePorGrupo.get(fila.grupoId);
      if (!sedeId) continue;
      conteo.set(sedeId, (conteo.get(sedeId) ?? 0) + fila._count.id);
    }

    return conteo;
  }

  private calcularVentaEsperadaTotal(
    ninos: number,
    ingresosSede: IngresoRegistro[]
  ): number {
    const porSeccion = (seccion: SeccionVenta) =>
      ingresosSede.filter((r) => r.seccion === seccion);

    const academia = calcularSeccion(porSeccion('academia'), ninos, true);
    const torneosCompleto = calcularSeccion(porSeccion('torneosPagoCompleto'), 0, false);
    const torneosSemanal = calcularSeccion(porSeccion('torneosPagoSemanal'), 0, false);
    const otros = calcularSeccion(porSeccion('otros'), 0, false);

    return redondear2(
      academia.ventaEsperada +
        torneosCompleto.ventaEsperada +
        torneosSemanal.ventaEsperada +
        otros.ventaReportada
    );
  }

  private construirSedeVentas(
    sedeId: string,
    sedeNombre: string,
    ninos: number,
    ingresos: IngresoRegistro[],
    egresos: EgresoRegistro[],
    egresosCorporativosLista: EgresoCorporativoRegistro[]
  ): SedeVentas {
    const ingresosSede = ingresos.filter((r) => r.sedeId === sedeId);
    const porSeccion = (seccion: SeccionVenta) =>
      ingresosSede.filter((r) => r.seccion === seccion);

    const academia = calcularSeccion(porSeccion('academia'), ninos, true);
    const torneosPagoCompleto = calcularSeccion(porSeccion('torneosPagoCompleto'), 0, false);
    const torneosPagoSemanal = calcularSeccion(porSeccion('torneosPagoSemanal'), 0, false);
    const otrosIngresos = calcularSeccion(porSeccion('otros'), 0, false);

    const egresosSede = egresos.filter((e) => e.sedeId === sedeId);
    const pagosDirectos: PagosDirectos = {
      renta: 0,
      arbitros: 0,
      nomina: 0,
      total: 0,
      porClave: {},
    };

    for (const eg of egresosSede) {
      pagosDirectos[eg.tipo] = redondear2(pagosDirectos[eg.tipo] + eg.monto);
      pagosDirectos.total = redondear2(pagosDirectos.total + eg.monto);
      sumarEnMapa(pagosDirectos.porClave, eg.clave, eg.monto);
    }

    const academiaEsperada = academia.ventaEsperada;
    const torneosEsperados = redondear2(
      torneosPagoCompleto.ventaEsperada + torneosPagoSemanal.ventaEsperada
    );
    const totalEsperado = redondear2(academiaEsperada + torneosEsperados + otrosIngresos.ventaReportada);
    const ventasReportadas = redondear2(
      academia.ventaReportada +
        torneosPagoCompleto.ventaReportada +
        torneosPagoSemanal.ventaReportada +
        otrosIngresos.ventaReportada
    );

    const egresosCorporativos = this.construirEgresosCorporativos(sedeId, egresosCorporativosLista);
    const netoDespuesDirectos = redondear2(ventasReportadas - pagosDirectos.total);

    return {
      sedeId,
      sedeNombre,
      ninos,
      academia,
      torneosPagoCompleto,
      torneosPagoSemanal,
      otrosIngresos,
      resumenFinanciero: {
        academiaEsperada,
        torneosEsperados,
        totalEsperado,
        ventasReportadas,
        porcentajeVentaTotal:
          totalEsperado > 0 ? redondear2((ventasReportadas / totalEsperado) * 100) : null,
        pagosDirectos,
        netoDespuesDirectos,
        egresosCorporativos,
        netoDespuesCorporativos: redondear2(netoDespuesDirectos - egresosCorporativos.total),
      },
    };
  }

  private construirCuadreEfectivoSede(
    sedeId: string,
    sedeNombre: string,
    ninos: number,
    ingresos: IngresoRegistro[]
  ): CuadreEfectivoSede {
    const ingresosSede = ingresos.filter((r) => r.sedeId === sedeId);
    const ventasReportadas = agruparVentasPorMetodo(ingresos, sedeId);
    const ventasConciliadas = agruparVentasPorMetodo(ingresos, sedeId, true);
    const ventaAcumuladaEsperada = this.calcularVentaEsperadaTotal(ninos, ingresosSede);
    const ventasEstimadas = estimarPorMetodo(ventaAcumuladaEsperada, ventasReportadas);
    const diferenciaEstimadoVsReportado = restarVentasPorMetodo(ventasEstimadas, ventasReportadas);

    return {
      sedeId,
      sedeNombre,
      ventaAcumuladaEsperada,
      ventasEstimadas,
      ventasReportadas,
      diferenciaEstimadoVsReportado,
      ratioReportadoSobreEstimado: ratioReportadoSobreEstimado(ventasReportadas, ventasEstimadas),
      ventasConciliadas,
      diferenciaReportadoVsConciliado: restarVentasPorMetodo(ventasReportadas, ventasConciliadas),
    };
  }

  private construirUtilidadSede(
    sedeId: string,
    sedeNombre: string,
    ninos: number,
    ingresos: IngresoRegistro[],
    egresos: EgresoUtilidadRegistro[]
  ): UtilidadEstimadaSede {
    const ingresosSede = ingresos.filter((r) => r.sedeId === sedeId);
    const ventasReportadas = redondear2(ingresosSede.reduce((s, r) => s + r.monto, 0));
    const ventasEsperadas = this.calcularVentaEsperadaTotal(ninos, ingresosSede);

    const gastos = crearGastosUtilidadVacio();
    for (const eg of egresos.filter((e) => e.sedeId === sedeId)) {
      gastos[eg.tipo] = redondear2(gastos[eg.tipo] + eg.monto);
      gastos.totalGastosGenerales = redondear2(gastos.totalGastosGenerales + eg.monto);
      sumarEnMapa(gastos.porClave, eg.clave, eg.monto);
    }

    return {
      sedeId,
      sedeNombre,
      ventasEsperadas,
      ventasReportadas,
      gastos,
      utilidadConVentaEsperada: redondear2(ventasEsperadas - gastos.totalGastosGenerales),
      utilidadConVentaReportada: redondear2(ventasReportadas - gastos.totalGastosGenerales),
    };
  }

  async obtenerResumenVentas(user: AuthUser, query: VentasAdminQuery): Promise<VentasAdminResponse> {
    const sedeIdFiltro = resolveSedeIdFilter(user, query.sedeId);
    const { desde, hasta } = this.resolverPeriodo(query);

    const sedes = await this.obtenerSedes(user, sedeIdFiltro);
    const sedeIds = sedes.map((s) => s.id);

    const [ingresos, egresos, egresosCorporativos, ninosPorSede] = await Promise.all([
      this.obtenerIngresos(sedeIds, desde, hasta),
      this.obtenerEgresosDirectos(sedeIds, desde, hasta),
      this.obtenerEgresosCorporativos(sedeIds, desde, hasta),
      this.contarNinosPorSede(sedeIds),
    ]);

    const sedesVentas = sedes.map((sede) =>
      this.construirSedeVentas(
        sede.id,
        sede.nombre,
        ninosPorSede.get(sede.id) ?? 0,
        ingresos,
        egresos,
        egresosCorporativos
      )
    );

    const totales = sedesVentas.reduce(
      (acc, sede) => ({
        ninos: acc.ninos + sede.ninos,
        academia: combinarSecciones(acc.academia, sede.academia),
        torneosPagoCompleto: combinarSecciones(acc.torneosPagoCompleto, sede.torneosPagoCompleto),
        torneosPagoSemanal: combinarSecciones(acc.torneosPagoSemanal, sede.torneosPagoSemanal),
        otrosIngresos: combinarSecciones(acc.otrosIngresos, sede.otrosIngresos),
        resumenFinanciero: {
          academiaEsperada: redondear2(
            acc.resumenFinanciero.academiaEsperada + sede.resumenFinanciero.academiaEsperada
          ),
          torneosEsperados: redondear2(
            acc.resumenFinanciero.torneosEsperados + sede.resumenFinanciero.torneosEsperados
          ),
          totalEsperado: redondear2(
            acc.resumenFinanciero.totalEsperado + sede.resumenFinanciero.totalEsperado
          ),
          ventasReportadas: redondear2(
            acc.resumenFinanciero.ventasReportadas + sede.resumenFinanciero.ventasReportadas
          ),
          porcentajeVentaTotal: null as number | null,
          pagosDirectos: {
            renta: redondear2(
              acc.resumenFinanciero.pagosDirectos.renta + sede.resumenFinanciero.pagosDirectos.renta
            ),
            arbitros: redondear2(
              acc.resumenFinanciero.pagosDirectos.arbitros +
                sede.resumenFinanciero.pagosDirectos.arbitros
            ),
            nomina: redondear2(
              acc.resumenFinanciero.pagosDirectos.nomina + sede.resumenFinanciero.pagosDirectos.nomina
            ),
            total: redondear2(
              acc.resumenFinanciero.pagosDirectos.total + sede.resumenFinanciero.pagosDirectos.total
            ),
            porClave: (() => {
              const mapa = { ...acc.resumenFinanciero.pagosDirectos.porClave };
              for (const [clave, monto] of Object.entries(sede.resumenFinanciero.pagosDirectos.porClave)) {
                sumarEnMapa(mapa, clave, monto);
              }
              return mapa;
            })(),
          },
          netoDespuesDirectos: redondear2(
            acc.resumenFinanciero.netoDespuesDirectos + sede.resumenFinanciero.netoDespuesDirectos
          ),
          egresosCorporativos: this.combinarEgresosCorporativos(
            acc.resumenFinanciero.egresosCorporativos,
            sede.resumenFinanciero.egresosCorporativos
          ),
          netoDespuesCorporativos: redondear2(
            acc.resumenFinanciero.netoDespuesCorporativos +
              sede.resumenFinanciero.netoDespuesCorporativos
          ),
        },
      }),
      {
        ninos: 0,
        academia: crearSeccionVacia(),
        torneosPagoCompleto: crearSeccionVacia(),
        torneosPagoSemanal: crearSeccionVacia(),
        otrosIngresos: crearSeccionVacia(),
        resumenFinanciero: {
          academiaEsperada: 0,
          torneosEsperados: 0,
          totalEsperado: 0,
          ventasReportadas: 0,
          porcentajeVentaTotal: null as number | null,
          pagosDirectos: { renta: 0, arbitros: 0, nomina: 0, total: 0, porClave: {} },
          netoDespuesDirectos: 0,
          egresosCorporativos: { total: 0, transacciones: 0, porClave: {} },
          netoDespuesCorporativos: 0,
        },
      }
    );

    totales.resumenFinanciero.porcentajeVentaTotal =
      totales.resumenFinanciero.totalEsperado > 0
        ? redondear2(
            (totales.resumenFinanciero.ventasReportadas / totales.resumenFinanciero.totalEsperado) *
              100
          )
        : null;

    return {
      periodo: { desde: toDateOnly(desde), hasta: toDateOnly(hasta) },
      sedes: sedesVentas,
      totales,
    };
  }

  async obtenerCuadreEfectivo(user: AuthUser, query: VentasAdminQuery): Promise<CuadreEfectivoResponse> {
    const sedeIdFiltro = resolveSedeIdFilter(user, query.sedeId);
    const { desde, hasta } = this.resolverPeriodo(query);

    const sedes = await this.obtenerSedes(user, sedeIdFiltro);
    const sedeIds = sedes.map((s) => s.id);

    const [ingresos, ninosPorSede] = await Promise.all([
      this.obtenerIngresos(sedeIds, desde, hasta),
      this.contarNinosPorSede(sedeIds),
    ]);

    const sedesCuadre = sedes.map((sede) =>
      this.construirCuadreEfectivoSede(
        sede.id,
        sede.nombre,
        ninosPorSede.get(sede.id) ?? 0,
        ingresos
      )
    );

    const totalesBase = sedesCuadre.reduce(
      (acc, sede) => ({
        ventaAcumuladaEsperada: redondear2(acc.ventaAcumuladaEsperada + sede.ventaAcumuladaEsperada),
        ventasEstimadas: combinarVentasPorMetodo(acc.ventasEstimadas, sede.ventasEstimadas),
        ventasReportadas: combinarVentasPorMetodo(acc.ventasReportadas, sede.ventasReportadas),
        ventasConciliadas: combinarVentasPorMetodo(acc.ventasConciliadas, sede.ventasConciliadas),
      }),
      {
        ventaAcumuladaEsperada: 0,
        ventasEstimadas: crearVentasPorMetodoVacio(),
        ventasReportadas: crearVentasPorMetodoVacio(),
        ventasConciliadas: crearVentasPorMetodoVacio(),
      }
    );

    const totales = {
      ...totalesBase,
      diferenciaEstimadoVsReportado: restarVentasPorMetodo(
        totalesBase.ventasEstimadas,
        totalesBase.ventasReportadas
      ),
      ratioReportadoSobreEstimado: ratioReportadoSobreEstimado(
        totalesBase.ventasReportadas,
        totalesBase.ventasEstimadas
      ),
      diferenciaReportadoVsConciliado: restarVentasPorMetodo(
        totalesBase.ventasReportadas,
        totalesBase.ventasConciliadas
      ),
    };

    return {
      periodo: { desde: toDateOnly(desde), hasta: toDateOnly(hasta) },
      sedes: sedesCuadre,
      totales,
    };
  }

  async obtenerUtilidadEstimada(
    user: AuthUser,
    query: VentasAdminQuery
  ): Promise<UtilidadEstimadaResponse> {
    const sedeIdFiltro = resolveSedeIdFilter(user, query.sedeId);
    const { desde, hasta } = this.resolverPeriodo(query);

    const sedes = await this.obtenerSedes(user, sedeIdFiltro);
    const sedeIds = sedes.map((s) => s.id);

    const [ingresos, egresos, ninosPorSede] = await Promise.all([
      this.obtenerIngresos(sedeIds, desde, hasta),
      this.obtenerEgresosUtilidad(sedeIds, desde, hasta),
      this.contarNinosPorSede(sedeIds),
    ]);

    const sedesUtilidad = sedes.map((sede) =>
      this.construirUtilidadSede(
        sede.id,
        sede.nombre,
        ninosPorSede.get(sede.id) ?? 0,
        ingresos,
        egresos
      )
    );

    const totales = sedesUtilidad.reduce(
      (acc, sede) => ({
        ventasEsperadas: redondear2(acc.ventasEsperadas + sede.ventasEsperadas),
        ventasReportadas: redondear2(acc.ventasReportadas + sede.ventasReportadas),
        gastos: combinarGastosUtilidad(acc.gastos, sede.gastos),
        utilidadConVentaEsperada: redondear2(
          acc.utilidadConVentaEsperada + sede.utilidadConVentaEsperada
        ),
        utilidadConVentaReportada: redondear2(
          acc.utilidadConVentaReportada + sede.utilidadConVentaReportada
        ),
      }),
      {
        ventasEsperadas: 0,
        ventasReportadas: 0,
        gastos: crearGastosUtilidadVacio(),
        utilidadConVentaEsperada: 0,
        utilidadConVentaReportada: 0,
      }
    );

    return {
      periodo: { desde: toDateOnly(desde), hasta: toDateOnly(hasta) },
      sedes: sedesUtilidad,
      totales,
    };
  }
}
