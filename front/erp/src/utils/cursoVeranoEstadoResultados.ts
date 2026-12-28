/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Sede } from '../types';
import type { CursoVerano } from '../api/cursosVeranoMappers';
import type { EstadoResultadosEsperadosCurso } from '../api/cursoVeranoExtrasMappers';
import { ApiService } from '../api';
import {
  semanasEnRango,
  semanaPorDefectoEnLista,
  semanaActualISO,
} from './semanaISO';

export const TODAS_SEDES_CV = '__todas_sedes__';
export const TODOS_CURSOS_CV = '__todos_cursos__';

export function filtrosApiCursoVerano(sedeId: string, cursoId: string) {
  return {
    sedeId: sedeId && sedeId !== TODAS_SEDES_CV ? sedeId : undefined,
    cursoVeranoId: cursoId && cursoId !== TODOS_CURSOS_CV ? cursoId : undefined,
  };
}

export async function listarCursosEnScope(
  sedeId: string,
  sedesVisibles: Sede[]
): Promise<CursoVerano[]> {
  if (sedeId === TODAS_SEDES_CV) {
    const listas = await Promise.all(
      sedesVisibles.map((s) => ApiService.listCursosVerano({ sedeId: s.id }).catch(() => []))
    );
    const porId = new Map<string, CursoVerano>();
    listas.flat().forEach((c) => porId.set(c.id, c));
    return [...porId.values()];
  }
  if (!sedeId) return [];
  return ApiService.listCursosVerano({ sedeId });
}

export function cursosFiltradosPorScope(
  cursos: CursoVerano[],
  cursoId: string
): CursoVerano[] {
  if (cursoId === TODOS_CURSOS_CV) return cursos;
  const uno = cursos.find((c) => c.id === cursoId);
  return uno ? [uno] : [];
}

export function semanasDisponiblesCursos(cursos: CursoVerano[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of cursos) {
    if (!c.fechaInicio || !c.fechaFin) continue;
    for (const s of semanasEnRango(c.fechaInicio, c.fechaFin)) {
      if (!seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    }
  }
  return out.sort();
}

export function semanasHastaEnCurso(
  semanas: string[],
  semanaHasta: string
): string[] {
  if (semanas.length === 0) return [];
  const idx = semanas.indexOf(semanaHasta);
  if (idx >= 0) return semanas.slice(0, idx + 1);
  if (semanaHasta < semanas[0]) return [];
  if (semanaHasta > semanas[semanas.length - 1]) return semanas;
  return semanas.filter((s) => s <= semanaHasta);
}

export function semanaInicialScope(
  cursos: CursoVerano[],
  semanas: string[]
): string {
  if (semanas.length > 0) return semanaPorDefectoEnLista(semanas);
  if (cursos.length === 1 && cursos[0].fechaInicio) {
    return (
      semanasEnRango(
        cursos[0].fechaInicio,
        cursos[0].fechaFin ?? cursos[0].fechaInicio
      )[0] ?? semanaActualISO()
    );
  }
  return semanaActualISO();
}

export function agregarEstadosEsperadosCurso(
  estados: EstadoResultadosEsperadosCurso[]
): EstadoResultadosEsperadosCurso {
  if (estados.length === 0) {
    return {
      sedeId: null,
      cursoVeranoId: null,
      semana: null,
      ingresos: { lineas: [], total: 0 },
      egresos: { lineas: [], total: 0 },
      utilidadEsperada: 0,
      margenUtilidad: null,
    };
  }
  if (estados.length === 1) return estados[0];

  const ingresosPorConcepto = new Map<
    string,
    { concepto: string; cantidad: number | null; ticketPromedio: number | null; total: number }
  >();
  for (const e of estados) {
    for (const l of e.ingresos.lineas) {
      const prev = ingresosPorConcepto.get(l.concepto);
      if (prev) {
        const cantidad =
          prev.cantidad != null || l.cantidad != null
            ? (prev.cantidad ?? 0) + (l.cantidad ?? 0)
            : null;
        ingresosPorConcepto.set(l.concepto, {
          concepto: l.concepto,
          cantidad,
          ticketPromedio: null,
          total: prev.total + l.total,
        });
      } else {
        ingresosPorConcepto.set(l.concepto, { ...l });
      }
    }
  }
  const lineasIngreso = [...ingresosPorConcepto.values()].map((l) => ({
    ...l,
    ticketPromedio:
      l.cantidad && l.cantidad > 0
        ? Math.round((l.total / l.cantidad) * 100) / 100
        : l.ticketPromedio,
  }));
  const totalIngresos = lineasIngreso.reduce((s, l) => s + l.total, 0);
  const lineasEgreso = estados.flatMap((e) => e.egresos.lineas);
  const totalEgresos = lineasEgreso.reduce((s, l) => s + l.valor, 0);
  const utilidadEsperada = totalIngresos - totalEgresos;
  const margenUtilidad =
    totalIngresos > 0
      ? Math.round((utilidadEsperada / totalIngresos) * 1000) / 10
      : null;

  return {
    sedeId: estados[0].sedeId,
    cursoVeranoId: null,
    cursoNombre:
      estados.length > 1 ? `${estados.length} cursos` : estados[0].cursoNombre ?? null,
    semana: estados[0].semana,
    ingresos: { lineas: lineasIngreso, total: totalIngresos },
    egresos: { lineas: lineasEgreso, total: totalEgresos },
    utilidadEsperada,
    margenUtilidad,
  };
}

const CONCEPTO_INGRESO_LABEL: Record<string, string> = {
  INSCRIPCION: 'Inscripción',
  SEMANAL: 'Semanal',
  DIARIO: 'Diario',
  OTRO: 'Otro',
  CUV: 'Curso de verano',
  'CUV-DSC': 'Descuento',
};

export function etiquetaConceptoIngreso(concepto: string): string {
  return CONCEPTO_INGRESO_LABEL[concepto.toUpperCase()] ?? concepto;
}
