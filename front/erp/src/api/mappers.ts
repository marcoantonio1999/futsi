/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Sede,
  Grupo,
  Jugador,
  RegistroAsistencia,
  JugadorAsistencia,
  VentanaEdicionAsistencia,
  AsistenciaConsulta,
  MovimientoAlumno,
  RegistroFinanciero,
  InformeAuditoria,
  SeccionContable,
  TipoMovimiento,
  TipoAlertaAuditoria,
  TipoJustificacionAlumno,
} from '../types';
import { normalizarEstadoBinario } from '../utils/asistenciaHistorial';
import { parseBajaRegistro } from '../utils/activoEstado';
import { inferPresetIdDesdeClave } from '../constants/pagos';
import { esNotaEgresoComprobante, parseNotaPagoResumen } from './notasPagoMappers';

// --- API response shapes (subset used by the frontend) ---

export interface ApiSede {
  id: string;
  nombre: string;
  direccion?: string;
  activo?: boolean | null;
  fechaActivacion?: string | null;
  fechaDesactivacion?: string | null;
  bajaRegistro?: unknown;
  precioInscripcionCv?: number | string | null;
  precioSemanalCv?: number | string | null;
  precioDiarioCv?: number | string | null;
}

export interface ApiGrupo {
  id: string;
  nombre: string;
  sedeId: string;
  activo?: boolean;
  fechaActivacion?: string | null;
  fechaDesactivacion?: string | null;
  bajaRegistro?: unknown;
}

export interface ApiJugador {
  id: string;
  nombre: string;
  apellido?: string;
  numero?: number | null;
  /** Número de cliente único (solo lectura; lo genera el API al alta). */
  numeroCliente?: string | null;
  /** Número de usuario de la sede, asignado al alta. */
  numeroUsuario?: number | null;
  grupoId?: string;
  estatusPago?: string;
  fotoUrl?: string | null;
  fechaNac?: string | null;
  tipoMiembro?: string | null;
  padreTutor?: string | null;
  /** Email del tutor 1 (Swagger CreateJugadorRequest / JugadorConFoto). */
  padreTutorEmail?: string | null;
  padreTutor2?: string | null;
  padreTutor2Telefono?: string | null;
  padreTutor2Email?: string | null;
  /** Teléfono del padre o tutor 1 (no es teléfono del alumno). */
  telefono?: string | null;
  clasificacionEP?: string | null;
  estatusInscripcion?: string | null;
  justificacion?: string | null;
  justificacionVigenteMes?: string | null;
  ingresoTardio?: boolean | null;
  ligaLocalPerdonada?: boolean | null;
  ultimaJustificacionPago?: {
    id?: string;
    mes?: string;
    tipo?: string;
    comentarios?: string;
    porcentajeDescuento?: number;
    monto?: number;
    justificadoPor?: string | null;
    justificadoEn?: string;
  } | null;
  esPrueba?: boolean | null;
  activo?: boolean | null;
  fechaActivacion?: string | null;
  fechaDesactivacion?: string | null;
  bajaRegistro?: unknown;
}

/** Respuesta de GET /api/v1/operacion/alumnos/{grupoId} */
export interface ApiJugadorConFoto extends ApiJugador {}

export interface ApiVentanaAsistencia {
  enHorarioEntrenamiento?: boolean;
  editable?: boolean;
  puedeDesbloquear?: boolean;
  usaHorarioGrupo?: boolean;
  horarioDelDia?: { horaInicio?: string; horaFin?: string } | null;
}

export interface ApiAsistenciaResponse {
  tipoPase?: string;
  ventana?: ApiVentanaAsistencia;
  jugadores?: Array<{
    jugadorId: string;
    nombre?: string;
    fotoUrl?: string | null;
    estatusPago?: string;
    estado?: string | null;
  }>;
  clase: {
    id: string;
    grupoId: string;
    fecha: string;
    bloqueada: boolean;
    createdAt: string;
  } | null;
  registros: Array<{
    id: string;
    asistio: boolean;
    timestamp: string;
    alumnoId: string;
    alumno?: { id: string; nombre: string; apellido?: string };
  }>;
}

