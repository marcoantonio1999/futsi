import db from '../config/database.js';
import {
  calcularAdeudosAlumno,
  isoMes,
  mesDesdeCobrableAlta,
  normalizarConceptoPagoTexto,
  type ConceptoPagoAdeudo,
  type MovimientoAdeudo,
  type ResumenAdeudosCalculado,
} from '../utils/adeudos-alumno.js';
import { obtenerTarifaMensualSede } from '../utils/tarifa-mensual-sede.js';
import {
  cargarTemporadaAcademiaActiva,
  resolverRangoMesesAcademia,
  topeAnticiposAcademia,
} from '../utils/temporada-academia-rango.js';
import { isoLocalCdmx } from '../utils/zona-horaria.js';
import {
  aplicarAjusteMesHasta,
  resolverAjusteBajaPorAlumnos,
} from './ajuste-baja-adeudo.service.js';

function conceptoPagoDesdeMovimiento(
  conceptoVinculado: string | undefined,
  tipo: string
): ConceptoPagoAdeudo | null {
  if (conceptoVinculado?.trim()) return normalizarConceptoPagoTexto(conceptoVinculado);
  if (tipo === 'mensualidad') return 'MENSUALIDAD';
  if (tipo === 'inscripcion') return 'INSCRIPCION';
  return null;
}

/**
 * Carga los movimientos relevantes para el adeudo de un alumno:
 * movimientos financieros + pagos operativos legacy (sin duplicar los que
 * tienen su espejo en MovimientoFinanciero). Fuente única para el cálculo.
 *
 * El descuento embebido en un cobro (`Pago.montoDescuento` con efectivo > 0)
 * se suma a la bolsa de pagos solo si el concepto es mensualidad (o tiene mes).
 *
 * Descuento solo (`monto` 0 + `montoDescuento` > 0) se carga como tipo descuento
 * (el movimiento DESCUENTO ya lo cubre; aquí refuerza legacy / mesAplicado).
 *
 * `mesAplicado` dirige el crédito a ese mes. Sin mes, la mensualidad
 * (incluye «Abono», «Anticipo» y «Otro concepto de pago») entra a la cascada.
 * Uniforme, inscripción, liga y otros conceptos no reducen el adeudo mensual.
 * Si el texto nombra un mes («Abono Octubre 2026») y no hay mesAplicado, el
 * cálculo lo dirige a ese mes.
 */
