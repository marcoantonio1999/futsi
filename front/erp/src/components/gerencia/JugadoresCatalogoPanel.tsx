/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Catálogos → Jugadores: alta con datos completos y foto, edición, baja,
 * gestión de foto por jugador, importación de Excel y emparejado de fotos en lote.
 * API: http://74.208.219.66:3000/api-docs/ (tags Jugadores / Alumnos).
 */

import {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
  type FormEvent,
  type ChangeEvent,
} from 'react';
import { ApiService } from '../../api';
import { useSession } from '../../auth/AuthProvider';
import { formatMonto } from '../../constants/pagos';
import { labelEstatusPago } from '../../utils/pagosAlumno';
import type { Grupo, HistorialActivoJugador, HistorialDeudaBaja, Jugador } from '../../types';
import type { ImportJugadoresResult } from '../../api/jugadoresImportMappers';
import { resolveMediaUrl } from '../../utils/mediaUrl';
import {
  clearCatalogoFocus,
  setPagosAlumnoReturn,
  peekPagosAlumnoReturn,
  setCatalogoJugadoresListadoFocus,
} from '../../utils/catalogoFocus';
import {
  etiquetaAccionHistorial,
  formatFechaActivoEstado,
  leyendaActivoEstado,
  leyendaResponsableBaja,
} from '../../utils/activoEstado';
import {
  encontrarJugadorPorNombreEnSede,
  jugadorCoincidente,
  mensajeJugadorYaExiste,
  nombreCompletoJugador,
  nombreDePilaJugador,
} from '../../utils/jugadorDuplicado';
import AutocompletarNombreJugador from '../AutocompletarNombreJugador';
import { useUndo } from '../../undo/UndoProvider';
import DesactivarJugadorModal from './DesactivarJugadorModal';
import FusionDuplicadosModal from './FusionDuplicadosModal';
import HistorialDeudaBajaPanel from './HistorialDeudaBajaPanel';
import { canJustificarAdeudoAlumno } from '../../utils/roles';
import {
  Plus,
  Pencil,
  Upload,
  Camera,
  X,
  Loader2,
  FileSpreadsheet,
  Images,
  User as UserIcon,
  ArrowLeft,
  Search,
  Download,
  ChevronLeft,
  ChevronRight,
  History,
  GitMerge,
  ImagePlus,
} from 'lucide-react';
import JugadorFotoCampo from './JugadorFotoCampo';
import CamaraFotoModal from './CamaraFotoModal';
import { descargarFotoDesdeUrl } from '../../utils/descargarFoto';
import { exportarExcel } from '../../utils/exportarExcel';
import {
  CATALOGO_PAGE_SIZES,
  type CatalogoPageSize,
  fechaEnRango,
  fechaIsoDia,
  paginarCatalogo,
  textoContiene,
} from '../../utils/catalogoTabla';
interface JugadoresCatalogoPanelProps {
  grupos: Grupo[];
  /** Sede actual (permite listar todos los jugadores activos de la sede). */
  sedeId?: string;
  grupoId: string;
  onGrupoChange: (id: string) => void;
  canGestionar: boolean;
  showMsg: (text: string, type: 'success' | 'error') => void;
  focusJugadorId?: string | null;
  onFocusJugadorConsumed?: () => void;
  /** Si se llegó desde Pagos, permite volver con el alumno seleccionado. */
  onVolverAPagos?: () => void;
  /** Abrir Pagos con el jugador (clic en la fila / nombre). */
  onAbrirEnPagos?: () => void;
}

const ESTATUS_PAGO = ['AL_CORRIENTE', 'DEUDOR', 'INACTIVO', 'PAUSA_AUTORIZADA'] as const;
const ESTATUS_INSCRIPCION = ['INSCRITO', 'BAJA', 'PERMISO', 'NA'] as const;
const TIPO_MIEMBRO = ['SOCIO', 'EXTERNO'] as const;
const JUSTIFICACION_OPCIONES = [
  { value: 'NO_APLICA', label: 'No aplica' },
  { value: 'PERMISO', label: 'Permiso' },
  { value: 'LESION', label: 'Lesión' },
  { value: 'INGRESO_TARDIO', label: 'Ingreso tardío' },
] as const;

/** Valor especial del filtro de columna: cualquier justificación distinta de «No aplica». */
const FILTRO_CON_JUSTIFICACION = 'CON_JUSTIFICACION';

const ORDEN_JUSTIFICACION = ['PERMISO', 'LESION', 'INGRESO_TARDIO', 'NO_APLICA'] as const;

function labelJustificacion(v?: string | null): string {
  if (v === 'PERMISO') return 'Permiso';
  if (v === 'LESION') return 'Lesión';
  if (v === 'INGRESO_TARDIO') return 'Ingreso tardío';
  return 'No aplica';
}

/** Justificación efectiva para filtrar / agrupar (incluye flag ingresoTardio). */
function justificacionEfectiva(j: Pick<Jugador, 'justificacion' | 'ingresoTardio'>): string {
  if (
    j.justificacion === 'PERMISO' ||
    j.justificacion === 'LESION' ||
    j.justificacion === 'INGRESO_TARDIO'
  ) {
    return j.justificacion;
  }
  if (j.ingresoTardio) return 'INGRESO_TARDIO';
  return 'NO_APLICA';
}

function tieneJustificacionActiva(j: Pick<Jugador, 'justificacion' | 'ingresoTardio'>): boolean {
  return justificacionEfectiva(j) !== 'NO_APLICA';
}

/** Cache entre remounts (Strict Mode) para reabrir el formulario al instante. */
let cachedFocusJugador: Jugador | null = null;

interface FormState {
  nombre: string;
  apellido: string;
  fechaNac: string;
  numero: string;
  tipoMiembro: '' | 'SOCIO' | 'EXTERNO';
  padreTutor: string;
  /** Teléfono tutor 1 (API: `telefono`). */
  telefono: string;
  padreTutorEmail: string;
  padreTutor2: string;
  padreTutor2Telefono: string;
  padreTutor2Email: string;
  clasificacionEP: string;
  estatusPago: string;
  estatusInscripcion: '' | 'INSCRITO' | 'BAJA' | 'PERMISO' | 'NA';
  justificacion: 'NO_APLICA' | 'PERMISO' | 'LESION' | 'INGRESO_TARDIO';
  /** Alta: prueba (clase muestra) o ya inscrito. */
  esPrueba: boolean;
  /** Liga Local perdonada (no se cobra). */
  ligaLocalPerdonada: boolean;
}

const EMPTY_FORM: FormState = {
  nombre: '',
  apellido: '',
  fechaNac: '2012-01-01',
  numero: '',
  tipoMiembro: '',
  padreTutor: '',
  telefono: '',
  padreTutorEmail: '',
  padreTutor2: '',
  padreTutor2Telefono: '',
  padreTutor2Email: '',
  clasificacionEP: '',
  estatusPago: 'DEUDOR',
  estatusInscripcion: '',
  justificacion: 'NO_APLICA',
  esPrueba: false,
  ligaLocalPerdonada: false,
};

function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

type FiltrosJugadorColumna = {
  numero: string;
  numeroUsuario: string;
  numeroCliente: string;
  nombre: string;
  tipoMiembro: string;
  estatusInscripcion: string;
  tutor: string;
  clasificacionEP: string;
  estatusPago: string;
  justificacion: string;
  activo: '' | 'activo' | 'inactivo';
  fechaActivacionDesde: string;
  fechaActivacionHasta: string;
  grupo: string;
};

const EMPTY_FILTROS_JUGADOR: FiltrosJugadorColumna = {
  numero: '',
  numeroUsuario: '',
  numeroCliente: '',
  nombre: '',
  tipoMiembro: '',
  estatusInscripcion: '',
  tutor: '',
  clasificacionEP: '',
  estatusPago: '',
  justificacion: '',
  activo: '',
  fechaActivacionDesde: '',
  fechaActivacionHasta: '',
  grupo: '',
};

