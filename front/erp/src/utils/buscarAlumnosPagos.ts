/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Grupo, MovimientoAlumno } from '../types';
import type { DeudaCobro } from '../api/deudaCobroMappers';
import type { NotaPago } from '../api/notasPagoMappers';
import { esNotaEgresoComprobante } from '../api/notasPagoMappers';
import { getConceptosPorTipo, getLocalTodayISO } from '../constants/pagos';
import { MovimientoFormValues } from '../schemas/movimientoSchema';
import { consolidarFilasPorNotaUnificada } from './historialPagosDisplay';

export interface AlumnoSugerenciaPagos {
  jugadorId: string;
  nombre: string;
  grupoId: string;
  grupoNombre: string;
  sedeId: string;
  estatusPago?: string;
  /** True si es jugador de clase muestra (prueba). */
  esPrueba?: boolean;
  /** false = dado de baja / inactivo (sigue buscable en Pagos). */
  activo?: boolean;
  /** Liga Local perdonada (no se cobra). */
  ligaLocalPerdonada?: boolean;
}

export interface SeleccionAlumnoPagos extends AlumnoSugerenciaPagos {
  key: number;
  ultimoPago: MovimientoAlumno | null;
  historialPagos: MovimientoAlumno[];
  /** Todos los movimientos del alumno (pagos y descuentos) para resumen financiero. */
  movimientosAlumno: MovimientoAlumno[];
  /** Deudas GrupoCobro abiertas (uniformes, inscripción, etc.). */
  deudasGrupoAbierta?: DeudaCobro[];
}

export function construirCatalogoAlumnos(
  jugadores: {
    id: string;
    nombre: string;
    grupoId: string;
    estatusPago?: string;
    esPrueba?: boolean;
    activo?: boolean;
    ligaLocalPerdonada?: boolean;
  }[],
  grupos: Grupo[]
): AlumnoSugerenciaPagos[] {
  const grupoMap = new Map(grupos.map((g) => [g.id, g]));
  const items: AlumnoSugerenciaPagos[] = [];
  for (const j of jugadores) {
    const grupo = grupoMap.get(j.grupoId);
    if (!grupo) continue;
    items.push({
      jugadorId: j.id,
      nombre: j.nombre,
      grupoId: j.grupoId,
      grupoNombre: grupo.activo === false ? `${grupo.nombre} (inactivo)` : grupo.nombre,
      sedeId: grupo.sedeId,
      estatusPago: j.estatusPago,
      esPrueba: j.esPrueba === true,
      activo: j.activo !== false,
      ligaLocalPerdonada: j.ligaLocalPerdonada === true,
    });
  }
  // Activos primero; inactivos al final (siguen buscables).
  return items.sort((a, b) => {
    const aIn = a.activo === false ? 1 : 0;
    const bIn = b.activo === false ? 1 : 0;
    if (aIn !== bIn) return aIn - bIn;
    return a.nombre.localeCompare(b.nombre, 'es');
  });
}

/** Coincidencia por nombre completo, nombre o apellido (tokens). */
export function filtrarAlumnosPorTexto(
  alumnos: AlumnoSugerenciaPagos[],
  query: string,
  limite = 12
): AlumnoSugerenciaPagos[] {
  const q = query.trim().toLowerCase();
  if (q.length < 1) return [];

  const tokens = q.split(/\s+/).filter(Boolean);
  return alumnos
    .filter((a) => {
      const haystack = `${a.nombre} ${a.grupoNombre}`.toLowerCase();
      return tokens.every((t) => haystack.includes(t));
    })
    .slice(0, limite);
}

export function historialPagosDeMovimientos(movs: MovimientoAlumno[]): MovimientoAlumno[] {
  return movs
    .filter((m) => m.tipo === 'pago')
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creadoEn.localeCompare(a.creadoEn));
}

/** Añade folio/id de nota a movimientos cuando el listado no los trae embebidos.
 * Solo notas de pago (nunca egresos NE-/NEU-).
 */