export async function cargarMovimientosAdeudoAlumno(alumnoId: string): Promise<MovimientoAdeudo[]> {
  const [movimientosDb, pagosLegacy, pagosConDescuentoEmbebido] = await Promise.all([
    db.movimientoFinanciero.findMany({
      where: { jugadorId: alumnoId },
      select: {
        fecha: true,
        tipo: true,
        monto: true,
        concepto: true,
        pagoVinculado: {
          select: { mesAplicado: true, montoDescuento: true, monto: true, concepto: true },
        },
      },
    }),
    // Solo pagos operativos sin movimiento espejo (movimientoId null) para no
    // contar dos veces los pagos registrados vía /movimientos.
    db.pago.findMany({
      where: { alumnoId, descuentoAplicado: false, movimientoId: null },
      select: { fechaPago: true, monto: true, concepto: true, mesAplicado: true },
    }),
    // Bono/descuento embebido (con o sin efectivo).
    db.pago.findMany({
      where: {
        alumnoId,
        montoDescuento: { gt: 0 },
      },
      select: { fechaPago: true, monto: true, montoDescuento: true, mesAplicado: true, movimientoId: true, concepto: true },
    }),
  ]);

  const movimientos: MovimientoAdeudo[] = [];
  const descuentoCubiertoPorMovimiento = new Set<string>();

  for (const m of movimientosDb) {
    const fecha = isoLocalCdmx(m.fecha).slice(0, 10);
    const mesAplicado = m.pagoVinculado?.mesAplicado ?? null;
    const tipo = m.tipo.toLowerCase();
    const conceptoPago = conceptoPagoDesdeMovimiento(m.pagoVinculado?.concepto, tipo);
    movimientos.push({
      fecha,
      tipo,
      monto: Number(m.monto),
      ...(mesAplicado ? { mesAplicado } : {}),
      ...(conceptoPago ? { conceptoPago } : {}),
      conceptoTexto: m.concepto,
    });
    if (tipo === 'descuento' && m.pagoVinculado) {
      descuentoCubiertoPorMovimiento.add(
        `${fecha}|${Number(m.pagoVinculado.montoDescuento) || Number(m.monto)}|${mesAplicado ?? ''}`
      );
    }
  }

  for (const p of pagosLegacy) {
    const fecha = isoLocalCdmx(p.fechaPago).slice(0, 10);
    const tipo =
      p.concepto === 'MENSUALIDAD'
        ? 'mensualidad'
        : p.concepto === 'INSCRIPCION'
          ? 'inscripcion'
          : 'pago';
    movimientos.push({
      fecha,
      tipo,
      monto: Number(p.monto),
      ...(p.mesAplicado ? { mesAplicado: p.mesAplicado } : {}),
      conceptoPago: normalizarConceptoPagoTexto(p.concepto),
    });
  }

  for (const p of pagosConDescuentoEmbebido) {
    const fecha = isoLocalCdmx(p.fechaPago).slice(0, 10);
    const credito = Number(p.montoDescuento);
    if (!(credito > 0)) continue;
    const mesAplicado = p.mesAplicado ?? null;
    const claveDesc = `${fecha}|${credito}|${mesAplicado ?? ''}`;

    // Efectivo + bono: el neto ya está en MovimientoFinanciero; el bono suma como pago.
    if (Number(p.monto) > 0) {
      movimientos.push({
        fecha,
        tipo: 'pago',
        monto: credito,
        ...(mesAplicado ? { mesAplicado } : {}),
        conceptoPago: normalizarConceptoPagoTexto(p.concepto),
      });
      continue;
    }

    // Solo-descuento: si ya hay movimiento DESCUENTO, no duplicar.
    if (p.movimientoId && descuentoCubiertoPorMovimiento.has(claveDesc)) continue;
    if (descuentoCubiertoPorMovimiento.has(claveDesc)) continue;

    movimientos.push({
      fecha,
      tipo: 'descuento',
      monto: credito,
      ...(mesAplicado ? { mesAplicado } : {}),
    });
  }

  return movimientos;
}

