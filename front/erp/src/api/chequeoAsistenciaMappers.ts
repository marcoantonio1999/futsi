/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET/POST /asistencia/chequeo, GET /asistencia/chequeo/resumen-mensual
 * http://74.208.219.66:3000/api-docs/
 */

import type { EstadoBinario } from '../utils/asistenciaHistorial';

export const CHEQUEO_ASISTENCIA_ENDPOINT = '/asistencia/chequeo';
export const CHEQUEO_RESUMEN_MENSUAL_ENDPOINT = '/asistencia/chequeo/resumen-mensual';

export type EstadoChequeoApi = 'presente' | 'falta';

export interface ComparacionAsistenciaItem {
  jugadorId: string;
  nombre: string;
  fotoUrl?: string | null;
  estadoPaseLista: EstadoChequeoApi | null;
  estadoChequeo: EstadoChequeoApi | null;
  coincide: boolean;
}

export interface ComparacionAsistenciaResponse {
  totalJugadores: number;
  coincidencias: number;
  tieneDiferencias: boolean;
  /** Todas las filas comparadas (pase vs revisión). */
  items: ComparacionAsistenciaItem[];
  diferencias: ComparacionAsistenciaItem[];
}

export interface ChequeoJugadorFila {
  jugadorId: string;
  nombre: string;
  fotoUrl?: string | null;
  estadoPaseLista: EstadoChequeoApi | null;
  estadoChequeo: EstadoBinario | null;
  coincide: boolean;
}

export interface ChequeoAsistenciaMeta {
  /** ID de la clase de chequeo (claseId) — necesario para comentarios. */
  id?: string;
  realizadoPor?: string;
  bloqueado?: boolean;
  creadoEn?: string;
}