export interface ApiHistorialAsistenciaItem {
  id?: string;
  fecha: string;
  bloqueado?: boolean;
  bloqueada?: boolean;
  jugadores: Array<{
    jugadorId: string;
    estado: string;
  }>;
}

/** Respuesta de POST /asistencia (formato frontend del backend) */
export interface ApiPostAsistenciaResponse {
  grupoId: string;
  fecha: string;
  creadoPor: string;
  bloqueado: boolean;
  claseId: string;
  jugadores: Array<{
    jugadorId: string;
    estado: string;
    nombre?: string;
  }>;
}

export interface ApiMovimiento {
  id: string;
  tipo: string;
  concepto: string;
  categoria?: string | null;
  clave?: string | null;
  nombre?: string | null;
  monto: number;
  fecha: string;
  metodoPago?: string | null;
  recibo?: string | null;
  responsable?: string | null;
  sedeId?: string | null;
  grupoId?: string | null;
  jugadorId?: string | null;
  registradoPor?: string | null;
  flujo?: string;
  /** Módulo: ACADEMIA | TORNEO | CURSO_VERANO */
  origen?: string | null;
  createdAt?: string;
  notaPago?: unknown;
  /** Mes de adeudo dirigido (YYYY-MM). */
  mesAplicado?: string | null;
  /** Descuento embebido en el cobro. */
  montoDescuento?: number | null;
}

export interface ApiAlertaAuditoria {
  jugadorId: string;
  jugadorNombre: string;
  grupoId: string;
  grupoNombre: string;
  sedeId: string;
  sedeNombre: string;
  nivel: 'rojo' | 'amarillo' | 'verde';
  asistenciasEnPeriodo: number;
  ultimaAsistencia?: string | null;
  pagoEnPeriodo: boolean;
  montoUltimoPago?: number | null;
}

export interface ApiAuditoriaResponse {
  resumen: {
    periodo: { desde: string; hasta: string };
    totalJugadoresConAsistencia: number;
    alertasRojas: number;
    alertasAmarillas: number;
    alertasVerdes: number;
    totalFiltrado: number;
  };
  alertas: ApiAlertaAuditoria[];
}

const ALUMNO_MOV_TIPOS = new Set([
  'pago',
  'descuento',
  'ingreso',
  'mensualidad',
  'inscripcion',
]);

const SECCION_TO_API_TIPO: Record<SeccionContable, string> = {
  nomina: 'ingreso',
  gasto: 'egreso',
  gasto_corporativo: 'egreso',
  aportacion: 'aportacion',
  retiro_efectivo: 'retiro',
};

export function isoDateOnly(value: string): string {
  return value.slice(0, 10);
}

/** Valores aceptados por POST /asistencia (Swagger: JugadorAsistenciaItem). */
export type EstadoAsistenciaApi = 'presente' | 'falta';

export function toEstadoAsistenciaApi(estado: string): EstadoAsistenciaApi {
  if (estado === 'presente' || estado === 'justificado') return 'presente';
  return 'falta';
}

function mapNivelToTipoAlerta(nivel: string): TipoAlertaAuditoria {
  switch (nivel) {
    case 'rojo':
      return 'asistio_sin_pago';
    case 'amarillo':
      return 'pago_sin_asistencia';
    case 'verde':
      return 'al_corriente';
    default:
      return 'sin_actividad';
  }
}

function inferSeccionFromMovimiento(m: ApiMovimiento): SeccionContable {
  if (m.tipo === 'aportacion') return 'aportacion';
  if (m.tipo === 'retiro') return 'retiro_efectivo';
  if (m.flujo === 'egreso' || m.tipo === 'egreso' || m.tipo === 'gasto') return 'gasto';
  return 'nomina';
}

function mapApiTipoToAlumnoTipo(tipo: string): TipoMovimiento {
  return tipo === 'descuento' ? 'descuento' : 'pago';
}