export function enriquecerMovimientosAcademiaConNotas(
  movs: MovimientoAlumno[],
  notas: NotaPago[]
): MovimientoAlumno[] {
  if (!notas.length) return movs.map(limpiarNotaEgresoEnMovimiento);
  const porMovimiento = new Map<string, NotaPago>();
  for (const n of notas) {
    if (!n.movimientoId) continue;
    if (esNotaEgresoComprobante(n)) continue;
    porMovimiento.set(n.movimientoId, n);
  }
  return movs.map((m) => {
    const limpio = limpiarNotaEgresoEnMovimiento(m);
    const nota = porMovimiento.get(limpio.id);
    if (!nota) return limpio;
    const abono = nota.numeroAbono != null && nota.numeroAbono > 0 ? nota.numeroAbono : null;
    const conceptoBase = limpio.concepto.trim();
    const conceptoConAbono =
      abono != null && !/\babono\s+\d+/i.test(conceptoBase)
        ? `${conceptoBase} · Abono ${abono}`
        : conceptoBase;
    const descNota = Math.max(0, Number(nota.montoDescuento) || 0);
    return {
      ...limpio,
      concepto: conceptoConAbono,
      recibo: nota.notaUnificada?.folio || nota.folio || limpio.recibo,
      notaPagoId: nota.id || limpio.notaPagoId,
      notaUnificadaId: nota.notaUnificada?.id ?? limpio.notaUnificadaId,
      notaUnificadaFolio: nota.notaUnificada?.folio ?? limpio.notaUnificadaFolio,
      metodoPago: limpio.metodoPago || nota.metodoPago,
      montoDescuento:
        Math.max(Number(limpio.montoDescuento) || 0, descNota) || limpio.montoDescuento,
      motivoDescuento: limpio.motivoDescuento,
    };
  });
}

function limpiarNotaEgresoEnMovimiento(m: MovimientoAlumno): MovimientoAlumno {
  if (
    !esNotaEgresoComprobante({
      folio: m.recibo,
      notaUnificadaFolio: m.notaUnificadaFolio,
    })
  ) {
    return m;
  }
  return {
    ...m,
    recibo: undefined,
    notaPagoId: undefined,
    notaUnificadaId: undefined,
    notaUnificadaFolio: undefined,
  };
}

/** Filas del historial de academia (monto = lo que pagó el cliente).
 * Una fila por movimiento; cobros con NPU se consolidan en una sola fila.
 * El descuento sale del pago embebido (no se replica el mismo bono en cada concepto).
 */
export function filasHistorialPagosAcademia(
  historial: MovimientoAlumno[],
  _opts?: {
    /** @deprecated Preferir montoDescuento embebido en cada movimiento. */
    descuentosPorFecha?: Map<string, { tipo: string; monto: number }>;
  }
) {
  const filas = historial.map((p) => {
    const limpio = limpiarNotaEgresoEnMovimiento(p);
    const descEmbebido = Math.max(0, Number(limpio.montoDescuento) || 0);
    const descuento =
      descEmbebido > 0.009
        ? {
            tipo: (limpio.motivoDescuento || 'Descuento').trim() || 'Descuento',
            monto: descEmbebido,
          }
        : undefined;
    return {
      id: limpio.id,
      monto: limpio.monto,
      fecha: limpio.fecha,
      hora: limpio.creadoEn,
      creadoEn: limpio.creadoEn,
      metodoPago: limpio.metodoPago,
      concepto: limpio.concepto,
      recibo: limpio.notaUnificadaFolio || limpio.recibo,
      notaPagoId: limpio.notaPagoId,
      notaUnificadaId: limpio.notaUnificadaId,
      notaUnificadaFolio: limpio.notaUnificadaFolio,
      descuento,
      cancelable: limpio.monto > 0,
      pagoIds: [limpio.id],
      montoBruto:
        descEmbebido > 0.009
          ? Math.round((limpio.monto + descEmbebido) * 100) / 100
          : undefined,
    };
  });
  return consolidarFilasPorNotaUnificada(filas, {
    etiquetaMultiple: (n) => `Pago (${n} conceptos)`,
  });
}

export function formDesdeUltimoPago(
  ultimo: MovimientoAlumno,
  ctx: {
    sedeId: string;
    grupoId: string;
    jugadorId: string;
    responsableDefault: string;
  }
): MovimientoFormValues {
  const conceptos = getConceptosPorTipo(ultimo.tipo);
  const preset =
    conceptos.find((c) => c.id === ultimo.concepto) ||
    conceptos.find((c) => c.label.toLowerCase() === ultimo.concepto.toLowerCase()) ||
    conceptos.find((c) => ultimo.concepto.toLowerCase().includes(c.label.toLowerCase()));

  return {
    sedeId: ctx.sedeId,
    grupoId: ctx.grupoId,
    jugadorId: ctx.jugadorId,
    tipo: ultimo.tipo,
    concepto: ultimo.concepto,
    monto: ultimo.monto,
    fecha: getLocalTodayISO(),
    notas: '',
    conceptoPresetId: preset?.id ?? '',
    responsable: ultimo.responsable?.trim() || ctx.responsableDefault,
    metodoPago: ultimo.metodoPago || 'EFECTIVO',
  };
}