/** Comentario del pase de lista de doble revisión (chequeo). */
export interface ComentarioChequeo {
  id: string;
  claseId: string;
  texto: string;
  autorId?: string;
  autorNombre?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ChequeoAsistenciaConsulta {
  grupoId: string;
  fecha: string;
  paseLista: ChequeoAsistenciaMeta & { creadoPor?: string };
  chequeo: ChequeoAsistenciaMeta | null;
  jugadores: ChequeoJugadorFila[];
  comparacion: ComparacionAsistenciaResponse;
  comentarios: ComentarioChequeo[];
}

export interface ChequeoAsistenciaGuardado {
  grupoId: string;
  fecha: string;
  claseId?: string;
  realizadoPor: string;
  bloqueado: boolean;
  comparacion: ComparacionAsistenciaResponse;
}

export interface ResumenChequeoMensualItem {
  fecha: string;
  grupoId: string;
  grupoNombre?: string;
  sedeId?: string;
  sedeNombre?: string;
  realizadoPor: string;
  totalJugadores: number;
  coincidencias: number;
  diferencias: number;
  tieneDiferencias: boolean;
}

export interface ResumenChequeoMensual {
  mes: string;
  totalChequeos: number;
  items: ResumenChequeoMensualItem[];
}

export interface PostChequeoPayload {
  grupoId: string;
  fecha: string;
  bloqueado?: boolean;
  realizadoPor?: string;
  jugadores: Array<{ jugadorId: string; estado: EstadoChequeoApi }>;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

/** Extrae nombre legible de string u objeto usuario ({ nombre, email, … }). */
export function parsePersonaNombre(raw: unknown): string {
  if (raw == null) return '';
  if (typeof raw === 'string') return raw.trim();
  const o = asRecord(raw);
  if (!o) return String(raw);
  if (typeof o.nombre === 'string' && o.nombre.trim()) return o.nombre.trim();
  if (typeof o.name === 'string' && o.name.trim()) return o.name.trim();
  if (typeof o.email === 'string' && o.email.trim()) return o.email.trim();
  const first = typeof o.firstName === 'string' ? o.firstName : '';
  const last = typeof o.lastName === 'string' ? o.lastName : '';
  const full = `${first} ${last}`.trim();
  if (full) return full;
  return '';
}

function parseEstadoChequeoApi(raw: unknown): EstadoChequeoApi | null {
  if (raw == null) return null;
  const bin = fromEstadoChequeoApi(raw);
  if (bin == null) return null;
  return toEstadoChequeoApi(bin);
}

function resolveJugadorId(o: Record<string, unknown>): string {
  const jugador = asRecord(o.jugador) ?? asRecord(o.alumno);
  if (jugador?.id != null) return String(jugador.id);
  if (o.jugadorId != null) return String(o.jugadorId);
  if (o.alumnoId != null) return String(o.alumnoId);
  if (o.id != null && (o.estado != null || o.estadoPaseLista != null || o.estadoChequeo != null)) {
    return String(o.id);
  }
  return '';
}

function resolveJugadorNombre(o: Record<string, unknown>): string {
  const jugador = asRecord(o.jugador) ?? asRecord(o.alumno);
  if (jugador) {
    const nombre = jugador.nombre != null ? String(jugador.nombre) : '';
    const apellido = jugador.apellido != null ? String(jugador.apellido) : '';
    const full = `${nombre} ${apellido}`.trim();
    if (full) return full;
    if (jugador.nombreCompleto != null) return String(jugador.nombreCompleto);
  }
  if (o.nombre != null) return String(o.nombre);
  if (o.nombreCompleto != null) return String(o.nombreCompleto);
  return '';
}

function resolveJugadorFoto(o: Record<string, unknown>): string | null {
  const jugador = asRecord(o.jugador) ?? asRecord(o.alumno);
  const foto = jugador?.fotoUrl ?? o.fotoUrl;
  return foto != null ? String(foto) : null;
}

export function toEstadoChequeoApi(estado: EstadoBinario): EstadoChequeoApi {
  return estado === 'presente' ? 'presente' : 'falta';
}

export function fromEstadoChequeoApi(estado: unknown): EstadoBinario | null {
  if (estado == null) return null;
  const s = String(estado).toLowerCase();
  if (s === 'presente' || s === 'justificado' || s === 'retardo') return 'presente';
  if (s === 'falta' || s === 'ausente') return 'ausente';
  return null;
}

export function labelEstadoChequeo(estado: EstadoChequeoApi | null | undefined): string {
  if (estado === 'presente') return 'Presente';
  if (estado === 'falta') return 'Falta';
  return 'Sin registro';
}

function parseComparacionItem(raw: unknown): ComparacionAsistenciaItem | null {
  const o = asRecord(raw);
  if (!o) return null;
  const jugadorId = resolveJugadorId(o);
  if (!jugadorId) return null;
  return {
    jugadorId,
    nombre: resolveJugadorNombre(o),
    fotoUrl: resolveJugadorFoto(o),
    estadoPaseLista: parseEstadoChequeoApi(
      o.estadoPaseLista ?? o.estadoPase ?? o.pase ?? o.estadoLista
    ),
    estadoChequeo: parseEstadoChequeoApi(
      o.estadoChequeo ?? o.chequeo ?? o.revision ?? o.estadoRevision ?? o.estadoRevisado
    ),
    coincide:
      o.coincide === true ||
      (parseEstadoChequeoApi(o.estadoPaseLista ?? o.estadoPase ?? o.pase) != null &&
        parseEstadoChequeoApi(
          o.estadoChequeo ?? o.chequeo ?? o.revision ?? o.estadoRevision
        ) != null &&
        parseEstadoChequeoApi(o.estadoPaseLista ?? o.estadoPase ?? o.pase) ===
          parseEstadoChequeoApi(o.estadoChequeo ?? o.chequeo ?? o.revision)),
  };
}

export function parseComparacionAsistencia(raw: unknown): ComparacionAsistenciaResponse {
  const o = asRecord(raw);
  if (!o) {
    return { totalJugadores: 0, coincidencias: 0, tieneDiferencias: false, items: [], diferencias: [] };
  }
  const nested = asRecord(o.comparacion);
  const source = nested ?? o;

  const allItemsRaw =
    source.items ??
    source.lineas ??
    source.filas ??
    source.jugadores ??
    o.items ??
    o.lineas ??
    o.filas;
  const difRaw = source.diferencias ?? o.diferencias;

  let items: ComparacionAsistenciaItem[] = [];
  if (Array.isArray(allItemsRaw)) {
    items = allItemsRaw
      .map(parseComparacionItem)
      .filter((d): d is ComparacionAsistenciaItem => d !== null);
  }
  const diferencias = Array.isArray(difRaw)
    ? difRaw.map(parseComparacionItem).filter((d): d is ComparacionAsistenciaItem => d !== null)
    : items.filter((i) => !i.coincide);

  const totalJugadores = Number(source.totalJugadores ?? o.totalJugadores ?? items.length);
  const coincidencias = Number(
    source.coincidencias ?? o.coincidencias ?? items.filter((i) => i.coincide).length
  );
  const tieneDiferencias =
    source.tieneDiferencias === true ||
    o.tieneDiferencias === true ||
    diferencias.length > 0;

  return {
    totalJugadores: Number.isFinite(totalJugadores) ? totalJugadores : items.length,
    coincidencias: Number.isFinite(coincidencias) ? coincidencias : 0,
    tieneDiferencias,
    items,
    diferencias: diferencias.length > 0 ? diferencias : items.filter((i) => !i.coincide),
  };
}

function parseChequeoMeta(raw: unknown): ChequeoAsistenciaMeta | null {
  const o = asRecord(raw);
  if (!o) return null;
  const realizadoPor =
    parsePersonaNombre(o.realizadoPor) ||
    parsePersonaNombre(o.creadoPor) ||
    parsePersonaNombre(o.usuario) ||
    parsePersonaNombre(o.registradoPor);
  return {
    id:
      o.id != null
        ? String(o.id)
        : o.claseId != null
          ? String(o.claseId)
          : o.chequeoId != null
            ? String(o.chequeoId)
            : undefined,
    realizadoPor: realizadoPor || undefined,
    bloqueado: o.bloqueado === true,
    creadoEn:
      o.creadoEn != null
        ? String(o.creadoEn)
        : o.createdAt != null
          ? String(o.createdAt)
          : undefined,
  };
}

export function parseComentarioChequeo(raw: unknown): ComentarioChequeo | null {
  const o = asRecord(raw);
  if (!o) return null;
  const id = String(o.id ?? '');
  if (!id) return null;
  return {
    id,
    claseId: String(o.claseId ?? o.chequeoId ?? o.claseChequeoId ?? ''),
    texto: o.texto != null ? String(o.texto) : o.comentario != null ? String(o.comentario) : '',
    autorId: o.autorId != null ? String(o.autorId) : undefined,
    autorNombre:
      parsePersonaNombre(o.autorNombre ?? o.autor ?? o.usuario ?? o.creadoPor) || undefined,
    createdAt: o.createdAt != null ? String(o.createdAt) : o.creadoEn != null ? String(o.creadoEn) : undefined,
    updatedAt: o.updatedAt != null ? String(o.updatedAt) : undefined,
  };
}

export function parseComentariosChequeo(raw: unknown): ComentarioChequeo[] {
  const o = asRecord(raw);
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(o?.comentarios)
      ? o!.comentarios
      : Array.isArray(o?.data)
        ? o!.data
        : Array.isArray(o?.items)
          ? o!.items
          : [];
  return (list as unknown[])
    .map(parseComentarioChequeo)
    .filter((c): c is ComentarioChequeo => c !== null);
}

function parseJugadorFila(raw: unknown): ChequeoJugadorFila | null {
  const o = asRecord(raw);
  if (!o) return null;

  const jugadorId = resolveJugadorId(o);
  if (!jugadorId) return null;

  const hasPaseField =
    o.estadoPaseLista !== undefined || o.estadoPase !== undefined || o.pase !== undefined;
  const hasChequeoField =
    o.estadoChequeo !== undefined ||
    o.chequeo !== undefined ||
    o.revision !== undefined ||
    o.estadoRevision !== undefined ||
    o.estadoRevisado !== undefined;

  const paseNested = asRecord(o.pase) ?? asRecord(o.paseLista);
  const chequeoNested = asRecord(o.chequeo);

  const estadoPaseLista = hasPaseField
    ? parseEstadoChequeoApi(
        o.estadoPaseLista ??
          o.estadoPase ??
          o.pase ??
          (paseNested ? paseNested.estado : undefined)
      )
    : !hasChequeoField
      ? parseEstadoChequeoApi(o.estado)
      : null;

  const estadoChequeo = hasChequeoField
    ? fromEstadoChequeoApi(
        o.estadoChequeo ??
          (chequeoNested ? chequeoNested.estado : o.chequeo) ??
          o.revision ??
          o.estadoRevision ??
          o.estadoRevisado
      )
    : null;

  return {
    jugadorId,
    nombre: resolveJugadorNombre(o),
    fotoUrl: resolveJugadorFoto(o),
    estadoPaseLista,
    estadoChequeo,
    coincide:
      o.coincide === true ||
      (estadoPaseLista != null &&
        estadoChequeo != null &&
        estadoPaseLista === toEstadoChequeoApi(estadoChequeo)),
  };
}

function mergeFilasComparacion(items: ComparacionAsistenciaItem[]): ChequeoJugadorFila[] {
  return items.map((d) => ({
    jugadorId: d.jugadorId,
    nombre: d.nombre,
    fotoUrl: d.fotoUrl,
    estadoPaseLista: d.estadoPaseLista,
    estadoChequeo: fromEstadoChequeoApi(d.estadoChequeo),
    coincide: d.coincide,
  }));
}

function mergeFilasPaseYChequeo(
  paseJugadores: unknown,
  chequeoJugadores: unknown
): ChequeoJugadorFila[] {
  const map = new Map<string, ChequeoJugadorFila>();

  const upsert = (raw: unknown, kind: 'pase' | 'chequeo') => {
    const o = asRecord(raw);
    if (!o) return;
    const id = resolveJugadorId(o);
    if (!id) return;
    const prev = map.get(id);
    const estadoPase =
      kind === 'pase'
        ? parseEstadoChequeoApi(o.estado ?? o.estadoPaseLista ?? o.estadoPase)
        : null;
    const estadoChequeoBin =
      kind === 'chequeo'
        ? fromEstadoChequeoApi(
            o.estado ??
              o.estadoChequeo ??
              o.estadoRevision ??
              o.estadoRevisado ??
              o.revision
          )
        : null;
    map.set(id, {
      jugadorId: id,
      nombre: resolveJugadorNombre(o) || prev?.nombre || id,
      fotoUrl: resolveJugadorFoto(o) ?? prev?.fotoUrl,
      estadoPaseLista:
        kind === 'pase'
          ? (estadoPase ?? prev?.estadoPaseLista ?? null)
          : (prev?.estadoPaseLista ?? null),
      estadoChequeo:
        kind === 'chequeo'
          ? (estadoChequeoBin ?? prev?.estadoChequeo ?? null)
          : (prev?.estadoChequeo ?? null),
      coincide: false,
    });
  };

  if (Array.isArray(paseJugadores)) paseJugadores.forEach((j) => upsert(j, 'pase'));
  if (Array.isArray(chequeoJugadores)) chequeoJugadores.forEach((j) => upsert(j, 'chequeo'));

  return Array.from(map.values()).map((f) => ({
    ...f,
    coincide:
      f.estadoPaseLista != null &&
      f.estadoChequeo != null &&
      f.estadoPaseLista === toEstadoChequeoApi(f.estadoChequeo),
  }));
}

function collectJugadoresArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  const o = asRecord(raw);
  if (!o) return [];
  const list =
    o.jugadores ??
    o.items ??
    o.lineas ??
    o.filas ??
    o.registros ??
    o.asistencias ??
    o.detalle;
  return Array.isArray(list) ? list : [];
}

function nombreKey(nombre: string): string {
  return nombre.trim().toLowerCase();
}

function enrichFilasChequeo(
  base: ChequeoJugadorFila[],
  ...sources: ChequeoJugadorFila[][]
): ChequeoJugadorFila[] {
  const byId = new Map<string, ChequeoJugadorFila>();
  const byName = new Map<string, ChequeoJugadorFila>();

  const upsert = (row: ChequeoJugadorFila) => {
    const prev = byId.get(row.jugadorId) ?? byName.get(nombreKey(row.nombre));
    if (!prev) {
      byId.set(row.jugadorId, row);
      if (row.nombre) byName.set(nombreKey(row.nombre), row);
      return;
    }
    const estadoPaseLista = row.estadoPaseLista ?? prev.estadoPaseLista ?? null;
    const estadoChequeo = row.estadoChequeo ?? prev.estadoChequeo ?? null;
    const merged: ChequeoJugadorFila = {
      jugadorId: prev.jugadorId,
      nombre: prev.nombre || row.nombre,
      fotoUrl: prev.fotoUrl ?? row.fotoUrl ?? null,
      estadoPaseLista,
      estadoChequeo,
      coincide:
        row.coincide ||
        prev.coincide ||
        (estadoPaseLista != null &&
          estadoChequeo != null &&
          estadoPaseLista === toEstadoChequeoApi(estadoChequeo)),
    };
    byId.set(prev.jugadorId, merged);
    if (merged.nombre) byName.set(nombreKey(merged.nombre), merged);
  };

  for (const row of base) upsert(row);
  for (const source of sources) {
    for (const row of source) upsert(row);
  }
  return Array.from(byId.values());
}

/** Si ya hay chequeo guardado, los alumnos que no están en diferencias coincidieron con el pase. */
function inferEstadosChequeoDesdeDiferencias(
  jugadores: ChequeoJugadorFila[],
  diferencias: ComparacionAsistenciaItem[],
  chequeoExiste: boolean
): ChequeoJugadorFila[] {
  if (!chequeoExiste) return jugadores;

  const difIds = new Set(diferencias.map((d) => d.jugadorId));
  const difNames = new Set(diferencias.map((d) => nombreKey(d.nombre)));
  const difMap = new Map(diferencias.map((d) => [d.jugadorId, d]));
  const difMapByName = new Map(diferencias.map((d) => [nombreKey(d.nombre), d]));

  return jugadores.map((j) => {
    const dif =
      difMap.get(j.jugadorId) ??
      (j.nombre ? difMapByName.get(nombreKey(j.nombre)) : undefined);
    const inDif = dif != null || difIds.has(j.jugadorId) || difNames.has(nombreKey(j.nombre));

    if (inDif && dif) {
      const estadoChequeo =
        j.estadoChequeo ?? fromEstadoChequeoApi(dif.estadoChequeo) ?? j.estadoChequeo;
      return {
        ...j,
        estadoChequeo,
        estadoPaseLista: j.estadoPaseLista ?? dif.estadoPaseLista ?? null,
        coincide: dif.coincide === true || estadoChequeo != null,
      };
    }

    if (j.estadoChequeo != null) return j;
    if (inDif) return j;
    if (j.estadoPaseLista == null) return j;

    const inferred = fromEstadoChequeoApi(j.estadoPaseLista);
    return {
      ...j,
      estadoChequeo: inferred,
      coincide: true,
    };
  });
}

export function parseChequeoAsistenciaConsulta(raw: unknown): ChequeoAsistenciaConsulta | null {
  const o = asRecord(raw);
  if (!o) return null;
  const nested = asRecord(o.data);
  const src = nested ?? o;

  const paseBlock = asRecord(src.paseLista ?? o.paseLista);
  const chequeoRaw = src.chequeo ?? o.chequeo;
  const chequeoBlock = asRecord(chequeoRaw);

  const grupoId = String(
    src.grupoId ?? o.grupoId ?? paseBlock?.grupoId ?? chequeoBlock?.grupoId ?? ''
  );
  const fecha = String(
    src.fecha ?? o.fecha ?? paseBlock?.fecha ?? chequeoBlock?.fecha ?? ''
  ).slice(0, 10);
  if (!grupoId || !fecha) return null;

  const paseMeta = parseChequeoMeta(paseBlock) ?? {};
  const paseCreadoPor =
    parsePersonaNombre(paseBlock?.creadoPor) ||
    parsePersonaNombre(paseBlock?.realizadoPor) ||
    paseMeta.realizadoPor;

  const chequeo =
    chequeoRaw == null || chequeoRaw === false ? null : parseChequeoMeta(chequeoBlock);

  const comparacion = parseComparacionAsistencia(
    src.comparacion ?? o.comparacion ?? src.resultado ?? o
  );

  const compBlock = asRecord(src.comparacion ?? o.comparacion);
  const listCandidates = [
    compBlock?.items,
    compBlock?.lineas,
    compBlock?.filas,
    compBlock?.jugadores,
    src.jugadores,
    o.jugadores,
    src.lineas,
    src.filas,
    src.items,
  ];

  let jugadores: ChequeoJugadorFila[] = [];
  for (const candidate of listCandidates) {
    if (!Array.isArray(candidate)) continue;
    const parsed = candidate
      .map(parseJugadorFila)
      .filter((j): j is ChequeoJugadorFila => j !== null);
    if (parsed.length > 0) {
      jugadores = parsed;
      break;
    }
  }

  const fromPaseChequeo = paseBlock
    ? mergeFilasPaseYChequeo(
        collectJugadoresArray(paseBlock),
        chequeoBlock ? collectJugadoresArray(chequeoBlock) : []
      )
    : [];

  const compSource =
    comparacion.items.length > 0 ? comparacion.items : comparacion.diferencias;
  const fromComp = compSource.length > 0 ? mergeFilasComparacion(compSource) : [];

  const extraChequeoRaw = [
    src.chequeoJugadores,
    o.chequeoJugadores,
    chequeoBlock?.detalleJugadores,
    chequeoBlock?.jugadoresChequeo,
  ];
  const fromChequeoExtra: ChequeoJugadorFila[] = [];
  for (const raw of extraChequeoRaw) {
    if (!Array.isArray(raw)) continue;
    for (const item of raw) {
      const parsed = parseJugadorFila(item);
      if (parsed) fromChequeoExtra.push(parsed);
    }
  }

  jugadores = enrichFilasChequeo(jugadores, fromPaseChequeo, fromComp, fromChequeoExtra);
  jugadores = inferEstadosChequeoDesdeDiferencias(
    jugadores,
    comparacion.diferencias,
    chequeo != null
  );

  let comparacionFinal = comparacion;
  if (comparacion.items.length === 0 && jugadores.length > 0) {
    comparacionFinal = buildComparacionFromFilas(jugadores);
  }

  const comentarios = parseComentariosChequeo(
    src.comentarios ?? o.comentarios ?? chequeoBlock?.comentarios ?? []
  );

  return {
    grupoId,
    fecha,
    paseLista: {
      ...paseMeta,
      creadoPor: paseCreadoPor || undefined,
    },
    chequeo,
    jugadores,
    comparacion: comparacionFinal,
    comentarios,
  };
}

export function parseChequeoAsistenciaGuardado(raw: unknown): ChequeoAsistenciaGuardado | null {
  const o = asRecord(raw);
  if (!o) return null;
  const nested = asRecord(o.data);
  const src = nested ?? o;
  const chequeoBlock = asRecord(src.chequeo) ?? src;

  const grupoId = String(chequeoBlock.grupoId ?? src.grupoId ?? '');
  const fecha = String(chequeoBlock.fecha ?? src.fecha ?? '').slice(0, 10);
  if (!grupoId || !fecha) return null;

  return {
    grupoId,
    fecha,
    claseId:
      chequeoBlock.id != null
        ? String(chequeoBlock.id)
        : chequeoBlock.claseId != null
          ? String(chequeoBlock.claseId)
          : undefined,
    realizadoPor:
      parsePersonaNombre(chequeoBlock.realizadoPor) ||
      parsePersonaNombre(chequeoBlock.creadoPor) ||
      parsePersonaNombre(chequeoBlock.usuario) ||
      parsePersonaNombre(src.realizadoPor) ||
      '',
    bloqueado: chequeoBlock.bloqueado !== false,
    comparacion: parseComparacionAsistencia(src.comparacion ?? chequeoBlock.comparacion ?? src),
  };
}

function parseResumenItem(raw: unknown): ResumenChequeoMensualItem | null {
  const o = asRecord(raw);
  if (!o) return null;

  const grupoObj = asRecord(o.grupo);
  const fecha = String(o.fecha ?? o.fechaChequeo ?? o.fechaRegistro ?? '').slice(0, 10);
  const grupoId = String(o.grupoId ?? grupoObj?.id ?? '');
  const realizadoPor =
    parsePersonaNombre(o.realizadoPor) ||
    parsePersonaNombre(o.chequeadoPor) ||
    parsePersonaNombre(o.creadoPor) ||
    parsePersonaNombre(o.realizado_por) ||
    parsePersonaNombre(o.usuario) ||
    parsePersonaNombre(o.responsable);

  if (!fecha && !grupoId && !realizadoPor) return null;

  const diferencias = Number(
    o.diferencias ?? o.cantidadDiferencias ?? o.totalDiferencias ?? o.numDiferencias ?? 0
  );
  const coincidencias = Number(o.coincidencias ?? 0);
  const totalJugadores = Number(o.totalJugadores ?? o.total ?? 0);

  return {
    fecha: fecha || '—',
    grupoId: grupoId || '—',
    grupoNombre:
      o.grupoNombre != null
        ? String(o.grupoNombre)
        : grupoObj?.nombre != null
          ? String(grupoObj.nombre)
          : grupoObj?.descripcion != null
            ? String(grupoObj.descripcion)
            : undefined,
    sedeId: o.sedeId != null ? String(o.sedeId) : undefined,
    sedeNombre: o.sedeNombre != null ? String(o.sedeNombre) : undefined,
    realizadoPor: realizadoPor || '—',
    totalJugadores: Number.isFinite(totalJugadores) ? totalJugadores : 0,
    coincidencias: Number.isFinite(coincidencias) ? coincidencias : 0,
    diferencias: Number.isFinite(diferencias) ? diferencias : 0,
    tieneDiferencias:
      o.tieneDiferencias === true || (Number.isFinite(diferencias) && diferencias > 0),
  };
}

export function parseResumenChequeoMensual(raw: unknown, mesFallback?: string): ResumenChequeoMensual {
  const o = asRecord(raw);
  if (!o) {
    return { mes: mesFallback ?? '', totalChequeos: 0, items: [] };
  }
  const nested = asRecord(o.data);
  const src = nested ?? o;

  const listRaw =
    src.items ??
    src.registros ??
    src.chequeos ??
    src.resumen ??
    src.detalle ??
    src.pases ??
    asRecord(src.listado)?.items ??
    asRecord(src.resumen)?.items ??
    o.items ??
    o.registros ??
    o.chequeos;
  const items = Array.isArray(listRaw)
    ? listRaw.map(parseResumenItem).filter((i): i is ResumenChequeoMensualItem => i !== null)
    : [];

  const mes = String(src.mes ?? o.mes ?? mesFallback ?? '').slice(0, 7);
  const totalChequeos = Number(
    src.totalChequeos ?? o.totalChequeos ?? src.total ?? o.total ?? items.length
  );

  return {
    mes,
    totalChequeos: Number.isFinite(totalChequeos) ? totalChequeos : items.length,
    items: items.sort((a, b) => b.fecha.localeCompare(a.fecha) || a.grupoId.localeCompare(b.grupoId)),
  };
}

export function buildPostChequeoPayload(
  grupoId: string,
  fecha: string,
  jugadores: Array<{ jugadorId: string; estado: EstadoBinario }>,
  opts?: { bloqueado?: boolean; realizadoPor?: string }
): PostChequeoPayload {
  return {
    grupoId,
    fecha,
    bloqueado: opts?.bloqueado ?? true,
    ...(opts?.realizadoPor ? { realizadoPor: opts.realizadoPor } : {}),
    jugadores: jugadores.map((j) => ({
      jugadorId: j.jugadorId,
      estado: toEstadoChequeoApi(j.estado),
    })),
  };
}

export function buildComparacionFromFilas(filas: ChequeoJugadorFila[]): ComparacionAsistenciaResponse {
  const items: ComparacionAsistenciaItem[] = filas.map((f) => {
    const estadoChequeoApi =
      f.estadoChequeo == null ? null : toEstadoChequeoApi(f.estadoChequeo);
    const coincide =
      f.estadoPaseLista != null &&
      estadoChequeoApi != null &&
      f.estadoPaseLista === estadoChequeoApi;
    return {
      jugadorId: f.jugadorId,
      nombre: f.nombre,
      fotoUrl: f.fotoUrl,
      estadoPaseLista: f.estadoPaseLista,
      estadoChequeo: estadoChequeoApi,
      coincide,
    };
  });
  const diferencias = items.filter((i) => !i.coincide);
  return {
    totalJugadores: items.length,
    coincidencias: items.filter((i) => i.coincide).length,
    tieneDiferencias: diferencias.length > 0,
    items,
    diferencias,
  };
}

export interface RosterAlumnoChequeo {
  id: string;
  nombre: string;
  fotoUrl?: string | null;
}

/** Une roster, filas API y comparación en un listado consistente para la UI. */
export function buildFilasChequeoDesdeConsulta(
  consulta: ChequeoAsistenciaConsulta,
  roster: RosterAlumnoChequeo[] = []
): ChequeoJugadorFila[] {
  const compMap = new Map<string, ComparacionAsistenciaItem>();
  for (const item of consulta.comparacion.items ?? []) {
    compMap.set(item.jugadorId, item);
  }
  for (const item of consulta.comparacion.diferencias ?? []) {
    if (!compMap.has(item.jugadorId)) compMap.set(item.jugadorId, item);
  }

  const apiMap = new Map(consulta.jugadores.map((j) => [j.jugadorId, j]));
  const apiByNombre = new Map(consulta.jugadores.map((j) => [nombreKey(j.nombre), j]));
  const compByNombre = new Map(
    [...compMap.values()].map((c) => [nombreKey(c.nombre), c])
  );
  const rosterMap = new Map(roster.map((r) => [r.id, r]));

  const ids =
    roster.length > 0
      ? roster.map((r) => r.id)
      : [...new Set([...apiMap.keys(), ...compMap.keys()])];

  return ids.map((id) => {
    const alumno = rosterMap.get(id);
    const nameKey = alumno ? nombreKey(alumno.nombre) : '';
    const comp = compMap.get(id) ?? (nameKey ? compByNombre.get(nameKey) : undefined);
    const api = apiMap.get(id) ?? (nameKey ? apiByNombre.get(nameKey) : undefined);

    const estadoPaseLista = comp?.estadoPaseLista ?? api?.estadoPaseLista ?? null;
    const estadoChequeo =
      comp?.estadoChequeo != null
        ? fromEstadoChequeoApi(comp.estadoChequeo)
        : (api?.estadoChequeo ?? null);

    const coincide =
      comp?.coincide ??
      (estadoPaseLista != null &&
        estadoChequeo != null &&
        estadoPaseLista === toEstadoChequeoApi(estadoChequeo));

    return {
      jugadorId: id,
      nombre: comp?.nombre || api?.nombre || alumno?.nombre || id,
      fotoUrl: comp?.fotoUrl ?? api?.fotoUrl ?? alumno?.fotoUrl ?? null,
      estadoPaseLista,
      estadoChequeo,
      coincide,
    };
  });
}

export function revisionMapFromFilas(
  filas: ChequeoJugadorFila[]
): Record<string, EstadoBinario> {
  const map: Record<string, EstadoBinario> = {};
  for (const f of filas) {
    if (f.estadoChequeo != null) map[f.jugadorId] = f.estadoChequeo;
  }
  return map;
}

export function buildComparacionFromEstados(
  filas: Array<{
    jugadorId: string;
    nombre: string;
    fotoUrl?: string | null;
    estadoPaseLista: EstadoChequeoApi | null;
    estadoChequeo: EstadoBinario | null;
  }>
): ComparacionAsistenciaResponse {
  const items: ComparacionAsistenciaItem[] = filas.map((f) => {
    const estadoChequeoApi =
      f.estadoChequeo == null ? null : toEstadoChequeoApi(f.estadoChequeo);
    const coincide =
      f.estadoPaseLista != null &&
      estadoChequeoApi != null &&
      f.estadoPaseLista === estadoChequeoApi;
    return {
      jugadorId: f.jugadorId,
      nombre: f.nombre,
      fotoUrl: f.fotoUrl,
      estadoPaseLista: f.estadoPaseLista,
      estadoChequeo: estadoChequeoApi,
      coincide,
    };
  });
  const diferencias = items.filter((i) => !i.coincide);
  return {
    totalJugadores: items.length,
    coincidencias: items.filter((i) => i.coincide).length,
    tieneDiferencias: diferencias.length > 0,
    items,
    diferencias,
  };
}
