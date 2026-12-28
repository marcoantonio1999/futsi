/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo, useCallback, type FormEvent, type ReactNode } from 'react';
import { User, SeccionContable, RegistroFinanciero, MetodoPago } from '../types';
import { ApiService } from '../api';
import {
  SECCIONES_CONTABLES,
  METODOS_PAGO,
  CLAVES_EGRESO,
  CLAVES_EGRESO_CORPORATIVO,
  camposDesdePreset,
  calcularTotalRegistros,
  formatDia,
  formatMonto,
  getLocalTodayISO,
  registroCoincidePresets,
  registroPerteneceOrigenEgreso,
  esEgresoNominaCoaches,
  esEgresoNominaAdmin,
  CONCEPTO_NOMINA_COACH,
  conceptoNominaCoach,
  conceptoNominaAdmin,
  entrenadorIdDesdePresetNomina,
  adminIdDesdePresetNomina,
  type ConceptoPreset,
} from '../constants/pagos';
import { fusionarConceptosConNominaCatalogo } from '../utils/conceptosNominaCatalogo';
import type { NominaCoachMonto } from '../api/nominaCoachesMontosMappers';
import type { NominaAdminMonto } from '../api/nominaAdminMontosMappers';
import { useConceptosEgresoModulo } from '../hooks/useConceptosEgresoModulo';
import {
  useClavesIngresoModulo,
  useConceptosIngresoModulo,
  useMontosClaveIngresoSede,
} from '../hooks/useConceptosIngresoModulo';
import { consolidarFilasPorNotaUnificada } from '../utils/historialPagosDisplay';
import {
  getRegistroFieldErrors,
  registroFinancieroSchema,
  RegistroFinancieroFormValues,
} from '../schemas/registroFinancieroSchema';
import {
  Save,
  RotateCcw,
  Calendar,
  DollarSign,
  Tag,
  Hash,
  UserRound,
  FileText,
  Shield,
  CreditCard,
  GitCompareArrows,
  Users,
  Sparkles,
  ChevronDown,
} from 'lucide-react';
import {
  leerHabitoEgresoSede,
  habitoEgresoConfiable,
  guardarHabitoEgresoSede,
  type HabitoEgresoSede,
} from '../utils/habitoEgresoSede';
import { labelMetodoPago } from '../utils/historialPagosDisplay';
import HistorialPagosTabla, { type FilaHistorialPago } from './HistorialPagosTabla';
import CancelarPagoModal, { type CancelarPagoTarget } from './CancelarPagoModal';
import BuscarNotaPagoPorFolio from './BuscarNotaPagoPorFolio';
import NotasPagoInscritoPanel from './NotasPagoInscritoPanel';
import CobroMultipleLineas, { type SugerenciaLineaCobro } from './CobroMultipleLineas';
import type { NotaPago, OrigenNotaPago } from '../api/notasPagoMappers';
import type { UsuarioCoach } from '../api/usuariosCoachesMappers';
import {
  totalLineasCobro,
  enlazarNotaUnificadaEnHistorial,
  analizarLineasCobroMultiple,
  resumenEstadosCobroMultiple,
  type LineaCobroMultiple,
} from '../utils/cobroMultiple';
import {
  compilarOpcionesServicioArbitraje,
  conceptoServicioArbitraje,
  detalleServicioArbitraje,
} from '../utils/servicioArbitraje';
import {
  detalleSemanaNomina,
  etiquetaSemana,
  opcionesSemanasCercanas,
  semanaActualISO,
} from '../utils/semanaISO';

interface RegistroContablePanelProps {
  user: User;
  sedeId: string;
  secciones: SeccionContable[];
  tarifaReferencia?: number;
  onRegistroGuardado?: () => void;
  /** Si false, no muestra tablas por sección (p. ej. libro unificado abajo). */
  mostrarTablasSeccion?: boolean;
  /** Listado corporativo sin filtrar por sede (vista global admin). */
  listarSinFiltroSede?: boolean;
  /** Oculta tarjetas de utilidad operativa (zona Corporativo). */
  mostrarResumenOperativo?: boolean;
  /** Oculta barra superior (resumen + selector de mes). */
  mostrarBarraSuperior?: boolean;
  /** Historial de movimientos fijo bajo el formulario. */
  historialColapsable?: boolean;
  /** Si false, solo muestra resumen + tablas (historial comparativo caja). */
  mostrarFormulario?: boolean;
  /** Recargar listados al cambiar (p. ej. tras registrar en otra pestaña). */
  refreshKey?: number;
  /** Limita los conceptos del formulario (p. ej. egresos academia vs torneo). */
  conceptoPresetIds?: readonly string[];
  /** Lista completa de conceptos (incluye claves nuevas del catálogo API). */
  conceptosOverride?: ConceptoPreset[];
  /** Texto prefijado en notas al registrar (contexto torneo/equipo). */
  notasPrefijo?: string;
  /** Origen de la nota de egreso (fallback local al unificar). */
  origenNota?: OrigenNotaPago;
  /** Tras registrar un egreso (gasto), notifica al flujo stepper padre. */
  onEgresoRegistrado?: (result: EgresoRegistradoResult) => void;
  /** Layout dedicado para egresos academia / torneos. */
  varianteFormularioEgreso?: 'modulo' | 'legacy';
  acentoEgreso?: 'academia' | 'torneo';
  /**
   * Lista de notas de egreso bajo el formulario.
   * Por defecto solo en secciones de gasto (no en nómina/ingresos embebidos en Pagos).
   */
  mostrarSeccionNotas?: boolean;
  /** Cajero: autocompleta hábito de egreso y prioriza registro rápido. */
  modoEgresoRapido?: boolean;
}

export type EgresoRegistradoResult = {
  montoTotal: number;
  conceptoResumen: string;
  lineas: { concepto: string; monto: number }[];
  notasEmitidas: NotaPago[];
  notaUnificada?: NotaPago | null;
};

function emptyForm(
  sedeId: string,
  seccion: SeccionContable,
  responsableDefault: string
): RegistroFinancieroFormValues {
  const config = SECCIONES_CONTABLES[seccion];
  const primerPreset = config.conceptos[0];
  return {
    sedeId,
    seccion,
    fecha: getLocalTodayISO(),
    clave: primerPreset?.clave || '',
    nombre: '',
    concepto: primerPreset?.label || '',
    conceptoPresetId: primerPreset?.id || '',
    monto: 0,
    recibo: '',
    responsable: responsableDefault,
    metodoPago: 'EFECTIVO',
    notas: '',
  };
}

