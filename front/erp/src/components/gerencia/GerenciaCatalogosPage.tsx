/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Gerencia → Catálogos: sedes, grupos, jugadores, torneos, claves y tipos de descuento.
 * Permisos según API http://74.208.219.66:3000/api-docs/
 */

import { useState, useEffect, useCallback, useMemo, useRef, type FormEvent } from 'react';
import { User, Sede, Grupo, AppView } from '../../types';
import { ApiService } from '../../api';
import { TipoDescuento, DescuentoMonto, formatValorDescuento } from '../../api/descuentosMontosMappers';
import {
  ClaveIngresoTorneo,
  TorneoDescuentoMonto,
} from '../../api/torneosDescuentosMontosMappers';
import { TorneoCatalogo } from '../../api/catalogoMappers';
import {
  CATALOGO_TAB_LABELS,
  CatalogoGerenciaTab,
  canConfigurarDescuentos,
  canGestionarClavesEgreso,
  canGestionarClavesIngreso,
  canGestionarGrupos,
  canGestionarHorariosEntrenamiento,
  canGestionarJugadores,
  canGestionarSedes,
  canGestionarTorneos,
  canCrearEditarTorneoCatalogo,
  canVerHorariosEntrenamiento,
  catalogoTabsForUser,
} from '../../utils/permisosCatalogo';
import {
  canCrearCursoVerano,
  canEditarCursoVerano,
  canGestionarInscripcionesCursoVerano,
} from '../../utils/permisos';
import { resolveInitialSedeId, sedesOperativasForUser } from '../../utils/roles';
import { filterGruposActivos } from '../../utils/grupos';
import { leyendaActivoEstado, leyendaResponsableBaja } from '../../utils/activoEstado';
import {
  categoriaPorClasificacion,
  type ClasificacionConceptoItem,
} from '../../constants/clasificacionesConcepto';
import {
  emitirDescuentosAcademiaActualizados,
  emitirDescuentosTorneoActualizados,
} from '../../utils/descuentosEventos';
import { useUndo } from '../../undo/UndoProvider';
import JugadoresCatalogoPanel from './JugadoresCatalogoPanel';
import JugadoresCursoVeranoCatalogoPanel from './JugadoresCursoVeranoCatalogoPanel';
import EquiposCatalogoPanel from './EquiposCatalogoPanel';
import HorariosEntrenamientoPanel from './HorariosEntrenamientoPanel';
import CursosVeranoCatalogoPanel from './CursosVeranoCatalogoPanel';
import {
  clearCatalogoFocus,
  peekCatalogoFocus,
  peekPagosAlumnoReturn,
  peekPagosCvReturn,
} from '../../utils/catalogoFocus';
import { motion, AnimatePresence } from 'motion/react';
import {
  Building2,
  Users,
  UserPlus,
  Trophy,
  KeyRound,
  Percent,
  Clock,
  Sun,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Plus,
  Database,
  Shield,
  Pencil,
  Save,
  Search,
} from 'lucide-react';

interface GerenciaCatalogosPageProps {
  user: User;
  setView?: (view: AppView) => void;
}

function MsgBanner({
  message,
}: {
  message: { text: string; type: 'success' | 'error' } | null;
}) {
  if (!message) return null;
  return (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      className={`px-5 py-3 text-xs border-b flex items-center gap-2 ${
        message.type === 'error'
          ? 'bg-red-50 text-red-800 border-red-100'
          : 'bg-emerald-50 text-emerald-800 border-emerald-100'
      }`}
    >
      {message.type === 'success' ? (
        <CheckCircle2 className="w-4 h-4 shrink-0" />
      ) : (
        <AlertCircle className="w-4 h-4 shrink-0" />
      )}
      <span>{message.text}</span>
    </motion.div>
  );
}

const CATEGORIAS_DESCUENTO_TORNEO: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'TORNEOS_INTERNACIONALES', label: 'Torneos internacionales' },
  { value: 'TORNEOS_NACIONALES', label: 'Torneos nacionales' },
  { value: 'CONVENCIONES_INTERNAS', label: 'Convenciones internas' },
  { value: 'LIGA_LOCAL', label: 'Liga local' },
];

const TAB_ICONS: Record<CatalogoGerenciaTab, typeof Building2> = {
  sedes: Building2,
  grupos: Users,
  jugadores: UserPlus,
  'jugadores-curso-verano': Sun,
  torneos: Trophy,
  equipos: Shield,
  claves: KeyRound,
  descuentos: Percent,
  horarios: Clock,
  'cursos-verano': Sun,
};