function movimientosAdeudoDesdeFilas(
  movimientosDb: Array<{
    fecha: Date;
    tipo: string;
    monto: unknown;
    concepto: string;
    jugadorId: string | null;
    pagoVinculado: {
      mesAplicado: string | null;
      montoDescuento: unknown;
      monto: unknown;
      concepto: string;
    } | null;
  }>,
  pagosLegacy: Array<{
    alumnoId: string;
    fechaPago: Date;
    monto: unknown;
    concepto: string;
    mesAplicado: string | null;
  }>,
  pagosConDescuentoEmbebido: Array<{
    alumnoId: string;
    fechaPago: Date;
    monto: unknown;
    montoDescuento: unknown;
    mesAplicado: string | null;
    movimientoId: string | null;
    concepto: string;
  }>
): Map<string, MovimientoAdeudo[]> {
  const porAlumno = new Map<string, MovimientoAdeudo[]>();
  const descuentoCubierto = new Map<string, Set<string>>();

  const push = (alumnoId: string, mov: MovimientoAdeudo) => {
    const arr = porAlumno.get(alumnoId) ?? [];
    arr.push(mov);
    porAlumno.set(alumnoId, arr);
  };

  for (const m of movimientosDb) {
    if (!m.jugadorId) continue;
    const fecha = isoLocalCdmx(m.fecha).slice(0, 10);
    const mesAplicado = m.pagoVinculado?.mesAplicado ?? null;
    const tipo = m.tipo.toLowerCase();
    const conceptoPago = conceptoPagoDesdeMovimiento(m.pagoVinculado?.concepto, tipo);
    push(m.jugadorId, {
      fecha,
      tipo,
      monto: Number(m.monto),
      ...(mesAplicado ? { mesAplicado } : {}),
      ...(conceptoPago ? { conceptoPago } : {}),
      conceptoTexto: m.concepto,
    });
    if (tipo === 'descuento' && m.pagoVinculado) {
      const set = descuentoCubierto.get(m.jugadorId) ?? new Set<string>();
      set.add(
        `${fecha}|${Number(m.pagoVinculado.montoDescuento) || Number(m.monto)}|${mesAplicado ?? ''}`
      );
      descuentoCubierto.set(m.jugadorId, set);
    }
  }

  for (const p of pagosLegacy) {
    const fecha = isoLocalCdmx(p.fechaPago).slice(0, 10);
    const tipo =
      p.concepto === 'MENSUALIDAD'
        ? 'mensualidad'
        : p.concepto === 'INSCRIPCION'
          ? 'inscripcion'
          : 'pago';
    push(p.alumnoId, {
      fecha,
      tipo,
      monto: Number(p.monto),
      ...(p.mesAplicado ? { mesAplicado: p.mesAplicado } : {}),
      conceptoPago: normalizarConceptoPagoTexto(p.concepto),
    });
  }

  for (const p of pagosConDescuentoEmbebido) {
    const fecha = isoLocalCdmx(p.fechaPago).slice(0, 10);
    const credito = Number(p.montoDescuento);
    if (!(credito > 0)) continue;
    const mesAplicado = p.mesAplicado ?? null;
    const claveDesc = `${fecha}|${credito}|${mesAplicado ?? ''}`;
    const cubiertos = descuentoCubierto.get(p.alumnoId) ?? new Set<string>();

    if (Number(p.monto) > 0) {
      push(p.alumnoId, {
        fecha,
        tipo: 'pago',
        monto: credito,
        ...(mesAplicado ? { mesAplicado } : {}),
        conceptoPago: normalizarConceptoPagoTexto(p.concepto),
      });
      continue;
    }

    if (p.movimientoId && cubiertos.has(claveDesc)) continue;
    if (cubiertos.has(claveDesc)) continue;

    push(p.alumnoId, {
      fecha,
      tipo: 'descuento',
      monto: credito,
      ...(mesAplicado ? { mesAplicado } : {}),
    });
  }

  return porAlumno;
}

/** Carga movimientos de adeudo para varios alumnos (misma lógica que cargarMovimientosAdeudoAlumno). */
export async function cargarMovimientosAdeudoPorAlumnos(
  alumnoIds: string[]
): Promise<Map<string, MovimientoAdeudo[]>> {
  if (alumnoIds.length === 0) return new Map();

  const [movimientosDb, pagosLegacy, pagosConDescuentoEmbebido] = await Promise.all([
    db.movimientoFinanciero.findMany({
      where: { jugadorId: { in: alumnoIds } },
      select: {
        jugadorId: true,
        fecha: true,
        tipo: true,
        monto: true,
        concepto: true,
        pagoVinculado: {
          select: { mesAplicado: true, montoDescuento: true, monto: true, concepto: true },
        },
      },
    }),
    db.pago.findMany({
      where: { alumnoId: { in: alumnoIds }, descuentoAplicado: false, movimientoId: null },
      select: { alumnoId: true, fechaPago: true, monto: true, concepto: true, mesAplicado: true },
    }),
    db.pago.findMany({
      where: { alumnoId: { in: alumnoIds }, montoDescuento: { gt: 0 } },
      select: {
        alumnoId: true,
        fechaPago: true,
        monto: true,
        montoDescuento: true,
        mesAplicado: true,
        movimientoId: true,
        concepto: true,
      },
    }),
  ]);

  return movimientosAdeudoDesdeFilas(movimientosDb, pagosLegacy, pagosConDescuentoEmbebido);
}

/** Adeudo mensual neto tras aplicar saldo a favor (anticipos). */
export function adeudoMensualNeto(resumen: Pick<ResumenAdeudosCalculado, 'totalAdeudoPendiente' | 'saldoAFavor'>): number {
  return Math.max(
    0,
    Math.round((resumen.totalAdeudoPendiente - Math.max(0, resumen.saldoAFavor ?? 0)) * 100) / 100
  );
}

