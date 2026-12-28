import { getStoredToken } from '../auth/sessionExpiry';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Sede,
  Grupo,
  Jugador,
  RegistroAsistencia,
  AsistenciaConsulta,
  VentanaEdicionAsistencia,
  MovimientoAlumno,
  RegistroFinanciero,
  InformeAuditoria,
  EstimacionVentasInforme,
  EstadoResultadosOperativoInforme,
  ApiLog,
  User,
  AuthResponse,
  Role,
  HojaEquipoTorneo,
  PagoTorneoRealizado,
  TorneoBusquedaResultado,
  MetodoPago,
} from '../types';
import { MOCK_SEDES, MOCK_GRUPOS, MOCK_JUGADORES, INITIAL_REGISTROS } from '../mockData';
import type { EstadoBinario } from '../utils/asistenciaHistorial';
import { filtrarMockTorneosBusqueda, getMockHojaEquipo } from '../mockTorneos';
import { calcularAlertasAuditoria } from '../utils/auditoria';
import {
  calcularAdeudosAlumnoLocal,
  mesActualIso,
  rangoMesesAdeudo,
  type ResumenAdeudosAlumno,
  type JustificacionAdeudoListItem,
  type JustificacionAdeudoRegistro,
} from '../utils/adeudosAlumno';
import { calcularEstimacionVentas } from '../utils/estimacionVentas';
import {
  calcularEstadoResultadosOperativo,
  ultimosMeses,
} from '../utils/estadoResultadosOperativo';
import { rangoSemanaISO } from '../utils/semanaISO';
import {
  CLAVES_EGRESO,
  CLAVES_EGRESO_CORPORATIVO,
  CLAVES_INGRESO,
  esEgresoNominaCoaches,
  getLocalTodayISO,
} from '../constants/pagos';
import {
  ApiAsistenciaResponse,
  ApiPostAsistenciaResponse,
  ApiHistorialAsistenciaItem,
  ApiAuditoriaResponse,
  ApiGrupo,
  ApiJugador,
  ApiJugadorConFoto,
  ApiMovimiento,
  ApiSede,
  isAlumnoMovimiento,
  mapApiAsistencia,
  mapAsistenciaConsulta,
  parseVentanaAsistencia,
  mapApiHistorialAsistencia,
  mapApiAuditoria,
  mapApiGrupo,
  mapApiJugador,
  mapApiJugadorConFoto,
  mapApiMovimientoToAlumno,
  mapApiMovimientoToRegistro,
  mapApiSede,
  mapMovimientoToApiPayload,
  dedupeMovimientosAlumnoApi,
  mapRegistroToApiPayload,
  mapRegistroToAsistenciaPayload,
  mesToDateRange,
  seccionToApiTipo,
} from './mappers';
import {
  ApiCuadreEfectivoResponse,
  ApiUtilidadEstimadaResponse,
  ApiVentasResumenResponse,
  mapDashboardToEstimacionVentas,
} from './ventasMappers';
import {
  ApiEgresoCorporativoItem,
  ApiEgresosCorporativosResumen,
  ClaveCorporativaCatalogo,
  EgresosCorporativosResumenInforme,
  mapApiEgresoCorporativoItemToRegistro,
  mapApiEgresoCorporativoToRegistro,
  mapRegistroToEgresoCorporativoPayload,
  parseClavesCorporativasResponse,
  parseEgresosCorporativosResumen,
  CLAVES_EGRESO_CORPORATIVO_API,
} from './egresosCorporativosMappers';
import {
  buildMontosUpdatePayload,
  ClaveIngresoMonto,
  CLAVES_INGRESO_MONTOS_ENDPOINT,
  mockClavesIngresoMontosIniciales,
  mockMontosClaveIngresoResponse,
  mockMontosClaveIngresoResponseFromFlat,
  MontosClaveIngresoInforme,
  parseClavesIngresoMontosResponse,
} from './clavesIngresoMontosMappers';
import {
  buildDescuentosMontosUpdatePayload,
  DESCUENTOS_MONTOS_ENDPOINT,
  DESCUENTOS_TIPOS_ENDPOINT,
  DescuentoMonto,
  DescuentoMontoInput,
  mockDescuentosMontosIniciales,
  mockMontosDescuentoResponse,
  mockMontosDescuentoResponseFromFlat,
  mockTiposDescuentoIniciales,
  MontosDescuentoInforme,
  parseDescuentosMontosResponse,
  parseTiposDescuentoResponse,
  TipoDescuento,
} from './descuentosMontosMappers';
import {
  buildTorneosMontosUpdatePayload,
  mockMontosTorneoResponse,
  mockMontosTorneoResponseFromFlat,
  mockTiposTorneoIniciales,
  mockTorneosMontosIniciales,
  MontosTorneoInforme,
  parseTiposTorneoResponse,
  parseTorneosMontosResponse,
  TipoTorneoCatalogo,
  TORNEOS_MONTOS_ENDPOINT,
  TORNEOS_TIPOS_ENDPOINT,
  TorneoMonto,
} from './torneosMontosMappers';
import {
  buildTorneosDescuentosMontosUpdatePayload,
  ClaveIngresoTorneo,
  DESCUENTOS_TORNEOS_CLAVES_ENDPOINT,
  DESCUENTOS_TORNEOS_MONTOS_ENDPOINT,
  mockClavesDescuentoTorneoIniciales,
  mockMontosTorneoDescuentoResponse,
  mockMontosTorneoDescuentoResponseFromFlat,
  mockTorneosDescuentosMontosIniciales,
  MontosTorneoDescuentoInforme,
  parseClavesDescuentoTorneoResponse,
  parseTorneosDescuentosMontosResponse,
  TorneoDescuentoMonto,
  TorneoDescuentoMontoInput,
} from './torneosDescuentosMontosMappers';
import {
  buildComparacionFromEstados,
  buildPostChequeoPayload,
  CHEQUEO_ASISTENCIA_ENDPOINT,
  CHEQUEO_RESUMEN_MENSUAL_ENDPOINT,
  ChequeoAsistenciaConsulta,
  ChequeoAsistenciaGuardado,
  ComentarioChequeo,
  fromEstadoChequeoApi,
  parseChequeoAsistenciaConsulta,
  parseChequeoAsistenciaGuardado,
  parseComentarioChequeo,
  parseResumenChequeoMensual,
  ResumenChequeoMensual,
  toEstadoChequeoApi,
} from './chequeoAsistenciaMappers';
import {
  INPUTS_ENDPOINT,
  InputConfigurable,
  parseInput,
  parseInputsResponse,
} from './inputsMappers';
import {
  OUTPUTS_ENDPOINT,
  OutputConfigurable,
  parseOutput,
  parseOutputsResponse,
} from './outputsMappers';
import {
  parseReplicarVariablesSedeResult,
  type ReplicarVariablesSedePayload,
  type ReplicarVariablesSedeResult,
} from './variablesSedeMappers';
import {
  DESEMPENO_COACHES_ENDPOINT,
  parseDesempenoCoachItem,
  parseDesempenoCoachesResult,
  type DesempenoCoachItem,
  type DesempenoCoachesResult,
} from './desempenoCoachesMappers';
import {
  TEMPORADAS_ENDPOINT,
  parseTemporada,
  parseTemporadas,
  type Temporada,
} from './temporadasMappers';
import {
  ESTADO_RESULTADOS_ESPERADOS_ENDPOINT,
  EstadoResultadosEsperados,
  parseEstadoResultadosEsperados,
} from './estadoResultadosEsperadosMappers';
import {
  AUTH_ME_ENDPOINT,
  MiPerfil,
  parseMiPerfil,
  UpdateMiPasswordPayload,
} from './perfilMappers';
import {
  buildPostPagoTorneoPayload,
  parseBusquedaTorneosResponse,
  parseHojaEquipoResponse,
  parsePagoTorneoResponse,
  PostPagoTorneoEquipoPayload,
} from './torneosMappers';
import {
  ApiCajaFinalResponse,
  CajaFinalInforme,
  mapCajaFinalResponse,
} from './cajaMappers';
import {
  ApiRolUsuario,
  MOCK_PERMISOS_CATALOGO,
  mockUsuariosAdminIniciales,
  parsePermisosCatalogo,
  parseUsuarioAdmin,
  parseUsuariosAdminList,
  permisosDefectoRol,
  PermisoCatalogoItem,
  CreateUsuarioAdminPayload,
  UpdatePermisosUsuarioPayload,
  UpdateUsuarioAdminPayload,
  UsuarioAdmin,
} from './adminUsuariosMappers';
import {
  parseUsuariosCoachesResponse,
  USUARIOS_COACHES_ENDPOINT,
  type UsuarioCoach,
} from './usuariosCoachesMappers';
import {
  CreateClavePayload,
  CreateTorneoPayload,
  parseTorneoCatalogo,
  parseTorneosListResponse,
} from './catalogoMappers';
import {
  ImportJugadoresResult,
  parseImportJugadoresResponse,
} from './jugadoresImportMappers';
import {
  DeudoresAcademiaQuery,
  DeudoresAcademiaResult,
  parseDeudoresAcademia,
} from './deudoresAcademiaMappers';
import {
  DeudoresTorneoQuery,
  DeudoresTorneoResult,
  parseDeudoresTorneo,
} from './deudoresTorneoMappers';
import {
  parseDeudoresCursoVerano,
  type DeudoresCursoVeranoQuery,
  type DeudoresCursoVeranoResult,
} from './deudoresCursoVeranoMappers';
import { calcularDeudoresCursoVeranoLocal } from '../utils/calcularDeudoresCursoVerano';
import {
  AsignarAlumnoEquipoPayload,
  AsignarJugadorEquipoPayload,
  CreateEquipoPayload,
  CreateJugadorMayorPayload,
  EquipoTorneo,
  EquipoTorneoDetalle,
  JugadorMayor,
  MiembroAlumno,
  MiembroJugadorMayor,
  TorneoConEquipos,
  UpdateEquipoPayload,
  parseAlumnosEquipoList,
  parseEquipoDetalle,
  parseEquipoTorneo,
  parseJugadorMayor,
  parseJugadoresEquipoList,
  parseJugadoresMayoresList,
  parseTorneoConEquipos,
} from './equiposMappers';
import {
  TORNEOS_INGRESOS_ENDPOINT,
  parseIngresosTorneo,
  type IngresosTorneoResult,
} from './torneosIngresosMappers';
import {
  CURSOS_VERANO_ENDPOINT,
  parseCursoVerano,
  parseCursosVerano,
  parseInscripcionesCursoResult,
  parseInscripcionCurso,
  parseMovimientosCurso,
  parseGastosCurso,
  parseIngresosCurso,
  parseCopiarAlumnosResult,
  parseMovimientoCurso,
  type CursoVerano,
  type InscripcionCursoVerano,
  type InscripcionesCursoResult,
  type InscripcionCursoVeranoBusqueda,
  type MovimientosCursoResult,
  type GastosCursoResult,
  type IngresosCursoResult,
  type MovimientosCursoQueryParams,
  type CopiarAlumnosResult,
  type EstatusInscripcionCurso,
  type ModalidadAsistenciaVerano,
  type MovimientoCursoVerano,
} from './cursosVeranoMappers';
import {
  CURSO_VERANO_ESTADO_ESPERADO_ENDPOINT,
  CURSO_VERANO_RESUMEN_FINANCIERO_ENDPOINT,
  parsePagosCursoVerano,
  parseAlumnosAcademiaCursoBusqueda,
  parseDescuentosCursoVerano,
  parseVariablesCursoVerano,
  parseVariableCursoVerano,
  parseEstadoResultadosEsperadosCurso,
  parseResumenFinancieroCursoVerano,
  parseAdeudosInscritoCurso,
  parseRegistrarPagoCursoResult,
  parseGrupoCobroCursoVerano,
  type PagoCursoVerano,
  type AdeudosInscritoCursoVerano,
  type RegistrarPagoCursoResult,
  type GrupoCobroCursoVerano,
  type AlumnoAcademiaCursoBusqueda,
  type DescuentoCursoVerano,
  type VariableCursoVerano,
  type EstadoResultadosEsperadosCurso,
  type ResumenFinancieroCursoVerano,
  type ConceptoPagoCursoVerano,
  type CopiarAlumnoCursoItem,
  enriquecerPagosCursoConNotas,
} from './cursoVeranoExtrasMappers';
import {
  parseAutorizacionesClaveCancelacion,
  parseAutorizacionClaveCancelacion,
  parseCancelarPagoResult,
  parseClaveGenerada,
  type AutorizacionClaveCancelacion,
  type CancelarPagoResult,
  type ClaveGenerada,
  type EstadoAutorizacionClave,
  type TipoPagoCancelable,
} from './clavesCancelacionMappers';
import {
  NOTAS_PAGO_ENDPOINT,
  parseNotaPago,
  parseNotaPagoResumen,
  parseNotaPagoUnificada,
  parseNotasPago,
  type ListNotasPagoFilters,
  type ListNotasUnificadasFilters,
  type NotaPago,
  type NotasPagoMultiplesRequest,
  type OrigenNotaPago,
} from './notasPagoMappers';
import { enriquecerNotaConDesglose, type LineaCobroMultiple } from '../utils/cobroMultiple';
import {
  HORARIOS_ENTRENAMIENTO_ENDPOINT,
  parseHorariosEntrenamiento,
  type HorariosEntrenamientoConsulta,
  type HorarioEntrenamientoPayload,
  type HorarioEntrenamientoSlot,
} from './horariosEntrenamientoMappers';
import { calcularVentanaMock } from '../utils/horariosEntrenamiento';
import {
  mockAdeudosPortal,
  mockFaltasPortal,
  mockHijosPortalDemo,
  parseHijosPortal,
  parseResumenFaltasPortal,
  type HijoPortal,
  type ResumenFaltasPortal,
} from './portalPadresMappers';
import {
  assertValidSessionToken,
  handleAuthHttpFailure,
} from '../auth/sessionExpiry';

const ADMIN_USUARIOS_STORAGE_KEY = 'admin_usuarios';

function getMockAdminUsuarios(): UsuarioAdmin[] {
  const stored = localStorage.getItem(`${STORAGE_PREFIX}${ADMIN_USUARIOS_STORAGE_KEY}`);
  if (stored) {
    return parseUsuariosAdminList(JSON.parse(stored));
  }
  const initial = mockUsuariosAdminIniciales();
  localStorage.setItem(`${STORAGE_PREFIX}${ADMIN_USUARIOS_STORAGE_KEY}`, JSON.stringify(initial));
  return initial;
}

function setMockAdminUsuarios(usuarios: UsuarioAdmin[]) {
  localStorage.setItem(`${STORAGE_PREFIX}${ADMIN_USUARIOS_STORAGE_KEY}`, JSON.stringify(usuarios));
}

// Configurable global API states stored in localStorage for state-preservation
export const STORAGE_PREFIX = 'betis_mexico_';

const defaultSettings = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL as string,
  modoMock: false,
};

export const LOGIN_ENDPOINT = '/api/v1/auth/login';
export const REGISTER_ENDPOINT = '/api/v1/auth/register';
export const ASISTENCIA_HISTORIAL_ENDPOINT = '/api/v1/asistencia/historial';
export const ASISTENCIA_ENDPOINT = '/asistencia';

export type ApiRol = 'ADMIN' | 'CONTADOR' | 'COORDINADOR';

export interface ApiEnvelope<T> {
  status: 'success' | 'error';
  message?: string;
  data?: T;
}

/** Normaliza `message` del API (string, array NestJS, u objeto anidado). */
export function extractApiErrorMessage(responseData: unknown, fallback: string): string {
  if (responseData == null) return fallback;
  if (typeof responseData === 'string' && responseData.trim()) return responseData.trim();
  if (typeof responseData !== 'object') return fallback;
  const o = responseData as Record<string, unknown>;
  const raw = o.message ?? o.error ?? o.detalle ?? o.detail;
  if (Array.isArray(raw)) {
    const parts = raw
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object' && 'message' in (item as object)) {
          return String((item as { message: unknown }).message ?? '').trim();
        }
        return String(item ?? '').trim();
      })
      .filter(Boolean);
    return parts.length > 0 ? parts.join('\n') : fallback;
  }
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  if (raw && typeof raw === 'object') return extractApiErrorMessage(raw, fallback);
  // Zod u otros: errors: [{ field, message }]
  if (Array.isArray(o.errors) && o.errors.length > 0) {
    const parts = o.errors
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object' && 'message' in (item as object)) {
          return String((item as { message: unknown }).message ?? '').trim();
        }
        return '';
      })
      .filter(Boolean);
    if (parts.length > 0) return parts.join('\n');
  }
  return fallback;
}

export interface ApiUsuario {
  id: string;
  email: string;
  nombre: string;
  rol: string;
  sedeId?: string | null;
  permisos?: string[];
  esSuperUsuario?: boolean;
}

export interface HealthStatus {
  status: string;
  timestamp?: string;
  environment?: string;
  uptime?: string;
}

export interface ApiClaveCatalogo {
  id: string;
  clave: string;
  categoria?: string;
  descripcion: string;
  /** ACADEMIA | TORNEO | AMBOS — dónde aparece en cobro. */
  ambito?: 'ACADEMIA' | 'TORNEO' | 'AMBOS';
  activo: boolean;
  montoSugerido?: number;
  clasificacionId?: string;
  clasificacionNombre?: string;
  bajaRegistro?: import('../types').RegistroBajaCatalogo | null;
}

export interface MovimientosCategorias {
  tipos: string[];
  categoriasIngreso: string[];
  categoriasEgreso: string[];
  clavesIngreso?: ApiClaveCatalogo[];
  clavesEgreso?: ApiClaveCatalogo[];
  metodosPago?: string[];
}

export interface VentasQueryParams {
  sedeId?: string;
  fechaDesde?: string;
  fechaHasta?: string;
}

export interface CajaFinalQueryParams {
  sedeId?: string;
  fecha?: string;
}

export interface CorteDiarioQueryParams {
  sedeId: string;
  /** Día único (si no se envía rango). */
  fecha?: string;
  fechaDesde?: string;
  fechaHasta?: string;
  origen?: 'ACADEMIA' | 'CURSO_VERANO' | 'TORNEO' | 'RENTA_CANCHA' | 'TODOS';
  modulos?: Array<'ACADEMIA' | 'TORNEO' | 'CURSO_VERANO' | 'RENTA_CANCHA'>;
}

export function mapApiRolToAppRol(apiRol: string): Role {
  switch (apiRol.toUpperCase()) {
    case 'ADMIN':
      return 'administrador';
    case 'COORDINADOR':
      return 'coordinador';
    case 'CAJERO':
      return 'cajero';
    case 'CONTADOR':
      return 'contador';
    case 'GERENTE_ZONA':
      return 'gerente_zona';
    case 'ENTRENADOR':
      return 'entrenador';
    case 'PADRE':
    case 'TUTOR':
    case 'CLIENTE':
      return 'padre';
    default:
      return 'entrenador';
  }
}

export function mapAppRolToApiRol(rol: Role): ApiRol {
  switch (rol) {
    case 'administrador':
      return 'ADMIN';
    case 'coordinador':
      return 'COORDINADOR';
    default:
      return 'COORDINADOR';
  }
}

export function mapApiRolToApiRolUsuario(rol: string): ApiRolUsuario {
  const s = rol.toUpperCase();
  const roles: ApiRolUsuario[] = [
    'ADMIN',
    'CONTADOR',
    'COORDINADOR',
    'ENTRENADOR',
    'CAJERO',
    'GERENTE_ZONA',
    'PADRE',
  ];
  if (s === 'TUTOR' || s === 'CLIENTE' || s === 'PADRE') return 'PADRE';
  return roles.includes(s as ApiRolUsuario) ? (s as ApiRolUsuario) : 'COORDINADOR';
}

export function permisosSesionDesdeApi(usuario: ApiUsuario): string[] {
  if (Array.isArray(usuario.permisos) && usuario.permisos.length > 0) {
    return usuario.permisos.map(String);
  }
  return permisosDefectoRol(mapApiRolToApiRolUsuario(usuario.rol));
}

export function mapApiUsuarioToUser(usuario: ApiUsuario): User {
  return {
    id: usuario.id,
    nombre: usuario.nombre,
    email: usuario.email,
    rol: mapApiRolToAppRol(usuario.rol),
    sedeId: usuario.sedeId ?? undefined,
    permisos: permisosSesionDesdeApi(usuario),
    esSuperUsuario: usuario.esSuperUsuario === true,
  };
}

export function enrichMockSessionUser(user: User): User {
  const admin = getMockAdminUsuarios().find(
    (u) => u.email.toLowerCase() === user.email.toLowerCase()
  );
  const apiRol = admin?.rol ?? mapApiRolToApiRolUsuario(user.rol.toUpperCase());
  const permisos = admin?.permisos?.length
    ? admin.permisos
    : permisosDefectoRol(apiRol);
  return {
    ...user,
    rol: mapApiRolToAppRol(apiRol),
    permisos,
  };
}

function normalizeSettings(raw: Partial<typeof defaultSettings>) {
  const settings = { ...defaultSettings, ...raw };
  if (settings.apiBaseUrl.endsWith('/api')) {
    settings.apiBaseUrl = settings.apiBaseUrl.replace(/\/api\/?$/, '');
  }
  return settings;
}

// Initialize configuration
const getSettings = () => {
  if (!import.meta.env.DEV) {
    return { ...defaultSettings, modoMock: false };
  }
  const saved = localStorage.getItem(`${STORAGE_PREFIX}settings`);
  if (saved) {
    try {
      return normalizeSettings(JSON.parse(saved));
    } catch {
      return defaultSettings;
    }
  }
  return defaultSettings;
};

export let CONFIG = getSettings();

export const getApiConfig = () => CONFIG;
export const setApiConfig = (newConfig: typeof CONFIG) => {
  if (!import.meta.env.DEV) {
    CONFIG = { ...defaultSettings, modoMock: false };
    return;
  }
  CONFIG = normalizeSettings({ ...CONFIG, ...newConfig });
  localStorage.setItem(`${STORAGE_PREFIX}settings`, JSON.stringify(CONFIG));
  window.dispatchEvent(new CustomEvent('betis_config_changed'));
};

// Usuarios demo siempre disponibles en modo Mock (se sincronizan en cada carga)
const DEFAULT_MOCK_USERS: User[] = [
  { id: 'usr-1', nombre: 'Entrenador Joaquín Díaz', email: 'joaquin@betis.mx', rol: 'entrenador', sedeId: 'sede-cdmx' },
  { id: 'usr-2', nombre: 'Coord. Sofía Reyes', email: 'sofia@betis.mx', rol: 'coordinador', sedeId: 'sede-gdl' },
  { id: 'usr-3', nombre: 'Dueño / Administrador', email: 'dueno@betis.mx', rol: 'administrador' },
  { id: 'usr-4', nombre: 'Administrador General', email: 'admin@filial.com', rol: 'administrador' },
  {
    id: 'usr-padre-1',
    nombre: 'Laura Méndez (madre)',
    email: 'padre@betis.mx',
    rol: 'padre',
    sedeId: 'sede-cdmx',
  },
];

function syncMockUsers(): User[] {
  const key = `${STORAGE_PREFIX}usuarios`;
  let users: User[] = [];
  try {
    const raw = localStorage.getItem(key);
    users = raw ? JSON.parse(raw) : [];
  } catch {
    users = [];
  }

  const byEmail = new Set(users.map((u) => u.email.toLowerCase()));
  let changed = false;
  for (const demo of DEFAULT_MOCK_USERS) {
    if (!byEmail.has(demo.email.toLowerCase())) {
      users.push(demo);
      byEmail.add(demo.email.toLowerCase());
      changed = true;
    }
  }

  if (changed || !localStorage.getItem(key)) {
    localStorage.setItem(key, JSON.stringify(users));
  }
  return users;
}

// Initialize Mock Local Database
const initLocalDatabase = () => {
  syncMockUsers();
  if (!localStorage.getItem(`${STORAGE_PREFIX}asistencias`)) {
    localStorage.setItem(`${STORAGE_PREFIX}asistencias`, JSON.stringify(INITIAL_REGISTROS));
  }
  if (!localStorage.getItem(`${STORAGE_PREFIX}chequeos_asistencia`)) {
    localStorage.setItem(`${STORAGE_PREFIX}chequeos_asistencia`, JSON.stringify([]));
  }
  if (!localStorage.getItem(`${STORAGE_PREFIX}movimientos`)) {
    localStorage.setItem(`${STORAGE_PREFIX}movimientos`, JSON.stringify([]));
  }
  if (!localStorage.getItem(`${STORAGE_PREFIX}justificaciones_adeudo`)) {
    localStorage.setItem(`${STORAGE_PREFIX}justificaciones_adeudo`, JSON.stringify([]));
  }
  if (!localStorage.getItem(`${STORAGE_PREFIX}registros_financieros`)) {
    localStorage.setItem(`${STORAGE_PREFIX}registros_financieros`, JSON.stringify([]));
  }
};

if (import.meta.env.DEV && CONFIG.modoMock) initLocalDatabase();

// In-Memory API Logs for Real-Time diagnostics panel
let apiLogs: ApiLog[] = [];
let logListeners: (() => void)[] = [];

export const getApiLogs = () => apiLogs;
export const clearApiLogs = () => {
  apiLogs = [];
  notifyLogListeners();
};

export const subscribeToLogs = (listener: () => void) => {
  logListeners.push(listener);
  return () => {
    logListeners = logListeners.filter(l => l !== listener);
  };
};

const notifyLogListeners = () => {
  logListeners.forEach(listener => listener());
  // Also dispatch window custom event
  window.dispatchEvent(new CustomEvent('betis_logs_updated'));
};

export const addLog = (
  metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  endpoint: string,
  payload: any,
  respuesta: any,
  exitoso: boolean,
  modoMock: boolean
) => {
  if (!import.meta.env.DEV) return;
  const newLog: ApiLog = {
    id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toLocaleTimeString(),
    metodo,
    endpoint,
    payload,
    respuesta,
    exitoso,
    modoMock,
  };
  apiLogs = [newLog, ...apiLogs].slice(0, 50); // Keep last 50
  notifyLogListeners();
};

// Standalone request helper to bypass any object-context dynamic typing issues
export async function makeRequest<T>(
  metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  endpoint: string,
  payload?: any
): Promise<T> {
  const url = `${CONFIG.apiBaseUrl}${endpoint}`;
  
  // 1. If Mock Mode is Active, Simulate Request
  if (CONFIG.modoMock) {
    return new Promise<T>((resolve, reject) => {
      setTimeout(() => {
        try {
          const data = handleMockRequest(metodo, endpoint, payload);
          addLog(metodo, endpoint, payload, data, true, true);
          resolve(data as T);
        } catch (error: any) {
          addLog(metodo, endpoint, payload, { Error: error.message }, false, true);
          reject(error);
        }
      }, 400); // Realistic network delay
    });
  }

  // 2. Otherwise execute real HTTP request to local swagger/app backend
  try {
    assertValidSessionToken(endpoint);

    const headers: HeadersInit = {
      'Content-Type': 'application/json',
    };
    
    const token = getStoredToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const options: RequestInit = {
      method: metodo,
      headers,
    };

    if (payload && (metodo === 'POST' || metodo === 'PUT' || metodo === 'PATCH')) {
      options.body = JSON.stringify(payload);
    }

    const response = await fetch(url, options);
    
    let responseData: any;
    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      responseData = await response.json();
    } else {
      responseData = await response.text();
    }

    if (!response.ok) {
      const msg = extractApiErrorMessage(
        responseData,
        `HTTP Error ${response.status}: ${response.statusText}`
      );
      if (handleAuthHttpFailure(response.status, endpoint, msg)) {
        throw new Error('Tu sesión expiró. Inicia sesión de nuevo.');
      }
      throw new Error(msg);
    }

    if (
      typeof responseData === 'object' &&
      responseData !== null &&
      'status' in responseData &&
      (responseData as ApiEnvelope<unknown>).status === 'error'
    ) {
      throw new Error(extractApiErrorMessage(responseData, 'Error en la API'));
    }

    const unwrapped = unwrapApiData<T>(responseData);

    addLog(metodo, endpoint, payload, responseData, true, false);
    return unwrapped as T;
  } catch (error: any) {
    addLog(metodo, endpoint, payload, { error: error.message || 'Error de conexión' }, false, false);
    
    // Auto-fallback helper - if direct Swagger call fails because the user is on our sandbox,
    // notify them but optionally proceed with simulated flow so the app works seamlessly.
    console.warn('Real API call failed. Intentionally falling back to simulated flow.', error);
    throw error;
  }
}

export interface RegistrarMovimientoResult {
  movimiento: MovimientoAlumno;
  notaPago?: NotaPago;
}

export interface RegistrarRegistroFinancieroResult {
  registro: RegistroFinanciero;
  notaPago?: NotaPago;
}

export interface RegistrarGastoCursoResult {
  gasto: MovimientoCursoVerano;
  notaPago?: NotaPago;
}

export function mapApiMovimientoItemToRegistro(m: ApiMovimiento & { notaPago?: unknown }): RegistroFinanciero {
  const registro = mapApiMovimientoToRegistro(m);
  const notaResumen = parseNotaPagoResumen(m.notaPago);
  const notaCompleta = notaResumen ? null : parseNotaPago(m.notaPago);
  const nota = notaResumen ?? (notaCompleta
    ? {
        id: notaCompleta.id,
        folio: notaCompleta.folio,
        notaUnificada: notaCompleta.notaUnificada,
      }
    : null);
  const origenNota =
    notaCompleta?.origen ??
    (typeof (m.notaPago as { origen?: string } | null | undefined)?.origen === 'string'
      ? parseOrigenDesdeNota((m.notaPago as { origen?: string }).origen)
      : undefined);
  if (nota || origenNota) {
    return {
      ...registro,
      origen: registro.origen ?? origenNota,
      recibo: nota?.folio ?? registro.recibo,
      notaPagoId: nota?.id ?? registro.notaPagoId,
      notaUnificadaId: nota?.notaUnificada?.id ?? registro.notaUnificadaId,
      notaUnificadaFolio: nota?.notaUnificada?.folio ?? registro.notaUnificadaFolio,
    };
  }
  return registro;
}

function parseOrigenDesdeNota(
  raw?: string | null
): RegistroFinanciero['origen'] | undefined {
  const v = String(raw ?? '').toUpperCase();
  if (v === 'TORNEO') return 'TORNEO';
  if (v === 'CURSO_VERANO') return 'CURSO_VERANO';
  if (v === 'ACADEMIA') return 'ACADEMIA';
  return undefined;
}

/** Descarga binaria (PDF) con autenticación. */
export async function fetchApiBlob(
  endpoint: string,
  query: Record<string, string> = {}
): Promise<Blob> {
  const qs = new URLSearchParams(query).toString();
  const url = `${CONFIG.apiBaseUrl}${endpoint}${qs ? `?${qs}` : ''}`;

  if (CONFIG.modoMock) {
    return new Blob(['Mock PDF — nota de pago'], { type: 'application/pdf' });
  }

  assertValidSessionToken(endpoint);
  const headers: HeadersInit = {};
  const token = getStoredToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const response = await fetch(url, { method: 'GET', headers });
  if (!response.ok) {
    let msg = `HTTP Error ${response.status}`;
    try {
      const json = await response.json();
      if (json?.message) msg = String(json.message);
    } catch {
      /* respuesta no JSON */
    }
    if (handleAuthHttpFailure(response.status, endpoint, msg)) {
      throw new Error('Tu sesión expiró. Inicia sesión de nuevo.');
    }
    throw new Error(msg);
  }
  return response.blob();
}

/** POST JSON que responde con blob (p. ej. PDF unificado). */
export async function fetchApiBlobPost(
  endpoint: string,
  body: unknown,
  query: Record<string, string> = {}
): Promise<Blob> {
  const qs = new URLSearchParams(query).toString();
  const url = `${CONFIG.apiBaseUrl}${endpoint}${qs ? `?${qs}` : ''}`;

  if (CONFIG.modoMock) {
    return new Blob(['Mock PDF — nota unificada'], { type: 'application/pdf' });
  }

  assertValidSessionToken(endpoint);
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
  };
  const token = getStoredToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body ?? {}),
  });
  if (!response.ok) {
    let msg = `HTTP Error ${response.status}`;
    try {
      const json = await response.json();
      if (json?.message) msg = String(json.message);
    } catch {
      /* respuesta no JSON */
    }
    if (handleAuthHttpFailure(response.status, endpoint, msg)) {
      throw new Error('Tu sesión expiró. Inicia sesión de nuevo.');
    }
    throw new Error(msg);
  }
  return response.blob();
}

export function unwrapApiData<T>(responseData: unknown): T {
  if (typeof responseData !== 'object' || responseData === null) {
    return responseData as T;
  }
  if ('status' in responseData && (responseData as ApiEnvelope<unknown>).status === 'error') {
    throw new Error(extractApiErrorMessage(responseData, 'Error en la API'));
  }
  if ('data' in responseData) {
    return (responseData as ApiEnvelope<T>).data as T;
  }
  return responseData as T;
}

