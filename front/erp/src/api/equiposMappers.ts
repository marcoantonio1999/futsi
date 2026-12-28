/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Equipos de torneo, miembros (jugadores mayores y alumnos de academia) y
 * jugadores mayores. Swagger Filial PostgreSQL API
 * http://74.208.219.66:3000/api-docs/ — tag "Torneos".
 *
 * Endpoints:
 * - GET    /torneos/{id}                                  detalle de torneo con equipos
 * - POST   /torneos/{id}/equipos                          registrar equipo
 * - GET    /torneos/equipos/{equipoId}                    detalle de equipo + integrantes
 * - PATCH  /torneos/equipos/{equipoId}                    actualizar / mover equipo
 * - DELETE /torneos/equipos/{equipoId}                    baja lógica del equipo
 * - GET    /torneos/equipos/{equipoId}/jugadores          jugadores mayores del equipo
 * - POST   /torneos/equipos/{equipoId}/jugadores          asignar/crear jugador mayor
 * - PATCH  /torneos/equipos/{equipoId}/jugadores/{jmId}   actualizar jugador del equipo
 * - DELETE /torneos/equipos/{equipoId}/jugadores/{jmId}   quitar jugador del equipo
 * - GET    /torneos/equipos/{equipoId}/alumnos            alumnos de academia del equipo
 * - POST   /torneos/equipos/{equipoId}/alumnos            relacionar alumno al equipo
 * - PATCH  /torneos/equipos/{equipoId}/alumnos/{alumnoId} actualizar alumno del equipo
 * - DELETE /torneos/equipos/{equipoId}/alumnos/{alumnoId} quitar alumno del equipo
 * - GET    /torneos/jugadores-mayores                     listar jugadores mayores
 * - POST   /torneos/jugadores-mayores                     crear jugador mayor
 */

import type { RegistroBajaCatalogo, TipoPagoTorneo } from '../types';
import { parseBajaRegistro } from '../utils/activoEstado';

export interface EquipoTorneo {
  id: string;
  torneoId?: string;
  nombre: string;
  representanteNombre?: string | null;
  representanteTelefono?: string | null;
  representanteEmail?: string | null;
  montoTotalPactado?: number | null;
  activo: boolean;
  fechaActivacion?: string | null;
  fechaDesactivacion?: string | null;
  bajaRegistro?: RegistroBajaCatalogo | null;
}

export interface MiembroJugadorMayor {
  jugadorMayorId: string;
  nombre: string;
  apellido: string;
  nombreCompleto: string;
  numeroCamiseta?: number | null;
}

export interface MiembroAlumno {
  alumnoId: string;
  nombre: string;
  apellido: string;
  nombreCompleto: string;
  fotoUrl?: string | null;
  grupo?: { id: string; nombre: string; sedeId: string } | null;
  numeroCamiseta?: number | null;
}

export interface EquipoTorneoDetalle extends EquipoTorneo {
  torneo: {
    id: string;
    nombre: string;
    tipoPago: TipoPagoTorneo;
    sedeId?: string | null;
  };
  jugadoresMayores: MiembroJugadorMayor[];
  alumnos: MiembroAlumno[];
}

export interface TorneoConEquipos {
  id: string;
  nombre: string;
  tipoPago: TipoPagoTorneo;
  montoInscripcion: number;
  montoPartido?: number | null;
  sedeId?: string | null;
  sedeNombre?: string;
  activo: boolean;
  equipos: EquipoTorneo[];
}

export interface JugadorMayor {
  id: string;
  nombre: string;
  apellido: string;
  nombreCompleto: string;
  telefono?: string | null;
  email?: string | null;
  activo: boolean;
}

export interface CreateEquipoPayload {
  nombre: string;
  representanteNombre: string;
  representanteTelefono?: string;
  representanteEmail?: string;
  montoTotalPactado?: number;
  activo?: boolean;
}

export interface UpdateEquipoPayload {
  torneoId?: string;
  nombre?: string;
  representanteNombre?: string;
  representanteTelefono?: string;
  representanteEmail?: string;
  montoTotalPactado?: number;
  activo?: boolean;
}

export interface AsignarJugadorEquipoPayload {
  jugadorMayorId?: string;
  nombre?: string;
  apellido?: string;
  telefono?: string;
  email?: string;
  numeroCamiseta?: number;
}

export interface AsignarAlumnoEquipoPayload {
  alumnoId: string;
  numeroCamiseta?: number;
}