export function mesToDateRange(mes: string): { fechaDesde: string; fechaHasta: string } {
  const [yearStr, monthStr] = mes.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const lastDay = new Date(year, month, 0).getDate();
  return {
    fechaDesde: `${mes}-01`,
    fechaHasta: `${mes}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function mapApiSede(s: ApiSede): Sede {
  const ciudadMatch = s.direccion?.match(/,\s*([^,]+)$/);
  const fromNombre = s.nombre.replace(/^Sede\s+/i, '').split(' - ')[0]?.trim();
  const num = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  return {
    id: s.id,
    nombre: s.nombre,
    ciudad: ciudadMatch?.[1]?.trim() || fromNombre || '',
    direccion: s.direccion || '',
    activo: s.activo !== false,
    fechaActivacion: s.fechaActivacion ?? null,
    fechaDesactivacion: s.fechaDesactivacion ?? null,
    bajaRegistro: parseBajaRegistro(s.bajaRegistro),
    precioInscripcionCv: num(s.precioInscripcionCv),
    precioSemanalCv: num(s.precioSemanalCv),
    precioDiarioCv: num(s.precioDiarioCv),
  };
}

export function mapApiGrupo(g: ApiGrupo): Grupo {
  const horarioMatch = g.nombre.match(/Matutino|Vespertino|Verano/i);
  const categoriaMatch = g.nombre.match(/Sub-\d+|Femenil|Iniciaci[oó]n|Verano/i);
  return {
    id: g.id,
    nombre: g.nombre,
    sedeId: g.sedeId,
    categoria: categoriaMatch?.[0] || g.nombre,
    horario: horarioMatch?.[0] || '',
    activo: g.activo !== false,
    fechaActivacion: g.fechaActivacion ?? null,
    fechaDesactivacion: g.fechaDesactivacion ?? null,
    bajaRegistro: parseBajaRegistro(g.bajaRegistro),
  };
}

/** El input type=date solo acepta YYYY-MM-DD. La API manda un ISO con hora. */
function fechaNacimientoDia(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = String(value).trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] ?? null;
}

export function mapApiJugador(j: ApiJugador, index: number): Jugador {
  const nombreCompleto = [j.nombre, j.apellido].filter(Boolean).join(' ');
  const tipoMiembro =
    j.tipoMiembro === 'SOCIO' || j.tipoMiembro === 'EXTERNO' ? j.tipoMiembro : null;
  const estatusInscripcion =
    j.estatusInscripcion === 'INSCRITO' ||
    j.estatusInscripcion === 'BAJA' ||
    j.estatusInscripcion === 'PERMISO' ||
    j.estatusInscripcion === 'NA'
      ? j.estatusInscripcion
      : null;
  const justificacion =
    j.justificacion === 'NO_APLICA' ||
    j.justificacion === 'PERMISO' ||
    j.justificacion === 'LESION' ||
    j.justificacion === 'INGRESO_TARDIO'
      ? j.justificacion
      : 'NO_APLICA';
  const uj = j.ultimaJustificacionPago;
  const ultimaJustificacionPago =
    uj && uj.comentarios
      ? {
          id: uj.id,
          mes: uj.mes ?? '',
          tipo: (uj.tipo === 'PERMISO' ||
          uj.tipo === 'LESION' ||
          uj.tipo === 'INGRESO_TARDIO' ||
          uj.tipo === 'NO_APLICA'
            ? uj.tipo
            : justificacion) as TipoJustificacionAlumno,
          comentarios: uj.comentarios,
          porcentajeDescuento: uj.porcentajeDescuento,
          monto: uj.monto,
          justificadoPor: uj.justificadoPor ?? null,
          justificadoEn: uj.justificadoEn,
        }
      : null;
  return {
    id: j.id,
    nombre: nombreCompleto,
    apellido: j.apellido,
    numero: j.numero ?? index + 1,
    numeroCliente: j.numeroCliente ?? null,
    numeroUsuario: j.numeroUsuario != null ? Number(j.numeroUsuario) : null,
    posicion: 'Medio',
    grupoId: j.grupoId ?? '',
    estatusPago: j.estatusPago,
    fotoUrl: j.fotoUrl ?? null,
    fechaNac: fechaNacimientoDia(j.fechaNac),
    tipoMiembro,
    padreTutor: j.padreTutor ?? null,
    padreTutorEmail: j.padreTutorEmail ?? null,
    padreTutor2: j.padreTutor2 ?? null,
    padreTutor2Telefono: j.padreTutor2Telefono ?? null,
    padreTutor2Email: j.padreTutor2Email ?? null,
    telefono: j.telefono ?? null,
    clasificacionEP: j.clasificacionEP ?? null,
    estatusInscripcion,
    justificacion,
    justificacionVigenteMes: j.justificacionVigenteMes ?? null,
    ingresoTardio: j.ingresoTardio === true,
    ligaLocalPerdonada: j.ligaLocalPerdonada === true,
    ultimaJustificacionPago,
    esPrueba: j.esPrueba === true,
    activo: j.activo !== false,
    fechaActivacion: j.fechaActivacion ?? null,
    fechaDesactivacion: j.fechaDesactivacion ?? null,
    bajaRegistro: parseBajaRegistro(j.bajaRegistro),
  };
}

export function mapApiJugadorConFoto(j: ApiJugadorConFoto, index: number): Jugador {
  return mapApiJugador(j, index);
}

export function parseVentanaAsistencia(raw?: ApiVentanaAsistencia | null): VentanaEdicionAsistencia {
  const v = raw ?? {};
  const hd = v.horarioDelDia;
  return {
    enHorarioEntrenamiento: v.enHorarioEntrenamiento === true,
    editable: v.editable === true,
    puedeDesbloquear: v.puedeDesbloquear === true,
    usaHorarioGrupo: v.usaHorarioGrupo === true,
    horarioDelDia:
      hd && hd.horaInicio && hd.horaFin
        ? { horaInicio: String(hd.horaInicio).slice(0, 5), horaFin: String(hd.horaFin).slice(0, 5) }
        : null,
  };
}

export function mapAsistenciaConsulta(data: ApiAsistenciaResponse): AsistenciaConsulta {
  const ventana = parseVentanaAsistencia(data.ventana);
  const registro = mapApiAsistencia(data);
  return { registro, ventana };
}

export function mapApiAsistencia(
  data: ApiAsistenciaResponse | ApiPostAsistenciaResponse
): RegistroAsistencia | null {
  // POST /asistencia — { grupoId, fecha, claseId, jugadores[], bloqueado }
  if ('claseId' in data && 'jugadores' in data && !('clase' in data)) {
    const post = data as ApiPostAsistenciaResponse;
    return {
      id: post.claseId,
      grupoId: post.grupoId,
      fecha: isoDateOnly(post.fecha),
      creadoPor: post.creadoPor,
      creadoEn: new Date().toISOString(),
      jugadores: post.jugadores.map((j) => ({
        jugadorId: j.jugadorId,
        estado: normalizarEstadoBinario(j.estado),
      })),
      bloqueado: post.bloqueado,
      bloqueadoEn: post.bloqueado ? new Date().toISOString() : undefined,
    };
  }

  const get = data as ApiAsistenciaResponse;
  if (!get.clase) return null;

  const jugadoresDesdeLista: JugadorAsistencia[] = (get.jugadores ?? [])
    .filter((j) => j.estado != null && j.estado !== '')
    .map((j) => ({
      jugadorId: j.jugadorId,
      estado: normalizarEstadoBinario(j.estado!),
    }));

  const jugadores: JugadorAsistencia[] =
    (get.registros?.length ?? 0) > 0
      ? get.registros.map((r) => ({
          jugadorId: r.alumnoId,
          estado: r.asistio ? 'presente' : 'ausente',
        }))
      : jugadoresDesdeLista;

  return {
    id: get.clase.id,
    grupoId: get.clase.grupoId,
    fecha: isoDateOnly(get.clase.fecha),
    creadoPor: 'Sistema',
    creadoEn: get.clase.createdAt,
    jugadores,
    bloqueado: get.clase.bloqueada,
    bloqueadoEn: get.clase.bloqueada ? get.clase.createdAt : undefined,
  };
}

export function mapApiHistorialAsistencia(
  grupoId: string,
  items: ApiHistorialAsistenciaItem[]
): RegistroAsistencia[] {
  return items.map((item) => ({
    id: item.id ?? `hist-${item.fecha}`,
    grupoId,
    fecha: isoDateOnly(item.fecha),
    creadoPor: 'Sistema',
    creadoEn: '',
    jugadores: item.jugadores.map((j) => ({
      jugadorId: j.jugadorId,
      estado: normalizarEstadoBinario(j.estado),
    })),
    bloqueado: item.bloqueado ?? item.bloqueada ?? false,
  }));
}

export function mapRegistroToAsistenciaPayload(
  registro: Omit<RegistroAsistencia, 'id' | 'creadoEn'>
): Record<string, unknown> {
  return {
    grupoId: registro.grupoId,
    fecha: registro.fecha,
    creadoPor: registro.creadoPor,
    bloqueado: registro.bloqueado,
    jugadores: registro.jugadores.map((j) => ({
      jugadorId: j.jugadorId,
      estado: toEstadoAsistenciaApi(j.estado),
    })),
  };
}

export function mapApiMovimientoToAlumno(m: ApiMovimiento): MovimientoAlumno {
  const notaRaw = parseNotaPagoResumen(m.notaPago);
  const nota =
    notaRaw &&
    !esNotaEgresoComprobante({
      tipoComprobante: notaRaw.tipoComprobante,
      folio: notaRaw.folio,
      notaUnificadaFolio: notaRaw.notaUnificada?.folio,
    })
      ? notaRaw
      : null;
  const reciboFallback = m.recibo || undefined;
  const reciboEsEgreso = esNotaEgresoComprobante({ folio: reciboFallback });
  return {
    id: m.id,
    jugadorId: m.jugadorId || '',
    grupoId: m.grupoId || '',
    tipo: mapApiTipoToAlumnoTipo(m.tipo),
    concepto: m.concepto,
    monto: m.monto,
    fecha: isoDateOnly(m.fecha),
    registradoPor: m.registradoPor || 'Sistema',
    responsable: m.responsable || m.registradoPor || undefined,
    metodoPago:
      (m.metodoPago as MovimientoAlumno['metodoPago']) ||
      (nota?.metodoPago as MovimientoAlumno['metodoPago']) ||
      undefined,
    recibo: nota?.folio || (reciboEsEgreso ? undefined : reciboFallback),
    creadoEn: m.createdAt || new Date().toISOString(),
    ...(m.mesAplicado && /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m.mesAplicado).trim())
      ? { mesAplicado: String(m.mesAplicado).trim() }
      : {}),
    ...(m.montoDescuento != null && Number(m.montoDescuento) > 0
      ? { montoDescuento: Number(m.montoDescuento) }
      : {}),
    notaPagoId: nota?.id,
    notaUnificadaId: nota?.notaUnificada?.id,
    notaUnificadaFolio: nota?.notaUnificada?.folio,
  };
}

export function isAlumnoMovimiento(m: ApiMovimiento): boolean {
  return Boolean(m.jugadorId) && ALUMNO_MOV_TIPOS.has(m.tipo);
}

/** Registro espejo que el backend agrega junto al cobro real (tipo pago + concepto OTRO). */
function esMovimientoSombraAlumno(m: ApiMovimiento): boolean {
  return (
    m.tipo === 'pago' &&
    (m.concepto === 'OTRO' ||
      String(m.categoria || '').toUpperCase() === 'OTRO')
  );
}

function scoreMovimientoPrincipalAlumno(m: ApiMovimiento): number {
  let score = 0;
  if (m.tipo === 'ingreso' || m.tipo === 'mensualidad') score += 3;
  if (m.tipo === 'pago' && !esMovimientoSombraAlumno(m)) score += 2;
  if (m.concepto && m.concepto !== 'OTRO' && m.concepto !== 'MENSUALIDAD') score += 1;
  return score;
}

/**
 * El API puede persistir el mismo cobro dos veces (ingreso + pago OTRO espejo).
 * Solo en ese par sombra/principal se conserva un movimiento; cobros distintos
 * con la misma fecha y monto (p. ej. dos mensualidades en un solo día) no se fusionan.
 */
function grupoTieneParSombraPrincipal(group: ApiMovimiento[]): boolean {
  if (group.length < 2) return false;
  const tieneSombra = group.some(esMovimientoSombraAlumno);
  const tienePrincipal = group.some((m) => !esMovimientoSombraAlumno(m));
  return tieneSombra && tienePrincipal;
}

export function dedupeMovimientosAlumnoApi(items: ApiMovimiento[]): ApiMovimiento[] {
  const indicesAlumno = items
    .map((m, i) => (isAlumnoMovimiento(m) ? i : -1))
    .filter((i) => i >= 0);
  if (indicesAlumno.length === 0) return items;

  const keptIds = new Set<string>();
  const groups = new Map<string, ApiMovimiento[]>();

  for (const i of indicesAlumno) {
    const m = items[i];
    const mes = String(m.mesAplicado ?? '').trim();
    const key = `${m.jugadorId}|${isoDateOnly(m.fecha)}|${m.monto}|${mes || m.concepto || m.id}`;
    const list = groups.get(key) ?? [];
    list.push(m);
    groups.set(key, list);
  }

  for (const group of groups.values()) {
    if (group.length === 1 || !grupoTieneParSombraPrincipal(group)) {
      for (const m of group) keptIds.add(m.id);
      continue;
    }
    const principales = group.filter((m) => !esMovimientoSombraAlumno(m));
    const pick =
      principales.length > 0
        ? [...principales].sort(
            (a, b) => scoreMovimientoPrincipalAlumno(b) - scoreMovimientoPrincipalAlumno(a)
          )[0]
        : group[0];
    keptIds.add(pick.id);
  }

  return items.filter((m) => !isAlumnoMovimiento(m) || keptIds.has(m.id));
}

export function mapMovimientoToApiPayload(
  movimiento: Omit<MovimientoAlumno, 'id' | 'creadoEn'> & {
    sedeId?: string;
    montoDescuento?: number;
    motivoDescuento?: string;
    grupoCobroId?: string;
    claveAutorizacion?: string;
    requiereAutorizacionDescuento?: boolean;
    tipoJustificacion?: 'PERMISO' | 'LESION' | 'INGRESO_TARDIO';
    comentariosJustificacion?: string;
  }
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    tipo: movimiento.tipo === 'descuento' ? 'descuento' : 'pago',
    concepto: movimiento.concepto,
    monto: movimiento.monto,
    fecha: movimiento.fecha,
    jugadorId: movimiento.jugadorId,
    grupoId: movimiento.grupoId,
    registradoPor: movimiento.registradoPor,
    responsable: movimiento.responsable || movimiento.registradoPor,
  };
  if (movimiento.sedeId) payload.sedeId = movimiento.sedeId;
  payload.metodoPago = movimiento.metodoPago || 'EFECTIVO';
  const montoDesc = Math.max(0, Number(movimiento.montoDescuento) || 0);
  if (movimiento.tipo !== 'descuento' && montoDesc > 0) {
    payload.montoDescuento = montoDesc;
    const motivo = movimiento.motivoDescuento?.trim();
    if (motivo) payload.motivoDescuento = motivo;
  }
  const mes = movimiento.mesAplicado?.trim();
  if (mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
    payload.mesAplicado = mes;
  }
  if (movimiento.grupoCobroId) payload.grupoCobroId = movimiento.grupoCobroId;
  const claveAuth = movimiento.claveAutorizacion?.trim();
  if (claveAuth) payload.claveAutorizacion = claveAuth;
  if (movimiento.requiereAutorizacionDescuento) {
    payload.requiereAutorizacionDescuento = true;
  }
  if (movimiento.tipoJustificacion) payload.tipoJustificacion = movimiento.tipoJustificacion;
  const comentariosJust = movimiento.comentariosJustificacion?.trim();
  if (comentariosJust) payload.comentariosJustificacion = comentariosJust;
  return payload;
}

function parseOrigenMovimiento(
  raw?: string | null
): RegistroFinanciero['origen'] | undefined {
  const v = String(raw ?? '').toUpperCase();
  if (v === 'TORNEO') return 'TORNEO';
  if (v === 'CURSO_VERANO') return 'CURSO_VERANO';
  if (v === 'ACADEMIA') return 'ACADEMIA';
  return undefined;
}

export function mapApiMovimientoToRegistro(m: ApiMovimiento): RegistroFinanciero {
  const clave = m.clave || undefined;
  return {
    id: m.id,
    sedeId: m.sedeId || '',
    seccion: inferSeccionFromMovimiento(m),
    fecha: isoDateOnly(m.fecha),
    clave,
    nombre: m.nombre || undefined,
    concepto: m.concepto,
    conceptoPresetId: inferPresetIdDesdeClave(clave),
    monto: m.monto,
    recibo: m.recibo || undefined,
    responsable: m.responsable || undefined,
    metodoPago: (m.metodoPago as RegistroFinanciero['metodoPago']) || undefined,
    registradoPor: m.registradoPor || 'Sistema',
    creadoEn: m.createdAt || new Date().toISOString(),
    origen: parseOrigenMovimiento(m.origen),
  };
}

export function mapRegistroToApiPayload(
  registro: Omit<RegistroFinanciero, 'id' | 'creadoEn'>
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    tipo: SECCION_TO_API_TIPO[registro.seccion],
    concepto: registro.concepto,
    monto: registro.monto,
    fecha: registro.fecha,
    sedeId: registro.sedeId,
    registradoPor: registro.registradoPor,
  };
  if (registro.clave) payload.clave = registro.clave;
  if (registro.nombre) payload.nombre = registro.nombre;
  if (registro.recibo) payload.recibo = registro.recibo;
  if (registro.responsable) payload.responsable = registro.responsable;
  if (registro.metodoPago) payload.metodoPago = registro.metodoPago;
  if (registro.origen) payload.origen = registro.origen;
  if (registro.conceptoDetalle?.trim()) payload.conceptoDetalle = registro.conceptoDetalle.trim();
  return payload;
}

export function seccionToApiTipo(seccion: SeccionContable): string {
  return SECCION_TO_API_TIPO[seccion];
}

export function mapApiAuditoria(
  data: ApiAuditoriaResponse,
  mes: string,
  opts?: { soloAlertas?: boolean; busqueda?: string }
): InformeAuditoria {
  let filas = data.alertas.map((a, index) => ({
    jugadorId: a.jugadorId,
    jugadorNombre: a.jugadorNombre,
    numero: index + 1,
    grupoId: a.grupoId,
    grupoNombre: a.grupoNombre,
    sedeId: a.sedeId,
    sedeNombre: a.sedeNombre,
    asistenciasMes: a.asistenciasEnPeriodo,
    ultimaAsistencia: a.ultimaAsistencia ? isoDateOnly(a.ultimaAsistencia) : undefined,
    pagosMes: a.pagoEnPeriodo ? 1 : 0,
    montoPagadoMes: a.montoUltimoPago ?? 0,
    tipoAlerta: mapNivelToTipoAlerta(a.nivel),
  }));

  if (opts?.soloAlertas) {
    filas = filas.filter((f) => f.tipoAlerta !== 'al_corriente' && f.tipoAlerta !== 'sin_actividad');
  }

  if (opts?.busqueda) {
    const q = opts.busqueda.toLowerCase();
    filas = filas.filter(
      (f) =>
        f.jugadorNombre.toLowerCase().includes(q) ||
        f.grupoNombre.toLowerCase().includes(q) ||
        f.sedeNombre.toLowerCase().includes(q)
    );
  }

  const total = data.resumen.totalFiltrado || filas.length;
  const alCorriente = data.resumen.alertasVerdes;
  const porcentajeCumplimiento =
    total > 0 ? Math.round((alCorriente / total) * 100) : 0;

  return {
    filas,
    resumen: {
      mes,
      totalAlumnos: total,
      alertasRojas: data.resumen.alertasRojas,
      alertasAmarillas: data.resumen.alertasAmarillas,
      alCorriente,
      porcentajeCumplimiento,
    },
  };
}
