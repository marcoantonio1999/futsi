/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Sede,
  Grupo,
  RegistroFinanciero,
  MovimientoAlumno,
  CeldaResultadoOperativo,
  FilaEstadoResultadosOperativo,
  EstadoResultadosOperativoInforme,
  LineaDesgloseEstadoResultados,
  DesgloseEstadoResultadosSede,
} from '../types';
import { CLAVES_EGRESO_CORPORATIVO_IDS } from '../constants/pagos';
import {
  construirPlantillaEstadoResultados,
  DefinicionLineaEstadoResultados,
} from '../constants/estadoResultados';

const CLAVES_FIJAS = new Set(['INS', 'CAN']);
const CLAVES_NO_RECURRENTES = new Set(['MEJ']);
const CLAVES_CORPORATIVAS = new Set<string>(CLAVES_EGRESO_CORPORATIVO_IDS);

export function listarMesesEntre(mesDesde: string, mesHasta: string): string[] {
  const [y1, m1] = mesDesde.split('-').map(Number);
  const [y2, m2] = mesHasta.split('-').map(Number);
  const meses: string[] = [];
  let year = y1;
  let month = m1;
  while (year < y2 || (year === y2 && month <= m2)) {
    meses.push(`${year}-${String(month).padStart(2, '0')}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return meses;
}

/** Últimos N meses terminando en mesHasta (inclusive). */
export function ultimosMeses(mesHasta: string, cantidad: number): { mesDesde: string; meses: string[] } {
  const n = Math.max(1, Math.min(cantidad, 24));
  let [year, month] = mesHasta.split('-').map(Number);
  const meses: string[] = [];
  for (let i = 0; i < n; i++) {
    meses.unshift(`${year}-${String(month).padStart(2, '0')}`);
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
  }
  return { mesDesde: meses[0], meses };
}

function celdaVacia(): CeldaResultadoOperativo {
  return { ingresos: 0, egresos: 0, resultado: 0 };
}

function calcularCeldaSedeMes(
  sedeId: string,
  mes: string,
  ingresos: RegistroFinanciero[],
  egresosOperativos: RegistroFinanciero[],
  movimientos: MovimientoAlumno[],
  grupoSede: Map<string, string>
): CeldaResultadoOperativo {
  let ingresosTotal = 0;
  for (const r of ingresos) {
    if (r.sedeId === sedeId && r.fecha.startsWith(mes)) ingresosTotal += r.monto;
  }
  for (const m of movimientos) {
    if (m.tipo !== 'pago' || !m.fecha.startsWith(mes)) continue;
    if (grupoSede.get(m.grupoId) === sedeId) ingresosTotal += m.monto;
  }

  let egresosTotal = 0;
  for (const r of egresosOperativos) {
    if (r.sedeId === sedeId && r.fecha.startsWith(mes)) egresosTotal += r.monto;
  }

  return {
    ingresos: ingresosTotal,
    egresos: egresosTotal,
    resultado: ingresosTotal - egresosTotal,
  };
}

function sumarCeldas(a: CeldaResultadoOperativo, b: CeldaResultadoOperativo): CeldaResultadoOperativo {
  return {
    ingresos: a.ingresos + b.ingresos,
    egresos: a.egresos + b.egresos,
    resultado: a.resultado + b.resultado,
  };
}

function sumarClavesMapa(mapa: Map<string, number>, claves: readonly string[]): number {
  return claves.reduce((sum, c) => sum + (mapa.get(c) || 0), 0);
}

function mapaIngresosMes(
  sedeId: string,
  mes: string,
  ingresos: RegistroFinanciero[],
  movimientos: MovimientoAlumno[],
  grupoSede: Map<string, string>
): Map<string, number> {
  const mapa = new Map<string, number>();
  for (const r of ingresos) {
    if (r.sedeId !== sedeId || !r.fecha.startsWith(mes)) continue;
    const clave = r.clave || 'OTR';
    mapa.set(clave, (mapa.get(clave) || 0) + r.monto);
  }
  for (const m of movimientos) {
    if (m.tipo !== 'pago' || !m.fecha.startsWith(mes)) continue;
    if (grupoSede.get(m.grupoId) !== sedeId) continue;
    mapa.set('ACA', (mapa.get('ACA') || 0) + m.monto);
  }
  return mapa;
}

function mapaEgresosMes(
  sedeId: string,
  mes: string,
  registros: RegistroFinanciero[],
  bucket: 'operativo' | 'fijo' | 'corporativo' | 'no_recurrente'
): Map<string, number> {
  const mapa = new Map<string, number>();
  for (const r of registros) {
    if (r.sedeId !== sedeId || !r.fecha.startsWith(mes)) continue;
    const clave = r.clave || 'OTR';
    const esCorp = r.seccion === 'gasto_corporativo' || CLAVES_CORPORATIVAS.has(clave);
    if (bucket === 'corporativo' && !esCorp) continue;
    if (bucket !== 'corporativo' && esCorp) continue;
    if (bucket === 'fijo' && !CLAVES_FIJAS.has(clave)) continue;
    if (bucket === 'no_recurrente' && !CLAVES_NO_RECURRENTES.has(clave)) continue;
    if (bucket === 'operativo' && (CLAVES_FIJAS.has(clave) || CLAVES_NO_RECURRENTES.has(clave))) {
      continue;
    }
    mapa.set(clave, (mapa.get(clave) || 0) + r.monto);
  }
  return mapa;
}

function valorDetalleLinea(
  def: DefinicionLineaEstadoResultados,
  mapaIng: Map<string, number>,
  mapaOp: Map<string, number>,
  mapaFij: Map<string, number>,
  mapaCorp: Map<string, number>,
  mapaNr: Map<string, number>
): number {
  if (def.clavesIngreso?.length) return sumarClavesMapa(mapaIng, def.clavesIngreso);
  if (def.clavesEgresoOperativo?.length) return sumarClavesMapa(mapaOp, def.clavesEgresoOperativo);
  if (def.clavesEgresoFijos?.length) return sumarClavesMapa(mapaFij, def.clavesEgresoFijos);
  if (def.clavesEgresoCorporativo?.length) return sumarClavesMapa(mapaCorp, def.clavesEgresoCorporativo);
  if (def.clavesEgresoNoRecurrentes?.length) {
    return sumarClavesMapa(mapaNr, def.clavesEgresoNoRecurrentes);
  }
  return 0;
}

function evaluarFormula(
  formula: DefinicionLineaEstadoResultados['formula'],
  v: Record<string, number>
): number {
  const ing = v.ingresos_totales || 0;
  const op = v.gastos_operativos || 0;
  const fij = v.gastos_fijos || 0;
  const corp = v.gastos_corporativos || 0;
  const nr = v.gastos_no_recurrentes || 0;
  switch (formula) {
    case 'ingresos_totales':
      return ing;
    case 'gastos_operativos':
      return op;
    case 'utilidad_operativa':
      return ing - op;
    case 'gastos_fijos':
      return fij;
    case 'utilidad_antes_corporativo':
      return ing - op - fij;
    case 'gastos_corporativos':
      return corp;
    case 'utilidad_bruta':
      return ing - op - fij - corp;
    case 'gastos_no_recurrentes':
      return nr;
    case 'total_gastos':
      return op + fij + corp + nr;
    case 'utilidad_neta':
      return ing - op - fij - corp - nr;
    default:
      return 0;
  }
}

function totalesMesDesglose(
  plantilla: DefinicionLineaEstadoResultados[],
  mapaIng: Map<string, number>,
  mapaOp: Map<string, number>,
  mapaFij: Map<string, number>,
  mapaCorp: Map<string, number>,
  mapaNr: Map<string, number>
): Record<string, number> {
  const t = {
    ingresos_totales: 0,
    gastos_operativos: 0,
    gastos_fijos: 0,
    gastos_corporativos: 0,
    gastos_no_recurrentes: 0,
  };
  for (const d of plantilla) {
    if (d.tipo !== 'detalle') continue;
    if (d.clavesIngreso) t.ingresos_totales += valorDetalleLinea(d, mapaIng, mapaOp, mapaFij, mapaCorp, mapaNr);
    if (d.clavesEgresoOperativo) {
      t.gastos_operativos += valorDetalleLinea(d, mapaIng, mapaOp, mapaFij, mapaCorp, mapaNr);
    }
    if (d.clavesEgresoFijos) t.gastos_fijos += valorDetalleLinea(d, mapaIng, mapaOp, mapaFij, mapaCorp, mapaNr);
    if (d.clavesEgresoCorporativo) {
      t.gastos_corporativos += valorDetalleLinea(d, mapaIng, mapaOp, mapaFij, mapaCorp, mapaNr);
    }
    if (d.clavesEgresoNoRecurrentes?.length) {
      t.gastos_no_recurrentes += valorDetalleLinea(d, mapaIng, mapaOp, mapaFij, mapaCorp, mapaNr);
    }
  }
  return t;
}

function calcularDesgloseSede(
  sede: Sede,
  meses: string[],
  ingresos: RegistroFinanciero[],
  egresosGasto: RegistroFinanciero[],
  egresosCorporativos: RegistroFinanciero[],
  movimientos: MovimientoAlumno[],
  grupoSede: Map<string, string>
): DesgloseEstadoResultadosSede {
  const sedeNombre = sede.nombre.replace(/^Sede\s+/i, '').replace(/^Real Betis\s+/i, '');
  const plantilla = construirPlantillaEstadoResultados(sede.nombre);
  const todosEgresos = [...egresosGasto, ...egresosCorporativos];

  const lineas: LineaDesgloseEstadoResultados[] = [];

  for (const def of plantilla) {
    if (def.tipo === 'seccion') {
      lineas.push({ id: def.id, label: def.label, tipo: 'seccion', porMes: {}, acumulado: 0 });
      continue;
    }

    const porMes: Record<string, number> = {};

    for (const mes of meses) {
      const mapaIng = mapaIngresosMes(sede.id, mes, ingresos, movimientos, grupoSede);
      const mapaOp = mapaEgresosMes(sede.id, mes, todosEgresos, 'operativo');
      const mapaFij = mapaEgresosMes(sede.id, mes, todosEgresos, 'fijo');
      const mapaCorp = mapaEgresosMes(sede.id, mes, todosEgresos, 'corporativo');
      const mapaNr = mapaEgresosMes(sede.id, mes, todosEgresos, 'no_recurrente');
      const totales = totalesMesDesglose(plantilla, mapaIng, mapaOp, mapaFij, mapaCorp, mapaNr);

      if (def.formula) {
        porMes[mes] = evaluarFormula(def.formula, totales);
      } else if (def.tipo === 'porcentaje') {
        porMes[mes] = totales.ingresos_totales > 0 ? 1 : 0;
      } else {
        porMes[mes] = valorDetalleLinea(def, mapaIng, mapaOp, mapaFij, mapaCorp, mapaNr);
      }
    }

    const acumulado =
      def.tipo === 'porcentaje'
        ? meses.some((mes) => (porMes[mes] || 0) > 0)
          ? 1
          : 0
        : meses.reduce((s, mes) => s + (porMes[mes] || 0), 0);

    lineas.push({
      id: def.id,
      label: def.label,
      tipo: def.tipo,
      porMes,
      acumulado,
    });
  }

  return { sedeId: sede.id, sedeNombre, lineas };
}

export function calcularEstadoResultadosOperativo(params: {
  mesDesde: string;
  mesHasta: string;
  sedes: Sede[];
  grupos: Grupo[];
  ingresos: RegistroFinanciero[];
  egresosOperativos: RegistroFinanciero[];
  egresosCorporativos: RegistroFinanciero[];
  movimientos: MovimientoAlumno[];
}): EstadoResultadosOperativoInforme {
  const meses = listarMesesEntre(params.mesDesde, params.mesHasta);
  const grupoSede = new Map(params.grupos.map((g) => [g.id, g.sedeId]));

  const todosEgresosResumen = [...params.egresosOperativos, ...params.egresosCorporativos];

  const filas: FilaEstadoResultadosOperativo[] = params.sedes.map((sede) => {
    const porMes: Record<string, CeldaResultadoOperativo> = {};
    for (const mes of meses) {
      porMes[mes] = calcularCeldaSedeMes(
        sede.id,
        mes,
        params.ingresos,
        todosEgresosResumen,
        params.movimientos,
        grupoSede
      );
    }
    return {
      sedeId: sede.id,
      sedeNombre: sede.nombre.replace(/^Sede\s+/i, '').replace(/^Real Betis\s+/i, ''),
      porMes,
    };
  });

  const totalesPorMes: Record<string, CeldaResultadoOperativo> = {};
  for (const mes of meses) {
    totalesPorMes[mes] = filas.reduce(
      (acc, fila) => sumarCeldas(acc, fila.porMes[mes] || celdaVacia()),
      celdaVacia()
    );
  }

  const desglose = params.sedes.map((sede) =>
    calcularDesgloseSede(
      sede,
      meses,
      params.ingresos,
      params.egresosOperativos,
      params.egresosCorporativos,
      params.movimientos,
      grupoSede
    )
  );

  return {
    mesDesde: params.mesDesde,
    mesHasta: params.mesHasta,
    meses,
    filas,
    totales: {
      sedeId: 'total',
      sedeNombre: 'Total filial',
      porMes: totalesPorMes,
    },
    desglose,
  };
}

/** Sentinela para la opción "Todas las sedes" en el desglose por meses. */
export const TODAS_SEDES_ID = '__todas__';

/**
 * Suma el desglose de todas las sedes en un único desglose consolidado,
 * conservando la estructura de líneas (secciones, detalles, subtotales).
 * Las líneas de porcentaje se tratan como bandera (1 si alguna sede aporta).
 */
export function agregarDesgloseTodasSedes(
  informe: EstadoResultadosOperativoInforme
): DesgloseEstadoResultadosSede {
  const sedes = informe.desglose;
  const base = sedes[0];
  if (!base) {
    return { sedeId: TODAS_SEDES_ID, sedeNombre: 'Todas las sedes', lineas: [] };
  }

  const lineas: LineaDesgloseEstadoResultados[] = base.lineas.map((linea) => {
    if (linea.tipo === 'seccion') {
      return { id: linea.id, label: linea.label, tipo: 'seccion', porMes: {}, acumulado: 0 };
    }

    const porMes: Record<string, number> = {};
    for (const mes of informe.meses) {
      if (linea.tipo === 'porcentaje') {
        porMes[mes] = sedes.some((s) => {
          const l = s.lineas.find((x) => x.id === linea.id);
          return (l?.porMes[mes] || 0) > 0;
        })
          ? 1
          : 0;
      } else {
        porMes[mes] = sedes.reduce((sum, s) => {
          const l = s.lineas.find((x) => x.id === linea.id);
          return sum + (l?.porMes[mes] || 0);
        }, 0);
      }
    }

    const acumulado =
      linea.tipo === 'porcentaje'
        ? informe.meses.some((mes) => (porMes[mes] || 0) > 0)
          ? 1
          : 0
        : sedes.reduce((sum, s) => {
            const l = s.lineas.find((x) => x.id === linea.id);
            return sum + (l?.acumulado || 0);
          }, 0);

    return { id: linea.id, label: linea.label, tipo: linea.tipo, porMes, acumulado };
  });

  return { sedeId: TODAS_SEDES_ID, sedeNombre: 'Todas las sedes', lineas };
}

export function formatMesColumna(mes: string): string {
  const [y, m] = mes.split('-');
  const abrev = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  return `${abrev[Number(m) - 1] || m} ${y?.slice(2) || ''}`.trim();
}