/**
 * Envía un POST multipart/form-data al API real (sin Content-Type manual para que
 * el navegador establezca el boundary). Reutilizable para fotos e importaciones.
 */
export async function uploadMultipart<T>(
  endpoint: string,
  build: (form: FormData) => void,
  metodo: 'POST' | 'PATCH' | 'PUT' = 'POST'
): Promise<T> {
  assertValidSessionToken(endpoint);

  const formData = new FormData();
  build(formData);

  const url = `${CONFIG.apiBaseUrl}${endpoint}`;
  const token = getStoredToken();
  const headers: HeadersInit = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  try {
    const response = await fetch(url, { method: metodo, headers, body: formData });
    const contentType = response.headers.get('content-type');
    const responseData =
      contentType && contentType.includes('application/json')
        ? await response.json()
        : await response.text();

    if (!response.ok) {
      const msg = extractApiErrorMessage(
        responseData,
        `HTTP Error ${response.status}: ${response.statusText}`
      );
      if (handleAuthHttpFailure(response.status, endpoint, msg)) {
        throw new Error('Tu sesión expiró. Inicia sesión de nuevo.');
      }
      addLog(metodo, endpoint, { multipart: true }, { error: msg }, false, false);
      throw new Error(msg);
    }

    addLog(metodo, endpoint, { multipart: true }, responseData, true, false);
    return unwrapApiData<T>(responseData);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Error de conexión';
    addLog(metodo, endpoint, { multipart: true }, { error: message }, false, false);
    throw error instanceof Error ? error : new Error(message);
  }
}

export function buildVentasQuery(params?: VentasQueryParams): string {
  const qs = new URLSearchParams();
  if (params?.sedeId) qs.set('sedeId', params.sedeId);
  if (params?.fechaDesde) qs.set('fechaDesde', params.fechaDesde);
  if (params?.fechaHasta) qs.set('fechaHasta', params.fechaHasta);
  const query = qs.toString();
  return query ? `?${query}` : '';
}

export function buildCajaFinalQuery(params?: CajaFinalQueryParams): string {
  const qs = new URLSearchParams();
  if (params?.sedeId) qs.set('sedeId', params.sedeId);
  if (params?.fecha) qs.set('fecha', params.fecha);
  const query = qs.toString();
  return query ? `?${query}` : '';
}

export function buildCorteDiarioQuery(params: CorteDiarioQueryParams): string {
  const qs = new URLSearchParams();
  qs.set('sedeId', params.sedeId);
  if (params.fechaDesde || params.fechaHasta) {
    if (params.fechaDesde) qs.set('fechaDesde', params.fechaDesde);
    if (params.fechaHasta) qs.set('fechaHasta', params.fechaHasta);
  } else if (params.fecha) {
    qs.set('fecha', params.fecha);
  }
  if (params.modulos?.length) qs.set('modulos', params.modulos.join(','));
  else if (params.origen) qs.set('origen', params.origen);
  return `?${qs.toString()}`;
}

// Core API Wrapper
export const HORARIOS_SEDE_DEFECTO: HorarioEntrenamientoSlot[] = [
  { diaSemana: 'LUNES', horaInicio: '18:00', horaFin: '20:00', activo: true },
  { diaSemana: 'MIERCOLES', horaInicio: '18:00', horaFin: '20:00', activo: true },
  { diaSemana: 'VIERNES', horaInicio: '18:00', horaFin: '20:00', activo: true },
];

export function getDefaultHorariosSede(): HorarioEntrenamientoSlot[] {
  return HORARIOS_SEDE_DEFECTO;
}


export function horariosEfectivosMockGrupo(
  grupoId: string,
  getLocalData: (key: string) => unknown
): { horarios: HorarioEntrenamientoSlot[]; usaHorarioGrupo: boolean } {
  const horariosGrupo = (getLocalData(`horarios_grupo_${grupoId}`) as HorarioEntrenamientoSlot[]) || [];
  if (horariosGrupo.length > 0) {
    return { horarios: horariosGrupo, usaHorarioGrupo: true };
  }
  const gruposCat = (getLocalData('grupos') as Grupo[]) || MOCK_GRUPOS;
  const grupo = gruposCat.find((g) => g.id === grupoId);
  const horariosSede = grupo?.sedeId
    ? ((getLocalData(`horarios_sede_${grupo.sedeId}`) as HorarioEntrenamientoSlot[]) ||
        HORARIOS_SEDE_DEFECTO)
    : HORARIOS_SEDE_DEFECTO;
  return { horarios: horariosSede, usaHorarioGrupo: false };
}

export function buildMovimientosCursoQuery(params: MovimientosCursoQueryParams): URLSearchParams {
  const qs = new URLSearchParams();
  if (params.tipo) qs.set('tipo', params.tipo);
  if (params.flujo) qs.set('flujo', params.flujo);
  if (params.desde) qs.set('desde', params.desde);
  if (params.hasta) qs.set('hasta', params.hasta);
  if (params.semana) qs.set('semana', params.semana);
  if (params.clave) qs.set('clave', params.clave);
  if (params.metodoPago) qs.set('metodoPago', params.metodoPago);
  if (params.inscripcionId) qs.set('inscripcionId', params.inscripcionId);
  if (params.q) qs.set('q', params.q);
  return qs;
}


