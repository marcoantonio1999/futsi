/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  MovimientoAlumno,
  RegistroFinanciero,
  FilaIngresoUnificado,
  Jugador,
} from '../types';

function folioMovimiento(m: MovimientoAlumno): string | undefined {
  return m.notaUnificadaFolio || m.recibo || undefined;
}

function folioRegistro(r: RegistroFinanciero): string | undefined {
  return r.notaUnificadaFolio || r.recibo || undefined;
}

export function construirLibroIngresosUnificado(
  movimientos: MovimientoAlumno[],
  registrosNomina: RegistroFinanciero[],
  jugadores: Jugador[]
): FilaIngresoUnificado[] {
  const nombres = new Map(jugadores.map((j) => [j.id, j.nombre]));

  const filasAlumno: FilaIngresoUnificado[] = movimientos.map((m) => ({
    id: `alum-${m.id}`,
    origen: 'alumno',
    fecha: m.fecha,
    clave: m.tipo === 'pago' ? 'ACA' : undefined,
    concepto: m.concepto,
    nombre: nombres.get(m.jugadorId) || 'Alumno',
    monto: m.monto,
    esDescuento: m.tipo === 'descuento',
    responsable: m.responsable || m.registradoPor,
    metodoPago: m.metodoPago,
    registradoPor: m.registradoPor,
    folio: folioMovimiento(m),
    creadoEn: m.creadoEn,
  }));

  const filasOperativo: FilaIngresoUnificado[] = registrosNomina.map((r) => ({
    id: `op-${r.id}`,
    origen: 'operativo',
    fecha: r.fecha,
    clave: r.clave,
    concepto: r.concepto,
    nombre: r.nombre,
    monto: r.monto,
    esDescuento: false,
    responsable: r.responsable || r.registradoPor,
    metodoPago: r.metodoPago,
    registradoPor: r.registradoPor,
    folio: folioRegistro(r),
    creadoEn: r.creadoEn,
  }));

  return [...filasAlumno, ...filasOperativo].sort((a, b) => {
    const cmp = b.fecha.localeCompare(a.fecha);
    if (cmp !== 0) return cmp;
    const ca = a.creadoEn || '';
    const cb = b.creadoEn || '';
    if (ca && cb) {
      const cmpHora = cb.localeCompare(ca);
      if (cmpHora !== 0) return cmpHora;
    }
    return a.origen.localeCompare(b.origen);
  });
}

export function totalLibroIngresos(filas: FilaIngresoUnificado[]): number {
  return filas.reduce((sum, f) => sum + (f.esDescuento ? -f.monto : f.monto), 0);
}