/** Aplica DEUDOR / AL_CORRIENTE según resumen (respeta INACTIVO / PAUSA_AUTORIZADA). */
export async function aplicarEstatusDesdeResumenAdeudo(
  alumnoId: string,
  estatusActual: string,
  resumen: ResumenAdeudosCalculado,
  adeudoOtrosConceptos = 0
): Promise<void> {
  if (estatusActual === 'INACTIVO' || estatusActual === 'PAUSA_AUTORIZADA') return;

  const adeudoTotal =
    Math.round((adeudoMensualNeto(resumen) + Math.max(0, adeudoOtrosConceptos)) * 100) / 100;
  const nuevoEstatus = adeudoTotal > 0.009 ? 'DEUDOR' : 'AL_CORRIENTE';

  if (nuevoEstatus !== estatusActual) {
    await db.alumno.update({
      where: { id: alumnoId },
      data: { estatusPago: nuevoEstatus },
    });
  }
}

function esConceptoLigaLocalLabel(label: string | null | undefined): boolean {
  const t = (label ?? '').trim().toLowerCase();
  return t === 'liga local' || t === 'liga' || t.startsWith('liga ');
}

/** Suma pendiente de GrupoCobro academia abiertos del alumno. */
export async function pendienteGrupoCobroAcademia(
  alumnoId: string,
  opts?: { excluirLigaLocal?: boolean }
): Promise<number> {
  const grupos = await db.grupoCobro.findMany({
    where: {
      alumnoId,
      origen: 'ACADEMIA',
      estado: { in: ['PENDIENTE', 'ABIERTO'] },
    },
    select: { montoNeto: true, montoPagado: true, conceptoTexto: true, conceptoAcademia: true },
  });
  let total = 0;
  for (const g of grupos) {
    if (
      opts?.excluirLigaLocal &&
      esConceptoLigaLocalLabel(g.conceptoTexto ?? g.conceptoAcademia)
    ) {
      continue;
    }
    total += Math.max(0, Number(g.montoNeto) - Number(g.montoPagado));
  }
  return Math.round(total * 100) / 100;
}

/** Recalcula adeudos y actualiza estatusPago (uso interno tras pagos). */
export async function sincronizarEstatusAdeudoAlumno(alumnoId: string): Promise<void> {
  const alumno = await db.alumno.findUnique({
    where: { id: alumnoId },
    select: {
      id: true,
      createdAt: true,
      activo: true,
      fechaDesactivacion: true,
      estatusPago: true,
      ligaLocalPerdonada: true,
      grupo: { select: { sedeId: true, tarifaMensual: true } },
    },
  });
  if (!alumno) return;

  const tarifaMensual = await obtenerTarifaMensualSede(
    alumno.grupo.sedeId,
    Number(alumno.grupo.tarifaMensual)
  );

  const temporada = await cargarTemporadaAcademiaActiva();
  const rango = resolverRangoMesesAcademia({
    mesDesdeAlta: mesDesdeCobrableAlta(alumno.createdAt),
    mesHastaRef: isoMes(new Date()),
    temporada,
  });
  const ajustes = await resolverAjusteBajaPorAlumnos(
    [
      {
        id: alumno.id,
        activo: alumno.activo,
        fechaDesactivacion: alumno.fechaDesactivacion,
      },
    ],
    rango.mesHasta
  );
  const aplicado = aplicarAjusteMesHasta(
    rango.mesHasta,
    rango.mesDesde,
    ajustes.get(alumno.id) ?? { mesHasta: rango.mesHasta, mesesSinCargo: [] }
  );
  const { mesDesde } = rango;
  const mesHasta = aplicado.mesHasta;
  const adeudoGrupo = await pendienteGrupoCobroAcademia(alumnoId, {
    excluirLigaLocal: alumno.ligaLocalPerdonada === true,
  });

  if (!tarifaMensual || tarifaMensual <= 0) {
    // Sin tarifa: el estatus aún depende de deudas GrupoCobro (uniforme, etc.).
    if (alumno.estatusPago === 'INACTIVO' || alumno.estatusPago === 'PAUSA_AUTORIZADA') return;
    const nuevo = adeudoGrupo > 0.009 ? 'DEUDOR' : 'AL_CORRIENTE';
    if (nuevo !== alumno.estatusPago) {
      await db.alumno.update({
        where: { id: alumnoId },
        data: { estatusPago: nuevo },
      });
    }
    return;
  }

  const [movimientos, justificaciones, justificacionesPago] = await Promise.all([
    cargarMovimientosAdeudoAlumno(alumnoId),
    db.justificacionAdeudoAlumno.findMany({
      where: { alumnoId },
      include: { usuario: { select: { id: true, nombre: true, email: true, rol: true } } },
    }),
    db.justificacionPago.findMany({
      where: { alumnoId },
      select: { mes: true, monto: true },
    }),
  ]);

  const resumen = calcularAdeudosAlumno({
    movimientos,
    tarifaMensual,
    mesDesde,
    mesHasta,
    mesActual: rango.mesActual,
    mesHastaAnticipos: topeAnticiposAcademia(rango.mesActual, temporada),
    mesesSinCargo: aplicado.mesesSinCargo,
    justificaciones: justificaciones.map((j) => ({
      mes: j.mes,
      razon: j.razon,
      justificadoPor: j.usuario.nombre,
      justificadoPorId: j.usuario.id,
      justificadoPorEmail: j.usuario.email,
      justificadoPorRol: j.usuario.rol,
      justificadoEn: j.createdAt,
    })),
    descuentosJustificacionPago: justificacionesPago.map((j) => ({
      mes: j.mes,
      monto: Number(j.monto),
    })),
  });

  await aplicarEstatusDesdeResumenAdeudo(alumnoId, alumno.estatusPago, resumen, adeudoGrupo);
}