export default function RegistroContablePanel({
  user,
  sedeId,
  secciones,
  tarifaReferencia = 2000,
  onRegistroGuardado,
  mostrarTablasSeccion = true,
  listarSinFiltroSede = false,
  mostrarResumenOperativo = true,
  mostrarBarraSuperior = true,
  historialColapsable = false,
  mostrarFormulario = true,
  refreshKey = 0,
  conceptoPresetIds,
  conceptosOverride,
  notasPrefijo,
  origenNota = 'ACADEMIA',
  onEgresoRegistrado,
  varianteFormularioEgreso = 'legacy',
  acentoEgreso = 'academia',
  mostrarSeccionNotas,
  modoEgresoRapido = false,
}: RegistroContablePanelProps) {
  const seccionActiva = secciones[0];
  const mostrarNotasEgreso =
    mostrarSeccionNotas ??
    secciones.some((s) => s === 'gasto' || s === 'gasto_corporativo');
  const [seccionForm, setSeccionForm] = useState<SeccionContable>(seccionActiva);
  const [registros, setRegistros] = useState<RegistroFinanciero[]>([]);
  const [form, setForm] = useState<RegistroFinancieroFormValues>(() =>
    emptyForm(sedeId, seccionActiva, user.nombre)
  );
  const [habitoEgreso, setHabitoEgreso] = useState<HabitoEgresoSede | null>(null);
  const [detalleEgresoAbierto, setDetalleEgresoAbierto] = useState(!modoEgresoRapido);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof RegistroFinancieroFormValues, string>>
  >({});
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [mesFiltro, setMesFiltro] = useState(() => getLocalTodayISO().slice(0, 7));
  const [cancelarTarget, setCancelarTarget] = useState<CancelarPagoTarget | null>(null);
  const config = SECCIONES_CONTABLES[seccionForm];
  const [coaches, setCoaches] = useState<UsuarioCoach[]>([]);
  const [coachId, setCoachId] = useState('');
  const [adminCatalogoId, setAdminCatalogoId] = useState('');
  const [semanaNomina, setSemanaNomina] = useState(semanaActualISO);
  const [loadingCoaches, setLoadingCoaches] = useState(false);
  const [conceptosArbitrajeHistorial, setConceptosArbitrajeHistorial] = useState<string[]>([]);
  const [conceptosArbitrajeExtra, setConceptosArbitrajeExtra] = useState<string[]>([]);
  const [cargandoArbitraje, setCargandoArbitraje] = useState(false);
  const [arbitrajeNuevo, setArbitrajeNuevo] = useState(false);
  const [detalleArbitrajeNuevo, setDetalleArbitrajeNuevo] = useState('');
  const [montosNominaPorCoach, setMontosNominaPorCoach] = useState<Record<string, number>>({});
  const [catalogoNominaCoaches, setCatalogoNominaCoaches] = useState<NominaCoachMonto[]>([]);
  const [catalogoNominaAdmin, setCatalogoNominaAdmin] = useState<NominaAdminMonto[]>([]);
  const [egresoMultiple, setEgresoMultiple] = useState(false);
  const [lineasEgreso, setLineasEgreso] = useState<LineaCobroMultiple[]>([]);
  const [notasRefreshKey, setNotasRefreshKey] = useState(0);

  const conceptosDinamicos = useConceptosEgresoModulo(
    seccionForm === 'gasto' && conceptoPresetIds?.length ? conceptoPresetIds : null
  );
  const clavesIngresoDinamicas = useClavesIngresoModulo();
  const { tarifaMensualAca } = useMontosClaveIngresoSede(sedeId);
  const tarifaIngresoEfectiva = tarifaMensualAca ?? tarifaReferencia;
  const conceptosIngresoDinamicos = useConceptosIngresoModulo(
    seccionForm === 'nomina' || seccionForm === 'aportacion' ? config.conceptos : null
  );

  const conceptosVisibles = useMemo(() => {
    let base: ConceptoPreset[];
    if (conceptosOverride?.length) base = conceptosOverride;
    else if (conceptosDinamicos?.length) base = conceptosDinamicos;
    else if (conceptosIngresoDinamicos?.length) base = conceptosIngresoDinamicos;
    else if (!conceptoPresetIds?.length) base = config.conceptos;
    else {
      const permitidos = new Set(conceptoPresetIds);
      base = config.conceptos.filter((c) => permitidos.has(c.id));
    }
    if (seccionForm !== 'gasto') return base;
    return fusionarConceptosConNominaCatalogo(base, catalogoNominaCoaches, catalogoNominaAdmin);
  }, [
    conceptosOverride,
    conceptosDinamicos,
    conceptosIngresoDinamicos,
    config.conceptos,
    conceptoPresetIds,
    seccionForm,
    catalogoNominaCoaches,
    catalogoNominaAdmin,
  ]);

  /** Academia / torneo (gasto operativo). Corporativo no emite nota unificable. */
  const permiteEgresoMultiple = seccionForm === 'gasto';
  const egresoMultipleActivo = egresoMultiple && permiteEgresoMultiple;
  const layoutModulo = varianteFormularioEgreso === 'modulo' && seccionForm === 'gasto';
  const chipActivoCls =
    acentoEgreso === 'torneo'
      ? 'bg-amber-100 text-amber-900 border-amber-300'
      : 'bg-red-100 text-red-800 border-red-300';
  const btnSubmitCls =
    acentoEgreso === 'torneo'
      ? 'bg-amber-600 hover:bg-amber-700'
      : layoutModulo
        ? 'bg-red-600 hover:bg-red-700'
        : 'bg-betis-green hover:bg-emerald-600';
  const fieldGridCls = layoutModulo
    ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4'
    : historialColapsable
      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'
      : 'grid grid-cols-2 gap-3';
  const spanConcepto = layoutModulo
    ? 'col-span-2 sm:col-span-2 md:col-span-2 lg:col-span-3'
    : historialColapsable
      ? 'sm:col-span-2 lg:col-span-2'
      : 'col-span-2';
  const spanResponsable = layoutModulo
    ? 'col-span-2 sm:col-span-2 md:col-span-2'
    : spanConcepto;
  const spanMetodoPago = layoutModulo
    ? 'col-span-full'
    : historialColapsable
      ? 'sm:col-span-2 lg:col-span-3'
      : 'col-span-2';
  const spanNotas = spanMetodoPago;
  const conceptosGridCls = layoutModulo
    ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8 gap-2'
    : '';
  const inputModuloCls =
    'w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-offset-0 focus:ring-red-200';

  const esServicioArbitraje =
    acentoEgreso === 'torneo' &&
    !egresoMultipleActivo &&
    (form.clave === 'ARB' || form.conceptoPresetId === 'arb-egr');
  const esNominaCoaches =
    !egresoMultipleActivo && esEgresoNominaCoaches(form.clave, form.conceptoPresetId);
  const esNominaAdmin =
    !egresoMultipleActivo && esEgresoNominaAdmin(form.clave, form.conceptoPresetId);
  const coachPersonalId = entrenadorIdDesdePresetNomina(form.conceptoPresetId);
  const adminPersonalId = adminIdDesdePresetNomina(form.conceptoPresetId);
  const mostrarCampoNombre =
    !egresoMultipleActivo &&
    (config.campos.nombre || esNominaCoaches) &&
    !esNominaAdmin;
  const tieneLineasNominaCoaches =
    egresoMultipleActivo &&
    lineasEgreso.some(
      (l) =>
        Boolean(l.meta?.requiereCoach) ||
        esEgresoNominaCoaches(l.meta?.clave, l.meta?.presetId)
    );
  const mostrarSemanaNomina = esNominaCoaches || tieneLineasNominaCoaches;
  const opcionesSemanaNomina = useMemo(() => opcionesSemanasCercanas(semanaActualISO()), []);

  const totalLineasEgreso = totalLineasCobro(lineasEgreso);

  const sugerenciasEgresoMultiple = useMemo((): SugerenciaLineaCobro[] => {
    return conceptosVisibles.map((p) => {
      const esCoa = esEgresoNominaCoaches(p.clave, p.id);
      const monto = p.montoSugerido ?? 0;
      return {
        id: p.id,
        label: p.clave ? `${p.clave} ${p.label}` : p.label,
        monto,
        meta: {
          clave: p.clave || undefined,
          presetId: p.id,
          requiereCoach: esCoa || undefined,
          montoEsperado: monto > 0 ? monto : undefined,
        },
      };
    });
  }, [conceptosVisibles]);

  const registrosVisibles = useMemo(() => {
    let list = registros;
    if (conceptoPresetIds?.length) {
      list = list.filter((r) => registroCoincidePresets(r, conceptosVisibles));
    }
    if (origenNota) {
      list = list.filter((r) => registroPerteneceOrigenEgreso(r, origenNota));
    }
    return list;
  }, [registros, conceptoPresetIds, conceptosVisibles, origenNota]);

  /** Egresos con nota unificada: una sola fila con el monto total de la transacción. */
  const filasHistorialEgresos = useMemo(() => {
    const filas = registrosVisibles.map((r) => ({
      id: r.id,
      monto: r.monto,
      fecha: r.fecha,
      metodoPago: r.metodoPago,
      concepto: r.concepto,
      recibo: r.recibo,
      notaPagoId: r.notaPagoId,
      notaUnificadaId: r.notaUnificadaId,
      notaUnificadaFolio: r.notaUnificadaFolio,
      creadoEn: r.creadoEn,
    }));
    return consolidarFilasPorNotaUnificada(filas);
  }, [registrosVisibles]);

  const tituloHistorial =
    seccionForm === 'gasto'
      ? 'Historial de egresos'
      : seccionForm === 'gasto_corporativo'
        ? 'Historial de egresos corporativos'
        : 'Historial de movimientos';

  const loadRegistros = useCallback(async () => {
    if (!sedeId) return;
    setLoading(true);
    try {
      const all = await Promise.all(
        secciones.map((s) => {
          if (s === 'gasto_corporativo' && listarSinFiltroSede) {
            return ApiService.getEgresosCorporativos(undefined, mesFiltro);
          }
          return ApiService.getRegistrosFinancieros(sedeId, s, mesFiltro);
        })
      );
      let flat = all.flat().sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));

      if (origenNota && secciones.includes('gasto')) {
        const notas = await ApiService.listNotasPago({
          sedeId,
          tipoComprobante: 'EGRESO',
        }).catch(() => []);
        const origenPorNotaId = new Map(notas.map((n) => [n.id, n.origen] as const));
        const origenPorMovimientoId = new Map(
          notas
            .filter((n) => n.movimientoId)
            .map((n) => [String(n.movimientoId), n.origen] as const)
        );
        flat = flat.map((r) => {
          if (r.origen) return r;
          const desdeNota =
            (r.notaPagoId ? origenPorNotaId.get(r.notaPagoId) : undefined) ??
            origenPorMovimientoId.get(r.id);
          return desdeNota ? { ...r, origen: desdeNota } : r;
        });
      }

      setRegistros(flat);
    } catch {
      setRegistros([]);
    } finally {
      setLoading(false);
    }
  }, [sedeId, secciones, mesFiltro, listarSinFiltroSede, origenNota]);

  useEffect(() => {
    loadRegistros();
  }, [loadRegistros, refreshKey]);

  /** Solo resetear al cambiar sede/sección o el set de conceptos (no por nueva referencia). */
  const conceptosResetKey = useMemo(
    () => conceptosVisibles.map((c) => c.id).join('|'),
    [conceptosVisibles]
  );

  useEffect(() => {
    const base = emptyForm(sedeId, seccionForm, user.nombre);
    const preset = conceptosVisibles[0];
    let next = preset
      ? {
          ...base,
          conceptoPresetId: preset.id,
          concepto: esEgresoNominaCoaches(preset.clave, preset.id)
            ? CONCEPTO_NOMINA_COACH
            : preset.label,
          clave: preset.clave || '',
        }
      : base;

    const habito =
      modoEgresoRapido && seccionForm === 'gasto'
        ? leerHabitoEgresoSede(sedeId, origenNota)
        : null;
    setHabitoEgreso(habito);
    if (habitoEgresoConfiable(habito) && habito) {
      const match =
        conceptosVisibles.find((c) => c.id === habito.conceptoPresetId) ||
        conceptosVisibles.find((c) => c.clave === habito.clave) ||
        conceptosVisibles.find((c) => c.label === habito.concepto);
      next = {
        ...next,
        concepto: habito.concepto,
        conceptoPresetId: match?.id || habito.conceptoPresetId || next.conceptoPresetId,
        clave: match?.clave || habito.clave || next.clave,
        monto: habito.monto,
        metodoPago: habito.metodoPago,
      };
    }

    setForm(next);
    setCoachId('');
    setAdminCatalogoId('');
    setSemanaNomina(semanaActualISO());
    setEgresoMultiple(false);
    setLineasEgreso([]);
    setFieldErrors({});
    setDetalleEgresoAbierto(!modoEgresoRapido);
    // conceptosVisibles se lee en el efecto; la identidad de set va en conceptosResetKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- evitar reset por referencia nueva
  }, [sedeId, seccionForm, user.nombre, conceptosResetKey, modoEgresoRapido, origenNota]);

  useEffect(() => {
    if (seccionForm !== 'gasto' || !sedeId) {
      setCatalogoNominaCoaches([]);
      setCatalogoNominaAdmin([]);
      return;
    }
    let cancelled = false;
    void Promise.all([
      ApiService.getNominaCoachesMontos(sedeId).catch(() => null),
      ApiService.getNominaAdminMontos(sedeId).catch(() => null),
    ]).then(([nomina, admin]) => {
      if (cancelled) return;
      const catalogo = nomina?.catalogo ?? [];
      setCatalogoNominaCoaches(catalogo);
      const map: Record<string, number> = {};
      for (const m of catalogo) {
        if (m.monto != null && m.monto > 0) map[m.entrenadorId] = m.monto;
      }
      setMontosNominaPorCoach(map);
      setCatalogoNominaAdmin(admin?.catalogo ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, [seccionForm, sedeId]);

  useEffect(() => {
    const necesitaCoaches = esNominaCoaches || egresoMultipleActivo;
    if (!necesitaCoaches || !sedeId) {
      if (!necesitaCoaches) setCoachId('');
      return;
    }
    let cancelled = false;
    setLoadingCoaches(true);
    void ApiService.getUsuariosCoaches({ sedeId, activo: true })
      .then((lista) => {
        if (!cancelled) setCoaches(lista);
      })
      .catch(() => {
        if (!cancelled) setCoaches([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCoaches(false);
      });
    return () => {
      cancelled = true;
    };
  }, [esNominaCoaches, egresoMultipleActivo, sedeId]);

  useEffect(() => {
    if (acentoEgreso !== 'torneo' || !sedeId) {
      setConceptosArbitrajeHistorial([]);
      return;
    }
    let cancelled = false;
    setCargandoArbitraje(true);
    ApiService.getRegistrosFinancieros(sedeId, 'gasto')
      .then((lista) => {
        if (cancelled) return;
        setConceptosArbitrajeHistorial(lista.map((r) => r.concepto).filter(Boolean));
      })
      .catch(() => {
        if (!cancelled) setConceptosArbitrajeHistorial([]);
      })
      .finally(() => {
        if (!cancelled) setCargandoArbitraje(false);
      });
    return () => {
      cancelled = true;
    };
  }, [acentoEgreso, sedeId]);

  const opcionesServicioArbitraje = useMemo(
    () =>
      compilarOpcionesServicioArbitraje([
        ...conceptosArbitrajeHistorial,
        ...conceptosArbitrajeExtra,
        ...(arbitrajeNuevo ? [] : [form.concepto]),
      ]),
    [conceptosArbitrajeHistorial, conceptosArbitrajeExtra, form.concepto, arbitrajeNuevo]
  );

  const valorServicioArbitraje = useMemo(() => {
    const canon = conceptoServicioArbitraje(detalleServicioArbitraje(form.concepto));
    return (
      opcionesServicioArbitraje.find(
        (opcion) => opcion.toLocaleLowerCase('es-MX') === canon.toLocaleLowerCase('es-MX')
      ) ?? form.concepto
    );
  }, [form.concepto, opcionesServicioArbitraje]);

  const patchForm = (
    patch: Partial<RegistroFinancieroFormValues>,
    clearErrors: (keyof RegistroFinancieroFormValues)[] = []
  ) => {
    setForm((prev) => ({ ...prev, ...patch }));
    if (clearErrors.length > 0) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        clearErrors.forEach((k) => delete next[k]);
        return next;
      });
    }
  };

  const aplicarPreset = (presetId: string) => {
    const preset = conceptosVisibles.find((c) => c.id === presetId);
    if (!preset) return;
    const campos = camposDesdePreset(preset, tarifaIngresoEfectiva);
    const coachIdPersonal = entrenadorIdDesdePresetNomina(campos.id);
    const adminIdPersonal = adminIdDesdePresetNomina(campos.id);
    const esCoa = esEgresoNominaCoaches(campos.clave || preset.clave, campos.id);
    const esAdm = esEgresoNominaAdmin(campos.clave || preset.clave, campos.id);
    setArbitrajeNuevo(false);
    setDetalleArbitrajeNuevo('');

    if (coachIdPersonal) {
      const coach =
        catalogoNominaCoaches.find((c) => c.entrenadorId === coachIdPersonal) ||
        coaches.find((c) => c.id === coachIdPersonal);
      const nombre = coach?.nombre || '';
      const monto = Number(campos.monto ?? montosNominaPorCoach[coachIdPersonal]) || 0;
      setCoachId(coachIdPersonal);
      setAdminCatalogoId('');
      patchForm(
        {
          conceptoPresetId: campos.id,
          concepto: conceptoNominaCoach(nombre),
          clave: campos.clave || form.clave,
          monto: monto > 0 ? monto : form.monto,
          nombre,
        },
        ['concepto', 'monto', 'clave', 'nombre']
      );
      return;
    }

    if (adminIdPersonal) {
      const persona = catalogoNominaAdmin.find((c) => c.id === adminIdPersonal);
      const nombre = persona?.nombre || '';
      const monto = Number(campos.monto ?? persona?.monto) || 0;
      setCoachId('');
      setAdminCatalogoId(adminIdPersonal);
      patchForm(
        {
          conceptoPresetId: campos.id,
          concepto: conceptoNominaAdmin(nombre),
          clave: campos.clave || form.clave,
          monto: monto > 0 ? monto : form.monto,
          nombre,
        },
        ['concepto', 'monto', 'clave', 'nombre']
      );
      return;
    }

    setCoachId('');
    setAdminCatalogoId('');
    patchForm(
      {
        conceptoPresetId: campos.id,
        concepto: esCoa
          ? CONCEPTO_NOMINA_COACH
          : esAdm
            ? conceptoNominaAdmin()
            : campos.label,
        clave: campos.clave || form.clave,
        monto: campos.monto ?? form.monto,
        nombre: esCoa || esAdm ? '' : form.nombre,
      },
      ['concepto', 'monto', 'clave', 'nombre']
    );
  };

  const seleccionarAdminCatalogo = (id: string) => {
    setAdminCatalogoId(id);
    const persona = catalogoNominaAdmin.find((c) => c.id === id);
    if (!persona) {
      patchForm({ nombre: '', concepto: conceptoNominaAdmin() }, ['nombre', 'concepto']);
      return;
    }
    const montoConfig = Number(persona.monto) || 0;
    patchForm(
      {
        nombre: persona.nombre,
        concepto: conceptoNominaAdmin(persona.nombre),
        ...(montoConfig > 0 ? { monto: montoConfig } : {}),
      },
      montoConfig > 0 ? ['nombre', 'concepto', 'monto'] : ['nombre', 'concepto']
    );
  };

  const aplicarClaveIngreso = (clave: string) => {
    const item = clavesIngresoDinamicas.find((c) => c.clave === clave);
    if (item) {
      aplicarPreset(item.id);
    } else {
      patchForm({ clave }, ['clave']);
    }
  };

  const aplicarClaveEgreso = (clave: string, catalogo = CLAVES_EGRESO) => {
    const item = catalogo.find((c) => c.clave === clave);
    if (item) {
      aplicarPreset(item.id);
    } else {
      setCoachId('');
      patchForm({ clave }, ['clave']);
    }
  };

  const seleccionarCoach = (id: string) => {
    setCoachId(id);
    const coach = coaches.find((c) => c.id === id);
    if (!coach) {
      patchForm({ nombre: '', concepto: CONCEPTO_NOMINA_COACH }, ['nombre', 'concepto']);
      return;
    }
    const montoConfig = Number(montosNominaPorCoach[id]) || 0;
    patchForm(
      {
        nombre: coach.nombre,
        concepto: conceptoNominaCoach(coach.nombre),
        ...(montoConfig > 0 ? { monto: montoConfig } : {}),
      },
      montoConfig > 0 ? ['nombre', 'concepto', 'monto'] : ['nombre', 'concepto']
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});

    const lineasEfectivas: LineaCobroMultiple[] = egresoMultipleActivo
      ? lineasEgreso
          .filter((l) => l.monto > 0 && l.concepto.trim())
          .map((l) => {
            const esCoa =
              Boolean(l.meta?.requiereCoach) ||
              esEgresoNominaCoaches(l.meta?.clave, l.meta?.presetId);
            const coach = l.meta?.nombre?.trim();
            return esCoa && coach
              ? { ...l, concepto: conceptoNominaCoach(coach) }
              : l;
          })
      : [
          {
            id: 'unica',
            concepto:
              esEgresoNominaCoaches(form.clave, form.conceptoPresetId) && form.nombre?.trim()
                ? conceptoNominaCoach(form.nombre)
                : form.concepto,
            monto: form.monto,
            meta: {
              clave: form.clave || undefined,
              presetId: form.conceptoPresetId || undefined,
              nombre: form.nombre?.trim() || undefined,
              montoEsperado: form.monto > 0 ? form.monto : undefined,
            },
          },
        ];

    if (egresoMultipleActivo && lineasEfectivas.length === 0) {
      setFieldErrors({ concepto: 'Agrega al menos un concepto con monto en el egreso múltiple.' });
      return;
    }

    if (egresoMultipleActivo) {
      const sinCoach = lineasEfectivas.find(
        (l) =>
          (l.meta?.requiereCoach || esEgresoNominaCoaches(l.meta?.clave, l.meta?.presetId)) &&
          !l.meta?.nombre?.trim()
      );
      if (sinCoach) {
        setFieldErrors({
          concepto: 'En nómina de coaches selecciona el coach de cada línea.',
        });
        return;
      }
    }

    const primera = lineasEfectivas[0];
    const parsed = registroFinancieroSchema.safeParse({
      ...form,
      sedeId,
      seccion: seccionForm,
      concepto: primera.concepto,
      monto: egresoMultipleActivo ? Math.max(1, totalLineasCobro(lineasEfectivas)) : form.monto,
      clave: primera.meta?.clave ?? form.clave,
      conceptoPresetId: primera.meta?.presetId ?? form.conceptoPresetId,
      nombre: primera.meta?.nombre ?? form.nombre,
      responsable: form.responsable?.trim() || user.nombre,
    });

    if (!parsed.success) {
      setFieldErrors(getRegistroFieldErrors(parsed.error));
      return;
    }

    if (!egresoMultipleActivo && esNominaCoaches && !form.nombre?.trim()) {
      setFieldErrors({ nombre: 'Selecciona el coach correspondiente a la nómina.' });
      return;
    }

    if (!egresoMultipleActivo && esNominaAdmin && !form.nombre?.trim()) {
      setFieldErrors({
        nombre: 'Selecciona el personal administrativo correspondiente a la nómina.',
      });
      return;
    }

    const data = parsed.data;
    setSubmitting(true);
    try {
      const nuevos: RegistroFinanciero[] = [];
      const notasEmitidas: NotaPago[] = [];

      const detalleSemana =
        mostrarSemanaNomina ||
        lineasEfectivas.some(
          (l) =>
            Boolean(l.meta?.requiereCoach) ||
            esEgresoNominaCoaches(l.meta?.clave, l.meta?.presetId)
        )
          ? detalleSemanaNomina(semanaNomina)
          : undefined;

      for (const linea of lineasEfectivas) {
        const esCoaLinea =
          Boolean(linea.meta?.requiereCoach) ||
          esEgresoNominaCoaches(linea.meta?.clave, linea.meta?.presetId);
        const { registro: nuevo, notaPago } = await ApiService.registrarRegistroFinanciero({
          sedeId: data.sedeId,
          seccion: data.seccion,
          fecha: data.fecha,
          clave: (linea.meta?.clave ?? data.clave)?.trim() || undefined,
          nombre: (linea.meta?.nombre ?? data.nombre)?.trim() || undefined,
          concepto: linea.concepto.trim(),
          conceptoPresetId: linea.meta?.presetId ?? data.conceptoPresetId,
          monto: linea.monto,
          recibo: data.recibo?.trim() || undefined,
          responsable: data.responsable?.trim() || user.nombre,
          metodoPago: data.metodoPago,
          notas:
            [notasPrefijo?.trim(), data.notas?.trim()].filter(Boolean).join(' · ') || undefined,
          ...(esCoaLinea && detalleSemana ? { conceptoDetalle: detalleSemana } : {}),
          registradoPor: user.nombre,
          origen: origenNota,
        });
        nuevos.push(nuevo);
        if (notaPago) notasEmitidas.push(notaPago);
      }

      const notaUnificada = await ApiService.unificarNotasDesdeEmitidas(notasEmitidas, {
        lineas: lineasEfectivas,
        sedeId: data.sedeId,
        origen: origenNota,
        metodoPago: data.metodoPago ?? 'EFECTIVO',
        fechaPago: data.fecha,
        tipoComprobante: 'EGRESO',
      });

      const optsEnlace = {
        notaUnificada,
        idsNotasEmitidas: notasEmitidas.map((n) => n.id),
        foliosNotasEmitidas: notasEmitidas.map((n) => n.folio),
        idsMovimientos: nuevos.map((n) => n.id),
      };
      const idsMov = new Set(nuevos.map((n) => n.id));

      setRegistros((prev) => {
        const sinDuplicados = prev.filter((r) => !idsMov.has(r.id));
        return enlazarNotaUnificadaEnHistorial([...nuevos, ...sinDuplicados], optsEnlace);
      });
      await loadRegistros();
      setRegistros((prev) => enlazarNotaUnificadaEnHistorial(prev, optsEnlace));
      setNotasRefreshKey((n) => n + 1);

      const montoTotal = lineasEfectivas.reduce((acc, l) => acc + l.monto, 0);
      const conceptoResumen =
        lineasEfectivas.length === 1
          ? lineasEfectivas[0].concepto.trim()
          : `${lineasEfectivas[0].concepto.trim()} (+${lineasEfectivas.length - 1} más)`;

      if (seccionForm === 'gasto' && !egresoMultipleActivo && lineasEfectivas.length === 1) {
        const guardado = guardarHabitoEgresoSede({
          sedeId: data.sedeId,
          origen: origenNota,
          concepto: lineasEfectivas[0]!.concepto.trim(),
          conceptoPresetId: lineasEfectivas[0]!.meta?.presetId || data.conceptoPresetId,
          clave: lineasEfectivas[0]!.meta?.clave || data.clave,
          monto: lineasEfectivas[0]!.monto,
          metodoPago: data.metodoPago,
        });
        if (guardado) setHabitoEgreso(guardado);
      }

      if (seccionForm === 'gasto' && onEgresoRegistrado) {
        onEgresoRegistrado({
          montoTotal,
          conceptoResumen,
          lineas: lineasEfectivas.map((l) => ({ concepto: l.concepto.trim(), monto: l.monto })),
          notasEmitidas,
          notaUnificada: notaUnificada ?? null,
        });
        setSubmitting(false);
        return;
      }

      setCoachId('');
      setEgresoMultiple(false);
      setLineasEgreso([]);
      const base = emptyForm(sedeId, seccionForm, user.nombre);
      const preset = conceptosVisibles[0];
      setForm(
        preset
          ? {
              ...base,
              conceptoPresetId: preset.id,
              concepto: esEgresoNominaCoaches(preset.clave, preset.id)
                ? CONCEPTO_NOMINA_COACH
                : preset.label,
              clave: preset.clave || '',
            }
          : base
      );
      onRegistroGuardado?.();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'No se pudo registrar.';
      setFieldErrors({ concepto: message });
    } finally {
      setSubmitting(false);
    }
  };

  const registrosPorSeccion = useMemo(() => {
    const map: Partial<Record<SeccionContable, RegistroFinanciero[]>> = {};
    for (const s of secciones) {
      const delSeccion = registros.filter((r) => r.seccion === s);
      map[s] =
        s === 'gasto' || s === 'gasto_corporativo'
          ? consolidarFilasPorNotaUnificada(delSeccion)
          : delSeccion;
    }
    return map;
  }, [registros, secciones]);

  const totalesPorSeccion = useMemo(() => {
    const map: Partial<Record<SeccionContable, number>> = {};
    for (const s of secciones) {
      // Totales sobre registros crudos (sin consolidar) para no alterar la utilidad.
      map[s] = registros
        .filter((r) => r.seccion === s)
        .reduce((acc, r) => acc + r.monto, 0);
    }
    return map;
  }, [registros, secciones]);

  const utilidadMes = useMemo(
    () => calcularTotalRegistros(registros, secciones),
    [registros, secciones]
  );

  const totalIngresos = useMemo(
    () =>
      registros
        .filter((r) => SECCIONES_CONTABLES[r.seccion].esIngreso)
        .reduce((acc, r) => acc + r.monto, 0),
    [registros]
  );

  const totalEgresos = useMemo(
    () =>
      registros
        .filter((r) => !SECCIONES_CONTABLES[r.seccion].esIngreso)
        .reduce((acc, r) => acc + r.monto, 0),
    [registros]
  );

  const totalAportaciones = totalesPorSeccion.aportacion ?? 0;
  const totalRetiros = totalesPorSeccion.retiro_efectivo ?? 0;
  const esComparativoCaja =
    !mostrarFormulario &&
    secciones.includes('aportacion') &&
    secciones.includes('retiro_efectivo');

  const tienePanelLateral =
    mostrarTablasSeccion ||
    historialColapsable ||
    (mostrarFormulario && !!sedeId && mostrarNotasEgreso);

  const contenedorPrincipalCls =
    historialColapsable || layoutModulo || !tienePanelLateral
      ? 'flex flex-col w-full'
      : 'grid grid-cols-1 xl:grid-cols-2 gap-0 divide-y xl:divide-y-0 xl:divide-x divide-gray-100';

  if (esComparativoCaja) {
    return (
      <VistaHistorialComparativoCaja
        mesFiltro={mesFiltro}
        onMesChange={setMesFiltro}
        totalIngresos={totalIngresos}
        totalEgresos={totalEgresos}
        utilidadMes={utilidadMes}
        totalAportaciones={totalAportaciones}
        totalRetiros={totalRetiros}
        secciones={secciones}
        registrosPorSeccion={registrosPorSeccion}
        totalesPorSeccion={totalesPorSeccion}
        loading={loading}
      />
    );
  }

  return (
    <div className="flex flex-col gap-0">
      {/* Selector de sección (formulario con más de una sección) */}
      {mostrarFormulario && secciones.length > 1 && (
        <div className="px-5 pt-4 flex flex-wrap gap-2 border-b border-gray-100 pb-4">
          {secciones.map((s) => {
            const cfg = SECCIONES_CONTABLES[s];
            return (
              <button
                key={s}
                type="button"
                onClick={() => setSeccionForm(s)}
                className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition cursor-pointer ${
                  seccionForm === s
                    ? cfg.esIngreso
                      ? 'bg-betis-green text-white'
                      : 'bg-red-500 text-white'
                    : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                }`}
              >
                {cfg.titulo}
              </button>
            );
          })}
        </div>
      )}

      {mostrarBarraSuperior && (
        <div
          className={`px-5 py-3 bg-gray-50 border-b border-gray-100 grid gap-3 ${
            mostrarResumenOperativo
              ? 'grid-cols-2 sm:grid-cols-4'
              : 'grid-cols-1 sm:grid-cols-2'
          }`}
        >
          {mostrarResumenOperativo && (
            <>
              <ResumenCelda label="Ingresos mes" valor={totalIngresos} positivo />
              <ResumenCelda label="Egresos mes" valor={totalEgresos} positivo={false} />
              <ResumenCelda
                label="Utilidad operativa"
                valor={utilidadMes}
                positivo={utilidadMes >= 0}
                destacado
              />
            </>
          )}
          {!mostrarResumenOperativo && (
            <ResumenCelda
              label="Egresos corporativos (mes)"
              valor={totalEgresos}
              positivo={false}
              destacado
            />
          )}
          <div className="space-y-1">
            <label className="text-[9px] font-bold text-gray-400 uppercase tracking-wider block">
              Mes del listado
            </label>
            <input
              type="month"
              value={mesFiltro}
              onChange={(e) => setMesFiltro(e.target.value)}
              className="w-full px-2 py-1.5 border border-gray-200 rounded-lg text-xs font-bold focus:outline-none focus:ring-1 focus:ring-betis-green"
            />
          </div>
        </div>
      )}

      <div className={contenedorPrincipalCls}>
        {mostrarFormulario && (
        <form
          onSubmit={handleSubmit}
          className={
            layoutModulo
              ? 'w-full max-w-none px-4 sm:px-5 py-4 sm:py-5 space-y-4 bg-white'
              : `p-5 space-y-4 bg-white ${historialColapsable ? 'w-full' : ''}`
          }
          noValidate
        >
          <div className={layoutModulo ? 'space-y-1' : ''}>
            <h4 className={`font-black text-gray-800 ${layoutModulo ? 'text-base' : 'text-sm'}`}>
              {layoutModulo
                ? modoEgresoRapido
                  ? 'Registrar gasto'
                  : 'Registrar egreso'
                : config.titulo}
            </h4>
            <p className={`text-gray-500 mt-0.5 ${layoutModulo ? 'text-xs' : 'text-[10px]'}`}>
              {layoutModulo
                ? modoEgresoRapido
                  ? 'Confirma monto y método. Abre el detalle solo si cambias concepto u opciones.'
                  : 'Elige el concepto, indica monto y método. Se generará comprobante de egreso.'
                : config.descripcion}
            </p>
          </div>

          {modoEgresoRapido && layoutModulo && !egresoMultipleActivo ? (
            <div className="rounded-xl border-2 border-rose-300 bg-rose-50/70 p-3 space-y-2.5">
              <p className="text-[10px] font-black uppercase tracking-wider text-rose-900">
                Registrar ahora
              </p>
              {habitoEgresoConfiable(habitoEgreso) && habitoEgreso ? (
                <p className="text-[10px] text-rose-800 font-semibold">
                  <Sparkles className="w-3 h-3 inline mr-1 text-rose-600" />
                  Autocompletado: {habitoEgreso.concepto} · {formatMonto(habitoEgreso.monto)} ·{' '}
                  {labelMetodoPago(habitoEgreso.metodoPago)}
                </p>
              ) : (
                <p className="text-[10px] text-rose-800/90 font-semibold">
                  {form.concepto || 'Concepto'} · {labelMetodoPago(form.metodoPago)}
                </p>
              )}
              <label className="block">
                <span className="text-[9px] font-bold text-rose-800 uppercase">Monto</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  disabled={submitting}
                  value={form.monto || ''}
                  onChange={(e) =>
                    patchForm(
                      { monto: e.target.value === '' ? 0 : Number(e.target.value) },
                      ['monto']
                    )
                  }
                  className="mt-1 w-full py-2.5 px-3 border border-rose-200 rounded-lg text-base font-black bg-white"
                />
              </label>
              <div className="flex gap-1.5">
                {METODOS_PAGO.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => patchForm({ metodoPago: m.id }, ['metodoPago'])}
                    className={`flex-1 py-2 rounded-lg text-[10px] font-bold cursor-pointer ${
                      form.metodoPago === m.id
                        ? 'bg-rose-700 text-white'
                        : 'bg-white text-gray-600 border border-gray-200'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={submitting || !sedeId || !(form.monto > 0)}
                className="w-full py-3 bg-rose-700 hover:bg-rose-800 text-white rounded-xl font-black text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {submitting
                  ? 'Guardando…'
                  : form.monto > 0
                    ? `Registrar egreso · ${formatMonto(form.monto)}`
                    : 'Registrar egreso'}
              </button>
              <button
                type="button"
                onClick={() => setDetalleEgresoAbierto((v) => !v)}
                className="w-full text-[11px] font-bold text-rose-900/80 hover:text-rose-950 cursor-pointer inline-flex items-center justify-center gap-1"
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    detalleEgresoAbierto ? 'rotate-180' : ''
                  }`}
                />
                {detalleEgresoAbierto
                  ? 'Ocultar detalle del gasto'
                  : 'Abrir detalle / más opciones'}
              </button>
            </div>
          ) : null}

          <div
            className={
              layoutModulo
                ? `w-full space-y-4 ${
                    modoEgresoRapido && !detalleEgresoAbierto && !egresoMultipleActivo
                      ? 'hidden'
                      : ''
                  }`
                : 'space-y-4'
            }
          >
            {layoutModulo ? (
              <div className="w-full space-y-4">
                {!egresoMultipleActivo ? (
                  <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3 sm:p-4 space-y-2">
                    <p className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                      Concepto de egreso
                    </p>
                    <div className={conceptosGridCls}>
                      {conceptosVisibles.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => aplicarPreset(preset.id)}
                          className={`px-3 py-2.5 rounded-xl text-left text-[11px] font-bold transition cursor-pointer border ${
                            form.conceptoPresetId === preset.id
                              ? chipActivoCls
                              : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-100'
                          }`}
                        >
                          {preset.clave ? (
                            <span className="font-mono text-[10px] opacity-70 block">{preset.clave}</span>
                          ) : null}
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {permiteEgresoMultiple && (
                  <label className="flex items-center gap-2 text-xs text-red-900 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={egresoMultiple}
                      onChange={(e) => {
                        const on = e.target.checked;
                        setEgresoMultiple(on);
                        if (on && lineasEgreso.length === 0 && form.concepto && form.monto > 0) {
                          setLineasEgreso([
                            {
                              id: `linea-${Date.now()}`,
                              concepto: form.concepto,
                              monto: form.monto,
                              meta: {
                                clave: form.clave || undefined,
                                presetId: form.conceptoPresetId || undefined,
                                nombre: form.nombre?.trim() || undefined,
                                montoEsperado: form.monto > 0 ? form.monto : undefined,
                              },
                            },
                          ]);
                        }
                        if (!on) setLineasEgreso([]);
                      }}
                      className="rounded border-red-300 text-red-600 focus:ring-red-500"
                    />
                    Egreso múltiple (varios conceptos en una sola operación)
                  </label>
                )}

                {egresoMultipleActivo ? (
                  <div className="space-y-2">
                    <CobroMultipleLineas
                      lineas={lineasEgreso}
                      onChange={setLineasEgreso}
                      sugerencias={sugerenciasEgresoMultiple}
                      disabled={submitting}
                      tone="rose"
                      titulo="Conceptos del egreso"
                      coaches={coaches}
                      loadingCoaches={loadingCoaches}
                      montosNominaPorCoach={montosNominaPorCoach}
                    />
                    {(() => {
                      const r = resumenEstadosCobroMultiple(
                        analizarLineasCobroMultiple(lineasEgreso, 0)
                      );
                      if (r.parciales === 0 && r.completos === 0) return null;
                      return (
                        <p className="text-[10px] text-gray-600">
                          {r.completos > 0 ? `${r.completos} completo(s)` : null}
                          {r.completos > 0 && r.parciales > 0 ? ' · ' : null}
                          {r.parciales > 0 ? `${r.parciales} parcial(es)` : null}
                          {' '}vs monto sugerido del concepto.
                        </p>
                      );
                    })()}
                    <p className="text-[10px] text-gray-500">
                      En «Nomina Coaches» puedes agregar varias líneas y elegir un coach en cada una.
                    </p>
                  </div>
                ) : null}
              </div>
            ) : (
              <>
                {permiteEgresoMultiple && (
                  <label className="flex items-center gap-2 text-xs text-red-900 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={egresoMultiple}
                      onChange={(e) => {
                        const on = e.target.checked;
                        setEgresoMultiple(on);
                        if (on && lineasEgreso.length === 0 && form.concepto && form.monto > 0) {
                          setLineasEgreso([
                            {
                              id: `linea-${Date.now()}`,
                              concepto: form.concepto,
                              monto: form.monto,
                              meta: {
                                clave: form.clave || undefined,
                                presetId: form.conceptoPresetId || undefined,
                                nombre: form.nombre?.trim() || undefined,
                                montoEsperado: form.monto > 0 ? form.monto : undefined,
                              },
                            },
                          ]);
                        }
                        if (!on) setLineasEgreso([]);
                      }}
                      className="rounded border-red-300 text-red-600 focus:ring-red-500"
                    />
                    Egreso múltiple (varios conceptos en una sola operación)
                  </label>
                )}

                {egresoMultipleActivo ? (
                  <div className="space-y-2">
                    <CobroMultipleLineas
                      lineas={lineasEgreso}
                      onChange={setLineasEgreso}
                      sugerencias={sugerenciasEgresoMultiple}
                      disabled={submitting}
                      tone="rose"
                      titulo="Conceptos del egreso"
                      coaches={coaches}
                      loadingCoaches={loadingCoaches}
                      montosNominaPorCoach={montosNominaPorCoach}
                    />
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {conceptosVisibles.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => aplicarPreset(preset.id)}
                        className={`px-2.5 py-1 rounded-full text-[9px] font-bold transition cursor-pointer ${
                          form.conceptoPresetId === preset.id
                            ? config.esIngreso
                              ? 'bg-emerald-100 text-betis-dark border border-emerald-300'
                              : 'bg-red-100 text-red-800 border border-red-300'
                            : 'bg-gray-50 border border-gray-200 text-gray-500 hover:bg-gray-100'
                        }`}
                      >
                        {preset.clave && (
                          <span className="font-mono opacity-70">{preset.clave}</span>
                        )}{' '}
                        {preset.label}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            <div
              className={
                layoutModulo
                  ? 'w-full rounded-xl border border-gray-200 bg-gray-50/40 p-3 sm:p-4 space-y-3'
                  : ''
              }
            >
              {layoutModulo ? (
                <p className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                  Detalle del gasto
                </p>
              ) : null}
              <div className={fieldGridCls}>
            <Field label="Día / Fecha" error={fieldErrors.fecha}>
              <div className="relative">
                <Calendar className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400" />
                <input
                  type="date"
                  value={form.fecha}
                  max={getLocalTodayISO()}
                  onChange={(e) => patchForm({ fecha: e.target.value }, ['fecha'])}
                  className={
                    layoutModulo
                      ? inputModuloCls
                      : 'w-full pl-8 pr-2 py-1.5 border border-gray-200 rounded-lg text-xs font-bold'
                  }
                />
              </div>
            </Field>

            {!egresoMultipleActivo && config.campos.clave && (
              <Field label="Clave" error={fieldErrors.clave}>
                {seccionForm === 'nomina' ? (
                  <div className="relative">
                    <Hash className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                    <select
                      value={form.clave || ''}
                      onChange={(e) => aplicarClaveIngreso(e.target.value)}
                      className="w-full pl-8 pr-2 py-1.5 border border-gray-200 rounded-lg text-xs font-mono font-bold appearance-none cursor-pointer"
                    >
                      <option value="">— Clave ingreso —</option>
                      {clavesIngresoDinamicas.map((c) => (
                        <option key={c.clave} value={c.clave}>
                          {c.clave} — {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : seccionForm === 'gasto' || seccionForm === 'gasto_corporativo' ? (
                  <div className="relative">
                    <Hash className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                    <select
                      value={form.clave || ''}
                      onChange={(e) => {
                        const clave = e.target.value;
                        if (seccionForm === 'gasto_corporativo') {
                          aplicarClaveEgreso(clave, CLAVES_EGRESO_CORPORATIVO);
                          return;
                        }
                        const preset = conceptosVisibles.find((c) => c.clave === clave);
                        if (preset) {
                          aplicarPreset(preset.id);
                          return;
                        }
                        setCoachId('');
                        patchForm({ clave }, ['clave']);
                      }}
                      className="w-full pl-8 pr-2 py-1.5 border border-gray-200 rounded-lg text-xs font-mono font-bold appearance-none cursor-pointer"
                    >
                      <option value="">
                        {seccionForm === 'gasto_corporativo'
                          ? '— Clave corporativa —'
                          : '— Clave egreso —'}
                      </option>
                      {(seccionForm === 'gasto_corporativo'
                        ? CLAVES_EGRESO_CORPORATIVO
                        : conceptosVisibles.filter((c) => c.clave)
                      ).map((c) => (
                        <option key={c.clave ?? c.id} value={c.clave}>
                          {c.clave} — {'label' in c ? c.label : c.clave}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="relative">
                    <Hash className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400" />
                    <input
                      type="text"
                      value={form.clave || ''}
                      onChange={(e) => patchForm({ clave: e.target.value }, ['clave'])}
                      placeholder="001"
                      className="w-full pl-8 pr-2 py-1.5 border border-gray-200 rounded-lg text-xs font-mono"
                    />
                  </div>
                )}
              </Field>
            )}

            {!egresoMultipleActivo && esNominaCoaches && !coachPersonalId && (
              <Field
                label="Coach"
                error={fieldErrors.nombre}
                className={historialColapsable ? 'sm:col-span-2 lg:col-span-3' : 'col-span-2'}
              >
                <div className="relative">
                  <Users className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                  <select
                    value={coachId}
                    onChange={(e) => seleccionarCoach(e.target.value)}
                    disabled={loadingCoaches}
                    className="w-full pl-8 pr-2 py-1.5 border border-gray-200 rounded-lg text-xs font-bold appearance-none cursor-pointer disabled:opacity-60"
                  >
                    <option value="">
                      {loadingCoaches ? 'Cargando coaches…' : '— Selecciona el coach —'}
                    </option>
                    {coaches.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre}
                      </option>
                    ))}
                  </select>
                </div>
                {!loadingCoaches && coaches.length === 0 ? (
                  <p className="text-[10px] text-amber-700 mt-1">
                    No hay coaches activos en esta sede.
                  </p>
                ) : (
                  <p className="text-[10px] text-gray-400 mt-1">
                    Al elegir el coach se rellenan concepto «Nomina» y el nombre.
                  </p>
                )}
              </Field>
            )}

            {!egresoMultipleActivo && esNominaAdmin && (
              <Field
                label="Nombre del personal"
                error={fieldErrors.nombre}
                className={historialColapsable ? 'sm:col-span-2 lg:col-span-3' : 'col-span-2'}
              >
                <div className="relative">
                  <UserRound className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                  <select
                    value={adminCatalogoId}
                    onChange={(e) => seleccionarAdminCatalogo(e.target.value)}
                    className="w-full pl-8 pr-2 py-1.5 border border-gray-200 rounded-lg text-xs font-bold appearance-none cursor-pointer"
                  >
                    <option value="">— Selecciona nombre —</option>
                    {catalogoNominaAdmin.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre}
                        {p.monto > 0 ? ` · $${p.monto.toLocaleString('es-MX')}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                {catalogoNominaAdmin.length === 0 ? (
                  <p className="text-[10px] text-amber-700 mt-1">
                    No hay personal en el catálogo de esta sede. Agrégalo en Nómina por sede.
                  </p>
                ) : (
                  <p className="text-[10px] text-gray-400 mt-1">
                    Al elegir el nombre se rellenan concepto y sueldo predefinido.
                  </p>
                )}
              </Field>
            )}

            {mostrarSemanaNomina && (
              <Field
                label="Semana pagada"
                className={historialColapsable ? 'sm:col-span-2 lg:col-span-3' : 'col-span-2'}
              >
                <div className="relative">
                  <Calendar className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                  <select
                    value={semanaNomina}
                    onChange={(e) => setSemanaNomina(e.target.value)}
                    className="w-full pl-8 pr-2 py-1.5 border border-gray-200 rounded-lg text-xs font-bold appearance-none cursor-pointer"
                  >
                    {opcionesSemanaNomina.map((sem) => (
                      <option key={sem} value={sem}>
                        {etiquetaSemana(sem)}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-[10px] text-gray-400 mt-1">
                  Se imprime en el ticket de nómina del coach.
                </p>
              </Field>
            )}

            {!egresoMultipleActivo && mostrarCampoNombre && (
              <Field
                label={esNominaCoaches ? 'Nombre del coach' : 'Nombre'}
                error={esNominaCoaches ? undefined : fieldErrors.nombre}
                className={historialColapsable ? 'sm:col-span-2 lg:col-span-3' : 'col-span-2'}
              >
                <div className="relative">
                  <UserRound className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400" />
                  <input
                    type="text"
                    value={form.nombre || ''}
                    onChange={(e) => patchForm({ nombre: e.target.value }, ['nombre'])}
                    placeholder={
                      esNominaCoaches
                        ? 'Se completa al elegir el coach'
                        : 'Nombre del alumno o persona'
                    }
                    readOnly={Boolean(coachPersonalId) || (esNominaCoaches && !!coachId)}
                    className={`w-full pl-8 pr-2 py-1.5 border border-gray-200 rounded-lg text-xs ${
                      coachPersonalId || (esNominaCoaches && coachId)
                        ? 'bg-gray-50 text-gray-700'
                        : ''
                    }`}
                  />
                </div>
              </Field>
            )}

            {!egresoMultipleActivo && (
              <Field
                label="Concepto"
                error={fieldErrors.concepto}
                className={spanConcepto}
              >
                {esServicioArbitraje ? (
                  <div className="space-y-2">
                    <div className="relative">
                      <Tag className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                      <select
                        value={arbitrajeNuevo ? '__nuevo__' : valorServicioArbitraje}
                        onChange={(e) => {
                          const value = e.target.value;
                          if (value === '__nuevo__') {
                            setArbitrajeNuevo(true);
                            setDetalleArbitrajeNuevo('');
                            patchForm({ concepto: 'Servicio Arbitraje' }, ['concepto']);
                            return;
                          }
                          setArbitrajeNuevo(false);
                          setDetalleArbitrajeNuevo('');
                          patchForm({ concepto: value }, ['concepto']);
                        }}
                        disabled={cargandoArbitraje && opcionesServicioArbitraje.length === 0}
                        className={
                          layoutModulo
                            ? `${inputModuloCls} appearance-none cursor-pointer`
                            : 'w-full pl-8 pr-2 py-1.5 border border-gray-200 rounded-lg text-xs font-bold appearance-none cursor-pointer'
                        }
                      >
                        {cargandoArbitraje && opcionesServicioArbitraje.length === 0 ? (
                          <option value={form.concepto}>Cargando opciones…</option>
                        ) : null}
                        {opcionesServicioArbitraje.map((opcion) => {
                          const detalle = detalleServicioArbitraje(opcion);
                          return (
                            <option key={opcion} value={opcion}>
                              {detalle || 'Servicio Arbitraje (sin nombre)'}
                            </option>
                          );
                        })}
                        <option value="__nuevo__">Agregar nuevo…</option>
                      </select>
                    </div>
                    {arbitrajeNuevo ? (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={detalleArbitrajeNuevo}
                          onChange={(e) => {
                            const detalle = e.target.value;
                            setDetalleArbitrajeNuevo(detalle);
                            patchForm(
                              { concepto: conceptoServicioArbitraje(detalle) },
                              ['concepto']
                            );
                          }}
                          placeholder="Ej. Pedro y Carlos"
                          className={
                            layoutModulo
                              ? 'flex-1 px-3 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-red-200'
                              : 'flex-1 px-2 py-1.5 border border-gray-200 rounded-lg text-xs'
                          }
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const detalle = detalleArbitrajeNuevo.trim();
                            if (!detalle) return;
                            const concepto = conceptoServicioArbitraje(detalle);
                            setConceptosArbitrajeExtra((prev) => [...prev, concepto]);
                            setArbitrajeNuevo(false);
                            setDetalleArbitrajeNuevo('');
                            patchForm({ concepto }, ['concepto']);
                          }}
                          className="px-3 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-black cursor-pointer"
                        >
                          Agregar
                        </button>
                      </div>
                    ) : null}
                    <p className="text-[10px] text-gray-400">
                      Opciones de los servicios de arbitraje ya registrados. Puedes elegir una o agregar una nueva.
                    </p>
                  </div>
                ) : (
                  <div className="relative">
                    <Tag className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400" />
                    <input
                      type="text"
                      value={form.concepto}
                      onChange={(e) =>
                        patchForm({ concepto: e.target.value, conceptoPresetId: '' }, ['concepto'])
                      }
                      className="w-full pl-8 pr-2 py-1.5 border border-gray-200 rounded-lg text-xs"
                    />
                  </div>
                )}
              </Field>
            )}

            {!egresoMultipleActivo && (
              <Field label="Monto ($)" error={fieldErrors.monto}>
                <div className="relative">
                  <DollarSign className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400" />
                  <input
                    type="number"
                    min={1}
                    value={form.monto || ''}
                    onChange={(e) =>
                      patchForm(
                        { monto: e.target.value === '' ? 0 : Number(e.target.value) },
                        ['monto']
                      )
                    }
                    className="w-full pl-8 pr-2 py-1.5 border border-gray-200 rounded-lg text-xs font-black"
                  />
                </div>
              </Field>
            )}

            {egresoMultipleActivo && fieldErrors.concepto && (
              <p className="col-span-full text-[11px] text-red-600 font-medium">
                {fieldErrors.concepto}
              </p>
            )}

            {config.campos.recibo && (
              <Field
                label="Recibo (opcional)"
                error={fieldErrors.recibo}
                className={egresoMultipleActivo ? (historialColapsable ? 'sm:col-span-2' : '') : ''}
              >
                <div className="relative">
                  <FileText className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400" />
                  <input
                    type="text"
                    value={form.recibo || ''}
                    onChange={(e) => patchForm({ recibo: e.target.value }, ['recibo'])}
                    placeholder="No. recibo"
                    className="w-full pl-8 pr-2 py-1.5 border border-gray-200 rounded-lg text-xs"
                  />
                </div>
              </Field>
            )}

            {config.campos.responsable && (
              <Field
                label="Responsable"
                error={fieldErrors.responsable}
                className={spanResponsable}
              >
                <div className="relative">
                  <Shield className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400" />
                  <input
                    type="text"
                    value={form.responsable || user.nombre}
                    onChange={(e) => patchForm({ responsable: e.target.value }, ['responsable'])}
                    className="w-full pl-8 pr-2 py-1.5 border border-gray-200 rounded-lg text-xs"
                  />
                </div>
              </Field>
            )}

            {config.campos.metodoPago && (
              <Field
                label="Método de pago"
                error={fieldErrors.metodoPago}
                className={spanMetodoPago}
              >
                <div className="flex flex-wrap gap-2">
                  {METODOS_PAGO.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => patchForm({ metodoPago: m.id as MetodoPago })}
                      className={`flex-1 min-w-[5.5rem] py-2 rounded-lg text-[10px] font-bold transition cursor-pointer flex items-center justify-center gap-1 ${
                        form.metodoPago === m.id
                          ? 'bg-betis-green text-white'
                          : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                      }`}
                    >
                      <CreditCard className="w-3 h-3" />
                      {m.label}
                    </button>
                  ))}
                </div>
              </Field>
            )}

            <Field
              label="Notas"
              error={fieldErrors.notas}
              className={spanNotas}
            >
              <textarea
                value={form.notas || ''}
                onChange={(e) => patchForm({ notas: e.target.value }, ['notas'])}
                rows={layoutModulo ? 3 : 2}
                className={`w-full px-2 py-1.5 border border-gray-200 rounded-lg text-xs resize-none ${
                  layoutModulo ? 'min-h-[4.5rem]' : ''
                }`}
              />
            </Field>
          </div>
            </div>
          </div>

          {!(modoEgresoRapido && !detalleEgresoAbierto && !egresoMultipleActivo) ? (
            <div
              className={`flex flex-col-reverse sm:flex-row gap-3 pt-3 border-t border-gray-100 w-full ${
                historialColapsable ? 'sm:col-span-2 lg:col-span-3' : ''
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setEgresoMultiple(false);
                  setLineasEgreso([]);
                  setForm(emptyForm(sedeId, seccionForm, user.nombre));
                }}
                className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Limpiar
              </button>
              <button
                type="submit"
                disabled={submitting || !sedeId || (egresoMultipleActivo && totalLineasEgreso <= 0)}
                className={`flex-1 py-3 rounded-xl text-sm font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 text-white ${btnSubmitCls}`}
              >
                <Save className="w-4 h-4" />
                {submitting
                  ? 'Guardando...'
                  : egresoMultipleActivo && totalLineasEgreso > 0
                    ? `Registrar egreso múltiple · ${formatMonto(totalLineasEgreso)}`
                    : layoutModulo
                      ? `Registrar egreso${form.monto > 0 ? ` · ${formatMonto(form.monto)}` : ''}`
                      : 'Registrar'}
              </button>
            </div>
          ) : null}

        </form>
        )}

        {mostrarFormulario && sedeId && mostrarNotasEgreso ? (
          <div className="px-5 pb-4 bg-white border-t border-gray-100">
            <h3 className="text-sm font-bold text-gray-800 mb-2">Notas de pago</h3>
            <NotasPagoInscritoPanel
              sedeId={sedeId}
              origen={origenNota ?? 'ACADEMIA'}
              tipoComprobante="EGRESO"
              titulo="Notas de pago"
              refreshKey={notasRefreshKey + (refreshKey ?? 0)}
              emptyMessage="Aún no hay notas de egreso generadas en esta sede."
            />
          </div>
        ) : null}

        {historialColapsable && mostrarFormulario && (
          <div className="px-5 pb-5 bg-white border-t border-gray-100 space-y-3">
            {!mostrarBarraSuperior && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                  Periodo del historial
                </p>
                <input
                  type="month"
                  value={mesFiltro}
                  onChange={(e) => setMesFiltro(e.target.value)}
                  className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs font-bold focus:outline-none focus:ring-1 focus:ring-betis-green"
                />
              </div>
            )}
            <BuscarNotaPagoPorFolio sedeId={sedeId} origen={origenNota} />
            <HistorialPagosTabla
              titulo={tituloHistorial}
              mensajeVacio={
                seccionForm === 'gasto' || seccionForm === 'gasto_corporativo'
                  ? `Sin egresos registrados en ${mesFiltro}`
                  : `Sin movimientos registrados en ${mesFiltro}`
              }
              loading={loading}
              filas={filasHistorialEgresos}
              puedeCancelarPagos={config.esIngreso}
              onCancelarPago={(fila: FilaHistorialPago) => {
                const ids = (
                  fila.pagoIds?.length ? fila.pagoIds : [fila.id]
                ).filter((id) => id && !String(id).startsWith('uni-'));
                if (ids.length === 0) return;
                setCancelarTarget({
                  pagoId: ids[0]!,
                  ...(ids.length > 1 ? { pagoIds: ids } : {}),
                  tipo: 'ACADEMIA',
                  monto: fila.monto,
                  fecha: fila.fecha,
                  concepto: fila.concepto,
                });
              }}
            />
            <CancelarPagoModal
              target={cancelarTarget}
              onClose={() => setCancelarTarget(null)}
              onCancelado={() => {
                setCancelarTarget(null);
                void loadRegistros();
                onRegistroGuardado?.();
              }}
            />
          </div>
        )}

        {mostrarTablasSeccion && (
          <div className="flex flex-col divide-y divide-gray-100">
            {secciones.map((s) => (
              <div key={s}>
                <TablaSeccion
                  seccion={s}
                  registros={registrosPorSeccion[s] || []}
                  total={totalesPorSeccion[s] || 0}
                  loading={loading}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Field({
  label,
  error,
  className = '',
  children,
}: {
  label: string;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`space-y-1 ${className}`}>
      <label className="text-[9px] uppercase font-bold text-gray-400 tracking-wider block">
        {label}
      </label>
      {children}
      {error && <p className="text-[9px] text-red-600 font-semibold">{error}</p>}
    </div>
  );
}

function ResumenCelda({
  label,
  valor,
  positivo,
  destacado,
  compacto,
}: {
  label: string;
  valor: number;
  positivo: boolean;
  destacado?: boolean;
  compacto?: boolean;
}) {
  return (
    <div
      className={`rounded-xl ${compacto ? 'p-3 sm:p-4' : 'p-2.5'} ${
        destacado ? 'bg-betis-green/10 border border-emerald-200' : 'bg-white border border-gray-100'
      }`}
    >
      <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">{label}</p>
      <p
        className={`${compacto ? 'text-lg sm:text-xl' : 'text-sm'} font-black ${
          positivo ? 'text-betis-green' : 'text-red-500'
        }`}
      >
        {formatMonto(valor)}
      </p>
    </div>
  );
}

function VistaHistorialComparativoCaja({
  mesFiltro,
  onMesChange,
  totalIngresos,
  totalEgresos,
  utilidadMes,
  totalAportaciones,
  totalRetiros,
  secciones,
  registrosPorSeccion,
  totalesPorSeccion,
  loading,
}: {
  mesFiltro: string;
  onMesChange: (mes: string) => void;
  totalIngresos: number;
  totalEgresos: number;
  utilidadMes: number;
  totalAportaciones: number;
  totalRetiros: number;
  secciones: SeccionContable[];
  registrosPorSeccion: Partial<Record<SeccionContable, RegistroFinanciero[]>>;
  totalesPorSeccion: Partial<Record<SeccionContable, number>>;
  loading: boolean;
}) {
  const totalMovimientos = secciones.reduce(
    (acc, s) => acc + (registrosPorSeccion[s]?.length ?? 0),
    0
  );
  const volumenTotal = totalAportaciones + totalRetiros;
  const pctAportaciones = volumenTotal > 0 ? (totalAportaciones / volumenTotal) * 100 : 0;

  return (
    <div className="flex flex-col min-h-[min(720px,calc(100vh-280px))] border-t-4 border-amber-400">
      <div className="bg-neutral-800 text-white px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <span className="flex items-center gap-2 text-xs font-black uppercase tracking-wider">
          <GitCompareArrows className="w-4 h-4 text-amber-300" />
          Historial comparativo · {mesFiltro}
        </span>
        <label className="flex items-center gap-2 text-[10px] font-bold text-neutral-300">
          Mes del listado
          <input
            type="month"
            value={mesFiltro}
            onChange={(e) => onMesChange(e.target.value)}
            className="bg-neutral-700 border border-neutral-600 rounded-lg px-2 py-1.5 text-[10px] font-bold text-white"
          />
        </label>
      </div>

      <div className="px-4 sm:px-5 py-4 bg-gray-50 border-b border-gray-100 shrink-0">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <ResumenCelda label="Ingresos mes (aport.)" valor={totalIngresos} positivo compacto />
          <ResumenCelda label="Egresos mes (retiros)" valor={totalEgresos} positivo={false} compacto />
          <ResumenCelda
            label="Utilidad operativa"
            valor={utilidadMes}
            positivo={utilidadMes >= 0}
            destacado
            compacto
          />
          <div className="rounded-xl p-3 sm:p-4 bg-white border border-gray-100 col-span-2 lg:col-span-1">
            <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">
              Movimientos del mes
            </p>
            <p className="text-lg sm:text-xl font-black text-gray-800">{totalMovimientos}</p>
            <p className="text-[10px] text-gray-500 mt-1">
              {registrosPorSeccion.aportacion?.length ?? 0} aport. ·{' '}
              {registrosPorSeccion.retiro_efectivo?.length ?? 0} retiros
            </p>
          </div>
        </div>

        {volumenTotal > 0 && (
          <div className="mt-4 space-y-2">
            <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider">
              <span className="text-betis-green">Aportaciones {formatMonto(totalAportaciones)}</span>
              <span className="text-red-500">Retiros {formatMonto(totalRetiros)}</span>
            </div>
            <div className="h-2.5 rounded-full bg-gray-200 overflow-hidden flex">
              <div
                className="h-full bg-betis-green transition-all"
                style={{ width: `${pctAportaciones}%` }}
              />
              <div className="h-full bg-red-500 flex-1" />
            </div>
          </div>
        )}
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-4 p-4 sm:p-5 min-h-0 bg-white">
        {secciones.map((s) => (
          <div
            key={s}
            className="flex flex-col min-h-[280px] lg:min-h-0 lg:h-full rounded-xl border border-gray-200 overflow-hidden shadow-sm"
          >
            <TablaSeccion
              seccion={s}
              registros={registrosPorSeccion[s] || []}
              total={totalesPorSeccion[s] || 0}
              loading={loading}
              expandida
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function TablaSeccion({
  seccion,
  registros,
  total,
  loading,
  expandida = false,
}: {
  seccion: SeccionContable;
  registros: RegistroFinanciero[];
  total: number;
  loading: boolean;
  expandida?: boolean;
}) {
  const config = SECCIONES_CONTABLES[seccion];

  return (
    <div className={`flex flex-col ${expandida ? 'h-full min-h-0' : 'min-h-[200px]'}`}>
      <div
        className={`text-white px-4 py-2.5 flex justify-between items-center shrink-0 ${
          config.esIngreso ? 'bg-emerald-800' : 'bg-red-800'
        }`}
      >
        <span className="text-xs font-black uppercase tracking-wider">{config.titulo}</span>
        <span className="text-[10px] font-bold text-white/80">
          {registros.length} reg. · {formatMonto(total)}
        </span>
      </div>

      <div className={`overflow-x-auto ${expandida ? 'flex-1 min-h-0 overflow-y-auto' : 'flex-1'}`}>
        <table className="w-full text-[10px]">
          <thead>
            <tr className="bg-gray-100 text-gray-500 uppercase tracking-wider">
              <th className="px-2 py-1.5 text-left font-bold w-10">Día</th>
              {config.campos.clave && <th className="px-2 py-1.5 text-left font-bold w-12">Clave</th>}
              {config.campos.nombre && <th className="px-2 py-1.5 text-left font-bold">Nombre</th>}
              <th className="px-2 py-1.5 text-left font-bold">Concepto</th>
              {config.campos.recibo && <th className="px-2 py-1.5 text-left font-bold w-16">Recibo</th>}
              {config.campos.responsable && <th className="px-2 py-1.5 text-left font-bold">Resp.</th>}
              <th className="px-2 py-1.5 text-right font-bold w-20">$</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                  Cargando...
                </td>
              </tr>
            ) : registros.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                  Sin registros este mes
                </td>
              </tr>
            ) : (
              registros.map((r, i) => (
                <tr
                  key={r.id}
                  className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}
                >
                  <td className="px-2 py-1.5 font-mono font-bold text-gray-500">
                    {formatDia(r.fecha)}
                  </td>
                  {config.campos.clave && (
                    <td className="px-2 py-1.5 font-mono text-gray-600">{r.clave || '—'}</td>
                  )}
                  {config.campos.nombre && (
                    <td className="px-2 py-1.5 truncate max-w-[100px]">{r.nombre || '—'}</td>
                  )}
                  <td className="px-2 py-1.5 truncate max-w-[120px]">{r.concepto}</td>
                  {config.campos.recibo && (
                    <td className="px-2 py-1.5 font-mono">{r.recibo || '—'}</td>
                  )}
                  {config.campos.responsable && (
                    <td className="px-2 py-1.5 truncate max-w-[80px]">{r.responsable || '—'}</td>
                  )}
                  <td
                    className={`px-2 py-1.5 text-right font-black ${
                      config.esIngreso ? 'text-betis-green' : 'text-red-500'
                    }`}
                  >
                    {formatMonto(r.monto)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr className="bg-gray-200 font-black">
              <td
                colSpan={
                  1 +
                  (config.campos.clave ? 1 : 0) +
                  (config.campos.nombre ? 1 : 0) +
                  1 +
                  (config.campos.recibo ? 1 : 0) +
                  (config.campos.responsable ? 1 : 0)
                }
                className="px-2 py-2 text-right uppercase text-[9px] tracking-wider text-gray-600"
              >
                Total
              </td>
              <td
                className={`px-2 py-2 text-right ${
                  config.esIngreso ? 'text-betis-green' : 'text-red-500'
                }`}
              >
                {formatMonto(total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