export interface CreateJugadorMayorPayload {
  nombre: string;
  apellido: string;
  telefono?: string;
  email?: string;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function unwrap(raw: unknown): unknown {
  const o = asRecord(raw);
  if (o && 'data' in o) return o.data;
  return raw;
}

function numOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function strOrNull(v: unknown): string | null {
  return v == null ? null : String(v);
}

function tipoPago(v: unknown): TipoPagoTorneo {
  return v === 'SEMANAL' ? 'SEMANAL' : 'TORNEO_COMPLETO';
}

export function parseEquipoTorneo(raw: unknown): EquipoTorneo | null {
  const o = asRecord(raw);
  if (!o) return null;
  const id = String(o.id ?? '');
  if (!id) return null;
  return {
    id,
    torneoId: o.torneoId != null ? String(o.torneoId) : undefined,
    nombre: String(o.nombre ?? ''),
    representanteNombre: strOrNull(o.representanteNombre),
    representanteTelefono: strOrNull(o.representanteTelefono),
    representanteEmail: strOrNull(o.representanteEmail),
    montoTotalPactado: numOrNull(o.montoTotalPactado),
    activo: o.activo !== false,
    fechaActivacion: strOrNull(o.fechaActivacion),
    fechaDesactivacion: strOrNull(o.fechaDesactivacion),
    bajaRegistro: parseBajaRegistro(o.bajaRegistro),
  };
}

function parseMiembroJugadorMayor(raw: unknown): MiembroJugadorMayor | null {
  const o = asRecord(raw);
  if (!o) return null;
  // Puede venir directo (detalle de equipo) o como relación con jugadorMayor anidado.
  const jm = asRecord(o.jugadorMayor);
  const id = String(o.jugadorMayorId ?? jm?.id ?? o.id ?? '');
  if (!id) return null;
  const nombre = String(o.nombre ?? jm?.nombre ?? '');
  const apellido = String(o.apellido ?? jm?.apellido ?? '');
  return {
    jugadorMayorId: id,
    nombre,
    apellido,
    nombreCompleto:
      o.nombreCompleto != null
        ? String(o.nombreCompleto)
        : [nombre, apellido].filter(Boolean).join(' '),
    numeroCamiseta: numOrNull(o.numeroCamiseta),
  };
}

function parseMiembroAlumno(raw: unknown): MiembroAlumno | null {
  const o = asRecord(raw);
  if (!o) return null;
  const al = asRecord(o.alumno);
  const id = String(o.alumnoId ?? al?.id ?? o.id ?? '');
  if (!id) return null;
  const nombre = String(o.nombre ?? al?.nombre ?? '');
  const apellido = String(o.apellido ?? al?.apellido ?? '');
  const grupoRaw = asRecord(o.grupo) ?? asRecord(al?.grupo);
  return {
    alumnoId: id,
    nombre,
    apellido,
    nombreCompleto:
      o.nombreCompleto != null
        ? String(o.nombreCompleto)
        : [nombre, apellido].filter(Boolean).join(' '),
    fotoUrl: strOrNull(o.fotoUrl ?? al?.fotoUrl),
    grupo: grupoRaw
      ? {
          id: String(grupoRaw.id ?? ''),
          nombre: String(grupoRaw.nombre ?? ''),
          sedeId: String(grupoRaw.sedeId ?? ''),
        }
      : null,
    numeroCamiseta: numOrNull(o.numeroCamiseta),
  };
}

export function parseEquipoDetalle(raw: unknown): EquipoTorneoDetalle | null {
  const o = asRecord(unwrap(raw));
  if (!o) return null;
  const id = String(o.id ?? '');
  if (!id) return null;
  const torneo = asRecord(o.torneo);
  const jugadoresMayores = Array.isArray(o.jugadoresMayores)
    ? o.jugadoresMayores
        .map(parseMiembroJugadorMayor)
        .filter((m): m is MiembroJugadorMayor => m !== null)
    : [];
  const alumnos = Array.isArray(o.alumnos)
    ? o.alumnos.map(parseMiembroAlumno).filter((m): m is MiembroAlumno => m !== null)
    : [];
  return {
    id,
    nombre: String(o.nombre ?? ''),
    representanteNombre: strOrNull(o.representanteNombre),
    representanteTelefono: strOrNull(o.representanteTelefono),
    representanteEmail: strOrNull(o.representanteEmail),
    montoTotalPactado: numOrNull(o.montoTotalPactado),
    activo: o.activo !== false,
    torneo: {
      id: String(torneo?.id ?? ''),
      nombre: String(torneo?.nombre ?? ''),
      tipoPago: tipoPago(torneo?.tipoPago),
      sedeId: torneo?.sedeId != null ? String(torneo.sedeId) : null,
    },
    jugadoresMayores,
    alumnos,
  };
}

export function parseTorneoConEquipos(raw: unknown): TorneoConEquipos | null {
  const o = asRecord(unwrap(raw));
  if (!o) return null;
  const id = String(o.id ?? '');
  if (!id) return null;
  const sede = asRecord(o.sede);
  const equipos = Array.isArray(o.equipos)
    ? o.equipos.map(parseEquipoTorneo).filter((e): e is EquipoTorneo => e !== null)
    : [];
  return {
    id,
    nombre: String(o.nombre ?? ''),
    tipoPago: tipoPago(o.tipoPago),
    montoInscripcion: Number(o.montoInscripcion ?? 0),
    montoPartido: numOrNull(o.montoPartido),
    sedeId: o.sedeId != null ? String(o.sedeId) : sede?.id != null ? String(sede.id) : null,
    sedeNombre: sede?.nombre != null ? String(sede.nombre) : undefined,
    activo: o.activo !== false,
    equipos,
  };
}

export function parseJugadorMayor(raw: unknown): JugadorMayor | null {
  const o = asRecord(raw);
  if (!o) return null;
  const id = String(o.id ?? '');
  if (!id) return null;
  const nombre = String(o.nombre ?? '');
  const apellido = String(o.apellido ?? '');
  return {
    id,
    nombre,
    apellido,
    nombreCompleto: [nombre, apellido].filter(Boolean).join(' '),
    telefono: strOrNull(o.telefono),
    email: strOrNull(o.email),
    activo: o.activo !== false,
  };
}

export function parseJugadoresMayoresList(raw: unknown): JugadorMayor[] {
  const data = unwrap(raw);
  if (!Array.isArray(data)) return [];
  return data.map(parseJugadorMayor).filter((j): j is JugadorMayor => j !== null);
}

export function parseJugadoresEquipoList(raw: unknown): MiembroJugadorMayor[] {
  const data = unwrap(raw);
  if (!Array.isArray(data)) return [];
  return data.map(parseMiembroJugadorMayor).filter((m): m is MiembroJugadorMayor => m !== null);
}

export function parseAlumnosEquipoList(raw: unknown): MiembroAlumno[] {
  const data = unwrap(raw);
  if (!Array.isArray(data)) return [];
  return data.map(parseMiembroAlumno).filter((m): m is MiembroAlumno => m !== null);
}