/** Adeudo mensual neto del alumno (0 si al corriente o con saldo a favor). */
export async function obtenerAdeudoMensualNetoAlumno(alumnoId: string): Promise<number> {
  const alumno = await db.alumno.findUnique({
    where: { id: alumnoId },
    select: {
      id: true,
      createdAt: true,
      activo: true,
      fechaDesactivacion: true,
      grupo: { select: { sedeId: true, tarifaMensual: true } },
    },
  });
  if (!alumno) return 0;

  const tarifaMensual = await obtenerTarifaMensualSede(
    alumno.grupo.sedeId,
    Number(alumno.grupo.tarifaMensual)
  );
  if (!tarifaMensual || tarifaMensual <= 0) return 0;

  const temporada = await cargarTemporadaAcademiaActiva();
  const rango = resolverRangoMesesAcademia({
    mesDesdeAlta: mesDesdeCobrableAlta(alumno.createdAt),
    mesHastaRef: isoMes(new Date()),
    temporada,
  });
  const ajustes = await resolverAjusteBajaPorAlumnos(
    [
      {
        id: alumno.id,
        activo: alumno.activo,
        fechaDesactivacion: alumno.fechaDesactivacion,
      },
    ],
    rango.mesHasta
  );
  const aplicado = aplicarAjusteMesHasta(
    rango.mesHasta,
    rango.mesDesde,
    ajustes.get(alumno.id) ?? { mesHasta: rango.mesHasta, mesesSinCargo: [] }
  );
  const { mesDesde } = rango;
  const mesHasta = aplicado.mesHasta;

  const [movimientos, justificaciones, justificacionesPago] = await Promise.all([
    cargarMovimientosAdeudoAlumno(alumnoId),
    db.justificacionAdeudoAlumno.findMany({ where: { alumnoId } }),
    db.justificacionPago.findMany({
      where: { alumnoId },
      select: { mes: true, monto: true },
    }),
  ]);

  const resumen = calcularAdeudosAlumno({
    movimientos,
    tarifaMensual,
    mesDesde,
    mesHasta,
    mesActual: rango.mesActual,
    mesHastaAnticipos: topeAnticiposAcademia(rango.mesActual, temporada),
    mesesSinCargo: aplicado.mesesSinCargo,
    justificaciones: justificaciones.map((j) => ({
      mes: j.mes,
      razon: j.razon,
      justificadoPor: '',
      justificadoEn: j.createdAt,
    })),
    descuentosJustificacionPago: justificacionesPago.map((j) => ({
      mes: j.mes,
      monto: Number(j.monto),
    })),
  });

  return adeudoMensualNeto(resumen);
}
