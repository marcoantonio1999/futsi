/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { CursoVerano, InscripcionCursoVerano } from '../api/cursosVeranoMappers';
import type { AdeudosInscritoCursoVerano, PagoCursoVerano } from '../api/cursoVeranoExtrasMappers';
import {
  totalAdeudoInscritoCurso,
  type DeudoresCursoVeranoQuery,
  type DeudoresCursoVeranoResult,
  type DeudorCursoVerano,
} from '../api/deudoresCursoVeranoMappers';
import { inscripcionEnPeriodo, mesActualIso, rangoMesesDeudores } from './deudoresCursoVerano';
import { enriquecerAdeudosConDescuentos } from './cursoVeranoCobros';

export interface DeudoresCursoVeranoDeps {
  listCursosVerano: (params: { sedeId: string }) => Promise<CursoVerano[]>;
  getCursoVerano: (id: string) => Promise<CursoVerano>;
  getInscripcionesCurso: (
    id: string,
    params: { estatusPago: 'DEUDOR'; incluirInactivos: boolean }
  ) => Promise<{ inscripciones: InscripcionCursoVerano[] }>;
  getPagosCurso: (id: string) => Promise<PagoCursoVerano[]>;
  getAdeudosInscripcionCurso: (
    cursoId: string,
    inscripcionId: string
  ) => Promise<AdeudosInscritoCursoVerano>;
}

export async function calcularDeudoresCursoVeranoLocal(
  params: DeudoresCursoVeranoQuery & { mesHasta: string; meses: number },
  deps: DeudoresCursoVeranoDeps
): Promise<DeudoresCursoVeranoResult> {
  const { mesDesde, mesHasta, desde, hasta } = rangoMesesDeudores(params.mesHasta, params.meses);
  const mesActual = mesActualIso();
  const incluyeMesActual =
    mesHasta >= mesDesde && mesActual >= mesDesde && mesActual <= mesHasta;

  let cursos: CursoVerano[] = [];
  if (params.cursoVeranoId) {
    try {
      cursos = [await deps.getCursoVerano(params.cursoVeranoId)];
    } catch {
      cursos = [];
    }
  } else {
    cursos = (await deps.listCursosVerano({ sedeId: params.sedeId })).filter((c) => c.activo);
  }

  const deudores: DeudorCursoVerano[] = [];

  await Promise.all(
    cursos.map(async (curso) => {
      try {
        const [inscRes, pagos] = await Promise.all([
          deps.getInscripcionesCurso(curso.id, {
            estatusPago: 'DEUDOR',
            incluirInactivos: true,
          }),
          deps.getPagosCurso(curso.id).catch(() => []),
        ]);

        const candidatos = inscRes.inscripciones.filter((i) => i.activo);

        await Promise.all(
          candidatos.map(async (insc) => {
            if (!incluyeMesActual && !inscripcionEnPeriodo(insc, pagos, desde, hasta)) {
              return;
            }

            let adeudos: AdeudosInscritoCursoVerano;
            try {
              adeudos = await deps.getAdeudosInscripcionCurso(curso.id, insc.id);
            } catch {
              return;
            }

            const pagosInsc = pagos.filter((p) => p.inscripcionId === insc.id);
            adeudos = enriquecerAdeudosConDescuentos(adeudos, pagosInsc);

            const { inscripcion, cuota, total, totalBruto, totalDescuentos, conceptos } =
              totalAdeudoInscritoCurso(adeudos);
            if (total <= 0) return;

            deudores.push({
              inscripcionId: insc.id,
              cursoVeranoId: curso.id,
              cursoNombre: curso.nombre,
              nombre: insc.nombre,
              apellido: insc.apellido,
              nombreCompleto: `${insc.nombre} ${insc.apellido}`.trim(),
              telefono: insc.telefono,
              padreTutor: insc.padreTutor,
              modalidadLabel: insc.modalidadLabel,
              estatusPago: insc.estatusPago,
              esAlumnoAcademia: insc.esAlumnoAcademia,
              adeudoInscripcion: inscripcion,
              adeudoCuota: cuota,
              totalAdeudoBruto: totalBruto > total ? totalBruto : undefined,
              totalDescuentos: totalDescuentos > 0 ? totalDescuentos : undefined,
              totalAdeudoPendiente: total,
              saldoAFavor: adeudos.saldoAFavor,
              conceptosPendientes: conceptos,
            });
          })
        );
      } catch {
        /* curso sin datos */
      }
    })
  );

  deudores.sort((a, b) => {
    const cmp = a.nombreCompleto.localeCompare(b.nombreCompleto, 'es', { sensitivity: 'base' });
    if (cmp !== 0) return cmp;
    return a.cursoNombre.localeCompare(b.cursoNombre, 'es', { sensitivity: 'base' });
  });

  return {
    mesDesde,
    mesHasta,
    meses: params.meses,
    sedeId: params.sedeId,
    cursoVeranoId: params.cursoVeranoId ?? null,
    totalDeudores: deudores.length,
    totalAdeudoPendiente: deudores.reduce((s, d) => s + d.totalAdeudoPendiente, 0),
    deudores,
  };
}
