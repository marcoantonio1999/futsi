/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Fusión de fichas duplicadas de alumnos.
 */

export type AlumnoFusionResumen = {
  id: string;
  nombre: string;
  apellido: string;
  nombreCompleto: string;
  numero: number | null;
  numeroCliente: string;
  numeroUsuario: number;
  activo: boolean;
  createdAt: string;
  grupoId: string;
  grupoNombre: string;
  grupoActivo: boolean;
  sedeId: string;
  sedeNombre: string;
  telefono: string | null;
  tieneFoto: boolean;
  conteos: {
    pagos: number;
    asistencias: number;
    movimientos: number;
    notasPago: number;
    equiposTorneo: number;
    cursosVerano: number;
  };
};

export type TipoCoincidenciaDuplicado = 'exacto' | 'contenido' | 'parecido';

export type GrupoDuplicadosSugerido = {
  clave: string;
  nombreCompleto: string;
  sedeId: string;
  sedeNombre: string;
  /** exacto | contenido (nombre corto ⊆ largo) | parecido (typo). */
  tipoCoincidencia?: TipoCoincidenciaDuplicado | null;
  motivo?: string | null;
  mantener: AlumnoFusionResumen;
  duplicados: AlumnoFusionResumen[];
  sugerencia: string;
};

export type PreviewFusionAlumno = {
  mantener: AlumnoFusionResumen;
  duplicado: AlumnoFusionResumen;
  migracion: {
    destino: string;
    origen: string;
    regla: string;
    migrarGrupo: boolean;
    grupoDestinoId: string;
    grupoDestinoNombre: string;
    notaGrupo: string;
    registrosAMover: Record<string, number>;
    despues: string;
  };
};

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function parseConteos(raw: unknown): AlumnoFusionResumen['conteos'] {
  const o = asRecord(raw) ?? {};
  return {
    pagos: Number(o.pagos ?? 0),
    asistencias: Number(o.asistencias ?? 0),
    movimientos: Number(o.movimientos ?? 0),
    notasPago: Number(o.notasPago ?? 0),
    equiposTorneo: Number(o.equiposTorneo ?? 0),
    cursosVerano: Number(o.cursosVerano ?? 0),
  };
}

export function parseAlumnoFusionResumen(raw: unknown): AlumnoFusionResumen | null {
  const o = asRecord(raw);
  if (!o?.id) return null;
  return {
    id: String(o.id),
    nombre: String(o.nombre ?? ''),
    apellido: String(o.apellido ?? ''),
    nombreCompleto: String(o.nombreCompleto ?? `${o.nombre ?? ''} ${o.apellido ?? ''}`.trim()),
    numero: o.numero == null ? null : Number(o.numero),
    numeroCliente: String(o.numeroCliente ?? ''),
    numeroUsuario: Number(o.numeroUsuario ?? 0),
    activo: o.activo !== false,
    createdAt: String(o.createdAt ?? ''),
    grupoId: String(o.grupoId ?? ''),
    grupoNombre: String(o.grupoNombre ?? ''),
    grupoActivo: o.grupoActivo !== false,
    sedeId: String(o.sedeId ?? ''),
    sedeNombre: String(o.sedeNombre ?? ''),
    telefono: o.telefono != null ? String(o.telefono) : null,
    tieneFoto: Boolean(o.tieneFoto),
    conteos: parseConteos(o.conteos),
  };
}

export function parseGruposDuplicados(raw: unknown): {
  totalGrupos: number;
  grupos: GrupoDuplicadosSugerido[];
} {
  const o = asRecord(raw) ?? {};
  const list = Array.isArray(o.grupos) ? o.grupos : [];
  const grupos: GrupoDuplicadosSugerido[] = [];
  for (const g of list) {
    const rg = asRecord(g);
    if (!rg) continue;
    const mantener = parseAlumnoFusionResumen(rg.mantener);
    if (!mantener) continue;
    const dups = Array.isArray(rg.duplicados)
      ? rg.duplicados
          .map(parseAlumnoFusionResumen)
          .filter((x): x is AlumnoFusionResumen => x !== null)
      : [];
    if (dups.length === 0) continue;
    const tipoRaw = String(rg.tipoCoincidencia ?? '').toLowerCase();
    const tipoCoincidencia: TipoCoincidenciaDuplicado | null =
      tipoRaw === 'exacto' || tipoRaw === 'contenido' || tipoRaw === 'parecido'
        ? tipoRaw
        : null;
    grupos.push({
      clave: String(rg.clave ?? ''),
      nombreCompleto: String(rg.nombreCompleto ?? mantener.nombreCompleto),
      sedeId: String(rg.sedeId ?? mantener.sedeId),
      sedeNombre: String(rg.sedeNombre ?? mantener.sedeNombre),
      tipoCoincidencia,
      motivo: rg.motivo != null ? String(rg.motivo) : null,
      mantener,
      duplicados: dups,
      sugerencia: String(rg.sugerencia ?? ''),
    });
  }
  return { totalGrupos: Number(o.totalGrupos ?? grupos.length), grupos };
}

export function parsePreviewFusion(raw: unknown): PreviewFusionAlumno | null {
  const o = asRecord(raw);
  if (!o) return null;
  const mantener = parseAlumnoFusionResumen(o.mantener);
  const duplicado = parseAlumnoFusionResumen(o.duplicado);
  const mig = asRecord(o.migracion);
  if (!mantener || !duplicado || !mig) return null;
  const registrosRaw = asRecord(mig.registrosAMover) ?? {};
  const registrosAMover: Record<string, number> = {};
  for (const [k, v] of Object.entries(registrosRaw)) {
    registrosAMover[k] = Number(v ?? 0);
  }
  return {
    mantener,
    duplicado,
    migracion: {
      destino: String(mig.destino ?? mantener.id),
      origen: String(mig.origen ?? duplicado.id),
      regla: String(mig.regla ?? ''),
      migrarGrupo: Boolean(mig.migrarGrupo),
      grupoDestinoId: String(mig.grupoDestinoId ?? mantener.grupoId),
      grupoDestinoNombre: String(mig.grupoDestinoNombre ?? mantener.grupoNombre),
      notaGrupo: String(mig.notaGrupo ?? ''),
      registrosAMover,
      despues: String(mig.despues ?? ''),
    },
  };
}