function handleMockRequest(
  metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  endpoint: string,
  payload: any
): any {
  // Parsing parameters from URL endpoints, e.g. /grupos?sedeId=sede-cdmx
  const urlObj = new URL(endpoint, 'http://localhost');
  const path = urlObj.pathname;
  const searchParams = urlObj.searchParams;

  const getLocalData = (key: string) => JSON.parse(localStorage.getItem(`${STORAGE_PREFIX}${key}`) || '[]');
  const setLocalData = (key: string, data: any) => localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(data));

  // 1. LOGIN
  if ((path === '/auth/login' || path === LOGIN_ENDPOINT) && metodo === 'POST') {
    const { email, contrasenia, password } = payload;
    const contrasena = contrasenia ?? password;
    const users = syncMockUsers();
    const user = users.find((u: User) => u.email.toLowerCase() === String(email).toLowerCase());

    if (!user) {
      throw new Error(
        'El usuario no está registrado. Modo Mock: usa joaquin@betis.mx, sofia@betis.mx, dueno@betis.mx, admin@filial.com o padre@betis.mx (cualquier contraseña). Modo API real: admin@filial.com / Admin123!'
      );
    }

    // Demo: cualquier contraseña no vacía es válida en modo mock
    if (!contrasena) {
      throw new Error('Credenciales inválidas.');
    }

    const token = `mock-token-jwt-${user.id}-${Date.now()}`;
    return { token, user: enrichMockSessionUser(user) };
  }

  // Portal padres
  if (path === '/portal/mis-hijos' && metodo === 'GET') {
    return { hijos: mockHijosPortalDemo() };
  }
  {
    const mAdeudos = path.match(/^\/portal\/hijos\/([^/]+)\/adeudos$/);
    if (mAdeudos && metodo === 'GET') {
      return mockAdeudosPortal(decodeURIComponent(mAdeudos[1]!));
    }
    const mFaltas = path.match(/^\/portal\/hijos\/([^/]+)\/faltas$/);
    if (mFaltas && metodo === 'GET') {
      const mes =
        searchParams.get('mes') ||
        `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
      return mockFaltasPortal(decodeURIComponent(mFaltas[1]!), mes);
    }
  }

  // 2. PERFIL — GET/PATCH /api/v1/auth/me
  if (path === AUTH_ME_ENDPOINT && metodo === 'GET') {
    const savedUserRaw = localStorage.getItem('betis_mexico_user');
    if (!savedUserRaw) {
      throw new Error('No autenticado.');
    }
    const sessionUser: User = JSON.parse(savedUserRaw);
    const admin = getMockAdminUsuarios().find(
      (u) => u.email.toLowerCase() === sessionUser.email.toLowerCase()
    );
    const apiRol = mapApiRolToApiRolUsuario(
      admin?.rol ??
        (sessionUser.rol === 'administrador'
          ? 'ADMIN'
          : sessionUser.rol === 'coordinador'
            ? 'COORDINADOR'
            : sessionUser.rol === 'padre'
              ? 'PADRE'
              : sessionUser.rol === 'cajero'
                ? 'CAJERO'
                : sessionUser.rol === 'contador'
                  ? 'CONTADOR'
                  : sessionUser.rol === 'gerente_zona'
                    ? 'GERENTE_ZONA'
                    : 'ENTRENADOR')
    );
    const sede = sessionUser.sedeId
      ? MOCK_SEDES.find((s) => s.id === sessionUser.sedeId)
      : undefined;
    return {
      id: sessionUser.id,
      email: sessionUser.email,
      nombre: sessionUser.nombre,
      rol: apiRol,
      sedeId: sessionUser.sedeId ?? null,
      sede: sede ? { id: sede.id, nombre: sede.nombre } : null,
      activo: admin?.activo !== false,
      permisosPersonalizados: admin?.permisosPersonalizados ?? false,
      permisos: admin?.permisos?.length
        ? admin.permisos
        : permisosDefectoRol(apiRol),
      permisosPorDefectoRol: admin?.permisosPorDefectoRol?.length
        ? admin.permisosPorDefectoRol
        : permisosDefectoRol(apiRol),
      createdAt: admin?.createdAt ?? new Date().toISOString(),
    } satisfies MiPerfil;
  }

  if (path === AUTH_ME_ENDPOINT && metodo === 'PATCH') {
    const {
      passwordActual,
      passwordNuevo,
      passwordNuevoConfirmacion,
    } = payload ?? {};
    if (!passwordActual) {
      throw new Error('Contraseña actual incorrecta o validación fallida.');
    }
    if (!passwordNuevo || String(passwordNuevo).length < 8) {
      throw new Error('La nueva contraseña debe tener al menos 8 caracteres.');
    }
    if (passwordNuevo !== passwordNuevoConfirmacion) {
      throw new Error('La confirmación no coincide con la nueva contraseña.');
    }
    return { ok: true, message: 'Contraseña actualizada.' };
  }

  // 3. GET SEDES
  if (path === '/sedes' && metodo === 'GET') {
    const stored = getLocalData('sedes');
    const base = stored.length > 0 ? stored : MOCK_SEDES;
    if (searchParams.get('incluirInactivas') === 'true') {
      return base;
    }
    const activoParam = searchParams.get('activo');
    if (activoParam === 'false') {
      return (base as Sede[]).filter((s) => s.activo === false);
    }
    return (base as Sede[]).filter((s) => s.activo !== false);
  }
  if (path === '/sedes' && metodo === 'POST') {
    const sedes: Sede[] = getLocalData('sedes').length > 0 ? getLocalData('sedes') : [...MOCK_SEDES];
    const now = new Date().toISOString();
    const nueva: Sede = {
      id: `sede-${Date.now()}`,
      nombre: String(payload.nombre ?? ''),
      ciudad: '',
      direccion: payload.direccion ? String(payload.direccion) : '',
      activo: true,
      fechaActivacion: now,
      fechaDesactivacion: null,
    };
    sedes.push(nueva);
    setLocalData('sedes', sedes);
    return {
      id: nueva.id,
      nombre: nueva.nombre,
      direccion: nueva.direccion,
      activo: true,
      fechaActivacion: now,
      fechaDesactivacion: null,
    };
  }

  const sedeActivoMatch = path.match(/^\/sedes\/([^/]+)\/activo$/);
  if (sedeActivoMatch && metodo === 'PATCH') {
    const id = sedeActivoMatch[1];
    const sedes: Sede[] = getLocalData('sedes').length > 0 ? [...getLocalData('sedes')] : [...MOCK_SEDES];
    const idx = sedes.findIndex((s) => s.id === id);
    if (idx === -1) throw new Error(`Sede ${id} no encontrada.`);
    const nextActivo = payload.activo === true;
    const prev = sedes[idx];
    const wasActivo = prev.activo !== false;
    const now = new Date().toISOString();
    if (nextActivo === wasActivo) {
      return {
        id: prev.id,
        nombre: prev.nombre,
        direccion: prev.direccion,
        activo: wasActivo,
        fechaActivacion: prev.fechaActivacion ?? null,
        fechaDesactivacion: prev.fechaDesactivacion ?? null,
      };
    }
    sedes[idx] = nextActivo
      ? { ...prev, activo: true, fechaActivacion: now, fechaDesactivacion: null }
      : { ...prev, activo: false, fechaDesactivacion: now };
    setLocalData('sedes', sedes);
    const s = sedes[idx];
    return {
      id: s.id,
      nombre: s.nombre,
      direccion: s.direccion,
      activo: s.activo !== false,
      fechaActivacion: s.fechaActivacion ?? null,
      fechaDesactivacion: s.fechaDesactivacion ?? null,
    };
  }

  const sedeIdMatch = path.match(/^\/sedes\/([^/]+)$/);
  if (sedeIdMatch && metodo === 'DELETE') {
    const id = sedeIdMatch[1];
    const sedes: Sede[] = getLocalData('sedes').length > 0 ? [...getLocalData('sedes')] : [...MOCK_SEDES];
    const idx = sedes.findIndex((s) => s.id === id);
    if (idx === -1) throw new Error(`Sede ${id} no encontrada.`);
    const now = new Date().toISOString();
    if (sedes[idx].activo !== false) {
      sedes[idx] = { ...sedes[idx], activo: false, fechaDesactivacion: now };
      setLocalData('sedes', sedes);
    }
    return { id, eliminado: true };
  }

  // 4. GET GRUPOS
  if (path === '/grupos' && metodo === 'GET') {
    const stored: Grupo[] = getLocalData('grupos');
    const base = stored.length > 0 ? stored : MOCK_GRUPOS;
    const sedeIdParam = searchParams.get('sedeId');
    const activoParam = searchParams.get('activo');
    let result = sedeIdParam ? base.filter((g) => g.sedeId === sedeIdParam) : base;
    if (activoParam === 'true') {
      result = result.filter((g) => g.activo !== false);
    }
    return result;
  }
  if (path === '/grupos' && metodo === 'POST') {
    const grupos: Grupo[] = getLocalData('grupos').length > 0 ? getLocalData('grupos') : [...MOCK_GRUPOS];
    const now = new Date().toISOString();
    const nuevo: Grupo = {
      id: `grupo-${Date.now()}`,
      nombre: String(payload.nombre ?? ''),
      sedeId: String(payload.sedeId ?? ''),
      categoria: String(payload.nombre ?? ''),
      horario: '',
      activo: true,
      fechaActivacion: now,
      fechaDesactivacion: null,
    };
    grupos.push(nuevo);
    setLocalData('grupos', grupos);
    return {
      id: nuevo.id,
      nombre: nuevo.nombre,
      sedeId: nuevo.sedeId,
      activo: true,
      fechaActivacion: now,
      fechaDesactivacion: null,
    };
  }

  const grupoActivoMatch = path.match(/^\/grupos\/([^/]+)\/activo$/);
  if (grupoActivoMatch && metodo === 'PATCH') {
    const id = grupoActivoMatch[1];
    const grupos: Grupo[] =
      getLocalData('grupos').length > 0 ? [...getLocalData('grupos')] : [...MOCK_GRUPOS];
    const idx = grupos.findIndex((g) => g.id === id);
    if (idx === -1) throw new Error(`Grupo ${id} no encontrado.`);
    const nextActivo = payload.activo === true;
    const prev = grupos[idx];
    const wasActivo = prev.activo !== false;
    const now = new Date().toISOString();
    if (nextActivo === wasActivo) {
      return {
        id: prev.id,
        nombre: prev.nombre,
        sedeId: prev.sedeId,
        activo: wasActivo,
        fechaActivacion: prev.fechaActivacion ?? null,
        fechaDesactivacion: prev.fechaDesactivacion ?? null,
      };
    }
    grupos[idx] = nextActivo
      ? { ...prev, activo: true, fechaActivacion: now, fechaDesactivacion: null }
      : { ...prev, activo: false, fechaDesactivacion: now };
    setLocalData('grupos', grupos);
    return grupos[idx];
  }

  const grupoDeleteMatch = path.match(/^\/grupos\/([^/]+)$/);
  if (grupoDeleteMatch && metodo === 'DELETE') {
    const id = grupoDeleteMatch[1];
    const grupos: Grupo[] =
      getLocalData('grupos').length > 0 ? [...getLocalData('grupos')] : [...MOCK_GRUPOS];
    const idx = grupos.findIndex((g) => g.id === id);
    if (idx === -1) throw new Error(`Grupo ${id} no encontrado.`);
    const now = new Date().toISOString();
    if (grupos[idx].activo !== false) {
      grupos[idx] = { ...grupos[idx], activo: false, fechaDesactivacion: now };
      setLocalData('grupos', grupos);
    }
    return { id, eliminado: true };
  }

  // 5. GET JUGADORES
  if (path === '/jugadores' && metodo === 'GET') {
    const stored: Jugador[] = getLocalData('jugadores');
    const prueba: Jugador[] = getLocalData('alumnos_prueba');
    const base = [...(stored.length > 0 ? stored : [...MOCK_JUGADORES]), ...prueba];
    const grupoIdParam = searchParams.get('grupoId');
    if (grupoIdParam) {
      return base.filter((j) => j.grupoId === grupoIdParam);
    }
    return base;
  }
  if (path === '/jugadores' && metodo === 'POST') {
    const stored: Jugador[] = getLocalData('jugadores');
    const base = stored.length > 0 ? stored : [...MOCK_JUGADORES];
    const nombre = String(payload.nombre ?? '');
    const apellido = String(payload.apellido ?? '');
    const grupoIdNuevo = String(payload.grupoId ?? '');
    const norm = (v: string) =>
      v
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/\s+/g, ' ');
    const claveNueva = `${norm(nombre)} ${norm(apellido)}`.trim();
    const gruposMock: Array<{ id: string; sedeId?: string }> = getLocalData('grupos') || [];
    const sedeNuevo =
      gruposMock.find((g) => g.id === grupoIdNuevo)?.sedeId ||
      MOCK_GRUPOS.find((g) => g.id === grupoIdNuevo)?.sedeId;
    if (claveNueva && sedeNuevo) {
      const idsGruposSede = new Set(
        [...gruposMock, ...MOCK_GRUPOS]
          .filter((g) => g.sedeId === sedeNuevo)
          .map((g) => g.id)
      );
      const existente = base.find((j) => {
        if (!idsGruposSede.has(j.grupoId)) return false;
        const a = (j.apellido || '').trim();
        const n = (j.nombre || '').trim();
        const completo =
          a && n.toLowerCase().endsWith(a.toLowerCase()) ? n : [n, a].filter(Boolean).join(' ');
        return norm(completo) === claveNueva;
      });
      if (existente) {
        const label = existente.nombre || `${nombre} ${apellido}`.trim();
        if (existente.activo === false) {
          throw new Error(
            `${label} ya existe pero está de baja. Búscalo en Pagos, edítalo y actívalo desde Catálogos.`
          );
        }
        throw new Error(
          `${label} ya existe en la sede. Búscalo en Pagos en lugar de registrarlo de nuevo.`
        );
      }
    }
    const nuevo: Jugador = {
      id: `jug-${Date.now()}`,
      nombre: [nombre, apellido].filter(Boolean).join(' '),
      apellido,
      numero: Number(payload.numero) || base.length + 1,
      numeroCliente: String(10000000 + Math.floor(Math.random() * 89999999)),
      posicion: 'Medio',
      grupoId: String(payload.grupoId ?? ''),
      estatusPago: payload.estatusPago ? String(payload.estatusPago) : 'AL_CORRIENTE',
      fechaNac: payload.fechaNac ? String(payload.fechaNac) : null,
      tipoMiembro:
        payload.tipoMiembro === 'SOCIO' || payload.tipoMiembro === 'EXTERNO'
          ? payload.tipoMiembro
          : null,
      padreTutor: payload.padreTutor ? String(payload.padreTutor) : null,
      padreTutorEmail: payload.padreTutorEmail ? String(payload.padreTutorEmail) : null,
      padreTutor2: payload.padreTutor2 ? String(payload.padreTutor2) : null,
      padreTutor2Telefono: payload.padreTutor2Telefono
        ? String(payload.padreTutor2Telefono)
        : null,
      padreTutor2Email: payload.padreTutor2Email ? String(payload.padreTutor2Email) : null,
      telefono: payload.telefono ? String(payload.telefono) : null,
      clasificacionEP: payload.clasificacionEP ? String(payload.clasificacionEP) : null,
      estatusInscripcion:
        payload.estatusInscripcion === 'INSCRITO' ||
        payload.estatusInscripcion === 'BAJA' ||
        payload.estatusInscripcion === 'PERMISO' ||
        payload.estatusInscripcion === 'NA'
          ? payload.estatusInscripcion
          : null,
      justificacion:
        payload.justificacion === 'PERMISO' || payload.justificacion === 'LESION'
          ? payload.justificacion
          : 'NO_APLICA',
      justificacionVigenteMes:
        payload.justificacion === 'PERMISO' || payload.justificacion === 'LESION'
          ? mesActualIso()
          : null,
      activo: true,
      fechaActivacion: new Date().toISOString(),
      fechaDesactivacion: null,
    };
    base.push(nuevo);
    setLocalData('jugadores', base);
    return {
      id: nuevo.id,
      nombre,
      apellido,
      numero: nuevo.numero,
      numeroCliente: nuevo.numeroCliente,
      grupoId: nuevo.grupoId,
      estatusPago: nuevo.estatusPago,
      fechaNac: nuevo.fechaNac,
      tipoMiembro: nuevo.tipoMiembro,
      padreTutor: nuevo.padreTutor,
      padreTutorEmail: nuevo.padreTutorEmail,
      padreTutor2: nuevo.padreTutor2,
      padreTutor2Telefono: nuevo.padreTutor2Telefono,
      padreTutor2Email: nuevo.padreTutor2Email,
      telefono: nuevo.telefono,
      clasificacionEP: nuevo.clasificacionEP,
      estatusInscripcion: nuevo.estatusInscripcion,
      justificacion: nuevo.justificacion,
      justificacionVigenteMes: nuevo.justificacionVigenteMes,
      activo: true,
      fechaActivacion: nuevo.fechaActivacion,
    };
  }
  if (path === '/jugadores/importar-excel' && metodo === 'POST') {
    const grupoId = String(payload.grupoId ?? '');
    if (!grupoId) {
      throw new Error('Selecciona un grupo activo antes de importar.');
    }
    const stored: Jugador[] = getLocalData('jugadores');
    const base = stored.length > 0 ? [...stored] : [...MOCK_JUGADORES];
    const filasDemo = [
      { nombre: 'Carlos', apellido: 'Importado' },
      { nombre: 'Lucía', apellido: 'Importada' },
    ];
    const nuevos: Jugador[] = filasDemo.map((fila, i) => ({
      id: `jug-import-${Date.now()}-${i}`,
      nombre: `${fila.nombre} ${fila.apellido}`,
      numero: base.length + i + 1,
      posicion: 'Medio',
      grupoId,
      estatusPago: 'AL_CORRIENTE',
    }));
    base.push(...nuevos);
    setLocalData('jugadores', base);
    return {
      status: 'success',
      message: `Importación completada: ${nuevos.length} jugador(es) registrado(s).`,
      data: {
        insertados: nuevos.length,
        fallidos: 0,
        totalFilas: filasDemo.length,
        errores: [],
        alumnos: nuevos,
      },
    };
  }

  if (path === '/api/v1/alumnos/prueba' && metodo === 'GET') {
    const grupoIdParam = searchParams.get('grupoId') || undefined;
    const stored: Jugador[] = getLocalData('alumnos_prueba');
    return stored.filter((j) => !grupoIdParam || j.grupoId === grupoIdParam);
  }
  if (path === '/api/v1/alumnos/prueba' && metodo === 'POST') {
    const stored: Jugador[] = getLocalData('alumnos_prueba');
    const nombreCompleto = [payload?.nombre, payload?.apellido].filter(Boolean).join(' ');
    const nuevo: Jugador = {
      id: `prueba-${Date.now()}`,
      nombre: nombreCompleto || String(payload?.nombre ?? 'Jugador muestra'),
      apellido: payload?.apellido ? String(payload.apellido) : undefined,
      numero: payload?.numero != null ? Number(payload.numero) : stored.length + 1,
      posicion: 'Medio',
      grupoId: String(payload?.grupoId ?? ''),
      estatusPago: 'AL_CORRIENTE',
      fotoUrl: null,
      fechaNac: payload?.fechaNac ? String(payload.fechaNac) : null,
      tipoMiembro: (payload?.tipoMiembro as Jugador['tipoMiembro']) ?? null,
      padreTutor: payload?.padreTutor ? String(payload.padreTutor) : null,
      telefono: payload?.telefono ? String(payload.telefono) : null,
      clasificacionEP: payload?.clasificacionEP ? String(payload.clasificacionEP) : null,
      estatusInscripcion: 'INSCRITO',
      esPrueba: true,
    };
    stored.push(nuevo);
    setLocalData('alumnos_prueba', stored);
    return nuevo;
  }
  const pruebaBajaMatch = path.match(/^\/api\/v1\/alumnos\/prueba\/([^/]+)\/baja$/);
  if (pruebaBajaMatch && metodo === 'PATCH') {
    const id = pruebaBajaMatch[1];
    const stored: Jugador[] = getLocalData('alumnos_prueba');
    const idx = stored.findIndex((j) => j.id === id);
    if (idx !== -1) {
      stored[idx] = { ...stored[idx], estatusInscripcion: 'BAJA' };
      setLocalData('alumnos_prueba', stored);
      return stored[idx];
    }
    return { id, estatusInscripcion: 'BAJA' };
  }
  const pruebaDeleteMatch = path.match(/^\/api\/v1\/alumnos\/prueba\/([^/]+)$/);
  if (pruebaDeleteMatch && metodo === 'DELETE') {
    const id = pruebaDeleteMatch[1];
    const stored: Jugador[] = getLocalData('alumnos_prueba');
    setLocalData(
      'alumnos_prueba',
      stored.filter((j) => j.id !== id)
    );
    return { id, eliminado: true };
  }

  const operacionAlumnosMatch = path.match(/^\/api\/v1\/operacion\/alumnos\/([^/]+)$/);
  if (operacionAlumnosMatch && metodo === 'GET') {
    const grupoIdParam = operacionAlumnosMatch[1];
    const stored: Jugador[] = getLocalData('jugadores');
    const base = stored.length > 0 ? stored : [...MOCK_JUGADORES];
    return base
      .filter((j) => j.grupoId === grupoIdParam)
      .map((j, i) => ({
        ...j,
        numero: i + 1,
        fotoUrl:
          j.fotoUrl ??
          `https://ui-avatars.com/api/?name=${encodeURIComponent(j.nombre)}&background=009655&color=fff&size=64`,
      }));
  }

  const jugadorIdMatch = path.match(/^\/jugadores\/([^/]+)$/);
  if (jugadorIdMatch && metodo === 'PATCH') {
    const id = jugadorIdMatch[1];
    const stored: Jugador[] = getLocalData('jugadores');
    const jugadores = stored.length > 0 ? [...stored] : [...MOCK_JUGADORES];
    const idx = jugadores.findIndex((j) => j.id === id);
    if (idx === -1) {
      throw new Error(`Jugador ${id} no encontrado.`);
    }
    const next = { ...jugadores[idx], ...payload } as Jugador;
    if (payload?.justificacion !== undefined) {
      const jVal = String(payload.justificacion);
      next.justificacion =
        jVal === 'PERMISO' || jVal === 'LESION' ? jVal : 'NO_APLICA';
      next.justificacionVigenteMes =
        next.justificacion === 'NO_APLICA' ? null : mesActualIso();
    }
    jugadores[idx] = next;
    setLocalData('jugadores', jugadores);
    return jugadores[idx];
  }

  const jugadorHistorialMatch = path.match(/^\/jugadores\/([^/]+)\/historial-activo$/);
  const alumnoHistorialMatch = path.match(/^\/api\/v1\/alumnos\/([^/]+)\/historial-activo$/);
  const historialIdMatch = jugadorHistorialMatch || alumnoHistorialMatch;
  if (historialIdMatch && metodo === 'GET') {
    const id = historialIdMatch[1];
    const key = `jugador_historial_activo_${id}`;
    const hist = getLocalData(key);
    return Array.isArray(hist) ? hist : [];
  }

  const jugadorActivoMatch = path.match(/^\/jugadores\/([^/]+)\/activo$/);
  const alumnoActivoMatch = path.match(/^\/api\/v1\/alumnos\/([^/]+)\/activo$/);
  const activoIdMatch = jugadorActivoMatch || alumnoActivoMatch;
  if (activoIdMatch && metodo === 'PATCH') {
    const id = activoIdMatch[1];
    const stored: Jugador[] = getLocalData('jugadores');
    const jugadores = stored.length > 0 ? [...stored] : [...MOCK_JUGADORES];
    const idx = jugadores.findIndex((j) => j.id === id);
    if (idx === -1) {
      throw new Error(`Jugador ${id} no encontrado.`);
    }
    const nextActivo = payload.activo === true;
    const prev = jugadores[idx];
    const wasActivo = prev.activo !== false;
    const now = new Date().toISOString();
    const comentarios =
      payload.comentarios != null && String(payload.comentarios).trim()
        ? String(payload.comentarios).trim().slice(0, 1000)
        : '';
    if (nextActivo === wasActivo) {
      return {
        ...prev,
        activo: wasActivo,
        fechaActivacion: prev.fechaActivacion ?? null,
        fechaDesactivacion: prev.fechaDesactivacion ?? null,
        bajaRegistro: prev.bajaRegistro ?? null,
      };
    }
    if (!nextActivo && !comentarios) {
      throw new Error('Indica el motivo de la desactivación.');
    }
    const token = getStoredToken();
    let nombreUsuario = 'Usuario mock';
    try {
      const userRaw = localStorage.getItem(`${STORAGE_PREFIX}user`);
      if (userRaw) {
        const u = JSON.parse(userRaw) as { nombre?: string };
        if (u.nombre?.trim()) nombreUsuario = u.nombre.trim();
      }
    } catch {
      /* ignore */
    }
    void token;
    const historialKey = `jugador_historial_activo_${id}`;
    const historialPrev: Array<Record<string, unknown>> = Array.isArray(getLocalData(historialKey))
      ? getLocalData(historialKey)
      : [];
    const entrada = {
      id: `hist-${Date.now()}`,
      accion: nextActivo ? 'ACTIVACION' : 'BAJA',
      nombre: prev.nombre,
      nombreUsuario,
      creadoEn: now,
      comentarios: comentarios || null,
    };
    setLocalData(historialKey, [entrada, ...historialPrev]);
    const bajaRegistro = nextActivo
      ? null
      : {
          accion: 'BAJA' as const,
          nombreUsuario,
          creadoEn: now,
          comentarios,
        };
    jugadores[idx] = nextActivo
      ? {
          ...prev,
          activo: true,
          fechaActivacion: now,
          fechaDesactivacion: null,
          bajaRegistro: null,
        }
      : {
          ...prev,
          activo: false,
          fechaDesactivacion: now,
          bajaRegistro,
        };
    setLocalData('jugadores', jugadores);
    return jugadores[idx];
  }

  // 6. GET ASISTENCIA HISTORIAL
  if (path === '/asistencia/historial' && metodo === 'GET') {
    const grupoIdParam = searchParams.get('grupoId');
    const mesParam = searchParams.get('mes');

    if (!grupoIdParam) {
      throw new Error('Falta parámetro obligatorio: grupoId');
    }

    const asistencias = getLocalData('asistencias') as RegistroAsistencia[];
    let records = asistencias.filter((a) => a.grupoId === grupoIdParam);
    if (mesParam) {
      records = records.filter((a) => a.fecha.startsWith(mesParam));
    }
    return records.sort((a, b) => a.fecha.localeCompare(b.fecha));
  }

  // 6b. GET ASISTENCIA (día)
  if (path === '/asistencia' && metodo === 'GET') {
    const grupoIdParam = searchParams.get('grupoId');
    const fechaParam = searchParams.get('fecha');
    
    if (!grupoIdParam || !fechaParam) {
      throw new Error('Faltan parámetros obligatorios: grupoId y fecha');
    }

    const asistencias = getLocalData('asistencias');
    const match = asistencias.find(
      (a: RegistroAsistencia) => a.grupoId === grupoIdParam && a.fecha === fechaParam
    ) as RegistroAsistencia | undefined;

    const horariosEfectivos = horariosEfectivosMockGrupo(grupoIdParam, getLocalData);
    const ventana = calcularVentanaMock(fechaParam, horariosEfectivos.horarios, match?.bloqueado === true, {
      usaHorarioGrupo: horariosEfectivos.usaHorarioGrupo,
    });

    return { registro: match ?? null, ventana, ...(match ?? {}) };
  }

  const bloqueoAsistenciaMatch = path.match(/^\/asistencia\/([^/]+)\/bloqueo$/);
  if (bloqueoAsistenciaMatch && metodo === 'PATCH') {
    const claseId = bloqueoAsistenciaMatch[1];
    const asistencias: RegistroAsistencia[] = getLocalData('asistencias');
    const idx = asistencias.findIndex((a) => a.id === claseId);
    if (idx === -1) throw new Error('Registro de asistencia no encontrado.');
    const bloqueado = payload?.bloqueado === true;
    asistencias[idx] = {
      ...asistencias[idx],
      bloqueado,
      bloqueadoPor: bloqueado ? asistencias[idx].creadoPor : undefined,
      bloqueadoEn: bloqueado ? new Date().toISOString() : undefined,
    };
    setLocalData('asistencias', asistencias);
    return asistencias[idx];
  }

  // Horarios de entrenamiento (mock)
  if (path === '/horarios-entrenamiento' && metodo === 'GET') {
    const sedeId = searchParams.get('sedeId');
    const grupoId = searchParams.get('grupoId');
    if (grupoId) {
      const efectivos = horariosEfectivosMockGrupo(grupoId, getLocalData);
      return {
        grupoId,
        sedeId: MOCK_GRUPOS.find((g) => g.id === grupoId)?.sedeId ?? null,
        horarios: efectivos.horarios,
        usaHorarioGrupo: efectivos.usaHorarioGrupo,
      };
    }
    if (sedeId) {
      const horarios: HorarioEntrenamientoSlot[] =
        getLocalData(`horarios_sede_${sedeId}`) || getDefaultHorariosSede();
      return { sedeId, horarios };
    }
    throw new Error('Indica sedeId o grupoId.');
  }

  const horariosSedePutMatch = path.match(/^\/horarios-entrenamiento\/sede\/([^/]+)$/);
  if (horariosSedePutMatch && metodo === 'PUT') {
    const sedeId = horariosSedePutMatch[1];
    const horarios = (payload?.horarios || []).map((h: HorarioEntrenamientoPayload, i: number) => ({
      id: `hor-sede-${sedeId}-${i}`,
      sedeId,
      grupoId: null,
      ...h,
      activo: true,
    }));
    setLocalData(`horarios_sede_${sedeId}`, horarios);
    return { sedeId, horarios };
  }

  const horariosGrupoPutMatch = path.match(/^\/horarios-entrenamiento\/grupo\/([^/]+)$/);
  if (horariosGrupoPutMatch && metodo === 'PUT') {
    const grupoId = horariosGrupoPutMatch[1];
    const horarios = (payload?.horarios || []).map((h: HorarioEntrenamientoPayload, i: number) => ({
      id: `hor-grp-${grupoId}-${i}`,
      sedeId: null,
      grupoId,
      ...h,
      activo: true,
    }));
    setLocalData(`horarios_grupo_${grupoId}`, horarios);
    return { grupoId, horarios, usaHorarioGrupo: true };
  }

  // 7. POST ASISTENCIA (Guardado con bloqueo de edición)
  if (path === '/asistencia' && metodo === 'POST') {
    const asistencias = getLocalData('asistencias');
    const index = asistencias.findIndex((a: any) => a.grupoId === payload.grupoId && a.fecha === payload.fecha);

    const existente = index !== -1 ? (asistencias[index] as RegistroAsistencia) : null;
    const horariosEfectivos = horariosEfectivosMockGrupo(String(payload.grupoId), getLocalData);
    const ventana = calcularVentanaMock(
      String(payload.fecha),
      horariosEfectivos.horarios,
      existente?.bloqueado === true,
      { usaHorarioGrupo: horariosEfectivos.usaHorarioGrupo }
    );

    const esEdicion = existente != null;
    const requiereHorario = esEdicion ? !payload.forceUnlock : true;
    if (requiereHorario && !ventana.editable && !(ventana.puedeDesbloquear && payload.forceUnlock)) {
      throw new Error(
        'Solo puede registrarse o editarse el pase de lista durante el horario de entrenamiento configurado (zona Ciudad de México).'
      );
    }
    
    // Create or update
    const nuevoRegistro: RegistroAsistencia = {
      id: index !== -1 ? asistencias[index].id : `asist-${Date.now()}`,
      grupoId: payload.grupoId,
      fecha: payload.fecha,
      creadoPor: payload.creadoPor || 'Entrenador de Guardia',
      creadoEn: index !== -1 ? asistencias[index].creadoEn : new Date().toISOString(),
      jugadores: payload.jugadores,
      bloqueado: payload.bloqueado ?? true, // Blocks editing permanently by default when toggled
      bloqueadoPor: payload.bloqueado ? (payload.creadoPor || 'Entrenador') : undefined,
      bloqueadoEn: payload.bloqueado ? new Date().toISOString() : undefined
    };

    if (index !== -1) {
      // If it was already blocked, restrict mock edit to double secure the rule
      if (asistencias[index].bloqueado && !payload.forceUnlock) {
        throw new Error('Acceso Denegado. Este registro de asistencia ha sido bloqueado oficialmente y no admite modificaciones.');
      }
      asistencias[index] = nuevoRegistro;
    } else {
      asistencias.push(nuevoRegistro);
    }

    setLocalData('asistencias', asistencias);
    return nuevoRegistro;
  }

  // 7b. CHEQUEO ASISTENCIA — double check (lista de revisión)
  if (path === '/asistencia/chequeo/resumen-mensual' && metodo === 'GET') {
    const mesParam = searchParams.get('mes') ?? '';
    const sedeIdParam = searchParams.get('sedeId') || undefined;
    const grupoIdParam = searchParams.get('grupoId') || undefined;
    const chequeos: Array<{
      id: string;
      grupoId: string;
      fecha: string;
      realizadoPor: string;
      jugadores: Array<{ jugadorId: string; estado: string }>;
    }> = getLocalData('chequeos_asistencia');
    const asistencias = getLocalData('asistencias') as RegistroAsistencia[];

    let filtered = chequeos.filter((c) => c.fecha.startsWith(mesParam));
    if (grupoIdParam) filtered = filtered.filter((c) => c.grupoId === grupoIdParam);
    if (sedeIdParam) {
      const gruposSede = new Set(
        MOCK_GRUPOS.filter((g) => g.sedeId === sedeIdParam).map((g) => g.id)
      );
      filtered = filtered.filter((c) => gruposSede.has(c.grupoId));
    }

    const items = filtered.map((c) => {
      const pase = asistencias.find((a) => a.grupoId === c.grupoId && a.fecha === c.fecha);
      const grupo = MOCK_GRUPOS.find((g) => g.id === c.grupoId);
      const sede = MOCK_SEDES.find((s) => s.id === grupo?.sedeId);
      const jugadoresGrupo = MOCK_JUGADORES.filter((j) => j.grupoId === c.grupoId);
      const filas = jugadoresGrupo.map((j) => {
        const paseJ = pase?.jugadores.find((x) => x.jugadorId === j.id);
        const chequeoJ = c.jugadores.find((x) => x.jugadorId === j.id);
        return {
          jugadorId: j.id,
          nombre: j.nombre,
          fotoUrl: j.fotoUrl,
          estadoPaseLista: paseJ ? toEstadoChequeoApi(fromEstadoChequeoApi(paseJ.estado) ?? 'ausente') : null,
          estadoChequeo: fromEstadoChequeoApi(chequeoJ?.estado),
        };
      });
      const comparacion = buildComparacionFromEstados(
        filas.map((f) => ({
          ...f,
          estadoChequeo: f.estadoChequeo,
        }))
      );
      return {
        fecha: c.fecha,
        grupoId: c.grupoId,
        grupoNombre: grupo?.nombre,
        sedeId: sede?.id,
        sedeNombre: sede?.nombre,
        realizadoPor: c.realizadoPor,
        totalJugadores: comparacion.totalJugadores,
        coincidencias: comparacion.coincidencias,
        diferencias: comparacion.diferencias.length,
        tieneDiferencias: comparacion.tieneDiferencias,
      };
    });

    return {
      mes: mesParam,
      totalChequeos: items.length,
      items,
    };
  }

  if (path === '/asistencia/chequeo' && metodo === 'GET') {
    const grupoIdParam = searchParams.get('grupoId');
    const fechaParam = searchParams.get('fecha');
    if (!grupoIdParam || !fechaParam) {
      throw new Error('Faltan parámetros obligatorios: grupoId y fecha');
    }

    const asistencias = getLocalData('asistencias') as RegistroAsistencia[];
    const pase = asistencias.find(
      (a) => a.grupoId === grupoIdParam && a.fecha === fechaParam
    );
    if (!pase) {
      throw new Error('No existe pase de lista para este grupo y fecha. Pasa lista primero.');
    }

    const chequeos: Array<{
      grupoId: string;
      fecha: string;
      realizadoPor: string;
      bloqueado: boolean;
      creadoEn: string;
      jugadores: Array<{ jugadorId: string; estado: string }>;
    }> = getLocalData('chequeos_asistencia');
    const chequeo = chequeos.find(
      (c) => c.grupoId === grupoIdParam && c.fecha === fechaParam
    );

    const jugadoresGrupo = MOCK_JUGADORES.filter((j) => j.grupoId === grupoIdParam);
    const filas = jugadoresGrupo.map((j) => {
      const paseJ = pase.jugadores.find((x) => x.jugadorId === j.id);
      const chequeoJ = chequeo?.jugadores.find((x) => x.jugadorId === j.id);
      const estadoPase = paseJ ? fromEstadoChequeoApi(paseJ.estado) : null;
      const estadoChequeo = chequeoJ ? fromEstadoChequeoApi(chequeoJ.estado) : null;
      return {
        jugadorId: j.id,
        nombre: j.nombre,
        fotoUrl: j.fotoUrl,
        estadoPaseLista: estadoPase == null ? null : toEstadoChequeoApi(estadoPase),
        estadoChequeo: estadoChequeo,
        coincide: estadoPase != null && estadoChequeo != null && estadoPase === estadoChequeo,
      };
    });

    const comparacion = buildComparacionFromEstados(filas);

    const chequeoConId = chequeo as (typeof chequeo & { id?: string }) | undefined;
    const comentariosTodos: Array<{ claseId: string }> = getLocalData('chequeo_comentarios');
    const comentarios = chequeoConId?.id
      ? comentariosTodos.filter((c) => c.claseId === chequeoConId.id)
      : [];

    return {
      grupoId: grupoIdParam,
      fecha: fechaParam,
      paseLista: {
        creadoPor: pase.creadoPor,
        bloqueado: pase.bloqueado,
        creadoEn: pase.creadoEn,
      },
      chequeo: chequeoConId
        ? {
            id: chequeoConId.id,
            realizadoPor: chequeoConId.realizadoPor,
            bloqueado: chequeoConId.bloqueado,
            creadoEn: chequeoConId.creadoEn,
          }
        : null,
      jugadores: filas,
      comparacion,
      comentarios,
    };
  }

  if (path === '/asistencia/chequeo' && metodo === 'POST') {
    const asistencias = getLocalData('asistencias') as RegistroAsistencia[];
    const pase = asistencias.find(
      (a) => a.grupoId === payload.grupoId && a.fecha === payload.fecha
    );
    if (!pase) {
      throw new Error('No existe pase de lista previo para este grupo y fecha.');
    }

    const chequeos: Array<Record<string, unknown>> = getLocalData('chequeos_asistencia');
    const exists = chequeos.some(
      (c) => c.grupoId === payload.grupoId && c.fecha === payload.fecha
    );
    if (exists) {
      throw new Error('Ya existe un chequeo de asistencia para esta fecha y grupo.');
    }

    const realizadoPor =
      (typeof payload.realizadoPor === 'string' && payload.realizadoPor) ||
      'Coordinador de revisión';
    const nuevoChequeo = {
      id: `chequeo-${Date.now()}`,
      grupoId: payload.grupoId,
      fecha: payload.fecha,
      realizadoPor,
      creadoEn: new Date().toISOString(),
      bloqueado: payload.bloqueado !== false,
      jugadores: payload.jugadores ?? [],
    };
    chequeos.push(nuevoChequeo);
    setLocalData('chequeos_asistencia', chequeos);

    const jugadoresGrupo = MOCK_JUGADORES.filter((j) => j.grupoId === payload.grupoId);
    const filas = jugadoresGrupo.map((j) => {
      const paseJ = pase.jugadores.find((x) => x.jugadorId === j.id);
      const chequeoJ = (payload.jugadores as Array<{ jugadorId: string; estado: string }>).find(
        (x) => x.jugadorId === j.id
      );
      const estadoPase = paseJ ? fromEstadoChequeoApi(paseJ.estado) : null;
      const estadoChequeo = chequeoJ ? fromEstadoChequeoApi(chequeoJ.estado) : null;
      return {
        jugadorId: j.id,
        nombre: j.nombre,
        fotoUrl: j.fotoUrl,
        estadoPaseLista: estadoPase == null ? null : toEstadoChequeoApi(estadoPase),
        estadoChequeo: estadoChequeo,
      };
    });
    const comparacion = buildComparacionFromEstados(filas);

    return {
      chequeo: {
        id: nuevoChequeo.id,
        grupoId: payload.grupoId,
        fecha: payload.fecha,
        realizadoPor,
        bloqueado: payload.bloqueado !== false,
      },
      comparacion,
    };
  }

  if (path === '/asistencia/chequeo/comentarios' && metodo === 'POST') {
    const comentarios: Array<Record<string, unknown>> = getLocalData('chequeo_comentarios');
    const nuevo = {
      id: `comentario-${Date.now()}`,
      claseId: String(payload?.claseId ?? ''),
      texto: String(payload?.texto ?? ''),
      autorNombre: 'Coordinador de revisión',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    comentarios.push(nuevo);
    setLocalData('chequeo_comentarios', comentarios);
    return nuevo;
  }
  if (path.startsWith('/asistencia/chequeo/comentarios/') && metodo === 'PATCH') {
    const id = decodeURIComponent(path.slice('/asistencia/chequeo/comentarios/'.length));
    const comentarios: Array<Record<string, unknown>> = getLocalData('chequeo_comentarios');
    const idx = comentarios.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Comentario no encontrado.');
    comentarios[idx] = {
      ...comentarios[idx],
      texto: String(payload?.texto ?? ''),
      updatedAt: new Date().toISOString(),
    };
    setLocalData('chequeo_comentarios', comentarios);
    return comentarios[idx];
  }
  if (path.startsWith('/asistencia/chequeo/comentarios/') && metodo === 'DELETE') {
    const id = decodeURIComponent(path.slice('/asistencia/chequeo/comentarios/'.length));
    const comentarios: Array<Record<string, unknown>> = getLocalData('chequeo_comentarios');
    setLocalData('chequeo_comentarios', comentarios.filter((c) => c.id !== id));
    return { success: true };
  }

  // INPUTS configurables (estados esperados)
  if (path === '/inputs' && metodo === 'GET') {
    let inputs: Array<Record<string, unknown>> = getLocalData('inputs_ventas');
    if (!localStorage.getItem(`${STORAGE_PREFIX}inputs_ventas`)) {
      inputs = [
        { id: 'input-aca', codigo: 'ALUMNOS_ACTIVOS', descripcion: 'Alumnos activos', valor: 1500, tipoValor: 'CANTIDAD', predefinido: true, activo: true },
        { id: 'input-ticket', codigo: 'TICKET_PROMEDIO', descripcion: 'Ticket promedio', valor: 2000, tipoValor: 'MONETARIO', predefinido: true, activo: true },
        { id: 'input-patro', codigo: null, descripcion: 'Patrocinios', valor: 25000, tipoValor: 'MONETARIO', predefinido: false, activo: true },
      ];
      setLocalData('inputs_ventas', inputs);
    }
    const incluirInactivos = searchParams.get('incluirInactivos') === 'true';
    const sedeFiltro = searchParams.get('sedeId');
    if (sedeFiltro) {
      inputs = inputs.filter((i) => !i.sedeId || i.sedeId === sedeFiltro);
    }
    return incluirInactivos ? inputs : inputs.filter((i) => i.activo !== false);
  }
  if (path === '/inputs' && metodo === 'POST') {
    const inputs: Array<Record<string, unknown>> = getLocalData('inputs_ventas');
    const predefinido = payload?.predefinido === true;
    const nuevo = {
      id: `input-${Date.now()}`,
      sedeId: payload?.sedeId ? String(payload.sedeId) : null,
      codigo: payload?.codigo
        ? String(payload.codigo).toUpperCase()
        : predefinido
          ? String(payload?.descripcion ?? '')
              .trim()
              .toUpperCase()
              .replace(/\s+/g, '_')
              .slice(0, 40)
          : null,
      descripcion: String(payload?.descripcion ?? ''),
      valor: Number(payload?.valor ?? 0),
      tipoValor: payload?.tipoValor === 'CANTIDAD' ? 'CANTIDAD' : 'MONETARIO',
      predefinido,
      activo: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    inputs.push(nuevo);
    setLocalData('inputs_ventas', inputs);
    return nuevo;
  }
  if (path === '/inputs/replicar' && metodo === 'POST') {
    const origenId = String(payload?.sedeOrigenId ?? '');
    const destinos: string[] = Array.isArray(payload?.sedeDestinoIds)
      ? payload.sedeDestinoIds.map(String)
      : [];
    if (!origenId || destinos.length === 0) {
      throw new Error('sedeOrigenId y sedeDestinoIds son obligatorios.');
    }
    const inputs: Array<Record<string, unknown>> = getLocalData('inputs_ventas') || [];
    const perteneceOrigen = (i: Record<string, unknown>) =>
      !i.sedeId || String(i.sedeId) === origenId;
    let origen = inputs.filter(
      (i) => perteneceOrigen(i) && i.activo !== false
    );
    if (Array.isArray(payload?.variableIds) && payload.variableIds.length) {
      const ids = new Set(payload.variableIds.map(String));
      origen = origen.filter((i) => ids.has(String(i.id)));
    } else if (payload?.soloManuales !== false) {
      origen = origen.filter((i) => i.predefinido !== true);
    }
    const variablesReplicadas = origen.map((i) => ({
      id: String(i.id),
      descripcion: String(i.descripcion ?? ''),
      predefinido: i.predefinido === true,
    }));
    const sedesDestino: Array<{ sedeId: string; creados: number; actualizados: number }> = [];
    let totalCreados = 0;
    let totalActualizados = 0;
    for (const destId of destinos) {
      let creados = 0;
      let actualizados = 0;
      for (const src of origen) {
        const codigo = src.codigo ? String(src.codigo) : null;
        const desc = String(src.descripcion ?? '').trim().toLowerCase();
        const idx = inputs.findIndex((i) => {
          if (String(i.sedeId ?? '') !== destId) return false;
          if (codigo && i.codigo) return String(i.codigo) === codigo;
          return String(i.descripcion ?? '').trim().toLowerCase() === desc;
        });
        if (idx === -1) {
          inputs.push({
            ...src,
            id: `input-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            sedeId: destId,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
          creados += 1;
        } else {
          inputs[idx] = {
            ...inputs[idx],
            descripcion: src.descripcion,
            valor: src.valor,
            tipoValor: src.tipoValor,
            activo: true,
            updatedAt: new Date().toISOString(),
          };
          actualizados += 1;
        }
      }
      sedesDestino.push({ sedeId: destId, creados, actualizados });
      totalCreados += creados;
      totalActualizados += actualizados;
    }
    setLocalData('inputs_ventas', inputs);
    return {
      sedeOrigenId: origenId,
      soloManuales: Array.isArray(payload?.variableIds) ? null : payload?.soloManuales !== false,
      variableIds: Array.isArray(payload?.variableIds) ? payload.variableIds.map(String) : null,
      variablesReplicadas,
      variablesOrigen: origen.length,
      sedesDestino,
      totales: { creados: totalCreados, actualizados: totalActualizados },
    };
  }
  if (path.startsWith('/inputs/') && metodo === 'GET') {
    const id = decodeURIComponent(path.slice('/inputs/'.length));
    const inputs: Array<Record<string, unknown>> = getLocalData('inputs_ventas');
    const found = inputs.find((i) => i.id === id);
    if (!found) throw new Error('Input no encontrado.');
    return found;
  }
  if (path.startsWith('/inputs/') && metodo === 'PATCH') {
    const id = decodeURIComponent(path.slice('/inputs/'.length));
    const inputs: Array<Record<string, unknown>> = getLocalData('inputs_ventas');
    const idx = inputs.findIndex((i) => i.id === id);
    if (idx === -1) throw new Error('Input no encontrado.');
    const prev = inputs[idx];
    inputs[idx] = {
      ...prev,
      ...(payload?.descripcion !== undefined ? { descripcion: String(payload.descripcion) } : {}),
      ...(payload?.valor !== undefined ? { valor: Number(payload.valor) } : {}),
      ...(payload?.tipoValor !== undefined ? { tipoValor: payload.tipoValor } : {}),
      ...(payload?.activo !== undefined ? { activo: payload.activo === true } : {}),
      updatedAt: new Date().toISOString(),
    };
    setLocalData('inputs_ventas', inputs);
    return inputs[idx];
  }
  if (path.startsWith('/inputs/') && metodo === 'DELETE') {
    const id = decodeURIComponent(path.slice('/inputs/'.length));
    const inputs: Array<Record<string, unknown>> = getLocalData('inputs_ventas');
    const idx = inputs.findIndex((i) => i.id === id);
    if (idx !== -1) {
      // Los predefinidos solo se desactivan; los manuales se eliminan.
      if (inputs[idx].predefinido === true) {
        inputs[idx] = { ...inputs[idx], activo: false, updatedAt: new Date().toISOString() };
        setLocalData('inputs_ventas', inputs);
      } else {
        setLocalData('inputs_ventas', inputs.filter((i) => i.id !== id));
      }
    }
    return { success: true };
  }

  // OUTPUTS configurables (estados esperados)
  if (path === '/outputs' && metodo === 'GET') {
    let outputs: Array<Record<string, unknown>> = getLocalData('outputs_ventas');
    if (!localStorage.getItem(`${STORAGE_PREFIX}outputs_ventas`)) {
      outputs = [
        { id: 'output-nomina', codigo: 'NOMINA_ENTRENADORES', descripcion: 'Nómina entrenadores', valor: 50000, tipoValor: 'MONETARIO', predefinido: true, activo: true },
        { id: 'output-renta', codigo: null, descripcion: 'Renta de cancha', valor: 12000, tipoValor: 'MONETARIO', predefinido: false, activo: true },
      ];
      setLocalData('outputs_ventas', outputs);
    }
    const incluirInactivos = searchParams.get('incluirInactivos') === 'true';
    const sedeFiltro = searchParams.get('sedeId');
    if (sedeFiltro) {
      outputs = outputs.filter((o) => !o.sedeId || o.sedeId === sedeFiltro);
    }
    return incluirInactivos ? outputs : outputs.filter((o) => o.activo !== false);
  }
  if (path === '/outputs' && metodo === 'POST') {
    const outputs: Array<Record<string, unknown>> = getLocalData('outputs_ventas');
    const predefinido = payload?.predefinido === true;
    const nuevo = {
      id: `output-${Date.now()}`,
      sedeId: payload?.sedeId ? String(payload.sedeId) : null,
      codigo: payload?.codigo
        ? String(payload.codigo).toUpperCase()
        : predefinido
          ? String(payload?.descripcion ?? '')
              .trim()
              .toUpperCase()
              .replace(/\s+/g, '_')
              .slice(0, 40)
          : null,
      descripcion: String(payload?.descripcion ?? ''),
      valor: Number(payload?.valor ?? 0),
      tipoValor: payload?.tipoValor === 'CANTIDAD' ? 'CANTIDAD' : 'MONETARIO',
      predefinido,
      activo: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    outputs.push(nuevo);
    setLocalData('outputs_ventas', outputs);
    return nuevo;
  }
  if (path === '/outputs/replicar' && metodo === 'POST') {
    const origenId = String(payload?.sedeOrigenId ?? '');
    const destinos: string[] = Array.isArray(payload?.sedeDestinoIds)
      ? payload.sedeDestinoIds.map(String)
      : [];
    if (!origenId || destinos.length === 0) {
      throw new Error('sedeOrigenId y sedeDestinoIds son obligatorios.');
    }
    const outputs: Array<Record<string, unknown>> = getLocalData('outputs_ventas') || [];
    const perteneceOrigen = (o: Record<string, unknown>) =>
      !o.sedeId || String(o.sedeId) === origenId;
    let origen = outputs.filter(
      (o) => perteneceOrigen(o) && o.activo !== false
    );
    if (Array.isArray(payload?.variableIds) && payload.variableIds.length) {
      const ids = new Set(payload.variableIds.map(String));
      origen = origen.filter((o) => ids.has(String(o.id)));
    }
    const variablesReplicadas = origen.map((o) => ({
      id: String(o.id),
      descripcion: String(o.descripcion ?? ''),
    }));
    const sedesDestino: Array<{ sedeId: string; creados: number; actualizados: number }> = [];
    let totalCreados = 0;
    let totalActualizados = 0;
    for (const destId of destinos) {
      let creados = 0;
      let actualizados = 0;
      for (const src of origen) {
        const codigo = src.codigo ? String(src.codigo) : null;
        const desc = String(src.descripcion ?? '').trim().toLowerCase();
        const idx = outputs.findIndex((o) => {
          if (String(o.sedeId ?? '') !== destId) return false;
          if (codigo && o.codigo) return String(o.codigo) === codigo;
          return String(o.descripcion ?? '').trim().toLowerCase() === desc;
        });
        if (idx === -1) {
          outputs.push({
            ...src,
            id: `output-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            sedeId: destId,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
          creados += 1;
        } else {
          outputs[idx] = {
            ...outputs[idx],
            descripcion: src.descripcion,
            valor: src.valor,
            tipoValor: src.tipoValor,
            activo: true,
            updatedAt: new Date().toISOString(),
          };
          actualizados += 1;
        }
      }
      sedesDestino.push({ sedeId: destId, creados, actualizados });
      totalCreados += creados;
      totalActualizados += actualizados;
    }
    setLocalData('outputs_ventas', outputs);
    return {
      sedeOrigenId: origenId,
      soloManuales: null,
      variableIds: Array.isArray(payload?.variableIds) ? payload.variableIds.map(String) : null,
      variablesReplicadas,
      variablesOrigen: origen.length,
      sedesDestino,
      totales: { creados: totalCreados, actualizados: totalActualizados },
    };
  }
  if (path.startsWith('/outputs/') && metodo === 'GET') {
    const id = decodeURIComponent(path.slice('/outputs/'.length));
    const outputs: Array<Record<string, unknown>> = getLocalData('outputs_ventas');
    const found = outputs.find((o) => o.id === id);
    if (!found) throw new Error('Output no encontrado.');
    return found;
  }
  if (path.startsWith('/outputs/') && metodo === 'PATCH') {
    const id = decodeURIComponent(path.slice('/outputs/'.length));
    const outputs: Array<Record<string, unknown>> = getLocalData('outputs_ventas');
    const idx = outputs.findIndex((o) => o.id === id);
    if (idx === -1) throw new Error('Output no encontrado.');
    const prev = outputs[idx];
    outputs[idx] = {
      ...prev,
      ...(payload?.descripcion !== undefined ? { descripcion: String(payload.descripcion) } : {}),
      ...(payload?.valor !== undefined ? { valor: Number(payload.valor) } : {}),
      ...(payload?.tipoValor !== undefined ? { tipoValor: payload.tipoValor } : {}),
      ...(payload?.activo !== undefined ? { activo: payload.activo === true } : {}),
      updatedAt: new Date().toISOString(),
    };
    setLocalData('outputs_ventas', outputs);
    return outputs[idx];
  }
  if (path.startsWith('/outputs/') && metodo === 'DELETE') {
    const id = decodeURIComponent(path.slice('/outputs/'.length));
    const outputs: Array<Record<string, unknown>> = getLocalData('outputs_ventas');
    const idx = outputs.findIndex((o) => o.id === id);
    if (idx !== -1) {
      if (outputs[idx].predefinido === true) {
        outputs[idx] = { ...outputs[idx], activo: false, updatedAt: new Date().toISOString() };
        setLocalData('outputs_ventas', outputs);
      } else {
        setLocalData('outputs_ventas', outputs.filter((o) => o.id !== id));
      }
    }
    return { success: true };
  }

  // Estado de resultados esperados (inputs como ingresos vs outputs como egresos)
  if (path === '/estado-resultados-esperados' && metodo === 'GET') {
    const inputs: Array<Record<string, unknown>> = getLocalData('inputs_ventas');
    const outputs: Array<Record<string, unknown>> = getLocalData('outputs_ventas');
    const sedeFiltro = searchParams.get('sedeId');
    const enSede = (x: Record<string, unknown>) => !sedeFiltro || !x.sedeId || x.sedeId === sedeFiltro;
    const inputsActivos = inputs.filter((i) => i.activo !== false && enSede(i));
    const outputsActivos = outputs.filter((o) => o.activo !== false && enSede(o));

    // Solo se cuantifican en dinero los valores MONETARIO. Las CANTIDADES se
    // emparejan con su ticket (predefinidos) o se muestran sin sumar.
    const porCodigo = new Map<string, Record<string, unknown>>();
    inputsActivos.forEach((i) => {
      if (i.codigo) porCodigo.set(String(i.codigo), i);
    });
    const lineasIngreso: Array<{
      concepto: string;
      cantidad: number | null;
      ticketPromedio: number | null;
      total: number;
    }> = [];
    let totalIngresos = 0;
    const usados = new Set<unknown>();

    const alumnos = porCodigo.get('ALUMNOS_ACTIVOS');
    const ticket = porCodigo.get('TICKET_PROMEDIO');
    if (alumnos && ticket) {
      const cantidad = Number(alumnos.valor ?? 0);
      const tk = Number(ticket.valor ?? 0);
      lineasIngreso.push({
        concepto: 'Academia (alumnos × ticket)',
        cantidad,
        ticketPromedio: tk,
        total: cantidad * tk,
      });
      totalIngresos += cantidad * tk;
      usados.add(alumnos.id);
      usados.add(ticket.id);
    }
    inputsActivos.forEach((i) => {
      if (usados.has(i.id)) return;
      if (i.tipoValor === 'CANTIDAD') {
        lineasIngreso.push({
          concepto: String(i.descripcion ?? ''),
          cantidad: Number(i.valor ?? 0),
          ticketPromedio: null,
          total: 0,
        });
      } else {
        const total = Number(i.valor ?? 0);
        lineasIngreso.push({
          concepto: String(i.descripcion ?? ''),
          cantidad: null,
          ticketPromedio: null,
          total,
        });
        totalIngresos += total;
      }
    });

    const lineasEgreso = outputsActivos
      .filter((o) => o.tipoValor !== 'CANTIDAD')
      .map((o) => ({
        id: String(o.id ?? ''),
        descripcion: String(o.descripcion ?? ''),
        valor: Number(o.valor ?? 0),
      }));
    const totalEgresos = lineasEgreso.reduce((s, l) => s + l.valor, 0);

    const utilidadEsperada = totalIngresos - totalEgresos;
    const margenUtilidad =
      totalIngresos > 0 ? Math.round((utilidadEsperada / totalIngresos) * 1000) / 10 : null;

    return {
      ingresos: { lineas: lineasIngreso, total: totalIngresos },
      egresos: { lineas: lineasEgreso, total: totalEgresos },
      utilidadEsperada,
      margenUtilidad,
    };
  }

  // 8. GET MOVIMIENTOS (pagos y descuentos)
  if (path === '/movimientos' && metodo === 'GET') {
    const jugadorIdParam = searchParams.get('jugadorId');
    const grupoIdParam = searchParams.get('grupoId');
    let movimientos: MovimientoAlumno[] = getLocalData('movimientos');

    if (jugadorIdParam) {
      movimientos = movimientos.filter(m => m.jugadorId === jugadorIdParam);
    }
    if (grupoIdParam) {
      movimientos = movimientos.filter(m => m.grupoId === grupoIdParam);
    }

    return movimientos.sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
  }

  // 9. POST MOVIMIENTOS (registrar pago o descuento)
  if (path === '/movimientos' && metodo === 'POST') {
    const {
      jugadorId,
      grupoId,
      tipo,
      concepto,
      monto,
      fecha,
      notas,
      registradoPor,
      responsable,
      metodoPago,
      mesAplicado,
      montoDescuento,
    } = payload;

    if (!jugadorId || !grupoId || !tipo || !concepto || !monto || !fecha) {
      throw new Error('Faltan campos obligatorios: jugador, grupo, tipo, concepto, monto y fecha.');
    }
    if (monto <= 0) {
      throw new Error('El monto debe ser mayor a cero.');
    }

    const movimientos: MovimientoAlumno[] = getLocalData('movimientos');
    const folio =
      tipo === 'pago'
        ? `NP-${new Date().getFullYear()}-${String(movimientos.length + 1).padStart(5, '0')}`
        : undefined;
    const mesDir =
      typeof mesAplicado === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(mesAplicado.trim())
        ? mesAplicado.trim()
        : undefined;
    const nuevoMovimiento: MovimientoAlumno = {
      id: `mov-${Date.now()}`,
      jugadorId,
      grupoId,
      tipo,
      concepto,
      monto: Number(monto),
      fecha,
      notas,
      registradoPor: registradoPor || 'Coordinador',
      responsable: responsable || registradoPor || 'Coordinador',
      metodoPago: metodoPago || 'EFECTIVO',
      recibo: folio,
      creadoEn: new Date().toISOString(),
      ...(tipo === 'pago' && mesDir ? { mesAplicado: mesDir } : {}),
    };

    movimientos.push(nuevoMovimiento);
    setLocalData('movimientos', movimientos);
    if (folio) {
      const notasPago: NotaPago[] = getLocalData('notas_pago_mock');
      const desc = Number(montoDescuento) || 0;
      const nota: NotaPago = {
        id: `nota-${Date.now()}`,
        folio,
        origen: 'ACADEMIA',
        sedeId: payload.sedeId || '',
        alumnoId: jugadorId,
        concepto,
        montoBruto: Number(monto) + desc,
        montoDescuento: desc,
        montoNeto: Number(monto),
        metodoPago: metodoPago || 'EFECTIVO',
        fechaPago: fecha,
        createdAt: new Date().toISOString(),
      };
      notasPago.push(nota);
      setLocalData('notas_pago_mock', notasPago);
      return { ...nuevoMovimiento, notaPago: nota };
    }
    return nuevoMovimiento;
  }

  // 10. GET REGISTROS FINANCIEROS (nómina, gastos, aportaciones, retiros)
  if (path === '/registros-financieros' && metodo === 'GET') {
    const sedeIdParam = searchParams.get('sedeId');
    const seccionParam = searchParams.get('seccion');
    const mesParam = searchParams.get('mes');
    let registros: RegistroFinanciero[] = getLocalData('registros_financieros');

    if (sedeIdParam) {
      registros = registros.filter((r) => r.sedeId === sedeIdParam);
    }
    if (seccionParam) {
      registros = registros.filter((r) => r.seccion === seccionParam);
    }
    if (mesParam) {
      registros = registros.filter((r) => r.fecha.startsWith(mesParam));
    }
    const fechaDesdeParam = searchParams.get('fechaDesde');
    const fechaHastaParam = searchParams.get('fechaHasta');
    if (!mesParam && fechaDesdeParam) {
      registros = registros.filter((r) => r.fecha >= fechaDesdeParam);
    }
    if (!mesParam && fechaHastaParam) {
      registros = registros.filter((r) => r.fecha <= fechaHastaParam);
    }

    return registros.sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
  }

  // 11. POST REGISTROS FINANCIEROS
  if (path === '/registros-financieros' && metodo === 'POST') {
    const { sedeId, seccion, fecha, clave, nombre, concepto, monto, recibo, responsable, metodoPago, notas, registradoPor, conceptoPresetId, origen: origenPayload, conceptoDetalle } = payload;

    if (!sedeId || !seccion || !concepto || !monto || !fecha) {
      throw new Error('Faltan campos obligatorios: sede, sección, concepto, monto y fecha.');
    }
    if (monto <= 0) {
      throw new Error('El monto debe ser mayor a cero.');
    }

    const origenRegistro =
      String(origenPayload ?? '').toUpperCase() === 'TORNEO'
        ? 'TORNEO'
        : String(origenPayload ?? '').toUpperCase() === 'CURSO_VERANO'
          ? 'CURSO_VERANO'
          : 'ACADEMIA';

    const registros: RegistroFinanciero[] = getLocalData('registros_financieros');
    const id = `reg-${Date.now()}`;
    const nuevoRegistro: RegistroFinanciero = {
      id,
      sedeId,
      seccion,
      fecha,
      clave,
      nombre,
      concepto,
      conceptoPresetId,
      monto: Number(monto),
      recibo,
      responsable,
      metodoPago,
      notas,
      registradoPor: registradoPor || 'Coordinador',
      creadoEn: new Date().toISOString(),
      origen: origenRegistro,
    };

    const esEgresoAcademia = ['gasto', 'nomina', 'retiro'].includes(String(seccion));
    if (esEgresoAcademia) {
      const notasPago: NotaPago[] = getLocalData('notas_pago_mock') || [];
      const year = new Date().getFullYear();
      const folio = `NE-${year}-${String(notasPago.filter((n) => n.folio.startsWith(`NE-${year}`)).length + 1).padStart(6, '0')}`;
      const esCoaMock = esEgresoNominaCoaches(clave, conceptoPresetId);
      const conceptoNota =
        esCoaMock && (nombre?.trim() || responsable?.trim())
          ? `Nomina ${nombre?.trim() || responsable?.trim()}`
          : concepto;
      const detallePartes = [
        esCoaMock ? 'Clave COA' : null,
        typeof conceptoDetalle === 'string' ? conceptoDetalle.trim() : '',
      ].filter(Boolean);
      const nota: NotaPago = {
        id: `nota-eg-${Date.now()}`,
        folio,
        tipoComprobante: 'EGRESO',
        origen: origenRegistro,
        sedeId,
        movimientoId: id,
        concepto: conceptoNota,
        conceptoDetalle: detallePartes.length ? detallePartes.join(' · ') : null,
        montoBruto: Number(monto),
        montoDescuento: 0,
        montoNeto: Number(monto),
        metodoPago: metodoPago || 'EFECTIVO',
        fechaPago: fecha,
        beneficiarioNombre: null,
        createdAt: new Date().toISOString(),
      };
      notasPago.push(nota);
      setLocalData('notas_pago_mock', notasPago);
      nuevoRegistro.recibo = folio;
      nuevoRegistro.notaPagoId = nota.id;
      registros.push(nuevoRegistro);
      setLocalData('registros_financieros', registros);
      return { ...nuevoRegistro, notaPago: nota };
    }

    registros.push(nuevoRegistro);
    setLocalData('registros_financieros', registros);
    return nuevoRegistro;
  }

  // Notas de pago (mock)
  if (path === '/notas-pago' && metodo === 'GET') {
    const notas: NotaPago[] = getLocalData('notas_pago_mock');
    const alumnoId = searchParams.get('alumnoId');
    const inscripcionId = searchParams.get('inscripcionCursoVeranoId');
    const origen = searchParams.get('origen');
    const sedeId = searchParams.get('sedeId');
    const cursoVeranoId = searchParams.get('cursoVeranoId');
    const tipoComprobante = searchParams.get('tipoComprobante')?.toUpperCase();
    return notas.filter((n) => {
      if (alumnoId && n.alumnoId !== alumnoId) return false;
      if (inscripcionId && n.inscripcionCursoVeranoId !== inscripcionId) return false;
      if (origen && n.origen !== origen) return false;
      if (sedeId && n.sedeId !== sedeId) return false;
      if (cursoVeranoId && n.cursoVeranoId !== cursoVeranoId) return false;
      if (tipoComprobante === 'EGRESO') {
        if (n.tipoComprobante !== 'EGRESO') return false;
      } else if (tipoComprobante === 'PAGO') {
        if (n.tipoComprobante === 'EGRESO') return false;
      }
      return true;
    });
  }

  const notaFolioMatch = path.match(/^\/notas-pago\/folio\/([^/]+)$/);
  if (notaFolioMatch && metodo === 'GET') {
    const folio = decodeURIComponent(notaFolioMatch[1]);
    const notas: NotaPago[] = getLocalData('notas_pago_mock');
    const nota = notas.find((n) => n.folio === folio);
    if (!nota) throw new Error('Nota de pago no encontrada.');
    return nota;
  }

  if (path === '/notas-pago/unificar' && metodo === 'POST') {
    const body = (payload ?? {}) as {
      ids?: string[];
      folios?: string[];
      grupoCobroId?: string;
    };
    const todas: NotaPago[] = getLocalData('notas_pago_mock');
    const ids = new Set((body.ids ?? []).map(String));
    const folios = new Set((body.folios ?? []).map((f) => String(f).toUpperCase()));
    const seleccion = todas.filter(
      (n) =>
        ids.has(n.id) ||
        folios.has(n.folio.toUpperCase()) ||
        (body.grupoCobroId && n.grupoCobroId === body.grupoCobroId)
    );
    if (seleccion.length === 0) throw new Error('No se encontraron notas para unificar.');
    const lineas = seleccion.map((n) => ({
      concepto: n.concepto || 'Pago',
      monto: n.montoNeto || n.esteAbono || n.montoBruto || 0,
      detalle: n.folio,
    }));
    const montoBruto = seleccion.reduce((s, n) => s + (n.montoBruto || n.montoNeto || 0), 0);
    const montoDescuento = seleccion.reduce((s, n) => s + (n.montoDescuento || 0), 0);
    const montoNeto = seleccion.reduce(
      (s, n) => s + (n.montoNeto || n.esteAbono || n.montoBruto || 0),
      0
    );
    const base = seleccion[seleccion.length - 1];
    const esEgreso = seleccion.some((n) => n.tipoComprobante === 'EGRESO');
    const folioUni = `${esEgreso ? 'NEU' : 'NPU'}-2026-${String(Date.now()).slice(-6)}`;
    return {
      ...base,
      id: `nota-unificada-${Date.now()}`,
      folio: folioUni,
      tipoComprobante: esEgreso ? 'EGRESO' : 'PAGO',
      concepto:
        seleccion.length > 1
          ? `${esEgreso ? 'Egreso' : 'Cobro'} múltiple (${seleccion.length} conceptos)`
          : base.concepto,
      lineas,
      montoBruto,
      montoDescuento,
      montoNeto,
      esteAbono: montoNeto,
      unificada: true,
      notasFuenteIds: seleccion.map((n) => n.id),
      notasFuenteFolios: seleccion.map((n) => n.folio),
    };
  }

  const notaIdMatch = path.match(/^\/notas-pago\/([^/]+)$/);
  if (
    notaIdMatch &&
    metodo === 'GET' &&
    notaIdMatch[1] !== 'folio' &&
    notaIdMatch[1] !== 'unificar' &&
    notaIdMatch[1] !== 'multiples'
  ) {
    const id = decodeURIComponent(notaIdMatch[1]);
    const notas: NotaPago[] = getLocalData('notas_pago_mock');
    const nota = notas.find((n) => n.id === id);
    if (!nota) throw new Error('Nota de pago no encontrada.');
    return nota;
  }

  // 12. Health
  if (path === '/health' && metodo === 'GET') {
    return { status: 'success', timestamp: new Date().toISOString(), environment: 'mock' };
  }

  // 13. Movimientos categorías
  if (path === '/movimientos/categorias' && metodo === 'GET') {
    return {
      tipos: ['pago', 'descuento', 'ingreso', 'egreso', 'egreso_corporativo', 'aportacion', 'retiro'],
      categoriasIngreso: [
        'MENSUALIDAD',
        'LIGA_LOCAL',
        'UNIFORMES',
        'TORNEOS_INTERNACIONALES',
        'TORNEOS_NACIONALES',
        'OTRO_INGRESO',
      ],
      categoriasEgreso: [
        'NOMINA_COACHES',
        'NOMINA_ADMINISTRATIVA',
        'MANTENIMIENTO',
        'OTRO_EGRESO',
      ],
      metodosPago: ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'],
    };
  }

  // 14. Claves ingreso / egreso (mock vacío — catálogo en constants/pagos)
  if (path === '/claves-ingreso' && metodo === 'GET') {
    let stored = getLocalData('claves_ingreso_catalogo') as Array<{
      id: string;
      clave: string;
      descripcion: string;
      activo: boolean;
      sedeId?: string | null;
      montoSugerido?: number;
    }>;
    if (!Array.isArray(stored) || stored.length === 0) {
      stored = CLAVES_INGRESO.map((c) => ({
        id: `mock-clave-${c.clave.toLowerCase()}`,
        clave: c.clave,
        descripcion: c.label,
        activo: true,
        sedeId: null as string | null,
        montoSugerido: c.montoSugerido,
      }));
      setLocalData('claves_ingreso_catalogo', stored);
    }
    const sedeIdParam = searchParams.get('sedeId');
    let result = stored;
    if (sedeIdParam) {
      result = stored.filter((x) => !x.sedeId || x.sedeId === sedeIdParam);
    }
    const activoParam = searchParams.get('activo');
    if (activoParam === 'true') return result.filter((x) => x.activo !== false);
    if (activoParam === 'false') return result.filter((x) => x.activo === false);
    return result;
  }
  if (path === '/claves-ingreso' && metodo === 'POST') {
    let base = getLocalData('claves_ingreso_catalogo') as Array<{
      id: string;
      clave: string;
      categoria?: string;
      descripcion: string;
      activo: boolean;
      sedeId?: string | null;
    }>;
    if (!Array.isArray(base) || base.length === 0) {
      base = CLAVES_INGRESO.map((c) => ({
        id: `mock-clave-${c.clave.toLowerCase()}`,
        clave: c.clave,
        descripcion: c.label,
        activo: true,
        sedeId: null as string | null,
      }));
    }
    const clave = String(payload.clave ?? '').toUpperCase();
    const sedeId =
      payload.sedeId != null && String(payload.sedeId).trim()
        ? String(payload.sedeId)
        : null;
    // Misma clave OK en otra sede; conflicto con base global o con la misma sede.
    const conflicto = base.find((x) => {
      if (x.clave !== clave) return false;
      const xSede = x.sedeId ?? null;
      if (sedeId) return xSede === null || xSede === sedeId;
      return true;
    });
    if (conflicto) {
      throw new Error(
        sedeId
          ? `La clave "${clave}" ya está registrada ${
              conflicto.sedeId ? 'en esta sede' : 'en el catálogo base'
            }.`
          : `Ya existe la clave de ingreso ${clave}.`
      );
    }
    const item = {
      id: `clave-ing-${Date.now()}`,
      clave,
      categoria: String(payload.categoria ?? 'OTRO_INGRESO'),
      descripcion: String(payload.descripcion ?? ''),
      activo: payload.activo !== false,
      sedeId,
      ambito: payload.ambito ?? 'AMBOS',
      clasificacionId: payload.clasificacionId ?? null,
    };
    base.push(item);
    setLocalData('claves_ingreso_catalogo', base);
    return item;
  }
  if (path === '/claves-ingreso/montos' && metodo === 'GET') {
    const sedeIdParam = searchParams.get('sedeId') || undefined;
    const key = `${STORAGE_PREFIX}claves_ingreso_montos${sedeIdParam ? `_${sedeIdParam}` : ''}`;
    const stored = localStorage.getItem(key);
    if (stored) return JSON.parse(stored);
    return mockMontosClaveIngresoResponseFromFlat(
      mockClavesIngresoMontosIniciales(),
      sedeIdParam
    );
  }
  if (path === '/claves-ingreso/montos' && metodo === 'PUT') {
    const sedeIdParam = payload?.sedeId ? String(payload.sedeId) : undefined;
    const incoming = parseClavesIngresoMontosResponse(payload?.montos ?? payload).montos;
    const key = `${STORAGE_PREFIX}claves_ingreso_montos${sedeIdParam ? `_${sedeIdParam}` : ''}`;
    const stored = localStorage.getItem(key);
    const actuales: ClaveIngresoMonto[] = stored
      ? parseClavesIngresoMontosResponse(JSON.parse(stored)).montos
      : mockClavesIngresoMontosIniciales();
    const map = new Map<string, ClaveIngresoMonto>(
      actuales.map((m): [string, ClaveIngresoMonto] => [m.claveIngresoId, m])
    );
    for (const item of incoming) {
      const prev = map.get(item.claveIngresoId);
      map.set(item.claveIngresoId, {
        claveIngresoId: item.claveIngresoId,
        clave: item.clave ?? prev?.clave,
        descripcion: item.descripcion ?? prev?.descripcion,
        monto: item.monto,
      });
    }
    const next = Array.from(map.values());
    const response = mockMontosClaveIngresoResponseFromFlat(next, sedeIdParam);
    localStorage.setItem(key, JSON.stringify(response));
    return response;
  }
  if (path === '/claves-egreso' && metodo === 'GET') {
    let base = getLocalData('claves_egreso_catalogo') as Array<{
      id: string;
      clave: string;
      categoria?: string;
      descripcion: string;
      activo: boolean;
      montoSugerido?: number;
    }>;
    if (!Array.isArray(base) || base.length === 0) {
      base = CLAVES_EGRESO.map((c) => ({
        id: `clave-egr-${c.id}`,
        clave: c.clave,
        categoria: 'EGRESO',
        descripcion: c.label,
        activo: true,
        montoSugerido: c.montoSugerido,
      }));
      setLocalData('claves_egreso_catalogo', base);
    }
    const activoParam = searchParams.get('activo');
    if (activoParam === 'true') return base.filter((x) => x.activo !== false);
    if (activoParam === 'false') return base.filter((x) => x.activo === false);
    return base;
  }
  if (path === '/claves-egreso' && metodo === 'POST') {
    let base = getLocalData('claves_egreso_catalogo') as Array<{
      id: string;
      clave: string;
      categoria?: string;
      descripcion: string;
      activo: boolean;
    }>;
    if (!Array.isArray(base) || base.length === 0) {
      base = CLAVES_EGRESO.map((c) => ({
        id: `clave-egr-${c.id}`,
        clave: c.clave,
        categoria: 'EGRESO',
        descripcion: c.label,
        activo: true,
      }));
    }
    const clave = String(payload.clave ?? '').toUpperCase();
    if (base.some((x) => x.clave === clave)) {
      throw new Error(`Ya existe la clave de egreso ${clave}.`);
    }
    const item = {
      id: `clave-egr-${Date.now()}`,
      clave,
      categoria: String(payload.categoria ?? 'OTRO_EGRESO'),
      descripcion: String(payload.descripcion ?? ''),
      activo: payload.activo !== false,
    };
    base.push(item);
    setLocalData('claves_egreso_catalogo', base);
    return item;
  }

  if (path === '/usuarios/coaches' && metodo === 'GET') {
    const sedeIdParam = searchParams.get('sedeId') || undefined;
    const activoParam = searchParams.get('activo');
    const users = syncMockUsers().filter((u) => u.rol === 'entrenador');
    let coaches = users.map((u) => ({
      id: u.id,
      email: u.email,
      nombre: u.nombre,
      rol: 'ENTRENADOR',
      sedeId: u.sedeId ?? null,
      sede: u.sedeId
        ? { id: u.sedeId, nombre: MOCK_SEDES.find((s) => s.id === u.sedeId)?.nombre ?? u.sedeId }
        : null,
      activo: true,
    }));
    if (sedeIdParam) coaches = coaches.filter((c) => c.sedeId === sedeIdParam);
    if (activoParam === 'false') coaches = [];
    return coaches;
  }

  if (path === '/descuentos/tipos' && metodo === 'GET') {
    // Mock: el filtro sedeId se ignora; el API real sí filtra por sede.
    return mockTiposDescuentoIniciales();
  }
  if (path === '/descuentos/tipos' && metodo === 'POST') {
    return {
      id: `tipo-desc-${Date.now()}`,
      codigo: String(payload?.codigo ?? '').toUpperCase(),
      descripcion: String(payload?.descripcion ?? ''),
      activo: true,
    };
  }
  if (path.startsWith('/descuentos/tipos/') && metodo === 'PATCH') {
    const id = decodeURIComponent(path.slice('/descuentos/tipos/'.length));
    return {
      id,
      codigo: String(payload?.codigo ?? '').toUpperCase(),
      descripcion: String(payload?.descripcion ?? ''),
      activo: payload?.activo !== false,
    };
  }
  if (path.startsWith('/descuentos/tipos/') && metodo === 'DELETE') {
    return { success: true };
  }
  if (path === '/descuentos/montos' && metodo === 'GET') {
    const sedeIdParam = searchParams.get('sedeId') || undefined;
    const key = `${STORAGE_PREFIX}descuentos_montos${sedeIdParam ? `_${sedeIdParam}` : ''}`;
    const stored = localStorage.getItem(key);
    if (stored) return JSON.parse(stored);
    return mockMontosDescuentoResponseFromFlat(mockDescuentosMontosIniciales(), sedeIdParam);
  }
  if (path === '/descuentos/montos' && metodo === 'PUT') {
    const sedeIdParam = payload?.sedeId ? String(payload.sedeId) : undefined;
    const incoming = parseDescuentosMontosResponse(payload?.montos ?? payload).montos;
    const key = `${STORAGE_PREFIX}descuentos_montos${sedeIdParam ? `_${sedeIdParam}` : ''}`;
    const stored = localStorage.getItem(key);
    const actuales: DescuentoMonto[] = stored
      ? parseDescuentosMontosResponse(JSON.parse(stored)).montos
      : mockDescuentosMontosIniciales();
    const map = new Map<string, DescuentoMonto>(
      actuales.map((m): [string, DescuentoMonto] => [m.tipoDescuentoId, m])
    );
    for (const item of incoming) {
      const prev = map.get(item.tipoDescuentoId);
      map.set(item.tipoDescuentoId, {
        tipoDescuentoId: item.tipoDescuentoId,
        codigo: item.codigo ?? prev?.codigo,
        descripcion: item.descripcion ?? prev?.descripcion,
        modoDescuento: item.modoDescuento ?? prev?.modoDescuento ?? 'MONTO',
        monto: item.monto,
      });
    }
    const next = Array.from(map.values());
    const response = mockMontosDescuentoResponseFromFlat(next, sedeIdParam);
    localStorage.setItem(key, JSON.stringify(response));
    return response;
  }

  if (path === DESCUENTOS_TORNEOS_CLAVES_ENDPOINT && metodo === 'GET') {
    return mockClavesDescuentoTorneoIniciales();
  }
  if (path === DESCUENTOS_TORNEOS_CLAVES_ENDPOINT && metodo === 'POST') {
    return {
      id: `clave-desc-torneo-${Date.now()}`,
      clave: String(payload?.clave ?? '').toUpperCase(),
      descripcion: String(payload?.descripcion ?? ''),
      categoria: String(payload?.categoria ?? ''),
      activo: true,
    };
  }
  if (path.startsWith(`${DESCUENTOS_TORNEOS_CLAVES_ENDPOINT}/`) && metodo === 'PATCH') {
    const id = decodeURIComponent(path.slice(`${DESCUENTOS_TORNEOS_CLAVES_ENDPOINT}/`.length));
    return {
      id,
      clave: String(payload?.clave ?? '').toUpperCase(),
      descripcion: String(payload?.descripcion ?? ''),
      categoria: String(payload?.categoria ?? ''),
      activo: payload?.activo !== false,
    };
  }
  if (path.startsWith(`${DESCUENTOS_TORNEOS_CLAVES_ENDPOINT}/`) && metodo === 'DELETE') {
    return { success: true };
  }
  if (path === DESCUENTOS_TORNEOS_MONTOS_ENDPOINT && metodo === 'GET') {
    const sedeIdParam = searchParams.get('sedeId') || undefined;
    const key = `${STORAGE_PREFIX}descuentos_torneos_montos${sedeIdParam ? `_${sedeIdParam}` : ''}`;
    const stored = localStorage.getItem(key);
    if (stored) return JSON.parse(stored);
    return mockMontosTorneoDescuentoResponseFromFlat(
      mockTorneosDescuentosMontosIniciales(),
      sedeIdParam
    );
  }
  if (path === DESCUENTOS_TORNEOS_MONTOS_ENDPOINT && metodo === 'PUT') {
    const sedeIdParam = payload?.sedeId ? String(payload.sedeId) : undefined;
    const incoming = parseTorneosDescuentosMontosResponse(payload?.montos ?? payload).montos;
    const key = `${STORAGE_PREFIX}descuentos_torneos_montos${sedeIdParam ? `_${sedeIdParam}` : ''}`;
    const stored = localStorage.getItem(key);
    const actuales: TorneoDescuentoMonto[] = stored
      ? parseTorneosDescuentosMontosResponse(JSON.parse(stored)).montos
      : mockTorneosDescuentosMontosIniciales();
    const map = new Map<string, TorneoDescuentoMonto>(
      actuales.map((m): [string, TorneoDescuentoMonto] => [m.claveIngresoId, m])
    );
    for (const item of incoming) {
      const prev = map.get(item.claveIngresoId);
      map.set(item.claveIngresoId, {
        claveIngresoId: item.claveIngresoId,
        clave: item.clave ?? prev?.clave,
        descripcion: item.descripcion ?? prev?.descripcion,
        modoDescuento: item.modoDescuento ?? prev?.modoDescuento ?? 'MONTO',
        monto: item.monto,
      });
    }
    const next = Array.from(map.values());
    const response = mockMontosTorneoDescuentoResponseFromFlat(next, sedeIdParam);
    localStorage.setItem(key, JSON.stringify(response));
    return response;
  }

  if (path === '/torneos/tipos' && metodo === 'GET') {
    return mockTiposTorneoIniciales();
  }
  if (path === '/torneos' && metodo === 'GET') {
    const stored = getLocalData('torneos_catalogo');
    const sedeIdParam = searchParams.get('sedeId');
    if (sedeIdParam) {
      return stored.filter((t: { sedeId?: string }) => t.sedeId === sedeIdParam);
    }
    return stored;
  }
  if (path === '/torneos' && metodo === 'POST') {
    const list = getLocalData('torneos_catalogo');
    const item = {
      id: `torneo-${Date.now()}`,
      nombre: String(payload.nombre ?? ''),
      descripcion: payload.descripcion ? String(payload.descripcion) : null,
      tipoPago: payload.tipoPago === 'SEMANAL' ? 'SEMANAL' : 'TORNEO_COMPLETO',
      montoInscripcion: Number(payload.montoInscripcion ?? 0),
      montoPartido: payload.montoPartido != null ? Number(payload.montoPartido) : null,
      sedeId: payload.sedeId ? String(payload.sedeId) : null,
      fechaInicio: payload.fechaInicio ?? null,
      fechaFin: payload.fechaFin ?? null,
      activo: payload.activo !== false,
    };
    list.push(item);
    setLocalData('torneos_catalogo', list);
    return item;
  }
  if (path === '/torneos/montos' && metodo === 'GET') {
    const sedeIdParam = searchParams.get('sedeId') || undefined;
    const key = `${STORAGE_PREFIX}torneos_montos${sedeIdParam ? `_${sedeIdParam}` : ''}`;
    const stored = localStorage.getItem(key);
    if (stored) return JSON.parse(stored);
    return mockMontosTorneoResponseFromFlat(mockTorneosMontosIniciales(), sedeIdParam);
  }
  if (path === '/torneos/montos' && metodo === 'PUT') {
    const sedeIdParam = payload?.sedeId ? String(payload.sedeId) : undefined;
    const incoming = parseTorneosMontosResponse(payload?.montos ?? payload).montos;
    const key = `${STORAGE_PREFIX}torneos_montos${sedeIdParam ? `_${sedeIdParam}` : ''}`;
    const stored = localStorage.getItem(key);
    const actuales: TorneoMonto[] = stored
      ? parseTorneosMontosResponse(JSON.parse(stored)).montos
      : mockTorneosMontosIniciales();
    const map = new Map<string, TorneoMonto>(
      actuales.map((m): [string, TorneoMonto] => [m.tipoTorneoId, m])
    );
    for (const item of incoming) {
      const prev = map.get(item.tipoTorneoId);
      map.set(item.tipoTorneoId, {
        tipoTorneoId: item.tipoTorneoId,
        codigo: item.codigo ?? prev?.codigo,
        descripcion: item.descripcion ?? prev?.descripcion,
        categoria: item.categoria ?? prev?.categoria ?? 'TORNEO',
        tipoPago: item.tipoPago ?? prev?.tipoPago,
        monto: item.monto,
      });
    }
    const next = Array.from(map.values());
    const response = mockMontosTorneoResponseFromFlat(next, sedeIdParam);
    localStorage.setItem(key, JSON.stringify(response));
    return response;
  }

  // 14b. Egresos corporativos (GET/POST /egresos-corporativos, claves, resumen)
  if (path === '/egresos-corporativos/claves' && metodo === 'GET') {
    return { claves: CLAVES_EGRESO_CORPORATIVO_API };
  }

  if (path === '/egresos-corporativos/resumen' && metodo === 'GET') {
    const sedeIdParam = searchParams.get('sedeId');
    const desde = searchParams.get('fechaDesde');
    const hasta = searchParams.get('fechaHasta');
    let registros: RegistroFinanciero[] = getLocalData('registros_financieros').filter(
      (r: RegistroFinanciero) => r.seccion === 'gasto_corporativo'
    );
    if (sedeIdParam) registros = registros.filter((r) => r.sedeId === sedeIdParam);
    if (desde) registros = registros.filter((r) => r.fecha >= desde);
    if (hasta) registros = registros.filter((r) => r.fecha <= hasta);

    const porClave: Record<string, number> = {};
    for (const r of registros) {
      const k = r.clave || 'OTR';
      porClave[k] = (porClave[k] || 0) + r.monto;
    }
    const totales = {
      total: registros.reduce((s, r) => s + r.monto, 0),
      transacciones: registros.length,
      porClave,
    };
    return parseEgresosCorporativosResumen({
      periodo: { desde: desde || '', hasta: hasta || '' },
      clavesPermitidas: [...CLAVES_EGRESO_CORPORATIVO_API],
      sedes: sedeIdParam
        ? [
            {
              sedeId: sedeIdParam,
              sedeNombre: 'Sede mock',
              ...totales,
            },
          ]
        : [],
      totales,
    });
  }

  if (path === '/egresos-corporativos' && metodo === 'GET') {
    const sedeIdParam = searchParams.get('sedeId');
    const mesParam = searchParams.get('mes');
    const desde = searchParams.get('fechaDesde');
    const hasta = searchParams.get('fechaHasta');
    let registros: RegistroFinanciero[] = getLocalData('registros_financieros').filter(
      (r: RegistroFinanciero) => r.seccion === 'gasto_corporativo'
    );
    if (sedeIdParam) registros = registros.filter((r) => r.sedeId === sedeIdParam);
    if (mesParam) registros = registros.filter((r) => r.fecha.startsWith(mesParam));
    if (!mesParam && desde) registros = registros.filter((r) => r.fecha >= desde);
    if (!mesParam && hasta) registros = registros.filter((r) => r.fecha <= hasta);
    return registros.sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
  }

  if (path === '/egresos-corporativos' && metodo === 'POST') {
    const {
      sedeId,
      fecha,
      clave,
      concepto,
      monto,
      recibo,
      responsable,
      metodoPago,
      registradoPor,
      conceptoPresetId,
      notas,
    } = payload;

    if (!sedeId || !concepto || !monto || !fecha) {
      throw new Error('Faltan campos obligatorios: sede, concepto, monto y fecha.');
    }
    if (monto <= 0) {
      throw new Error('El monto debe ser mayor a cero.');
    }
    const claveFinal = (clave || 'OTR').toUpperCase();
    if (!CLAVES_EGRESO_CORPORATIVO_API.includes(claveFinal as (typeof CLAVES_EGRESO_CORPORATIVO_API)[number])) {
      throw new Error('Clave no corporativa. Use OTR, PAP, SER, MAN, MEJ, TRA, PRE, REM, TOR o DEP.');
    }

    const registros: RegistroFinanciero[] = getLocalData('registros_financieros');
    const nuevoRegistro: RegistroFinanciero = {
      id: `reg-corp-${Date.now()}`,
      sedeId,
      seccion: 'gasto_corporativo',
      fecha,
      clave: claveFinal,
      concepto,
      conceptoPresetId,
      monto: Number(monto),
      recibo,
      responsable,
      metodoPago,
      notas,
      registradoPor: registradoPor || 'Coordinador',
      creadoEn: new Date().toISOString(),
    };
    registros.push(nuevoRegistro);
    setLocalData('registros_financieros', registros);
    return nuevoRegistro;
  }

  // 15. Dashboard ventas (mock: cálculo local)
  if (
    (path === '/dashboard/ventas/resumen' ||
      path === '/dashboard/ventas/cuadre-efectivo' ||
      path === '/dashboard/ventas/utilidad-estimada') &&
    metodo === 'GET'
  ) {
    const mesParam = searchParams.get('fechaDesde')?.slice(0, 7) || new Date().toISOString().slice(0, 7);
    const informe = calcularEstimacionVentas({
      mes: mesParam,
      fechaCorte: searchParams.get('fechaHasta') || new Date().toISOString().slice(0, 10),
      sedes: MOCK_SEDES,
      grupos: MOCK_GRUPOS,
      jugadores: MOCK_JUGADORES,
      ingresos: getLocalData('registros_financieros').filter(
        (r: RegistroFinanciero) => r.seccion === 'nomina'
      ),
      egresos: getLocalData('registros_financieros').filter(
        (r: RegistroFinanciero) =>
          r.seccion === 'gasto' || r.seccion === 'gasto_corporativo'
      ),
      movimientos: getLocalData('movimientos'),
    });
    if (path.includes('resumen')) {
      return {
        periodo: { desde: `${mesParam}-01`, hasta: searchParams.get('fechaHasta') || '' },
        sedes: informe.columnas.map((c) => ({
          sedeId: c.sedeId,
          sedeNombre: c.sedeNombre,
          ninos: c.academica.alumnos,
          academia: {
            ticketPromedio: c.academica.ticketPromedio,
            ventaEsperada: c.academica.ventaEsperadaMes,
            ventaReportada: c.totalIngresosReportado,
            porClave: Object.fromEntries(c.ingresosPorClave.map((r) => [r.clave, r.reportado])),
          },
          torneosPagoCompleto: { ventaEsperada: c.torneosCompletos.ventaEsperadaMes, porClave: {} },
          torneosPagoSemanal: { ventaEsperada: c.torneosSemanales.ventaEsperadaMes, porClave: {} },
          otrosIngresos: { ventaEsperada: c.otrosIngresos.ventaEsperadaMes, porClave: {} },
          resumenFinanciero: {
            totalEsperado: c.totalEsperado,
            ventasReportadas: c.totalIngresosReportado,
            pagosDirectos: c.egresosDirectos,
          },
        })),
      };
    }
    if (path.includes('cuadre-efectivo')) {
      return {
        periodo: { desde: `${mesParam}-01`, hasta: '' },
        sedes: informe.columnas.map((c) => ({
          sedeId: c.sedeId,
          sedeNombre: c.sedeNombre,
          ventaAcumuladaEsperada: c.totalEsperadoCorte,
          ventasEstimadas: {
            efectivo: c.ventasPorMetodo.estimado.efectivo,
            transferencias: c.ventasPorMetodo.estimado.transferencia,
            tarjetas: c.ventasPorMetodo.estimado.tarjeta,
            total: c.ventasPorMetodo.estimado.total,
          },
          ventasReportadas: {
            efectivo: c.ventasPorMetodo.reportado.efectivo,
            transferencias: c.ventasPorMetodo.reportado.transferencia,
            tarjetas: c.ventasPorMetodo.reportado.tarjeta,
            total: c.ventasPorMetodo.reportado.total,
          },
          diferenciaEstimadoVsReportado: {
            efectivo: c.ventasPorMetodo.diferencia.efectivo,
            transferencias: c.ventasPorMetodo.diferencia.transferencia,
            tarjetas: c.ventasPorMetodo.diferencia.tarjeta,
            total: c.ventasPorMetodo.diferencia.total,
          },
          ratioReportadoSobreEstimado: { totalPct: c.ventasPorMetodo.cumplimiento },
        })),
      };
    }
    return {
      periodo: { desde: `${mesParam}-01`, hasta: '' },
      sedes: informe.columnas.map((c) => ({
        sedeId: c.sedeId,
        sedeNombre: c.sedeNombre,
        ventasEsperadas: c.utilidad.ventasEsperadas,
        ventasReportadas: c.utilidad.ventasReportadas,
        gastos: {
          nominaCoaches: c.utilidad.nominaCoaches,
          nominaAdmin: c.utilidad.nominaAdmin,
          arbitros: c.utilidad.arbitros,
          publicidad: c.utilidad.publicidad,
          corporativo: c.utilidad.corporativo,
          rentas: c.utilidad.rentas,
          totalGastosGenerales: c.utilidad.totalGastos,
        },
        utilidadConVentaEsperada: c.utilidad.utilidadEsperada,
        utilidadConVentaReportada: c.utilidad.utilidadReportada,
      })),
    };
  }

  if (path === '/dashboard/caja/final' && metodo === 'GET') {
    const fechaCorte = searchParams.get('fecha') || new Date().toISOString().slice(0, 10);
    const sedeIdParam = searchParams.get('sedeId') || undefined;
    const mesActual = fechaCorte.slice(0, 7);
    const [y, m] = mesActual.split('-').map(Number);
    const mesAnterior =
      m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
    const inicioMes = `${mesActual}-01`;
    const cierreMesAnterior = new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);

    const registros: RegistroFinanciero[] = getLocalData('registros_financieros') || [];
    const movimientos: MovimientoAlumno[] = getLocalData('movimientos') || [];
    const sedesFiltradas = sedeIdParam
      ? MOCK_SEDES.filter((s) => s.id === sedeIdParam)
      : MOCK_SEDES;

    const enRango = (fecha: string, desde?: string, hasta?: string) =>
      (!desde || fecha >= desde) && (!hasta || fecha <= hasta);

    const calcularSede = (sedeId: string) => {
      const gruposSede = new Set(MOCK_GRUPOS.filter((g) => g.sedeId === sedeId).map((g) => g.id));

      const ventasReg = (desde?: string, hasta?: string) =>
        registros
          .filter(
            (r) =>
              r.sedeId === sedeId &&
              r.seccion === 'nomina' &&
              enRango(r.fecha, desde, hasta)
          )
          .reduce((acc, r) => acc + r.monto, 0);

      const ventasAlumnos = (desde?: string, hasta?: string) =>
        movimientos
          .filter(
            (mov) =>
              mov.tipo === 'pago' &&
              gruposSede.has(mov.grupoId) &&
              enRango(mov.fecha, desde, hasta)
          )
          .reduce((acc, mov) => acc + mov.monto, 0);

      const aportaciones = (desde?: string, hasta?: string) =>
        registros
          .filter(
            (r) =>
              r.sedeId === sedeId &&
              r.seccion === 'aportacion' &&
              enRango(r.fecha, desde, hasta)
          )
          .reduce((acc, r) => acc + r.monto, 0);

      const gastos = (desde?: string, hasta?: string) =>
        registros
          .filter(
            (r) =>
              r.sedeId === sedeId &&
              (r.seccion === 'gasto' ||
                r.seccion === 'retiro_efectivo' ||
                r.seccion === 'gasto_corporativo') &&
              enRango(r.fecha, desde, hasta)
          )
          .reduce((acc, r) => acc + r.monto, 0);

      const ventasHistorico = ventasReg(undefined, cierreMesAnterior) + ventasAlumnos(undefined, cierreMesAnterior);
      const aportHistorico = aportaciones(undefined, cierreMesAnterior);
      const gastosHistorico = gastos(undefined, cierreMesAnterior);
      const cajaMesPasado = ventasHistorico + aportHistorico - gastosHistorico;

      const ventasMes = ventasReg(inicioMes, fechaCorte) + ventasAlumnos(inicioMes, fechaCorte);
      const aportMes = aportaciones(inicioMes, fechaCorte);
      const gastosMes = gastos(inicioMes, fechaCorte);
      const cajaFinal = cajaMesPasado + ventasMes + aportMes - gastosMes;

      return {
        cajaMesPasado,
        ventasMesActual: ventasMes,
        aportacionesMesActual: aportMes,
        gastosMesActual: gastosMes,
        cajaFinal,
      };
    };

    const sedesCaja = sedesFiltradas.map((sede) => ({
      sedeId: sede.id,
      sedeNombre: sede.nombre,
      ...calcularSede(sede.id),
    }));

    const totales = sedesCaja.reduce(
      (acc, s) => ({
        cajaMesPasado: acc.cajaMesPasado + s.cajaMesPasado,
        ventasMesActual: acc.ventasMesActual + s.ventasMesActual,
        aportacionesMesActual: acc.aportacionesMesActual + s.aportacionesMesActual,
        gastosMesActual: acc.gastosMesActual + s.gastosMesActual,
        cajaFinal: acc.cajaFinal + s.cajaFinal,
      }),
      {
        cajaMesPasado: 0,
        ventasMesActual: 0,
        aportacionesMesActual: 0,
        gastosMesActual: 0,
        cajaFinal: 0,
      }
    );

    return {
      fechaConsulta: fechaCorte,
      mesActual,
      mesAnterior,
      periodoMesActual: { desde: inicioMes, hasta: fechaCorte },
      cierreMesAnterior,
      sedes: sedesCaja,
      totales,
    };
  }

  if (path === '/dashboard/caja/corte-diario' && metodo === 'GET') {
    const hoy = getLocalTodayISO();
    const fechaDesdeParam =
      searchParams.get('fechaDesde') || searchParams.get('fecha') || hoy;
    const fechaHastaParam =
      searchParams.get('fechaHasta') || searchParams.get('fecha') || fechaDesdeParam;
    const diaDesde =
      fechaDesdeParam <= fechaHastaParam ? fechaDesdeParam : fechaHastaParam;
    const diaHasta =
      fechaDesdeParam <= fechaHastaParam ? fechaHastaParam : fechaDesdeParam;
    const sedeIdParam = searchParams.get('sedeId') || MOCK_SEDES[0]?.id || '';
    const origenParam = (searchParams.get('origen') || 'TODOS').toUpperCase();
    const sede = MOCK_SEDES.find((s) => s.id === sedeIdParam) || MOCK_SEDES[0];
    const movimientos: MovimientoAlumno[] = getLocalData('movimientos') || [];
    const gruposSede = new Set(
      MOCK_GRUPOS.filter((g) => g.sedeId === sedeIdParam).map((g) => g.id)
    );

    const lineas = movimientos
      .filter((m) => m.fecha >= diaDesde && m.fecha <= diaHasta && gruposSede.has(m.grupoId))
      .filter(() => origenParam === 'ACADEMIA' || origenParam === 'TODOS')
      .filter((m) => {
        const tipo = String(m.tipo).toLowerCase();
        return tipo === 'pago' || tipo === 'egreso' || tipo === 'gasto';
      })
      .map((m) => {
        const tipo = String(m.tipo).toLowerCase();
        const esEgreso = tipo === 'egreso' || tipo === 'gasto';
        return {
          id: m.id,
          fecha: m.fecha,
          hora: m.creadoEn || null,
          tipo: (esEgreso ? 'EGRESO' : 'INGRESO') as 'INGRESO' | 'EGRESO',
          origen: 'ACADEMIA' as const,
          concepto: m.concepto,
          monto: m.monto,
          metodoPago: (m.metodoPago || 'EFECTIVO') as 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA',
          folio: m.recibo || null,
          persona: null as string | null,
          detalle: null as string | null,
          registradoPor: m.registradoPor || null,
        };
      });

    const totales = { efectivo: 0, transferencia: 0, tarjeta: 0, total: 0, cantidad: 0 };
    const totalesEgresos = { efectivo: 0, transferencia: 0, tarjeta: 0, total: 0, cantidad: 0 };
    for (const l of lineas) {
      // Las cancelaciones van en apartado aparte y no impactan ingresos/egresos.
      if (l.tipo === 'CANCELACION_INGRESO' || l.tipo === 'CANCELACION_EGRESO') continue;
      const bucket = l.tipo === 'EGRESO' ? totalesEgresos : totales;
      if (l.metodoPago === 'EFECTIVO') bucket.efectivo += l.monto;
      else if (l.metodoPago === 'TRANSFERENCIA') bucket.transferencia += l.monto;
      else bucket.tarjeta += l.monto;
      bucket.total += l.monto;
      bucket.cantidad += 1;
    }

    return {
      fecha: diaDesde,
      fechaDesde: diaDesde,
      fechaHasta: diaHasta,
      sedeId: sede?.id || sedeIdParam,
      sedeNombre: sede?.nombre || 'Sede',
      origen:
        origenParam === 'CURSO_VERANO'
          ? 'CURSO_VERANO'
          : origenParam === 'ACADEMIA'
            ? 'ACADEMIA'
            : 'TODOS',
      totales,
      totalesEgresos,
      neto: totales.total - totalesEgresos.total,
      movimientos: origenParam === 'CURSO_VERANO' ? [] : lineas,
    };
  }

  // 16. GET AUDITORÍA — cruce asistencia vs pagos
  if (path === '/auditoria/alertas' && metodo === 'GET') {
    const mesParam = searchParams.get('mes');
    if (!mesParam) {
      throw new Error('Falta parámetro obligatorio: mes (YYYY-MM)');
    }

    const sedeIdParam = searchParams.get('sedeId') || undefined;
    const grupoIdParam = searchParams.get('grupoId') || undefined;
    const soloAlertas = searchParams.get('soloAlertas') === 'true';
    const busqueda = searchParams.get('busqueda') || undefined;

    const asistencias: RegistroAsistencia[] = getLocalData('asistencias');
    const movimientos: MovimientoAlumno[] = getLocalData('movimientos');

    return calcularAlertasAuditoria(
      MOCK_JUGADORES,
      MOCK_GRUPOS,
      MOCK_SEDES,
      asistencias,
      movimientos,
      { mes: mesParam, sedeId: sedeIdParam, grupoId: grupoIdParam, soloAlertas, busqueda }
    );
  }

  // 17. Adeudos mensuales alumno
  const adeudosMatch = path.match(/^\/api\/v1\/alumnos\/([^/]+)\/adeudos-mensuales$/);
  if (adeudosMatch && metodo === 'GET') {
    const alumnoId = adeudosMatch[1];
    const tarifaQuery = searchParams.get('tarifaMensual');
    const tarifaMensual =
      tarifaQuery && Number(tarifaQuery) > 0 ? Number(tarifaQuery) : 800;
    const mesHastaRef = searchParams.get('mesHasta') || mesActualIso();
    const mesesMaximos = Number(searchParams.get('mesesMaximos') || 24);

    const tempsRaw = getLocalData('temporadas');
    const temps = Array.isArray(tempsRaw) ? tempsRaw : [];
    const tempActiva =
      (temps.find((t: { activa?: boolean }) => t.activa === true) as
        | { id: string; nombre: string; fechaInicio: string; fechaFin: string }
        | undefined) ?? null;
    const mesDesdeTemp = tempActiva?.fechaInicio?.slice(0, 7) ?? null;
    const mesHastaTemp = tempActiva?.fechaFin?.slice(0, 7) ?? null;

    let { mesDesde, mesHasta } = rangoMesesAdeudo(mesHastaRef, undefined, mesesMaximos);
    if (mesDesdeTemp && mesDesde < mesDesdeTemp) mesDesde = mesDesdeTemp;
    if (mesHastaTemp && mesHasta > mesHastaTemp) mesHasta = mesHastaTemp;
    if (mesDesdeTemp && mesHastaTemp && mesDesde > mesHastaTemp) {
      mesDesde = mesDesdeTemp;
      mesHasta = mesDesdeTemp;
    }

    const movimientos: MovimientoAlumno[] = getLocalData('movimientos');
    const justificaciones = getLocalData('justificaciones_adeudo') as Array<
      JustificacionAdeudoRegistro & { alumnoId: string }
    >;

    const resumen = calcularAdeudosAlumnoLocal({
      jugadorId: alumnoId,
      historial: movimientos.filter((m) => m.jugadorId === alumnoId),
      tarifaMensual,
      mesDesde,
      mesHasta,
      justificaciones: justificaciones
        .filter((j) => j.alumnoId === alumnoId)
        .map((j) => ({
          mes: j.mes,
          razon: j.razon,
          justificadoPor: j.justificadoPor,
          justificadoPorId: j.justificadoPorId,
          justificadoPorEmail: j.justificadoPorEmail,
          justificadoEn: j.justificadoEn,
        })),
    });
    const jugadoresAdeudo = getLocalData('jugadores') as Array<{
      id: string;
      justificacion?: string;
      justificacionVigenteMes?: string | null;
    }>;
    const alumnoAdeudo = jugadoresAdeudo.find((j) => j.id === alumnoId);
    let justAlumno =
      alumnoAdeudo?.justificacion === 'PERMISO' || alumnoAdeudo?.justificacion === 'LESION'
        ? alumnoAdeudo.justificacion
        : 'NO_APLICA';
    const mesAhora = mesActualIso();
    if (
      justAlumno !== 'NO_APLICA' &&
      alumnoAdeudo &&
      alumnoAdeudo.justificacionVigenteMes !== mesAhora
    ) {
      justAlumno = 'NO_APLICA';
      const idxReset = jugadoresAdeudo.findIndex((j) => j.id === alumnoId);
      if (idxReset >= 0) {
        jugadoresAdeudo[idxReset] = {
          ...jugadoresAdeudo[idxReset],
          justificacion: 'NO_APLICA',
          justificacionVigenteMes: null,
        };
        setLocalData('jugadores', jugadoresAdeudo);
      }
    }

    return {
      ...resumen,
      temporada: tempActiva
        ? {
            id: String(tempActiva.id),
            nombre: String(tempActiva.nombre),
            fechaInicio: String(tempActiva.fechaInicio).slice(0, 10),
            fechaFin: String(tempActiva.fechaFin).slice(0, 10),
            mesDesde: String(tempActiva.fechaInicio).slice(0, 7),
            mesHasta: String(tempActiva.fechaFin).slice(0, 7),
          }
        : null,
      justificacionAlumno: justAlumno,
    };
  }

  const listarJustifMatch = path.match(/^\/api\/v1\/alumnos\/([^/]+)\/justificaciones-adeudo$/);
  if (listarJustifMatch && metodo === 'GET') {
    const alumnoId = listarJustifMatch[1];
    const justificaciones = getLocalData('justificaciones_adeudo') as Array<
      JustificacionAdeudoRegistro & { alumnoId: string; id?: string }
    >;
    return justificaciones
      .filter((j) => j.alumnoId === alumnoId)
      .map((j) => ({
        id: j.id ?? `just-mock-${j.mes}`,
        mes: j.mes,
        razon: j.razon,
        justificadoPor: {
          id: j.justificadoPorId ?? 'mock-user',
          nombre: j.justificadoPor,
          email: j.justificadoPorEmail,
        },
        justificadoEn: j.justificadoEn,
      }));
  }

  const justificarAdeudoMatch = path.match(
    /^\/api\/v1\/alumnos\/([^/]+)\/justificaciones-adeudo$/
  );
  if (justificarAdeudoMatch && metodo === 'POST') {
    const alumnoId = justificarAdeudoMatch[1];
    const tarifaQuery = searchParams.get('tarifaMensual');
    const tarifaMensual =
      tarifaQuery && Number(tarifaQuery) > 0 ? Number(tarifaQuery) : 800;

    const token = getStoredToken() || '';
    const userIdMatch = token.match(/mock-token-jwt-([^-]+(?:-[^-]+)*?)-\d+$/);
    const users = syncMockUsers();
    const mockUser = userIdMatch
      ? users.find((u) => u.id === userIdMatch[1]) ?? users[0]
      : users[0];

    if (mockUser.rol !== 'coordinador' && mockUser.rol !== 'administrador') {
      throw new Error('Solo coordinadores o administradores pueden justificar adeudos.');
    }

    const { mes, razon, comentarios, porcentajeDescuento, montoDescuento, modo } = payload ?? {};
    if (!mes || !/^\d{4}-\d{2}$/.test(mes)) {
      throw new Error('mes debe ser YYYY-MM.');
    }
    const texto = String(comentarios ?? razon ?? '').trim();
    if (texto.length < 3) {
      throw new Error('Indica comentarios de la justificación.');
    }
    const modoDesc = modo === 'MONTO' ? 'MONTO' : 'PORCENTAJE';
    const pctIn = Number(porcentajeDescuento);
    const montoIn = Number(montoDescuento);
    if (modoDesc === 'PORCENTAJE' && (!Number.isInteger(pctIn) || pctIn < 1 || pctIn > 100)) {
      throw new Error('El porcentaje debe ser un entero entre 1 y 100.');
    }
    if (modoDesc === 'MONTO' && !(montoIn > 0)) {
      throw new Error('Indica el valor a descontar.');
    }

    const jugadoresMock = getLocalData('jugadores') as Array<{
      id: string;
      justificacion?: string;
    }>;
    const alumnoMock = jugadoresMock.find((j) => j.id === alumnoId);
    const justAlumno = alumnoMock?.justificacion ?? 'NO_APLICA';
    if (justAlumno !== 'PERMISO' && justAlumno !== 'LESION') {
      throw new Error(
        'El alumno no tiene justificación activa (permiso o lesión). Selecciónala en el catálogo de jugadores.'
      );
    }

    const justificaciones = getLocalData('justificaciones_adeudo') as Array<
      JustificacionAdeudoRegistro & { alumnoId: string; id?: string }
    >;
    if (justificaciones.some((j) => j.alumnoId === alumnoId && j.mes === mes)) {
      throw new Error(`Ya existe una justificación para el mes ${mes}.`);
    }

    const justPagos = getLocalData('justificaciones_pago') as Array<{
      id: string;
      alumnoId: string;
      mes: string;
      tipo: string;
      comentarios: string;
      porcentajeDescuento: number;
      monto: number;
      justificadoPor: string;
      createdAt: string;
    }>;
    if (justPagos.some((j) => j.alumnoId === alumnoId && j.mes === mes)) {
      throw new Error(`Ya existe una justificación de pago para el mes ${mes}.`);
    }

    const mesHasta = mesActualIso();
    const { mesDesde } = rangoMesesAdeudo(mesHasta, undefined, 24);
    const movimientos: MovimientoAlumno[] = getLocalData('movimientos');
    const previo = calcularAdeudosAlumnoLocal({
      jugadorId: alumnoId,
      historial: movimientos.filter((m) => m.jugadorId === alumnoId),
      tarifaMensual,
      mesDesde,
      mesHasta,
      justificaciones: justificaciones
        .filter((j) => j.alumnoId === alumnoId)
        .map((j) => ({
          mes: j.mes,
          razon: j.razon,
          justificadoPor: j.justificadoPor,
          justificadoPorId: j.justificadoPorId,
          justificadoEn: j.justificadoEn,
        })),
    });
    const mesRow = previo.meses.find((m) => m.mes === mes);
    const baseMonto = mesRow
      ? mesRow.montoExigible > 0
        ? mesRow.montoExigible
        : mesRow.montoAdeudado
      : tarifaMensual;
    let pct = pctIn;
    let montoDesc = 0;
    if (modoDesc === 'MONTO') {
      if (montoIn > baseMonto + 0.009) {
        throw new Error('El valor a descontar no puede superar el adeudo del mes.');
      }
      montoDesc = Math.min(Math.round(montoIn * 100) / 100, baseMonto);
      pct = montoDesc >= baseMonto - 0.009 ? 100 : Math.max(1, Math.round((montoDesc / baseMonto) * 100));
    } else {
      montoDesc =
        pct >= 100 ? baseMonto : Math.round(((baseMonto * pct) / 100) * 100) / 100;
    }

    justPagos.push({
      id: `just-pago-mock-${Date.now()}`,
      alumnoId,
      mes,
      tipo: justAlumno,
      comentarios: texto,
      porcentajeDescuento: pct,
      monto: montoDesc,
      justificadoPor: mockUser.nombre,
      createdAt: new Date().toISOString(),
    });
    setLocalData('justificaciones_pago', justPagos);

    if (pct >= 100) {
      justificaciones.push({
        id: `just-mock-${Date.now()}`,
        alumnoId,
        mes,
        razon: texto,
        justificadoPor: mockUser.nombre,
        justificadoPorId: mockUser.id,
        justificadoPorEmail: mockUser.email,
        justificadoEn: new Date().toISOString(),
      });
      setLocalData('justificaciones_adeudo', justificaciones);
    }

    const idxJ = jugadoresMock.findIndex((j) => j.id === alumnoId);
    if (idxJ >= 0) {
      (jugadoresMock[idxJ] as Record<string, unknown>).ultimaJustificacionPago = {
        mes,
        tipo: justAlumno,
        comentarios: texto,
        porcentajeDescuento: pct,
        monto: montoDesc,
        justificadoPor: mockUser.nombre,
        justificadoEn: new Date().toISOString(),
      };
      setLocalData('jugadores', jugadoresMock);
    }

    return {
      ...calcularAdeudosAlumnoLocal({
        jugadorId: alumnoId,
        historial: movimientos.filter((m) => m.jugadorId === alumnoId),
        tarifaMensual,
        mesDesde,
        mesHasta,
        justificaciones: justificaciones
          .filter((j) => j.alumnoId === alumnoId)
          .map((j) => ({
            mes: j.mes,
            razon: j.razon,
            justificadoPor: j.justificadoPor,
            justificadoPorId: j.justificadoPorId,
            justificadoEn: j.justificadoEn,
          })),
      }),
      justificacionAlumno: justAlumno,
    };
  }

  // 18. TORNEOS — buscar, hoja, pagos
  if (path === '/torneos/buscar' && metodo === 'GET') {
    const q = searchParams.get('q') || '';
    const limit = Number(searchParams.get('limit') || 15);
    if (q.trim().length < 1) return [];
    return filtrarMockTorneosBusqueda(q, limit);
  }

  const hojaTorneoMatch = path.match(/^\/torneos\/equipos\/([^/]+)\/hoja$/);
  if (hojaTorneoMatch && metodo === 'GET') {
    const equipoId = hojaTorneoMatch[1];
    const pagosExtra: Record<string, PagoTorneoRealizado[]> =
      getLocalData('torneos_pagos_extra') || {};
    const hoja = getMockHojaEquipo(equipoId, pagosExtra);
    if (!hoja) throw new Error(`Equipo de torneo ${equipoId} no encontrado.`);
    return hoja;
  }

  const ingresosTorneoListMatch = path === '/torneos/ingresos' && metodo === 'GET';
  if (ingresosTorneoListMatch) {
    const equipoFiltro = searchParams.get('equipoId');
    const torneoFiltro = searchParams.get('torneoId');
    const desde = searchParams.get('desde');
    const hasta = searchParams.get('hasta');
    let ingresos: Array<Record<string, unknown>> = getLocalData('torneos_ingresos_extra') || [];
    if (equipoFiltro) ingresos = ingresos.filter((i) => i.equipoId === equipoFiltro);
    if (torneoFiltro) ingresos = ingresos.filter((i) => i.torneoId === torneoFiltro);
    if (desde) ingresos = ingresos.filter((i) => String(i.fecha).slice(0, 10) >= desde);
    if (hasta) ingresos = ingresos.filter((i) => String(i.fecha).slice(0, 10) <= hasta);
    ingresos = [...ingresos].sort((a, b) =>
      String(b.fecha).localeCompare(String(a.fecha))
    );
    const total = ingresos.reduce((s, i) => s + Number(i.monto || 0), 0);
    return { total, totalIngresos: ingresos.length, ingresos };
  }

  const ingresoTorneoMatch = path.match(/^\/torneos\/equipos\/([^/]+)\/ingresos$/);
  if (ingresoTorneoMatch && metodo === 'POST') {
    const equipoId = ingresoTorneoMatch[1];
    const hojaBase = getMockHojaEquipo(equipoId, getLocalData('torneos_pagos_extra') || {});
    if (!hojaBase) throw new Error(`Equipo de torneo ${equipoId} no encontrado.`);
    const { monto, fecha, clave, concepto, nombre, metodoPago } = payload;
    if (!monto || monto <= 0 || !fecha || !clave) {
      throw new Error('Monto, fecha y clave son obligatorios.');
    }
    // No reduce adeudo ni crea PagoTorneoEquipo: solo simula el movimiento.
    const nuevo = {
      id: `ing-torneo-mock-${Date.now()}`,
      tipo: 'INGRESO',
      equipoId,
      equipoNombre: hojaBase.nombreEquipo ?? null,
      torneoId: hojaBase.torneo?.id ?? null,
      torneoNombre: hojaBase.torneo?.nombre ?? null,
      clave: String(clave),
      categoria: null,
      monto: Number(monto),
      fecha,
      concepto: concepto || null,
      nombre: nombre || hojaBase.nombreRepresentante || null,
      metodoPago: metodoPago || 'EFECTIVO',
      conciliado: true,
      createdAt: new Date().toISOString(),
    };
    const extras: Array<Record<string, unknown>> = getLocalData('torneos_ingresos_extra') || [];
    extras.push(nuevo);
    setLocalData('torneos_ingresos_extra', extras);
    return nuevo;
  }

  // ── Cursos de verano (mock) ──
  const seedCursosVerano = (): Array<Record<string, any>> => {
    let cursos = getLocalData('cursos_verano');
    if (!Array.isArray(cursos) || cursos.length === 0) {
      const sedes = getLocalData('sedes');
      const sede =
        Array.isArray(sedes) && sedes[0] ? sedes[0] : { id: 'sede-cdmx', nombre: 'CDMX' };
      cursos = [
        {
          id: 'curso-verano-1',
          nombre: 'Curso de verano 2026',
          sedeId: sede.id,
          sedeNombre: sede.nombre,
          precioSemanal: 2000,
          precioDiario: 350,
          fechaInicio: '2026-07-01',
          fechaFin: '2026-07-31',
          activo: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ];
      setLocalData('cursos_verano', cursos);
    } else {
      cursos = cursos.map((c: any) => {
        if (c.precioSemanal == null && c.costo != null) {
          return { ...c, precioSemanal: Number(c.costo), precioDiario: Number(c.precioDiario ?? 0) };
        }
        return c;
      });
      setLocalData('cursos_verano', cursos);
    }
    return cursos;
  };
  const contarInscritosCurso = (
    cursoId: string
  ): { total: number; semanal: number; diario: number } => {
    const inscritos: Array<Record<string, any>> = getLocalData('cursos_verano_inscripciones') || [];
    const activos = inscritos.filter((i) => i.cursoVeranoId === cursoId && i.activo !== false);
    const semanal = activos.filter(
      (i) => String(i.modalidadAsistencia || 'SEMANAL').toUpperCase() !== 'DIARIO'
    ).length;
    const diario = activos.filter(
      (i) => String(i.modalidadAsistencia || '').toUpperCase() === 'DIARIO'
    ).length;
    return { total: activos.length, semanal, diario };
  };
  const cursoConContadores = (curso: Record<string, any>) => {
    const c = contarInscritosCurso(curso.id);
    return { ...curso, inscritos: c.total, inscritosSemanal: c.semanal, inscritosDiario: c.diario };
  };
  const preciosCurso = (curso: Record<string, any> | undefined) => ({
    semanal: Number(curso?.precioSemanal ?? curso?.costo ?? 0),
    diario: Number(curso?.precioDiario ?? 0),
  });
  const enrichInscripcion = (
    insc: Record<string, any>,
    curso: Record<string, any> | undefined
  ) => {
    const modalidad =
      String(insc.modalidadAsistencia || 'SEMANAL').toUpperCase() === 'DIARIO'
        ? 'DIARIO'
        : 'SEMANAL';
    const precios = preciosCurso(curso);
    const kitEntregado = insc.kitBienvenidaEntregado === true;
    return {
      ...insc,
      modalidadAsistencia: modalidad,
      modalidadLabel: modalidad === 'DIARIO' ? 'Por día' : 'Por semana',
      precioReferencia: modalidad === 'DIARIO' ? precios.diario : precios.semanal,
      kitBienvenidaEntregado: kitEntregado,
      kitBienvenidaLabel: kitEntregado ? 'Entregado' : 'Pendiente',
    };
  };
  const mockCalcularAdeudosCurso = (
    cursoId: string,
    inscripcionId: string,
    opts: { semana?: string | null; fecha?: string | null } = {}
  ) => {
    const pagos: Array<Record<string, any>> = getLocalData('cursos_verano_pagos') || [];
    const inscritos: Array<Record<string, any>> = getLocalData('cursos_verano_inscripciones') || [];
    const insc = inscritos.find((i) => i.id === inscripcionId);
    const cursos = seedCursosVerano();
    const curso = cursos.find((c) => c.id === cursoId);
    const precios = preciosCurso(curso);
    const pagosInsc = pagos.filter((p) => p.inscripcionId === inscripcionId);
    const creditoPago = (p: Record<string, unknown>) => {
      const cash = Number(p.monto ?? 0);
      const desc = Number(p.montoDescuento ?? 0);
      const esSoloDesc =
        p.soloDescuento === true || (p.esDescuento === true && cash <= 0 && desc > 0);
      if (esSoloDesc) return Number(p.creditoAplicado ?? desc);
      const credito = Number(p.creditoAplicado ?? 0);
      return credito > 0 ? credito : cash + desc;
    };
    const precioIns = Number(curso?.precioInscripcion ?? 0);
    const pagadoIns = pagosInsc
      .filter((p) => String(p.concepto) === 'INSCRIPCION' || (String(p.concepto) === 'OTRO' && !p.semana))
      .reduce((s, p) => s + creditoPago(p), 0);
    const modalidad =
      String(insc?.modalidadAsistencia || 'SEMANAL').toUpperCase() === 'DIARIO'
        ? 'DIARIO'
        : 'SEMANAL';
    const precioCuota = modalidad === 'DIARIO' ? precios.diario : precios.semanal;
    const semana = opts.semana ?? null;
    const pagadoCuota = pagosInsc
      .filter((p) => {
        if (modalidad === 'SEMANAL') {
          return (
            (String(p.concepto) === 'SEMANAL' || String(p.concepto) === 'OTRO') &&
            (!semana || p.semana === semana)
          );
        }
        return String(p.concepto) === 'DIARIO' || String(p.concepto) === 'OTRO';
      })
      .reduce((s, p) => s + creditoPago(p), 0);
    const semanasPagadas = pagosInsc
      .filter((p) => String(p.concepto) === 'SEMANAL')
      .reduce((s, p) => s + Number(p.cantidad ?? 1), 0);
    const diasPagados = pagosInsc
      .filter((p) => String(p.concepto) === 'DIARIO')
      .reduce((s, p) => s + Number(p.cantidad ?? 1), 0);
    const pendienteIns = Math.max(0, precioIns - pagadoIns);
    const pendienteCuota = Math.max(0, precioCuota - pagadoCuota);
    return {
      inscripcionId,
      modalidadAsistencia: modalidad,
      inscripcion: {
        concepto: 'INSCRIPCION',
        precio: precioIns,
        pagado: Math.min(pagadoIns, precioIns),
        pendiente: pendienteIns,
        cubierto: pendienteIns <= 0,
      },
      cuotaActual: {
        concepto: modalidad === 'DIARIO' ? 'DIARIO' : 'SEMANAL',
        precio: precioCuota,
        pagado: Math.min(pagadoCuota, precioCuota),
        pendiente: pendienteCuota,
        semana,
        fecha: opts.fecha ?? null,
        cubierto: pendienteCuota <= 0,
      },
      totalFalta: pendienteIns + pendienteCuota,
      semanasAdelantadas: Math.max(0, semanasPagadas - 1),
      diasAdelantados: Math.max(0, diasPagados - 1),
    };
  };
  const buildInscripcionesResponse = (
    cursoId: string,
    lista: Array<Record<string, any>>
  ) => {
    const cursos = seedCursosVerano();
    const curso = cursos.find((c) => c.id === cursoId);
    const precios = preciosCurso(curso);
    const inscripciones = lista.map((i) => enrichInscripcion(i, curso));
    const semanal = inscripciones.filter((i) => i.modalidadAsistencia === 'SEMANAL').length;
    const diario = inscripciones.filter((i) => i.modalidadAsistencia === 'DIARIO').length;
    const entregados = inscripciones.filter((i) => i.kitBienvenidaEntregado === true).length;
    return {
      resumen: {
        total: inscripciones.length,
        semanal,
        diario,
        precioSemanal: precios.semanal,
        precioDiario: precios.diario,
        kitBienvenida: {
          entregados,
          pendientes: inscripciones.length - entregados,
        },
      },
      inscripciones,
    };
  };

  if (path === '/cursos-verano' && metodo === 'GET') {
    const sedeFiltro = searchParams.get('sedeId');
    const incluirInactivos = searchParams.get('incluirInactivos') === 'true';
    let cursos = seedCursosVerano();
    if (sedeFiltro) cursos = cursos.filter((c) => c.sedeId === sedeFiltro);
    if (!incluirInactivos) cursos = cursos.filter((c) => c.activo !== false);
    return cursos.map(cursoConContadores);
  }

  if (path === '/cursos-verano' && metodo === 'POST') {
    if (!payload?.nombre?.trim()) throw new Error('El nombre es obligatorio.');
    const sedes = getLocalData('sedes');
    const sede =
      (Array.isArray(sedes) && sedes.find((s: any) => s.id === payload.sedeId)) ||
      (Array.isArray(sedes) && sedes[0]) ||
      null;
    const cursos = seedCursosVerano();
    const nuevo = {
      id: `curso-verano-${Date.now()}`,
      nombre: String(payload.nombre).trim(),
      sedeId: payload.sedeId ?? sede?.id ?? null,
      sedeNombre: sede?.nombre ?? null,
      precioSemanal: Number(payload.precioSemanal ?? payload.costo ?? 0),
      precioInscripcion: Number(payload.precioInscripcion ?? 0),
      precioDiario: Number(payload.precioDiario ?? 0),
      fechaInicio: payload.fechaInicio ?? null,
      fechaFin: payload.fechaFin ?? null,
      activo: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    cursos.push(nuevo);
    setLocalData('cursos_verano', cursos);
    return cursoConContadores(nuevo);
  }

  const cursoIdMatch = path.match(/^\/cursos-verano\/([^/]+)$/);
  if (cursoIdMatch && metodo === 'GET') {
    const cursos = seedCursosVerano();
    const curso = cursos.find((c) => c.id === cursoIdMatch[1]);
    if (!curso) throw new Error('Curso de verano no encontrado.');
    return cursoConContadores(curso);
  }
  if (cursoIdMatch && metodo === 'PATCH') {
    const cursos = seedCursosVerano();
    const curso = cursos.find((c) => c.id === cursoIdMatch[1]);
    if (!curso) throw new Error('Curso de verano no encontrado.');
    for (const k of [
      'nombre',
      'precioSemanal',
      'precioDiario',
      'fechaInicio',
      'fechaFin',
      'activo',
    ] as const) {
      if (payload?.[k] !== undefined) curso[k] = payload[k];
    }
    curso.updatedAt = new Date().toISOString();
    setLocalData('cursos_verano', cursos);
    return cursoConContadores(curso);
  }
  if (cursoIdMatch && metodo === 'DELETE') {
    const cursos = seedCursosVerano();
    const curso = cursos.find((c) => c.id === cursoIdMatch[1]);
    if (curso) {
      curso.activo = false;
      setLocalData('cursos_verano', cursos);
    }
    return { ok: true };
  }

  const cursoMovsMatch = path.match(/^\/cursos-verano\/([^/]+)\/movimientos$/);
  if (cursoMovsMatch && metodo === 'GET') {
    const cursoId = cursoMovsMatch[1];
    const tipo = searchParams.get('tipo');
    const flujo = searchParams.get('flujo');
    const desde = searchParams.get('desde');
    const hasta = searchParams.get('hasta');
    let movs: Array<Record<string, any>> = (getLocalData('cursos_verano_movimientos') || []).filter(
      (m: any) => m.cursoVeranoId === cursoId
    );
    if (tipo) {
      const t = tipo.toLowerCase();
      movs = movs.filter((m) => {
        const mt = String(m.tipo ?? m.flujo ?? '').toLowerCase();
        if (t === 'egreso' || t === 'gasto') return /egreso|gasto|nomina|retiro/.test(mt);
        return mt === 'ingreso' || mt === 'ingreso';
      });
    }
    if (flujo) {
      movs = movs.filter((m) => {
        const f =
          m.flujo ??
          (/egreso|gasto|nomina|retiro/i.test(String(m.tipo)) ? 'egreso' : 'ingreso');
        return String(f).toLowerCase() === flujo.toLowerCase();
      });
    }
    if (desde) movs = movs.filter((m) => String(m.fecha).slice(0, 10) >= desde);
    if (hasta) movs = movs.filter((m) => String(m.fecha).slice(0, 10) <= hasta);
    movs = [...movs].map((m) => ({
      ...m,
      flujo:
        m.flujo ??
        (/egreso|gasto|nomina|retiro/i.test(String(m.tipo)) ? 'egreso' : 'ingreso'),
      responsable: m.responsable ?? m.nombre ?? null,
      recibo: m.recibo ?? null,
    }));
    movs.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    const ingresos = movs.filter((m) => m.flujo === 'ingreso');
    const gastos = movs.filter((m) => m.flujo === 'egreso');
    const totalIngresos = ingresos.reduce((s, m) => s + Number(m.monto || 0), 0);
    const totalEgresos = gastos.reduce((s, m) => s + Number(m.monto || 0), 0);
    return {
      totalIngresos,
      totalEgresos,
      neto: totalIngresos - totalEgresos,
      cantidad: movs.length,
      movimientos: movs,
      items: movs,
      ingresos,
      gastos,
    };
  }

  const cursoGastosGetMatch = path.match(/^\/cursos-verano\/([^/]+)\/gastos$/);
  if (cursoGastosGetMatch && metodo === 'GET') {
    const cursoId = cursoGastosGetMatch[1];
    const desde = searchParams.get('desde');
    const hasta = searchParams.get('hasta');
    let movs: Array<Record<string, any>> = (getLocalData('cursos_verano_movimientos') || []).filter(
      (m: any) =>
        m.cursoVeranoId === cursoId &&
        /egreso|gasto|nomina|retiro/i.test(String(m.tipo ?? m.flujo ?? ''))
    );
    if (desde) movs = movs.filter((m) => String(m.fecha).slice(0, 10) >= desde);
    if (hasta) movs = movs.filter((m) => String(m.fecha).slice(0, 10) <= hasta);
    const gastosEnriquecidos: Array<Record<string, any>> = [...movs].map((m) => ({
      ...m,
      flujo: 'egreso',
      responsable: m.responsable ?? m.nombre ?? null,
      recibo: m.recibo ?? null,
      notaPago:
        m.notaPago ??
        (m.recibo && String(m.recibo).startsWith('NE-')
          ? {
              id: m.notaPagoId ?? `nota-${m.id}`,
              folio: m.recibo,
              tipoComprobante: 'EGRESO',
              movimientoId: m.id,
            }
          : null),
    }));
    gastosEnriquecidos.sort((a, b) =>
      String(b.fecha ?? '').localeCompare(String(a.fecha ?? ''))
    );
    movs = gastosEnriquecidos;
    const total = movs.reduce((s, m) => s + Number(m.monto || 0), 0);
    return {
      total,
      cantidad: movs.length,
      gastos: movs,
      movimientos: movs,
      items: movs,
    };
  }

  const cursoIngresosGetMatch = path.match(/^\/cursos-verano\/([^/]+)\/ingresos$/);
  if (cursoIngresosGetMatch && metodo === 'GET') {
    const cursoId = cursoIngresosGetMatch[1];
    const desde = searchParams.get('desde');
    const hasta = searchParams.get('hasta');
    let movs: Array<Record<string, any>> = (getLocalData('cursos_verano_movimientos') || []).filter(
      (m: any) =>
        m.cursoVeranoId === cursoId &&
        !/egreso|gasto|nomina|retiro/i.test(String(m.tipo ?? m.flujo ?? ''))
    );
    if (desde) movs = movs.filter((m) => String(m.fecha).slice(0, 10) >= desde);
    if (hasta) movs = movs.filter((m) => String(m.fecha).slice(0, 10) <= hasta);
    const ingresosEnriquecidos: Array<Record<string, any>> = [...movs].map((m) => ({
      ...m,
      flujo: 'ingreso',
      responsable: m.responsable ?? m.nombre ?? null,
      recibo: m.recibo ?? null,
    }));
    ingresosEnriquecidos.sort((a, b) =>
      String(b.fecha ?? '').localeCompare(String(a.fecha ?? ''))
    );
    movs = ingresosEnriquecidos;
    const total = movs.reduce((s, m) => s + Number(m.monto || 0), 0);
    return {
      total,
      cantidad: movs.length,
      ingresos: movs,
      movimientos: movs,
      items: movs,
    };
  }

  const cursoIngresoMatch = path.match(/^\/cursos-verano\/([^/]+)\/ingresos$/);
  const cursoGastoMatch = path.match(/^\/cursos-verano\/([^/]+)\/gastos$/);
  if ((cursoIngresoMatch || cursoGastoMatch) && metodo === 'POST') {
    const esEgreso = !!cursoGastoMatch;
    const cursoId = (cursoIngresoMatch || cursoGastoMatch)![1];
    const { monto, fecha, clave, concepto, nombre, metodoPago, inscripcionId } = payload || {};
    if (!fecha) throw new Error('La fecha es obligatoria.');
    let montoFinal = monto != null ? Number(monto) : 0;
    if (!esEgreso && inscripcionId && (!montoFinal || montoFinal <= 0)) {
      const cursos = seedCursosVerano();
      const curso = cursos.find((c) => c.id === cursoId);
      const inscritos: Array<Record<string, any>> =
        getLocalData('cursos_verano_inscripciones') || [];
      const insc = inscritos.find((i) => i.id === inscripcionId);
      if (!insc) throw new Error('Inscripción no encontrada.');
      const enriched = enrichInscripcion(insc, curso);
      montoFinal = Number(enriched.precioReferencia ?? 0);
    }
    if (!montoFinal || montoFinal <= 0) throw new Error('Indica un monto válido o selecciona un inscrito.');
    if (esEgreso && !clave) throw new Error('La clave de egreso es obligatoria.');
    const movs: Array<Record<string, any>> = getLocalData('cursos_verano_movimientos') || [];
    const movId = `cv-mov-${Date.now()}`;
    const nuevo: Record<string, any> = {
      id: movId,
      cursoVeranoId: cursoId,
      tipo: esEgreso ? 'EGRESO' : 'INGRESO',
      flujo: esEgreso ? 'egreso' : 'ingreso',
      clave: clave || (esEgreso ? null : 'CUV'),
      categoria: null,
      concepto: concepto || (esEgreso ? 'Gasto curso' : 'Ingreso curso'),
      nombre: nombre || null,
      responsable: payload?.responsable || nombre || null,
      recibo: payload?.recibo || null,
      monto: montoFinal,
      fecha,
      metodoPago: metodoPago || 'EFECTIVO',
      inscripcionId: inscripcionId || null,
      createdAt: new Date().toISOString(),
    };
    if (esEgreso) {
      const notasPago: NotaPago[] = getLocalData('notas_pago_mock') || [];
      const year = new Date().getFullYear();
      const folio = `NE-${year}-${String(notasPago.filter((n) => n.folio.startsWith(`NE-${year}`)).length + 1).padStart(6, '0')}`;
      const conceptoNota =
        esEgresoNominaCoaches(clave, payload?.conceptoPresetId) &&
        (nombre?.trim() || payload?.responsable?.trim())
          ? `Nomina ${nombre?.trim() || payload?.responsable?.trim()}`
          : nuevo.concepto;
      const nota: NotaPago = {
        id: `nota-eg-cv-${Date.now()}`,
        folio,
        tipoComprobante: 'EGRESO',
        origen: 'CURSO_VERANO',
        sedeId: payload?.sedeId || '',
        cursoVeranoId: cursoId,
        movimientoId: movId,
        concepto: conceptoNota,
        montoBruto: montoFinal,
        montoDescuento: 0,
        montoNeto: montoFinal,
        metodoPago: metodoPago || 'EFECTIVO',
        fechaPago: fecha,
        beneficiarioNombre: null,
        createdAt: new Date().toISOString(),
      };
      notasPago.push(nota);
      setLocalData('notas_pago_mock', notasPago);
      nuevo.recibo = folio;
      nuevo.notaPago = {
        id: nota.id,
        folio: nota.folio,
        tipoComprobante: 'EGRESO',
        movimientoId: movId,
      };
      movs.push(nuevo);
      setLocalData('cursos_verano_movimientos', movs);
      return { ...nuevo, notaPago: nota };
    }
    {
      const notasPago: NotaPago[] = getLocalData('notas_pago_mock') || [];
      const year = new Date().getFullYear();
      const folio = `NP-${year}-${String(notasPago.filter((n) => n.folio.startsWith(`NP-${year}`)).length + 1).padStart(6, '0')}`;
      const nota: NotaPago = {
        id: `nota-ing-cv-${Date.now()}`,
        folio,
        tipoComprobante: 'PAGO',
        origen: 'CURSO_VERANO',
        sedeId: payload?.sedeId || '',
        cursoVeranoId: cursoId,
        movimientoId: movId,
        concepto: nuevo.concepto,
        montoBruto: montoFinal,
        montoDescuento: 0,
        montoNeto: montoFinal,
        metodoPago: metodoPago || 'EFECTIVO',
        fechaPago: fecha,
        pagadorNombre: null,
        beneficiarioNombre: null,
        createdAt: new Date().toISOString(),
      };
      notasPago.push(nota);
      setLocalData('notas_pago_mock', notasPago);
      nuevo.recibo = folio;
      nuevo.notaPago = {
        id: nota.id,
        folio: nota.folio,
        tipoComprobante: 'PAGO',
        movimientoId: movId,
      };
      movs.push(nuevo);
      setLocalData('cursos_verano_movimientos', movs);
      return { ...nuevo, notaPago: nota };
    }
  }

  const cursoInscCopiarMatch = path.match(/^\/cursos-verano\/([^/]+)\/inscripciones\/copiar$/);
  if (cursoInscCopiarMatch && metodo === 'POST') {
    const cursoId = cursoInscCopiarMatch[1];
    const modalidad =
      String(payload?.modalidadAsistencia || 'SEMANAL').toUpperCase() === 'DIARIO'
        ? 'DIARIO'
        : 'SEMANAL';
    const inscritos: Array<Record<string, any>> = getLocalData('cursos_verano_inscripciones') || [];
    let candidatos: Array<{ id: string; nombre: string; apellido?: string }> = [];
    if (Array.isArray(payload?.alumnos) && payload.alumnos.length) {
      candidatos = payload.alumnos.map((a: { alumnoId: string; modalidadAsistencia?: string }) => ({
        id: a.alumnoId,
        nombre: 'Alumno',
        apellido: '',
        modalidad:
          String(a.modalidadAsistencia || payload?.modalidadAsistencia || 'SEMANAL').toUpperCase() ===
          'DIARIO'
            ? 'DIARIO'
            : 'SEMANAL',
      }));
    } else if (Array.isArray(payload?.alumnoIds) && payload.alumnoIds.length) {
      candidatos = payload.alumnoIds.map((id: string) => ({ id, nombre: 'Alumno', apellido: '' }));
    } else if (payload?.grupoId) {
      const jugadores = getLocalData('jugadores') || [];
      candidatos = (Array.isArray(jugadores) ? jugadores : [])
        .filter((j: any) => j.grupoId === payload.grupoId)
        .map((j: any) => ({ id: j.id, nombre: j.nombre, apellido: j.apellido ?? '' }));
    }
    let copiados = 0;
    let omitidos = 0;
    for (const cand of candidatos) {
      const yaInscrito = inscritos.some(
        (i) => i.cursoVeranoId === cursoId && i.alumnoId === cand.id
      );
      if (yaInscrito) {
        omitidos += 1;
        continue;
      }
      const modCand =
        (cand as { modalidad?: string }).modalidad ??
        (String(payload?.modalidadAsistencia || 'SEMANAL').toUpperCase() === 'DIARIO'
          ? 'DIARIO'
          : 'SEMANAL');
      inscritos.push({
        id: `cv-insc-${Date.now()}-${cand.id}`,
        cursoVeranoId: cursoId,
        alumnoId: cand.id,
        esAlumnoAcademia: true,
        nombre: cand.nombre,
        apellido: cand.apellido ?? '',
        telefono: null,
        padreTutor: null,
        padreTutor2: null,
        padreTutor2Telefono: null,
        modalidadAsistencia: modCand,
        estatusPago: 'AL_CORRIENTE',
        kitBienvenidaEntregado:
          (cand as { kitBienvenidaEntregado?: boolean }).kitBienvenidaEntregado === true ||
          payload?.kitBienvenidaEntregado === true,
        activo: true,
        createdAt: new Date().toISOString(),
      });
      copiados += 1;
    }
    setLocalData('cursos_verano_inscripciones', inscritos);
    return { copiados, omitidosYaInscritos: omitidos, totalCandidatos: candidatos.length };
  }

  const cursoInscMatch = path.match(/^\/cursos-verano\/([^/]+)\/inscripciones$/);
  if (cursoInscMatch && metodo === 'GET') {
    const cursoId = cursoInscMatch[1];
    const incluirInactivos = searchParams.get('incluirInactivos') === 'true';
    const modalidadFiltro = searchParams.get('modalidadAsistencia');
    const q = searchParams.get('q')?.trim().toLowerCase() ?? '';
    const estatusFiltro = searchParams.get('estatusPago');
    const kitFiltro = searchParams.get('kitBienvenidaEntregado');
    let inscritos: Array<Record<string, any>> = (
      getLocalData('cursos_verano_inscripciones') || []
    ).filter((i: any) => i.cursoVeranoId === cursoId);
    if (!incluirInactivos) inscritos = inscritos.filter((i) => i.activo !== false);
    if (modalidadFiltro) {
      inscritos = inscritos.filter(
        (i) =>
          String(i.modalidadAsistencia || 'SEMANAL').toUpperCase() ===
          modalidadFiltro.toUpperCase()
      );
    }
    if (estatusFiltro) {
      inscritos = inscritos.filter(
        (i) => String(i.estatusPago || '').toUpperCase() === estatusFiltro.toUpperCase()
      );
    }
    if (kitFiltro === 'true') {
      inscritos = inscritos.filter((i) => i.kitBienvenidaEntregado === true);
    } else if (kitFiltro === 'false') {
      inscritos = inscritos.filter((i) => i.kitBienvenidaEntregado !== true);
    }
    if (q) {
      inscritos = inscritos.filter((i) => {
        const texto = `${i.nombre ?? ''} ${i.apellido ?? ''}`.toLowerCase();
        return texto.includes(q);
      });
    }
    return buildInscripcionesResponse(cursoId, inscritos);
  }
  if (cursoInscMatch && metodo === 'POST') {
    const cursoId = cursoInscMatch[1];
    const modalidad =
      String(payload?.modalidadAsistencia || 'SEMANAL').toUpperCase() === 'DIARIO'
        ? 'DIARIO'
        : 'SEMANAL';
    const inscritos: Array<Record<string, any>> = getLocalData('cursos_verano_inscripciones') || [];
    const nuevo = {
      id: `cv-insc-${Date.now()}`,
      cursoVeranoId: cursoId,
      alumnoId: payload?.alumnoId ?? null,
      esAlumnoAcademia: !!payload?.alumnoId,
      nombre: payload?.nombre ?? 'Participante',
      apellido: payload?.apellido ?? '',
      fechaNac: payload?.fechaNac ? String(payload.fechaNac) : null,
      telefono: payload?.telefono ?? null,
      padreTutor: payload?.padreTutor ?? null,
      padreTutor2: payload?.padreTutor2 ?? null,
      padreTutor2Telefono: payload?.padreTutor2Telefono ?? null,
      modalidadAsistencia: modalidad,
      estatusPago: 'AL_CORRIENTE',
      kitBienvenidaEntregado: payload?.kitBienvenidaEntregado === true,
      activo: true,
      createdAt: new Date().toISOString(),
    };
    inscritos.push(nuevo);
    setLocalData('cursos_verano_inscripciones', inscritos);
    return nuevo;
  }

  const cursoAdeudosMatch = path.match(
    /^\/cursos-verano\/([^/]+)\/inscripciones\/([^/]+)\/adeudos$/
  );
  if (cursoAdeudosMatch && metodo === 'GET') {
    return mockCalcularAdeudosCurso(cursoAdeudosMatch[1], cursoAdeudosMatch[2], {
      semana: searchParams.get('semana'),
      fecha: searchParams.get('fecha'),
    });
  }

  const cursoInscIdMatch = path.match(/^\/cursos-verano\/([^/]+)\/inscripciones\/([^/]+)$/);
  if (cursoInscIdMatch && metodo === 'GET') {
    const inscritos: Array<Record<string, any>> = getLocalData('cursos_verano_inscripciones') || [];
    const insc = inscritos.find((i) => i.id === cursoInscIdMatch[2]);
    if (!insc) throw new Error('Inscripción no encontrada.');
    const cursos = seedCursosVerano();
    const curso = cursos.find((c) => c.id === insc.cursoVeranoId);
    return enrichInscripcion(insc, curso);
  }
  if (cursoInscIdMatch && (metodo === 'PATCH' || metodo === 'DELETE')) {
    const inscritos: Array<Record<string, any>> = getLocalData('cursos_verano_inscripciones') || [];
    const insc = inscritos.find((i) => i.id === cursoInscIdMatch[2]);
    if (!insc) throw new Error('Inscripción no encontrada.');
    if (metodo === 'DELETE') {
      setLocalData(
        'cursos_verano_inscripciones',
        inscritos.filter((i) => i.id !== cursoInscIdMatch[2])
      );
      return { ok: true };
    }
    for (const k of [
      'nombre',
      'apellido',
      'fechaNac',
      'telefono',
      'padreTutor',
      'padreTutor2',
      'padreTutor2Telefono',
      'estatusPago',
      'modalidadAsistencia',
      'activo',
      'kitBienvenidaEntregado',
    ] as const) {
      if (payload?.[k] !== undefined) insc[k] = payload[k];
    }
    insc.updatedAt = new Date().toISOString();
    setLocalData('cursos_verano_inscripciones', inscritos);
    const cursos = seedCursosVerano();
    const curso = cursos.find((c) => c.id === insc.cursoVeranoId);
    return enrichInscripcion(insc, curso);
  }

  const cursoAltaAcademiaMatch = path.match(
    /^\/cursos-verano\/([^/]+)\/inscripciones\/([^/]+)\/alta-academia$/
  );
  if (cursoAltaAcademiaMatch && metodo === 'POST') {
    const cursoId = cursoAltaAcademiaMatch[1];
    const inscritos: Array<Record<string, any>> = getLocalData('cursos_verano_inscripciones') || [];
    const insc = inscritos.find((i) => i.id === cursoAltaAcademiaMatch[2]);
    if (!insc) throw new Error('Inscripción no encontrada.');
    if (insc.alumnoId) throw new Error('Esta inscripción ya está vinculada a un alumno de academia.');
    const grupoId = String(payload?.grupoId ?? '');
    if (!grupoId && !payload?.alumnoId) {
      throw new Error('Indica grupoId para crear el alumno, o alumnoId para vincular uno existente.');
    }
    const alumnoId = payload?.alumnoId
      ? String(payload.alumnoId)
      : `alumno-mock-${Date.now()}`;
    insc.alumnoId = alumnoId;
    insc.esAlumnoAcademia = true;
    insc.updatedAt = new Date().toISOString();
    setLocalData('cursos_verano_inscripciones', inscritos);
    if (!payload?.alumnoId) {
      const jugadores: Jugador[] =
        (getLocalData('jugadores') as Jugador[]).length > 0
          ? [...(getLocalData('jugadores') as Jugador[])]
          : [...MOCK_JUGADORES];
      jugadores.push({
        id: alumnoId,
        nombre: `${insc.nombre} ${insc.apellido}`.trim(),
        grupoId,
        estatusPago: 'DEUDOR',
        activo: true,
      } as Jugador);
      setLocalData('jugadores', jugadores);
    }
    const cursos = seedCursosVerano();
    const curso = cursos.find((c) => c.id === cursoId);
    return {
      creado: !payload?.alumnoId,
      alumno: {
        id: alumnoId,
        nombre: insc.nombre,
        apellido: insc.apellido,
        grupoId: grupoId || null,
      },
      inscripcion: enrichInscripcion(insc, curso),
      notasVinculadas: 0,
      notasUnificadasVinculadas: 0,
    };
  }

  const cursoPagosMatch = path.match(/^\/cursos-verano\/([^/]+)\/pagos$/);
  if (cursoPagosMatch && metodo === 'GET') {
    const cursoId = cursoPagosMatch[1];
    const pagos: Array<Record<string, any>> = getLocalData('cursos_verano_pagos') || [];
    let lista = pagos.filter((p) => p.cursoVeranoId === cursoId);
    const inscripcionId = searchParams.get('inscripcionId');
    const concepto = searchParams.get('concepto');
    const semana = searchParams.get('semana');
    const q = searchParams.get('q')?.toLowerCase() ?? '';
    if (inscripcionId) lista = lista.filter((p) => p.inscripcionId === inscripcionId);
    if (concepto) lista = lista.filter((p) => String(p.concepto) === concepto);
    if (semana) lista = lista.filter((p) => p.semana === semana);
    if (q) lista = lista.filter((p) => String(p.nombreInscrito ?? '').toLowerCase().includes(q));
    return lista;
  }
  if (cursoPagosMatch && metodo === 'POST') {
    const cursoId = cursoPagosMatch[1];
    const pagos: Array<Record<string, any>> = getLocalData('cursos_verano_pagos') || [];
    const grupos: Array<Record<string, any>> = getLocalData('cursos_verano_grupos_cobro') || [];
    const inscritos: Array<Record<string, any>> = getLocalData('cursos_verano_inscripciones') || [];
    const insc = inscritos.find((i) => i.id === payload?.inscripcionId);
    const cursos = seedCursosVerano();
    const curso = cursos.find((c) => c.id === cursoId);
    const precios = preciosCurso(curso);
    const conceptoRaw = String(payload?.concepto ?? 'OTRO');
    const conceptoEnum = conceptoRaw.toUpperCase();
    const montoDescuentoPayload = Number(payload?.montoDescuento ?? 0);
    const esDescuentoPuro =
      payload?.soloDescuento === true ||
      (montoDescuentoPayload > 0 && !Number(payload?.monto ?? 0));
    const concepto = esDescuentoPuro ? conceptoEnum : conceptoEnum;
    const cantidad = Math.max(1, Number(payload?.cantidad ?? 1) || 1);
    const adeudosAntes = mockCalcularAdeudosCurso(cursoId, String(payload?.inscripcionId ?? ''), {
      semana: payload?.semana ?? null,
      fecha: payload?.fechaInicio ?? null,
    });
    let monto =
      payload?.monto != null && payload.monto !== '' ? Number(payload.monto) : 0;
    if (!monto && montoDescuentoPayload > 0 && !esDescuentoPuro) {
      monto = montoDescuentoPayload;
    } else if (!monto && !montoDescuentoPayload) {
      if (conceptoEnum === 'INSCRIPCION') {
        monto = adeudosAntes.inscripcion.pendiente;
      } else if (conceptoEnum === 'SEMANAL' || conceptoEnum === 'DIARIO') {
        const pendiente = adeudosAntes.cuotaActual.pendiente;
        const unit = conceptoEnum === 'DIARIO' ? precios.diario : precios.semanal;
        monto = pendiente > 0 ? pendiente : unit * cantidad;
      } else if (insc && !esDescuentoPuro) {
        monto = precios.semanal;
      }
    } else if (
      payload?.cantidad &&
      (conceptoEnum === 'SEMANAL' || conceptoEnum === 'DIARIO') &&
      payload?.monto == null
    ) {
      const unit = conceptoEnum === 'DIARIO' ? precios.diario : precios.semanal;
      monto = unit * cantidad;
    }

    const grupoExistenteId =
      payload?.grupoCobroId != null ? String(payload.grupoCobroId) : '';
    let grupo = grupoExistenteId
      ? grupos.find((g) => String(g.id) === grupoExistenteId)
      : undefined;

    const deudaConcepto =
      conceptoEnum === 'INSCRIPCION'
        ? adeudosAntes.inscripcion?.pendiente ?? 0
        : adeudosAntes.cuotaActual?.pendiente ?? adeudosAntes.totalFalta ?? 0;

    const crearGrupo =
      !grupo &&
      (esDescuentoPuro ||
        montoDescuentoPayload > 0 ||
        (!esDescuentoPuro && monto > 0 && monto < deudaConcepto && deudaConcepto > 0));

    if (crearGrupo) {
      const seq = grupos.length + 1;
      const montoBrutoGrupo = Math.max(deudaConcepto, monto + montoDescuentoPayload, monto);
      const montoDescuentoGrupo = montoDescuentoPayload;
      const montoNetoGrupo = Math.max(0, montoBrutoGrupo - montoDescuentoGrupo);
      grupo = {
        id: `gc-${Date.now()}`,
        folio: `GC-${new Date().getFullYear()}-${String(seq).padStart(6, '0')}`,
        cursoVeranoId: cursoId,
        inscripcionId: payload?.inscripcionId,
        concepto: conceptoEnum,
        montoBruto: montoBrutoGrupo,
        montoDescuento: montoDescuentoGrupo,
        montoNeto: montoNetoGrupo,
        montoPagado: 0,
        pendiente: montoNetoGrupo,
        estado: 'ABIERTO',
        semana: payload?.semana ?? null,
        fechaInicio: payload?.fechaInicio ?? null,
        abonos: [],
      };
      grupos.push(grupo);
    }

    if (grupo && montoDescuentoPayload > 0 && !grupoExistenteId) {
      grupo.montoDescuento = Number(grupo.montoDescuento ?? 0) + montoDescuentoPayload;
      grupo.montoNeto = Math.max(0, Number(grupo.montoBruto) - Number(grupo.montoDescuento));
      grupo.pendiente = Math.max(0, Number(grupo.montoNeto) - Number(grupo.montoPagado ?? 0));
    }

    const numeroAbono = grupo ? (Array.isArray(grupo.abonos) ? grupo.abonos.length : 0) + 1 : undefined;
    const pagoId = `cv-pago-${Date.now()}`;
    const notaId = esDescuentoPuro ? null : `nota-${Date.now()}`;
    const folioNota = esDescuentoPuro
      ? null
      : `NP-${new Date().getFullYear()}-${String(pagos.length + 1).padStart(6, '0')}`;

    if (grupo && !esDescuentoPuro && monto > 0) {
      grupo.montoPagado = Number(grupo.montoPagado ?? 0) + monto;
      grupo.pendiente = Math.max(0, Number(grupo.montoNeto) - Number(grupo.montoPagado));
      if (grupo.pendiente <= 0.009) {
        grupo.pendiente = 0;
        grupo.estado = 'CUBIERTO';
      }
    }

    const nuevo = {
      id: pagoId,
      cursoVeranoId: cursoId,
      inscripcionId: payload?.inscripcionId,
      concepto,
      monto: esDescuentoPuro ? 0 : monto,
      cantidad: conceptoEnum === 'SEMANAL' || conceptoEnum === 'DIARIO' ? cantidad : null,
      montoDescuento: montoDescuentoPayload,
      semana: payload?.semana ?? grupo?.semana ?? null,
      motivoDescuento: payload?.motivoDescuento ?? (esDescuentoPuro ? conceptoRaw : null),
      fecha: new Date().toISOString().slice(0, 10),
      metodoPago: esDescuentoPuro ? null : (payload?.metodoPago || 'EFECTIVO'),
      nombreInscrito: insc ? `${insc.nombre} ${insc.apellido}`.trim() : null,
      esDescuento: esDescuentoPuro,
      soloDescuento: esDescuentoPuro,
      grupoCobroId: grupo?.id,
      grupoCobroFolio: grupo?.folio,
      numeroAbono,
      folio: folioNota ?? undefined,
      notaPagoId: notaId ?? undefined,
    };

    if (grupo) {
      if (!Array.isArray(grupo.abonos)) grupo.abonos = [];
      grupo.abonos.push({
        id: pagoId,
        monto: esDescuentoPuro ? 0 : monto,
        fecha: nuevo.fecha,
        numeroAbono,
        notaPagoId: notaId,
        folio: folioNota,
        soloDescuento: esDescuentoPuro || undefined,
      });
      const idx = grupos.findIndex((g) => g.id === grupo!.id);
      if (idx >= 0) grupos[idx] = grupo;
      else grupos.push(grupo);
      setLocalData('cursos_verano_grupos_cobro', grupos);
    }

    pagos.push(nuevo);
    setLocalData('cursos_verano_pagos', pagos);
    if (!esDescuentoPuro) {
      const movs: Array<Record<string, any>> = getLocalData('cursos_verano_movimientos') || [];
      movs.push({
        id: `cv-mov-${Date.now()}`,
        cursoVeranoId: cursoId,
        tipo: 'INGRESO',
        clave: 'CUV',
        concepto: nuevo.motivoDescuento || concepto,
        monto,
        fecha: nuevo.fecha,
        inscripcionId: payload?.inscripcionId,
        esDescuento: false,
      });
      setLocalData('cursos_verano_movimientos', movs);
    }
    const adeudos = mockCalcularAdeudosCurso(cursoId, String(payload?.inscripcionId ?? ''), {
      semana: payload?.semana ?? null,
      fecha: payload?.fechaInicio ?? null,
    });
    const montoBruto = grupo
      ? Number(grupo.montoBruto)
      : esDescuentoPuro
        ? montoDescuentoPayload
        : monto + montoDescuentoPayload;
    const pagoFinal = esDescuentoPuro ? 0 : monto;
    const brutoPendiente =
      adeudos.totalFalta ??
      (adeudos.inscripcion?.pendiente ?? 0) + (adeudos.cuotaActual?.pendiente ?? 0);
    const notaPago =
      !esDescuentoPuro && notaId && folioNota
        ? {
            id: notaId,
            folio: folioNota,
            origen: 'CURSO_VERANO',
            sedeId: curso?.sedeId ?? '',
            concepto: String(concepto),
            montoBruto,
            montoDescuento: grupo ? Number(grupo.montoDescuento) : montoDescuentoPayload,
            montoNeto: grupo ? Number(grupo.montoNeto) : Math.max(0, montoBruto - montoDescuentoPayload),
            esteAbono: monto,
            pagadoAcumulado: grupo ? Number(grupo.montoPagado) : monto,
            pendiente: grupo ? Number(grupo.pendiente) : 0,
            grupoCobroId: grupo?.id ?? null,
            grupoCobroFolio: grupo?.folio ?? null,
            numeroAbono: numeroAbono ?? null,
            metodoPago: payload?.metodoPago || 'EFECTIVO',
            fechaPago: nuevo.fecha,
            pagoCursoVeranoId: pagoId,
            createdAt: new Date().toISOString(),
          }
        : null;
    return {
      pago: nuevo,
      grupoCobroId: grupo?.id,
      grupoCobro: grupo ?? undefined,
      numeroAbono,
      montoBruto,
      deuda: esDescuentoPuro ? montoDescuentoPayload : montoBruto,
      deudaRestante: esDescuentoPuro ? brutoPendiente : grupo?.pendiente,
      descuentoAplicado: montoDescuentoPayload,
      pagoFinal,
      creditoAplicado: esDescuentoPuro ? montoDescuentoPayload : pagoFinal + montoDescuentoPayload,
      notaPago,
      movimientoId: esDescuentoPuro ? null : `cv-mov-${Date.now()}`,
      adeudos,
      soloDescuento: esDescuentoPuro || undefined,
    };
  }

  const grupoCobroMatch = path.match(/^\/cursos-verano\/([^/]+)\/grupos-cobro\/([^/]+)$/);
  if (grupoCobroMatch && metodo === 'GET') {
    const cursoId = grupoCobroMatch[1];
    const grupoId = decodeURIComponent(grupoCobroMatch[2]);
    const grupos: Array<Record<string, any>> = getLocalData('cursos_verano_grupos_cobro') || [];
    const grupo = grupos.find(
      (g) => String(g.id) === grupoId && String(g.cursoVeranoId) === cursoId
    );
    if (!grupo) throw new Error('Grupo de cobro no encontrado.');
    return grupo;
  }

  const cursoBuscarMatch = path.match(/^\/cursos-verano\/([^/]+)\/alumnos-academia\/buscar$/);
  if (cursoBuscarMatch && metodo === 'GET') {
    const cursoId = cursoBuscarMatch[1];
    const q = (searchParams.get('q') ?? '').trim().toLowerCase();
    const grupoFiltro = searchParams.get('grupoId');
    const sedeFiltro = searchParams.get('sedeId');
    const todasLasSedes = searchParams.get('todasLasSedes') === 'true';
    const limit = Number(searchParams.get('limit') ?? 30);
    const jugadores = getLocalData('jugadores') || [];
    const inscritos: Array<Record<string, any>> = getLocalData('cursos_verano_inscripciones') || [];
    const inscritosIds = new Set(
      inscritos.filter((i) => i.cursoVeranoId === cursoId).map((i) => i.alumnoId)
    );
    const grupos = getLocalData('grupos') || [];
    const sedes = getLocalData('sedes') || [];
    const grupoMap = new Map((Array.isArray(grupos) ? grupos : []).map((g: any) => [g.id, g]));
    const sedeMap = new Map((Array.isArray(sedes) ? sedes : []).map((s: any) => [s.id, s]));
    const cursos = seedCursosVerano();
    const curso = cursos.find((c) => c.id === cursoId);
    const sedeCursoId = curso?.sedeId ?? null;

    const coincide = (j: any) => {
      const nombre = String(j.nombre ?? '');
      const apellido = String(j.apellido ?? '');
      const full = `${nombre} ${apellido}`.trim().toLowerCase();
      return full.includes(q) || nombre.toLowerCase().includes(q) || apellido.toLowerCase().includes(q);
    };

    let lista = (Array.isArray(jugadores) ? jugadores : []).filter((j: any) => {
      if (grupoFiltro && j.grupoId !== grupoFiltro) return false;
      if (!q || q.length < 2) return false;
      if (!coincide(j)) return false;
      const g = grupoMap.get(j.grupoId);
      const sedeAlumno = g?.sedeId ?? null;
      if (sedeFiltro && sedeAlumno !== sedeFiltro) return false;
      if (!todasLasSedes && sedeCursoId && sedeAlumno && sedeAlumno !== sedeCursoId) return false;
      return true;
    });
    lista = lista.slice(0, limit);
    return lista.map((j: any) => {
      const g = grupoMap.get(j.grupoId);
      const sede = g?.sedeId ? sedeMap.get(g.sedeId) : undefined;
      const nombre = String(j.nombre ?? '');
      const apellido = String(j.apellido ?? '');
      return {
        alumnoId: j.id,
        nombre,
        apellido,
        nombreCompleto: `${nombre} ${apellido}`.trim() || nombre,
        grupoId: j.grupoId,
        grupoNombre: g?.nombre ?? null,
        sedeId: g?.sedeId ?? null,
        sedeNombre: sede?.nombre ?? null,
        yaInscritoEnCurso: inscritosIds.has(j.id),
      };
    });
  }

  const cursoDescMatch = path.match(/^\/cursos-verano\/([^/]+)\/descuentos$/);
  if (cursoDescMatch && metodo === 'GET') {
    const cursoId = cursoDescMatch[1];
    const key = `cursos_verano_descuentos_${cursoId}`;
    const stored = getLocalData(key);
    if (Array.isArray(stored) && stored.length) return { montos: stored };
    return {
      montos: [
        {
          tipoDescuentoId: 'desc-hermanos',
          codigo: 'HER',
          descripcion: 'Descuento hermanos',
          modoDescuento: 'PORCENTAJE',
          monto: 10,
          activo: true,
        },
      ],
    };
  }
  if (cursoDescMatch && metodo === 'PUT') {
    const cursoId = cursoDescMatch[1];
    const key = `cursos_verano_descuentos_${cursoId}`;
    const montos = payload?.montos ?? [];
    setLocalData(key, montos);
    return { montos };
  }

  const cursoInputsMatch = path.match(/^\/cursos-verano\/([^/]+)\/inputs$/);
  const cursoOutputsMatch = path.match(/^\/cursos-verano\/([^/]+)\/outputs$/);
  if (cursoInputsMatch && metodo === 'GET') {
    const cursoId = cursoInputsMatch[1];
    const all: Array<Record<string, any>> = getLocalData('cursos_verano_inputs') || [];
    return all.filter((i) => i.cursoVeranoId === cursoId && i.activo !== false);
  }
  if (cursoInputsMatch && metodo === 'POST') {
    const cursoId = cursoInputsMatch[1];
    const all: Array<Record<string, any>> = getLocalData('cursos_verano_inputs') || [];
    const nuevo = {
      id: `cv-input-${Date.now()}`,
      cursoVeranoId: cursoId,
      descripcion: String(payload?.descripcion ?? 'Input'),
      valor: Number(payload?.valor ?? 0),
      tipoValor: payload?.tipoValor === 'CANTIDAD' ? 'CANTIDAD' : 'MONETARIO',
      codigo: payload?.codigo ?? null,
      predefinido: false,
      activo: true,
    };
    all.push(nuevo);
    setLocalData('cursos_verano_inputs', all);
    return nuevo;
  }
  if (cursoOutputsMatch && metodo === 'GET') {
    const cursoId = cursoOutputsMatch[1];
    const all: Array<Record<string, any>> = getLocalData('cursos_verano_outputs') || [];
    return all.filter((i) => i.cursoVeranoId === cursoId && i.activo !== false);
  }
  if (cursoOutputsMatch && metodo === 'POST') {
    const cursoId = cursoOutputsMatch[1];
    const all: Array<Record<string, any>> = getLocalData('cursos_verano_outputs') || [];
    const nuevo = {
      id: `cv-output-${Date.now()}`,
      cursoVeranoId: cursoId,
      descripcion: String(payload?.descripcion ?? 'Output'),
      valor: Number(payload?.valor ?? 0),
      tipoValor: payload?.tipoValor === 'CANTIDAD' ? 'CANTIDAD' : 'MONETARIO',
      codigo: payload?.codigo ?? null,
      predefinido: false,
      activo: true,
    };
    all.push(nuevo);
    setLocalData('cursos_verano_outputs', all);
    return nuevo;
  }

  if (path === '/cursos-verano/estado-resultados-esperados' && metodo === 'GET') {
    const cursoVeranoId = searchParams.get('cursoVeranoId');
    const semana = searchParams.get('semana') ?? '2026-W27';
    const sedeId = searchParams.get('sedeId');
    const inputs: Array<Record<string, any>> = cursoVeranoId
      ? (getLocalData('cursos_verano_inputs') || []).filter(
          (i) => i.cursoVeranoId === cursoVeranoId && i.activo !== false
        )
      : [];
    const outputs: Array<Record<string, any>> = cursoVeranoId
      ? (getLocalData('cursos_verano_outputs') || []).filter(
          (i) => i.cursoVeranoId === cursoVeranoId && i.activo !== false
        )
      : [];
    const ingresosLineas = inputs.map((i) => ({
      concepto: i.descripcion,
      cantidad: i.tipoValor === 'CANTIDAD' ? Number(i.valor) : null,
      ticketPromedio: i.tipoValor === 'MONETARIO' ? Number(i.valor) : null,
      total:
        i.tipoValor === 'CANTIDAD'
          ? Number(i.valor) * 800
          : Number(i.valor),
    }));
    const totalIng = ingresosLineas.reduce((s, l) => s + Number(l.total), 0);
    const egresosLineas = outputs.map((o) => ({
      id: o.id,
      descripcion: o.descripcion,
      valor: Number(o.valor),
    }));
    const totalEgr = egresosLineas.reduce((s, l) => s + Number(l.valor), 0);
    return {
      sedeId,
      cursoVeranoId,
      semana,
      ingresos: { lineas: ingresosLineas, total: totalIng },
      egresos: { lineas: egresosLineas, total: totalEgr },
      utilidadEsperada: totalIng - totalEgr,
      margenUtilidad: totalIng > 0 ? ((totalIng - totalEgr) / totalIng) * 100 : null,
    };
  }

  if (path === '/cursos-verano/resumen-financiero' && metodo === 'GET') {
    const cursoVeranoId = searchParams.get('cursoVeranoId');
    const semanaParam = searchParams.get('semana');
    const sedeId = searchParams.get('sedeId');
    const desdeParam = searchParams.get('desde');
    const hastaParam = searchParams.get('hasta');
    let desde = desdeParam;
    let hasta = hastaParam;
    let semana = semanaParam;
    if (semana && !desde && !hasta) {
      const r = rangoSemanaISO(semana);
      desde = r.desde;
      hasta = r.hasta;
    }
    const cursosCatalogo = seedCursosVerano();
    const cursoIdsSede =
      sedeId && !cursoVeranoId
        ? new Set(cursosCatalogo.filter((c) => c.sedeId === sedeId).map((c) => c.id))
        : null;
    const movs: Array<Record<string, any>> = (getLocalData('cursos_verano_movimientos') || []).filter(
      (m) => {
        if (cursoVeranoId && m.cursoVeranoId !== cursoVeranoId) return false;
        if (cursoIdsSede && !cursoIdsSede.has(String(m.cursoVeranoId))) return false;
        const f = String(m.fecha).slice(0, 10);
        if (desde && f < desde) return false;
        if (hasta && f > hasta) return false;
        return true;
      }
    );
    const esEgreso = (m: Record<string, any>) =>
      /egreso|gasto|nomina|retiro/i.test(String(m.tipo));
    const ingresos = movs
      .filter((m) => !esEgreso(m))
      .reduce((s, m) => s + Number(m.monto || 0), 0);
    const egresos = movs
      .filter((m) => esEgreso(m))
      .reduce((s, m) => s + Number(m.monto || 0), 0);
    const pagos: Array<Record<string, any>> = (getLocalData('cursos_verano_pagos') || []).filter(
      (p) => {
        if (cursoVeranoId && p.cursoVeranoId !== cursoVeranoId) return false;
        if (cursoIdsSede && !cursoIdsSede.has(String(p.cursoVeranoId))) return false;
        const f = String(p.fecha ?? '').slice(0, 10);
        if (!f) return false;
        if (desde && f < desde) return false;
        if (hasta && f > hasta) return false;
        return true;
      }
    );
    const ingresosPorConcepto = new Map<string, number>();
    const egresosPorConcepto = new Map<string, number>();
    let totalDescuentos = 0;
    for (const p of pagos) {
      const concepto = String(p.concepto ?? 'OTRO');
      ingresosPorConcepto.set(
        concepto,
        (ingresosPorConcepto.get(concepto) ?? 0) + Number(p.monto || 0)
      );
      totalDescuentos += Number(p.montoDescuento || 0);
    }
    if (ingresosPorConcepto.size === 0) {
      for (const m of movs.filter((m) => !esEgreso(m))) {
        const concepto = String(m.concepto || m.clave || 'INGRESO');
        ingresosPorConcepto.set(
          concepto,
          (ingresosPorConcepto.get(concepto) ?? 0) + Number(m.monto || 0)
        );
      }
    }
    for (const m of movs.filter((m) => esEgreso(m))) {
      const concepto = String(m.concepto || m.clave || m.nombre || 'EGRESO');
      egresosPorConcepto.set(concepto, (egresosPorConcepto.get(concepto) ?? 0) + Number(m.monto || 0));
    }
    const porCurso = new Map<string, { cursoVeranoId: string; nombre: string; ingresos: number; egresos: number }>();
    for (const m of movs) {
      const cid = String(m.cursoVeranoId ?? '');
      if (!cid) continue;
      const curso = cursosCatalogo.find((c) => c.id === cid);
      const entry = porCurso.get(cid) ?? {
        cursoVeranoId: cid,
        nombre: curso?.nombre ?? 'Curso',
        ingresos: 0,
        egresos: 0,
      };
      const val = Number(m.monto || 0);
      if (esEgreso(m)) entry.egresos += val;
      else entry.ingresos += val;
      porCurso.set(cid, entry);
    }
    const ingresosLista = [...ingresosPorConcepto.entries()].map(([concepto, total]) => ({
      concepto,
      total,
    }));
    const egresosLista = [...egresosPorConcepto.entries()].map(([concepto, total]) => ({
      concepto,
      total,
    }));
    return {
      sedeId,
      cursoVeranoId,
      semana: semana ?? null,
      periodo: 'SEMANAL',
      real: { ingresos, egresos, neto: ingresos - egresos },
      ingresos: { total: ingresos, porConcepto: ingresosLista },
      egresos: { total: egresos, porConcepto: egresosLista },
      pagos: {
        total: pagos.reduce((s, p) => s + Number(p.monto || 0), 0),
        totalDescuentos,
        porConcepto: ingresosLista,
      },
      cursos: [...porCurso.values()].map((c) => ({
        ...c,
        neto: c.ingresos - c.egresos,
      })),
    };
  }

  const pagoTorneoMatch = path.match(/^\/torneos\/equipos\/([^/]+)\/pagos$/);
  if (pagoTorneoMatch && metodo === 'POST') {
    const equipoId = pagoTorneoMatch[1];
    const hojaBase = getMockHojaEquipo(equipoId, getLocalData('torneos_pagos_extra') || {});
    if (!hojaBase) throw new Error(`Equipo de torneo ${equipoId} no encontrado.`);
    const monto = Number(payload?.monto ?? 0);
    const montoDescuento = Number(payload?.montoDescuento ?? 0);
    const fecha = payload?.fecha;
    const metodoPago = payload?.metodoPago;
    const concepto = payload?.concepto;
    if (!fecha || (monto <= 0 && montoDescuento <= 0)) {
      throw new Error('Fecha y un monto o descuento son obligatorios.');
    }
    const nuevo: PagoTorneoRealizado = {
      id: `pago-mock-${Date.now()}`,
      monto: Math.max(0, monto),
      ...(montoDescuento > 0 ? { montoDescuento } : {}),
      fecha,
      metodoPago: metodoPago || 'EFECTIVO',
      concepto: concepto || 'Pago torneo',
      createdAt: new Date().toISOString(),
    };
    const extras: Record<string, PagoTorneoRealizado[]> =
      getLocalData('torneos_pagos_extra') || {};
    extras[equipoId] = [...(extras[equipoId] || []), nuevo];
    setLocalData('torneos_pagos_extra', extras);
    return nuevo;
  }

  // Admin — usuarios y permisos
  if (path === '/admin/usuarios/permisos/catalogo' && metodo === 'GET') {
    return { permisos: MOCK_PERMISOS_CATALOGO };
  }

  if (path === '/admin/usuarios' && metodo === 'GET') {
    let usuarios = getMockAdminUsuarios();
    const activoParam = searchParams.get('activo');
    const rolParam = searchParams.get('rol');
    if (activoParam === 'true') usuarios = usuarios.filter((u) => u.activo);
    if (activoParam === 'false') usuarios = usuarios.filter((u) => !u.activo);
    if (rolParam) usuarios = usuarios.filter((u) => u.rol === rolParam);
    return usuarios;
  }

  if (path === '/admin/usuarios' && metodo === 'POST') {
    const email = String(payload?.email ?? '').trim().toLowerCase();
    const nombre = String(payload?.nombre ?? '').trim();
    const password = String(payload?.password ?? '');
    const rol = String(payload?.rol ?? 'COORDINADOR').toUpperCase() as ApiRolUsuario;
    const sedeId = payload?.sedeId != null ? String(payload.sedeId) : null;

    if (!email || !nombre || !password) {
      throw new Error('Email, nombre y contraseña son obligatorios.');
    }
    if (password.length < 8) {
      throw new Error('La contraseña debe tener al menos 8 caracteres.');
    }
    const rolesConSede: ApiRolUsuario[] = ['COORDINADOR', 'ENTRENADOR', 'CAJERO'];
    if (rolesConSede.includes(rol) && !sedeId) {
      throw new Error('La sede es obligatoria para este rol.');
    }

    const usuarios = getMockAdminUsuarios();
    if (usuarios.some((u) => u.email.toLowerCase() === email)) {
      throw new Error('Ya existe un usuario con ese correo.');
    }

    const nuevo: UsuarioAdmin = {
      id: `usr-${Date.now()}`,
      email,
      nombre,
      rol,
      sedeId,
      activo: true,
      permisosPersonalizados: false,
      permisos: permisosDefectoRol(rol),
      permisosPorDefectoRol: permisosDefectoRol(rol),
      createdAt: new Date().toISOString(),
    };
    usuarios.push(nuevo);
    setMockAdminUsuarios(usuarios);
    return nuevo;
  }

  const adminUsuarioPermisosMatch = path.match(/^\/admin\/usuarios\/([^/]+)\/permisos$/);
  if (adminUsuarioPermisosMatch && metodo === 'PUT') {
    const userId = adminUsuarioPermisosMatch[1];
    const usuarios = getMockAdminUsuarios();
    const idx = usuarios.findIndex((u) => u.id === userId);
    if (idx < 0) throw new Error('Usuario no encontrado.');
    const actual = usuarios[idx];
    const usarPermisosRol = Boolean(payload?.usarPermisosRol);
    const permisos = usarPermisosRol
      ? permisosDefectoRol(actual.rol)
      : Array.isArray(payload?.permisos)
        ? payload.permisos.map(String)
        : actual.permisos;
    const updated: UsuarioAdmin = {
      ...actual,
      permisosPersonalizados: !usarPermisosRol,
      permisos,
      permisosPorDefectoRol: permisosDefectoRol(actual.rol),
    };
    usuarios[idx] = updated;
    setMockAdminUsuarios(usuarios);
    return updated;
  }

  const adminUsuarioMatch = path.match(/^\/admin\/usuarios\/([^/]+)$/);
  if (adminUsuarioMatch) {
    const userId = adminUsuarioMatch[1];
    const usuarios = getMockAdminUsuarios();
    const idx = usuarios.findIndex((u) => u.id === userId);
    if (idx < 0) throw new Error('Usuario no encontrado.');
    if (metodo === 'GET') return usuarios[idx];
    if (metodo === 'PATCH') {
      const actual = usuarios[idx];
      const rolNuevo = payload?.rol ? String(payload.rol).toUpperCase() as ApiRolUsuario : actual.rol;
      const updated: UsuarioAdmin = {
        ...actual,
        nombre: payload?.nombre != null ? String(payload.nombre) : actual.nombre,
        rol: rolNuevo,
        sedeId:
          payload?.sedeId !== undefined
            ? payload.sedeId === null
              ? null
              : String(payload.sedeId)
            : actual.sedeId,
        activo: payload?.activo !== undefined ? Boolean(payload.activo) : actual.activo,
        permisosPorDefectoRol: permisosDefectoRol(rolNuevo),
        permisos: actual.permisosPersonalizados
          ? actual.permisos
          : permisosDefectoRol(rolNuevo),
      };
      usuarios[idx] = updated;
      setMockAdminUsuarios(usuarios);
      return updated;
    }
  }

  // ── Mock: deudores de academia ──
  if (path === '/api/v1/alumnos/deudores' && metodo === 'GET') {
    const grupoIdParam = searchParams.get('grupoId') || undefined;
    const mesesParam = Math.min(Math.max(Number(searchParams.get('meses') || 6), 1), 6);
    const mesHasta = searchParams.get('mesHasta') || mesActualIso();
    const [yy, mm] = mesHasta.split('-').map(Number);
    const meses: { mes: string; mesLabel: string }[] = [];
    const nombresMes = [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
    ];
    for (let i = mesesParam - 1; i >= 0; i--) {
      const d = new Date(yy, mm - 1 - i, 1);
      const mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      meses.push({ mes, mesLabel: `${nombresMes[d.getMonth()]} ${d.getFullYear()}` });
    }
    const mesDesde = meses[0]?.mes ?? mesHasta;

    const jugadores: Jugador[] = getLocalData('jugadores');
    const base = jugadores.length > 0 ? jugadores : [...MOCK_JUGADORES];
    const candidatos = base.filter(
      (j) => (!grupoIdParam || j.grupoId === grupoIdParam) && j.estatusPago === 'DEUDOR'
    );
    const tarifa = 800;
    const deudores = candidatos.map((j) => {
      const mesesAdeudo = meses.map((m) => ({ ...m, montoExigible: tarifa }));
      return {
        alumnoId: j.id,
        nombre: j.nombre,
        apellido: j.apellido ?? '',
        nombreCompleto: j.nombre,
        telefono: j.telefono ?? null,
        activo: j.activo !== false && j.estatusPago !== 'INACTIVO',
        estatusPago: j.estatusPago,
        grupo: { id: j.grupoId, nombre: '', sedeId: '' },
        tarifaMensual: tarifa,
        totalAdeudoPendiente: tarifa * mesesAdeudo.length,
        totalMesesConAdeudo: mesesAdeudo.length,
        mesesAdeudo,
      };
    });
    return {
      mesDesde,
      mesHasta,
      meses: mesesParam,
      sedeId: searchParams.get('sedeId') || null,
      grupoId: grupoIdParam || null,
      totalDeudores: deudores.length,
      totalAdeudoPendiente: deudores.reduce((s, d) => s + d.totalAdeudoPendiente, 0),
      deudores,
    };
  }

  // ── Mock: deudores de torneos ──
  if (path === '/torneos/deudores' && metodo === 'GET') {
    const torneoIdParam = searchParams.get('torneoId') || undefined;
    const equipoIdParam = searchParams.get('equipoId') || undefined;
    const mesesParam = Math.min(Math.max(Number(searchParams.get('meses') || 6), 1), 6);
    const mesHasta = searchParams.get('mesHasta') || mesActualIso();
    const [yy, mm] = mesHasta.split('-').map(Number);
    const dDesde = new Date(yy, mm - 1 - (mesesParam - 1), 1);
    const mesDesde = `${dDesde.getFullYear()}-${String(dDesde.getMonth() + 1).padStart(2, '0')}`;

    const torneosCat = getLocalData('torneos_catalogo') as Array<{
      id: string;
      nombre: string;
      tipoPago?: string;
      montoInscripcion?: number;
    }>;
    const equiposMock = getLocalData('torneos_equipos') as Array<{
      id: string;
      torneoId: string;
      nombre: string;
      representanteNombre?: string | null;
      representanteTelefono?: string | null;
      montoTotalPactado?: number | null;
    }>;

    const deudores = equiposMock
      .filter((e) => (!torneoIdParam || e.torneoId === torneoIdParam))
      .filter((e) => (!equipoIdParam || e.id === equipoIdParam))
      .map((e) => {
        const torneo = torneosCat.find((t) => t.id === e.torneoId);
        const montoExigible = Number(e.montoTotalPactado ?? torneo?.montoInscripcion ?? 0);
        return {
          equipoId: e.id,
          nombreEquipo: e.nombre,
          representanteNombre: e.representanteNombre ?? null,
          representanteTelefono: e.representanteTelefono ?? null,
          torneo: {
            id: e.torneoId,
            nombre: torneo?.nombre ?? '',
            tipoPago: torneo?.tipoPago === 'SEMANAL' ? 'SEMANAL' : 'TORNEO_COMPLETO',
          },
          montoExigible,
          montoPagado: 0,
          montoAdeudado: montoExigible,
        };
      })
      .filter((d) => d.montoAdeudado > 0);

    return {
      mesDesde,
      mesHasta,
      meses: mesesParam,
      torneoId: torneoIdParam || null,
      equipoId: equipoIdParam || null,
      totalDeudores: deudores.length,
      totalAdeudoPendiente: deudores.reduce((s, d) => s + d.montoAdeudado, 0),
      deudores,
    };
  }

  // ── Mocks: fotos de jugadores ──
  const jugadorFotoMatch = path.match(/^\/jugadores\/([^/]+)\/foto$/);
  if (jugadorFotoMatch) {
    const jugadorId = jugadorFotoMatch[1];
    const jugadores: Jugador[] = getLocalData('jugadores');
    const idx = jugadores.findIndex((j) => j.id === jugadorId);
    const fotoUrl = metodo === 'DELETE' ? null : `/uploads/alumnos/${jugadorId}.jpg`;
    if (idx >= 0) {
      jugadores[idx] = { ...jugadores[idx], fotoUrl };
      setLocalData('jugadores', jugadores);
      return { ...jugadores[idx], apellido: jugadores[idx].apellido ?? '' };
    }
    return { id: jugadorId, nombre: '', apellido: '', grupoId: '', fotoUrl };
  }

  // ── Mocks: equipos de torneo ──
  const getEquiposMock = (): Array<EquipoTorneo & { torneoId: string }> =>
    getLocalData('torneos_equipos');
  const setEquiposMock = (data: unknown) => setLocalData('torneos_equipos', data);
  const getMiembrosMayoresMock = (): Record<string, MiembroJugadorMayor[]> =>
    JSON.parse(localStorage.getItem(`${STORAGE_PREFIX}equipos_jugadores`) || '{}');
  const setMiembrosMayoresMock = (data: unknown) =>
    localStorage.setItem(`${STORAGE_PREFIX}equipos_jugadores`, JSON.stringify(data));
  const getMiembrosAlumnosMock = (): Record<string, MiembroAlumno[]> =>
    JSON.parse(localStorage.getItem(`${STORAGE_PREFIX}equipos_alumnos`) || '{}');
  const setMiembrosAlumnosMock = (data: unknown) =>
    localStorage.setItem(`${STORAGE_PREFIX}equipos_alumnos`, JSON.stringify(data));
  const getJugadoresMayoresMock = (): JugadorMayor[] => getLocalData('jugadores_mayores');
  const setJugadoresMayoresMock = (data: unknown) => setLocalData('jugadores_mayores', data);

  if (path === '/torneos/jugadores-mayores') {
    if (metodo === 'GET') {
      const q = (searchParams.get('q') ?? '').toLowerCase();
      const list = getJugadoresMayoresMock();
      return q
        ? list.filter((j) => `${j.nombre} ${j.apellido}`.toLowerCase().includes(q))
        : list;
    }
    if (metodo === 'POST') {
      const list = getJugadoresMayoresMock();
      const nombre = String(payload?.nombre ?? '');
      const apellido = String(payload?.apellido ?? '');
      const nuevo: JugadorMayor = {
        id: `jm-${Date.now()}`,
        nombre,
        apellido,
        nombreCompleto: [nombre, apellido].filter(Boolean).join(' '),
        telefono: payload?.telefono ?? null,
        email: payload?.email ?? null,
        activo: true,
      };
      list.push(nuevo);
      setJugadoresMayoresMock(list);
      return nuevo;
    }
  }

  const torneoDetalleMatch = path.match(/^\/torneos\/([^/]+)$/);
  if (
    torneoDetalleMatch &&
    !['tipos', 'montos', 'buscar', 'deudores', 'jugadores-mayores', 'ingresos'].includes(
      torneoDetalleMatch[1]
    )
  ) {
    const torneoId = torneoDetalleMatch[1];
    const lista = getLocalData('torneos_catalogo');
    const idx = lista.findIndex((t: { id: string }) => t.id === torneoId);
    if (metodo === 'GET') {
      if (idx < 0) throw new Error('Torneo no encontrado.');
      const torneo = lista[idx];
      const equipos = getEquiposMock().filter((e) => e.torneoId === torneoId);
      return { ...torneo, equipos };
    }
    if (metodo === 'PATCH') {
      if (idx < 0) throw new Error('Torneo no encontrado.');
      const actual = { ...lista[idx] };
      if (payload?.nombre != null) actual.nombre = String(payload.nombre);
      if (payload?.descripcion !== undefined) {
        actual.descripcion = payload.descripcion ? String(payload.descripcion) : null;
      }
      if (payload?.tipoPago != null) {
        actual.tipoPago = payload.tipoPago === 'SEMANAL' ? 'SEMANAL' : 'TORNEO_COMPLETO';
      }
      if (payload?.montoInscripcion != null) {
        actual.montoInscripcion = Number(payload.montoInscripcion);
      }
      if (payload?.montoPartido !== undefined) {
        actual.montoPartido =
          payload.montoPartido == null ? null : Number(payload.montoPartido);
      }
      if (payload?.fechaInicio !== undefined) {
        actual.fechaInicio = payload.fechaInicio
          ? String(payload.fechaInicio).slice(0, 10)
          : null;
      }
      if (payload?.fechaFin !== undefined) {
        actual.fechaFin = payload.fechaFin ? String(payload.fechaFin).slice(0, 10) : null;
      }
      if (payload?.activo !== undefined) actual.activo = payload.activo !== false;
      lista[idx] = actual;
      setLocalData('torneos_catalogo', lista);
      return actual;
    }
  }

  const torneoEquiposMatch = path.match(/^\/torneos\/([^/]+)\/equipos$/);
  if (torneoEquiposMatch && metodo === 'POST') {
    const torneoId = torneoEquiposMatch[1];
    const equipos = getEquiposMock();
    const nuevo: EquipoTorneo & { torneoId: string } = {
      id: `eq-${Date.now()}`,
      torneoId,
      nombre: String(payload?.nombre ?? ''),
      representanteNombre: payload?.representanteNombre ?? null,
      representanteTelefono: payload?.representanteTelefono ?? null,
      representanteEmail: payload?.representanteEmail ?? null,
      montoTotalPactado: payload?.montoTotalPactado ?? null,
      activo: true,
      fechaActivacion: new Date().toISOString(),
      fechaDesactivacion: null,
    };
    equipos.push(nuevo);
    setEquiposMock(equipos);
    return nuevo;
  }

  const equipoJugadorItemMatch = path.match(/^\/torneos\/equipos\/([^/]+)\/jugadores\/([^/]+)$/);
  if (equipoJugadorItemMatch) {
    const [, equipoId, jmId] = equipoJugadorItemMatch;
    const mapa = getMiembrosMayoresMock();
    const lista = mapa[equipoId] ?? [];
    if (metodo === 'DELETE') {
      mapa[equipoId] = lista.filter((m) => m.jugadorMayorId !== jmId);
      setMiembrosMayoresMock(mapa);
      return { equipoId, jugadorMayorId: jmId, eliminado: true };
    }
    if (metodo === 'PATCH') {
      mapa[equipoId] = lista.map((m) =>
        m.jugadorMayorId === jmId
          ? {
              ...m,
              ...(payload?.numeroCamiseta !== undefined && {
                numeroCamiseta: payload.numeroCamiseta,
              }),
              ...(payload?.nombre !== undefined && { nombre: String(payload.nombre) }),
              ...(payload?.apellido !== undefined && { apellido: String(payload.apellido) }),
            }
          : m
      );
      setMiembrosMayoresMock(mapa);
      return mapa[equipoId].find((m) => m.jugadorMayorId === jmId) ?? {};
    }
  }

  const equipoJugadoresMatch = path.match(/^\/torneos\/equipos\/([^/]+)\/jugadores$/);
  if (equipoJugadoresMatch) {
    const equipoId = equipoJugadoresMatch[1];
    const mapa = getMiembrosMayoresMock();
    if (metodo === 'GET') return mapa[equipoId] ?? [];
    if (metodo === 'POST') {
      const mayores = getJugadoresMayoresMock();
      let jugadorMayorId = payload?.jugadorMayorId as string | undefined;
      let nombre = String(payload?.nombre ?? '');
      let apellido = String(payload?.apellido ?? '');
      if (jugadorMayorId) {
        const existente = mayores.find((j) => j.id === jugadorMayorId);
        if (existente) {
          nombre = existente.nombre;
          apellido = existente.apellido;
        }
      } else {
        const nuevo: JugadorMayor = {
          id: `jm-${Date.now()}`,
          nombre,
          apellido,
          nombreCompleto: [nombre, apellido].filter(Boolean).join(' '),
          telefono: payload?.telefono ?? null,
          email: payload?.email ?? null,
          activo: true,
        };
        mayores.push(nuevo);
        setJugadoresMayoresMock(mayores);
        jugadorMayorId = nuevo.id;
      }
      const miembro: MiembroJugadorMayor = {
        jugadorMayorId: jugadorMayorId!,
        nombre,
        apellido,
        nombreCompleto: [nombre, apellido].filter(Boolean).join(' '),
        numeroCamiseta: payload?.numeroCamiseta ?? null,
      };
      mapa[equipoId] = [
        ...(mapa[equipoId] ?? []).filter((m) => m.jugadorMayorId !== jugadorMayorId),
        miembro,
      ];
      setMiembrosMayoresMock(mapa);
      return miembro;
    }
  }

  const equipoAlumnoItemMatch = path.match(/^\/torneos\/equipos\/([^/]+)\/alumnos\/([^/]+)$/);
  if (equipoAlumnoItemMatch) {
    const [, equipoId, alumnoId] = equipoAlumnoItemMatch;
    const mapa = getMiembrosAlumnosMock();
    const lista = mapa[equipoId] ?? [];
    if (metodo === 'DELETE') {
      mapa[equipoId] = lista.filter((m) => m.alumnoId !== alumnoId);
      setMiembrosAlumnosMock(mapa);
      return { equipoId, alumnoId, eliminado: true };
    }
    if (metodo === 'PATCH') {
      mapa[equipoId] = lista.map((m) =>
        m.alumnoId === alumnoId
          ? {
              ...m,
              ...(payload?.numeroCamiseta !== undefined && {
                numeroCamiseta: payload.numeroCamiseta,
              }),
            }
          : m
      );
      setMiembrosAlumnosMock(mapa);
      return mapa[equipoId].find((m) => m.alumnoId === alumnoId) ?? {};
    }
  }

  const equipoAlumnosMatch = path.match(/^\/torneos\/equipos\/([^/]+)\/alumnos$/);
  if (equipoAlumnosMatch) {
    const equipoId = equipoAlumnosMatch[1];
    const mapa = getMiembrosAlumnosMock();
    if (metodo === 'GET') return mapa[equipoId] ?? [];
    if (metodo === 'POST') {
      const alumnoId = String(payload?.alumnoId ?? '');
      const jugadores: Jugador[] = getLocalData('jugadores');
      const base = jugadores.length > 0 ? jugadores : [...MOCK_JUGADORES];
      const alumno = base.find((j) => j.id === alumnoId);
      const partes = (alumno?.nombre ?? '').split(' ');
      const miembro: MiembroAlumno = {
        alumnoId,
        nombre: partes[0] ?? alumno?.nombre ?? '',
        apellido: partes.slice(1).join(' '),
        nombreCompleto: alumno?.nombre ?? '',
        fotoUrl: alumno?.fotoUrl ?? null,
        grupo: alumno ? { id: alumno.grupoId, nombre: '', sedeId: '' } : null,
        numeroCamiseta: payload?.numeroCamiseta ?? null,
      };
      mapa[equipoId] = [
        ...(mapa[equipoId] ?? []).filter((m) => m.alumnoId !== alumnoId),
        miembro,
      ];
      setMiembrosAlumnosMock(mapa);
      return miembro;
    }
  }

  const equipoActivoMatch = path.match(/^\/torneos\/equipos\/([^/]+)\/activo$/);
  if (equipoActivoMatch && metodo === 'PATCH') {
    const equipoId = equipoActivoMatch[1];
    const equipos = getEquiposMock();
    const idx = equipos.findIndex((e) => e.id === equipoId);
    if (idx < 0) throw new Error('Equipo no encontrado.');
    const nextActivo = payload.activo === true;
    const prev = equipos[idx];
    const wasActivo = prev.activo !== false;
    const now = new Date().toISOString();
    if (nextActivo === wasActivo) {
      return {
        ...prev,
        activo: wasActivo,
        fechaActivacion: prev.fechaActivacion ?? null,
        fechaDesactivacion: prev.fechaDesactivacion ?? null,
      };
    }
    equipos[idx] = nextActivo
      ? { ...prev, activo: true, fechaActivacion: now, fechaDesactivacion: null }
      : { ...prev, activo: false, fechaDesactivacion: now };
    setEquiposMock(equipos);
    if (!nextActivo) {
      const mayores = getMiembrosMayoresMock();
      const alumnos = getMiembrosAlumnosMock();
      delete mayores[equipoId];
      delete alumnos[equipoId];
      setMiembrosMayoresMock(mayores);
      setMiembrosAlumnosMock(alumnos);
    }
    return equipos[idx];
  }

  const equipoDetalleMatch = path.match(/^\/torneos\/equipos\/([^/]+)$/);
  if (equipoDetalleMatch) {
    const equipoId = equipoDetalleMatch[1];
    const equipos = getEquiposMock();
    const idx = equipos.findIndex((e) => e.id === equipoId);
    if (idx < 0) throw new Error('Equipo no encontrado.');
    if (metodo === 'DELETE') {
      const now = new Date().toISOString();
      if (equipos[idx].activo !== false) {
        equipos[idx] = { ...equipos[idx], activo: false, fechaDesactivacion: now };
        setEquiposMock(equipos);
        const mayores = getMiembrosMayoresMock();
        const alumnos = getMiembrosAlumnosMock();
        delete mayores[equipoId];
        delete alumnos[equipoId];
        setMiembrosMayoresMock(mayores);
        setMiembrosAlumnosMock(alumnos);
      }
      return { equipoId, eliminado: true };
    }
    if (metodo === 'PATCH') {
      equipos[idx] = {
        ...equipos[idx],
        ...(payload?.nombre !== undefined && { nombre: String(payload.nombre) }),
        ...(payload?.representanteNombre !== undefined && {
          representanteNombre: payload.representanteNombre,
        }),
        ...(payload?.representanteTelefono !== undefined && {
          representanteTelefono: payload.representanteTelefono,
        }),
        ...(payload?.representanteEmail !== undefined && {
          representanteEmail: payload.representanteEmail,
        }),
        ...(payload?.montoTotalPactado !== undefined && {
          montoTotalPactado: payload.montoTotalPactado,
        }),
        ...(payload?.torneoId !== undefined && { torneoId: String(payload.torneoId) }),
        ...(payload?.activo !== undefined && { activo: Boolean(payload.activo) }),
      };
      setEquiposMock(equipos);
      return equipos[idx];
    }
    if (metodo === 'GET') {
      const eq = equipos[idx];
      const mayores = getMiembrosMayoresMock()[equipoId] ?? [];
      const alumnos = getMiembrosAlumnosMock()[equipoId] ?? [];
      return {
        ...eq,
        torneo: { id: eq.torneoId, nombre: '', tipoPago: 'TORNEO_COMPLETO', sedeId: null },
        jugadoresMayores: mayores,
        alumnos,
      };
    }
  }

  // ── Temporadas y desempeño coaches (mock) ──
  const seedTemporadas = (): Array<Record<string, unknown>> => {
    let temps = getLocalData('temporadas');
    if (!Array.isArray(temps) || temps.length === 0) {
      temps = [
        {
          id: 'temp-2025-2026',
          nombre: '2025-2026',
          fechaInicio: '2025-08-01',
          fechaFin: '2026-07-31',
          activa: true,
          asignaciones: 8,
          logros: 4,
          snapshots: 840,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'temp-2024-2025',
          nombre: '2024-2025',
          fechaInicio: '2024-08-01',
          fechaFin: '2025-07-31',
          activa: false,
          asignaciones: 6,
          logros: 2,
          snapshots: 720,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ];
      setLocalData('temporadas', temps);
    }
    return temps;
  };

  const buildMockDesempenoCoaches = (
    temporadaId?: string,
    sedeFiltro?: string | null,
    entrenadorFiltro?: string | null
  ) => {
    const temps = seedTemporadas();
    const temporada =
      temps.find((t) => t.id === temporadaId) ?? temps.find((t) => t.activa === true) ?? temps[0];
    const sedes: Array<{ id: string; nombre: string }> = getLocalData('sedes') || [
      { id: 'sede-cdmx', nombre: 'CDMX' },
      { id: 'sede-gdl', nombre: 'Guadalajara' },
    ];
    const grupos: Array<Record<string, unknown>> = getLocalData('grupos') || [];
    const usuarios: User[] = syncMockUsers();
    const coaches = usuarios.filter((u) => u.rol === 'entrenador');
    const extraCoaches: User[] = [
      {
        id: 'usr-coach-2',
        nombre: 'Carlos Méndez',
        email: 'carlos@betis.mx',
        rol: 'entrenador',
        sedeId: 'sede-gdl',
      },
      {
        id: 'usr-coach-3',
        nombre: 'Ana Ruiz',
        email: 'ana@betis.mx',
        rol: 'entrenador',
        sedeId: 'sede-cdmx',
      },
    ];
    const allCoaches = [...coaches];
    for (const c of extraCoaches) {
      if (!allCoaches.some((x) => x.id === c.id)) allCoaches.push(c);
    }

    const coachItems = allCoaches.map((coach, idx) => {
      const sede = sedes.find((s) => s.id === coach.sedeId) ?? sedes[0];
      const gruposCoach = grupos
        .filter((g) => !coach.sedeId || g.sedeId === coach.sedeId)
        .slice(idx % 2, (idx % 2) + 2)
        .map((g) => ({
          id: String(g.id ?? `gr-${idx}`),
          nombre: String(g.nombre ?? 'Grupo'),
          sedeId: String(g.sedeId ?? sede?.id ?? ''),
          sedeNombre: sedes.find((s) => s.id === g.sedeId)?.nombre ?? sede?.nombre ?? '',
        }));
      const inicio = 28 + idx * 6;
      const cierre = inicio - (idx % 3) * 3 + (idx === 1 ? 2 : 0);
      const variacion = cierre - inicio;
      const variacionPct = inicio > 0 ? Math.round((variacion / inicio) * 1000) / 10 : null;
      const permanenciaPct = inicio > 0 ? Math.round((cierre / inicio) * 1000) / 10 : null;
      const ligas = idx === 0 ? 2 : idx === 1 ? 1 : 0;
      const copas = idx === 1 ? 1 : 0;
      const torneos = idx === 2 ? 1 : 0;
      const titulos = idx === 0 ? 1 : 0;
      const logros =
        titulos > 0
          ? [
              {
                id: `logro-${coach.id}-1`,
                nombre: 'Liga Filial CDMX Sub-14',
                tipoCompeticion: 'LIGA',
                posicion: 1,
                esTitulo: true,
              },
            ]
          : idx === 1
            ? [
                {
                  id: `logro-${coach.id}-1`,
                  nombre: 'Copa GDL Invierno',
                  tipoCompeticion: 'COPA',
                  posicion: 2,
                  esTitulo: false,
                },
              ]
            : [];
      return {
        entrenadorId: coach.id,
        nombre: coach.nombre,
        email: coach.email,
        sedeId: coach.sedeId ?? null,
        grupos: gruposCoach.length
          ? gruposCoach
          : [
              {
                id: `gr-mock-${coach.id}`,
                nombre: 'Sub-14 Elite',
                sedeId: sede?.id ?? '',
                sedeNombre: sede?.nombre ?? '',
              },
            ],
        alumnosInicio: inicio,
        alumnosCierre: cierre,
        variacion,
        variacionPct,
        permanenciaPct,
        competiciones: { ligas, copas, torneos },
        titulos,
        logros,
      };
    });

    let filtered = coachItems;
    if (sedeFiltro) filtered = filtered.filter((c) => c.sedeId === sedeFiltro);
    if (entrenadorFiltro) filtered = filtered.filter((c) => c.entrenadorId === entrenadorFiltro);

    return {
      temporada,
      snapshots: {
        inicio: true,
        cierre: temporada?.activa !== true,
        nota: temporada?.activa === true ? 'Snapshot de cierre pendiente al terminar la temporada.' : null,
      },
      totalCoaches: filtered.length,
      coaches: filtered,
    };
  };

  if (path === '/temporadas' && metodo === 'GET') {
    return seedTemporadas();
  }
  if (path === '/temporadas' && metodo === 'POST') {
    const temps = seedTemporadas();
    const body = (payload ?? {}) as Record<string, unknown>;
    const nueva = {
      id: `temp-${Date.now()}`,
      nombre: String(body.nombre || 'Temporada'),
      fechaInicio: String(body.fechaInicio || '').slice(0, 10),
      fechaFin: String(body.fechaFin || '').slice(0, 10),
      activa: body.activa === true,
      asignaciones: 0,
      logros: 0,
      snapshots: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    if (nueva.activa) {
      for (const t of temps) t.activa = false;
    }
    temps.push(nueva);
    setLocalData('temporadas', temps);
    return nueva;
  }
  if (path === '/temporadas/activa' && metodo === 'GET') {
    const temps = seedTemporadas();
    return temps.find((t) => t.activa === true) ?? temps[0];
  }
  const temporadaPatch = path.match(/^\/temporadas\/([^/]+)$/);
  if (temporadaPatch && metodo === 'PATCH') {
    const temps = seedTemporadas();
    const id = temporadaPatch[1];
    const idx = temps.findIndex((t) => String(t.id) === id);
    if (idx < 0) throw new Error('Temporada no encontrada.');
    const body = (payload ?? {}) as Record<string, unknown>;
    const actual = { ...temps[idx] };
    if (body.nombre != null) actual.nombre = String(body.nombre);
    if (body.fechaInicio != null) actual.fechaInicio = String(body.fechaInicio).slice(0, 10);
    if (body.fechaFin != null) actual.fechaFin = String(body.fechaFin).slice(0, 10);
    if (body.activa != null) {
      actual.activa = body.activa === true;
      if (actual.activa) {
        for (const t of temps) {
          if (String(t.id) !== id) t.activa = false;
        }
      }
    }
    actual.updatedAt = new Date().toISOString();
    temps[idx] = actual;
    setLocalData('temporadas', temps);
    return actual;
  }
  if (path === '/desempeno-coaches' && metodo === 'GET') {
    return buildMockDesempenoCoaches(
      searchParams.get('temporadaId') ?? undefined,
      searchParams.get('sedeId'),
      searchParams.get('entrenadorId')
    );
  }
  const desempenoCoachMatch = path.match(/^\/desempeno-coaches\/([^/]+)$/);
  if (desempenoCoachMatch && metodo === 'GET') {
    const res = buildMockDesempenoCoaches(
      searchParams.get('temporadaId') ?? undefined,
      null,
      desempenoCoachMatch[1]
    );
    const coach = res.coaches[0];
    if (!coach) throw new Error('Entrenador no encontrado.');
    return coach;
  }

  // Admin — claves de autorización para cancelar pagos
  const MOCK_CLAVE_CHARS =
    'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const mockGenerarClaveAleatoria = (longitud: number, incluirSimbolos: boolean) => {
    const chars = incluirSimbolos
      ? MOCK_CLAVE_CHARS
      : MOCK_CLAVE_CHARS.replace(/[!@#$%]/g, '');
    let clave = '';
    for (let i = 0; i < longitud; i += 1) {
      clave += chars[Math.floor(Math.random() * chars.length)];
    }
    return clave;
  };

  type MockAuthClave = {
    id: string;
    clave: string;
    proposito?: 'CANCELACION_PAGO' | 'DESCUENTO_COBRO';
    estado: 'PENDIENTE' | 'USADA' | 'EXPIRADA' | 'REVOCADA';
    horasValidez: number;
    expiraEn: string;
    creadoEn: string;
    usadoEn?: string;
    revocadoEn?: string;
  };

  const getMockAutorizacionesClave = (): MockAuthClave[] =>
    getLocalData('claves_autorizacion_cancelacion') || [];

  const setMockAutorizacionesClave = (lista: MockAuthClave[]) => {
    setLocalData('claves_autorizacion_cancelacion', lista);
  };

  const syncMockAutorizacionesExpiradas = (): MockAuthClave[] => {
    const now = Date.now();
    const lista = getMockAutorizacionesClave().map((a) => {
      if (a.estado === 'PENDIENTE' && new Date(a.expiraEn).getTime() < now) {
        return { ...a, estado: 'EXPIRADA' as const };
      }
      return a;
    });
    setMockAutorizacionesClave(lista);
    return lista;
  };

  const mockValidarClaveCancelacion = (claveAuth: string): MockAuthClave => {
    const lista = syncMockAutorizacionesExpiradas();
    const auth = lista.find(
      (a) =>
        a.clave === claveAuth &&
        a.estado === 'PENDIENTE' &&
        new Date(a.expiraEn).getTime() > Date.now()
    );
    if (!auth) throw new Error('Clave de autorización inválida o expirada.');
    return auth;
  };

  const mockMarcarClaveUsada = (authId: string) => {
    const lista = getMockAutorizacionesClave().map((a) =>
      a.id === authId
        ? { ...a, estado: 'USADA' as const, usadoEn: new Date().toISOString() }
        : a
    );
    setMockAutorizacionesClave(lista);
  };

  const mockPersonaSistema = () => ({
    id: 'mock-user-admin',
    nombre: 'Admin Mock',
    email: 'admin@filial.com',
    rol: 'ADMIN',
  });

  const mockRegistrarCancelacion = (item: {
    tipo: string;
    pagoId: string;
    movimientoId?: string | null;
    notaPagoId?: string | null;
    monto: number;
    montoDescuento?: number;
    motivo?: string | null;
  }) => {
    const hist: Array<Record<string, unknown>> = getLocalData('pagos_cancelaciones') || [];
    hist.unshift({
      id: `cancel-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      tipo: item.tipo,
      pagoId: item.pagoId,
      movimientoId: item.movimientoId ?? item.pagoId,
      notaPagoId: item.notaPagoId ?? null,
      monto: Number(item.monto) || 0,
      montoDescuento: Number(item.montoDescuento) || 0,
      motivo: item.motivo?.trim() || null,
      canceladoPor: mockPersonaSistema(),
      autorizadoPor: mockPersonaSistema(),
      canceladoAt: new Date().toISOString(),
    });
    setLocalData('pagos_cancelaciones', hist.slice(0, 200));
  };

  if (path === '/pagos/cancelaciones' && metodo === 'GET') {
    const tipo = searchParams.get('tipo')?.toUpperCase() || '';
    const pagoId = searchParams.get('pagoId') || '';
    const fechaDesde = searchParams.get('fechaDesde');
    const fechaHasta = searchParams.get('fechaHasta');
    const limit = Math.min(200, Math.max(1, Number(searchParams.get('limit') || 50) || 50));
    let lista: Array<Record<string, unknown>> = getLocalData('pagos_cancelaciones') || [];
    if (tipo) lista = lista.filter((x) => String(x.tipo).toUpperCase() === tipo);
    if (pagoId) lista = lista.filter((x) => String(x.pagoId) === pagoId);
    if (fechaDesde) {
      const desde = new Date(fechaDesde);
      desde.setHours(0, 0, 0, 0);
      lista = lista.filter((x) => new Date(String(x.canceladoAt)).getTime() >= desde.getTime());
    }
    if (fechaHasta) {
      const hasta = new Date(fechaHasta);
      hasta.setHours(23, 59, 59, 999);
      lista = lista.filter((x) => new Date(String(x.canceladoAt)).getTime() <= hasta.getTime());
    }
    lista = [...lista].sort((a, b) =>
      String(b.canceladoAt).localeCompare(String(a.canceladoAt))
    );
    return lista.slice(0, limit);
  }

  if (path === '/admin/claves/generar' && metodo === 'POST') {
    const longitud = Math.min(32, Math.max(8, Number(payload?.longitud) || 12));
    const incluirSimbolos = payload?.incluirSimbolos !== false;
    const clave = mockGenerarClaveAleatoria(longitud, incluirSimbolos);
    return { clave, longitud, incluirSimbolos };
  }

  const mockAutorizarClave = (proposito: 'CANCELACION_PAGO' | 'DESCUENTO_COBRO') => {
    const clave = String(payload?.clave ?? '').trim();
    if (!clave) throw new Error('La clave es obligatoria.');
    const horasValidez = Math.min(72, Math.max(1, Number(payload?.horasValidez) || 8));
    const expiraEn = new Date(Date.now() + horasValidez * 3600000).toISOString();
    const auth: MockAuthClave = {
      id: `auth-${Date.now()}`,
      clave,
      proposito,
      estado: 'PENDIENTE',
      horasValidez,
      expiraEn,
      creadoEn: new Date().toISOString(),
    };
    const lista = getMockAutorizacionesClave();
    lista.push(auth);
    setMockAutorizacionesClave(lista);
    const { clave: _c, ...pub } = auth;
    return pub;
  };

  if (path === '/admin/claves/autorizar-cancelacion' && metodo === 'POST') {
    return mockAutorizarClave('CANCELACION_PAGO');
  }

  if (path === '/admin/claves/autorizar-descuento-cobro' && metodo === 'POST') {
    return mockAutorizarClave('DESCUENTO_COBRO');
  }

  if (path === '/admin/claves/autorizaciones' && metodo === 'GET') {
    const incluirHistorial = searchParams.get('incluirHistorial') === 'true';
    const estadoFilter = searchParams.get('estado');
    const propositoFilter =
      searchParams.get('proposito') || 'CANCELACION_PAGO';
    let lista = syncMockAutorizacionesExpiradas();
    lista = lista.filter(
      (a) => (a.proposito || 'CANCELACION_PAGO') === propositoFilter
    );
    if (!incluirHistorial) {
      lista = lista.filter((a) => a.estado === 'PENDIENTE');
    }
    if (estadoFilter) {
      lista = lista.filter((a) => a.estado === String(estadoFilter).toUpperCase());
    }
    return lista
      .map(({ clave: _c, ...rest }) => rest)
      .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
  }

  const revocarAuthMatch = path.match(/^\/admin\/claves\/autorizaciones\/([^/]+)\/revocar$/);
  if (revocarAuthMatch && metodo === 'POST') {
    const authId = revocarAuthMatch[1];
    const lista = getMockAutorizacionesClave();
    const idx = lista.findIndex((a) => a.id === authId);
    if (idx < 0) throw new Error('Autorización no encontrada.');
    if (lista[idx].estado !== 'PENDIENTE') {
      throw new Error('Solo se pueden revocar autorizaciones pendientes.');
    }
    const updated: MockAuthClave = {
      ...lista[idx],
      estado: 'REVOCADA',
      revocadoEn: new Date().toISOString(),
    };
    lista[idx] = updated;
    setMockAutorizacionesClave(lista);
    const { clave: _c, ...pub } = updated;
    return pub;
  }

  const cancelTorneoPagoMatch = path.match(
    /^\/torneos\/equipos\/([^/]+)\/pagos\/([^/]+)\/cancelar$/
  );
  if (cancelTorneoPagoMatch && metodo === 'POST') {
    const equipoId = decodeURIComponent(cancelTorneoPagoMatch[1]);
    const pagoId = decodeURIComponent(cancelTorneoPagoMatch[2]);
    const claveAuth = String(payload?.claveAutorizacion ?? '').trim();
    if (!claveAuth) {
      throw new Error('claveAutorizacion es obligatoria.');
    }
    const auth = mockValidarClaveCancelacion(claveAuth);
    mockMarcarClaveUsada(auth.id);

    const extras: Record<string, PagoTorneoRealizado[]> =
      getLocalData('torneos_pagos_extra') || {};
    const lista = extras[equipoId] || [];
    const idx = lista.findIndex((p) => p.id === pagoId);
    if (idx < 0) throw new Error('Pago de torneo no encontrado.');
    const pago = lista[idx]!;
    lista.splice(idx, 1);
    extras[equipoId] = lista;
    setLocalData('torneos_pagos_extra', extras);
    mockRegistrarCancelacion({
      tipo: 'TORNEO',
      pagoId,
      monto: Number(pago.monto) || 0,
      motivo: payload?.motivo != null ? String(payload.motivo) : null,
    });
    return {
      tipo: 'TORNEO',
      pagoId,
      mensaje: 'Pago de torneo cancelado correctamente.',
    };
  }

  const cancelEgresoMatch = path.match(/^\/movimientos\/([^/]+)\/cancelar$/);
  if (cancelEgresoMatch && metodo === 'POST') {
    const movimientoId = decodeURIComponent(cancelEgresoMatch[1]);
    if (movimientoId === 'pagos' || movimientoId === 'categorias') {
      throw new Error(`Endpoint mock no soportado: ${metodo} ${endpoint}`);
    }
    const claveAuth = String(payload?.claveAutorizacion ?? '').trim();
    if (!claveAuth) throw new Error('claveAutorizacion es obligatoria.');
    return handleMockRequest('POST', '/pagos/cancelar', {
      tipo: 'EGRESO',
      pagoId: movimientoId,
      claveAutorizacion: claveAuth,
      motivo: payload?.motivo,
    });
  }

  if (path === '/pagos/cancelar' && metodo === 'POST') {
    const tipo = String(payload?.tipo ?? '').toUpperCase();
    const pagoId = String(payload?.pagoId ?? '');
    const pagoIdsRaw = Array.isArray(payload?.pagoIds) ? payload.pagoIds : [];
    const ids = [
      ...new Set(
        [pagoId, ...pagoIdsRaw.map((x: unknown) => String(x ?? ''))].filter(Boolean)
      ),
    ];
    const claveAuth = String(payload?.claveAutorizacion ?? '').trim();
    if (!tipo || ids.length === 0 || !claveAuth) {
      throw new Error('tipo, pagoId y claveAutorizacion son obligatorios.');
    }
    const auth = mockValidarClaveCancelacion(claveAuth);
    mockMarcarClaveUsada(auth.id);
    const motivo = payload?.motivo != null ? String(payload.motivo) : null;

    let cancelados = 0;
    if (tipo === 'ACADEMIA') {
      const movimientos: MovimientoAlumno[] = getLocalData('movimientos') || [];
      const next = movimientos.filter((m) => {
        if (m.tipo === 'pago' && ids.includes(m.id)) {
          cancelados += 1;
          mockRegistrarCancelacion({
            tipo: 'ACADEMIA',
            pagoId: m.id,
            movimientoId: m.id,
            notaPagoId: m.notaPagoId ?? null,
            monto: Number(m.monto) || 0,
            motivo,
          });
          return false;
        }
        return true;
      });
      if (cancelados === 0) throw new Error('Pago de academia no encontrado.');
      setLocalData('movimientos', next);
    } else if (tipo === 'CURSO_VERANO') {
      const pagos: Array<Record<string, unknown>> = getLocalData('cursos_verano_pagos') || [];
      const next = pagos.filter((p) => {
        const id = String(p.id);
        if (!ids.includes(id)) return true;
        if (p.soloDescuento === true || p.esDescuento === true) {
          throw new Error('No se puede cancelar un registro de solo descuento.');
        }
        cancelados += 1;
        mockRegistrarCancelacion({
          tipo: 'CURSO_VERANO',
          pagoId: id,
          notaPagoId: p.notaPagoId != null ? String(p.notaPagoId) : null,
          monto: Number(p.monto) || 0,
          montoDescuento: Number(p.montoDescuento) || 0,
          motivo,
        });
        return false;
      });
      if (cancelados === 0) throw new Error('Pago de curso de verano no encontrado.');
      setLocalData('cursos_verano_pagos', next);
    } else if (tipo === 'TORNEO') {
      const extras: Record<string, PagoTorneoRealizado[]> =
        getLocalData('torneos_pagos_extra') || {};
      for (const equipoId of Object.keys(extras)) {
        const lista = extras[equipoId] || [];
        const filtered = lista.filter((p) => {
          if (ids.includes(p.id)) {
            cancelados += 1;
            mockRegistrarCancelacion({
              tipo: 'TORNEO',
              pagoId: p.id,
              monto: Number(p.monto) || 0,
              motivo,
            });
            return false;
          }
          return true;
        });
        extras[equipoId] = filtered;
      }
      if (cancelados === 0) throw new Error('Pago de torneo no encontrado.');
      setLocalData('torneos_pagos_extra', extras);
    } else if (tipo === 'EGRESO') {
      const idsCancelados = new Set<string>();
      const registros: RegistroFinanciero[] = getLocalData('registros_financieros') || [];
      const next = registros.filter((r) => {
        if (!ids.includes(r.id)) return true;
        const seccion = String(r.seccion || '');
        if (
          seccion !== 'gasto' &&
          seccion !== 'gasto_corporativo' &&
          seccion !== 'nomina' &&
          seccion !== 'retiro' &&
          seccion !== 'retiro_efectivo'
        ) {
          return true;
        }
        idsCancelados.add(r.id);
        mockRegistrarCancelacion({
          tipo: 'EGRESO',
          pagoId: r.id,
          movimientoId: r.id,
          notaPagoId: r.notaPagoId ?? null,
          monto: Number(r.monto) || 0,
          motivo,
        });
        return false;
      });
      setLocalData('registros_financieros', next);

      const movsCv: Array<Record<string, unknown>> =
        getLocalData('cursos_verano_movimientos') || [];
      if (Array.isArray(movsCv) && movsCv.length > 0) {
        const nextMovs = movsCv.filter((m) => {
          const id = String(m.id ?? '');
          if (!ids.includes(id)) return true;
          if (!/egreso|gasto|nomina|retiro/i.test(String(m.tipo ?? m.flujo ?? ''))) {
            return true;
          }
          if (!idsCancelados.has(id)) {
            idsCancelados.add(id);
            mockRegistrarCancelacion({
              tipo: 'EGRESO',
              pagoId: id,
              movimientoId: id,
              monto: Number(m.monto) || 0,
              motivo,
            });
          }
          return false;
        });
        setLocalData('cursos_verano_movimientos', nextMovs);
      }

      cancelados = idsCancelados.size;
      if (cancelados === 0) throw new Error('Egreso no encontrado.');
    } else {
      throw new Error(`Tipo de pago no soportado: ${tipo}`);
    }

    return {
      tipo,
      pagoId: ids[0],
      mensaje:
        tipo === 'EGRESO'
          ? cancelados > 1
            ? `Egreso múltiple cancelado (${cancelados} movimientos).`
            : 'Egreso cancelado correctamente.'
          : cancelados > 1
            ? `Cobro múltiple cancelado (${cancelados} pagos).`
            : 'Pago cancelado correctamente.',
    };
  }

  throw new Error(`Endpoint mock no soportado: ${metodo} ${endpoint}`);
}