export default function GerenciaCatalogosPage({ user, setView }: GerenciaCatalogosPageProps) {
  const { offerUndo } = useUndo();
  const tabs = useMemo(() => catalogoTabsForUser(user), [user]);
  const initialFocusRef = useRef(peekCatalogoFocus());
  const initialFocus = initialFocusRef.current;
  const fromPagosRef = useRef(
    Boolean(
      peekPagosAlumnoReturn() ||
        peekPagosCvReturn() ||
        (initialFocus?.tab === 'jugadores' && initialFocus.jugadorId) ||
        (initialFocus?.tab === 'jugadores-curso-verano' && initialFocus.inscripcionId)
    )
  );
  const fromPagosCvRef = useRef(
    Boolean(
      peekPagosCvReturn() ||
        (initialFocus?.tab === 'jugadores-curso-verano' && initialFocus.inscripcionId)
    )
  );
  const gruposSeq = useRef(0);
  const torneosSeq = useRef(0);
  const descuentosSeq = useRef(0);

  const [activeTab, setActiveTab] = useState<CatalogoGerenciaTab>(() => {
    if (initialFocus?.tab === 'jugadores' && tabs.includes('jugadores')) {
      return 'jugadores';
    }
    if (
      initialFocus?.tab === 'jugadores-curso-verano' &&
      tabs.includes('jugadores-curso-verano')
    ) {
      return 'jugadores-curso-verano';
    }
    return tabs[0] ?? 'sedes';
  });

  useEffect(() => {
    if (!tabs.includes(activeTab) && tabs.length > 0) {
      setActiveTab(tabs[0]);
    }
  }, [tabs, activeTab]);

  const [sedes, setSedes] = useState<Sede[]>([]);
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [torneos, setTorneos] = useState<TorneoCatalogo[]>([]);
  const [clavesIngreso, setClavesIngreso] = useState<
    Array<{
      id: string;
      clave: string;
      descripcion: string;
      categoria?: string;
      ambito?: 'ACADEMIA' | 'TORNEO' | 'AMBOS';
      clasificacionId?: string;
      clasificacionNombre?: string;
      activo?: boolean;
      bajaRegistro?: import('../../types').RegistroBajaCatalogo | null;
    }>
  >([]);
  const [clavesEgreso, setClavesEgreso] = useState<
    Array<{
      id: string;
      clave: string;
      descripcion: string;
      categoria?: string;
      activo?: boolean;
      bajaRegistro?: import('../../types').RegistroBajaCatalogo | null;
    }>
  >([]);
  const [tiposDescuento, setTiposDescuento] = useState<TipoDescuento[]>([]);
  const [clavesDescuentoTorneo, setClavesDescuentoTorneo] = useState<ClaveIngresoTorneo[]>([]);
  const [montosDescuentoAcademia, setMontosDescuentoAcademia] = useState<DescuentoMonto[]>([]);
  const [montosDescuentoTorneo, setMontosDescuentoTorneo] = useState<TorneoDescuentoMonto[]>([]);
  const [categoriasIngreso, setCategoriasIngreso] = useState<string[]>([]);
  const [categoriasEgreso, setCategoriasEgreso] = useState<string[]>([]);

  const [sedeFiltro, setSedeFiltro] = useState(() => initialFocus?.sedeId ?? '');
  const [grupoFiltro, setGrupoFiltro] = useState(() =>
    initialFocus?.tab === 'jugadores' ? initialFocus.grupoId : ''
  );
  const [focusJugadorId, setFocusJugadorId] = useState<string | null>(() =>
    initialFocus?.tab === 'jugadores' ? initialFocus.jugadorId : null
  );
  const [focusCursoId, setFocusCursoId] = useState<string | null>(() =>
    initialFocus?.tab === 'jugadores-curso-verano' ? initialFocus.cursoId : null
  );
  const [focusInscripcionId, setFocusInscripcionId] = useState<string | null>(() =>
    initialFocus?.tab === 'jugadores-curso-verano' ? initialFocus.inscripcionId : null
  );

  // Releer foco al montar (p. ej. segunda visita desde Pagos → Editar jugador / volver del cobro).
  useEffect(() => {
    const focus = peekCatalogoFocus();
    if (!focus) return;
    initialFocusRef.current = focus;
    if (focus.tab === 'jugadores') {
      setActiveTab('jugadores');
      if (focus.sedeId) setSedeFiltro(focus.sedeId);
      setGrupoFiltro(focus.grupoId || '');
      if (focus.jugadorId) {
        fromPagosRef.current = true;
        setFocusJugadorId(focus.jugadorId);
      } else {
        // Solo listado (regreso desde Pagos abierto desde catálogo).
        clearCatalogoFocus();
      }
    } else if (focus.tab === 'jugadores-curso-verano') {
      fromPagosRef.current = true;
      fromPagosCvRef.current = true;
      setActiveTab('jugadores-curso-verano');
      if (focus.sedeId) setSedeFiltro(focus.sedeId);
      setFocusCursoId(focus.cursoId);
      setFocusInscripcionId(focus.inscripcionId);
    }
  }, []);
  const [equiposTorneoInicial, setEquiposTorneoInicial] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [sedeBusqueda, setSedeBusqueda] = useState('');
  const [grupoBusqueda, setGrupoBusqueda] = useState('');
  const [togglingSedeId, setTogglingSedeId] = useState<string | null>(null);
  const [togglingGrupoId, setTogglingGrupoId] = useState<string | null>(null);

  const sedesVisibles = useMemo(() => sedesOperativasForUser(user, sedes), [user, sedes]);
  const puedeConfigurarDescuentos = canConfigurarDescuentos(user);

  const showMsg = useCallback((text: string, type: 'success' | 'error') => {
    setMsg({ text, type });
    setTimeout(() => setMsg(null), 6000);
  }, []);

  const cargarSedes = useCallback(async () => {
    const list = await ApiService.getSedes({ incluirInactivas: true });
    setSedes(list);
    const operativas = sedesOperativasForUser(user, list);
    setSedeFiltro((prev) =>
      prev && operativas.some((s) => s.id === prev) ? prev : resolveInitialSedeId(user, operativas)
    );
  }, [user]);

  const cargarGrupos = useCallback(async () => {
    const seq = ++gruposSeq.current;
    const sede = sedeFiltro;
    const incluirInactivos = activeTab === 'grupos' || activeTab === 'jugadores';
    const list = await ApiService.getGrupos(sede || undefined, {
      soloActivos: !incluirInactivos,
    });
    if (seq !== gruposSeq.current) return;
    setGrupos(list);
    if (activeTab === 'jugadores') {
      const focus = initialFocusRef.current;
      const focusGrupoId = focus?.tab === 'jugadores' ? focus.grupoId : undefined;
      setGrupoFiltro((prev) => {
        // '' = todos los jugadores de la sede (selección válida).
        // Un grupo inactivo también es selección válida: sus jugadores siguen en el catálogo.
        if (prev === '') return prev;
        if (list.some((g) => g.id === prev)) return prev;
        if (focusGrupoId && list.some((g) => g.id === focusGrupoId)) return focusGrupoId;
        return '';
      });
    }
  }, [sedeFiltro, activeTab]);

  const cargarTorneos = useCallback(async () => {
    const seq = ++torneosSeq.current;
    const sede = sedeFiltro;
    const list = await ApiService.listTorneos(sede ? { sedeId: sede } : undefined);
    if (seq !== torneosSeq.current) return;
    setTorneos(list);
  }, [sedeFiltro]);

  const cargarClaves = useCallback(async () => {
    const [ing, egr, cats] = await Promise.all([
      ApiService.getClavesIngreso(),
      ApiService.getClavesEgreso(),
      ApiService.getMovimientosCategorias(),
    ]);
    setClavesIngreso(ing);
    setClavesEgreso(egr);
    try {
      const clasifs = await ApiService.getClasificacionesConcepto();
      setClasificaciones(clasifs);
      setClaveClasificacionId((prev) => prev || clasifs[0]?.id || '');
    } catch {
      setClasificaciones([]);
    }
    setCategoriasIngreso(cats.categoriasIngreso ?? []);
    setCategoriasEgreso(cats.categoriasEgreso ?? []);
  }, []);

  const cargarDescuentos = useCallback(async () => {
    const seq = ++descuentosSeq.current;
    const sede = sedeFiltro;
    const [tipos, claves] = await Promise.all([
      ApiService.getTiposDescuento(sede || undefined, true),
      ApiService.getClavesDescuentoTorneo(true),
    ]);
    if (seq !== descuentosSeq.current) return;
    setTiposDescuento(tipos);
    setClavesDescuentoTorneo(claves);

    if (sede) {
      const [informeAcademia, informeTorneo] = await Promise.all([
        ApiService.getDescuentosMontos(sede),
        ApiService.getTorneosDescuentosMontos(sede),
      ]);
      if (seq !== descuentosSeq.current) return;
      setMontosDescuentoAcademia(informeAcademia.montos);
      setMontosDescuentoTorneo(informeTorneo.montos);
    } else {
      setMontosDescuentoAcademia([]);
      setMontosDescuentoTorneo([]);
    }
  }, [sedeFiltro]);

  const filasMontosAcademia = useMemo(() => {
    const porId = new Map<string, DescuentoMonto>(
      montosDescuentoAcademia.map((m) => [m.tipoDescuentoId, m])
    );
    const porCodigo = new Map<string, DescuentoMonto>(
      montosDescuentoAcademia.filter((m) => m.codigo).map((m) => [m.codigo!, m])
    );
    const idsVistos = new Set<string>();

    const filas = tiposDescuento.map((t) => {
      idsVistos.add(t.id);
      const m = porId.get(t.id) ?? porCodigo.get(t.codigo);
      return [
        t.codigo,
        t.descripcion,
        t.activo === false ? 'Inactivo' : 'Activo',
        m?.modoDescuento === 'PORCENTAJE' ? 'Porcentaje' : m ? 'Monto fijo' : '—',
        m ? formatValorDescuento(m.modoDescuento, m.monto) : '—',
      ];
    });

    for (const m of montosDescuentoAcademia) {
      if (idsVistos.has(m.tipoDescuentoId)) continue;
      filas.push([
        m.codigo || '—',
        m.descripcion || '—',
        '—',
        m.modoDescuento === 'PORCENTAJE' ? 'Porcentaje' : 'Monto fijo',
        formatValorDescuento(m.modoDescuento, m.monto),
      ]);
    }

    return filas.sort((a, b) => a[0].localeCompare(b[0]));
  }, [tiposDescuento, montosDescuentoAcademia]);

  const filasMontosTorneo = useMemo(() => {
    const porId = new Map<string, TorneoDescuentoMonto>(
      montosDescuentoTorneo.map((m) => [m.claveIngresoId, m])
    );
    const porClave = new Map<string, TorneoDescuentoMonto>(
      montosDescuentoTorneo.filter((m) => m.clave).map((m) => [m.clave!, m])
    );
    const idsVistos = new Set<string>();

    const filas = clavesDescuentoTorneo.map((c) => {
      idsVistos.add(c.id);
      const m = porId.get(c.id) ?? porClave.get(c.clave);
      return [
        c.clave,
        c.descripcion,
        c.activo === false ? 'Inactivo' : 'Activo',
        m?.modoDescuento === 'PORCENTAJE' ? 'Porcentaje' : m ? 'Monto fijo' : '—',
        m ? formatValorDescuento(m.modoDescuento, m.monto) : '—',
      ];
    });

    for (const m of montosDescuentoTorneo) {
      if (idsVistos.has(m.claveIngresoId)) continue;
      filas.push([
        m.clave || '—',
        m.descripcion || '—',
        '—',
        m.modoDescuento === 'PORCENTAJE' ? 'Porcentaje' : 'Monto fijo',
        formatValorDescuento(m.modoDescuento, m.monto),
      ]);
    }

    return filas.sort((a, b) => a[0].localeCompare(b[0]));
  }, [clavesDescuentoTorneo, montosDescuentoTorneo]);

  const recargarTab = useCallback(async () => {
    setLoading(true);
    try {
      await cargarSedes();
      if (
        activeTab === 'grupos' ||
        activeTab === 'jugadores' ||
        activeTab === 'jugadores-curso-verano' ||
        activeTab === 'torneos' ||
        activeTab === 'horarios'
      ) {
        await cargarGrupos();
      }
      if (activeTab === 'torneos' || activeTab === 'equipos') await cargarTorneos();
      if (activeTab === 'claves') await cargarClaves();
      if (activeTab === 'descuentos') await cargarDescuentos();
      if (activeTab === 'sedes') {
        /* sedes already loaded */
      }
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'Error al cargar datos.', 'error');
    } finally {
      setLoading(false);
    }
  }, [
    activeTab,
    cargarSedes,
    cargarGrupos,
    cargarTorneos,
    cargarClaves,
    cargarDescuentos,
    showMsg,
  ]);

  useEffect(() => {
    void recargarTab();
  }, [recargarTab]);

  useEffect(() => {
    setGrupoFiltro('');
  }, [sedeFiltro]);

  useEffect(() => {
    if (
      activeTab === 'grupos' ||
      activeTab === 'jugadores' ||
      activeTab === 'jugadores-curso-verano' ||
      activeTab === 'torneos' ||
      activeTab === 'horarios'
    ) {
      void cargarGrupos();
    }
  }, [sedeFiltro, activeTab, cargarGrupos]);

  useEffect(() => {
    if (activeTab === 'torneos' || activeTab === 'equipos') void cargarTorneos();
  }, [sedeFiltro, activeTab, cargarTorneos]);

  useEffect(() => {
    if (activeTab === 'descuentos') void cargarDescuentos();
  }, [sedeFiltro, activeTab, cargarDescuentos]);

  // --- Forms state ---
  const [sedeNombre, setSedeNombre] = useState('');
  const [sedeDireccion, setSedeDireccion] = useState('');
  const [grupoNombre, setGrupoNombre] = useState('');
  const [editGrupoId, setEditGrupoId] = useState<string | null>(null);
  const [torneoNombre, setTorneoNombre] = useState('');
  const [torneoTipoPago, setTorneoTipoPago] = useState<'TORNEO_COMPLETO' | 'SEMANAL'>(
    'TORNEO_COMPLETO'
  );
  const [torneoMontoInsc, setTorneoMontoInsc] = useState(5000);
  const [torneoMontoPartido, setTorneoMontoPartido] = useState(500);
  const [torneoFechaInicio, setTorneoFechaInicio] = useState('');
  const [torneoFechaFin, setTorneoFechaFin] = useState('');
  const [editTorneoId, setEditTorneoId] = useState<string | null>(null);
  const [claveTipo, setClaveTipo] = useState<'ingreso' | 'egreso'>('ingreso');
  const [claveCodigo, setClaveCodigo] = useState('');
  const [claveCategoria, setClaveCategoria] = useState('');
  const [claveDescripcion, setClaveDescripcion] = useState('');
  const [claveAmbito, setClaveAmbito] = useState<'ACADEMIA' | 'TORNEO' | 'AMBOS'>('AMBOS');
  const [clasificaciones, setClasificaciones] = useState<ClasificacionConceptoItem[]>([]);
  const [claveClasificacionId, setClaveClasificacionId] = useState('');
  const [descTipoCodigo, setDescTipoCodigo] = useState('');
  const [descTipoDescripcion, setDescTipoDescripcion] = useState('');
  const [descClaveCodigo, setDescClaveCodigo] = useState('');
  const [descClaveDescripcion, setDescClaveDescripcion] = useState('');
  const [descClaveCategoria, setDescClaveCategoria] = useState(
    CATEGORIAS_DESCUENTO_TORNEO[0].value
  );

  const handleCrearTipoDescuento = async (e: FormEvent) => {
    e.preventDefault();
    if (!canConfigurarDescuentos(user)) return;
    if (!descTipoCodigo.trim() || !descTipoDescripcion.trim()) {
      showMsg('Código y descripción son obligatorios.', 'error');
      return;
    }
    setSaving(true);
    try {
      await ApiService.createTipoDescuento({
        codigo: descTipoCodigo.trim(),
        descripcion: descTipoDescripcion.trim(),
      });
      setDescTipoCodigo('');
      setDescTipoDescripcion('');
      showMsg('Tipo de descuento de academia creado.', 'success');
      emitirDescuentosAcademiaActualizados();
      await cargarDescuentos();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo crear el tipo de descuento.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCrearClaveDescuentoTorneo = async (e: FormEvent) => {
    e.preventDefault();
    if (!canConfigurarDescuentos(user)) return;
    if (!descClaveCodigo.trim() || !descClaveDescripcion.trim()) {
      showMsg('Clave y descripción son obligatorias.', 'error');
      return;
    }
    setSaving(true);
    try {
      await ApiService.createClaveDescuentoTorneo({
        clave: descClaveCodigo.trim(),
        descripcion: descClaveDescripcion.trim(),
        categoria: descClaveCategoria,
      });
      setDescClaveCodigo('');
      setDescClaveDescripcion('');
      showMsg('Tipo de descuento de torneo creado.', 'success');
      emitirDescuentosTorneoActualizados();
      await cargarDescuentos();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo crear el descuento de torneo.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleActualizarTipoDescuento = async (
    id: string,
    codigo: string,
    descripcion: string
  ) => {
    if (!canConfigurarDescuentos(user)) return;
    if (!codigo.trim() || !descripcion.trim()) {
      showMsg('Código y descripción son obligatorios.', 'error');
      return;
    }
    setSaving(true);
    try {
      await ApiService.updateTipoDescuento(id, {
        codigo: codigo.trim(),
        descripcion: descripcion.trim(),
      });
      showMsg('Tipo de descuento de academia actualizado.', 'success');
      emitirDescuentosAcademiaActualizados();
      await cargarDescuentos();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo actualizar el tipo de descuento.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleTipoDescuento = async (id: string, activo: boolean) => {
    if (!canConfigurarDescuentos(user)) return;
    setSaving(true);
    try {
      await ApiService.updateTipoDescuento(id, { activo });
      showMsg(activo ? 'Tipo de descuento activado.' : 'Tipo de descuento desactivado.', 'success');
      emitirDescuentosAcademiaActualizados();
      await cargarDescuentos();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo cambiar el estado del descuento.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleActualizarClaveDescuentoTorneo = async (
    id: string,
    clave: string,
    descripcion: string
  ) => {
    if (!canConfigurarDescuentos(user)) return;
    if (!clave.trim() || !descripcion.trim()) {
      showMsg('Clave y descripción son obligatorias.', 'error');
      return;
    }
    setSaving(true);
    try {
      await ApiService.updateClaveDescuentoTorneo(id, {
        clave: clave.trim(),
        descripcion: descripcion.trim(),
      });
      showMsg('Tipo de descuento de torneo actualizado.', 'success');
      emitirDescuentosTorneoActualizados();
      await cargarDescuentos();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo actualizar el descuento de torneo.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleClaveDescuentoTorneo = async (id: string, activo: boolean) => {
    if (!canConfigurarDescuentos(user)) return;
    setSaving(true);
    try {
      await ApiService.updateClaveDescuentoTorneo(id, { activo });
      showMsg(activo ? 'Descuento de torneo activado.' : 'Descuento de torneo desactivado.', 'success');
      emitirDescuentosTorneoActualizados();
      await cargarDescuentos();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo cambiar el estado del descuento.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCrearSede = async (e: FormEvent) => {
    e.preventDefault();
    if (!canGestionarSedes(user)) return;
    setSaving(true);
    try {
      await ApiService.createSede({ nombre: sedeNombre.trim(), direccion: sedeDireccion.trim() });
      setSedeNombre('');
      setSedeDireccion('');
      showMsg('Sede creada correctamente.', 'success');
      await cargarSedes();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo crear la sede.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCrearGrupo = async (e: FormEvent) => {
    e.preventDefault();
    if (!canGestionarGrupos(user) || !sedeFiltro) return;
    if (!grupoNombre.trim()) {
      showMsg('El nombre del grupo es obligatorio.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editGrupoId) {
        await ApiService.updateGrupo(editGrupoId, { nombre: grupoNombre.trim() });
        showMsg('Grupo actualizado correctamente.', 'success');
      } else {
        await ApiService.createGrupo({ nombre: grupoNombre.trim(), sedeId: sedeFiltro });
        showMsg('Grupo creado correctamente.', 'success');
      }
      setGrupoNombre('');
      setEditGrupoId(null);
      await cargarGrupos();
    } catch (err: unknown) {
      showMsg(
        err instanceof Error
          ? err.message
          : editGrupoId
            ? 'No se pudo actualizar el grupo.'
            : 'No se pudo crear el grupo.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const startEditGrupo = (g: Grupo) => {
    setEditGrupoId(g.id);
    setGrupoNombre(g.nombre);
  };

  const cancelEditGrupo = () => {
    setEditGrupoId(null);
    setGrupoNombre('');
  };

  const handleToggleSedeActivo = async (s: Sede) => {
    if (!canGestionarSedes(user)) return;
    const next = s.activo === false;
    setTogglingSedeId(s.id);
    try {
      const updated = await ApiService.setSedeActivo(s.id, next);
      setSedes((prev) => prev.map((x) => (x.id === s.id ? { ...x, ...updated } : x)));
      if (next) {
        showMsg(`${s.nombre} activada.`, 'success');
      } else {
        offerUndo({
          message: `${s.nombre} inactivada.`,
          onUndo: async () => {
            const restored = await ApiService.setSedeActivo(s.id, true);
            setSedes((prev) => prev.map((x) => (x.id === s.id ? { ...x, ...restored } : x)));
            showMsg(`${s.nombre} reactivada.`, 'success');
          },
          onError: (err) =>
            showMsg(err instanceof Error ? err.message : 'No se pudo deshacer.', 'error'),
        });
      }
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo cambiar el estado de la sede.', 'error');
    } finally {
      setTogglingSedeId(null);
    }
  };

  const handleToggleGrupoActivo = async (g: Grupo) => {
    if (!canGestionarGrupos(user)) return;
    const next = g.activo === false;
    setTogglingGrupoId(g.id);
    try {
      const updated = await ApiService.setGrupoActivo(g.id, next);
      setGrupos((prev) => prev.map((x) => (x.id === g.id ? { ...x, ...updated } : x)));
      if (next) {
        showMsg(`${g.nombre} activado.`, 'success');
      } else {
        offerUndo({
          message: `${g.nombre} inactivado.`,
          onUndo: async () => {
            const restored = await ApiService.setGrupoActivo(g.id, true);
            setGrupos((prev) => prev.map((x) => (x.id === g.id ? { ...x, ...restored } : x)));
            showMsg(`${g.nombre} reactivado.`, 'success');
          },
          onError: (err) =>
            showMsg(err instanceof Error ? err.message : 'No se pudo deshacer.', 'error'),
        });
      }
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo cambiar el estado del grupo.', 'error');
    } finally {
      setTogglingGrupoId(null);
    }
  };

  const sedesFiltradas = useMemo(() => {
    const needle = normalizarBusqueda(sedeBusqueda);
    if (!needle) return sedes;
    return sedes.filter((s) =>
      normalizarBusqueda(
        [s.nombre, s.direccion, s.ciudad, s.activo === false ? 'inactivo' : 'activo'].join(' ')
      ).includes(needle)
    );
  }, [sedes, sedeBusqueda]);

  const gruposFiltrados = useMemo(() => {
    const needle = normalizarBusqueda(grupoBusqueda);
    if (!needle) return grupos;
    return grupos.filter((g) =>
      normalizarBusqueda(
        [g.nombre, g.id, g.activo === false ? 'inactivo' : 'activo'].join(' ')
      ).includes(needle)
    );
  }, [grupos, grupoBusqueda]);

  const resetFormTorneo = () => {
    setEditTorneoId(null);
    setTorneoNombre('');
    setTorneoTipoPago('TORNEO_COMPLETO');
    setTorneoMontoInsc(5000);
    setTorneoMontoPartido(500);
    setTorneoFechaInicio('');
    setTorneoFechaFin('');
  };

  const startEditTorneo = (t: TorneoCatalogo) => {
    setEditTorneoId(t.id);
    setTorneoNombre(t.nombre);
    setTorneoTipoPago(t.tipoPago);
    setTorneoMontoInsc(t.montoInscripcion);
    setTorneoMontoPartido(t.montoPartido ?? 500);
    setTorneoFechaInicio((t.fechaInicio || '').slice(0, 10));
    setTorneoFechaFin((t.fechaFin || '').slice(0, 10));
  };

  const handleToggleTorneoActivo = async (t: (typeof torneos)[number]) => {
    if (!canCrearEditarTorneoCatalogo(user)) return;
    const next = t.activo === false;
    setSaving(true);
    try {
      await ApiService.updateTorneo(t.id, { activo: next });
      showMsg(next ? `${t.nombre} activado.` : `${t.nombre} desactivado.`, 'success');
      await cargarTorneos();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo cambiar el estado del torneo.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleGuardarTorneo = async (e: FormEvent) => {
    e.preventDefault();
    if (!canCrearEditarTorneoCatalogo(user)) return;
    if (
      torneoFechaInicio &&
      torneoFechaFin &&
      torneoFechaFin < torneoFechaInicio
    ) {
      showMsg('La fecha de fin debe ser posterior o igual a la de inicio.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        nombre: torneoNombre.trim(),
        tipoPago: torneoTipoPago,
        montoInscripcion: torneoMontoInsc,
        ...(torneoTipoPago === 'SEMANAL' ? { montoPartido: torneoMontoPartido } : {}),
        ...(sedeFiltro && !editTorneoId ? { sedeId: sedeFiltro } : {}),
        ...(torneoFechaInicio ? { fechaInicio: torneoFechaInicio } : {}),
        ...(torneoFechaFin ? { fechaFin: torneoFechaFin } : {}),
      };
      if (editTorneoId) {
        await ApiService.updateTorneo(editTorneoId, payload);
        showMsg('Torneo actualizado correctamente.', 'success');
      } else {
        await ApiService.createTorneo(payload);
        showMsg('Torneo creado correctamente.', 'success');
      }
      resetFormTorneo();
      await cargarTorneos();
    } catch (err: unknown) {
      showMsg(
        err instanceof Error
          ? err.message
          : editTorneoId
            ? 'No se pudo actualizar el torneo.'
            : 'No se pudo crear el torneo.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCrearClave = async (e: FormEvent) => {
    e.preventDefault();
    const puede =
      claveTipo === 'ingreso' ? canGestionarClavesIngreso(user) : canGestionarClavesEgreso(user);
    if (!puede) return;
    setSaving(true);
    try {
      const clasificacion = clasificaciones.find((c) => c.id === claveClasificacionId);
      if (claveTipo === 'ingreso' && !clasificacion) {
        showMsg('Selecciona la clasificación del concepto.', 'error');
        setSaving(false);
        return;
      }
      const payload = {
        clave: claveCodigo.trim().toUpperCase(),
        categoria:
          claveTipo === 'ingreso' && clasificacion
            ? categoriaPorClasificacion(clasificacion.nombre)
            : claveCategoria,
        descripcion: claveDescripcion.trim(),
        ...(claveTipo === 'ingreso'
          ? { ambito: claveAmbito, clasificacionId: clasificacion?.id }
          : {}),
      };
      if (claveTipo === 'ingreso') await ApiService.createClaveIngreso(payload);
      else await ApiService.createClaveEgreso(payload);
      setClaveCodigo('');
      setClaveDescripcion('');
      showMsg(`Clave de ${claveTipo} creada.`, 'success');
      await cargarClaves();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo crear la clave.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (tabs.length === 0) {
    return (
      <p className="text-sm text-gray-400 text-center py-20">
        No tienes permisos para administrar catálogos.
      </p>
    );
  }

  return (
    <div id="gerencia-catalogos-view" className="w-full max-w-none mx-auto p-0 sm:p-1">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden border border-gray-100 text-neutral-800 w-full">
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-900 text-white p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-indigo-300" />
            <span className="font-extrabold text-sm uppercase tracking-wider">Catálogos</span>
          </div>
          <p className="text-xs text-slate-300/90 max-w-2xl">
            Alta de sedes, grupos, jugadores, torneos, cursos de verano y claves financieras. Los
            descuentos de academia y de torneo son catálogo del sistema; configura sus montos por sede
            en{' '}
            <button
              type="button"
              className="underline font-bold text-indigo-200 cursor-pointer"
              onClick={() => setView?.('montos-ingreso')}
            >
              Gerencia → Montos → Descuentos
            </button>
            .
          </p>
          <div className="flex flex-wrap gap-1.5">
            {tabs.map((tab) => {
              const Icon = TAB_ICONS[tab];
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer transition flex items-center gap-1 ${
                    activeTab === tab
                      ? 'bg-white text-slate-900 shadow'
                      : 'bg-slate-950/40 text-slate-200 border border-slate-600/40 hover:bg-slate-950/60'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  {CATALOGO_TAB_LABELS[tab]}
                </button>
              );
            })}
          </div>
        </div>

        <AnimatePresence>
          <MsgBanner message={msg} />
        </AnimatePresence>

        {(activeTab === 'grupos' ||
          activeTab === 'jugadores' ||
          activeTab === 'jugadores-curso-verano' ||
          activeTab === 'torneos' ||
          activeTab === 'equipos' ||
          activeTab === 'descuentos' ||
          activeTab === 'horarios' ||
          activeTab === 'cursos-verano') && (
          <div className="px-5 py-3 border-b border-gray-100 bg-gray-50/80">
            <label className="text-[9px] font-bold text-gray-400 uppercase block mb-1">Sede</label>
            <select
              value={sedeFiltro}
              onChange={(e) => setSedeFiltro(e.target.value)}
              className="w-full max-w-md py-2 px-3 border rounded-lg text-xs font-bold bg-white cursor-pointer"
            >
              {sedesVisibles.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </select>
          </div>
        )}

        {loading ? (
          <p className="text-sm text-gray-400 flex items-center justify-center gap-2 py-16">
            <Loader2 className="w-5 h-5 animate-spin" /> Cargando…
          </p>
        ) : (
          <div
            className={`space-y-6 ${
              activeTab === 'jugadores' || activeTab === 'jugadores-curso-verano'
                ? 'p-3 sm:p-4'
                : 'p-5 sm:p-6'
            }`}
          >
            {activeTab === 'sedes' && (
              <>
                {canGestionarSedes(user) && (
                  <form
                    onSubmit={handleCrearSede}
                    className="p-4 rounded-xl border border-gray-100 bg-gray-50/50 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
                  >
                    <label className="text-[9px] font-bold text-gray-400 uppercase sm:col-span-1">
                      Nombre
                      <input
                        required
                        value={sedeNombre}
                        onChange={(e) => setSedeNombre(e.target.value)}
                        className="w-full mt-1 py-2 px-3 border rounded-lg text-sm font-bold"
                      />
                    </label>
                    <label className="text-[9px] font-bold text-gray-400 uppercase sm:col-span-1">
                      Dirección
                      <input
                        value={sedeDireccion}
                        onChange={(e) => setSedeDireccion(e.target.value)}
                        className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={saving}
                      className="py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" /> Nueva sede
                    </button>
                  </form>
                )}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-black uppercase text-gray-500 tracking-wider">
                      Sedes registradas · {sedes.length}
                      {sedeBusqueda.trim() ? (
                        <span className="normal-case font-semibold text-gray-400">
                          {' '}
                          · {sedesFiltradas.length} resultado
                          {sedesFiltradas.length === 1 ? '' : 's'}
                        </span>
                      ) : null}
                    </p>
                    <div className="relative w-full sm:w-72">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                      <input
                        type="search"
                        value={sedeBusqueda}
                        onChange={(e) => setSedeBusqueda(e.target.value)}
                        placeholder="Buscar sede por nombre, dirección o ciudad…"
                        className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200"
                      />
                    </div>
                  </div>
                  {sedesFiltradas.length === 0 ? (
                    <p className="text-sm text-gray-400 py-6 text-center">
                      {sedes.length === 0 ? 'No hay sedes.' : 'Sin coincidencias para la búsqueda.'}
                    </p>
                  ) : (
                    <div className="rounded-xl border border-gray-100 overflow-hidden">
                      <div className="overflow-x-auto max-h-80">
                        <table className="w-full text-xs">
                          <thead className="bg-gray-100 sticky top-0">
                            <tr className="text-[9px] uppercase text-gray-500 tracking-wider">
                              <th className="px-3 py-2 text-left font-black">Nombre</th>
                              <th className="px-3 py-2 text-left font-black">Dirección</th>
                              <th className="px-3 py-2 text-left font-black">Ciudad</th>
                              <th className="px-3 py-2 text-left font-black">Estado</th>
                            </tr>
                          </thead>
                          <tbody>
                            {sedesFiltradas.map((s) => {
                              const isActivo = s.activo !== false;
                              const toggling = togglingSedeId === s.id;
                              return (
                                <tr
                                  key={s.id}
                                  className={`border-t border-gray-50 ${isActivo ? 'bg-white' : 'bg-gray-50/80 opacity-70'}`}
                                >
                                  <td className="px-3 py-2 font-bold text-gray-800">{s.nombre}</td>
                                  <td className="px-3 py-2 text-gray-700">{s.direccion || '—'}</td>
                                  <td className="px-3 py-2 text-gray-700">{s.ciudad || '—'}</td>
                                  <td className="px-3 py-2">
                                    <div className="flex items-center gap-2">
                                      {canGestionarSedes(user) ? (
                                        <button
                                          type="button"
                                          role="switch"
                                          aria-checked={isActivo}
                                          disabled={toggling || saving}
                                          onClick={() => void handleToggleSedeActivo(s)}
                                          title={isActivo ? 'Inactivar' : 'Activar'}
                                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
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
                                      ) : null}
                                      <span
                                        className={`text-[10px] font-semibold ${
                                          isActivo ? 'text-emerald-800' : 'text-gray-500'
                                        }`}
                                      >
                                        {leyendaActivoEstado(
                                          isActivo,
                                          s.fechaActivacion,
                                          s.fechaDesactivacion
                                        )}
                                        {!isActivo && s.bajaRegistro ? (
                                          <span className="block text-[9px] font-medium text-gray-500">
                                            {leyendaResponsableBaja(s.bajaRegistro)}
                                          </span>
                                        ) : null}
                                      </span>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {activeTab === 'grupos' && (
              <>
                {canGestionarGrupos(user) && (
                  <form
                    onSubmit={(e) => void handleCrearGrupo(e)}
                    className="p-4 rounded-xl border border-gray-100 bg-gray-50/50 flex flex-wrap gap-3 items-end"
                  >
                    {editGrupoId ? (
                      <p className="w-full text-[11px] font-bold text-indigo-700">
                        Editando grupo — modifica el nombre y guarda.
                      </p>
                    ) : null}
                    <label className="text-[9px] font-bold text-gray-400 uppercase flex-1 min-w-[200px]">
                      Nombre del grupo
                      <input
                        required
                        value={grupoNombre}
                        onChange={(e) => setGrupoNombre(e.target.value)}
                        className="w-full mt-1 py-2 px-3 border rounded-lg text-sm font-bold"
                        placeholder="Sub-12 Vespertino"
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={saving || !sedeFiltro}
                        className="py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
                      >
                        {editGrupoId ? (
                          <>
                            <Save className="w-4 h-4" /> Guardar cambios
                          </>
                        ) : (
                          <>
                            <Plus className="w-4 h-4" /> Nuevo grupo
                          </>
                        )}
                      </button>
                      {editGrupoId ? (
                        <button
                          type="button"
                          onClick={cancelEditGrupo}
                          disabled={saving}
                          className="py-2.5 px-4 border border-gray-200 rounded-xl text-xs font-bold text-gray-600 hover:bg-white cursor-pointer"
                        >
                          Cancelar
                        </button>
                      ) : null}
                    </div>
                  </form>
                )}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-black uppercase text-gray-500 tracking-wider">
                      Grupos en sede · {grupos.length}
                      {grupoBusqueda.trim() ? (
                        <span className="normal-case font-semibold text-gray-400">
                          {' '}
                          · {gruposFiltrados.length} resultado
                          {gruposFiltrados.length === 1 ? '' : 's'}
                        </span>
                      ) : null}
                    </p>
                    <div className="relative w-full sm:w-72">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                      <input
                        type="search"
                        value={grupoBusqueda}
                        onChange={(e) => setGrupoBusqueda(e.target.value)}
                        placeholder="Buscar grupo por nombre, estado o ID…"
                        className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200"
                      />
                    </div>
                  </div>
                  {gruposFiltrados.length === 0 ? (
                    <p className="text-sm text-gray-400 py-6 text-center">
                      {grupos.length === 0
                        ? 'No hay grupos en esta sede.'
                        : 'Sin coincidencias para la búsqueda.'}
                    </p>
                  ) : (
                    <div className="rounded-xl border border-gray-100 overflow-hidden">
                      <div className="overflow-x-auto max-h-80">
                        <table className="w-full text-xs">
                          <thead className="bg-gray-100 sticky top-0">
                            <tr className="text-[9px] uppercase text-gray-500 tracking-wider">
                              <th className="px-3 py-2 text-left font-black">Nombre</th>
                              <th className="px-3 py-2 text-left font-black">ID</th>
                              <th className="px-3 py-2 text-left font-black">Estado</th>
                              {canGestionarGrupos(user) && (
                                <th className="px-3 py-2 text-right font-black">Acciones</th>
                              )}
                            </tr>
                          </thead>
                          <tbody>
                            {gruposFiltrados.map((g) => {
                              const isActivo = g.activo !== false;
                              const toggling = togglingGrupoId === g.id;
                              return (
                                <tr
                                  key={g.id}
                                  className={`border-t border-gray-50 ${isActivo ? 'bg-white' : 'bg-gray-50/80 opacity-70'}`}
                                >
                                  <td className="px-3 py-2 font-bold text-gray-800">{g.nombre}</td>
                                  <td className="px-3 py-2 font-mono text-gray-600">{g.id}</td>
                                  <td className="px-3 py-2">
                                    <div className="flex items-center gap-2">
                                      {canGestionarGrupos(user) ? (
                                        <button
                                          type="button"
                                          role="switch"
                                          aria-checked={isActivo}
                                          disabled={toggling || saving}
                                          onClick={() => void handleToggleGrupoActivo(g)}
                                          title={isActivo ? 'Inactivar' : 'Activar'}
                                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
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
                                      ) : null}
                                      <span
                                        className={`text-[10px] font-semibold ${
                                          isActivo ? 'text-emerald-800' : 'text-gray-500'
                                        }`}
                                      >
                                        {leyendaActivoEstado(
                                          isActivo,
                                          g.fechaActivacion,
                                          g.fechaDesactivacion
                                        )}
                                        {!isActivo && g.bajaRegistro ? (
                                          <span className="block text-[9px] font-medium text-gray-500">
                                            {leyendaResponsableBaja(g.bajaRegistro)}
                                          </span>
                                        ) : null}
                                      </span>
                                    </div>
                                  </td>
                                  {canGestionarGrupos(user) && (
                                    <td className="px-3 py-2 text-right">
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          title="Editar grupo"
                                          disabled={saving}
                                          onClick={() => startEditGrupo(g)}
                                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-indigo-50 text-indigo-700 text-[10px] font-bold cursor-pointer disabled:opacity-40"
                                        >
                                          <Pencil className="w-3.5 h-3.5" /> Editar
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
                    </div>
                  )}
                </div>
              </>
            )}

            {activeTab === 'jugadores' && (
              <JugadoresCatalogoPanel
                grupos={grupos}
                sedeId={sedeFiltro}
                grupoId={grupoFiltro}
                onGrupoChange={setGrupoFiltro}
                canGestionar={canGestionarJugadores(user)}
                showMsg={showMsg}
                focusJugadorId={focusJugadorId}
                onFocusJugadorConsumed={() => setFocusJugadorId(null)}
                onVolverAPagos={
                  setView && fromPagosRef.current ? () => setView('pagos') : undefined
                }
                onAbrirEnPagos={setView ? () => setView('pagos') : undefined}
              />
            )}

            {activeTab === 'jugadores-curso-verano' && (
              <JugadoresCursoVeranoCatalogoPanel
                sedeId={sedeFiltro}
                grupos={filterGruposActivos(grupos)}
                puedeGestionar={canGestionarInscripcionesCursoVerano(user)}
                puedeAltaAcademia={
                  canGestionarInscripcionesCursoVerano(user) && canGestionarJugadores(user)
                }
                showMsg={showMsg}
                focusCursoId={focusCursoId}
                focusInscripcionId={focusInscripcionId}
                onFocusConsumed={() => {
                  setFocusCursoId(null);
                  setFocusInscripcionId(null);
                }}
                onVolverAPagos={
                  setView && fromPagosCvRef.current ? () => setView('pagos') : undefined
                }
              />
            )}

            {activeTab === 'torneos' && (
              <>
                {canCrearEditarTorneoCatalogo(user) && (
                  <form
                    onSubmit={handleGuardarTorneo}
                    className="p-4 rounded-xl border border-gray-100 bg-gray-50/50 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
                  >
                    {editTorneoId ? (
                      <p className="sm:col-span-2 lg:col-span-4 text-[11px] font-bold text-indigo-700">
                        Editando torneo — modifica los campos y guarda.
                      </p>
                    ) : null}
                    <label className="text-[9px] font-bold text-gray-400 uppercase sm:col-span-2">
                      Nombre del torneo
                      <input
                        required
                        value={torneoNombre}
                        onChange={(e) => setTorneoNombre(e.target.value)}
                        className="w-full mt-1 py-2 px-3 border rounded-lg text-sm font-bold"
                      />
                    </label>
                    <label className="text-[9px] font-bold text-gray-400 uppercase">
                      Modalidad
                      <select
                        value={torneoTipoPago}
                        onChange={(e) =>
                          setTorneoTipoPago(e.target.value as 'TORNEO_COMPLETO' | 'SEMANAL')
                        }
                        className="w-full mt-1 py-2 px-3 border rounded-lg text-xs font-bold bg-white cursor-pointer"
                      >
                        <option value="TORNEO_COMPLETO">Inscripción completa</option>
                        <option value="SEMANAL">Por partido</option>
                      </select>
                    </label>
                    <label className="text-[9px] font-bold text-gray-400 uppercase">
                      {torneoTipoPago === 'SEMANAL' ? 'Monto inscripción ($)' : 'Monto ($)'}
                      <input
                        required
                        type="number"
                        min={0}
                        step="0.01"
                        value={Number.isFinite(torneoMontoInsc) ? torneoMontoInsc : ''}
                        onChange={(e) => setTorneoMontoInsc(Number(e.target.value))}
                        className="w-full mt-1 py-2 px-3 border rounded-lg text-sm font-black"
                      />
                    </label>
                    {torneoTipoPago === 'SEMANAL' && (
                      <label className="text-[9px] font-bold text-gray-400 uppercase">
                        Monto por partido ($)
                        <input
                          required
                          type="number"
                          min={1}
                          value={torneoMontoPartido}
                          onChange={(e) => setTorneoMontoPartido(Number(e.target.value))}
                          className="w-full mt-1 py-2 px-3 border rounded-lg text-sm font-black"
                        />
                      </label>
                    )}
                    <label className="text-[9px] font-bold text-gray-400 uppercase">
                      Fecha inicio
                      <input
                        type="date"
                        value={torneoFechaInicio}
                        onChange={(e) => setTorneoFechaInicio(e.target.value)}
                        className="w-full mt-1 py-2 px-3 border rounded-lg text-sm font-bold"
                      />
                    </label>
                    <label className="text-[9px] font-bold text-gray-400 uppercase">
                      Fecha fin
                      <input
                        type="date"
                        value={torneoFechaFin}
                        onChange={(e) => setTorneoFechaFin(e.target.value)}
                        className="w-full mt-1 py-2 px-3 border rounded-lg text-sm font-bold"
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={saving}
                        className="py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {editTorneoId ? (
                          <>
                            <Save className="w-4 h-4" /> Guardar cambios
                          </>
                        ) : (
                          <>
                            <Plus className="w-4 h-4" /> Crear torneo
                          </>
                        )}
                      </button>
                      {editTorneoId ? (
                        <button
                          type="button"
                          onClick={resetFormTorneo}
                          disabled={saving}
                          className="py-2.5 px-4 border border-gray-200 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-50 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      ) : null}
                    </div>
                  </form>
                )}
                <div className="space-y-2">
                  <p className="text-xs font-black uppercase text-gray-500 tracking-wider">
                    Torneos · {torneos.length}
                  </p>
                  {torneos.length === 0 ? (
                    <p className="text-sm text-gray-400 py-6 text-center">
                      No hay torneos registrados.
                    </p>
                  ) : (
                    <ul className="rounded-xl border border-gray-100 divide-y divide-gray-50 overflow-hidden bg-white">
                      {torneos.map((t) => (
                        <li
                          key={t.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-gray-900 truncate">{t.nombre}</p>
                            <p className="text-[10px] text-gray-500">
                              {t.tipoPago === 'SEMANAL'
                                ? `Por partido · $${t.montoInscripcion} + $${t.montoPartido ?? 0}/juego`
                                : `Completo · $${t.montoInscripcion}`}
                              {' · '}
                              {t.sedeNombre || t.sedeId || '—'}
                              {t.activo === false ? ' · Inactivo' : ''}
                              {t.activo === false && t.bajaRegistro
                                ? ` · ${leyendaResponsableBaja(t.bajaRegistro)}`
                                : ''}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {canCrearEditarTorneoCatalogo(user) ? (
                              <button
                                type="button"
                                role="switch"
                                aria-checked={t.activo !== false}
                                disabled={saving}
                                title={t.activo === false ? 'Activar torneo' : 'Desactivar torneo'}
                                onClick={() => void handleToggleTorneoActivo(t)}
                                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                                  t.activo === false ? 'bg-gray-300' : 'bg-betis-green'
                                }`}
                              >
                                <span
                                  className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                                    t.activo === false ? 'translate-x-0.5' : 'translate-x-4'
                                  }`}
                                />
                              </button>
                            ) : null}
                            {canCrearEditarTorneoCatalogo(user) ? (
                              <button
                                type="button"
                                onClick={() => startEditTorneo(t)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-100 bg-indigo-50/50 text-indigo-700 text-[10px] font-bold hover:bg-indigo-100 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" /> Editar
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => {
                                setEquiposTorneoInicial(t.id);
                                setActiveTab('equipos');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-100 bg-indigo-50/50 text-indigo-700 text-[10px] font-bold hover:bg-indigo-100 cursor-pointer"
                            >
                              <Shield className="w-3 h-3" /> Equipos
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}

            {activeTab === 'equipos' && (
              <EquiposCatalogoPanel
                sedeId={sedeFiltro}
                torneos={torneos}
                torneoIdInicial={equiposTorneoInicial}
                canGestionar={canGestionarTorneos(user)}
                showMsg={showMsg}
              />
            )}

            {activeTab === 'claves' && (
              <>
                {(canGestionarClavesIngreso(user) || canGestionarClavesEgreso(user)) && (
                  <form
                    onSubmit={handleCrearClave}
                    className="p-4 rounded-xl border border-gray-100 bg-gray-50/50 space-y-3"
                  >
                    <div className="flex gap-2">
                      {canGestionarClavesIngreso(user) && (
                        <button
                          type="button"
                          onClick={() => {
                            setClaveTipo('ingreso');
                            setClaveCategoria(categoriasIngreso[0] ?? '');
                          }}
                          className={`px-3 py-1.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                            claveTipo === 'ingreso'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white border border-gray-200'
                          }`}
                        >
                          Ingreso
                        </button>
                      )}
                      {canGestionarClavesEgreso(user) && (
                        <button
                          type="button"
                          onClick={() => {
                            setClaveTipo('egreso');
                            setClaveCategoria(categoriasEgreso[0] ?? '');
                          }}
                          className={`px-3 py-1.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                            claveTipo === 'egreso'
                              ? 'bg-rose-600 text-white'
                              : 'bg-white border border-gray-200'
                          }`}
                        >
                          Egreso
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                      <label className="text-[9px] font-bold text-gray-400 uppercase">
                        Clave (2–10 caracteres)
                        <input
                          required
                          maxLength={10}
                          value={claveCodigo}
                          onChange={(e) => setClaveCodigo(e.target.value.toUpperCase())}
                          className="w-full mt-1 py-2 px-3 border rounded-lg text-sm font-mono font-bold"
                          placeholder="ACA"
                        />
                      </label>
                      {claveTipo === 'ingreso' ? (
                        <label className="text-[9px] font-bold text-gray-400 uppercase">
                          Clasificación
                          <select
                            required
                            value={claveClasificacionId}
                            onChange={(e) => setClaveClasificacionId(e.target.value)}
                            className="w-full mt-1 py-2 px-3 border rounded-lg text-[10px] font-bold bg-white cursor-pointer"
                          >
                            <option value="">Selecciona…</option>
                            {clasificaciones.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.nombre}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : (
                        <label className="text-[9px] font-bold text-gray-400 uppercase">
                          Categoría
                          <select
                            required
                            value={claveCategoria}
                            onChange={(e) => setClaveCategoria(e.target.value)}
                            className="w-full mt-1 py-2 px-3 border rounded-lg text-[10px] font-bold bg-white cursor-pointer"
                          >
                            {categoriasEgreso.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      <label className="text-[9px] font-bold text-gray-400 uppercase sm:col-span-2">
                        Descripción
                        <input
                          required
                          value={claveDescripcion}
                          onChange={(e) => setClaveDescripcion(e.target.value)}
                          className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
                        />
                      </label>
                      {claveTipo === 'ingreso' ? (
                        <label className="text-[9px] font-bold text-gray-400 uppercase">
                          Ámbito (cobro)
                          <select
                            value={claveAmbito}
                            onChange={(e) =>
                              setClaveAmbito(e.target.value as 'ACADEMIA' | 'TORNEO' | 'AMBOS')
                            }
                            className="w-full mt-1 py-2 px-3 border rounded-lg text-[10px] font-bold bg-white cursor-pointer"
                          >
                            <option value="ACADEMIA">Academia</option>
                            <option value="TORNEO">Torneo</option>
                            <option value="AMBOS">Ambos</option>
                          </select>
                        </label>
                      ) : null}
                      <button
                        type="submit"
                        disabled={saving}
                        className="py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" /> Crear clave
                      </button>
                    </div>
                  </form>
                )}
                <CatalogTable
                  title={`Claves de ingreso · ${clavesIngreso.length}`}
                  headers={['Clave', 'Descripción', 'Clasificación', 'Ámbito']}
                  rows={clavesIngreso.map((c) => [
                    c.clave,
                    c.activo === false && c.bajaRegistro
                      ? `${c.descripcion} · ${leyendaResponsableBaja(c.bajaRegistro)}`
                      : c.descripcion,
                    c.clasificacionNombre || '—',
                    c.ambito || 'AMBOS',
                  ])}
                  empty="Sin claves de ingreso."
                />
                <CatalogTable
                  title={`Claves de egreso · ${clavesEgreso.length}`}
                  headers={['Clave', 'Descripción', 'Categoría']}
                  rows={clavesEgreso.map((c) => [
                    c.clave,
                    c.activo === false && c.bajaRegistro
                      ? `${c.descripcion} · ${leyendaResponsableBaja(c.bajaRegistro)}`
                      : c.descripcion,
                    c.categoria || '—',
                  ])}
                  empty="Sin claves de egreso."
                />
              </>
            )}

            {activeTab === 'descuentos' && (
              <>
                <p className="text-xs text-gray-500 leading-relaxed max-w-2xl">
                  Catálogo completo de descuentos de academia y de torneo. Da de alta nuevos tipos de
                  descuento con los formularios. Los valores por sede se muestran al seleccionar una
                  sede; para editarlos usa <strong>Montos → Descuentos</strong> y{' '}
                  <strong>Montos → Desc. torneos</strong>.
                </p>
                {canConfigurarDescuentos(user) && setView && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setView('montos-ingreso')}
                      className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black cursor-pointer"
                    >
                      Configurar montos — academia
                    </button>
                    <button
                      type="button"
                      onClick={() => setView('montos-ingreso')}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black cursor-pointer"
                    >
                      Configurar montos — torneos
                    </button>
                  </div>
                )}
                {canConfigurarDescuentos(user) && (
                  <div className="grid gap-4 md:grid-cols-2">
                    <form
                      onSubmit={handleCrearTipoDescuento}
                      className="rounded-2xl border border-amber-100 bg-amber-50/50 p-4 space-y-3"
                    >
                      <h3 className="text-xs font-black text-amber-800 uppercase tracking-wide">
                        Nuevo tipo de descuento — academia
                      </h3>
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={descTipoCodigo}
                          onChange={(e) => setDescTipoCodigo(e.target.value.toUpperCase())}
                          placeholder="Código (ej. HERMANO)"
                          maxLength={10}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                        <input
                          type="text"
                          value={descTipoDescripcion}
                          onChange={(e) => setDescTipoDescripcion(e.target.value)}
                          placeholder="Descripción"
                          maxLength={255}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl text-xs font-black cursor-pointer"
                      >
                        Agregar tipo de descuento
                      </button>
                    </form>
                    <form
                      onSubmit={handleCrearClaveDescuentoTorneo}
                      className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 space-y-3"
                    >
                      <h3 className="text-xs font-black text-indigo-800 uppercase tracking-wide">
                        Nuevo tipo de descuento — torneos
                      </h3>
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={descClaveCodigo}
                          onChange={(e) => setDescClaveCodigo(e.target.value.toUpperCase())}
                          placeholder="Clave (ej. BECA)"
                          maxLength={10}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        />
                        <input
                          type="text"
                          value={descClaveDescripcion}
                          onChange={(e) => setDescClaveDescripcion(e.target.value)}
                          placeholder="Descripción"
                          maxLength={255}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        />
                        <select
                          value={descClaveCategoria}
                          onChange={(e) => setDescClaveCategoria(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        >
                          {CATEGORIAS_DESCUENTO_TORNEO.map((cat) => (
                            <option key={cat.value} value={cat.value}>
                              {cat.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-black cursor-pointer"
                      >
                        Agregar tipo de descuento
                      </button>
                    </form>
                  </div>
                )}
                <DescuentosEditableList
                  title={`Descuentos de academia · ${tiposDescuento.length} tipo(s)`}
                  codigoLabel="Código"
                  acento="amber"
                  editable={puedeConfigurarDescuentos}
                  guardando={saving}
                  items={tiposDescuento.map((t) => ({
                    id: t.id,
                    codigo: t.codigo,
                    descripcion: t.descripcion,
                    activo: t.activo,
                    bajaRegistro: t.bajaRegistro,
                  }))}
                  onGuardar={handleActualizarTipoDescuento}
                  onToggleActivo={handleToggleTipoDescuento}
                  empty="No hay tipos de descuento de academia."
                />
                <DescuentosEditableList
                  title={`Descuentos de torneo (claves de ingreso) · ${clavesDescuentoTorneo.length} clave(s)`}
                  codigoLabel="Clave"
                  acento="indigo"
                  editable={puedeConfigurarDescuentos}
                  guardando={saving}
                  items={clavesDescuentoTorneo.map((c) => ({
                    id: c.id,
                    codigo: c.clave,
                    descripcion: c.descripcion,
                    bajaRegistro: c.bajaRegistro,
                    activo: c.activo,
                  }))}
                  onGuardar={handleActualizarClaveDescuentoTorneo}
                  onToggleActivo={handleToggleClaveDescuentoTorneo}
                  empty="No hay claves de descuento de torneo."
                />
                {sedeFiltro ? (
                  <>
                    <CatalogTable
                      title={`Montos academia por sede · ${filasMontosAcademia.length}`}
                      headers={['Código', 'Descripción', 'Estado', 'Modo', 'Valor']}
                      rows={filasMontosAcademia}
                      empty="No hay descuentos de academia configurados en esta sede."
                    />
                    <CatalogTable
                      title={`Montos torneo por sede · ${filasMontosTorneo.length}`}
                      headers={['Clave', 'Descripción', 'Estado', 'Modo', 'Valor']}
                      rows={filasMontosTorneo}
                      empty="No hay descuentos de torneo configurados en esta sede."
                    />
                  </>
                ) : (
                  <p className="text-xs text-gray-400 italic">
                    Selecciona una sede para ver los montos configurados de academia y torneo.
                  </p>
                )}
              </>
            )}

            {activeTab === 'horarios' && canVerHorariosEntrenamiento(user) && (
              <HorariosEntrenamientoPanel
                sedes={sedes}
                grupos={grupos}
                sedeId={sedeFiltro}
                puedeGestionar={canGestionarHorariosEntrenamiento(user)}
                showMsg={showMsg}
              />
            )}

            {activeTab === 'cursos-verano' && (
              <CursosVeranoCatalogoPanel
                sedeId={sedeFiltro}
                puedeCrear={canCrearCursoVerano(user)}
                puedeEditar={canEditarCursoVerano(user)}
                showMsg={showMsg}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface DescuentoEditableItem {
  id: string;
  codigo: string;
  descripcion: string;
  activo?: boolean;
  bajaRegistro?: import('../../types').RegistroBajaCatalogo | null;
}

function DescuentosEditableList({
  title,
  codigoLabel,
  acento,
  editable,
  guardando,
  items,
  onGuardar,
  onToggleActivo,
  empty,
}: {
  title: string;
  codigoLabel: string;
  acento: 'amber' | 'indigo';
  editable: boolean;
  guardando: boolean;
  items: DescuentoEditableItem[];
  onGuardar: (id: string, codigo: string, descripcion: string) => void;
  onToggleActivo: (id: string, activo: boolean) => void;
  empty: string;
}) {
  const [editId, setEditId] = useState('');
  const [codigo, setCodigo] = useState('');
  const [descripcion, setDescripcion] = useState('');

  const ring = acento === 'amber' ? 'focus:ring-amber-400' : 'focus:ring-indigo-400';
  const btnGuardar =
    acento === 'amber'
      ? 'bg-amber-600 hover:bg-amber-700'
      : 'bg-indigo-600 hover:bg-indigo-700';

  const iniciar = (it: DescuentoEditableItem) => {
    setEditId(it.id);
    setCodigo(it.codigo);
    setDescripcion(it.descripcion);
  };
  const cancelar = () => {
    setEditId('');
    setCodigo('');
    setDescripcion('');
  };
  const guardar = (id: string) => {
    onGuardar(id, codigo, descripcion);
    cancelar();
  };

  return (
    <div className="space-y-2">
      <p className="text-xs font-black uppercase text-gray-500 tracking-wider">{title}</p>
      {items.length === 0 ? (
        <p className="text-sm text-gray-400 py-6 text-center">{empty}</p>
      ) : (
        <div className="rounded-xl border border-gray-100 overflow-hidden">
          <div className="overflow-x-auto max-h-72">
            <table className="w-full text-xs">
              <thead className="bg-gray-100 sticky top-0">
                <tr className="text-[9px] uppercase text-gray-500 tracking-wider">
                  <th className="px-3 py-2 text-left font-black">{codigoLabel}</th>
                  <th className="px-3 py-2 text-left font-black">Descripción</th>
                  <th className="px-3 py-2 text-left font-black">Estado</th>
                  {editable && <th className="px-3 py-2 text-right font-black">Acciones</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((it) => {
                  const enEdicion = editId === it.id;
                  return (
                    <tr key={it.id} className="border-t border-gray-50 bg-white">
                      {enEdicion ? (
                        <>
                          <td className="px-3 py-2">
                            <input
                              value={codigo}
                              onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                              maxLength={10}
                              className={`w-24 px-2 py-1 rounded-lg border border-gray-200 text-xs font-mono focus:outline-none focus:ring-2 ${ring}`}
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              value={descripcion}
                              onChange={(e) => setDescripcion(e.target.value)}
                              maxLength={255}
                              className={`w-full px-2 py-1 rounded-lg border border-gray-200 text-xs focus:outline-none focus:ring-2 ${ring}`}
                            />
                          </td>
                          <td className="px-3 py-2 text-gray-400">—</td>
                          <td className="px-3 py-2">
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={guardando}
                                onClick={() => guardar(it.id)}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-black text-white cursor-pointer disabled:opacity-50 ${btnGuardar}`}
                              >
                                Guardar
                              </button>
                              <button
                                type="button"
                                onClick={cancelar}
                                className="px-2.5 py-1 rounded-lg text-[10px] font-black bg-gray-100 text-gray-600 cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-3 py-2 font-mono font-bold text-gray-800">{it.codigo}</td>
                          <td className="px-3 py-2 text-gray-800">{it.descripcion}</td>
                          <td className="px-3 py-2">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-black ${
                                it.activo === false
                                  ? 'bg-gray-100 text-gray-500'
                                  : 'bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              {it.activo === false ? 'Inactivo' : 'Activo'}
                            </span>
                            {it.activo === false && it.bajaRegistro ? (
                              <p className="text-[9px] text-gray-500 mt-1">
                                {leyendaResponsableBaja(it.bajaRegistro)}
                              </p>
                            ) : null}
                          </td>
                          {editable && (
                            <td className="px-3 py-2">
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => iniciar(it)}
                                  className="px-2.5 py-1 rounded-lg text-[10px] font-black bg-gray-100 text-gray-700 hover:bg-gray-200 cursor-pointer inline-flex items-center gap-1"
                                >
                                  <Pencil className="w-3 h-3" /> Editar
                                </button>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={it.activo !== false}
                                  disabled={guardando}
                                  title={it.activo === false ? 'Activar' : 'Desactivar'}
                                  onClick={() => onToggleActivo(it.id, it.activo === false)}
                                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                                    it.activo === false ? 'bg-gray-300' : 'bg-betis-green'
                                  }`}
                                >
                                  <span
                                    className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                                      it.activo === false ? 'translate-x-0.5' : 'translate-x-4'
                                    }`}
                                  />
                                </button>
                              </div>
                            </td>
                          )}
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function normalizarBusqueda(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function CatalogTable({
  title,
  headers,
  rows,
  empty,
  searchable = false,
  searchPlaceholder = 'Buscar…',
}: {
  title: string;
  headers: string[];
  rows: string[][];
  empty: string;
  searchable?: boolean;
  searchPlaceholder?: string;
}) {
  const [q, setQ] = useState('');
  const filtered = useMemo(() => {
    const needle = normalizarBusqueda(q);
    if (!needle) return rows;
    return rows.filter((row) =>
      row.some((cell) => normalizarBusqueda(String(cell ?? '')).includes(needle))
    );
  }, [rows, q]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-black uppercase text-gray-500 tracking-wider">
          {title}
          {searchable && q.trim() ? (
            <span className="normal-case font-semibold text-gray-400">
              {' '}
              · {filtered.length} resultado{filtered.length === 1 ? '' : 's'}
            </span>
          ) : null}
        </p>
        {searchable && (
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>
        )}
      </div>
      {filtered.length === 0 ? (
        <p className="text-sm text-gray-400 py-6 text-center">
          {rows.length === 0 ? empty : 'Sin coincidencias para la búsqueda.'}
        </p>
      ) : (
        <div className="rounded-xl border border-gray-100 overflow-hidden">
          <div className="overflow-x-auto max-h-64">
            <table className="w-full text-xs">
              <thead className="bg-gray-100 sticky top-0">
                <tr className="text-[9px] uppercase text-gray-500 tracking-wider">
                  {headers.map((h) => (
                    <th key={h} className="px-3 py-2 text-left font-black">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((row, i) => (
                  <tr key={i} className="border-t border-gray-50 bg-white">
                    {row.map((cell, j) => (
                      <td
                        key={j}
                        className={`px-3 py-2 text-gray-800 ${j === 0 ? 'font-mono font-bold' : ''}`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