export default function JugadoresCatalogoPanel({
  grupos,
  sedeId = '',
  grupoId,
  onGrupoChange,
  canGestionar,
  showMsg,
  focusJugadorId = null,
  onFocusJugadorConsumed,
  onVolverAPagos,
  onAbrirEnPagos,
}: JugadoresCatalogoPanelProps) {
  const { session } = useSession();
  const esCajero = session?.user.rol === 'cajero';
  const puedeConsultarDeudaBaja = session?.user ? canJustificarAdeudoAlumno(session.user) : false;
  const puedeDesactivar = canGestionar && !esCajero;
  const { offerUndo } = useUndo();
  const [jugadores, setJugadores] = useState<Jugador[]>([]);
  /** Todos los jugadores de la sede, para autocompletar el alta. */
  const [registradosSede, setRegistradosSede] = useState<Jugador[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editId, setEditId] = useState<string | null>(null);
  const [fotoPendiente, setFotoPendiente] = useState<File | null>(null);
  const [camaraFilaId, setCamaraFilaId] = useState<string | null>(null);

  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportJugadoresResult | null>(null);
  const excelRef = useRef<HTMLInputElement>(null);

  const [fotosLote, setFotosLote] = useState<{ matched: number; total: number } | null>(null);
  const [subiendoLote, setSubiendoLote] = useState(false);
  const fotosLoteRef = useRef<HTMLInputElement>(null);

  const [fotoSubiendoId, setFotoSubiendoId] = useState<string | null>(null);
  const fotoRowRef = useRef<HTMLInputElement>(null);
  const fotoRowTargetId = useRef<string | null>(null);
  const focusAplicadoRef = useRef(false);
  const onFocusConsumedRef = useRef(onFocusJugadorConsumed);
  onFocusConsumedRef.current = onFocusJugadorConsumed;
  const [togglingActivoId, setTogglingActivoId] = useState<string | null>(null);
  /** Jugador pendiente de desactivar (abre modal de motivo). */
  const [pendienteDesactivar, setPendienteDesactivar] = useState<Jugador | null>(null);
  /** Historial embebido en la ficha de edición. */
  const [historialEditItems, setHistorialEditItems] = useState<HistorialActivoJugador[]>([]);
  const [historialEditLoading, setHistorialEditLoading] = useState(false);
  /** Modal de historial desde la tabla. */
  const [historialModalId, setHistorialModalId] = useState<string | null>(null);
  const [historialModalNombre, setHistorialModalNombre] = useState('');
  const [historialModalItems, setHistorialModalItems] = useState<HistorialActivoJugador[]>([]);
  const [historialModalLoading, setHistorialModalLoading] = useState(false);
  const [deudasBajaOpen, setDeudasBajaOpen] = useState(false);
  const [deudasBaja, setDeudasBaja] = useState<HistorialDeudaBaja[]>([]);
  const [deudasBajaLoading, setDeudasBajaLoading] = useState(false);
  const [fusionOpen, setFusionOpen] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [soloActivos, setSoloActivos] = useState(true);
  const [agruparPorJustificacion, setAgruparPorJustificacion] = useState(false);
  const [filtrosCol, setFiltrosCol] = useState<FiltrosJugadorColumna>(EMPTY_FILTROS_JUGADOR);
  const [pageSize, setPageSize] = useState<CatalogoPageSize>(20);
  const [page, setPage] = useState(1);
  /** Grupo del jugador en edición (permite guardar aunque el filtro sea “todos”). */
  const [editGrupoId, setEditGrupoId] = useState('');
  const [editActivoMeta, setEditActivoMeta] = useState<{
    activo: boolean;
    fechaActivacion: string | null;
    fechaDesactivacion: string | null;
    bajaRegistro: Jugador['bajaRegistro'];
  } | null>(null);

  const grupoNombre = useCallback(
    (id?: string | null) => {
      const grupo = grupos.find((g) => g.id === id);
      if (!grupo) return '—';
      return grupo.activo === false ? `${grupo.nombre} (inactivo)` : grupo.nombre;
    },
    [grupos]
  );

  const abrirJugadorEnPagos = useCallback(
    (j: Jugador) => {
      const ir = onAbrirEnPagos || onVolverAPagos;
      if (!ir) return;
      const grupo = grupos.find((g) => g.id === j.grupoId) || grupos.find((g) => g.id === grupoId);
      const sedeDestino = sedeId || grupo?.sedeId || '';
      // Misma vista de catálogo al regresar (sin abrir edición).
      setCatalogoJugadoresListadoFocus({
        sedeId: sedeDestino,
        grupoId,
      });
      setPagosAlumnoReturn({
        sedeId: sedeDestino,
        grupoId: j.grupoId || grupoId || '',
        jugadorId: j.id,
        nombre: nombreCompletoJugador(j),
        grupoNombre: grupo?.nombre,
        modoCobroRapido: true,
        desdeCatalogo: true,
      });
      ir();
    },
    [onAbrirEnPagos, onVolverAPagos, grupos, sedeId, grupoId]
  );

  const grupoFiltro = grupos.find((g) => g.id === grupoId);
  const grupoFiltroInactivo = grupoFiltro?.activo === false;
  const gruposOrdenados = [...grupos].sort((a, b) => {
    const aIn = a.activo === false ? 1 : 0;
    const bIn = b.activo === false ? 1 : 0;
    if (aIn !== bIn) return aIn - bIn;
    return a.nombre.localeCompare(b.nombre, 'es');
  });

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      let list: Jugador[] = [];
      if (grupoId) {
        list = await ApiService.getJugadores(grupoId);
        if (soloActivos) list = list.filter((j) => j.activo !== false);
      } else if (sedeId) {
        list = await ApiService.getAlumnos({
          sedeId,
          ...(soloActivos ? { activo: true } : {}),
        });
      } else {
        list = [];
      }
      setJugadores(list);
    } catch (err: unknown) {
      setJugadores([]);
      const msg =
        err instanceof Error && err.message.includes('inactivo')
          ? 'El grupo seleccionado está inactivo. Elige un grupo activo.'
          : err instanceof Error
            ? err.message
            : 'No se pudieron cargar los jugadores.';
      showMsg(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [grupoId, sedeId, soloActivos, showMsg]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (!sedeId) {
      setRegistradosSede([]);
      return;
    }
    let cancelado = false;
    ApiService.getAlumnos({ sedeId })
      .then((rows) => {
        if (!cancelado) setRegistradosSede(rows);
      })
      .catch(() => {
        if (!cancelado) setRegistradosSede([]);
      });
    return () => {
      cancelado = true;
    };
  }, [sedeId]);

  const duplicadoAlta = useMemo(
    () => (editId ? null : jugadorCoincidente(registradosSede, form.nombre, form.apellido)),
    [editId, registradosSede, form.nombre, form.apellido]
  );

  useEffect(() => {
    setBusqueda('');
    setFiltrosCol(EMPTY_FILTROS_JUGADOR);
    setPage(1);
  }, [grupoId, sedeId, soloActivos]);

  const jugadoresFiltrados = useMemo(() => {
    const needle = busqueda.trim();
    return jugadores.filter((j) => {
      if (needle) {
        const haystack = [
          j.nombre,
          j.apellido,
          j.numero != null ? String(j.numero) : '',
          j.numeroUsuario != null ? String(j.numeroUsuario) : '',
          j.numeroCliente ?? '',
          j.padreTutor,
          j.telefono,
          j.padreTutorEmail,
          j.padreTutor2,
          j.padreTutor2Telefono,
          j.padreTutor2Email,
          j.estatusPago,
          j.estatusPago ? labelEstatusPago(j.estatusPago) : '',
          j.estatusInscripcion,
          j.tipoMiembro,
          j.clasificacionEP,
          grupoNombre(j.grupoId),
          j.activo === false ? 'baja' : 'activo',
          fechaIsoDia(j.fechaActivacion) ?? '',
        ]
          .filter(Boolean)
          .join(' ');
        if (!textoContiene(haystack, needle)) return false;
      }
      if (!textoContiene(j.numero != null ? String(j.numero) : '', filtrosCol.numero)) return false;
      if (
        !textoContiene(
          j.numeroUsuario != null ? String(j.numeroUsuario) : '',
          filtrosCol.numeroUsuario
        )
      )
        return false;
      if (!textoContiene(j.numeroCliente, filtrosCol.numeroCliente)) return false;
      if (!textoContiene(nombreCompletoJugador(j), filtrosCol.nombre)) return false;
      if (filtrosCol.tipoMiembro && (j.tipoMiembro || '') !== filtrosCol.tipoMiembro) return false;
      if (
        filtrosCol.estatusInscripcion &&
        (j.estatusInscripcion || '') !== filtrosCol.estatusInscripcion
      )
        return false;
      if (
        !textoContiene(
          [j.padreTutor, j.padreTutor2, j.telefono, j.padreTutorEmail].filter(Boolean).join(' '),
          filtrosCol.tutor
        )
      )
        return false;
      if (!textoContiene(j.clasificacionEP, filtrosCol.clasificacionEP)) return false;
      if (filtrosCol.estatusPago && (j.estatusPago || '') !== filtrosCol.estatusPago) return false;
      if (filtrosCol.justificacion === FILTRO_CON_JUSTIFICACION) {
        if (!tieneJustificacionActiva(j)) return false;
      } else if (
        filtrosCol.justificacion &&
        justificacionEfectiva(j) !== filtrosCol.justificacion
      ) {
        return false;
      }
      if (filtrosCol.activo === 'activo' && j.activo === false) return false;
      if (filtrosCol.activo === 'inactivo' && j.activo !== false) return false;
      if (
        !fechaEnRango(
          j.fechaActivacion,
          filtrosCol.fechaActivacionDesde,
          filtrosCol.fechaActivacionHasta
        )
      )
        return false;
      if (filtrosCol.grupo && !textoContiene(grupoNombre(j.grupoId), filtrosCol.grupo)) return false;
      return true;
    });
  }, [jugadores, busqueda, filtrosCol, grupoNombre]);

  useEffect(() => {
    setPage(1);
  }, [busqueda, filtrosCol, pageSize]);

  const jugadoresOrdenados = useMemo(() => {
    if (!agruparPorJustificacion) return jugadoresFiltrados;
    const rank = (j: Jugador) => {
      const k = justificacionEfectiva(j);
      const i = ORDEN_JUSTIFICACION.indexOf(k as (typeof ORDEN_JUSTIFICACION)[number]);
      return i < 0 ? ORDEN_JUSTIFICACION.length : i;
    };
    return [...jugadoresFiltrados].sort((a, b) => {
      const d = rank(a) - rank(b);
      if (d !== 0) return d;
      return nombreCompletoJugador(a).localeCompare(nombreCompletoJugador(b), 'es');
    });
  }, [jugadoresFiltrados, agruparPorJustificacion]);

  const { pageItems: jugadoresPagina, totalPages, page: pageSafe } = useMemo(
    () =>
      agruparPorJustificacion
        ? {
            pageItems: jugadoresOrdenados,
            totalPages: 1,
            page: 1,
          }
        : paginarCatalogo(jugadoresOrdenados, page, pageSize),
    [jugadoresOrdenados, page, pageSize, agruparPorJustificacion]
  );

  const filasTabla = useMemo(() => {
    type Fila =
      | { tipo: 'grupo'; key: string; label: string; count: number }
      | { tipo: 'jugador'; j: Jugador };
    if (!agruparPorJustificacion) {
      return jugadoresPagina.map((j): Fila => ({ tipo: 'jugador', j }));
    }
    const out: Fila[] = [];
    let lastKey = '';
    for (const j of jugadoresPagina) {
      const key = justificacionEfectiva(j);
      if (key !== lastKey) {
        const count = jugadoresPagina.filter((x) => justificacionEfectiva(x) === key).length;
        out.push({ tipo: 'grupo', key, label: labelJustificacion(key), count });
        lastKey = key;
      }
      out.push({ tipo: 'jugador', j });
    }
    return out;
  }, [jugadoresPagina, agruparPorJustificacion]);

  const resumenJustificaciones = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const j of jugadoresFiltrados) {
      const k = justificacionEfectiva(j);
      counts[k] = (counts[k] ?? 0) + 1;
    }
    return ORDEN_JUSTIFICACION.filter((k) => (counts[k] ?? 0) > 0).map((k) => ({
      key: k,
      label: labelJustificacion(k),
      count: counts[k] ?? 0,
    }));
  }, [jugadoresFiltrados]);

  useEffect(() => {
    if (page !== pageSafe) setPage(pageSafe);
  }, [page, pageSafe]);

  const patchFiltro = <K extends keyof FiltrosJugadorColumna>(
    key: K,
    value: FiltrosJugadorColumna[K]
  ) => {
    setFiltrosCol((prev) => ({ ...prev, [key]: value }));
    if (key === 'justificacion' && value === FILTRO_CON_JUSTIFICACION) {
      setAgruparPorJustificacion(true);
    }
  };

  const hayFiltrosColumna = useMemo(
    () => Object.values(filtrosCol).some((v) => String(v).trim() !== ''),
    [filtrosCol]
  );

  const handleExportarExcel = () => {
    if (jugadoresFiltrados.length === 0) {
      showMsg('No hay jugadores para exportar con los filtros actuales.', 'error');
      return;
    }
    const alcance = grupoId
      ? `Grupo: ${grupoNombre(grupoId)}`
      : sedeId
        ? 'Todos los grupos de la sede'
        : '—';
    const filas = jugadoresFiltrados.map((j) => [
      j.numero || '',
      j.numeroUsuario ?? '',
      j.numeroCliente || '',
      nombreDePilaJugador(j),
      j.apellido || '',
      grupoNombre(j.grupoId),
      j.tipoMiembro || '',
      j.estatusInscripcion || '',
      j.padreTutor || '',
      j.telefono || '',
      j.padreTutorEmail || '',
      j.clasificacionEP || '',
      j.estatusPago ? labelEstatusPago(j.estatusPago) : '',
      labelJustificacion(j.justificacion),
      j.ultimaJustificacionPago?.comentarios || '',
      j.activo === false ? 'Baja' : 'Activo',
      fechaIsoDia(j.fechaActivacion) || '',
      fechaIsoDia(j.fechaDesactivacion) || '',
    ]);
    exportarExcel({
      nombreArchivo: `jugadores_catalogo_${grupoId || sedeId || 'lista'}`,
      nombreHoja: 'Jugadores',
      lineasPrevias: [
        ['Catálogo de jugadores'],
        ['Alcance', alcance],
        ['Solo activos', soloActivos ? 'Sí' : 'No'],
        ['Búsqueda', busqueda.trim() || '—'],
        ['Estatus pago', filtrosCol.estatusPago ? labelEstatusPago(filtrosCol.estatusPago) : 'Todos'],
        ['Justificación', filtrosCol.justificacion || 'Todas'],
        [
          'Fecha activación',
          filtrosCol.fechaActivacionDesde || filtrosCol.fechaActivacionHasta
            ? `${filtrosCol.fechaActivacionDesde || '…'} a ${filtrosCol.fechaActivacionHasta || '…'}`
            : 'Todas',
        ],
        ['Registros exportados', jugadoresFiltrados.length],
      ],
      encabezados: [
        '#',
        'No. usuario',
        'Cliente',
        'Nombre',
        'Apellido',
        'Grupo',
        'Socio/Externo',
        'Inscripción',
        'Tutor',
        'Tel. tutor',
        'Email tutor',
        'E/P',
        'Estatus pago',
        'Justificación',
        'Comentarios justificación',
        'Activo',
        'Fecha activación',
        'Fecha desactivación',
      ],
      filas,
    });
    showMsg(`Exportados ${jugadoresFiltrados.length} jugador(es).`, 'success');
  };

  const cargarHistorialEdicion = useCallback(async (jugadorId: string) => {
    setHistorialEditLoading(true);
    try {
      const items = await ApiService.getJugadorHistorialActivo(jugadorId);
      setHistorialEditItems(items);
    } catch {
      setHistorialEditItems([]);
    } finally {
      setHistorialEditLoading(false);
    }
  }, []);

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditId(null);
    setEditGrupoId('');
    setEditActivoMeta(null);
    setHistorialEditItems([]);
    setHistorialEditLoading(false);
    setFotoPendiente(null);
  };

  const startEdit = useCallback((j: Jugador) => {
    setEditId(j.id);
    setEditGrupoId(j.grupoId || '');
    setEditActivoMeta({
      activo: j.activo !== false,
      fechaActivacion: j.fechaActivacion ?? null,
      fechaDesactivacion: j.fechaDesactivacion ?? null,
      bajaRegistro: j.bajaRegistro ?? null,
    });
    void cargarHistorialEdicion(j.id);
    setForm({
      nombre: nombreDePilaJugador(j),
      apellido: (j.apellido ?? '').trim(),
      fechaNac: fechaIsoDia(j.fechaNac) ?? '',
      numero: j.numero ? String(j.numero) : '',
      tipoMiembro: (j.tipoMiembro as FormState['tipoMiembro']) ?? '',
      padreTutor: j.padreTutor ?? '',
      telefono: j.telefono ?? '',
      padreTutorEmail: j.padreTutorEmail ?? '',
      padreTutor2: j.padreTutor2 ?? '',
      padreTutor2Telefono: j.padreTutor2Telefono ?? '',
      padreTutor2Email: j.padreTutor2Email ?? '',
      clasificacionEP: j.clasificacionEP ?? '',
      estatusPago: j.estatusPago ?? 'AL_CORRIENTE',
      estatusInscripcion: (j.estatusInscripcion as FormState['estatusInscripcion']) ?? '',
      justificacion:
        j.justificacion === 'PERMISO' ||
        j.justificacion === 'LESION' ||
        j.justificacion === 'INGRESO_TARDIO'
          ? j.justificacion
          : j.ingresoTardio
            ? 'INGRESO_TARDIO'
            : 'NO_APLICA',
      esPrueba: j.esPrueba === true,
      ligaLocalPerdonada: j.ligaLocalPerdonada === true,
    });
    setFotoPendiente(null);
    requestAnimationFrame(() => {
      document.getElementById('jugador-form-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, [cargarHistorialEdicion]);

  // Al limpiar el foco externo, permitir aplicar de nuevo en la próxima visita.
  useEffect(() => {
    if (!focusJugadorId) {
      focusAplicadoRef.current = false;
    }
  }, [focusJugadorId]);

  useEffect(() => {
    if (!focusJugadorId || !canGestionar) return;
    if (focusAplicadoRef.current) return;

    let cancelled = false;
    let aplicado = false;

    const apply = (j: Jugador) => {
      if (cancelled) return;
      aplicado = true;
      focusAplicadoRef.current = true;
      cachedFocusJugador = j;
      // Inactivo: mostrar también inactivos para poder activarlo desde el listado.
      if (j.activo === false) setSoloActivos(false);
      if (j.grupoId) onGrupoChange(j.grupoId);
      startEdit(j);
      setJugadores((prev) => (prev.some((x) => x.id === j.id) ? prev : [j, ...prev]));
      clearCatalogoFocus();
      onFocusConsumedRef.current?.();
    };

    void (async () => {
      try {
        // Siempre refetch: la caché de módulo puede estar desactualizada tras guardar.
        const j = await ApiService.getJugadorById(focusJugadorId);
        if (cancelled) return;
        apply(j);
      } catch (err: unknown) {
        if (cancelled) return;
        // Fallback a caché solo si el fetch falla.
        if (cachedFocusJugador?.id === focusJugadorId) {
          apply(cachedFocusJugador);
          return;
        }
        clearCatalogoFocus();
        onFocusConsumedRef.current?.();
        showMsg(
          err instanceof Error ? err.message : 'No se pudo cargar el jugador para editar.',
          'error'
        );
      }
    })();

    return () => {
      cancelled = true;
      // Strict Mode: si el efecto se re-ejecuta antes de aplicar, permitir reintento.
      if (!aplicado) focusAplicadoRef.current = false;
    };
  }, [focusJugadorId, canGestionar, onGrupoChange, startEdit, showMsg]);

  const gruposCategoria = useMemo(() => {
    const activos = grupos.filter((g) => g.activo !== false);
    const actual = grupos.find((g) => g.id === editGrupoId);
    const lista =
      actual && actual.activo === false ? [actual, ...activos] : activos;
    return [...lista].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [grupos, editGrupoId]);

  const buildPayload = () => {
    const grupoIdPayload = (editId ? editGrupoId : grupoId).trim();
    const base: Record<string, unknown> = {
      nombre: form.nombre.trim(),
      apellido: form.apellido.trim(),
    };
    if (grupoIdPayload) base.grupoId = grupoIdPayload;
    if (form.fechaNac) base.fechaNac = form.fechaNac;
    if (form.numero) base.numero = Number(form.numero);
    if (form.tipoMiembro) base.tipoMiembro = form.tipoMiembro;
    if (form.padreTutor.trim()) base.padreTutor = form.padreTutor.trim();
    if (form.telefono.trim()) base.telefono = form.telefono.trim();
    if (form.padreTutorEmail.trim()) base.padreTutorEmail = form.padreTutorEmail.trim();
    if (form.padreTutor2.trim()) base.padreTutor2 = form.padreTutor2.trim();
    if (form.padreTutor2Telefono.trim()) base.padreTutor2Telefono = form.padreTutor2Telefono.trim();
    if (form.padreTutor2Email.trim()) base.padreTutor2Email = form.padreTutor2Email.trim();
    if (form.clasificacionEP.trim()) base.clasificacionEP = form.clasificacionEP.trim();
    // Alta nueva: siempre DEUDOR (el dropdown no se edita al crear).
    base.estatusPago = editId ? form.estatusPago || 'AL_CORRIENTE' : 'DEUDOR';
    if (form.estatusInscripcion) {
      base.estatusInscripcion = form.estatusInscripcion;
    } else if (!editId) {
      base.estatusInscripcion = form.esPrueba ? 'NA' : 'INSCRITO';
    }
    base.justificacion = form.justificacion || 'NO_APLICA';
    base.esPrueba = form.esPrueba;
    base.ligaLocalPerdonada = form.ligaLocalPerdonada === true;
    return base;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canGestionar) return;
    const grupoIdPayload = (editId ? editGrupoId : grupoId).trim();
    if (!editId && !grupoIdPayload) {
      showMsg('Selecciona un grupo para registrar el jugador.', 'error');
      return;
    }
    if (editId) {
      const destino = grupos.find((g) => g.id === grupoIdPayload);
      const actual = jugadores.find((j) => j.id === editId);
      if (!destino) {
        showMsg('Selecciona la categoría del jugador.', 'error');
        return;
      }
      if (destino.activo === false && actual?.grupoId !== destino.id) {
        showMsg('La categoría destino está inactiva. Elige una categoría activa.', 'error');
        return;
      }
    }
    if (!editId && grupoFiltroInactivo) {
      showMsg('Este grupo está inactivo. Sus jugadores siguen visibles, pero no se pueden dar de alta nuevos.', 'error');
      return;
    }
    if (!form.nombre.trim() || !form.apellido.trim()) {
      showMsg('Nombre y apellido son obligatorios.', 'error');
      return;
    }
    if (!editId && !form.esPrueba && !form.padreTutor.trim()) {
      showMsg('El tutor es obligatorio para jugadores inscritos.', 'error');
      return;
    }
    if (!editId && !form.esPrueba && !form.telefono.trim()) {
      showMsg('El teléfono del tutor es obligatorio para jugadores inscritos.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = buildPayload();
      const foto = fotoPendiente;
      if (editId) {
        const grupoAnterior = jugadores.find((j) => j.id === editId)?.grupoId;
        const actualizado = await ApiService.updateJugador(editId, payload);
        if (foto) await ApiService.uploadJugadorFoto(editId, foto);
        cachedFocusJugador = actualizado;
        const categoriaNueva =
          actualizado.grupoId && actualizado.grupoId !== grupoAnterior
            ? grupoNombre(actualizado.grupoId)
            : '';
        showMsg(
          categoriaNueva
            ? `Categoría actualizada a ${categoriaNueva}.`
            : 'Jugador actualizado correctamente.',
          'success'
        );
      } else {
        if (sedeId) {
          const existente = await encontrarJugadorPorNombreEnSede(
            sedeId,
            form.nombre.trim(),
            form.apellido.trim()
          );
          if (existente) {
            showMsg(mensajeJugadorYaExiste(existente), 'error');
            return;
          }
        }
        const creado = await ApiService.createJugador(
          payload as Parameters<typeof ApiService.createJugador>[0]
        );
        if (foto) await ApiService.uploadJugadorFoto(creado.id, foto);
        showMsg(
          creado.esPrueba
            ? creado.numeroUsuario != null
              ? `Jugador de prueba registrado. No. de usuario: ${creado.numeroUsuario}. Con pagos frecuentes pasará a inscrito.`
              : 'Jugador de prueba registrado. Con pagos frecuentes pasará a inscrito.'
            : creado.numeroUsuario != null
              ? `Jugador inscrito registrado. No. de usuario: ${creado.numeroUsuario}.`
              : 'Jugador inscrito registrado correctamente.',
          'success'
        );
      }
      resetForm();
      await cargar();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo guardar el jugador.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const aplicarCambioActivo = async (
    j: Jugador,
    next: boolean,
    comentarios?: string
  ) => {
    const accion = next ? 'activar' : 'dar de baja';
    setTogglingActivoId(j.id);
    try {
      const updated = await ApiService.setJugadorActivo(j.id, next, comentarios);
      setJugadores((prev) => prev.map((x) => (x.id === j.id ? { ...x, ...updated } : x)));
      if (editId === j.id) {
        setEditActivoMeta({
          activo: updated.activo !== false,
          fechaActivacion: updated.fechaActivacion ?? null,
          fechaDesactivacion: updated.fechaDesactivacion ?? null,
          bajaRegistro: updated.bajaRegistro ?? null,
        });
        void cargarHistorialEdicion(j.id);
      }
      if (historialModalId === j.id) {
        void abrirHistorialModal(j.id, j.nombre);
      }
      if (next) {
        showMsg(`${j.nombre} activado. Si tenía deuda al darse de baja, esa deuda continúa.`, 'success');
      } else {
        const deuda = updated.deudaBajaRegistrada;
        offerUndo({
          message: deuda
            ? `${j.nombre} dado de baja. Adeudo de ${formatMonto(deuda.totalAdeudo)} quedó en el historial.`
            : `${j.nombre} dado de baja.`,
          onUndo: async () => {
            const restored = await ApiService.setJugadorActivo(
              j.id,
              true,
              'Reactivación (deshacer)'
            );
            setJugadores((prev) => prev.map((x) => (x.id === j.id ? { ...x, ...restored } : x)));
            if (editId === j.id) {
              setEditActivoMeta({
                activo: restored.activo !== false,
                fechaActivacion: restored.fechaActivacion ?? null,
                fechaDesactivacion: restored.fechaDesactivacion ?? null,
                bajaRegistro: restored.bajaRegistro ?? null,
              });
              void cargarHistorialEdicion(j.id);
            }
            if (historialModalId === j.id) {
              void abrirHistorialModal(j.id, j.nombre);
            }
            showMsg(`${j.nombre} reactivado.`, 'success');
          },
          onError: (err) =>
            showMsg(err instanceof Error ? err.message : 'No se pudo deshacer.', 'error'),
        });
      }
    } catch (err: unknown) {
      showMsg(
        err instanceof Error ? err.message : `No se pudo ${accion} al jugador.`,
        'error'
      );
      throw err;
    } finally {
      setTogglingActivoId(null);
    }
  };

  const handleToggleActivo = (j: Jugador) => {
    if (!canGestionar) return;
    const next = j.activo === false;
    if (!next && !puedeDesactivar) return;
    if (!next) {
      setPendienteDesactivar(j);
      return;
    }
    void aplicarCambioActivo(j, true);
  };

  const abrirHistorialModal = async (jugadorId: string, nombre: string) => {
    setHistorialModalId(jugadorId);
    setHistorialModalNombre(nombre);
    setHistorialModalLoading(true);
    try {
      const items = await ApiService.getJugadorHistorialActivo(jugadorId);
      setHistorialModalItems(items);
    } catch (err: unknown) {
      setHistorialModalItems([]);
      showMsg(
        err instanceof Error ? err.message : 'No se pudo cargar el historial.',
        'error'
      );
    } finally {
      setHistorialModalLoading(false);
    }
  };

  const cerrarHistorialModal = () => {
    setHistorialModalId(null);
    setHistorialModalNombre('');
    setHistorialModalItems([]);
  };

  const renderHistorialLista = (items: HistorialActivoJugador[], loading: boolean) => {
    if (loading) {
      return (
        <div className="flex items-center justify-center gap-2 py-6 text-gray-500 text-sm">
          <Loader2 className="w-4 h-4 animate-spin" />
          Cargando historial…
        </div>
      );
    }
    if (items.length === 0) {
      return (
        <p className="text-xs text-gray-500 text-center py-4">
          Sin registros de activación o desactivación.
        </p>
      );
    }
    return (
      <ul className="space-y-2">
        {items.map((item) => {
          const esAct = item.accion === 'ACTIVACION';
          const esElim = item.accion === 'ELIMINACION';
          return (
            <li
              key={item.id}
              className={`rounded-xl border px-3 py-2 ${
                esAct
                  ? 'border-emerald-100 bg-emerald-50/60'
                  : esElim
                    ? 'border-red-100 bg-red-50/50'
                    : 'border-gray-200 bg-gray-50/80'
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <span
                  className={`text-[11px] font-black uppercase tracking-wide ${
                    esAct
                      ? 'text-emerald-700'
                      : esElim
                        ? 'text-red-700'
                        : 'text-gray-700'
                  }`}
                >
                  {etiquetaAccionHistorial(item.accion)}
                </span>
                <span className="text-[10px] text-gray-500">
                  {formatFechaActivoEstado(item.creadoEn) ?? '—'}
                  {item.creadoEn
                    ? ` · ${new Date(item.creadoEn).toLocaleTimeString('es-MX', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : ''}
                </span>
              </div>
              <p className="text-xs text-gray-600 mt-0.5">
                Por <span className="font-semibold">{item.nombreUsuario}</span>
              </p>
              {item.comentarios ? (
                <p className="mt-1 text-sm text-gray-800 whitespace-pre-wrap">{item.comentarios}</p>
              ) : (
                <p className="mt-1 text-[11px] italic text-gray-400">Sin comentarios</p>
              )}
            </li>
          );
        })}
      </ul>
    );
  };

  const pedirFotoFila = (id: string) => {
    fotoRowTargetId.current = id;
    fotoRowRef.current?.click();
  };

  const handleFotoFila = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const id = fotoRowTargetId.current;
    if (!file || !id) return;
    setFotoSubiendoId(id);
    try {
      await ApiService.uploadJugadorFoto(id, file);
      showMsg('Foto actualizada.', 'success');
      await cargar();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo subir la foto.', 'error');
    } finally {
      setFotoSubiendoId(null);
      fotoRowTargetId.current = null;
      if (fotoRowRef.current) fotoRowRef.current.value = '';
    }
  };

  const handleEliminarFoto = async (j: Jugador) => {
    if (!j.fotoUrl) return;
    if (!window.confirm(`¿Eliminar la foto de ${j.nombre}?`)) return;
    setFotoSubiendoId(j.id);
    try {
      await ApiService.deleteJugadorFoto(j.id);
      showMsg('Foto eliminada.', 'success');
      await cargar();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo eliminar la foto.', 'error');
    } finally {
      setFotoSubiendoId(null);
    }
  };

  const handleFotoCamaraFila = async (file: File) => {
    const id = camaraFilaId;
    if (!id) return;
    setCamaraFilaId(null);
    setFotoSubiendoId(id);
    try {
      await ApiService.uploadJugadorFoto(id, file);
      showMsg('Foto capturada y guardada.', 'success');
      await cargar();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo subir la foto.', 'error');
    } finally {
      setFotoSubiendoId(null);
    }
  };

  const handleDescargarFoto = async (j: Jugador) => {
    const url = resolveMediaUrl(j.fotoUrl);
    if (!url) {
      showMsg('Este jugador no tiene foto.', 'error');
      return;
    }
    try {
      await descargarFotoDesdeUrl(url, `${nombreCompletoJugador(j)}.jpg`);
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo descargar la foto.', 'error');
    }
  };

  const handleImportar = async (e: FormEvent) => {
    e.preventDefault();
    if (!canGestionar || !grupoId || grupoFiltroInactivo) return;
    const file = excelRef.current?.files?.[0];
    if (!file) {
      showMsg('Selecciona un archivo Excel (.xlsx o .xls).', 'error');
      return;
    }
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'xlsx' && ext !== 'xls') {
      showMsg('Formato no válido. Usa un archivo .xlsx o .xls.', 'error');
      return;
    }
    setImporting(true);
    setImportResult(null);
    try {
      const result = await ApiService.importJugadoresExcel(file, grupoId);
      setImportResult(result);
      showMsg(
        result.message ||
          (result.ok ? `Importados ${result.insertados} jugador(es).` : 'No se insertó ningún jugador.'),
        result.ok ? 'success' : 'error'
      );
      if (result.insertados > 0) {
        await cargar();
        if (excelRef.current) excelRef.current.value = '';
      }
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'Error al importar el Excel.', 'error');
    } finally {
      setImporting(false);
    }
  };

  /** Empareja fotos por nombre de archivo (sin extensión) con número de lista o nombre completo. */
  const handleFotosLote = async (e: FormEvent) => {
    e.preventDefault();
    if (!canGestionar) return;
    const files: File[] = fotosLoteRef.current?.files
      ? Array.from(fotosLoteRef.current.files)
      : [];
    if (files.length === 0) {
      showMsg('Selecciona una o varias imágenes.', 'error');
      return;
    }
    const porNumero = new Map<string, Jugador>(
      jugadores.filter((j) => j.numero).map((j) => [String(j.numero), j])
    );
    const porNombre = new Map<string, Jugador>(
      jugadores.map((j) => [normalizar(j.nombre), j])
    );

    const pares: Array<{ jugador: Jugador; file: File }> = [];
    for (const file of files) {
      const base = normalizar(file.name.replace(/\.[^.]+$/, ''));
      let jugador = porNumero.get(base.replace(/\s+/g, ''));
      if (!jugador) jugador = porNombre.get(base);
      if (!jugador) jugador = jugadores.find((j) => normalizar(j.nombre) && base.includes(normalizar(j.nombre)));
      if (jugador) pares.push({ jugador, file });
    }

    setFotosLote({ matched: pares.length, total: files.length });
    if (pares.length === 0) {
      showMsg('Ninguna imagen coincidió con un jugador (usa el número de lista o el nombre como nombre de archivo).', 'error');
      return;
    }

    setSubiendoLote(true);
    let ok = 0;
    try {
      for (const { jugador, file } of pares) {
        try {
          await ApiService.uploadJugadorFoto(jugador.id, file);
          ok += 1;
        } catch {
          /* continúa con las siguientes */
        }
      }
      showMsg(`Fotos subidas: ${ok}/${files.length} (${pares.length} coincidencias).`, ok > 0 ? 'success' : 'error');
      if (ok > 0) {
        await cargar();
        if (fotosLoteRef.current) fotosLoteRef.current.value = '';
      }
    } finally {
      setSubiendoLote(false);
    }
  };

  return (
    <div className="space-y-5">
      {onVolverAPagos && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 py-2 rounded-xl border border-emerald-100 bg-emerald-50/70">
          <p className="text-xs text-emerald-900 font-semibold">
            Editando desde Pagos. Puedes volver con el alumno seleccionado.
          </p>
          <button
            type="button"
            id="btn-volver-pagos-desde-catalogo"
            onClick={() => {
              const ret = peekPagosAlumnoReturn();
              const grupo = grupos.find((g) => g.id === grupoId);
              const jugador =
                (editId && jugadores.find((j) => j.id === editId)) ||
                (ret?.jugadorId ? jugadores.find((j) => j.id === ret.jugadorId) : undefined) ||
                cachedFocusJugador;
              setPagosAlumnoReturn({
                sedeId: ret?.sedeId || grupo?.sedeId || '',
                grupoId: jugador?.grupoId || grupoId || ret?.grupoId || '',
                jugadorId: jugador?.id || editId || ret?.jugadorId || '',
                nombre: jugador?.nombre || ret?.nombre,
                grupoNombre: grupo?.nombre || ret?.grupoNombre,
              });
              onVolverAPagos();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-betis-green text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver a pagos
          </button>
        </div>
      )}

      <div className="px-1 flex flex-wrap items-end gap-3">
        <div className="min-w-[12rem] flex-1 max-w-md">
          <label className="text-[9px] font-bold text-gray-400 uppercase block mb-1">Grupo</label>
          <select
            value={grupoId}
            onChange={(e) => onGrupoChange(e.target.value)}
            className="w-full py-2 px-3 border rounded-lg text-xs font-bold bg-white cursor-pointer"
          >
            <option value="">
              {sedeId ? 'Todos los jugadores de la sede' : 'Selecciona un grupo'}
            </option>
            {gruposOrdenados.map((g) => (
              <option key={g.id} value={g.id}>
                {g.activo === false ? `${g.nombre} (inactivo)` : g.nombre}
              </option>
            ))}
          </select>
          {grupoFiltroInactivo ? (
            <p className="mt-1 text-[10px] font-semibold text-amber-700">
              Grupo inactivo. Sus jugadores siguen en el listado y en Pagos. No se pueden dar de alta nuevos.
            </p>
          ) : null}
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer pb-2">
          <input
            type="checkbox"
            checked={soloActivos}
            onChange={(e) => setSoloActivos(e.target.checked)}
            className="rounded border-gray-300 text-betis-green focus:ring-betis-green"
          />
          Solo activos
        </label>
        <label className="inline-flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer pb-2">
          <input
            type="checkbox"
            checked={filtrosCol.justificacion === FILTRO_CON_JUSTIFICACION}
            onChange={(e) => {
              if (e.target.checked) {
                patchFiltro('justificacion', FILTRO_CON_JUSTIFICACION);
              } else {
                patchFiltro('justificacion', '');
              }
            }}
            className="rounded border-gray-300 text-sky-600 focus:ring-sky-500"
          />
          Con justificación
        </label>
        <label className="inline-flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer pb-2">
          <input
            type="checkbox"
            checked={agruparPorJustificacion}
            onChange={(e) => setAgruparPorJustificacion(e.target.checked)}
            className="rounded border-gray-300 text-sky-600 focus:ring-sky-500"
          />
          Agrupar por justificación
        </label>
      </div>

      {agruparPorJustificacion || filtrosCol.justificacion === FILTRO_CON_JUSTIFICACION ? (
        <div className="px-1 flex flex-wrap gap-2">
          {resumenJustificaciones.length === 0 ? (
            <p className="text-[11px] text-gray-400 font-medium">
              Sin jugadores con justificación en el filtro actual.
            </p>
          ) : (
            resumenJustificaciones.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => {
                  patchFiltro('justificacion', r.key);
                  setAgruparPorJustificacion(true);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wide border cursor-pointer ${
                  filtrosCol.justificacion === r.key
                    ? 'bg-sky-600 text-white border-sky-600'
                    : r.key === 'NO_APLICA'
                      ? 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50'
                      : 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100'
                }`}
              >
                {r.label}
                <span className="font-mono opacity-80">{r.count}</span>
              </button>
            ))
          )}
          {(filtrosCol.justificacion === FILTRO_CON_JUSTIFICACION ||
            (filtrosCol.justificacion && filtrosCol.justificacion !== 'NO_APLICA')) && (
            <button
              type="button"
              onClick={() => patchFiltro('justificacion', FILTRO_CON_JUSTIFICACION)}
              className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wide border cursor-pointer ${
                filtrosCol.justificacion === FILTRO_CON_JUSTIFICACION
                  ? 'bg-violet-600 text-white border-violet-600'
                  : 'bg-violet-50 text-violet-800 border-violet-200 hover:bg-violet-100'
              }`}
            >
              Todas con justificación
            </button>
          )}
        </div>
      ) : null}

      {canGestionar && (
        <form
          id="jugador-form-card"
          onSubmit={handleSubmit}
          className="p-4 rounded-xl border border-gray-100 bg-gray-50/50 space-y-3"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-black uppercase tracking-wide text-gray-700 flex items-center gap-1.5">
              <UserIcon className="w-4 h-4" />
              {editId ? 'Editar jugador' : 'Nuevo jugador'}
            </p>
            {editId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-[10px] font-bold text-gray-500 hover:text-gray-800 flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3 h-3" /> Cancelar edición
              </button>
            )}
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 space-y-2">
            <p className="text-[9px] font-black uppercase tracking-wider text-amber-900">
              Tipo de jugador
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    esPrueba: false,
                    estatusInscripcion:
                      f.estatusInscripcion === 'NA' || !f.estatusInscripcion
                        ? 'INSCRITO'
                        : f.estatusInscripcion,
                  }))
                }
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                  !form.esPrueba
                    ? 'bg-emerald-700 text-white'
                    : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                }`}
              >
                Ya inscrito
              </button>
              <button
                type="button"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    esPrueba: true,
                    estatusInscripcion:
                      !editId || f.estatusInscripcion === 'INSCRITO' || !f.estatusInscripcion
                        ? 'NA'
                        : f.estatusInscripcion,
                  }))
                }
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                  form.esPrueba
                    ? 'bg-amber-600 text-white'
                    : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                }`}
              >
                Jugador de prueba
              </button>
            </div>
            <p className="text-[10px] text-amber-900/90 leading-snug">
              {form.esPrueba
                ? 'Clase muestra: tutor/teléfono opcionales. Con 2 o más pagos pasa automáticamente a inscrito.'
                : 'Alumno regular inscrito en la academia.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Nombre *
              {editId ? (
                <input
                  required
                  value={form.nombre}
                  onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))}
                  className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
                />
              ) : (
                <AutocompletarNombreJugador
                  campo="nombre"
                  value={form.nombre}
                  onChange={(nombre) => setForm((f) => ({ ...f, nombre }))}
                  jugadores={registradosSede}
                  etiquetaGrupo={grupoNombre}
                  onElegirJugador={(j) =>
                    setForm((f) => ({
                      ...f,
                      nombre: nombreDePilaJugador(j) || j.nombre,
                      apellido: (j.apellido || '').replace(/^—$/, '').trim(),
                    }))
                  }
                  required
                  placeholder="Escribe para ver registrados"
                  className="w-full mt-1 py-2 px-3 border rounded-lg text-sm font-normal normal-case tracking-normal"
                />
              )}
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Apellido *
              {editId ? (
                <input
                  required
                  value={form.apellido}
                  onChange={(e) => setForm((f) => ({ ...f, apellido: e.target.value }))}
                  className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
                />
              ) : (
                <AutocompletarNombreJugador
                  campo="apellido"
                  value={form.apellido}
                  onChange={(apellido) => setForm((f) => ({ ...f, apellido }))}
                  jugadores={registradosSede}
                  required
                  placeholder="Escribe para ver registrados"
                  className="w-full mt-1 py-2 px-3 border rounded-lg text-sm font-normal normal-case tracking-normal"
                />
              )}
            </label>
            {duplicadoAlta ? (
              <p
                role="alert"
                className="sm:col-span-2 lg:col-span-4 text-sm font-medium normal-case tracking-normal text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
              >
                {mensajeJugadorYaExiste(duplicadoAlta)}
              </p>
            ) : null}
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Fecha nac.
              <input
                type="date"
                value={form.fechaNac}
                onChange={(e) => setForm((f) => ({ ...f, fechaNac: e.target.value }))}
                className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              No. lista
              <input
                type="number"
                min={1}
                value={form.numero}
                onChange={(e) => setForm((f) => ({ ...f, numero: e.target.value }))}
                className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
                title="Número de lista. Se puede repetir en otra sede."
              />
            </label>
            {editId ? (
              <label className="text-[9px] font-bold text-gray-400 uppercase sm:col-span-2">
                Categoría
                <select
                  value={editGrupoId}
                  onChange={(e) => setEditGrupoId(e.target.value)}
                  className="w-full mt-1 py-2 px-3 border rounded-lg text-xs font-bold bg-white"
                >
                  <option value="">Selecciona una categoría</option>
                  {gruposCategoria.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.activo === false ? `${g.nombre} (inactivo)` : g.nombre}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {editId ? (
              <label className="text-[9px] font-bold text-gray-400 uppercase">
                No. usuario
                <input
                  readOnly
                  value={jugadores.find((j) => j.id === editId)?.numeroUsuario ?? '—'}
                  className="w-full mt-1 py-2 px-3 border rounded-lg text-sm bg-gray-50 text-gray-600 font-mono"
                  title="Asignado automáticamente al alta, único dentro de la sede"
                />
              </label>
            ) : (
              <p className="text-[11px] text-gray-500 sm:col-span-2">
                El número de usuario de la sede se asigna solo al guardar.
              </p>
            )}
            {editId ? (
              <label className="text-[9px] font-bold text-gray-400 uppercase">
                No. cliente
                <input
                  readOnly
                  value={jugadores.find((j) => j.id === editId)?.numeroCliente || '—'}
                  className="w-full mt-1 py-2 px-3 border rounded-lg text-sm bg-gray-50 text-gray-600 font-mono"
                  title="Generado automáticamente por el API al alta (solo lectura)"
                />
              </label>
            ) : null}
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Tipo (S/E)
              <select
                value={form.tipoMiembro}
                onChange={(e) =>
                  setForm((f) => ({ ...f, tipoMiembro: e.target.value as FormState['tipoMiembro'] }))
                }
                className="w-full mt-1 py-2 px-3 border rounded-lg text-xs bg-white"
              >
                <option value="">—</option>
                {TIPO_MIEMBRO.map((t) => (
                  <option key={t} value={t}>
                    {t === 'SOCIO' ? 'Socio' : 'Externo'}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Padre / Tutor 1{editId || form.esPrueba ? '' : ' *'}
              <input
                value={form.padreTutor}
                onChange={(e) => setForm((f) => ({ ...f, padreTutor: e.target.value }))}
                className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
                required={!editId && !form.esPrueba}
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Tel. tutor 1{editId || form.esPrueba ? '' : ' *'}
              <input
                type="tel"
                value={form.telefono}
                onChange={(e) => setForm((f) => ({ ...f, telefono: e.target.value }))}
                className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
                placeholder="55 0000 0000"
                required={!editId && !form.esPrueba}
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Email tutor 1
              <input
                type="email"
                value={form.padreTutorEmail}
                onChange={(e) => setForm((f) => ({ ...f, padreTutorEmail: e.target.value }))}
                className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
                placeholder="padre@correo.com"
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Padre / Tutor 2
              <input
                value={form.padreTutor2}
                onChange={(e) => setForm((f) => ({ ...f, padreTutor2: e.target.value }))}
                className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Tel. tutor 2
              <input
                value={form.padreTutor2Telefono}
                onChange={(e) => setForm((f) => ({ ...f, padreTutor2Telefono: e.target.value }))}
                className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Email tutor 2
              <input
                type="email"
                value={form.padreTutor2Email}
                onChange={(e) => setForm((f) => ({ ...f, padreTutor2Email: e.target.value }))}
                className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Clasif. (E/P)
              <input
                value={form.clasificacionEP}
                onChange={(e) => setForm((f) => ({ ...f, clasificacionEP: e.target.value }))}
                className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Estatus pago
              <select
                value={editId ? form.estatusPago : 'DEUDOR'}
                onChange={(e) => setForm((f) => ({ ...f, estatusPago: e.target.value }))}
                disabled={!editId}
                title={
                  editId
                    ? undefined
                    : 'Al dar de alta, el estatus de pago queda en DEUDOR'
                }
                className={`w-full mt-1 py-2 px-3 border rounded-lg text-xs ${
                  editId ? 'bg-white' : 'bg-gray-100 text-gray-600 cursor-not-allowed'
                }`}
              >
                {ESTATUS_PAGO.map((s) => (
                  <option key={s} value={s}>
                    {labelEstatusPago(s)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Inscripción
              <select
                value={form.estatusInscripcion}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    estatusInscripcion: e.target.value as FormState['estatusInscripcion'],
                  }))
                }
                className="w-full mt-1 py-2 px-3 border rounded-lg text-xs bg-white"
              >
                <option value="">—</option>
                {ESTATUS_INSCRIPCION.map((s) => (
                  <option key={s} value={s}>
                    {s === 'NA' ? 'NA (sin dato)' : s}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Justificación
              <select
                value={form.justificacion}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    justificacion: e.target.value as FormState['justificacion'],
                  }))
                }
                className="w-full mt-1 py-2 px-3 border rounded-lg text-xs bg-white"
                title="Permiso y lesión vuelven a No aplica cada mes. Ingreso tardío se conserva en el jugador."
              >
                {JUSTIFICACION_OPCIONES.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <div
              className={`sm:col-span-2 rounded-xl border px-3 py-2.5 flex flex-wrap items-center justify-between gap-3 ${
                form.ligaLocalPerdonada
                  ? 'border-amber-200 bg-amber-50/70'
                  : 'border-emerald-200 bg-emerald-50/70'
              }`}
            >
              <div className="min-w-0">
                <p
                  className={`text-[9px] font-bold uppercase tracking-wide ${
                    form.ligaLocalPerdonada ? 'text-amber-800/80' : 'text-emerald-800/80'
                  }`}
                >
                  Liga Local
                </p>
                <p
                  className={`text-xs font-semibold ${
                    form.ligaLocalPerdonada ? 'text-amber-950' : 'text-emerald-950'
                  }`}
                >
                  {form.ligaLocalPerdonada
                    ? 'Off — perdonada (no se cobra)'
                    : 'On — se cobra'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={!form.ligaLocalPerdonada}
                title={
                  form.ligaLocalPerdonada
                    ? 'Activar cobro de Liga Local'
                    : 'Perdonar Liga Local (apagar cobro)'
                }
                onClick={() =>
                  setForm((f) => ({ ...f, ligaLocalPerdonada: !f.ligaLocalPerdonada }))
                }
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                  form.ligaLocalPerdonada ? 'bg-gray-300' : 'bg-emerald-600'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    form.ligaLocalPerdonada ? 'translate-x-1' : 'translate-x-6'
                  }`}
                />
              </button>
            </div>
            <div className="sm:col-span-2">
              <JugadorFotoCampo
                fotoUrlActual={
                  editId ? jugadores.find((j) => j.id === editId)?.fotoUrl : null
                }
                archivo={fotoPendiente}
                onArchivoChange={setFotoPendiente}
                disabled={saving}
                nombreDescarga={
                  [form.nombre, form.apellido].filter(Boolean).join(' ').trim() ||
                  'jugador'
                }
              />
            </div>
          </div>

          {editId && editActivoMeta && (
            <div
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
                editActivoMeta.activo
                  ? 'border-emerald-200 bg-emerald-50/80'
                  : 'border-gray-200 bg-gray-100/80'
              }`}
            >
              <div className="min-w-0">
                <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wide">Estado</p>
                <p
                  className={`text-sm font-bold ${
                    editActivoMeta.activo ? 'text-emerald-800' : 'text-gray-600'
                  }`}
                >
                  {leyendaActivoEstado(
                    editActivoMeta.activo,
                    editActivoMeta.fechaActivacion,
                    editActivoMeta.fechaDesactivacion
                  )}
                </p>
                {!editActivoMeta.activo && editActivoMeta.bajaRegistro ? (
                  <p className="text-[10px] text-gray-500">
                    {leyendaResponsableBaja(editActivoMeta.bajaRegistro)}
                  </p>
                ) : null}
              </div>
              {puedeDesactivar || !editActivoMeta.activo ? (
              <button
                type="button"
                role="switch"
                aria-checked={editActivoMeta.activo}
                aria-label={
                  editActivoMeta.activo ? 'Dar de baja al jugador' : 'Activar jugador'
                }
                disabled={togglingActivoId === editId || saving}
                onClick={() => {
                  const actual =
                    jugadores.find((x) => x.id === editId) ??
                    ({
                      id: editId,
                      nombre: [form.nombre, form.apellido].filter(Boolean).join(' '),
                      numero: 0,
                      posicion: 'Medio',
                      grupoId,
                      activo: editActivoMeta.activo,
                      fechaActivacion: editActivoMeta.fechaActivacion,
                      fechaDesactivacion: editActivoMeta.fechaDesactivacion,
                    } satisfies Jugador);
                  handleToggleActivo({
                    ...actual,
                    activo: editActivoMeta.activo,
                  });
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-wait ${
                  editActivoMeta.activo ? 'bg-betis-green' : 'bg-gray-300'
                }`}
              >
                {togglingActivoId === editId ? (
                  <Loader2 className="absolute inset-0 m-auto w-3.5 h-3.5 animate-spin text-white" />
                ) : (
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      editActivoMeta.activo ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                )}
              </button>
              ) : null}
            </div>
          )}

          {editId ? (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-indigo-100/80">
                <div className="flex items-center gap-1.5 min-w-0">
                  <History className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <p className="text-[10px] font-black uppercase tracking-wide text-indigo-900">
                    Historial de activación / desactivación
                  </p>
                </div>
                <button
                  type="button"
                  title="Actualizar historial"
                  disabled={historialEditLoading}
                  onClick={() => void cargarHistorialEdicion(editId)}
                  className="text-[10px] font-bold text-indigo-700 hover:text-indigo-900 disabled:opacity-40 cursor-pointer"
                >
                  {historialEditLoading ? 'Cargando…' : 'Actualizar'}
                </button>
              </div>
              <div className="px-3 py-2.5 max-h-56 overflow-y-auto">
                {renderHistorialLista(historialEditItems, historialEditLoading)}
              </div>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={
              saving ||
              (!editId &&
                ((!grupoId && !editGrupoId) || grupoFiltroInactivo || Boolean(duplicadoAlta)))
            }
            className="py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {editId ? 'Guardar cambios' : 'Registrar jugador'}
          </button>
        </form>
      )}

      {canGestionar && sedeId ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setFusionOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-950 text-[11px] font-black cursor-pointer"
          >
            <GitMerge className="w-3.5 h-3.5" />
            Revisar duplicados
          </button>
        </div>
      ) : null}

      {canGestionar && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form
            onSubmit={handleImportar}
            className="p-4 rounded-xl border border-dashed border-indigo-200 bg-indigo-50/30 space-y-3"
          >
            <div className="flex items-center gap-2 text-indigo-900">
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <p className="text-xs font-black uppercase tracking-wide">Importar Excel</p>
            </div>
            <p className="text-[11px] text-gray-600 leading-relaxed">
              Columnas: <code className="text-[10px] bg-white px-1 rounded">nombre</code>,{' '}
              <code className="text-[10px] bg-white px-1 rounded">apellido</code>,{' '}
              <code className="text-[10px] bg-white px-1 rounded">fechaNac</code>, y opcional{' '}
              <code className="text-[10px] bg-white px-1 rounded">grupoId</code>,{' '}
              <code className="text-[10px] bg-white px-1 rounded">estatusPago</code>. Sin{' '}
              <code className="text-[10px] bg-white px-1 rounded">grupoId</code> se usa el grupo
              seleccionado.
            </p>
            <input
              ref={excelRef}
              type="file"
              accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              className="w-full py-2 px-3 border rounded-lg text-xs bg-white file:mr-3 file:py-1 file:px-2 file:rounded file:border-0 file:text-[10px] file:font-bold file:bg-indigo-100 file:text-indigo-800"
            />
            <button
              type="submit"
              disabled={importing || !grupoId || grupoFiltroInactivo}
              className="py-2 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {importing ? 'Importando…' : 'Importar'}
            </button>
            {importResult && (
              <div
                className={`text-[11px] rounded-lg p-2.5 border ${
                  importResult.ok
                    ? 'bg-emerald-50 border-emerald-100 text-emerald-900'
                    : 'bg-amber-50 border-amber-100 text-amber-900'
                }`}
              >
                <p className="font-bold">
                  {importResult.insertados} insertado(s) · {importResult.fallidos} fallido(s)
                </p>
                {importResult.errores.length > 0 && (
                  <ul className="mt-1 space-y-0.5 max-h-24 overflow-y-auto">
                    {importResult.errores.map((err) => (
                      <li key={`${err.fila}-${err.mensaje}`}>
                        Fila {err.fila}: {err.mensaje}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </form>

          <form
            onSubmit={handleFotosLote}
            className="p-4 rounded-xl border border-dashed border-emerald-200 bg-emerald-50/30 space-y-3"
          >
            <div className="flex items-center gap-2 text-emerald-900">
              <Images className="w-4 h-4 shrink-0" />
              <p className="text-xs font-black uppercase tracking-wide">Fotos en lote</p>
            </div>
            <p className="text-[11px] text-gray-600 leading-relaxed">
              Selecciona varias imágenes. Cada archivo se asocia al jugador cuyo{' '}
              <strong>número de lista</strong> o <strong>nombre completo</strong> coincida con el
              nombre del archivo (p. ej. <code className="text-[10px] bg-white px-1 rounded">82.jpg</code> o{' '}
              <code className="text-[10px] bg-white px-1 rounded">Diego Hernandez.png</code>).
            </p>
            <input
              ref={fotosLoteRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="w-full py-2 px-3 border rounded-lg text-xs bg-white file:mr-3 file:py-1 file:px-2 file:rounded file:border-0 file:text-[10px] file:font-bold file:bg-emerald-100 file:text-emerald-800"
            />
            <button
              type="submit"
              disabled={subiendoLote || jugadores.length === 0}
              className="py-2 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              {subiendoLote ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
              {subiendoLote ? 'Subiendo…' : 'Subir y emparejar'}
            </button>
            {fotosLote && (
              <p className="text-[11px] text-gray-600">
                {fotosLote.matched} de {fotosLote.total} imágenes coincidieron con un jugador.
              </p>
            )}
          </form>
        </div>
      )}

      {/* Input oculto para foto por fila */}
      <input
        ref={fotoRowRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={handleFotoFila}
      />

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-xs font-black text-gray-500 uppercase tracking-wider">
            {grupoId ? 'Jugadores del grupo' : 'Jugadores de la sede'} · {jugadores.length}
            {jugadoresFiltrados.length !== jugadores.length || busqueda.trim() || hayFiltrosColumna ? (
              <span className="normal-case font-semibold text-gray-400">
                {' '}
                · {jugadoresFiltrados.length} filtrado
                {jugadoresFiltrados.length === 1 ? '' : 's'}
              </span>
            ) : null}
          </h3>
          {puedeConsultarDeudaBaja && sedeId ? (
            <button
              type="button"
              onClick={() => {
                setDeudasBajaOpen(true);
                setDeudasBajaLoading(true);
                void ApiService.listarHistorialDeudaBajaSede(sedeId)
                  .then((rows) => setDeudasBaja(Array.isArray(rows) ? rows : []))
                  .catch((err: unknown) => {
                    setDeudasBaja([]);
                    showMsg(
                      err instanceof Error ? err.message : 'No se pudo cargar el historial de deudas.',
                      'error'
                    );
                  })
                  .finally(() => setDeudasBajaLoading(false));
              }}
              className="text-[10px] font-bold normal-case tracking-normal text-amber-800 hover:underline cursor-pointer"
            >
              Deudas de baja
            </button>
          ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por nombre, tutor, tel…"
                className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>
            <label className="flex items-center gap-1.5 text-[10px] font-bold text-gray-500 uppercase">
              Mostrar
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value) as CatalogoPageSize)}
                className="py-1.5 px-2 border border-gray-200 rounded-lg text-xs font-bold bg-white cursor-pointer"
              >
                {CATALOGO_PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            {hayFiltrosColumna ? (
              <button
                type="button"
                onClick={() => setFiltrosCol(EMPTY_FILTROS_JUGADOR)}
                className="text-[10px] font-bold text-gray-500 hover:text-gray-800 cursor-pointer"
              >
                Limpiar filtros
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleExportarExcel}
              disabled={jugadoresFiltrados.length === 0}
              className="inline-flex items-center gap-1.5 py-2 px-3 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-bold hover:bg-emerald-100 disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Excel
            </button>
          </div>
        </div>
        {loading ? (
          <p className="text-sm text-gray-400 flex items-center gap-2 py-8 justify-center">
            <Loader2 className="w-4 h-4 animate-spin" /> Cargando…
          </p>
        ) : !grupoId && !sedeId ? (
          <p className="text-xs text-gray-400 italic py-6 text-center">
            Selecciona una sede o un grupo para ver jugadores.
          </p>
        ) : jugadores.length === 0 ? (
          <p className="text-xs text-gray-400 italic py-6 text-center">
            {soloActivos
              ? 'No hay jugadores activos con el alcance seleccionado.'
              : 'No hay jugadores con el alcance seleccionado.'}
          </p>
        ) : jugadoresFiltrados.length === 0 ? (
          <p className="text-xs text-gray-400 italic py-6 text-center">
            Sin coincidencias para los filtros aplicados.
          </p>
        ) : (
          <>
            <div className="border border-gray-100 rounded-xl overflow-x-auto xl:overflow-x-visible">
              <table className="w-full text-[11px] table-fixed">
                <colgroup>
                  <col className="w-[44px]" />
                  <col className="w-[36px]" />
                  <col className="w-[58px]" />
                  <col className="w-[72px]" />
                  <col className={grupoId ? 'w-[14%]' : 'w-[12%]'} />
                  {!grupoId ? <col className="w-[9%]" /> : null}
                  <col className="w-[7%]" />
                  <col className="w-[7%]" />
                  <col className="w-[11%]" />
                  <col className="w-[48px]" />
                  <col className="w-[8%]" />
                  <col className="w-[8%]" />
                  <col className="w-[10%]" />
                  <col className="w-[78px]" />
                  <col className="w-[72px]" />
                  {canGestionar ? <col className="w-[132px]" /> : null}
                </colgroup>
                <thead className="bg-gray-50 text-gray-500">
                  <tr>
                    <th className="text-left py-1.5 px-1.5 font-bold">Foto</th>
                    <th className="text-left py-1.5 px-1.5 font-bold">#</th>
                    <th className="text-left py-1.5 px-1.5 font-bold">Usuario</th>
                    <th className="text-left py-1.5 px-1.5 font-bold">Cliente</th>
                    <th className="text-left py-1.5 px-1.5 font-bold">Nombre</th>
                    {!grupoId ? <th className="text-left py-1.5 px-1.5 font-bold">Grupo</th> : null}
                    <th className="text-left py-1.5 px-1.5 font-bold">Tipo</th>
                    <th className="text-left py-1.5 px-1.5 font-bold">Inscr.</th>
                    <th className="text-left py-1.5 px-1.5 font-bold">Tutor</th>
                    <th className="text-left py-1.5 px-1.5 font-bold">E/P</th>
                    <th className="text-left py-1.5 px-1.5 font-bold">Pago</th>
                    <th className="text-left py-1.5 px-1.5 font-bold">Justif.</th>
                    <th className="text-left py-1.5 px-1.5 font-bold">Coment.</th>
                    <th className="text-left py-1.5 px-1.5 font-bold">Activ.</th>
                    <th className="text-center py-1.5 px-1.5 font-bold">Activo</th>
                    {canGestionar && <th className="text-right py-1.5 px-1.5 font-bold">Acciones</th>}
                  </tr>
                  <tr className="bg-white border-t border-gray-100">
                    <th className="py-1 px-1" />
                    <th className="py-1 px-1">
                      <input
                        value={filtrosCol.numero}
                        onChange={(e) => patchFiltro('numero', e.target.value)}
                        placeholder="#"
                        className="w-full py-0.5 px-1 border rounded text-[9px] font-normal"
                      />
                    </th>
                    <th className="py-1 px-1">
                      <input
                        value={filtrosCol.numeroUsuario}
                        onChange={(e) => patchFiltro('numeroUsuario', e.target.value)}
                        placeholder="Filtrar"
                        className="w-full py-0.5 px-1 border rounded text-[9px] font-normal"
                      />
                    </th>
                    <th className="py-1 px-1">
                      <input
                        value={filtrosCol.numeroCliente}
                        onChange={(e) => patchFiltro('numeroCliente', e.target.value)}
                        placeholder="Filtrar"
                        className="w-full py-0.5 px-1 border rounded text-[9px] font-normal"
                      />
                    </th>
                    <th className="py-1 px-1">
                      <input
                        value={filtrosCol.nombre}
                        onChange={(e) => patchFiltro('nombre', e.target.value)}
                        placeholder="Filtrar"
                        className="w-full py-0.5 px-1 border rounded text-[9px] font-normal"
                      />
                    </th>
                    {!grupoId ? (
                      <th className="py-1 px-1">
                        <input
                          value={filtrosCol.grupo}
                          onChange={(e) => patchFiltro('grupo', e.target.value)}
                          placeholder="Filtrar"
                          className="w-full py-0.5 px-1 border rounded text-[9px] font-normal"
                        />
                      </th>
                    ) : null}
                    <th className="py-1 px-1">
                      <select
                        value={filtrosCol.tipoMiembro}
                        onChange={(e) => patchFiltro('tipoMiembro', e.target.value)}
                        className="w-full max-w-full py-0.5 px-0.5 border rounded text-[9px] font-normal bg-white"
                      >
                        <option value="">Todos</option>
                        {TIPO_MIEMBRO.map((t) => (
                          <option key={t} value={t}>
                            {t === 'SOCIO' ? 'Socio' : 'Externo'}
                          </option>
                        ))}
                      </select>
                    </th>
                    <th className="py-1 px-1">
                      <select
                        value={filtrosCol.estatusInscripcion}
                        onChange={(e) => patchFiltro('estatusInscripcion', e.target.value)}
                        className="w-full max-w-full py-0.5 px-0.5 border rounded text-[9px] font-normal bg-white"
                      >
                        <option value="">Todos</option>
                        {ESTATUS_INSCRIPCION.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </th>
                    <th className="py-1 px-1">
                      <input
                        value={filtrosCol.tutor}
                        onChange={(e) => patchFiltro('tutor', e.target.value)}
                        placeholder="Filtrar"
                        className="w-full py-0.5 px-1 border rounded text-[9px] font-normal"
                      />
                    </th>
                    <th className="py-1 px-1">
                      <input
                        value={filtrosCol.clasificacionEP}
                        onChange={(e) => patchFiltro('clasificacionEP', e.target.value)}
                        placeholder="E/P"
                        className="w-full py-0.5 px-1 border rounded text-[9px] font-normal"
                      />
                    </th>
                    <th className="py-1 px-1">
                      <select
                        value={filtrosCol.estatusPago}
                        onChange={(e) => patchFiltro('estatusPago', e.target.value)}
                        className="w-full max-w-full py-0.5 px-0.5 border rounded text-[9px] font-normal bg-white"
                      >
                        <option value="">Todos</option>
                        {ESTATUS_PAGO.map((s) => (
                          <option key={s} value={s}>
                            {labelEstatusPago(s)}
                          </option>
                        ))}
                      </select>
                    </th>
                    <th className="py-1 px-1">
                      <select
                        value={filtrosCol.justificacion}
                        onChange={(e) => patchFiltro('justificacion', e.target.value)}
                        className="w-full max-w-full py-0.5 px-0.5 border rounded text-[9px] font-normal bg-white"
                      >
                        <option value="">Todas</option>
                        <option value={FILTRO_CON_JUSTIFICACION}>Con justificación</option>
                        {JUSTIFICACION_OPCIONES.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </th>
                    <th className="py-1 px-1" />
                    <th className="py-1 px-1">
                      <div className="flex flex-col gap-0.5">
                        <input
                          type="date"
                          value={filtrosCol.fechaActivacionDesde}
                          onChange={(e) => patchFiltro('fechaActivacionDesde', e.target.value)}
                          className="w-full py-0.5 px-0.5 border rounded text-[9px] font-normal"
                          title="Desde"
                        />
                        <input
                          type="date"
                          value={filtrosCol.fechaActivacionHasta}
                          onChange={(e) => patchFiltro('fechaActivacionHasta', e.target.value)}
                          className="w-full py-0.5 px-0.5 border rounded text-[9px] font-normal"
                          title="Hasta"
                        />
                      </div>
                    </th>
                    <th className="py-1 px-1 text-center">
                      <select
                        value={filtrosCol.activo}
                        onChange={(e) =>
                          patchFiltro('activo', e.target.value as FiltrosJugadorColumna['activo'])
                        }
                        className="w-full max-w-full py-0.5 px-0.5 border rounded text-[9px] font-normal bg-white"
                      >
                        <option value="">Todos</option>
                        <option value="activo">Activo</option>
                        <option value="inactivo">Baja</option>
                      </select>
                    </th>
                    {canGestionar && <th className="py-1 px-1" />}
                  </tr>
                </thead>
                <tbody>
                  {filasTabla.map((fila) => {
                    if (fila.tipo === 'grupo') {
                      const colSpan =
                        14 + (!grupoId ? 1 : 0) + (canGestionar ? 1 : 0);
                      return (
                        <tr key={`g-${fila.key}`} className="bg-sky-50/90 border-t border-sky-100">
                          <td
                            colSpan={colSpan}
                            className="py-2 px-3 text-[11px] font-black uppercase tracking-wider text-sky-900"
                          >
                            {fila.label}
                            <span className="ml-2 font-mono text-sky-700/80 normal-case tracking-normal">
                              {fila.count} {fila.count === 1 ? 'jugador' : 'jugadores'}
                            </span>
                          </td>
                        </tr>
                      );
                    }
                    const j = fila.j;
                    const foto = resolveMediaUrl(j.fotoUrl);
                    const busy = fotoSubiendoId === j.id;
                    const isActivo = j.activo !== false;
                    const toggling = togglingActivoId === j.id;
                    const puedeAbrirPagos = Boolean(onAbrirEnPagos || onVolverAPagos);
                    return (
                      <tr
                        key={j.id}
                        className={`border-t border-gray-100 ${isActivo ? '' : 'bg-gray-50/80 opacity-70'} ${
                          puedeAbrirPagos
                            ? 'cursor-pointer hover:bg-emerald-50/60'
                            : ''
                        }`}
                        title={puedeAbrirPagos ? 'Abrir en Pagos' : undefined}
                        onClick={
                          puedeAbrirPagos
                            ? (e) => {
                                const target = e.target as HTMLElement | null;
                                if (
                                  target?.closest(
                                    'button, a, input, select, textarea, label, [role="switch"]'
                                  )
                                ) {
                                  return;
                                }
                                abrirJugadorEnPagos(j);
                              }
                            : undefined
                        }
                      >
                        <td className="py-1 px-1 align-top">
                          {foto ? (
                            <img
                              src={foto}
                              alt={j.nombre}
                              className="w-8 h-8 rounded-full object-cover border border-gray-200"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-400">
                              <UserIcon className="w-3.5 h-3.5" />
                            </div>
                          )}
                        </td>
                        <td className="py-1 px-1 font-mono align-top">{j.numero || '—'}</td>
                        <td className="py-1 px-1 font-mono font-bold text-gray-800 align-top break-all">
                          {j.numeroUsuario ?? '—'}
                        </td>
                        <td className="py-1 px-1 font-mono text-[10px] text-gray-600 align-top break-all">
                          {j.numeroCliente || '—'}
                        </td>
                        <td className="py-1 px-1 font-bold text-gray-800 align-top">
                          {puedeAbrirPagos ? (
                            <button
                              type="button"
                              onClick={() => abrirJugadorEnPagos(j)}
                              className="text-left hover:text-emerald-800 cursor-pointer leading-snug"
                              title="Abrir en Pagos"
                            >
                              <span className="underline decoration-emerald-300/80 underline-offset-2 break-words">
                                {nombreCompletoJugador(j)}
                              </span>
                              {j.esPrueba ? (
                                <span className="ml-1 inline-block text-[8px] font-black uppercase tracking-wide px-1 py-0.5 rounded bg-amber-100 text-amber-900 no-underline align-middle">
                                  Prueba
                                </span>
                              ) : null}
                            </button>
                          ) : (
                            <span className="leading-snug break-words">
                              {nombreCompletoJugador(j)}
                              {j.esPrueba ? (
                                <span className="ml-1 inline-block text-[8px] font-black uppercase tracking-wide px-1 py-0.5 rounded bg-amber-100 text-amber-900">
                                  Prueba
                                </span>
                              ) : null}
                            </span>
                          )}
                        </td>
                        {!grupoId ? (
                          <td
                            className="py-1 px-1 text-gray-600 align-top break-words leading-snug"
                            title={grupoNombre(j.grupoId)}
                          >
                            {grupoNombre(j.grupoId)}
                          </td>
                        ) : null}
                        <td className="py-1 px-1 align-top">
                          {j.tipoMiembro === 'SOCIO'
                            ? 'Socio'
                            : j.tipoMiembro === 'EXTERNO'
                              ? 'Externo'
                              : '—'}
                        </td>
                        <td className="py-1 px-1 align-top break-words">
                          {j.estatusInscripcion || '—'}
                        </td>
                        <td className="py-1 px-1 align-top">
                          <div className="leading-tight">
                            <p className="break-words">{j.padreTutor || '—'}</p>
                            {j.padreTutorEmail ? (
                              <p className="text-[9px] text-gray-400 break-all">{j.padreTutorEmail}</p>
                            ) : null}
                            {j.padreTutor2 ? (
                              <p className="text-[9px] text-gray-500 mt-0.5 break-words">
                                2: {j.padreTutor2}
                              </p>
                            ) : null}
                          </div>
                        </td>
                        <td className="py-1 px-1 align-top">{j.clasificacionEP || '—'}</td>
                        <td className="py-1 px-1 align-top break-words">
                          {j.estatusPago ? labelEstatusPago(j.estatusPago) : '—'}
                        </td>
                        <td className="py-1 px-1 align-top">
                          <span
                            className={`text-[9px] font-bold ${
                              j.justificacion === 'PERMISO' ||
                              j.justificacion === 'LESION' ||
                              j.justificacion === 'INGRESO_TARDIO'
                                ? 'text-sky-700'
                                : 'text-gray-400'
                            }`}
                          >
                            {labelJustificacion(j.justificacion)}
                          </span>
                          {j.ingresoTardio && j.justificacion !== 'INGRESO_TARDIO' ? (
                            <p className="text-[9px] font-bold text-amber-700">Ingreso tardío</p>
                          ) : null}
                          {j.ligaLocalPerdonada ? (
                            <p className="text-[9px] font-bold text-amber-800">Liga perdonada</p>
                          ) : null}
                        </td>
                        <td className="py-1 px-1 align-top">
                          {j.ultimaJustificacionPago?.comentarios ? (
                            <div className="space-y-0.5">
                              <p
                                className="text-[9px] text-gray-600 leading-snug line-clamp-2 break-words"
                                title={`${j.ultimaJustificacionPago.mes} · ${j.ultimaJustificacionPago.comentarios}`}
                              >
                                {j.ultimaJustificacionPago.comentarios}
                              </p>
                              {(j.ultimaJustificacionPago.monto ?? 0) > 0 ? (
                                <p className="text-[9px] font-bold text-violet-800">
                                  {j.ultimaJustificacionPago.porcentajeDescuento ?? 0}% · −
                                  {formatMonto(j.ultimaJustificacionPago.monto ?? 0)}
                                </p>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-gray-300">—</span>
                          )}
                        </td>
                        <td className="py-1 px-1 align-top break-words">
                          {fechaIsoDia(j.fechaActivacion) || '—'}
                        </td>
                        <td className="py-1 px-1 text-center align-top">
                          {canGestionar && (puedeDesactivar || !isActivo) ? (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isActivo}
                              aria-label={
                                isActivo ? `Dar de baja a ${j.nombre}` : `Activar a ${j.nombre}`
                              }
                              title={
                                isActivo
                                  ? 'Activo — clic para dar de baja'
                                  : 'Baja — clic para activar'
                              }
                              disabled={toggling || saving}
                              onClick={() => handleToggleActivo(j)}
                              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-wait ${
                                isActivo ? 'bg-betis-green' : 'bg-gray-300'
                              }`}
                            >
                              {toggling ? (
                                <Loader2 className="absolute inset-0 m-auto w-3 h-3 animate-spin text-white" />
                              ) : (
                                <span
                                  className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                                    isActivo ? 'translate-x-4' : 'translate-x-0.5'
                                  }`}
                                />
                              )}
                            </button>
                          ) : (
                            <span
                              className={`text-[10px] font-black uppercase ${
                                isActivo ? 'text-emerald-700' : 'text-gray-400'
                              }`}
                            >
                              {isActivo ? 'Sí' : 'Baja'}
                            </span>
                          )}
                          {!isActivo && j.bajaRegistro ? (
                            <p className="mt-1 text-[10px] leading-tight text-gray-500">
                              {leyendaResponsableBaja(j.bajaRegistro)}
                            </p>
                          ) : null}
                          <button
                            type="button"
                            title="Historial de activación"
                            onClick={() => void abrirHistorialModal(j.id, j.nombre)}
                            className="mt-1 inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                          >
                            <History className="w-3 h-3" />
                            Historial
                          </button>
                        </td>
                        {canGestionar && (
                          <td className="py-1 px-1 align-top">
                            <div className="flex flex-wrap items-center justify-end gap-0.5">
                              <button
                                type="button"
                                title="Subir foto desde archivo"
                                disabled={busy}
                                onClick={() => pedirFotoFila(j.id)}
                                className="p-1 rounded-lg hover:bg-indigo-50 text-indigo-700 disabled:opacity-40 cursor-pointer"
                              >
                                {busy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <ImagePlus className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                title="Tomar foto con cámara"
                                disabled={busy}
                                onClick={() => setCamaraFilaId(j.id)}
                                className="p-1 rounded-lg hover:bg-emerald-50 text-emerald-700 disabled:opacity-40 cursor-pointer"
                              >
                                <Camera className="w-3.5 h-3.5" />
                              </button>
                              {j.fotoUrl ? (
                                <button
                                  type="button"
                                  title="Descargar foto"
                                  disabled={busy}
                                  onClick={() => void handleDescargarFoto(j)}
                                  className="p-1 rounded-lg hover:bg-sky-50 text-sky-700 disabled:opacity-40 cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                              ) : null}
                              {j.fotoUrl ? (
                                <button
                                  type="button"
                                  title="Eliminar foto"
                                  disabled={busy}
                                  onClick={() => handleEliminarFoto(j)}
                                  className="p-1 rounded-lg hover:bg-amber-50 text-amber-700 disabled:opacity-40 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              ) : null}
                              <button
                                type="button"
                                title="Editar"
                                onClick={() => startEdit(j)}
                                className="p-1 rounded-lg hover:bg-indigo-50 text-indigo-700 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-[11px] text-gray-500">
                {agruparPorJustificacion
                  ? `${jugadoresFiltrados.length} jugador(es)${
                      filtrosCol.justificacion === FILTRO_CON_JUSTIFICACION
                        ? ' con justificación'
                        : ''
                    }, agrupados`
                  : `Mostrando ${(pageSafe - 1) * pageSize + 1}–${Math.min(
                      pageSafe * pageSize,
                      jugadoresFiltrados.length
                    )} de ${jugadoresFiltrados.length}`}
              </p>
              {!agruparPorJustificacion ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={pageSafe <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded-lg border border-gray-200 text-gray-600 disabled:opacity-40 cursor-pointer hover:bg-gray-50"
                    title="Anterior"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-[11px] font-bold text-gray-600 px-2">
                    {pageSafe} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={pageSafe >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="p-1.5 rounded-lg border border-gray-200 text-gray-600 disabled:opacity-40 cursor-pointer hover:bg-gray-50"
                    title="Siguiente"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              ) : null}
            </div>
          </>
        )}
      </div>

      <DesactivarJugadorModal
        open={pendienteDesactivar != null}
        nombreJugador={pendienteDesactivar?.nombre ?? ''}
        submitting={
          pendienteDesactivar != null && togglingActivoId === pendienteDesactivar.id
        }
        onClose={() => {
          if (togglingActivoId) return;
          setPendienteDesactivar(null);
        }}
        onConfirm={(comentarios) => {
          const j = pendienteDesactivar;
          if (!j) return;
          void aplicarCambioActivo(j, false, comentarios)
            .then(() => setPendienteDesactivar(null))
            .catch(() => {
              /* mensaje ya mostrado */
            });
        }}
      />

      <FusionDuplicadosModal
        open={fusionOpen}
        sedeId={sedeId || undefined}
        onClose={() => setFusionOpen(false)}
        onMigrado={() => {
          void cargar();
        }}
        showMsg={showMsg}
      />

      {deudasBajaOpen ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/40">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-lg max-h-[85vh] flex flex-col rounded-2xl bg-white shadow-xl border border-gray-100 overflow-hidden"
          >
            <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-gray-100">
              <div>
                <h2 className="text-sm font-black text-gray-900">Deudas al dar de baja</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Consulta del administrador o coordinador. Al reactivar, la deuda continúa.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeudasBajaOpen(false)}
                className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
              {deudasBajaLoading ? (
                <p className="text-xs text-gray-500 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Cargando…
                </p>
              ) : deudasBaja.length === 0 ? (
                <p className="text-xs text-gray-500 text-center py-6">
                  No hay deudas registradas al dar de baja en esta sede.
                </p>
              ) : (
                deudasBaja.map((fila) => (
                  <button
                    key={fila.id}
                    type="button"
                    onClick={() => {
                      setDeudasBajaOpen(false);
                      void abrirHistorialModal(fila.alumnoId, fila.alumno);
                    }}
                    className="w-full text-left rounded-xl border border-amber-100 bg-amber-50/50 px-3 py-2 hover:bg-amber-50 cursor-pointer"
                  >
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-bold text-gray-900">{fila.alumno}</span>
                      <span className="text-xs font-black text-red-700">
                        {formatMonto(fila.totalAdeudo)}
                      </span>
                    </span>
                    <span className="block text-[11px] text-gray-500 mt-0.5">
                      {fila.grupo}
                      {fila.reactivadoEn ? ' · reactivado, deuda continúa' : ' · de baja'}
                      {' · '}
                      {fila.motivo}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      {historialModalId ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/40">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="historial-activo-title"
            className="w-full max-w-lg max-h-[85vh] flex flex-col rounded-2xl bg-white shadow-xl border border-gray-100 overflow-hidden"
          >
            <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-gray-100 shrink-0">
              <div>
                <h2
                  id="historial-activo-title"
                  className="text-sm font-black text-gray-900 flex items-center gap-1.5"
                >
                  <History className="w-4 h-4 text-indigo-600" />
                  Historial de activación / desactivación
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">{historialModalNombre}</p>
              </div>
              <button
                type="button"
                onClick={cerrarHistorialModal}
                className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3">
              {renderHistorialLista(historialModalItems, historialModalLoading)}
              {puedeConsultarDeudaBaja ? (
                <HistorialDeudaBajaPanel
                  alumnoId={historialModalId}
                  puedeJustificar
                  showMsg={showMsg}
                />
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <CamaraFotoModal
        open={Boolean(camaraFilaId)}
        onClose={() => setCamaraFilaId(null)}
        nombreBase={(() => {
          const j = camaraFilaId ? jugadores.find((x) => x.id === camaraFilaId) : null;
          return j ? nombreCompletoJugador(j) : 'jugador';
        })()}
        onCaptura={(file) => void handleFotoCamaraFila(file)}
      />
    </div>
  );
}
