/**
 * Resolución de comprobantes por folio (NP-/NE-/NPU-/NEU-) para el buscador unificado.
 */

import { ApiService } from '../api';
import {
  esFolioNotaUnificada,
  type NotaPago,
  type OrigenNotaPago,
} from '../api/notasPagoMappers';
import type { AlumnoSugerenciaPagos } from './buscarAlumnosPagos';

export type DestinoFolioAcademia = {
  tipo: 'academia';
  nota: NotaPago;
  alumno: AlumnoSugerenciaPagos;
};

export type DestinoFolioTorneo = {
  tipo: 'torneo';
  nota: NotaPago;
  equipoId: string;
  etiqueta: string;
};

export type DestinoFolioCursoVerano = {
  tipo: 'curso-verano';
  nota: NotaPago;
  sedeId: string;
  cursoId: string;
  inscripcionId: string;
  nombre: string;
  cursoNombre?: string;
};

export type DestinoFolio =
  | DestinoFolioAcademia
  | DestinoFolioTorneo
  | DestinoFolioCursoVerano;

/** Detecta si el texto parece un folio de comprobante (completo o parcial). */
export function pareceFolioComprobante(texto: string): boolean {
  const t = texto.trim().toUpperCase();
  if (t.length < 3) return false;
  if (/^(NP|NE|NPU|NEU)([-/\s]|$)/.test(t)) return true;
  // Folio completo típico: NP-INGC0-2026-000081
  return /^[A-Z]{2,4}-[A-Z0-9]+-\d{4}-\d{3,}$/.test(t);
}

export async function resolverNotaPorFolio(folio: string): Promise<NotaPago> {
  const term = folio.trim().toUpperCase();
  if (!term) throw new Error('Indica un folio.');
  if (esFolioNotaUnificada(term)) {
    return ApiService.getNotaUnificadaPorFolio(term);
  }
  try {
    return await ApiService.getNotaPagoPorFolio(term);
  } catch (errSimple) {
    try {
      return await ApiService.getNotaUnificadaPorFolio(term);
    } catch {
      throw errSimple instanceof Error ? errSimple : new Error('Nota no encontrada.');
    }
  }
}

/**
 * Resuelve a dónde navegar tras encontrar un folio de ingreso.
 * Egresos (NE-/NEU-) no llevan a alumno.
 */
export async function resolverDestinoPorFolio(
  folio: string,
  opts?: { sedeId?: string; origen?: OrigenNotaPago }
): Promise<DestinoFolio> {
  const nota = await resolverNotaPorFolio(folio);

  if (opts?.sedeId && nota.sedeId && nota.sedeId !== opts.sedeId) {
    throw new Error('La nota no pertenece a esta sede.');
  }
  if (opts?.origen && nota.origen && nota.origen !== opts.origen) {
    throw new Error('La nota pertenece a otro módulo.');
  }

  const esEgreso =
    nota.tipoComprobante === 'EGRESO' ||
    /^NEU?-/i.test(nota.folio.trim());
  if (esEgreso) {
    throw new Error('Ese folio es un egreso. Búscalo en Egresos para cancelarlo.');
  }

  if (nota.origen === 'TORNEO') {
    const equipoId = nota.equipoTorneoId?.trim() || '';
    if (!equipoId) {
      throw new Error('La nota de torneo no tiene equipo asociado.');
    }
    const etiqueta = [
      nota.equipoTorneoNombre,
      nota.torneoNombre,
      nota.folio,
    ]
      .filter(Boolean)
      .join(' · ');
    return { tipo: 'torneo', nota, equipoId, etiqueta };
  }

  if (nota.origen === 'CURSO_VERANO') {
    const inscripcionId =
      nota.inscripcionCursoVeranoId?.trim() || nota.inscripcion?.id?.trim() || '';
    const cursoId = nota.cursoVeranoId?.trim() || '';
    if (!inscripcionId || !cursoId) {
      throw new Error('La nota de curso de verano no tiene inscripción asociada.');
    }
    const nombre =
      nota.inscripcion?.nombre?.trim() ||
      nota.pagadorNombre?.trim() ||
      nota.contraparteNombre?.trim() ||
      'Inscrito';
    return {
      tipo: 'curso-verano',
      nota,
      sedeId: nota.sedeId,
      cursoId,
      inscripcionId,
      nombre,
      cursoNombre: nota.cursoVeranoNombre || undefined,
    };
  }

  // Academia (y renta con alumno si aplica)
  const alumnoId = nota.alumnoId?.trim() || nota.alumno?.id?.trim() || '';
  if (!alumnoId) {
    throw new Error('La nota no está ligada a un alumno.');
  }

  const jugador = await ApiService.getJugadorById(alumnoId);
  const grupoId = jugador.grupoId || '';
  if (!grupoId) {
    throw new Error('El alumno de la nota no tiene grupo asignado.');
  }

  const sedeId = nota.sedeId;
  let grupoNombre = '';
  try {
    const grupos = await ApiService.getGrupos(sedeId, {
      soloActivos: false,
    });
    grupoNombre = grupos.find((g) => g.id === grupoId)?.nombre || '';
  } catch {
    /* ignore */
  }

  const nombreCompleto = [jugador.nombre, jugador.apellido].filter(Boolean).join(' ').trim();

  return {
    tipo: 'academia',
    nota,
    alumno: {
      jugadorId: jugador.id,
      nombre: nombreCompleto || nota.alumno?.nombre || 'Alumno',
      grupoId,
      grupoNombre,
      sedeId,
      estatusPago: jugador.estatusPago,
      esPrueba: jugador.esPrueba,
      activo: jugador.activo !== false,
    },
  };
}
