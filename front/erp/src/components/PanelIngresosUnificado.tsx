/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Ingresos unificados: pago por alumno + ingreso operativo + libro combinado.
 */

import { useState, useEffect, useCallback, useMemo, useRef, type FormEvent } from 'react';
import { User, Grupo, Jugador, MovimientoAlumno, TipoMovimiento, AppView } from '../types';
import { ApiService } from '../api';
import AdeudosMensualesPanel from './AdeudosMensualesPanel';
import {
  formDesdeUltimoPago,
  historialPagosDeMovimientos,
  enriquecerMovimientosAcademiaConNotas,
  filasHistorialPagosAcademia,
} from '../utils/buscarAlumnosPagos';
import {
  formatFechaPago,
  labelMetodoPago,
  agruparDescuentosPorFecha,
} from '../utils/historialPagosDisplay';
import HistorialPagosTabla, { type FilaHistorialPago } from './HistorialPagosTabla';
import CancelarPagoModal, { type CancelarPagoTarget } from './CancelarPagoModal';
import AprobarDescuentoModal, { type AprobarDescuentoContext } from './AprobarDescuentoModal';
import ErrorAlertModal, { mensajeErrorPago } from './ErrorAlertModal';
import NotasPagoInscritoPanel from './NotasPagoInscritoPanel';
import CobroMultipleLineas, { type SugerenciaLineaCobro } from './CobroMultipleLineas';
import SelectorConceptosPorClasificacion from './SelectorConceptosPorClasificacion';
import { clasificacionDeClave } from '../utils/clavesIngresoCatalogo';
import DescuentosCobroEditor from './DescuentosCobroEditor';
import CobroDeudaAcordeon from './CobroDeudaAcordeon';
import {
  esInscripcionTardiaAcademia,
  requiereLlaveDescuentoTardio,
} from '../utils/inscripcionTardia';
import { canGenerarClavesCancelacion } from '../utils/permisos';
import type { DeudaCobro } from '../api/deudaCobroMappers';
import {
  deudaCoincidePayload,
  deudaCobroCobrable,
  deudaCoincideConcepto,
  deudaCobroDesdeNotaGrupo,
  deudaExistenteParaPayload,
  deduplicarDeudasGrupoResumen,
  deudasGrupoParaCobro,
} from '../api/deudaCobroMappers';
import type { CrearDeudaCobroPayload } from '../api/services/deudaCobroService';
import type { NotaPago } from '../api/notasPagoMappers';
import {
  calcularMontoSugerido,
  formatMonto,
  getLocalTodayISO,
  METODOS_PAGO,
  CONCEPTOS_DESCUENTO,
  CONCEPTOS_PAGO,
  filtrarConceptosPagoAcademia,
  type ConceptoPreset,
} from '../constants/pagos';
import {
  brutoParaTarifaOperativa,
  descuentoParaTarifaOperativa,
  descuentosAcademiaOperativos,
  tarifaOperativaPorConceptoId,
} from '../utils/academiaTarifasOperativas';
import { sedePermitePrecargaPagos } from '../utils/sedePrecargaPagos';

function conceptoAcademiaDesdePreset(preset: ConceptoPreset | undefined): CrearDeudaCobroPayload['conceptoAcademia'] {
  const clave = preset?.clave?.toUpperCase();
  if (clave === 'ACA') return 'MENSUALIDAD';
  if (clave === 'REG') return 'INSCRIPCION';
  if (clave === 'UNI') return 'UNIFORME';
  if (clave === 'SAN') return 'SANCION';
  return 'OTRO';
}

function esConceptoLigaLocalTexto(label: string | null | undefined): boolean {
  const t = (label ?? '').trim().toLowerCase();
  return t === 'liga local' || t === 'liga' || t.startsWith('liga ');
}

function esDeudaLigaLocal(d: Pick<DeudaCobro, 'conceptoTexto' | 'concepto' | 'conceptoAcademia'>): boolean {
  if (esConceptoLigaLocalTexto(d.conceptoTexto) || esConceptoLigaLocalTexto(d.concepto)) {
    return true;
  }
  const acad = (d.conceptoAcademia ?? '').trim().toUpperCase();
  return acad === 'LIGA_LOCAL' || acad === 'LIG';
}
import { useConceptosIngresoModulo, useMontosClaveIngresoSede } from '../hooks/useConceptosIngresoModulo';
import {
  totalLineasCobro,
  totalBrutoLineasCobro,
  enlazarNotaUnificadaEnHistorial,
  lineasParaRegistrarConDescuento,
  analizarLineasCobroMultiple,
  resumenEstadosCobroMultiple,
  sincronizarMontosAPagarTrasDescuento,
  lineaCobroActiva,
  procesarExcedenteLineasCobroAcademia,
  distribuirMontoClienteEnLineasCobro,
  firmaEstructuraLineasCobro,
  lineasPlantillaCobro,
  excedenteGlobalCobroMultiple,
  hayMensualidadSeleccionadaEnPlantilla,
  previewMensualidadesDesdeLineasCobro,
  lineasCobroDesdeNotasEmitidas,
  pagosMensualidadDesdeCredito,
  montoReferenciaLineaCobro,
  type LineaCobroMultiple,
} from '../utils/cobroMultiple';
import {
  descuentosPorLineaMap,
  itemsDescuentoEnLinea,
  itemsDescuentoValidos,
  motivoDescuentosCombinado,
  nuevoItemDescuentoCobro,
  primerTipoDescuentoId,
  totalDescuentosCobro,
  type ItemDescuentoCobro,
} from '../utils/descuentosCobro';
import {
  getFieldErrors,
  movimientoFormSchema,
  MovimientoFormValues,
} from '../schemas/movimientoSchema';
import {
  debeMarcarAlCorrienteTrasPago,
  labelEstatusPago,
  estatusPagoEfectivo,
  clasesBadgeEstatusPago,
  resumenObligacionMensual,
} from '../utils/pagosAlumno';
import { ResumenAdeudosAlumno, resumenMesDesdeAdeudos, labelMesAdeudo, mesesAdeudoAlumno, mesAdeudoMasAntiguo } from '../utils/adeudosAlumno';
import {
  conceptoCoberturaMesAcademia,
  conceptoSugeridoCoberturaMensualidades,
  conceptoSugeridoCoberturaPago,
  esFinDeMesParaAlta,
  esMesAnticipoAcademia,
  isoMesLocal,
  listarMesesDesdeHasta,
  mesCobroDefaultNuevoAlumno,
  mesSiguienteCobro,
  previewCoberturaMensualidades,
  previewCoberturaPagoAlumno,
  textoResumenCoberturaMensualidades,
  textoResumenCoberturaPago,
} from '../utils/mesCobroAcademia';
import { suscribirDescuentosAcademia } from '../utils/descuentosEventos';
import {
  esMensualidadAcademia,
  montoBrutoDeudaAcademia,
  montoMesAcademiaSeleccionado,
  netoDeudaDesdeBruto,
} from '../utils/deudaCobroBruto';
import {
  buildDesgloseAdeudoAcademia,
  fusionarDeudasGrupoAcademia,
  listarDeudasGrupoAcademia,
  PREFIJO_DEUDA_GRUPO,
  LINEA_ADEUDO_TOTAL,
  lineasCobroDesdeDesgloseAdeudo,
  buildLineaConceptoPaso1,
  mergeLineasDescuentoAcademia,
  aplicacionDescuentoDesdeLineaAdeudo,
  repartoDescuentoDeudaTotal,
  PREFIJO_CONCEPTO_PASO,
} from '../utils/adeudoTicketAcademia';
import { canGestionarJugadores, canVerGerenciaCatalogos } from '../utils/permisosCatalogo';
import { setCatalogoJugadorFocus } from '../utils/catalogoFocus';
import {
  guardarHabitoCobroAlumno,
  habitoCobroConfiable,
  leerHabitoCobroAlumno,
  type HabitoCobroAlumno,
} from '../utils/habitoCobroAlumno';
import {
  UserRound,
  Save,
  RotateCcw,
  DollarSign,
  Percent,
  Tag,
  Calendar,
  Shield,
  CreditCard,
  AlertCircle,
  Sparkles,
  CheckCircle2,
  Loader2,
  Pencil,
  Printer,
  ChevronDown,
  History,
  StickyNote,
  SlidersHorizontal,
} from 'lucide-react';
import type { SeleccionAlumnoPagos } from './BuscadorAlumnoPagos';
import { imprimirEstadoCuentaAlumno } from '../utils/imprimirEstadoCuenta';

interface PanelIngresosUnificadoProps {
  user: User;
  sedeId: string;
  /** Nombre de sede (para habilitar precarga Naval). */
  sedeNombre?: string;
  grupoId: string;
  grupos: Grupo[];
  tarifaMensual: number;
  showMsg: (text: string, type: 'success' | 'error') => void;
  seleccionAlumno?: SeleccionAlumnoPagos | null;
  onPagoRegistrado?: (opts?: { precarga?: boolean }) => void;
  /** En flujo stepper: oculta notas e historial (van en el paso 3). */
  ocultarHistorialYNotas?: boolean;
  /** Cobro desde búsqueda del cajero: prioriza formulario y hábito de pago. */
  modoCobroRapido?: boolean;
  onAlumnoEstatusActualizado?: (jugadorId: string, estatusPago?: string) => void;
  setView?: (view: AppView) => void;
}

function emptyAlumnoForm(
  sedeId: string,
  grupoId: string,
  jugadorId: string,
  responsable: string
): MovimientoFormValues {
  return {
    sedeId,
    grupoId,
    jugadorId,
    tipo: 'pago',
    concepto: 'Mensualidad',
    monto: 0,
    fecha: getLocalTodayISO(),
    notas: '',
    conceptoPresetId: 'aca',
    responsable,
    metodoPago: 'EFECTIVO',
  };
}

export default function PanelIngresosUnificado({
  user,
  sedeId,
  sedeNombre,
  grupoId,
  grupos,
  tarifaMensual,
  showMsg,
  seleccionAlumno,
  onPagoRegistrado,
  ocultarHistorialYNotas = false,
  modoCobroRapido = false,
  onAlumnoEstatusActualizado,
  setView,
}: PanelIngresosUnificadoProps) {
  const permitePrecargaNaval = sedePermitePrecargaPagos(sedeNombre);
  const [modoPrecargaNaval, setModoPrecargaNaval] = useState(true);
  const puedeEditarJugador =
    Boolean(setView) && canGestionarJugadores(user) && canVerGerenciaCatalogos(user);
  const puedeJustificarLiga = canGestionarJugadores(user);
  const seleccionAplicadaRef = useRef<number | null>(null);
  const submitEnCursoRef = useRef(false);
  const ultimoJugadorAdeudoRef = useRef<string | null>(null);
  const ultimaFirmaDescSyncRef = useRef('');
  const onAlumnoEstatusRef = useRef(onAlumnoEstatusActualizado);
  onAlumnoEstatusRef.current = onAlumnoEstatusActualizado;
  const [precargaUltimoPago, setPrecargaUltimoPago] = useState<MovimientoAlumno | null>(null);
  const [habitoCobro, setHabitoCobro] = useState<HabitoCobroAlumno | null>(null);
  const [detalleCobroAbierto, setDetalleCobroAbierto] = useState(false);
  const [historialAlumno, setHistorialAlumno] = useState<MovimientoAlumno[]>([]);
  const [notasRefreshKey, setNotasRefreshKey] = useState(0);
  const [alumnoActivo, setAlumnoActivo] = useState<{
    jugadorId: string;
    nombre: string;
    grupoNombre: string;
    estatusPago?: string;
    esPrueba?: boolean;
    activo?: boolean;
    ligaLocalPerdonada?: boolean;
  } | null>(null);
  const [togglingLigaPerdon, setTogglingLigaPerdon] = useState(false);
  const [jugadores, setJugadores] = useState<Jugador[]>([]);
  const [movimientos, setMovimientos] = useState<MovimientoAlumno[]>([]);
  const [form, setForm] = useState<MovimientoFormValues>(() =>
    emptyAlumnoForm(sedeId, grupoId, '', user.nombre)
  );
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof MovimientoFormValues, string>>
  >({});
  const [loadingJugadores, setLoadingJugadores] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [libroRefresh, setLibroRefresh] = useState(0);
  const [movimientosAlumnoActivo, setMovimientosAlumnoActivo] = useState<MovimientoAlumno[]>([]);
  const [resumenAdeudos, setResumenAdeudos] = useState<ResumenAdeudosAlumno | null>(null);
  const [deudasGrupoAlumno, setDeudasGrupoAlumno] = useState<DeudaCobro[]>([]);
  const [deudaActiva, setDeudaActiva] = useState<DeudaCobro | null>(null);
  const [cargandoDeudasGrupo, setCargandoDeudasGrupo] = useState(false);
  const [loadingAdeudos, setLoadingAdeudos] = useState(false);
  const [descuentosCatalogo, setDescuentosCatalogo] = useState<ConceptoPreset[]>([]);
  const [aplicarDescuento, setAplicarDescuento] = useState(false);
  const [tipoJustificacionDesc, setTipoJustificacionDesc] = useState<
    '' | 'PERMISO' | 'LESION' | 'INGRESO_TARDIO'
  >('');
  const [comentariosJustificacionDesc, setComentariosJustificacionDesc] = useState('');
  const [itemsDescuento, setItemsDescuento] = useState<ItemDescuentoCobro[]>([]);
  const [cobroMultiple, setCobroMultiple] = useState(false);
  const [lineasCobro, setLineasCobro] = useState<LineaCobroMultiple[]>([]);
  const [montoClienteMultiple, setMontoClienteMultiple] = useState(0);
  const firmaLineasCobroRef = useRef('');
  /** Mes de adeudo a pagar (YYYY-MM). Null = cascada desde el mes más antiguo. */
  const [mesAPagar, setMesAPagar] = useState<string | null>(null);
  const defaultMesAlumnoRef = useRef<string | null>(null);
  const conceptoAutoCoberturaRef = useRef<string | null>(null);
  const ultimaFirmaAutoMontoRef = useRef('');
  const [cancelarTarget, setCancelarTarget] = useState<CancelarPagoTarget | null>(null);
  const [pagoError, setPagoError] = useState<string | null>(null);
  const [aprobarDescOpen, setAprobarDescOpen] = useState(false);
  const [aprobarDescCtx, setAprobarDescCtx] = useState<AprobarDescuentoContext | null>(null);
  const claveDescuentoRef = useRef<string | null>(null);
  const submitPendienteTrasLlaveRef = useRef(false);
  const puedeGenerarLlavesDesc = canGenerarClavesCancelacion(user);
  const inscripcionTardiaAcademia = esInscripcionTardiaAcademia(form.fecha);
  const refrescarDeudasGrupoAlumno = useCallback(
    async (jugadorId: string, deudaReciente?: DeudaCobro | null): Promise<DeudaCobro[]> => {
      setCargandoDeudasGrupo(true);
      try {
        let lista: DeudaCobro[] | null = null;
        try {
          lista = await listarDeudasGrupoAcademia(jugadorId);
        } catch {
          lista = null;
        }

        let fusionadas: DeudaCobro[] = [];
        setDeudasGrupoAlumno((prev) => {
          const base = lista ?? prev;
          fusionadas = fusionarDeudasGrupoAcademia(base, deudaReciente);
          return fusionadas;
        });

        const activa =
          deudaReciente && deudaCobroCobrable(deudaReciente)
            ? deudaReciente
            : fusionadas.find(deudaCobroCobrable) ?? null;
        setDeudaActiva(activa);
        return fusionadas;
      } finally {
        setCargandoDeudasGrupo(false);
      }
    },
    []
  );

  // Academia: siempre ofrecer cancelar en historial (la clave de gerencia autoriza el efecto).
  const puedeCancelar = true;

  const recargarHistorialAlumno = useCallback(async () => {
    if (!form.jugadorId) return;
    try {
      const [movsRaw, notas, unificadas] = await Promise.all([
        ApiService.getMovimientos(form.jugadorId),
        ApiService.listNotasPago({
          alumnoId: form.jugadorId,
          origen: 'ACADEMIA',
          tipoComprobante: 'PAGO',
        }).catch(() => [] as NotaPago[]),
        ApiService.listNotasUnificadas({
          alumnoId: form.jugadorId,
          origen: 'ACADEMIA',
          tipoComprobante: 'PAGO',
        }).catch(() => [] as NotaPago[]),
      ]);
      // Preferir NPU en el historial: enlaza movimientos a la nota unificada.
      const notasConUni = notas.map((n) => {
        if (n.notaUnificada?.id) return n;
        const uni = unificadas.find(
          (u) =>
            u.notasFuenteIds?.includes(n.id) ||
            u.notasFuenteFolios?.includes((n.folio || '').trim())
        );
        return uni
          ? {
              ...n,
              notaUnificada: { id: uni.id, folio: uni.folio, tipoComprobante: uni.tipoComprobante },
            }
          : n;
      });
      const movs = enriquecerMovimientosAcademiaConNotas(movsRaw, notasConUni);
      setHistorialAlumno(historialPagosDeMovimientos(movs));
      setMovimientosAlumnoActivo(movs);
    } catch {
      /* ignore */
    }
  }, [form.jugadorId]);

  const handleSolicitarCancelarPago = useCallback((fila: FilaHistorialPago) => {
    setCancelarTarget({
      pagoId: fila.pagoIds?.[0] ?? fila.id,
      pagoIds: fila.pagoIds,
      tipo: 'ACADEMIA',
      monto: fila.monto,
      fecha: fila.fecha,
      concepto: fila.concepto,
    });
  }, []);

  // Catálogo de tipos de descuento de la sede (GET /descuentos/tipos?sedeId=).
  const cargarDescuentosCatalogo = useCallback(async () => {
    try {
      const [tipos, informe] = await Promise.all([
        ApiService.getTiposDescuento(sedeId),
        ApiService.getDescuentosMontos(sedeId).catch(() => ({ montos: [] })),
      ]);
      const montoPorTipo = new Map(
        (informe.montos || []).map((m) => [m.tipoDescuentoId, m])
      );
      const presets: ConceptoPreset[] = tipos
        .filter((t) => t.activo !== false)
        .map((t) => {
          const cfg = montoPorTipo.get(t.id);
          const preset: ConceptoPreset = {
            id: t.id,
            label: t.descripcion || t.codigo,
            clave: t.codigo,
          };
          if (cfg) {
            if (cfg.modoDescuento === 'PORCENTAJE') {
              preset.porcentajeMensualidad = cfg.monto;
            } else {
              preset.montoSugerido = cfg.monto;
            }
          }
          return preset;
        });
      // Tarifas operativas (Pago efectivo, Cat, Hermanos, Bimestre) + otro genérico.
      const operativos = descuentosAcademiaOperativos();
      const idsOp = new Set(operativos.map((o) => o.id));
      const labelsOp = new Set(operativos.map((o) => o.label.trim().toLowerCase()));
      const sinDuplicar = presets.filter(
        (p) => !idsOp.has(p.id) && !labelsOp.has(p.label.trim().toLowerCase())
      );
      setDescuentosCatalogo([
        ...operativos,
        ...sinDuplicar,
        { id: 'otro-descuento', label: 'Otro descuento' },
      ]);
    } catch {
      setDescuentosCatalogo([]);
    }
  }, [sedeId]);

  useEffect(() => {
    void cargarDescuentosCatalogo();
  }, [cargarDescuentosCatalogo]);

  // Mostrar automáticamente los nuevos tipos creados en Gerencia → Catálogos.
  useEffect(
    () => suscribirDescuentosAcademia(() => void cargarDescuentosCatalogo()),
    [cargarDescuentosCatalogo]
  );

  // Conceptos de pago (mensualidad, etc.) + claves nuevas de Gerencia + montos sede.
  const { tarifaMensualAca } = useMontosClaveIngresoSede(sedeId);
  const tarifaEfectiva = tarifaMensualAca ?? tarifaMensual;
  const conceptosPagoRaw =
    useConceptosIngresoModulo(CONCEPTOS_PAGO, { modulo: 'ACADEMIA' }) ?? CONCEPTOS_PAGO;
  const conceptosPago = useMemo(
    () => filtrarConceptosPagoAcademia(conceptosPagoRaw),
    [conceptosPagoRaw]
  );
  const conceptosDe = useCallback(
    (_tipo: TipoMovimiento = 'pago'): ConceptoPreset[] => conceptosPago,
    [conceptosPago]
  );

  const esConceptoMensualidad = useMemo(
    () => esMensualidadAcademia(conceptosPago.find((c) => c.id === form.conceptoPresetId)),
    [conceptosPago, form.conceptoPresetId]
  );

  const descuentosDisponibles =
    descuentosCatalogo.length > 0 ? descuentosCatalogo : CONCEPTOS_DESCUENTO;

  const grupoActivo = useMemo(() => grupos.find((g) => g.id === grupoId), [grupos, grupoId]);
  const mesActual = getLocalTodayISO().slice(0, 7);

  const patchForm = useCallback(
    (patch: Partial<MovimientoFormValues>, clear: (keyof MovimientoFormValues)[] = []) => {
      setForm((prev) => ({ ...prev, ...patch }));
      if (clear.length) {
        setFieldErrors((prev) => {
          const next = { ...prev };
          clear.forEach((k) => delete next[k]);
          return next;
        });
      }
    },
    []
  );

  const recargarMovimientos = useCallback(async () => {
    if (!grupoId) {
      setMovimientos([]);
      return;
    }
    try {
      const movs = await ApiService.getMovimientos(undefined, grupoId);
      setMovimientos(movs);
    } catch {
      setMovimientos([]);
    }
  }, [grupoId]);

  useEffect(() => {
    void recargarMovimientos();
  }, [recargarMovimientos, libroRefresh]);

  useEffect(() => {
    if (!grupoId) {
      setJugadores([]);
      return;
    }
    setLoadingJugadores(true);
    ApiService.getJugadores(grupoId)
      .then(setJugadores)
      .catch(() => setJugadores([]))
      .finally(() => setLoadingJugadores(false));
  }, [grupoId]);

  const limpiarAlumnoSeleccionado = useCallback(() => {
    setForm(emptyAlumnoForm(sedeId, grupoId, '', user.nombre));
    setAlumnoActivo(null);
    setHistorialAlumno([]);
    setMovimientosAlumnoActivo([]);
    setPrecargaUltimoPago(null);
    setHabitoCobro(null);
    setDetalleCobroAbierto(false);
    setResumenAdeudos(null);
    setDeudasGrupoAlumno([]);
    setDeudaActiva(null);
    setCobroMultiple(false);
    setLineasCobro([]);
    setMontoClienteMultiple(0);
    firmaLineasCobroRef.current = '';
    setMesAPagar(null);
    setAplicarDescuento(false);
    setItemsDescuento([]);
    ultimoJugadorAdeudoRef.current = null;
    seleccionAplicadaRef.current = null;
    ultimaFirmaAutoMontoRef.current = '';
  }, [sedeId, grupoId, user.nombre]);

  const aplicarMontoAdeudo = useCallback(
    (total: number) => {
      if (form.tipo === 'pago') {
        patchForm({ monto: total });
      }
    },
    [form.tipo, patchForm]
  );

  const cargarAdeudosAlumno = useCallback(
    async (jugadorId: string, autoMonto = false): Promise<ResumenAdeudosAlumno | null> => {
      if (!jugadorId) {
        setResumenAdeudos(null);
        return null;
      }
      setLoadingAdeudos(true);
      try {
        const resumen = await ApiService.getAdeudosMensualesAlumno(jugadorId, {
          mesHasta: mesActual,
          ...(tarifaEfectiva > 0 ? { tarifaMensual: tarifaEfectiva } : {}),
        });
        setResumenAdeudos(resumen);
        // Fuente de verdad: adeudos. No depender de alumnoActivo (puede llegar después).
        const efectivo = estatusPagoEfectivo(
          undefined,
          resumen.totalAdeudoPendiente,
          resumen.saldoAFavor
        );
        setJugadores((prev) =>
          prev.map((j) => {
            if (j.id !== jugadorId) return j;
            if (j.estatusPago === 'PAUSA_AUTORIZADA') return j;
            return efectivo ? { ...j, estatusPago: efectivo } : j;
          })
        );
        setAlumnoActivo((prev) => {
          if (prev?.jugadorId !== jugadorId) return prev;
          if (prev.estatusPago === 'PAUSA_AUTORIZADA') return prev;
          return efectivo ? { ...prev, estatusPago: efectivo } : prev;
        });
        if (efectivo) {
          onAlumnoEstatusRef.current?.(jugadorId, efectivo);
        }
        if (autoMonto || ultimoJugadorAdeudoRef.current !== jugadorId) {
          ultimoJugadorAdeudoRef.current = jugadorId;
          // El monto total (mensualidad + conceptos) lo fija useEffect(totalDeudaCombinada).
        }
        return resumen;
      } catch {
        setResumenAdeudos(null);
        return null;
      } finally {
        setLoadingAdeudos(false);
      }
    },
    [mesActual, aplicarMontoAdeudo, tarifaEfectiva]
  );

  const handlePagoCancelado = useCallback(
    async (mensaje?: string) => {
      setCancelarTarget(null);
      showMsg(mensaje || 'Pago cancelado correctamente.', 'success');
      setLibroRefresh((n) => n + 1);
      setNotasRefreshKey((n) => n + 1);
      await recargarHistorialAlumno();
      await recargarMovimientos();
      if (form.jugadorId) {
        try {
          await Promise.all([
            cargarAdeudosAlumno(form.jugadorId, true),
            refrescarDeudasGrupoAlumno(form.jugadorId),
          ]);
        } catch {
          /* ignore */
        }
      }
    },
    [
      showMsg,
      recargarHistorialAlumno,
      recargarMovimientos,
      form.jugadorId,
      cargarAdeudosAlumno,
      refrescarDeudasGrupoAlumno,
    ]
  );

  const handleToggleLigaLocalPerdonada = useCallback(async () => {
    if (!alumnoActivo?.jugadorId || togglingLigaPerdon) return;
    const jugadorId = alumnoActivo.jugadorId;
    const anterior = alumnoActivo.ligaLocalPerdonada === true;
    // Off = perdonada (true); On = se cobra (false)
    const siguiente = !anterior;
    setTogglingLigaPerdon(true);
    setAlumnoActivo((prev) =>
      prev?.jugadorId === jugadorId ? { ...prev, ligaLocalPerdonada: siguiente } : prev
    );
    try {
      const actualizado = await ApiService.updateJugador(jugadorId, {
        ligaLocalPerdonada: siguiente,
      });
      const efectivo = actualizado.ligaLocalPerdonada === true;
      setAlumnoActivo((prev) =>
        prev?.jugadorId === jugadorId ? { ...prev, ligaLocalPerdonada: efectivo } : prev
      );
      setJugadores((prev) =>
        prev.map((j) =>
          j.id === jugadorId ? { ...j, ligaLocalPerdonada: efectivo } : j
        )
      );
      await Promise.all([
        cargarAdeudosAlumno(jugadorId, true),
        refrescarDeudasGrupoAlumno(jugadorId),
      ]);
      showMsg(
        efectivo
          ? 'Liga Local perdonada: ya no se cobra a este alumno.'
          : 'Liga Local activa: se vuelve a cobrar la deuda.',
        'success'
      );
    } catch (err) {
      setAlumnoActivo((prev) =>
        prev?.jugadorId === jugadorId ? { ...prev, ligaLocalPerdonada: anterior } : prev
      );
      showMsg(
        err instanceof Error ? err.message : 'No se pudo actualizar el perdón de Liga Local.',
        'error'
      );
    } finally {
      setTogglingLigaPerdon(false);
    }
  }, [
    alumnoActivo,
    togglingLigaPerdon,
    cargarAdeudosAlumno,
    refrescarDeudasGrupoAlumno,
    showMsg,
  ]);

  useEffect(() => {
    if (!seleccionAlumno) return;
    if (seleccionAplicadaRef.current === seleccionAlumno.key) {
      // Misma selección: el padre pudo actualizar el estatus tras calcular adeudos.
      // El switch de Liga Local lo mantiene el estado local / ficha al reabrir (key nueva).
      setAlumnoActivo((prev) => {
        if (!prev || prev.jugadorId !== seleccionAlumno.jugadorId) return prev;
        if (prev.estatusPago === seleccionAlumno.estatusPago) return prev;
        return { ...prev, estatusPago: seleccionAlumno.estatusPago };
      });
      return;
    }

    seleccionAplicadaRef.current = seleccionAlumno.key;
    const grupoAlumno = seleccionAlumno.grupoId;
    setDetalleCobroAbierto(false);
    setAlumnoActivo({
      jugadorId: seleccionAlumno.jugadorId,
      nombre: seleccionAlumno.nombre,
      grupoNombre: seleccionAlumno.grupoNombre,
      estatusPago: seleccionAlumno.estatusPago,
      esPrueba: seleccionAlumno.esPrueba,
      activo: seleccionAlumno.activo,
      ligaLocalPerdonada: seleccionAlumno.ligaLocalPerdonada === true,
    });
    setHistorialAlumno(seleccionAlumno.historialPagos);
    setMovimientosAlumnoActivo(seleccionAlumno.movimientosAlumno);
    const ultimo = seleccionAlumno.ultimoPago;
    const tieneHistorial = seleccionAlumno.historialPagos.length > 0;
    const habito = leerHabitoCobroAlumno(seleccionAlumno.jugadorId);
    setHabitoCobro(habito);
    const usarHabito = habitoCobroConfiable(habito);
    if (tieneHistorial && ultimo) {
      setPrecargaUltimoPago(ultimo);
      const base = formDesdeUltimoPago(ultimo, {
        sedeId,
        grupoId: grupoAlumno,
        jugadorId: seleccionAlumno.jugadorId,
        responsableDefault: user.nombre,
      });
      if (usarHabito && habito) {
        setForm({
          ...base,
          concepto: habito.concepto || base.concepto,
          monto: habito.monto,
          metodoPago: habito.metodoPago,
        });
      } else {
        setForm(base);
      }
    } else if (usarHabito && habito) {
      setPrecargaUltimoPago(null);
      setForm({
        ...emptyAlumnoForm(sedeId, grupoAlumno, seleccionAlumno.jugadorId, user.nombre),
        concepto: habito.concepto,
        monto: habito.monto,
        metodoPago: habito.metodoPago,
      });
    } else {
      setPrecargaUltimoPago(null);
      setForm(emptyAlumnoForm(sedeId, grupoAlumno, seleccionAlumno.jugadorId, user.nombre));
    }
    if (seleccionAlumno.deudasGrupoAbierta?.length) {
      setDeudasGrupoAlumno(seleccionAlumno.deudasGrupoAbierta);
      setDeudaActiva(seleccionAlumno.deudasGrupoAbierta.find(deudaCobroCobrable) ?? null);
    }
  }, [seleccionAlumno, sedeId, user.nombre]);

  useEffect(() => {
    if (!form.jugadorId) {
      setResumenAdeudos(null);
      setDeudasGrupoAlumno([]);
      setDeudaActiva(null);
      setMesAPagar(null);
      defaultMesAlumnoRef.current = null;
      conceptoAutoCoberturaRef.current = null;
      return;
    }
    setResumenAdeudos(null);
    setMesAPagar(null);
    defaultMesAlumnoRef.current = null;
    conceptoAutoCoberturaRef.current = null;
    void cargarAdeudosAlumno(form.jugadorId, true);
    void refrescarDeudasGrupoAlumno(form.jugadorId);
  }, [form.jugadorId, cargarAdeudosAlumno, refrescarDeudasGrupoAlumno]);

  useEffect(() => {
    if (!form.jugadorId || !(tarifaEfectiva > 0)) return;
    void cargarAdeudosAlumno(form.jugadorId, false);
  }, [tarifaEfectiva, form.jugadorId, cargarAdeudosAlumno]);

  // Si el mes elegido ya quedó cubierto, pasar al mes actual (si debe) o al siguiente abierto.
  useEffect(() => {
    if (!mesAPagar || !resumenAdeudos) return;
    const row = mesesAdeudoAlumno(resumenAdeudos).find((m) => m.mes === mesAPagar);
    if (row && row.estado === 'pagado' && row.montoExigible <= 0) {
      const actual = isoMesLocal();
      const pendientes = (resumenAdeudos.meses ?? [])
        .filter((m) => m.montoExigible > 0.009)
        .sort((a, b) => a.mes.localeCompare(b.mes));
      const actualPendiente = pendientes.find((m) => m.mes === actual)?.mes;
      const siguiente = pendientes.find((m) => m.mes >= actual)?.mes;
      setMesAPagar(actualPendiente || siguiente || pendientes[0]?.mes || actual);
    }
  }, [resumenAdeudos, mesAPagar]);

  const seleccionarMesAPagar = useCallback(
    (mes: string | null) => {
      setMesAPagar(mes);
      const presetActual = conceptosPago.find((c) => c.id === form.conceptoPresetId);
      const conservarConcepto = esMensualidadAcademia(presetActual) && Boolean(presetActual);
      const tarifaOp = tarifaOperativaPorConceptoId(presetActual?.id);

      if (!mes) {
        if (tarifaOp) {
          const bruto = brutoParaTarifaOperativa({
            tarifa: tarifaOp,
            tarifaAlumno: tarifaEfectiva > 0 ? tarifaEfectiva : tarifaMensual,
            adeudoBase: resumenAdeudos?.totalAdeudoPendiente ?? 0,
            montoMesSeleccionado: null,
          });
          const descMonto = descuentoParaTarifaOperativa(bruto, tarifaOp.montoNeto);
          const descPreset =
            descuentosDisponibles.find((d) => d.id === tarifaOp.descuentoId) ??
            descuentosAcademiaOperativos().find((d) => d.id === tarifaOp.descuentoId);
          setAplicarDescuento(true);
          setItemsDescuento([
            nuevoItemDescuentoCobro({
              tipoDescuentoId: tarifaOp.descuentoId,
              motivo: descPreset?.label ?? tarifaOp.label,
              monto: descMonto,
              lineaId: LINEA_ADEUDO_TOTAL,
            }),
          ]);
          patchForm(
            {
              monto: tarifaOp.montoNeto,
              ...(conservarConcepto
                ? { concepto: presetActual!.label, conceptoPresetId: presetActual!.id }
                : { concepto: 'Mensualidad', conceptoPresetId: 'aca' }),
            },
            ['monto', 'concepto', 'conceptoPresetId']
          );
          return;
        }
        aplicarMontoAdeudo(resumenAdeudos?.totalAdeudoPendiente ?? tarifaEfectiva);
        if (!conservarConcepto) {
          patchForm({ concepto: 'Mensualidad', conceptoPresetId: 'aca' }, [
            'concepto',
            'conceptoPresetId',
          ]);
        }
        return;
      }

      const row = mesesAdeudoAlumno(resumenAdeudos).find((m) => m.mes === mes);
      const montoMes =
        row && row.montoExigible > 0
          ? row.montoExigible
          : tarifaEfectiva > 0
            ? tarifaEfectiva
            : tarifaMensual;
      const label = row?.mesLabel ?? labelMesAdeudo(mes);

      if (tarifaOp && conservarConcepto) {
        const bruto = brutoParaTarifaOperativa({
          tarifa: tarifaOp,
          tarifaAlumno: tarifaEfectiva > 0 ? tarifaEfectiva : tarifaMensual,
          adeudoBase: montoMes,
          montoMesSeleccionado: montoMes,
        });
        const descMonto = descuentoParaTarifaOperativa(bruto, tarifaOp.montoNeto);
        const descPreset =
          descuentosDisponibles.find((d) => d.id === tarifaOp.descuentoId) ??
          descuentosAcademiaOperativos().find((d) => d.id === tarifaOp.descuentoId);
        setAplicarDescuento(true);
        setItemsDescuento([
          nuevoItemDescuentoCobro({
            tipoDescuentoId: tarifaOp.descuentoId,
            motivo: descPreset?.label ?? tarifaOp.label,
            monto: descMonto,
            lineaId: LINEA_ADEUDO_TOTAL,
          }),
        ]);
        patchForm(
          {
            monto: tarifaOp.montoNeto,
            concepto: `${presetActual!.label} · ${label}`,
            conceptoPresetId: presetActual!.id,
          },
          ['monto', 'concepto', 'conceptoPresetId']
        );
        return;
      }

      aplicarMontoAdeudo(montoMes);
      if (conservarConcepto && presetActual && presetActual.id !== 'aca') {
        patchForm(
          {
            concepto: `${presetActual.label} · ${label}`,
            conceptoPresetId: presetActual.id,
          },
          ['concepto', 'conceptoPresetId']
        );
        return;
      }
      const { concepto } = conceptoCoberturaMesAcademia({
        mes,
        completo: true,
        labelMes: () => label,
      });
      patchForm(
        {
          concepto,
          conceptoPresetId: 'aca',
        },
        ['concepto', 'conceptoPresetId']
      );
    },
    [
      resumenAdeudos,
      aplicarMontoAdeudo,
      patchForm,
      tarifaEfectiva,
      tarifaMensual,
      conceptosPago,
      form.conceptoPresetId,
      descuentosDisponibles,
    ]
  );

  useEffect(() => {
    if (!form.jugadorId) return;
    // Mientras hay una selección pendiente de aplicar, el `form` aún puede
    // referirse al grupo anterior mientras `grupoId` ya cambió al del nuevo
    // alumno. No validar en esa transición para no limpiar la selección recién
    // hecha (provoca que la 2ª búsqueda "no muestre" el alumno).
    if (seleccionAlumno) return;

    if (form.grupoId !== grupoId) {
      limpiarAlumnoSeleccionado();
      return;
    }

    if (loadingJugadores || jugadores.length === 0) return;

    if (!jugadores.some((j) => j.id === form.jugadorId)) {
      limpiarAlumnoSeleccionado();
    }
  }, [
    grupoId,
    jugadores,
    form.jugadorId,
    form.grupoId,
    loadingJugadores,
    limpiarAlumnoSeleccionado,
    seleccionAlumno,
  ]);

  const movimientosResumen = useMemo(() => {
    if (!form.jugadorId) return [];
    const delGrupo = movimientos.filter((m) => m.jugadorId === form.jugadorId);
    if (delGrupo.length > 0) return movimientos;
    return movimientosAlumnoActivo;
  }, [form.jugadorId, movimientos, movimientosAlumnoActivo]);

  const descuentosPorFecha = useMemo(() => {
    if (!form.jugadorId) return new Map<string, { tipo: string; monto: number }>();
    const descuentos = movimientosResumen.filter(
      (m) => m.jugadorId === form.jugadorId && m.tipo === 'descuento'
    );
    return agruparDescuentosPorFecha(descuentos);
  }, [form.jugadorId, movimientosResumen]);

  const historialFilas = useMemo(
    () =>
      filasHistorialPagosAcademia(historialAlumno, {
        descuentosPorFecha,
      }),
    [historialAlumno, descuentosPorFecha]
  );

  const tarifaAlumno = tarifaEfectiva > 0 ? tarifaEfectiva : (resumenAdeudos?.tarifaMensual ?? tarifaMensual);

  const resumenFinanciero = useMemo(() => {
    if (!form.jugadorId) return null;

    // Fuente de verdad: adeudos API (incluye descuento embebido y mesAplicado).
    if (resumenAdeudos) {
      const mesesResumen = mesesAdeudoAlumno(resumenAdeudos);
      if (resumenAdeudos.totalAdeudoPendiente <= 0) {
        const filaRef =
          (mesAPagar && mesesResumen.find((m) => m.mes === mesAPagar)) ||
          mesesResumen.find((m) => m.mes === mesActual) ||
          mesesResumen[mesesResumen.length - 1];
        const montoAPagar = filaRef?.montoAPagar ?? tarifaAlumno;
        return {
          montoAPagar,
          montoPagado: filaRef?.justificacionDescuento
            ? filaRef.montoPagado
            : montoAPagar,
          montoAdeudado: 0,
          totalDescuentos: Math.max(
            0,
            tarifaAlumno - (filaRef?.montoAPagar ?? tarifaAlumno),
            Number(filaRef?.justificacionDescuento?.monto) || 0
          ),
          saldoAFavor: Math.max(
            0,
            Math.round((Number(resumenAdeudos.saldoAFavor) || 0) * 100) / 100
          ),
        };
      }

      const mesConAdeudo =
        mesAdeudoMasAntiguo(resumenAdeudos) ||
        mesAPagar ||
        (mesesResumen.some((m) => m.mes === mesActual) ? mesActual : null) ||
        mesesResumen.find((m) => m.montoExigible > 0)?.mes ||
        resumenAdeudos.mesHasta;
      const desdeApi = resumenMesDesdeAdeudos(resumenAdeudos, mesConAdeudo);
      if (desdeApi) return desdeApi;
    }

    return resumenObligacionMensual(
      form.jugadorId,
      movimientosResumen,
      mesActual,
      tarifaAlumno
    );
  }, [
    form.jugadorId,
    movimientosResumen,
    mesActual,
    tarifaAlumno,
    resumenAdeudos,
    mesAPagar,
  ]);

  const mesSeleccionadoAdeudo = useMemo(() => {
    if (!mesAPagar || !resumenAdeudos) return null;
    return mesesAdeudoAlumno(resumenAdeudos).find((m) => m.mes === mesAPagar) ?? null;
  }, [mesAPagar, resumenAdeudos]);

  const mesesSeleccionables = useMemo(() => {
    const porMes = new Map<
      string,
      {
        mes: string;
        mesLabel: string;
        montoExigible: number;
        esAdeudo: boolean;
        esAnticipo: boolean;
      }
    >();
    const mesActual = isoMesLocal();
    const mesTempDesde = resumenAdeudos?.temporada?.mesDesde;
    const mesTempHasta = resumenAdeudos?.temporada?.mesHasta;
    const enTemporada = (mes: string) => {
      if (mesTempDesde && mes < mesTempDesde) return false;
      if (mesTempHasta && mes > mesTempHasta) return false;
      return true;
    };
    for (const m of resumenAdeudos?.meses ?? []) {
      if (!enTemporada(m.mes)) continue;
      if (m.estado === 'pagado' && m.montoExigible <= 0) continue;
      porMes.set(m.mes, {
        mes: m.mes,
        mesLabel: m.mesLabel,
        montoExigible: m.montoExigible,
        esAdeudo: m.montoExigible > 0 && (m.estado === 'adeudo' || m.estado === 'parcial'),
        esAnticipo: esMesAnticipoAcademia(m.mes, mesActual),
      });
    }
    // Adelantos: mes actual + futuros dentro de temporada (p. ej. octubre y noviembre).
    let horizonteHasta = mesTempHasta && mesTempHasta >= mesActual ? mesTempHasta : mesActual;
    if (!mesTempHasta || mesTempHasta < mesActual) {
      let m = mesActual;
      for (let i = 0; i < 11; i += 1) m = mesSiguienteCobro(m);
      horizonteHasta = m;
    }
    const desdeCobrable = mesTempDesde && mesTempDesde > mesActual ? mesTempDesde : mesActual;
    for (const mes of listarMesesDesdeHasta(desdeCobrable, horizonteHasta)) {
      if (!enTemporada(mes)) continue;
      if (porMes.has(mes)) continue;
      const anticipo = esMesAnticipoAcademia(mes, mesActual);
      porMes.set(mes, {
        mes,
        mesLabel: anticipo ? `Anticipo ${labelMesAdeudo(mes)}` : labelMesAdeudo(mes),
        montoExigible: tarifaAlumno > 0 ? tarifaAlumno : 0,
        esAdeudo: false,
        esAnticipo: anticipo,
      });
    }
    return [...porMes.values()].sort((a, b) => a.mes.localeCompare(b.mes));
  }, [resumenAdeudos, tarifaAlumno]);

  /**
   * Mes destino del pago: el elegido por el cajero, o el mes calendario actual.
   * Solo el excedente (si el pago supera esa deuda) se reparte a otros meses/conceptos.
   */
  const mesInicioCobertura = useMemo(() => {
    if (mesAPagar) return mesAPagar;
    const actual = isoMesLocal();
    const mesTempHasta = resumenAdeudos?.temporada?.mesHasta;
    const filaActual = mesesAdeudoAlumno(resumenAdeudos).find((m) => m.mes === actual);
    if (filaActual && (filaActual.estado === 'pagado' || filaActual.montoExigible <= 0)) {
      const next = mesSiguienteCobro(actual);
      if (mesTempHasta && next > mesTempHasta) return actual;
      return next;
    }
    const def = mesCobroDefaultNuevoAlumno();
    const mesTempDesde = resumenAdeudos?.temporada?.mesDesde;
    if (mesTempDesde && def < mesTempDesde) return mesTempDesde;
    if (mesTempHasta && def > mesTempHasta) return mesTempHasta;
    return def;
  }, [mesAPagar, resumenAdeudos]);

  const necesidadesAdeudoMultiple = useMemo(
    () =>
      (resumenAdeudos?.meses ?? [])
        .filter((m) => m.montoExigible > 0.009 || m.estado === 'parcial' || m.estado === 'adeudo')
        .map((m) => ({
          mes: m.mes,
          monto: m.montoExigible > 0 ? m.montoExigible : tarifaAlumno,
        })),
    [resumenAdeudos, tarifaAlumno]
  );

  const optsExcedenteMultiple = useMemo(
    () => ({
      tarifaMensual: tarifaAlumno,
      necesidades: necesidadesAdeudoMultiple,
      mesInicioAnticipo: mesInicioCobertura,
      labelMes: labelMesAdeudo,
      ...(resumenAdeudos?.temporada?.mesHasta
        ? { mesHastaMax: resumenAdeudos.temporada.mesHasta }
        : {}),
    }),
    [tarifaAlumno, necesidadesAdeudoMultiple, mesInicioCobertura, resumenAdeudos?.temporada?.mesHasta]
  );

  const procesarLineasCobroAcademia = useCallback(
    (lineas: LineaCobroMultiple[], montoCliente?: number) => {
      if (!cobroMultiple || tarifaAlumno <= 0) return lineas;
      return procesarExcedenteLineasCobroAcademia(lineas, {
        ...optsExcedenteMultiple,
        montoCliente: montoCliente ?? montoClienteMultiple,
      });
    },
    [cobroMultiple, tarifaAlumno, optsExcedenteMultiple, montoClienteMultiple]
  );

  const aplicarMontoClienteMultiple = useCallback(
    (monto: number, lineasBase?: LineaCobroMultiple[]) => {
      const montoRedondeado = Math.max(0, Math.round(Number(monto) * 100) / 100);
      setMontoClienteMultiple(montoRedondeado);
      setLineasCobro((prev) => {
        const plantilla = lineasPlantillaCobro(lineasBase ?? prev);
        if (plantilla.length === 0) return prev;
        const distribuidas = distribuirMontoClienteEnLineasCobro(
          plantilla.map((l) => ({ ...l, monto: 0 })),
          montoRedondeado
        );
        return procesarLineasCobroAcademia(distribuidas, montoRedondeado);
      });
    },
    [procesarLineasCobroAcademia]
  );

  const actualizarLineasCobro = useCallback(
    (updater: LineaCobroMultiple[] | ((prev: LineaCobroMultiple[]) => LineaCobroMultiple[])) => {
      setLineasCobro((prev) => {
        const nextRaw = typeof updater === 'function' ? updater(prev) : updater;
        const firmaPrev = firmaEstructuraLineasCobro(prev);
        const firmaNext = firmaEstructuraLineasCobro(nextRaw);
        const estructuraCambio = firmaPrev !== firmaNext;

        if (estructuraCambio && montoClienteMultiple > 0) {
          const plantilla = lineasPlantillaCobro(nextRaw);
          const redist = distribuirMontoClienteEnLineasCobro(
            plantilla.map((l) => ({ ...l, monto: 0 })),
            montoClienteMultiple
          );
          return procesarLineasCobroAcademia(redist, montoClienteMultiple);
        }

        if (estructuraCambio) {
          return nextRaw.filter((l) => !l.meta?.autoGenerada);
        }

        return nextRaw.filter((l) => !l.meta?.autoGenerada);
      });
    },
    [montoClienteMultiple, procesarLineasCobroAcademia]
  );

  useEffect(() => {
    if (!cobroMultiple || lineasCobro.length === 0) {
      firmaLineasCobroRef.current = '';
      return;
    }
    const firma = firmaEstructuraLineasCobro(lineasCobro);
    if (firma === firmaLineasCobroRef.current) return;
    firmaLineasCobroRef.current = firma;

    const ref = totalBrutoLineasCobro(lineasPlantillaCobro(lineasCobro));
    if (montoClienteMultiple > 0) {
      aplicarMontoClienteMultiple(montoClienteMultiple, lineasCobro);
    } else if (ref > 0) {
      aplicarMontoClienteMultiple(ref, lineasCobro);
    }
  }, [cobroMultiple, lineasCobro, aplicarMontoClienteMultiple]);

  // Por defecto: mes actual (no el más antiguo). Sin adeudo del actual, usa el cobrable por alta.
  useEffect(() => {
    if (!form.jugadorId || loadingAdeudos || !resumenAdeudos) return;
    if (defaultMesAlumnoRef.current === form.jugadorId) return;
    defaultMesAlumnoRef.current = form.jugadorId;

    const actual = isoMesLocal();
    const filaActual = mesesAdeudoAlumno(resumenAdeudos).find((m) => m.mes === actual);
    if (filaActual && (filaActual.estado === 'adeudo' || filaActual.estado === 'parcial' || filaActual.montoExigible > 0.009)) {
      seleccionarMesAPagar(actual);
      return;
    }
    if (filaActual && (filaActual.estado === 'pagado' || filaActual.estado === 'justificado' || filaActual.montoExigible <= 0)) {
      const pendiente = mesAdeudoMasAntiguo(resumenAdeudos);
      if (pendiente) {
        seleccionarMesAPagar(pendiente);
        return;
      }
      seleccionarMesAPagar(mesSiguienteCobro(actual));
      return;
    }
    seleccionarMesAPagar(mesCobroDefaultNuevoAlumno());
  }, [
    form.jugadorId,
    loadingAdeudos,
    resumenAdeudos,
    seleccionarMesAPagar,
  ]);

  const montoMesSeleccionado = useMemo(
    () =>
      montoMesAcademiaSeleccionado({
        mesAPagar,
        mesRowExigible: mesSeleccionadoAdeudo?.montoExigible,
        tarifaAlumno,
      }),
    [mesAPagar, mesSeleccionadoAdeudo?.montoExigible, tarifaAlumno]
  );

  const adeudoBase = useMemo(() => {
    if (mesAPagar && montoMesSeleccionado != null && montoMesSeleccionado > 0) {
      return montoMesSeleccionado;
    }
    if (resumenAdeudos && resumenAdeudos.totalAdeudoPendiente > 0) {
      return resumenAdeudos.totalAdeudoPendiente;
    }
    return resumenFinanciero?.montoAdeudado ?? 0;
  }, [mesAPagar, montoMesSeleccionado, resumenAdeudos, resumenFinanciero]);
  const totalLineas = totalLineasCobro(lineasCobro);
  const montoDescuentoNum = aplicarDescuento ? totalDescuentosCobro(itemsDescuento) : 0;

  const creditoCobertura = useMemo(() => {
    if (cobroMultiple) return 0;
    const efectivo = Math.max(0, Number(form.monto) || 0);
    const bono = aplicarDescuento ? Math.max(0, montoDescuentoNum) : 0;
    return Math.round((efectivo + bono) * 100) / 100;
  }, [cobroMultiple, form.monto, aplicarDescuento, montoDescuentoNum]);

  /**
   * Bruto de referencia para cobro simple con descuento/anticipo.
   * Si ya está al corriente, el descuento no inventa un "debe": neto a pagar = 0.
   * Si el bono supera el adeudo actual, se amplía a N × tarifa (anticipo).
   */
  const brutoReferenciaSimple = useMemo(() => {
    if (cobroMultiple) return totalBrutoLineasCobro(lineasCobro);
    if (mesAPagar && montoMesSeleccionado != null && montoMesSeleccionado > 0) {
      return Math.round(montoMesSeleccionado * 100) / 100;
    }
    const tarifa = tarifaAlumno > 0 ? tarifaAlumno : 0;
    if (adeudoBase <= 0) {
      // Al corriente: solo-descuento / anticipo → bruto = descuento ⇒ a pagar 0.
      if (aplicarDescuento && montoDescuentoNum > 0) {
        return Math.round(montoDescuentoNum * 100) / 100;
      }
      return 0;
    }
    let base = adeudoBase;
    if (aplicarDescuento && montoDescuentoNum > 0 && tarifa > 0) {
      if (montoDescuentoNum > base + 0.009) {
        const unidades = Math.max(1, Math.ceil(montoDescuentoNum / tarifa));
        base = tarifa * unidades;
      }
    }
    return Math.round(base * 100) / 100;
  }, [
    cobroMultiple,
    lineasCobro,
    mesAPagar,
    montoMesSeleccionado,
    adeudoBase,
    tarifaAlumno,
    aplicarDescuento,
    montoDescuentoNum,
  ]);

  const presetDeudaSimple = useMemo(
    () => conceptosPago.find((c) => c.id === form.conceptoPresetId),
    [conceptosPago, form.conceptoPresetId]
  );

  /** Concepto del paso 1 (deuda). No usar form.concepto si el paso 2 lo reescribe por cobertura. */
  const conceptoTextoDeudaSimple = useMemo(() => {
    const clave = presetDeudaSimple?.clave?.toUpperCase();
    const esMensualidad = !presetDeudaSimple || clave === 'ACA' || presetDeudaSimple.id === 'aca';
    if (esMensualidad && mesAPagar) {
      const row = mesesAdeudoAlumno(resumenAdeudos).find((m) => m.mes === mesAPagar);
      const label = row?.mesLabel ?? labelMesAdeudo(mesAPagar);
      // Tarifas / conceptos ACA distintos de «Mensualidad»: conservar chip + mes.
      if (presetDeudaSimple && presetDeudaSimple.id !== 'aca') {
        return `${presetDeudaSimple.label} · ${label}`;
      }
      return conceptoCoberturaMesAcademia({
        mes: mesAPagar,
        completo: true,
        labelMes: () => label,
      }).concepto;
    }
    if (presetDeudaSimple?.label) return presetDeudaSimple.label;
    return form.concepto.trim() || 'Pago academia';
  }, [presetDeudaSimple, mesAPagar, resumenAdeudos, form.concepto]);

  /** Bruto para persistir deuda: monto del concepto elegido (mensualidad usa mes/adeudo). */
  const brutoDeudaSimple = useMemo(() => {
    if (cobroMultiple) return 0;
    if (deudaActiva && deudaCobroCobrable(deudaActiva) && deudaActiva.montoBruto > 0) {
      return Math.round(deudaActiva.montoBruto * 100) / 100;
    }
    return montoBrutoDeudaAcademia({
      preset: presetDeudaSimple,
      tarifaAlumno,
      brutoReferenciaAdeudo: brutoReferenciaSimple,
      mesMontoExigible: montoMesSeleccionado,
      mesDirigido: Boolean(mesAPagar),
      montoDescuento: aplicarDescuento ? montoDescuentoNum : 0,
    });
  }, [
    cobroMultiple,
    deudaActiva,
    presetDeudaSimple,
    tarifaAlumno,
    brutoReferenciaSimple,
    montoMesSeleccionado,
    mesAPagar,
    aplicarDescuento,
    montoDescuentoNum,
  ]);

  const totalDeudaGrupoResumen = useMemo(
    () => deduplicarDeudasGrupoResumen(fusionarDeudasGrupoAcademia(deudasGrupoAlumno, deudaActiva)),
    [deudasGrupoAlumno, deudaActiva]
  );

  const desgloseAdeudo = useMemo(
    () => buildDesgloseAdeudoAcademia(resumenAdeudos, totalDeudaGrupoResumen),
    [resumenAdeudos, totalDeudaGrupoResumen]
  );
  const totalDeudaCombinada = desgloseAdeudo.adeudoPendiente;

  const previewCobertura = useMemo(() => {
    if (cobroMultiple || form.tipo !== 'pago' || !form.jugadorId) return null;
    if (creditoCobertura <= 0) return null;
    const conceptos = desgloseAdeudo.otrosConceptos
      .filter((d) => d.monto > 0.009)
      .map((d) => ({
        id: d.mes,
        label: (d.mesLabel ?? d.mes).trim() || 'Concepto',
        monto: d.monto,
      }));
    if (!esConceptoMensualidad && conceptos.length === 0) return null;
    if (tarifaAlumno <= 0 && conceptos.length === 0) return null;
    const necesidades = (resumenAdeudos?.meses ?? [])
      .filter((m) => m.montoExigible > 0.009 || m.estado === 'parcial' || m.estado === 'adeudo')
      .map((m) => ({
        mes: m.mes,
        monto: m.montoExigible > 0 ? m.montoExigible : tarifaAlumno,
      }));
    const mesObjetivo = mesAPagar || mesInicioCobertura || isoMesLocal();
    const needMesSeleccionado =
      necesidades.find((n) => n.mes === mesObjetivo)?.monto ??
      (mesAPagar && montoMesSeleccionado != null && montoMesSeleccionado > 0
        ? montoMesSeleccionado
        : tarifaAlumno > 0
          ? tarifaAlumno
          : null);
    // Exacto/parcial al mes objetivo: no repartir. Solo si supera esa deuda, hay cascada.
    const soloMesSeleccionado =
      needMesSeleccionado != null &&
      needMesSeleccionado > 0.009 &&
      creditoCobertura <= needMesSeleccionado + 0.009;
    const necesidadesPreview = soloMesSeleccionado
      ? [{ mes: mesObjetivo, monto: needMesSeleccionado! }]
      : [
          ...necesidades.filter((n) => n.mes === mesObjetivo),
          ...necesidades.filter((n) => n.mes !== mesObjetivo),
        ];
    const preview = previewCoberturaPagoAlumno({
      credito: creditoCobertura,
      // Conceptos (liga, uniforme, etc.) solo con el excedente tras el mes objetivo.
      conceptos: soloMesSeleccionado ? [] : conceptos,
      tarifa: tarifaAlumno,
      mesInicio: mesObjetivo,
      necesidades: necesidadesPreview,
      labelMes: labelMesAdeudo,
      permitirAnticipo: !soloMesSeleccionado,
      priorizarMes: mesObjetivo,
      ...(resumenAdeudos?.temporada?.mesHasta
        ? { mesHastaMax: resumenAdeudos.temporada.mesHasta }
        : {}),
    });
    if (preview.lineas.length === 0) return null;
    const tieneConceptos = preview.lineas.some((l) => l.tipo === 'concepto');
    const lineasMes = preview.lineas.filter((l) => l.tipo !== 'concepto');
    const mesesCompletos = lineasMes.filter((l) => l.completo).length;
    const tieneParcial = lineasMes.some((l) => !l.completo && l.montoAplicado > 0.009);
    const superaUnMes =
      mesesCompletos > 1 ||
      (mesesCompletos >= 1 && tieneParcial) ||
      (tarifaAlumno > 0 && creditoCobertura > tarifaAlumno + 0.009);
    if (!tieneConceptos && !superaUnMes) return null;
    return preview;
  }, [
    cobroMultiple,
    form.tipo,
    form.jugadorId,
    mesAPagar,
    montoMesSeleccionado,
    esConceptoMensualidad,
    creditoCobertura,
    tarifaAlumno,
    mesInicioCobertura,
    resumenAdeudos,
    desgloseAdeudo.otrosConceptos,
  ]);

  const textoPreviewCobertura = useMemo(() => {
    if (!previewCobertura) return null;
    return textoResumenCoberturaPago(previewCobertura, formatMonto);
  }, [previewCobertura]);

  useEffect(() => {
    if (cobroMultiple || form.tipo !== 'pago') return;
    // Con deuda guardada, el concepto del paso 2 (cobertura) no debe invalidar el paso 1.
    if (deudaActiva && deudaCobroCobrable(deudaActiva)) return;
    if (!previewCobertura) return;
    const sugerido = conceptoSugeridoCoberturaPago(previewCobertura);
    if (!sugerido) return;
    const actual = form.concepto.trim();
    const previoAuto = conceptoAutoCoberturaRef.current;
    if (actual && previoAuto && actual !== previoAuto) return;
    if (actual === sugerido) {
      conceptoAutoCoberturaRef.current = sugerido;
      return;
    }
    if (!actual || actual === previoAuto || /^Mensualidad\b/i.test(actual) || /^Abono\b/i.test(actual)) {
      conceptoAutoCoberturaRef.current = sugerido;
      patchForm({ concepto: sugerido }, ['concepto']);
    }
  }, [previewCobertura, cobroMultiple, form.tipo, form.concepto, patchForm, deudaActiva]);

  const mesAdeudoPorMes = useMemo(() => {
    const map = new Map<string, (typeof resumenAdeudos.meses)[number]>();
    for (const m of resumenAdeudos?.meses ?? []) map.set(m.mes, m);
    return map;
  }, [resumenAdeudos]);

  const totalDescuentosDeudaEmbeddidos = useMemo(() => {
    const tarifaRef = resumenAdeudos?.tarifaMensual ?? tarifaAlumno;
    const descMes = desgloseAdeudo.mensualidades.reduce((s, d) => {
      const fila = mesAdeudoPorMes.get(d.mes);
      if (!fila || tarifaRef <= fila.montoAPagar + 0.009) return s;
      return s + Math.round((tarifaRef - fila.montoAPagar) * 100) / 100;
    }, 0);
    const descGrupo = totalDeudaGrupoResumen.reduce(
      (s, d) => s + Math.max(0, d.montoDescuento),
      0
    );
    return Math.round((descMes + descGrupo) * 100) / 100;
  }, [desgloseAdeudo.mensualidades, mesAdeudoPorMes, resumenAdeudos?.tarifaMensual, tarifaAlumno, totalDeudaGrupoResumen]);

  const netoDeudaSimple = useMemo(
    () =>
      netoDeudaDesdeBruto(
        brutoDeudaSimple,
        aplicarDescuento ? montoDescuentoNum : 0
      ),
    [brutoDeudaSimple, aplicarDescuento, montoDescuentoNum]
  );

  const payloadDeudaAcademia = useMemo((): CrearDeudaCobroPayload | null => {
    if (!form.jugadorId || !sedeId || form.tipo !== 'pago') return null;

    if (cobroMultiple) {
      const plantilla = lineasPlantillaCobro(lineasCobro.filter(lineaCobroActiva));
      if (plantilla.length === 0) return null;
      const bruto = totalBrutoLineasCobro(plantilla);
      if (bruto <= 0 && !(aplicarDescuento && montoDescuentoNum > 0)) return null;
      const brutoEfectivo = bruto > 0 ? bruto : montoDescuentoNum;
      return {
        origen: 'ACADEMIA',
        sedeId,
        alumnoId: form.jugadorId,
        montoBruto: brutoEfectivo,
        conceptoTexto:
          plantilla.length === 1
            ? plantilla[0].concepto.trim() || 'Pago academia'
            : `Cobro múltiple · ${plantilla.length} conceptos`,
        montoDescuento: aplicarDescuento ? Math.max(0, montoDescuentoNum) : 0,
        motivoDescuento: aplicarDescuento
          ? motivoDescuentosCombinado(itemsDescuentoValidos(itemsDescuento))
          : undefined,
        conceptoAcademia: 'MENSUALIDAD',
        fecha: form.fecha,
      };
    }

    const bruto = brutoDeudaSimple;
    if (bruto <= 0 && !(aplicarDescuento && montoDescuentoNum > 0)) return null;
    const brutoEfectivo = bruto > 0 ? bruto : montoDescuentoNum;
    return {
      origen: 'ACADEMIA',
      sedeId,
      alumnoId: form.jugadorId,
      montoBruto: brutoEfectivo,
      conceptoTexto: conceptoTextoDeudaSimple,
      montoDescuento: aplicarDescuento ? Math.max(0, montoDescuentoNum) : 0,
      motivoDescuento: aplicarDescuento
        ? motivoDescuentosCombinado(itemsDescuentoValidos(itemsDescuento))
        : undefined,
      mesAplicado: esConceptoMensualidad && mesAPagar ? mesAPagar : undefined,
      conceptoAcademia: conceptoAcademiaDesdePreset(presetDeudaSimple),
      fecha: form.fecha,
    };
  }, [
    cobroMultiple,
    form.jugadorId,
    form.tipo,
    conceptoTextoDeudaSimple,
    form.conceptoPresetId,
    form.fecha,
    sedeId,
    lineasCobro,
    brutoDeudaSimple,
    presetDeudaSimple,
    aplicarDescuento,
    montoDescuentoNum,
    itemsDescuento,
    mesAPagar,
    esConceptoMensualidad,
  ]);

  const deudaSincronizada = useMemo(() => {
    if (!deudaActiva || !payloadDeudaAcademia) return true;
    if (
      deudaExistenteParaPayload(deudasGrupoAlumno, payloadDeudaAcademia)?.id === deudaActiva.id
    ) {
      return true;
    }
    return deudaCoincidePayload(deudaActiva, payloadDeudaAcademia);
  }, [deudaActiva, payloadDeudaAcademia, deudasGrupoAlumno]);

  const deudaExistenteConcepto = useMemo(
    () =>
      payloadDeudaAcademia ? deudaExistenteParaPayload(deudasGrupoAlumno, payloadDeudaAcademia) : null,
    [deudasGrupoAlumno, payloadDeudaAcademia]
  );

  const lineasAdeudoDescuento = useMemo(() => {
    if (cobroMultiple) return [];
    const filaMesElegido = mesAPagar
      ? mesesAdeudoAlumno(resumenAdeudos).find((m) => m.mes === mesAPagar)
      : undefined;
    const conceptoPaso1 = buildLineaConceptoPaso1({
      bruto: brutoDeudaSimple,
      conceptoTexto: conceptoTextoDeudaSimple,
      conceptoAcademia: conceptoAcademiaDesdePreset(presetDeudaSimple) ?? 'OTRO',
      presetId: form.conceptoPresetId,
      mesAPagar,
      esMensualidad: esConceptoMensualidad,
      deudaGrupoId: deudaActiva?.id,
      deudaGrupoPendiente: deudaActiva?.pendiente,
      desglose: desgloseAdeudo,
      yaRegistradaEnGrupo: Boolean(deudaExistenteConcepto),
      mesCubierto: Boolean(
        filaMesElegido &&
          filaMesElegido.montoExigible <= 0.009 &&
          (filaMesElegido.estado === 'justificado' ||
            filaMesElegido.estado === 'pagado' ||
            Boolean(filaMesElegido.justificacion) ||
            Boolean(filaMesElegido.justificacionDescuento))
      ),
    });
    return mergeLineasDescuentoAcademia(desgloseAdeudo, conceptoPaso1);
  }, [
    cobroMultiple,
    brutoDeudaSimple,
    conceptoTextoDeudaSimple,
    presetDeudaSimple,
    form.conceptoPresetId,
    mesAPagar,
    esConceptoMensualidad,
    deudaActiva,
    desgloseAdeudo,
    deudaExistenteConcepto,
    resumenAdeudos,
  ]);
  const elegirConceptoDescuento = lineasAdeudoDescuento.length > 0;
  const lineasParaDescuento = cobroMultiple ? lineasCobro : lineasAdeudoDescuento;

  const partesDeudaTotal = useMemo(() => {
    const desdeLineas = lineasAdeudoDescuento
      .filter((l) => l.id !== LINEA_ADEUDO_TOTAL && l.monto > 0.009)
      .map((l) => ({
        label: l.concepto || 'Concepto',
        monto: Math.round((l.meta?.montoEsperado ?? l.monto) * 100) / 100,
      }));
    if (desdeLineas.length > 0) return desdeLineas;
    return desgloseAdeudo.adeudoDetalle
      .filter((d) => d.monto > 0.009)
      .map((d) => ({
        label: d.mesLabel ?? d.mes,
        monto: d.monto,
      }));
  }, [lineasAdeudoDescuento, desgloseAdeudo.adeudoDetalle]);

  const referenciaPagoPendiente = useMemo(() => {
    const totalLinea = lineasAdeudoDescuento.find((l) => l.id === LINEA_ADEUDO_TOTAL);
    if (totalLinea) return montoReferenciaLineaCobro(totalLinea);
    if (totalDeudaCombinada > 0.009) return totalDeudaCombinada;
    if (deudaActiva && deudaCobroCobrable(deudaActiva)) return deudaActiva.pendiente;
    return 0;
  }, [lineasAdeudoDescuento, totalDeudaCombinada, deudaActiva]);

  const montoDescuentoDeudaActiva = useMemo(() => {
    if (!aplicarDescuento || !deudaActiva) return 0;
    const lineaGrupo = `${PREFIJO_DEUDA_GRUPO}${deudaActiva.id}`;
    const items = itemsDescuentoValidos(itemsDescuento);
    const enConcepto = items.filter((i) => i.lineaId === lineaGrupo);
    if (enConcepto.length > 0) return totalDescuentosCobro(enConcepto);
    if (
      items.length > 0 &&
      items.every((i) => !i.lineaId || i.lineaId === LINEA_ADEUDO_TOTAL)
    ) {
      return totalDescuentosCobro(items);
    }
    return 0;
  }, [
    aplicarDescuento,
    deudaActiva,
    itemsDescuento,
  ]);

  /** Base del descuento: mensualidad/adeudo, deuda auto-cargada o precio del concepto elegido. */
  const brutoReferenciaCobro = useMemo(() => {
    if (cobroMultiple) return totalBrutoLineasCobro(lineasCobro);
    if (elegirConceptoDescuento && aplicarDescuento) {
      const item = itemsDescuentoValidos(itemsDescuento)[0];
      const lineaId = item?.lineaId ?? LINEA_ADEUDO_TOTAL;
      if (lineaId !== LINEA_ADEUDO_TOTAL) {
        const linea = lineasParaDescuento.find((l) => l.id === lineaId);
        if (linea) return montoReferenciaLineaCobro(linea);
      }
      const totalLinea = lineasParaDescuento.find((l) => l.id === LINEA_ADEUDO_TOTAL);
      if (totalLinea) return montoReferenciaLineaCobro(totalLinea);
      if (referenciaPagoPendiente > 0.009) {
        return Math.round(referenciaPagoPendiente * 100) / 100;
      }
    }
    if (
      deudaActiva &&
      deudaCobroCobrable(deudaActiva) &&
      deudaActiva.montoNeto > 0 &&
      !esConceptoMensualidad
    ) {
      return Math.round(deudaActiva.montoNeto * 100) / 100;
    }
    if (esConceptoMensualidad) {
      const baseMensual = brutoReferenciaSimple;
      if (referenciaPagoPendiente > baseMensual + 0.009) {
        return Math.round(referenciaPagoPendiente * 100) / 100;
      }
      return baseMensual;
    }
    return brutoDeudaSimple;
  }, [
    cobroMultiple,
    lineasCobro,
    elegirConceptoDescuento,
    aplicarDescuento,
    itemsDescuento,
    lineasParaDescuento,
    referenciaPagoPendiente,
    deudaActiva,
    esConceptoMensualidad,
    brutoReferenciaSimple,
    brutoDeudaSimple,
  ]);

  const registrarDeudaPendiente = useMemo(() => {
    if (!payloadDeudaAcademia) return false;
    if (deudaExistenteConcepto) return false;

    if (!cobroMultiple && totalDeudaCombinada > 0.009) {
      const conceptoNuevo =
        payloadDeudaAcademia.conceptoAcademia &&
        payloadDeudaAcademia.conceptoAcademia !== 'MENSUALIDAD';
      if (!conceptoNuevo) return false;
      const yaRegistrada = deudasGrupoAlumno.some(
        (d) => deudaCobroCobrable(d) && deudaCoincideConcepto(d, payloadDeudaAcademia)
      );
      if (yaRegistrada) return false;
    }

    if (cobroMultiple) {
      const activas = lineasCobro.filter(lineaCobroActiva);
      // Solo mensualidades/anticipos: se cobran directo sin GrupoCobro.
      if (
        activas.length > 0 &&
        activas.every(
          (l) =>
            l.meta?.presetId === 'aca' ||
            Boolean(l.meta?.mes) ||
            /^(Mensualidad|Abono|Anticipo)\b/i.test(l.concepto.trim())
        )
      ) {
        return false;
      }
      return Boolean(!deudaActiva || !deudaSincronizada);
    }

    const conceptoNuevo =
      payloadDeudaAcademia.conceptoAcademia &&
      payloadDeudaAcademia.conceptoAcademia !== 'MENSUALIDAD';
    if (!conceptoNuevo) return false;

    return !deudaActiva || !deudaSincronizada;
  }, [
    payloadDeudaAcademia,
    deudaExistenteConcepto,
    deudaActiva,
    deudaSincronizada,
    cobroMultiple,
    totalDeudaCombinada,
    deudasGrupoAlumno,
    lineasCobro,
  ]);

  const modoActualizarPago = useMemo(
    () => !cobroMultiple && !registrarDeudaPendiente && referenciaPagoPendiente > 0.009,
    [cobroMultiple, registrarDeudaPendiente, referenciaPagoPendiente]
  );

  const payloadDeudaEfectivo = useMemo((): CrearDeudaCobroPayload | null => {
    if (!payloadDeudaAcademia) return null;
    if (!aplicarDescuento || montoDescuentoDeudaActiva <= 0) return payloadDeudaAcademia;
    return {
      ...payloadDeudaAcademia,
      montoDescuento: montoDescuentoDeudaActiva,
      motivoDescuento: motivoDescuentosCombinado(itemsDescuentoValidos(itemsDescuento)),
    };
  }, [payloadDeudaAcademia, aplicarDescuento, montoDescuentoDeudaActiva, itemsDescuento]);

  /** Permite cobrar / adelantar aunque el alumno esté al corriente. */
  const pagoHabilitado = useMemo(() => {
    if (referenciaPagoPendiente > 0.009) return true;
    if (totalDeudaCombinada > 0.009) return true;
    if (deudaActiva && deudaCobroCobrable(deudaActiva) && deudaSincronizada) return true;
    // Mensualidad: adelanto directo (sin GrupoCobro) aunque esté al corriente.
    if (form.jugadorId && esConceptoMensualidad) {
      if (mesAPagar) return true;
      if (form.monto > 0.009 && tarifaAlumno > 0) return true;
    }
    // Cobro directo con monto: si hace falta deuda de concepto, se crea al registrar.
    if (form.jugadorId && form.monto > 0.009) return true;
    if (
      cobroMultiple &&
      form.jugadorId &&
      lineasCobro.some(lineaCobroActiva) &&
      montoClienteMultiple > 0.009
    ) {
      return true;
    }
    return false;
  }, [
    deudaActiva,
    deudaSincronizada,
    totalDeudaCombinada,
    referenciaPagoPendiente,
    form.jugadorId,
    form.monto,
    esConceptoMensualidad,
    mesAPagar,
    tarifaAlumno,
    cobroMultiple,
    lineasCobro,
    montoClienteMultiple,
  ]);

  const firmaAutoMontoDeuda = `${referenciaPagoPendiente}:${totalDeudaCombinada}:${resumenAdeudos?.totalAdeudoPendiente ?? 0}:${aplicarDescuento}:${montoDescuentoNum}`;
  useEffect(() => {
    if (!form.jugadorId) {
      ultimaFirmaAutoMontoRef.current = '';
      return;
    }
    if (form.tipo !== 'pago') return;

    const totalMensual = resumenAdeudos?.totalAdeudoPendiente ?? 0;
    const total =
      referenciaPagoPendiente > 0.009
        ? referenciaPagoPendiente
        : totalDeudaCombinada > 0.009
          ? totalDeudaCombinada
          : totalMensual > 0.009
            ? totalMensual
            : 0;
    if (total <= 0.009) return;

    if (firmaAutoMontoDeuda === ultimaFirmaAutoMontoRef.current) return;
    ultimaFirmaAutoMontoRef.current = firmaAutoMontoDeuda;

    const montoNeto =
      aplicarDescuento && montoDescuentoNum > 0
        ? Math.max(0, Math.round((total - montoDescuentoNum) * 100) / 100)
        : total;

    if (cobroMultiple) {
      if (montoClienteMultiple <= 0.009) {
        aplicarMontoClienteMultiple(montoNeto);
      }
      return;
    }

    // Si el alumno siempre paga el mismo monto (p. ej. una mensualidad), respetarlo.
    const montoHabito =
      habitoCobroConfiable(habitoCobro) &&
      habitoCobro &&
      habitoCobro.jugadorId === form.jugadorId &&
      habitoCobro.monto > 0.009 &&
      habitoCobro.monto <= montoNeto + 0.02
        ? habitoCobro.monto
        : null;

    patchForm({ monto: montoHabito ?? montoNeto }, ['monto']);
  }, [
    form.jugadorId,
    form.tipo,
    cobroMultiple,
    firmaAutoMontoDeuda,
    referenciaPagoPendiente,
    totalDeudaCombinada,
    resumenAdeudos?.totalAdeudoPendiente,
    aplicarDescuento,
    montoDescuentoNum,
    patchForm,
    montoClienteMultiple,
    aplicarMontoClienteMultiple,
    habitoCobro,
  ]);

  useEffect(() => {
    if (!form.jugadorId || cobroMultiple) return;
    const cobrables = deduplicarDeudasGrupoResumen(deudasGrupoAlumno).filter(deudaCobroCobrable);
    if (payloadDeudaAcademia) {
      const existente = deudaExistenteParaPayload(cobrables, payloadDeudaAcademia);
      if (existente) {
        setDeudaActiva(existente);
        return;
      }
    }
    if (!deudaActiva && cobrables.length > 0) {
      setDeudaActiva(cobrables[0]);
    }
  }, [
    form.jugadorId,
    cobroMultiple,
    payloadDeudaAcademia,
    deudasGrupoAlumno,
    deudaExistenteConcepto?.id,
    deudaActiva,
  ]);

  const optsDescuentoLinea = useMemo(
    () => ({
      cobroMultiple,
      usarLineaId: elegirConceptoDescuento,
      fallbackLineaId: cobroMultiple
        ? lineasCobro[0]?.id ?? null
        : elegirConceptoDescuento
          ? LINEA_ADEUDO_TOTAL
          : 'unica',
    }),
    [cobroMultiple, elegirConceptoDescuento, lineasCobro]
  );

  const mapaDescuentosLinea = useMemo(
    () =>
      aplicarDescuento && montoDescuentoNum > 0
        ? descuentosPorLineaMap(itemsDescuento, lineasParaDescuento, optsDescuentoLinea)
        : {},
    [aplicarDescuento, montoDescuentoNum, itemsDescuento, lineasParaDescuento, optsDescuentoLinea]
  );

  // Solo al cambiar el descuento (no al editar el monto): sugiere valor a pagar = predefinido − desc.
  const firmaDescuentos = useMemo(
    () =>
      itemsDescuento
        .map((d) => `${d.id}:${d.monto}:${d.lineaId ?? ''}:${d.tipoDescuentoId}`)
        .join('|'),
    [itemsDescuento]
  );
  useEffect(() => {
    if (!cobroMultiple || !aplicarDescuento || !firmaDescuentos) {
      ultimaFirmaDescSyncRef.current = '';
      return;
    }
    if (firmaDescuentos === ultimaFirmaDescSyncRef.current) return;
    ultimaFirmaDescSyncRef.current = firmaDescuentos;
    actualizarLineasCobro((prev) => {
      const mapa = descuentosPorLineaMap(itemsDescuento, prev, {
        cobroMultiple: true,
        fallbackLineaId: prev[0]?.id ?? null,
      });
      if (Object.keys(mapa).length === 0) return prev;
      return sincronizarMontosAPagarTrasDescuento(prev, mapa);
    });
  }, [firmaDescuentos, aplicarDescuento, cobroMultiple, itemsDescuento, actualizarLineasCobro]);

  const totalACobrarMultiple = useMemo(() => {
    if (!cobroMultiple) return 0;
    if (!aplicarDescuento || montoDescuentoNum <= 0) return totalLineas;
    return analizarLineasCobroMultiple(lineasCobro, montoDescuentoNum, {
      descuentosPorLinea: mapaDescuentosLinea,
    }).reduce((s, a) => s + (Number(a.montoNeto) || 0), 0);
  }, [
    cobroMultiple,
    aplicarDescuento,
    montoDescuentoNum,
    totalLineas,
    lineasCobro,
    mapaDescuentosLinea,
  ]);

  const totalReferenciaMultiple = useMemo(
    () => (cobroMultiple ? totalBrutoLineasCobro(lineasPlantillaCobro(lineasCobro)) : 0),
    [cobroMultiple, lineasCobro]
  );

  const excedenteMultiple = useMemo(
    () =>
      cobroMultiple
        ? excedenteGlobalCobroMultiple(lineasPlantillaCobro(lineasCobro), montoClienteMultiple)
        : 0,
    [cobroMultiple, lineasCobro, montoClienteMultiple]
  );

  const tieneMensualidadSeleccionada = useMemo(
    () => cobroMultiple && hayMensualidadSeleccionadaEnPlantilla(lineasCobro),
    [cobroMultiple, lineasCobro]
  );

  const previewCoberturaMultiple = useMemo(() => {
    if (!cobroMultiple || tarifaAlumno <= 0 || lineasPlantillaCobro(lineasCobro).length === 0) {
      return null;
    }

    const autoGeneradas = lineasCobro.filter((l) => l.meta?.autoGenerada);
    const mesEnLineas = previewMensualidadesDesdeLineasCobro(
      lineasCobro.filter((l) => l.meta?.mes),
      tarifaAlumno
    );

    if (mesEnLineas && (tieneMensualidadSeleccionada || autoGeneradas.length > 0)) {
      return mesEnLineas;
    }

    if (excedenteMultiple > 0) {
      return previewCoberturaMensualidades({
        credito: excedenteMultiple,
        tarifa: tarifaAlumno,
        mesInicio: mesInicioCobertura,
        necesidades: necesidadesAdeudoMultiple,
        ...(resumenAdeudos?.temporada?.mesHasta
          ? { mesHastaMax: resumenAdeudos.temporada.mesHasta }
          : {}),
      });
    }

    return null;
  }, [
    cobroMultiple,
    tarifaAlumno,
    lineasCobro,
    excedenteMultiple,
    tieneMensualidadSeleccionada,
    mesInicioCobertura,
    necesidadesAdeudoMultiple,
    resumenAdeudos?.temporada?.mesHasta,
  ]);

  const textoPreviewCoberturaMultiple = useMemo(() => {
    if (!previewCoberturaMultiple) return null;
    return textoResumenCoberturaMensualidades(
      previewCoberturaMultiple,
      labelMesAdeudo,
      formatMonto
    );
  }, [previewCoberturaMultiple]);

  /**
   * Solo sobrante que no pudo asignarse a un mes (anticipo/abono).
   * El excedente hacia el mes siguiente o deudas anteriores NO es saldo a favor.
   */
  const saldoAFavorProyectado = useMemo(() => {
    if (form.tipo !== 'pago' || !form.jugadorId) return 0;
    if (cobroMultiple) {
      if (previewCoberturaMultiple && previewCoberturaMultiple.sobrante > 0.009) {
        return previewCoberturaMultiple.sobrante;
      }
      return 0;
    }
    if (previewCobertura && previewCobertura.sobrante > 0.009) {
      return previewCobertura.sobrante;
    }
    return 0;
  }, [
    form.tipo,
    form.jugadorId,
    cobroMultiple,
    previewCoberturaMultiple,
    previewCobertura,
  ]);

  const saldoAFavorVisible = useMemo(() => {
    // Saldo real del alumno (API). No sumar proyecciones de excedente ya repartido a meses.
    return Math.max(
      desgloseAdeudo.saldoAFavor,
      resumenFinanciero?.saldoAFavor ?? 0,
      resumenAdeudos?.saldoAFavor ?? 0,
      saldoAFavorProyectado
    );
  }, [
    desgloseAdeudo.saldoAFavor,
    resumenFinanciero?.saldoAFavor,
    resumenAdeudos?.saldoAFavor,
    saldoAFavorProyectado,
  ]);

  const brutoCobroReferencia = useMemo(() => {
    if (modoActualizarPago && referenciaPagoPendiente > 0.009) {
      return Math.round(referenciaPagoPendiente * 100) / 100;
    }
    if (totalDeudaCombinada > 0.009) {
      return Math.round(totalDeudaCombinada * 100) / 100;
    }
    if (brutoReferenciaCobro > 0.009) {
      return Math.round(brutoReferenciaCobro * 100) / 100;
    }
    return Math.round(brutoDeudaSimple * 100) / 100;
  }, [
    modoActualizarPago,
    referenciaPagoPendiente,
    totalDeudaCombinada,
    brutoReferenciaCobro,
    brutoDeudaSimple,
  ]);

  const aPagarTrasDescuento = Math.max(
    0,
    Math.round((brutoCobroReferencia - Math.max(0, montoDescuentoNum)) * 100) / 100
  );

  /** Bruto efectivo al registrar: anticipo solo en mensualidad sin mes dirigido. */
  const brutoAlRegistrar = (netoEnCaja: number, descMonto: number): number => {
    const netoMasDesc = Math.round((netoEnCaja + descMonto) * 100) / 100;
    if (!esConceptoMensualidad) {
      return Math.max(brutoDeudaSimple, netoMasDesc);
    }
    if (mesAPagar && montoMesSeleccionado != null && montoMesSeleccionado > 0) {
      return Math.max(montoMesSeleccionado, netoMasDesc);
    }
    const tarifa = tarifaAlumno > 0 ? tarifaAlumno : 0;
    let bruto = Math.max(brutoReferenciaSimple, netoMasDesc);
    if (tarifa > 0 && bruto > 0) {
      const unidades = Math.max(1, Math.ceil(bruto / tarifa - 1e-9));
      bruto = Math.max(bruto, Math.round(tarifa * unidades * 100) / 100);
    }
    return bruto;
  };

  const sugerenciasCobroMultiple = useMemo((): SugerenciaLineaCobro[] => {
    const fromMeses: SugerenciaLineaCobro[] = mesesSeleccionables.map((m) => {
      const anticipo = m.esAnticipo || esMesAnticipoAcademia(m.mes);
      const label = anticipo
        ? m.mesLabel.startsWith('Anticipo')
          ? m.mesLabel
          : `Anticipo ${m.mesLabel}`
        : m.esAdeudo
          ? `Mensualidad ${m.mesLabel}`
          : `Mensualidad ${m.mesLabel}`;
      const monto = m.montoExigible > 0 ? m.montoExigible : tarifaAlumno;
      return {
        id: `mes-${m.mes}`,
        label,
        monto,
        clasificacion: 'Mensualidad',
        meta: {
          mes: m.mes,
          presetId: 'aca',
          clave: 'ACA',
          montoEsperado: monto > 0 ? monto : undefined,
        },
      };
    });
    const fromPresets: SugerenciaLineaCobro[] = conceptosDe('pago')
      .filter((p) => p.id !== 'aca' && p.id !== 'otro-pago')
      .map((p) => {
        const monto = calcularMontoSugerido(p, tarifaAlumno) ?? p.montoSugerido ?? 0;
        return {
          id: `preset-${p.id}`,
          label: p.label,
          monto,
          clasificacion: p.clasificacionNombre || clasificacionDeClave(p.clave),
          meta: { presetId: p.id, clave: p.clave, montoEsperado: monto > 0 ? monto : undefined },
        };
      });
    return [...fromMeses, ...fromPresets];
  }, [mesesSeleccionables, conceptosDe, tarifaAlumno]);

  // Solo al activar/cambiar el descuento (no al editar el monto a mano).
  // Permite anticipo: si el bono > adeudo, la sugerencia ya usa N × tarifa.
  const firmaDescSimple = `${aplicarDescuento}:${montoDescuentoNum}:${brutoCobroReferencia}:${firmaDescuentos}`;
  const ultimaFirmaDescSimpleRef = useRef('');
  useEffect(() => {
    if (!aplicarDescuento || montoDescuentoNum <= 0 || cobroMultiple || brutoCobroReferencia <= 0) {
      ultimaFirmaDescSimpleRef.current = '';
      return;
    }
    if (firmaDescSimple === ultimaFirmaDescSimpleRef.current) return;
    ultimaFirmaDescSimpleRef.current = firmaDescSimple;
    patchForm({ monto: aPagarTrasDescuento }, ['monto']);
  }, [
    firmaDescSimple,
    aplicarDescuento,
    montoDescuentoNum,
    brutoCobroReferencia,
    aPagarTrasDescuento,
    patchForm,
    cobroMultiple,
  ]);

  // Incluye mensualidad + GrupoCobro (Liga Local, uniforme, etc.), ya neto de saldo a favor.
  const estatusMostrado = estatusPagoEfectivo(
    alumnoActivo?.estatusPago,
    loadingAdeudos || cargandoDeudasGrupo ? null : totalDeudaCombinada,
    0
  );

  const alumnoSeleccionado = jugadores.find((j) => j.id === form.jugadorId);
  const movimientosAlumno = movimientos.filter((m) => m.jugadorId === form.jugadorId);
  const conceptosDisponibles = conceptosDe(form.tipo);
  const presetActivo = conceptosDisponibles.find((c) => c.id === form.conceptoPresetId);

  const presetIdDesdeConceptoAcademia = useCallback(
    (concepto?: string | null): string | undefined => {
      const c = concepto?.trim().toUpperCase();
      const claveMap: Record<string, string> = {
        MENSUALIDAD: 'ACA',
        INSCRIPCION: 'REG',
        UNIFORME: 'UNI',
        SANCION: 'SAN',
      };
      const clave = c ? claveMap[c] : undefined;
      if (!clave) return undefined;
      return CONCEPTOS_PAGO.find((p) => p.clave?.toUpperCase() === clave)?.id;
    },
    []
  );

  const deudaLigaLocal = useMemo(
    () =>
      totalDeudaGrupoResumen.find(
        (d) => deudaCobroCobrable(d) && esDeudaLigaLocal(d) && d.pendiente > 0.009
      ) ?? null,
    [totalDeudaGrupoResumen]
  );

  const seleccionarDeudaGrupo = useCallback(
    (deudaId: string, opts?: { soloConcepto?: boolean }) => {
      const deuda = totalDeudaGrupoResumen.find(
        (d) => d.id === deudaId && deudaCobroCobrable(d)
      );
      if (!deuda) return;
      setDeudaActiva(deuda);
      const esLiga = esDeudaLigaLocal(deuda);
      const presetId =
        (esLiga ? CONCEPTOS_PAGO.find((p) => p.clave?.toUpperCase() === 'LIG')?.id : undefined) ||
        presetIdDesdeConceptoAcademia(deuda.conceptoAcademia);
      if (opts?.soloConcepto || esLiga) {
        setMesAPagar(null);
        setCobroMultiple(false);
      }
      patchForm(
        {
          concepto: (deuda.conceptoTexto ?? deuda.concepto ?? 'Deuda').trim(),
          ...(presetId ? { conceptoPresetId: presetId } : { conceptoPresetId: 'lig' }),
          tipo: 'pago',
        },
        ['concepto', 'conceptoPresetId', 'tipo']
      );
      const lineaGrupo = `${PREFIJO_DEUDA_GRUPO}${deuda.id}`;
      if (aplicarDescuento) {
        setItemsDescuento((prev) => prev.map((d) => ({ ...d, lineaId: lineaGrupo })));
      }
      const descLinea = aplicarDescuento
        ? totalDescuentosCobro(
            itemsDescuentoValidos(itemsDescuento).filter((i) => i.lineaId === lineaGrupo)
          )
        : 0;
      const montoSolo = Math.max(0, Math.round((deuda.pendiente - descLinea) * 100) / 100);
      patchForm({ monto: montoSolo }, ['monto']);
      if (opts?.soloConcepto || esLiga) {
        setMontoClienteMultiple(0);
        setLineasCobro([
          {
            id: `grupo-${deuda.id}`,
            concepto: (deuda.conceptoTexto ?? deuda.concepto ?? 'Liga Local').trim(),
            monto: montoSolo,
            meta: {
              grupoCobroId: deuda.id,
              presetId: presetId || 'lig',
              montoEsperado: deuda.pendiente,
            },
          },
        ]);
      }
    },
    [
      totalDeudaGrupoResumen,
      patchForm,
      aplicarDescuento,
      itemsDescuento,
      presetIdDesdeConceptoAcademia,
    ]
  );

  const pagarSoloLigaLocal = useCallback(() => {
    if (!deudaLigaLocal || alumnoActivo?.ligaLocalPerdonada) return;
    seleccionarDeudaGrupo(deudaLigaLocal.id, { soloConcepto: true });
    setDetalleCobroAbierto(true);
    showMsg(
      `Listo para pagar solo Liga Local · ${formatMonto(deudaLigaLocal.pendiente)}`,
      'success'
    );
  }, [deudaLigaLocal, alumnoActivo?.ligaLocalPerdonada, seleccionarDeudaGrupo, showMsg]);

  const aplicarPreset = (presetId: string, tipo: TipoMovimiento = form.tipo) => {
    const preset = conceptosDe(tipo).find((c) => c.id === presetId);
    if (!preset) return;
    const montoSugerido = calcularMontoSugerido(preset, tarifaAlumno);
    const tarifaOp = tarifaOperativaPorConceptoId(preset.id);
    const relacionadoMensualidad = esMensualidadAcademia(preset);

    // Solo conceptos ajenos a mensualidad sueltan el mes dirigido.
    if (!relacionadoMensualidad) {
      setMesAPagar(null);
    }

    const labelMes =
      relacionadoMensualidad && mesAPagar
        ? mesesAdeudoAlumno(resumenAdeudos).find((m) => m.mes === mesAPagar)?.mesLabel ??
          labelMesAdeudo(mesAPagar)
        : null;
    const conceptoConMes =
      labelMes && relacionadoMensualidad ? `${preset.label} · ${labelMes}` : preset.label;

    patchForm(
      {
        conceptoPresetId: preset.id,
        concepto: conceptoConMes,
        ...(preset.forzarMetodoPago ? { metodoPago: preset.forzarMetodoPago } : {}),
      },
      preset.forzarMetodoPago
        ? ['concepto', 'conceptoPresetId', 'metodoPago']
        : ['concepto', 'conceptoPresetId']
    );

    if (tarifaOp) {
      const bruto = brutoParaTarifaOperativa({
        tarifa: tarifaOp,
        tarifaAlumno,
        adeudoBase: adeudoBase > 0 ? adeudoBase : totalDeudaCombinada,
        montoMesSeleccionado:
          relacionadoMensualidad && mesAPagar ? montoMesSeleccionado : null,
      });
      const descMonto = descuentoParaTarifaOperativa(bruto, tarifaOp.montoNeto);
      const descPreset =
        descuentosDisponibles.find((d) => d.id === tarifaOp.descuentoId) ??
        descuentosAcademiaOperativos().find((d) => d.id === tarifaOp.descuentoId);

      setAplicarDescuento(true);
      setItemsDescuento([
        nuevoItemDescuentoCobro({
          tipoDescuentoId: tarifaOp.descuentoId,
          motivo: descPreset?.label ?? tarifaOp.label,
          monto: descMonto,
          lineaId: LINEA_ADEUDO_TOTAL,
        }),
      ]);
      patchForm({ monto: tarifaOp.montoNeto }, ['monto']);
      return;
    }

    if (relacionadoMensualidad && mesAPagar && montoMesSeleccionado != null && montoMesSeleccionado > 0) {
      patchForm({ monto: montoMesSeleccionado }, ['monto']);
    } else if (montoSugerido != null && montoSugerido > 0) {
      patchForm(
        {
          monto: totalDeudaCombinada > 0.009 ? totalDeudaCombinada : montoSugerido,
        },
        ['monto']
      );
    }

    // Alinear «Aplicar a» del descuento con el concepto recién elegido.
    if (aplicarDescuento) {
      const academia = conceptoAcademiaDesdePreset(preset) ?? 'OTRO';
      const existente = deudasGrupoAlumno.find(
        (d) =>
          deudaCobroCobrable(d) &&
          (d.conceptoAcademia === academia ||
            (d.conceptoTexto ?? d.concepto ?? '')
              .trim()
              .toLowerCase() === preset.label.trim().toLowerCase())
      );
      const lineaId = existente
        ? `${PREFIJO_DEUDA_GRUPO}${existente.id}`
        : esMensualidadAcademia(preset)
          ? LINEA_ADEUDO_TOTAL
          : `${PREFIJO_CONCEPTO_PASO}${academia}`;
      setItemsDescuento((prev) =>
        prev.map((d) => ({
          ...d,
          lineaId:
            prev.length === 1 || !d.lineaId || d.lineaId === LINEA_ADEUDO_TOTAL
              ? lineaId
              : d.lineaId,
        }))
      );
      if (existente) setDeudaActiva(existente);
    }
  };

  const handleSubmitAlumno = async (e: FormEvent) => {
    e.preventDefault();
    if (submitEnCursoRef.current || submitting) return;

    const itemsValidos = aplicarDescuento ? itemsDescuentoValidos(itemsDescuento) : [];
    const descMonto = totalDescuentosCobro(itemsValidos);
    const descConcepto = motivoDescuentosCombinado(itemsValidos);
    const descuentosPorConcepto = itemsValidos.filter(
      (i) => i.lineaId && i.lineaId !== LINEA_ADEUDO_TOTAL
    );
    const descuentosSobreTotal = itemsValidos.filter(
      (i) => !i.lineaId || i.lineaId === LINEA_ADEUDO_TOTAL
    );
    const descMontoEnPago = totalDescuentosCobro(descuentosSobreTotal);
    const montoBrutoReferenciaTicket =
      descMontoEnPago > 0 && descuentosSobreTotal.length > 0 && brutoCobroReferencia > 0.009
        ? brutoCobroReferencia
        : undefined;

    if (aplicarDescuento && (itemsValidos.length === 0 || descMonto <= 0)) {
      showMsg('Indica al menos un descuento con monto válido o desactívalo.', 'error');
      return;
    }

    // Líneas en monto bruto (antes de descuento) — fuente de verdad para la nota unificada.
    const brutoEsperadoSimple = cobroMultiple
      ? undefined
      : referenciaPagoPendiente > 0.009
        ? referenciaPagoPendiente
        : brutoReferenciaCobro > 0
          ? brutoReferenciaCobro
          : deudaActiva && deudaCobroCobrable(deudaActiva)
            ? deudaActiva.montoNeto
            : brutoAlRegistrar(Math.max(0, form.monto), descMonto);
    const lineasEfectivas: LineaCobroMultiple[] = cobroMultiple
      ? procesarExcedenteLineasCobroAcademia(
          distribuirMontoClienteEnLineasCobro(
            lineasPlantillaCobro(lineasCobro.filter(lineaCobroActiva)).map((l) => ({
              ...l,
              monto: 0,
            })),
            montoClienteMultiple
          ),
          { ...optsExcedenteMultiple, montoCliente: montoClienteMultiple }
        ).filter(lineaCobroActiva)
      : [
          {
            id: 'unica',
            concepto: form.concepto,
            // Formulario = valor a pagar (neto). La referencia predefinida/anticipo va en meta.
            monto: form.monto,
            meta: {
              presetId: form.conceptoPresetId,
              mes: esConceptoMensualidad ? mesAPagar || undefined : undefined,
              grupoCobroId:
                !esConceptoMensualidad &&
                deudaActiva &&
                deudaCobroCobrable(deudaActiva) &&
                (esDeudaLigaLocal(deudaActiva) ||
                  esConceptoLigaLocalTexto(form.concepto) ||
                  deudaCoincideConcepto(deudaActiva, {
                    conceptoTexto: form.concepto,
                    conceptoAcademia: conceptoAcademiaDesdePreset(presetDeudaSimple),
                  }))
                  ? deudaActiva.id
                  : undefined,
              montoEsperado:
                brutoEsperadoSimple && brutoEsperadoSimple > 0
                  ? brutoEsperadoSimple
                  : descMonto > 0
                    ? Math.max(form.monto + descMonto, form.monto)
                    : form.monto > 0
                      ? form.monto
                      : undefined,
            },
          },
        ];

    if (cobroMultiple && lineasEfectivas.length === 0) {
      showMsg('Agrega al menos un concepto con monto en el cobro múltiple.', 'error');
      return;
    }

    const optsDescLinea = {
      cobroMultiple,
      fallbackLineaId: cobroMultiple ? lineasEfectivas[0]?.id ?? null : 'unica',
    };
    const mapaDesc = descuentosPorLineaMap(
      descuentosPorConcepto.length > 0 ? descuentosSobreTotal : itemsValidos,
      lineasEfectivas,
      optsDescLinea
    );
    const montoTotalLineas = totalLineasCobro(lineasEfectivas);
    const lineasRegistro = lineasParaRegistrarConDescuento(lineasEfectivas, descMontoEnPago, {
      descuentosPorLinea: mapaDesc,
    });
    const netoACobrar = totalLineasCobro(lineasRegistro);
    const soloDescuento = descMonto > 0 && netoACobrar <= 0;

    if (!soloDescuento && !pagoHabilitado) {
      showMsg(
        esConceptoMensualidad || (form.monto <= 0.009 && !mesAPagar)
          ? 'Indica un mes a adelantar o un monto válido para cobrar.'
          : 'Indica un monto válido o abre el detalle para elegir el concepto.',
        'error'
      );
      setDetalleCobroAbierto(true);
      return;
    }

    if (
      !soloDescuento &&
      registrarDeudaPendiente &&
      !deudaCobroCobrable(deudaActiva) &&
      totalDeudaCombinada <= 0.009 &&
      !payloadDeudaEfectivo
    ) {
      showMsg('Abre el detalle para elegir el concepto a cobrar.', 'error');
      setDetalleCobroAbierto(true);
      return;
    }

    const grupoIdCobro =
      form.grupoId?.trim() ||
      seleccionAlumno?.grupoId?.trim() ||
      grupoId;

    const parsed = movimientoFormSchema.safeParse({
      ...form,
      sedeId,
      // Usar el grupo real del alumno (búsqueda cross-grupo), no el filtro del header.
      grupoId: grupoIdCobro,
      tipo: 'pago',
      concepto: lineasEfectivas[0]?.concepto || form.concepto,
      // Validación: con solo-descuento usar el monto del descuento como positivo.
      monto: soloDescuento
        ? Math.max(1, descMonto)
        : cobroMultiple
          ? Math.max(1, montoTotalLineas)
          : Math.max(form.monto, netoACobrar, 1),
    });
    if (!parsed.success) {
      setFieldErrors(getFieldErrors(parsed.error));
      showMsg('Revisa los campos del pago por alumno.', 'error');
      return;
    }
    const data = parsed.data;
    const estatusAnterior = alumnoSeleccionado?.estatusPago;
    const analisisMulti = analizarLineasCobroMultiple(lineasEfectivas, descMontoEnPago, {
      descuentosPorLinea: mapaDesc,
    });
    const resumenEstados = resumenEstadosCobroMultiple(analisisMulti);
    const lineasConDesc = Object.keys(mapaDesc).filter((id) => (mapaDesc[id] || 0) > 0);
    const lineaDescLabel =
      lineasConDesc.length === 1
        ? lineasEfectivas.find((l) => l.id === lineasConDesc[0])?.concepto
        : lineasConDesc.length > 1
          ? 'varios conceptos'
          : null;

    const esCajero = user.rol === 'cajero';
    if (esCajero && descMonto > 0.009) {
      if (!tipoJustificacionDesc || comentariosJustificacionDesc.trim().length < 3) {
        setDetalleCobroAbierto(true);
        showMsg(
          !tipoJustificacionDesc
            ? 'En el detalle, selecciona si el descuento es por lesión, permiso o ingreso tardío.'
            : 'En el detalle, escribe la justificación del descuento (mínimo 3 caracteres).',
          'error'
        );
        return;
      }
    }
    const necesitaLlaveDesc =
      !esCajero &&
      requiereLlaveDescuentoTardio({
        montoDescuento: descMonto,
        fechaCobro: data.fecha,
        puedeGenerarLlaves: puedeGenerarLlavesDesc,
      });
    if (necesitaLlaveDesc && !claveDescuentoRef.current) {
      setAprobarDescCtx({
        titulo: 'Inscripción tardía (academia)',
        detalle:
          'El cobro es el día 20 o posterior. Para aplicar descuento se requiere llave de administrador o coordinador.',
        montoDescuento: descMonto,
        montoCobro: Math.max(0, netoACobrar),
      });
      submitPendienteTrasLlaveRef.current = true;
      setAprobarDescOpen(true);
      return;
    }

    const claveAuthDescuento = claveDescuentoRef.current;
    claveDescuentoRef.current = null;

    const usarPrecarga = permitePrecargaNaval && modoPrecargaNaval && !modoActualizarPago;

    // Concepto nuevo: se crea sola al cobrar (sin pedir «guardar deuda» antes).
    let deudaPreviaSubmit = deudaActiva;
    if (
      !soloDescuento &&
      registrarDeudaPendiente &&
      !deudaCobroCobrable(deudaPreviaSubmit) &&
      payloadDeudaEfectivo &&
      payloadDeudaEfectivo.montoBruto > 0.009
    ) {
      try {
        deudaPreviaSubmit = await ApiService.crear(payloadDeudaEfectivo);
        setDeudaActiva(deudaPreviaSubmit);
        if (data.jugadorId) {
          void refrescarDeudasGrupoAlumno(data.jugadorId, deudaPreviaSubmit);
        }
      } catch (err: unknown) {
        showMsg(
          err instanceof Error ? err.message : 'No se pudo preparar el cobro del concepto.',
          'error'
        );
        setDetalleCobroAbierto(true);
        return;
      }
    }

    submitEnCursoRef.current = true;
    setSubmitting(true);
    try {
      const notasEmitidas: NotaPago[] = [];
      const idsMovimientos: string[] = [];
      let deudaTrasAbono: DeudaCobro | null = null;
      let precargasCreadas = 0;

      if (usarPrecarga && soloDescuento) {
        throw new Error(
          'En precarga Naval registra el pago con descuento incluido. No uses solo descuento.'
        );
      }

      const registrarMovimientoConAuth = async (
        payload: Parameters<typeof ApiService.registrarMovimiento>[0]
      ) => {
        if (usarPrecarga) {
          if (payload.tipo === 'descuento') {
            throw new Error(
              'En precarga Naval el descuento va embebido en el pago. Quita líneas solo-descuento.'
            );
          }
          if (!payload.jugadorId || !payload.sedeId) {
            throw new Error('Falta alumno o sede para precargar el pago.');
          }
          await ApiService.crearPagoPrecarga({
            sedeId: payload.sedeId,
            alumnoId: payload.jugadorId,
            grupoId: payload.grupoId,
            monto: Number(payload.monto) || 0,
            metodoPago: payload.metodoPago,
            concepto: payload.concepto,
            fecha: payload.fecha,
            mesAplicado: payload.mesAplicado ?? null,
            montoDescuento: payload.montoDescuento,
            motivoDescuento: payload.motivoDescuento ?? null,
            grupoCobroId: payload.grupoCobroId ?? null,
            notas: payload.notas ?? null,
            responsable: payload.responsable ?? null,
          });
          precargasCreadas += 1;
          return {
            movimiento: { id: '', jugadorId: payload.jugadorId, grupoId: payload.grupoId || '', tipo: 'pago', concepto: payload.concepto, monto: Number(payload.monto) || 0, fecha: payload.fecha, registradoPor: user.nombre, creadoEn: '' },
            notaPago: undefined,
          };
        }

        const desc =
          payload.tipo === 'descuento'
            ? Math.max(0, Number(payload.monto) || 0)
            : Math.max(0, Number(payload.montoDescuento) || 0);
        return ApiService.registrarMovimiento({
          ...payload,
          ...(desc > 0.009 && user.rol === 'cajero' && tipoJustificacionDesc
            ? {
                tipoJustificacion: tipoJustificacionDesc,
                comentariosJustificacion: comentariosJustificacionDesc.trim(),
              }
            : {}),
          ...(desc > 0.009 && claveAuthDescuento
            ? {
                claveAutorizacion: claveAuthDescuento,
                requiereAutorizacionDescuento: true,
              }
            : necesitaLlaveDesc && desc > 0.009
              ? { requiereAutorizacionDescuento: true }
              : {}),
        });
      };

      // Descuentos embebidos por línea vía montoDescuento (puede haber varios).
      // Solo-descuento (neto 0): se registra tipo descuento y su nota participa del desglose.
      const registrarDescuentoCobro = async (
        item: (typeof itemsValidos)[number],
        motivo: string
      ) => {
        const extra = aplicacionDescuentoDesdeLineaAdeudo(item.lineaId ?? LINEA_ADEUDO_TOTAL);
        const { movimiento, notaPago } = await registrarMovimientoConAuth({
          jugadorId: data.jugadorId,
          grupoId: data.grupoId,
          sedeId: data.sedeId,
          tipo: 'descuento',
          concepto: item.motivo.trim() || motivo,
          monto: item.monto,
          fecha: data.fecha,
          notas: data.notas?.trim() || undefined,
          registradoPor: user.nombre,
          responsable: data.responsable,
          metodoPago: data.metodoPago,
          ...(extra.mesAplicado
            ? { mesAplicado: extra.mesAplicado }
            : {}),
          ...(extra.grupoCobroId ? { grupoCobroId: extra.grupoCobroId } : {}),
        });
        if (movimiento?.id) idsMovimientos.push(movimiento.id);
        if (notaPago) notasEmitidas.push(notaPago);
      };

      if (soloDescuento) {
        for (const item of itemsValidos) {
          await registrarDescuentoCobro(item, descConcepto);
        }
      } else {
        let deudaOperativa = deudaPreviaSubmit;
        // Aplicar descuento del pago al GrupoCobro aunque el payload no coincida
        // exactamente (antes deudaCoincidePayload bloqueaba el ajuste y quedaba
        // pendiente = monto del bono, p. ej. $900).
        if (
          deudaOperativa &&
          aplicarDescuento &&
          montoDescuentoNum > 0.009 &&
          Math.abs(montoDescuentoNum - deudaOperativa.montoDescuento) > 0.009
        ) {
          deudaOperativa = await ApiService.actualizarDescuento(deudaOperativa.id, {
            montoDescuento: montoDescuentoNum,
            motivoDescuento:
              payloadDeudaEfectivo?.motivoDescuento ||
              motivoDescuentosCombinado(itemsValidos) ||
              undefined,
            tipoDescuentoId: payloadDeudaEfectivo?.tipoDescuentoId ?? null,
          });
          deudaTrasAbono = deudaOperativa;
          setDeudaActiva(deudaOperativa);
        }

        for (const item of descuentosPorConcepto) {
          await registrarDescuentoCobro(item, descConcepto);
        }

        let descuentoTotalYaAplicado = false;
        if (descMontoEnPago > 0 && descuentosSobreTotal.length > 0) {
          const deudasAbonoPrevio = deudasGrupoParaCobro(
            fusionarDeudasGrupoAcademia(deudasGrupoAlumno, deudaPreviaSubmit),
            deudaPreviaSubmit?.id
          );
          const reparto = repartoDescuentoDeudaTotal(
            descMontoEnPago,
            desgloseAdeudo,
            deudasAbonoPrevio
          );
          const motivoTotal = motivoDescuentosCombinado(descuentosSobreTotal, descConcepto);
          const tipoDescId = primerTipoDescuentoId(descuentosSobreTotal);
          const plantillaDesc = descuentosSobreTotal[0];

          for (const m of reparto.mensualidad) {
            if (m.monto <= 0.009 || !plantillaDesc) continue;
            await registrarDescuentoCobro(
              { ...plantillaDesc, monto: m.monto, lineaId: m.mes },
              motivoTotal
            );
          }

          for (const g of reparto.grupos) {
            if (g.monto <= 0.009) continue;
            const previa =
              deudasAbonoPrevio.find((d) => d.id === g.id) ??
              (deudaActiva?.id === g.id ? deudaActiva : null);
            const actualizada = await ApiService.actualizarDescuento(g.id, {
              montoDescuento: Math.round(((previa?.montoDescuento ?? 0) + g.monto) * 100) / 100,
              motivoDescuento: motivoTotal,
              tipoDescuentoId: tipoDescId ?? null,
            });
            setDeudasGrupoAlumno((prev) => fusionarDeudasGrupoAcademia(prev, actualizada));
            deudaTrasAbono = actualizada;
            if (deudaActiva?.id === g.id) setDeudaActiva(actualizada);
          }

          descuentoTotalYaAplicado =
            reparto.mensualidad.length > 0 || reparto.grupos.length > 0;
        }

        const deudasParaAbono = deudasGrupoParaCobro(
          fusionarDeudasGrupoAcademia(deudasGrupoAlumno, deudaActiva, deudaTrasAbono),
          deudaActiva?.id
        );
        const pendientesDeuda = new Map(
          deudasParaAbono.map((d) => [d.id, Math.max(0, d.pendiente)])
        );
        let descuentoRestanteEnPago = descuentoTotalYaAplicado ? 0 : descMontoEnPago;

        for (const analizada of analisisMulti) {
          const descEnLinea = descuentoTotalYaAplicado
            ? 0
            : mapaDesc[analizada.id] || 0;
          const motivoLinea = motivoDescuentosCombinado(
            itemsDescuentoEnLinea(itemsValidos, analizada.id, lineasEfectivas, optsDescLinea),
            descConcepto
          );
          const neto = analizada.montoNeto;
          const conceptoPago = analizada.concepto.trim();

          // Línea cubierta solo con descuento: registrar el descuento para que entre en la nota.
          if (neto <= 0 && descEnLinea > 0) {
            const { movimiento, notaPago } = await registrarMovimientoConAuth({
              jugadorId: data.jugadorId,
              grupoId: data.grupoId,
              sedeId: data.sedeId,
              tipo: 'descuento',
              concepto: motivoLinea,
              monto: descEnLinea,
              fecha: data.fecha,
              notas: data.notas?.trim() || undefined,
              registradoPor: user.nombre,
              responsable: data.responsable,
              metodoPago: data.metodoPago,
              ...(analizada.meta?.mes || mesInicioCobertura
                ? { mesAplicado: analizada.meta?.mes || mesInicioCobertura }
                : {}),
            });
            if (movimiento?.id) idsMovimientos.push(movimiento.id);
            if (notaPago) notasEmitidas.push(notaPago);
            continue;
          }

          if (neto <= 0) continue;

          let restanteNeto = neto;

          const presetLinea = conceptosPago.find((c) => c.id === analizada.meta?.presetId);
          const lineaEsMensualidad =
            esMensualidadAcademia(presetLinea) ||
            esConceptoMensualidad ||
            Boolean(analizada.meta?.mes) ||
            /^(Mensualidad|Abono|Anticipo)\b/i.test(conceptoPago);
          const grupoDirigidoId =
            typeof analizada.meta?.grupoCobroId === 'string'
              ? analizada.meta.grupoCobroId
              : deudaActiva &&
                  !lineaEsMensualidad &&
                  (esDeudaLigaLocal(deudaActiva) ||
                    esConceptoLigaLocalTexto(conceptoPago))
                ? deudaActiva.id
                : null;
          const pendienteGruposInicial = [...pendientesDeuda.values()].reduce(
            (s, v) => s + Math.max(0, v),
            0
          );
          /**
           * Mensualidad: primero el mes elegido/actual; conceptos solo con excedente.
           * Otros conceptos dirigidos (uniforme / liga, etc.): sí abonan grupo primero.
           */
          const abonarGruposPrimero =
            pendienteGruposInicial > 0.009 &&
            (!lineaEsMensualidad || Boolean(grupoDirigidoId));
          /** Pagar solo el concepto elegido (p. ej. Liga Local): no derramar a otros grupos. */
          const soloGrupoDirigido =
            Boolean(grupoDirigidoId) &&
            !lineaEsMensualidad &&
            (esConceptoLigaLocalTexto(conceptoPago) ||
              (deudaActiva != null && esDeudaLigaLocal(deudaActiva)));

          const abonarDeudasGrupo = async () => {
            const orden = grupoDirigidoId
              ? soloGrupoDirigido
                ? deudasParaAbono.filter((d) => d.id === grupoDirigidoId)
                : [
                    ...deudasParaAbono.filter((d) => d.id === grupoDirigidoId),
                    ...deudasParaAbono.filter((d) => d.id !== grupoDirigidoId),
                  ]
              : deudasParaAbono;
            for (const deuda of orden) {
              if (restanteNeto <= 0) break;
              const pendienteDeuda = pendientesDeuda.get(deuda.id) ?? 0;
              if (pendienteDeuda <= 0) continue;
              const abonoDeuda = Math.min(restanteNeto, pendienteDeuda);
              if (abonoDeuda <= 0) continue;
              const descAbono =
                descuentoRestanteEnPago > 0
                  ? Math.min(descuentoRestanteEnPago, abonoDeuda)
                  : 0;
              const mesAbonoGrupo =
                deuda.mesAplicado ||
                (typeof analizada.meta?.mes === 'string' ? analizada.meta.mes : null) ||
                mesAPagar ||
                null;
              const { movimiento, notaPago } = await registrarMovimientoConAuth({
                jugadorId: data.jugadorId,
                grupoId: data.grupoId,
                sedeId: data.sedeId,
                tipo: 'pago',
                concepto: deuda.conceptoTexto ?? deuda.concepto ?? conceptoPago,
                monto: abonoDeuda,
                fecha: data.fecha,
                notas: data.notas?.trim() || undefined,
                registradoPor: user.nombre,
                responsable: data.responsable,
                metodoPago: data.metodoPago,
                grupoCobroId: deuda.id,
                ...(mesAbonoGrupo ? { mesAplicado: mesAbonoGrupo } : {}),
                ...(descAbono > 0
                  ? {
                      montoDescuento: descAbono,
                      motivoDescuento: motivoLinea,
                    }
                  : {}),
              });
              if (descAbono > 0) {
                descuentoRestanteEnPago = Math.max(
                  0,
                  Math.round((descuentoRestanteEnPago - descAbono) * 100) / 100
                );
              }
              if (movimiento?.id) idsMovimientos.push(movimiento.id);
              if (notaPago) {
                notasEmitidas.push(notaPago);
                const actualizada = deudaCobroDesdeNotaGrupo(notaPago);
                if (actualizada) deudaTrasAbono = actualizada;
              }
              pendientesDeuda.set(deuda.id, Math.max(0, pendienteDeuda - abonoDeuda));
              restanteNeto = Math.max(0, restanteNeto - abonoDeuda);
            }
          };

          if (abonarGruposPrimero) {
            await abonarDeudasGrupo();
            if (restanteNeto <= 0) continue;
          }

          const pendienteGruposAbierto = [...pendientesDeuda.values()].reduce(
            (s, v) => s + Math.max(0, v),
            0
          );
          // Mensualidad: cascada aunque queden conceptos (se pagan con el excedente después).
          // Solo Liga / concepto dirigido: no cascada a mensualidad ni a otros grupos.
          const aplicarCascadaMensual =
            !soloGrupoDirigido &&
            tarifaAlumno > 0 &&
            (abonarGruposPrimero ? pendienteGruposAbierto <= 0.009 : true) &&
            (lineaEsMensualidad ||
              (esConceptoMensualidad && !grupoDirigidoId) ||
              (!abonarGruposPrimero && pendienteGruposInicial > 0.009));

          const mesDirigidoLinea =
            (typeof analizada.meta?.mes === 'string' && analizada.meta.mes) ||
            mesAPagar ||
            mesInicioCobertura ||
            isoMesLocal();
          const pagosRestanteMensualidad = aplicarCascadaMensual
            ? pagosMensualidadDesdeCredito(restanteNeto, {
                ...optsExcedenteMultiple,
                mesInicioAnticipo: mesInicioCobertura,
                mesDirigido: mesDirigidoLinea,
              })
            : null;

          if (pagosRestanteMensualidad && pagosRestanteMensualidad.length > 0) {
            let consumidoMensual = 0;
            for (let i = 0; i < pagosRestanteMensualidad.length; i++) {
              const pm = pagosRestanteMensualidad[i]!;
              const descEsta =
                i === 0
                  ? descEnLinea > 0
                    ? descEnLinea
                    : descuentoRestanteEnPago
                  : 0;
              const { movimiento, notaPago } = await registrarMovimientoConAuth({
                jugadorId: data.jugadorId,
                grupoId: data.grupoId,
                sedeId: data.sedeId,
                tipo: 'pago',
                concepto: pm.concepto,
                monto: pm.monto,
                fecha: data.fecha,
                notas: data.notas?.trim() || undefined,
                registradoPor: user.nombre,
                responsable: data.responsable,
                metodoPago: data.metodoPago,
                ...(pm.mesAplicado ? { mesAplicado: pm.mesAplicado } : {}),
                ...(descEsta > 0
                  ? {
                      montoDescuento: descEsta,
                      motivoDescuento: motivoLinea,
                    }
                  : {}),
              });
              if (movimiento?.id) idsMovimientos.push(movimiento.id);
              if (notaPago) notasEmitidas.push(notaPago);
              consumidoMensual = Math.round((consumidoMensual + pm.monto) * 100) / 100;
              if (descEsta > 0) {
                descuentoRestanteEnPago = Math.max(
                  0,
                  Math.round((descuentoRestanteEnPago - descEsta) * 100) / 100
                );
              }
            }
            restanteNeto = Math.max(0, Math.round((restanteNeto - consumidoMensual) * 100) / 100);
          } else if (
            aplicarCascadaMensual &&
            lineaEsMensualidad &&
            restanteNeto > 0.009
          ) {
            const descFinal =
              descEnLinea > 0 ? descEnLinea : descuentoRestanteEnPago;
            const { movimiento, notaPago } = await registrarMovimientoConAuth({
              jugadorId: data.jugadorId,
              grupoId: data.grupoId,
              sedeId: data.sedeId,
              tipo: 'pago',
              concepto: conceptoPago,
              monto: restanteNeto,
              fecha: data.fecha,
              notas: data.notas?.trim() || undefined,
              registradoPor: user.nombre,
              responsable: data.responsable,
              metodoPago: data.metodoPago,
              ...(mesDirigidoLinea || mesInicioCobertura
                ? { mesAplicado: mesDirigidoLinea || mesInicioCobertura }
                : {}),
              ...(descFinal > 0
                ? {
                    montoDescuento: descFinal,
                    motivoDescuento: motivoLinea,
                  }
                : {}),
            });
            if (descFinal > 0) descuentoRestanteEnPago = 0;
            if (movimiento?.id) idsMovimientos.push(movimiento.id);
            if (notaPago) notasEmitidas.push(notaPago);
            restanteNeto = 0;
          }

          // Sobrante tras mensualidades → otros conceptos (uniforme, etc.).
          if (!abonarGruposPrimero && restanteNeto > 0.009) {
            await abonarDeudasGrupo();
          }

          if (restanteNeto > 0.009 && !lineaEsMensualidad) {
            const descFinal =
              descEnLinea > 0 ? descEnLinea : descuentoRestanteEnPago;
            const { movimiento, notaPago } = await registrarMovimientoConAuth({
              jugadorId: data.jugadorId,
              grupoId: data.grupoId,
              sedeId: data.sedeId,
              tipo: 'pago',
              concepto: conceptoPago,
              monto: restanteNeto,
              fecha: data.fecha,
              notas: data.notas?.trim() || undefined,
              registradoPor: user.nombre,
              responsable: data.responsable,
              metodoPago: data.metodoPago,
              ...(descFinal > 0
                ? {
                    montoDescuento: descFinal,
                    motivoDescuento: motivoLinea,
                  }
                : {}),
            });
            if (descFinal > 0) descuentoRestanteEnPago = 0;
            if (movimiento?.id) idsMovimientos.push(movimiento.id);
            if (notaPago) notasEmitidas.push(notaPago);
          }
        }
      }

      if (usarPrecarga) {
        if (precargasCreadas <= 0) {
          throw new Error('No se precargó ningún pago. Revisa montos y conceptos.');
        }
        showMsg(
          `${precargasCreadas} pago(s) precargado(s) para ${
            alumnoActivo?.nombre || alumnoSeleccionado?.nombre || 'el alumno'
          }. Confírmalos en la pestaña Precargas para registrarlos como verificados.`,
          'success'
        );
        onPagoRegistrado?.({ precarga: true });
        aplicarPreset('aca', 'pago');
        patchForm({
          fecha: getLocalTodayISO(),
          notas: '',
          monto: 0,
        });
        setAplicarDescuento(false);
        setItemsDescuento([]);
        setCobroMultiple(false);
        setLineasCobro([]);
        setMontoClienteMultiple(0);
        firmaLineasCobroRef.current = '';
        setMesAPagar(null);
        return;
      }

      if (deudaTrasAbono && deudaCobroCobrable(deudaTrasAbono)) {
        setDeudasGrupoAlumno((prev) => fusionarDeudasGrupoAcademia(prev, deudaTrasAbono));
        setDeudaActiva(deudaTrasAbono);
      }

      let quedoAlCorriente = false;
      let adeudoTrasPago = 0;
      let adeudoDetalleTrasPago: { mes: string; mesLabel?: string; monto: number }[] = [];
      let resumenActualizado: ResumenAdeudosAlumno | null = null;
      try {
        resumenActualizado = await cargarAdeudosAlumno(data.jugadorId, true);
        const notaConGrupo = notasEmitidas.find((n) => n.grupoCobroId);
        const deudaReciente =
          deudaTrasAbono ??
          (notaConGrupo ? deudaCobroDesdeNotaGrupo(notaConGrupo) : null);
        const deudasRefrescadas = await refrescarDeudasGrupoAlumno(data.jugadorId, deudaReciente);
        const deudasTicket = deduplicarDeudasGrupoResumen(
          fusionarDeudasGrupoAcademia(deudasRefrescadas, deudaTrasAbono)
        );
        const ticketAdeudo = buildDesgloseAdeudoAcademia(resumenActualizado, deudasTicket);
        adeudoTrasPago = ticketAdeudo.adeudoPendiente;
        adeudoDetalleTrasPago = ticketAdeudo.adeudoDetalle;
      } catch {
        /* adeudo en ticket se consulta al imprimir */
      }

      const lineasTicket =
        notasEmitidas.length > 0
          ? lineasCobroDesdeNotasEmitidas(notasEmitidas)
          : lineasEfectivas;

      let notaUnificada: NotaPago | null = null;
      try {
        notaUnificada = await ApiService.unificarNotasDesdeEmitidas(notasEmitidas, {
          lineas: lineasTicket.length ? lineasTicket : lineasEfectivas,
          montoDescuento: descMonto,
          montoBrutoReferencia: montoBrutoReferenciaTicket,
          descuentosPorLinea: mapaDesc,
          sedeId: data.sedeId,
          origen: 'ACADEMIA',
          metodoPago: data.metodoPago,
          fechaPago: data.fecha,
          alumnoId: data.jugadorId,
          tipoComprobante: 'PAGO',
          adeudoPendiente: adeudoTrasPago,
          adeudoDetalle: adeudoDetalleTrasPago,
        });
      } catch {
        notaUnificada = notasEmitidas.find((n) => n?.folio || n?.id) ?? null;
      }
      if (!notaUnificada) {
        throw new Error('El pago se registró, pero no se pudo generar la nota de comprobante.');
      }
      setNotasRefreshKey((n) => n + 1);

      setLibroRefresh((n) => n + 1);
      try {
        const [movsRaw, notas] = await Promise.all([
          ApiService.getMovimientos(data.jugadorId),
          ApiService.listNotasPago({
            alumnoId: data.jugadorId,
            origen: 'ACADEMIA',
            tipoComprobante: 'PAGO',
          }).catch(() => [] as NotaPago[]),
        ]);
        const movs = enriquecerMovimientosAcademiaConNotas(movsRaw, notas);
        const movsConUni = enlazarNotaUnificadaEnHistorial(movs, {
          notaUnificada,
          idsNotasEmitidas: notasEmitidas.map((n) => n.id),
          foliosNotasEmitidas: notasEmitidas.map((n) => n.folio),
          idsMovimientos: idsMovimientos.length ? idsMovimientos : undefined,
        });
        setHistorialAlumno(historialPagosDeMovimientos(movsConUni));
        setMovimientosAlumnoActivo(movsConUni);
        const resumenRecarga = await cargarAdeudosAlumno(data.jugadorId, true);
        const deudasRefrescadas = await refrescarDeudasGrupoAlumno(data.jugadorId, deudaTrasAbono);
        const deudasTicketRecarga = deduplicarDeudasGrupoResumen(
          fusionarDeudasGrupoAcademia(deudasRefrescadas, deudaTrasAbono)
        );
        const ticketRecarga = buildDesgloseAdeudoAcademia(resumenRecarga, deudasTicketRecarga);
        adeudoTrasPago = ticketRecarga.adeudoPendiente;
        adeudoDetalleTrasPago = ticketRecarga.adeudoDetalle;
        const adeudoMensualTrasPago = Math.max(0, resumenRecarga?.totalAdeudoPendiente ?? 0);
        quedoAlCorriente =
          adeudoTrasPago <= 0.009 &&
          debeMarcarAlCorrienteTrasPago(
            alumnoSeleccionado,
            soloDescuento ? 'descuento' : 'pago',
            true
          );
        if (quedoAlCorriente) {
          try {
            await ApiService.marcarAlumnoAlCorriente(data.jugadorId);
            onAlumnoEstatusActualizado?.(data.jugadorId);
          } catch {
            setJugadores((prev) =>
              prev.map((j) =>
                j.id === data.jugadorId ? { ...j, estatusPago: estatusAnterior } : j
              )
            );
            showMsg(
              'Pago registrado, pero no se pudo actualizar el estatus del alumno en el servidor.',
              'error'
            );
            aplicarPreset('aca', 'pago');
            patchForm({
              fecha: getLocalTodayISO(),
              notas: '',
              monto: adeudoTrasPago,
            });
            setAplicarDescuento(false);
            setItemsDescuento([]);
            setCobroMultiple(false);
            setLineasCobro([]);
            setMontoClienteMultiple(0);
            firmaLineasCobroRef.current = '';
            setMesAPagar(null);
            return;
          }
        }
      } catch {
        /* historial se refresca en el próximo libro */
      }

      const msgDesc =
        descMonto > 0
          ? ` Descuento${itemsValidos.length > 1 ? 's' : ''} ${formatMonto(descMonto)}${
              lineaDescLabel ? ` en «${lineaDescLabel}»` : ''
            }.`
          : '';
      const msgEstatus = quedoAlCorriente || adeudoTrasPago <= 0 ? ' Estatus: al corriente.' : '';
      const msgEstados =
        lineasEfectivas.length > 1 &&
        (resumenEstados.parciales > 0 || resumenEstados.completos > 0)
          ? ` ${[
              resumenEstados.completos > 0 ? `${resumenEstados.completos} completo(s)` : null,
              resumenEstados.parciales > 0 ? `${resumenEstados.parciales} parcial(es)` : null,
            ]
              .filter(Boolean)
              .join(', ')}.`
          : '';
      const msgMulti =
        lineasEfectivas.length > 1
          ? ` Cobro múltiple: ${lineasEfectivas.length} conceptos.`
          : soloDescuento
            ? ' Solo descuento.'
            : '';
      const msgNota = notaUnificada
        ? notasEmitidas.length > 1 || Boolean(notaUnificada.unificada)
          ? ` Nota del pago: ${notaUnificada.folio}.`
          : ` Nota: ${notaUnificada.folio}.`
        : '';
      showMsg(
        `Pago registrado para ${alumnoActivo?.nombre || alumnoSeleccionado?.nombre || 'el alumno'}.${msgMulti}${msgEstados}${msgDesc}${msgEstatus}${msgNota}`,
        'success'
      );
      if (form.jugadorId && form.monto > 0.009 && form.metodoPago) {
        const guardado = guardarHabitoCobroAlumno({
          jugadorId: form.jugadorId,
          concepto: form.concepto || 'Mensualidad',
          monto: form.monto,
          metodoPago: form.metodoPago,
        });
        if (guardado) setHabitoCobro(guardado);
      }
      onPagoRegistrado?.();
      aplicarPreset('aca', 'pago');
      // No dejar la tarifa sugerida si ya no hay adeudo (evita "debe" el monto del descuento).
      patchForm({
        fecha: getLocalTodayISO(),
        notas: '',
        monto: adeudoTrasPago > 0 ? adeudoTrasPago : 0,
      });
      setMesAPagar(null);
      setAplicarDescuento(false);
      setItemsDescuento([]);
      setCobroMultiple(false);
      setLineasCobro([]);
      setMontoClienteMultiple(0);
      firmaLineasCobroRef.current = '';
    } catch (err: unknown) {
      setPagoError(mensajeErrorPago(err));
    } finally {
      submitEnCursoRef.current = false;
      setSubmitting(false);
    }
  };

  const montoCobroRapido = cobroMultiple
    ? Math.max(0, montoClienteMultiple || totalACobrarMultiple || 0)
    : form.monto;
  const puedeCobrarDesdeResumen =
    Boolean(form.jugadorId) &&
    pagoHabilitado &&
    !submitting &&
    (cobroMultiple
      ? lineasCobro.some(lineaCobroActiva) && montoClienteMultiple > 0.009
      : form.monto > 0.009 || (aplicarDescuento && montoDescuentoNum > 0));

  return (
    <div className="space-y-4">
      {!form.jugadorId || !alumnoActivo ? (
        <p className="text-sm text-gray-400 py-8 text-center">Cargando datos del alumno…</p>
      ) : (
        <>
              <form onSubmit={handleSubmitAlumno} className="space-y-3" noValidate>
                <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50/80 to-white p-4 sm:p-5 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-betis-green text-white flex items-center justify-center shrink-0">
                      <UserRound className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-lg font-black text-gray-900 flex items-center gap-2 flex-wrap">
                            {alumnoActivo.nombre}
                            {alumnoActivo.esPrueba && (
                              <span className="text-[9px] font-black uppercase tracking-wider text-amber-700 bg-amber-100 border border-amber-200 rounded px-1.5 py-0.5">
                                Muestra
                              </span>
                            )}
                            {alumnoActivo.activo === false && (
                              <span className="text-[9px] font-black uppercase tracking-wider text-rose-700 bg-rose-100 border border-rose-200 rounded px-1.5 py-0.5">
                                Baja
                              </span>
                            )}
                          </h3>
                          <p className="text-sm text-emerald-800 font-semibold">
                            {alumnoActivo.grupoNombre}
                            {grupoActivo?.categoria ? ` · ${grupoActivo.categoria}` : ''}
                            {' · '}
                            ref. {formatMonto(tarifaAlumno)}
                          </p>
                        </div>
                        {puedeEditarJugador && alumnoActivo.jugadorId && (
                          <button
                            type="button"
                            id="btn-editar-jugador-pagos"
                            title={
                              alumnoActivo.activo === false
                                ? 'Editar y activar en Catálogos'
                                : 'Editar'
                            }
                            onClick={() => {
                              const gId =
                                seleccionAlumno?.grupoId || form.grupoId || grupoId;
                              setCatalogoJugadorFocus({
                                sedeId: seleccionAlumno?.sedeId || sedeId,
                                grupoId: gId,
                                jugadorId: alumnoActivo.jugadorId,
                                nombre: alumnoActivo.nombre,
                                grupoNombre: alumnoActivo.grupoNombre,
                              });
                              setView?.('gerencia-catalogos');
                            }}
                            className="shrink-0 p-2 rounded-lg border border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {estatusMostrado && (
                        <span
                          className={`inline-block mt-2 text-xs font-black uppercase tracking-wide px-2.5 py-1 rounded-lg ${clasesBadgeEstatusPago(estatusMostrado)}`}
                        >
                          {labelEstatusPago(estatusMostrado)}
                        </span>
                      )}
                    </div>
                  </div>

                  {puedeJustificarLiga && alumnoActivo.jugadorId ? (
                    <div
                      className={`rounded-xl border px-3 py-2.5 flex flex-wrap items-center justify-between gap-3 ${
                        alumnoActivo.ligaLocalPerdonada
                          ? 'border-amber-200 bg-amber-50/80'
                          : 'border-emerald-200 bg-emerald-50/80'
                      }`}
                    >
                      <div className="min-w-0">
                        <p
                          className={`text-[9px] font-bold uppercase tracking-wide ${
                            alumnoActivo.ligaLocalPerdonada
                              ? 'text-amber-800/80'
                              : 'text-emerald-800/80'
                          }`}
                        >
                          Liga Local
                        </p>
                        <p
                          className={`text-xs font-semibold ${
                            alumnoActivo.ligaLocalPerdonada
                              ? 'text-amber-950'
                              : 'text-emerald-950'
                          }`}
                        >
                          {alumnoActivo.ligaLocalPerdonada
                            ? 'Off — perdonada (no se cobra)'
                            : 'On — se cobra'}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={alumnoActivo.ligaLocalPerdonada !== true}
                        disabled={togglingLigaPerdon}
                        title={
                          alumnoActivo.ligaLocalPerdonada
                            ? 'Activar cobro de Liga Local'
                            : 'Perdonar Liga Local (apagar cobro)'
                        }
                        onClick={() => void handleToggleLigaLocalPerdonada()}
                        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${
                          alumnoActivo.ligaLocalPerdonada ? 'bg-gray-300' : 'bg-emerald-600'
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                            alumnoActivo.ligaLocalPerdonada
                              ? 'translate-x-1'
                              : 'translate-x-6'
                          }`}
                        />
                      </button>
                    </div>
                  ) : null}

                  <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
                    <p className="text-[10px] font-black uppercase text-gray-400 tracking-wider">
                      Resumen financiero · {mesActual}
                    </p>
                    {resumenFinanciero ? (
                      <>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                          <span className="text-gray-500">Monto a pagar</span>
                          <span className="font-black text-right">
                            {formatMonto(resumenFinanciero.montoAPagar)}
                          </span>
                          {resumenFinanciero.totalDescuentos > 0.009 ? (
                            <>
                              <span className="text-violet-700">Descuento (mes)</span>
                              <span className="font-bold text-violet-700 text-right">
                                −{formatMonto(resumenFinanciero.totalDescuentos)}
                              </span>
                            </>
                          ) : null}
                          <span className="text-gray-500">Total pagado</span>
                          <span className="font-bold text-emerald-700 text-right">
                            {formatMonto(resumenFinanciero.montoPagado)}
                          </span>
                          <span className="font-bold text-gray-800 pt-1 border-t border-gray-100">
                            Adeudo del mes
                          </span>
                          <span
                            className={`text-lg font-black text-right pt-1 border-t border-gray-100 ${
                              resumenFinanciero.montoAdeudado > 0
                                ? 'text-red-600'
                                : 'text-emerald-600'
                            }`}
                          >
                            {formatMonto(resumenFinanciero.montoAdeudado)}
                          </span>
                        </div>
                        {resumenFinanciero.montoAdeudado <= 0 &&
                        resumenAdeudos &&
                        resumenAdeudos.totalAdeudoPendiente > 0 ? (
                          <p className="text-xs text-amber-800 flex items-center gap-1 font-semibold">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            Mes cubierto; hay adeudo de meses anteriores
                          </p>
                        ) : null}
                        {resumenFinanciero.montoAdeudado <= 0 &&
                        totalDeudaCombinada <= 0.009 &&
                        !cargandoDeudasGrupo &&
                        !loadingAdeudos &&
                        saldoAFavorVisible <= 0.009 ? (
                          <p className="text-xs text-emerald-700 flex items-center gap-1 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Al corriente
                          </p>
                        ) : null}
                        {saldoAFavorVisible > 0.009 ? (
                          <div className="flex justify-between items-center gap-3 text-sm border-t border-emerald-100 pt-2">
                            <span className="font-bold text-emerald-800">Saldo a favor</span>
                            <span className="font-black text-emerald-600">
                              {formatMonto(saldoAFavorVisible)}
                            </span>
                          </div>
                        ) : null}
                        {(cargandoDeudasGrupo || loadingAdeudos) &&
                        desgloseAdeudo.adeudoDetalle.length === 0 ? (
                          <p className="text-xs text-gray-500 flex items-center gap-1">
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            Actualizando deudas…
                          </p>
                        ) : null}
                        {desgloseAdeudo.adeudoDetalle.length > 0 ? (
                          <details className="rounded-lg border border-red-100 bg-red-50/40 group">
                            <summary className="cursor-pointer list-none flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-bold text-red-900 [&::-webkit-details-marker]:hidden">
                              <span>
                                Total deuda {formatMonto(desgloseAdeudo.adeudoPendiente)}
                              </span>
                              <ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180" />
                            </summary>
                            <div className="px-2.5 pb-2.5 space-y-2 border-t border-red-100/80 pt-2">
                              {desgloseAdeudo.mensualidades.length > 0 ? (
                                <ul className="space-y-1">
                                  {desgloseAdeudo.mensualidades.map((m) => (
                                    <li
                                      key={m.mes}
                                      className="flex justify-between gap-3 text-xs text-gray-800"
                                    >
                                      <span className="truncate">{m.mesLabel ?? m.mes}</span>
                                      <span className="font-bold text-red-700 shrink-0">
                                        {formatMonto(m.monto)}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              ) : null}
                              {desgloseAdeudo.otrosConceptos.length > 0 ? (
                                <ul className="space-y-1">
                                  {desgloseAdeudo.otrosConceptos.map((d) => {
                                    const deudaId = d.mes.slice(PREFIJO_DEUDA_GRUPO.length);
                                    return (
                                      <li key={d.mes}>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            seleccionarDeudaGrupo(deudaId);
                                            setDetalleCobroAbierto(true);
                                          }}
                                          className="w-full flex justify-between gap-3 text-xs text-left rounded-md px-1.5 py-1 hover:bg-amber-50 cursor-pointer"
                                        >
                                          <span className="truncate font-medium">
                                            {d.mesLabel ?? 'Deuda'}
                                          </span>
                                          <span className="font-bold text-amber-800 shrink-0">
                                            {formatMonto(d.monto)}
                                          </span>
                                        </button>
                                      </li>
                                    );
                                  })}
                                </ul>
                              ) : null}
                            </div>
                          </details>
                        ) : null}
                      </>
                    ) : (
                      <p className="text-xs text-gray-500 flex items-center gap-1">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Cargando resumen…
                      </p>
                    )}

                    <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50/70 p-3 space-y-2.5">
                      <p className="text-[10px] font-black uppercase tracking-wider text-emerald-900">
                        Cobrar ahora
                      </p>
                      {(habitoCobroConfiable(habitoCobro) &&
                        habitoCobro &&
                        form.jugadorId === habitoCobro.jugadorId) ||
                      (precargaUltimoPago &&
                        form.jugadorId === precargaUltimoPago.jugadorId) ? (
                        <p className="text-[10px] text-emerald-800 font-semibold">
                          <Sparkles className="w-3 h-3 inline mr-1 text-emerald-600" />
                          {habitoCobroConfiable(habitoCobro) && habitoCobro
                            ? `Autocompletado: ${habitoCobro.concepto} · ${formatMonto(habitoCobro.monto)} · ${labelMetodoPago(habitoCobro.metodoPago)}`
                            : precargaUltimoPago
                              ? `Autocompletado: ${precargaUltimoPago.concepto} · ${formatMonto(precargaUltimoPago.monto)} · ${labelMetodoPago(precargaUltimoPago.metodoPago)}`
                              : null}
                        </p>
                      ) : (
                        <p className="text-[10px] text-emerald-800/90">
                          Confirma el monto y el método para registrar. Si necesitas descuento u otro
                          producto, abre el detalle.
                        </p>
                      )}
                      <label className="block">
                        <span className="text-[9px] font-bold text-emerald-800 uppercase">
                          Monto que paga
                        </span>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          disabled={submitting || cobroMultiple}
                          value={
                            cobroMultiple
                              ? montoClienteMultiple || ''
                              : form.monto || ''
                          }
                          onChange={(e) => {
                            const v = e.target.value === '' ? 0 : Number(e.target.value);
                            if (cobroMultiple) {
                              aplicarMontoClienteMultiple(v);
                              return;
                            }
                            patchForm({ monto: v }, ['monto']);
                          }}
                          placeholder={
                            brutoCobroReferencia > 0.009
                              ? formatMonto(
                                  aplicarDescuento && montoDescuentoNum > 0
                                    ? aPagarTrasDescuento
                                    : brutoCobroReferencia
                                )
                              : '0.00'
                          }
                          className="mt-1 w-full py-2.5 px-3 border border-emerald-200 rounded-lg text-base font-black bg-white"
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
                                ? 'bg-betis-green text-white'
                                : 'bg-white text-gray-600 border border-gray-200'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                      {deudaLigaLocal && !alumnoActivo?.ligaLocalPerdonada ? (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={pagarSoloLigaLocal}
                          className="w-full py-2.5 rounded-xl border-2 border-amber-300 bg-amber-50 text-amber-950 font-black text-sm cursor-pointer hover:bg-amber-100 disabled:opacity-50"
                        >
                          Solo Liga Local · {formatMonto(deudaLigaLocal.pendiente)}
                        </button>
                      ) : null}
                      <button
                        type="submit"
                        disabled={!puedeCobrarDesdeResumen}
                        className="w-full py-3 bg-betis-green text-white rounded-xl font-black text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <Save className="w-4 h-4" />
                        {submitting
                          ? 'Guardando…'
                          : montoCobroRapido > 0.009
                            ? `Registrar pago · ${formatMonto(montoCobroRapido)}`
                            : 'Registrar pago'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetalleCobroAbierto((v) => !v)}
                        className="w-full text-[11px] font-bold text-emerald-900/80 hover:text-emerald-950 cursor-pointer inline-flex items-center justify-center gap-1"
                      >
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform ${
                            detalleCobroAbierto ? 'rotate-180' : ''
                          }`}
                        />
                        {detalleCobroAbierto
                          ? 'Ocultar detalle del cobro'
                          : 'Abrir detalle / más opciones'}
                      </button>
                    </div>
                  </div>
                </div>

              {!modoCobroRapido ? (
                <AdeudosMensualesPanel
                  user={user}
                  jugadorId={form.jugadorId}
                  tarifaMensual={tarifaEfectiva}
                  resumen={resumenAdeudos}
                  loading={loadingAdeudos}
                  showMsg={showMsg}
                  onJustificado={(actualizado) => {
                    setResumenAdeudos(actualizado);
                    const pendientes = (actualizado.meses ?? [])
                      .filter((m) => m.montoExigible > 0.009)
                      .sort((a, b) => a.mes.localeCompare(b.mes));
                    const seleccionado = mesAPagar
                      ? actualizado.meses.find((m) => m.mes === mesAPagar)
                      : undefined;
                    if (
                      seleccionado &&
                      seleccionado.montoExigible <= 0.009 &&
                      pendientes[0]
                    ) {
                      setMesAPagar(pendientes[0].mes);
                    }
                    const pendienteNeto = Math.max(
                      0,
                      Math.round(
                        (actualizado.totalAdeudoPendiente -
                          Math.max(0, Number(actualizado.saldoAFavor) || 0)) *
                          100
                      ) / 100
                    );
                    aplicarMontoAdeudo(pendienteNeto);
                  }}
                  onImprimirEstadoCuenta={() =>
                    imprimirEstadoCuentaAlumno({
                      nombreAlumno:
                        alumnoActivo?.nombre || alumnoSeleccionado?.nombre || 'Alumno',
                      grupoNombre:
                        alumnoActivo?.grupoNombre ||
                        grupos.find((g) => g.id === form.grupoId)?.nombre,
                      estatusPago: estatusMostrado || alumnoActivo?.estatusPago,
                      resumen: resumenAdeudos,
                      historial: historialFilas,
                      deudasGrupo: deudasGrupoAlumno,
                      onBloqueoPopup: () =>
                        showMsg(
                          'Permite ventanas emergentes para imprimir el estado de cuenta.',
                          'error'
                        ),
                    })
                  }
                />
              ) : null}

              {detalleCobroAbierto ? (
                <div className="rounded-xl border-2 border-emerald-200 bg-white p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-black uppercase tracking-wider text-emerald-900">
                      Registrar pago · detalle
                    </p>
                    <button
                      type="button"
                      onClick={() => setDetalleCobroAbierto(false)}
                      className="text-[10px] font-bold text-emerald-800 hover:underline cursor-pointer"
                    >
                      Cerrar
                    </button>
                  </div>
                  {deudaLigaLocal && !alumnoActivo?.ligaLocalPerdonada ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-wider text-amber-900">
                          Deuda Liga Local
                        </p>
                        <p className="text-xs font-semibold text-amber-950">
                          {formatMonto(deudaLigaLocal.pendiente)} pendiente
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={pagarSoloLigaLocal}
                        className={`shrink-0 px-3 py-2 rounded-lg text-xs font-black cursor-pointer disabled:opacity-50 ${
                          deudaActiva?.id === deudaLigaLocal.id &&
                          esConceptoLigaLocalTexto(form.concepto)
                            ? 'bg-amber-700 text-white'
                            : 'bg-white border border-amber-300 text-amber-950 hover:bg-amber-100'
                        }`}
                      >
                        {deudaActiva?.id === deudaLigaLocal.id &&
                        esConceptoLigaLocalTexto(form.concepto)
                          ? 'Solo Liga seleccionada'
                          : 'Pagar solo Liga'}
                      </button>
                    </div>
                  ) : null}
                {habitoCobroConfiable(habitoCobro) &&
                habitoCobro &&
                form.jugadorId === habitoCobro.jugadorId ? (
                  <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/90 px-3 py-2.5">
                    <Sparkles className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-black uppercase tracking-wider text-sky-900">
                        Pago habitual autocompletado
                      </p>
                      <p className="text-[10px] text-sky-800/90 font-semibold">
                        {habitoCobro.concepto} · {formatMonto(habitoCobro.monto)} ·{' '}
                        {labelMetodoPago(habitoCobro.metodoPago)}
                        {habitoCobro.rachas > 2 ? ` · ${habitoCobro.rachas} veces` : ''}
                      </p>
                    </div>
                  </div>
                ) : precargaUltimoPago && form.jugadorId === precargaUltimoPago.jugadorId ? (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2.5">
                    <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-black uppercase tracking-wider text-amber-900">
                        Precarga del último pago
                      </p>
                      <p className="text-[10px] text-amber-800/90 font-semibold">
                        {precargaUltimoPago.concepto} · {formatMonto(precargaUltimoPago.monto)} ·{' '}
                        {labelMetodoPago(precargaUltimoPago.metodoPago)} ·{' '}
                        {formatFechaPago(precargaUltimoPago.fecha)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPrecargaUltimoPago(null)}
                      className="text-[9px] font-bold text-amber-700 uppercase shrink-0 cursor-pointer hover:underline"
                    >
                      Cerrar
                    </button>
                  </div>
                ) : null}
            <CobroDeudaAcordeon
              activo={form.tipo === 'pago' && Boolean(form.jugadorId)}
              payload={payloadDeudaEfectivo}
              deuda={deudaActiva}
              deudaSincronizada={deudaSincronizada}
              pagoHabilitado={pagoHabilitado}
              referenciaPendiente={referenciaPagoPendiente}
              requiereGuardarDeuda={false}
              modoActualizarPago={modoActualizarPago}
              aplicarDescuento={aplicarDescuento}
              montoDescuento={montoDescuentoNum}
              montoNetoConDescuento={aPagarTrasDescuento}
              partesDeudaTotal={partesDeudaTotal}
              onDeudaChange={setDeudaActiva}
              disabled={submitting}
              onError={(msg) => showMsg(msg, 'error')}
              tone="emerald"
              onDeudaGuardada={(d) => {
                if (form.jugadorId) {
                  void refrescarDeudasGrupoAlumno(form.jugadorId, d);
                }
                if (cobroMultiple) {
                  if (montoClienteMultiple <= 0.009) {
                    aplicarMontoClienteMultiple(d.pendiente);
                  }
                } else {
                  const bruto =
                    totalDeudaCombinada > 0.009 ? totalDeudaCombinada : d.pendiente;
                  const monto =
                    aplicarDescuento && montoDescuentoNum > 0
                      ? Math.max(0, Math.round((bruto - montoDescuentoNum) * 100) / 100)
                      : bruto;
                  patchForm({ monto }, ['monto']);
                }
              }}
              pasoDeuda={
                <>
                  {cobroMultiple ? (
                    <>
                      <CobroMultipleLineas
                        lineas={lineasCobro}
                        onChange={actualizarLineasCobro}
                        sugerencias={sugerenciasCobroMultiple}
                        disabled={submitting}
                        tone="emerald"
                        titulo="Conceptos de la deuda"
                        montoInicialAlAgregar="referencia"
                      />
                      <p className="text-[10px] text-emerald-800/90 px-1">
                        Elige los conceptos de la deuda y, abajo, cuánto paga el cliente.
                      </p>
                    </>
                  ) : (
                    <>
                      <SelectorConceptosPorClasificacion
                        valorId={form.conceptoPresetId}
                        onElegir={(id) => aplicarPreset(id)}
                        opciones={conceptosDisponibles.map((p) => {
                          const sugerido = calcularMontoSugerido(p, tarifaAlumno);
                          const monto =
                            sugerido != null && sugerido > 0 ? sugerido : p.montoSugerido;
                          return {
                            id: p.id,
                            label: p.label,
                            clasificacion: p.clasificacionNombre || clasificacionDeClave(p.clave),
                            detalle: monto != null && monto > 0 ? formatMonto(monto) : undefined,
                          };
                        })}
                      />
                      {modoActualizarPago && desgloseAdeudo.otrosConceptos.length > 0 ? (
                        <p className="text-[10px] text-emerald-800 bg-emerald-50 rounded-lg px-3 py-2">
                          También puedes pulsar un concepto del <strong>desglose de deuda</strong>{' '}
                          (arriba). El seleccionado aparece en «Aplicar a» del descuento.
                        </p>
                      ) : null}
                      <label className="block text-[9px] font-bold text-gray-400 uppercase">
                        Concepto de la deuda
                        <input
                          value={form.concepto}
                          onChange={(e) => patchForm({ concepto: e.target.value }, ['concepto'])}
                          className="mt-1 w-full px-3 py-2 border rounded-lg text-xs block"
                        />
                      </label>
                      {(() => {
                        const tarifaOp = tarifaOperativaPorConceptoId(presetDeudaSimple?.id);
                        if (!tarifaOp) return null;
                        const brutoRef = brutoParaTarifaOperativa({
                          tarifa: tarifaOp,
                          tarifaAlumno,
                          adeudoBase,
                          montoMesSeleccionado: mesAPagar ? montoMesSeleccionado : null,
                        });
                        const desc = descuentoParaTarifaOperativa(brutoRef, tarifaOp.montoNeto);
                        return (
                          <p className="text-[10px] text-emerald-900 bg-emerald-50 rounded-lg px-3 py-2">
                            Deuda <strong>{formatMonto(brutoRef)}</strong>
                            {desc > 0.009 ? (
                              <>
                                {' '}
                                · desc. −{formatMonto(desc)}
                              </>
                            ) : null}
                            {' '}
                            · a pagar <strong>{formatMonto(tarifaOp.montoNeto)}</strong>
                            {(tarifaOp.cantidadMeses ?? 0) > 1
                              ? ` · cubre ${tarifaOp.cantidadMeses} meses`
                              : ''}
                            {mesAPagar ? ` · mes ${labelMesAdeudo(mesAPagar)}` : ''}
                            {tarifaOp.forzarMetodoPago === 'EFECTIVO' ? ' · método: efectivo' : ''}
                          </p>
                        );
                      })()}
                      {esConceptoMensualidad ? (
                      <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 px-3 py-2.5 space-y-2">
                        <p className="text-[10px] font-black uppercase tracking-wider text-emerald-900">
                          Mes a pagar
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => seleccionarMesAPagar(isoMesLocal())}
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer ${
                              mesAPagar === isoMesLocal()
                                ? 'bg-emerald-700 text-white'
                                : 'bg-white text-emerald-900 border border-emerald-200'
                            }`}
                          >
                            Mes actual
                          </button>
                          {mesAdeudoMasAntiguo(resumenAdeudos) &&
                          mesAdeudoMasAntiguo(resumenAdeudos) !== isoMesLocal() ? (
                            <button
                              type="button"
                              onClick={() =>
                                seleccionarMesAPagar(mesAdeudoMasAntiguo(resumenAdeudos))
                              }
                              className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer ${
                                mesAPagar === mesAdeudoMasAntiguo(resumenAdeudos)
                                  ? 'bg-emerald-700 text-white'
                                  : 'bg-white text-emerald-900 border border-emerald-200'
                              }`}
                            >
                              Mes más antiguo
                            </button>
                          ) : null}
                          {mesesSeleccionables.map((m) => (
                            <button
                              key={m.mes}
                              type="button"
                              onClick={() => seleccionarMesAPagar(m.mes)}
                              className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                                mesAPagar === m.mes
                                  ? m.esAnticipo
                                    ? 'bg-sky-700 text-white'
                                    : 'bg-emerald-700 text-white'
                                  : m.esAnticipo
                                    ? 'bg-white text-sky-900 border border-sky-200'
                                    : 'bg-white text-emerald-900 border border-emerald-200'
                              }`}
                            >
                              <Calendar className="w-3 h-3" />
                              {m.esAnticipo && !m.mesLabel.startsWith('Anticipo')
                                ? `Anticipo ${m.mesLabel}`
                                : m.mesLabel}
                              {m.montoExigible > 0 && (
                                <span className="opacity-80">{formatMonto(m.montoExigible)}</span>
                              )}
                            </button>
                          ))}
                        </div>
                        <p className="text-[11px] text-emerald-900">
                          El abono cubre primero{' '}
                          <strong>
                            {labelMesAdeudo(mesAPagar || mesInicioCobertura || isoMesLocal())}
                          </strong>
                          . Solo si el pago supera esa deuda se reparte el excedente.
                        </p>
                      </div>
                      ) : null}
                      {resumenAdeudos && resumenAdeudos.totalAdeudoPendiente > 0 && esConceptoMensualidad && (
                        <p className="text-xs text-emerald-800 bg-emerald-50 rounded-lg px-3 py-2">
                          Adeudo pendiente:{' '}
                          <strong>{formatMonto(resumenAdeudos.totalAdeudoPendiente)}</strong>
                        </p>
                      )}
                      {form.tipo === 'pago' &&
                        form.jugadorId &&
                        esConceptoMensualidad &&
                        mesAPagar &&
                        !mesSeleccionadoAdeudo &&
                        tarifaAlumno > 0 && (
                          <p className="text-xs text-emerald-800 bg-emerald-50 rounded-lg px-3 py-2">
                            {esMesAnticipoAcademia(mesAPagar) ? 'Anticipo' : 'Referencia'}{' '}
                            {labelMesAdeudo(mesAPagar)}:{' '}
                            <strong>{formatMonto(tarifaAlumno)}</strong>
                            {esMesAnticipoAcademia(mesAPagar)
                              ? ' · queda registrado como adelanto'
                              : ''}
                          </p>
                        )}
                      {form.tipo === 'pago' &&
                        form.jugadorId &&
                        esConceptoMensualidad &&
                        !mesAPagar &&
                        (resumenAdeudos?.totalAdeudoPendiente ?? 0) <= 0.009 &&
                        tarifaAlumno > 0 && (
                          <p className="text-xs text-sky-800 bg-sky-50 rounded-lg px-3 py-2">
                            Al corriente: puedes adelantar meses (elige chips o cobra N × tarifa en
                            automático).
                          </p>
                        )}

                  <details
                    className="rounded-xl border border-violet-200 bg-violet-50/40 group"
                    open={cobroMultiple || aplicarDescuento ? true : undefined}
                  >
                    <summary className="cursor-pointer list-none flex items-center justify-between gap-2 px-3 py-2.5 select-none [&::-webkit-details-marker]:hidden">
                      <span className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-violet-950">
                        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                        Más opciones
                      </span>
                      <span className="text-[10px] font-semibold text-violet-800/80">
                        Descuento u otro producto
                      </span>
                      <ChevronDown className="w-4 h-4 text-violet-700 shrink-0 transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="px-3 pb-3 space-y-3 border-t border-violet-100 pt-3">
                      <label className="flex items-start gap-2 text-xs text-violet-950 cursor-pointer font-medium">
                        <input
                          type="checkbox"
                          checked={cobroMultiple}
                          onChange={(e) => {
                            const on = e.target.checked;
                            setCobroMultiple(on);
                            if (on && lineasCobro.length === 0 && form.concepto && form.monto > 0) {
                              const id = `linea-${Date.now()}`;
                              const montoInicial = form.monto;
                              setMontoClienteMultiple(montoInicial);
                              actualizarLineasCobro([
                                {
                                  id,
                                  concepto: form.concepto,
                                  monto: 0,
                                  meta: {
                                    presetId: form.conceptoPresetId,
                                    mes: esConceptoMensualidad
                                      ? mesAPagar || undefined
                                      : undefined,
                                    montoEsperado:
                                      adeudoBase > 0
                                        ? adeudoBase
                                        : form.monto > 0
                                          ? form.monto
                                          : undefined,
                                  },
                                },
                              ]);
                              if (montoInicial > 0) {
                                aplicarMontoClienteMultiple(montoInicial);
                              }
                              if (aplicarDescuento) {
                                setItemsDescuento((prev) =>
                                  prev.map((d) => ({ ...d, lineaId: d.lineaId || id }))
                                );
                              }
                            }
                            if (!on) {
                              setLineasCobro([]);
                              setMontoClienteMultiple(0);
                              firmaLineasCobroRef.current = '';
                              setItemsDescuento((prev) =>
                                prev.map((d) => ({ ...d, lineaId: null }))
                              );
                            }
                          }}
                          className="mt-0.5 rounded border-violet-300"
                        />
                        <span>
                          <span className="block font-bold">Agregar otro producto a este cobro</span>
                          <span className="block text-[10px] text-violet-800/90 font-medium mt-0.5">
                            Uniforme, inscripción u otro concepto junto con la mensualidad.
                          </span>
                        </span>
                      </label>

                      {inscripcionTardiaAcademia ? (
                        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
                          Inscripción/cobro en día ≥ 20: puedes aplicar descuento a la(s)
                          mensualidad(es).
                          {user.rol === 'cajero'
                            ? ' El cajero lo justifica (lesión, permiso o ingreso tardío) y el descuento queda por autorizar.'
                            : !puedeGenerarLlavesDesc
                              ? ' Al cobrar se pedirá llave de administrador o coordinador.'
                              : ' Como admin/coordinador puedes autorizarlo directamente.'}
                        </p>
                      ) : null}

                      {user.rol === 'cajero' && aplicarDescuento ? (
                        <div className="rounded-lg border border-orange-200 bg-orange-50/70 p-3 space-y-2">
                          <p className="text-[10px] font-black uppercase text-orange-900">
                            Justificar descuento
                          </p>
                          <p className="text-[10px] text-orange-800">
                            El cobro se registra y el descuento queda por autorizar. Un coordinador o
                            administrador lo valida en Pagos por verificar. En el ticket dirá
                            «descuento por autorizar» hasta entonces.
                          </p>
                          <label className="block text-[9px] font-bold text-orange-900 uppercase">
                            Tipo
                            <select
                              value={tipoJustificacionDesc}
                              onChange={(e) =>
                                setTipoJustificacionDesc(
                                  e.target.value as '' | 'PERMISO' | 'LESION' | 'INGRESO_TARDIO'
                                )
                              }
                              className="mt-1 w-full px-3 py-2 border border-orange-200 rounded-lg text-xs bg-white font-bold"
                            >
                              <option value="">Selecciona…</option>
                              <option value="LESION">Lesión</option>
                              <option value="PERMISO">Permiso</option>
                              <option value="INGRESO_TARDIO">Ingreso tardío</option>
                            </select>
                          </label>
                          <textarea
                            value={comentariosJustificacionDesc}
                            onChange={(e) => setComentariosJustificacionDesc(e.target.value)}
                            rows={2}
                            placeholder="Comentarios de la justificación…"
                            className="w-full px-3 py-2 border border-orange-200 rounded-lg text-xs resize-none bg-white"
                          />
                        </div>
                      ) : null}

                      <DescuentosCobroEditor
                        activo={aplicarDescuento}
                        onActivoChange={(checked) => {
                          setAplicarDescuento(checked);
                          if (!checked && !cobroMultiple) {
                            const base = esConceptoMensualidad
                              ? referenciaPagoPendiente > 0.009
                                ? referenciaPagoPendiente
                                : adeudoBase > 0
                                  ? adeudoBase
                                  : 0
                              : brutoDeudaSimple > 0
                                ? brutoDeudaSimple
                                : referenciaPagoPendiente > 0.009
                                  ? referenciaPagoPendiente
                                  : 0;
                            patchForm({ monto: base }, ['monto']);
                          }
                        }}
                        items={itemsDescuento}
                        onChange={setItemsDescuento}
                        descuentosDisponibles={descuentosDisponibles}
                        tarifaRef={
                          cobroMultiple
                            ? tarifaAlumno
                            : brutoReferenciaCobro > 0
                              ? brutoReferenciaCobro
                              : tarifaAlumno
                        }
                        disabled={submitting}
                        lineasCobro={lineasParaDescuento}
                        cobroMultiple={cobroMultiple}
                        elegirConceptoDestino={elegirConceptoDescuento}
                        partesDeudaTotal={partesDeudaTotal}
                        montoNetoReferencia={
                          referenciaPagoPendiente > 0.009 ? referenciaPagoPendiente : undefined
                        }
                        lineaDescuentoDefaultId={
                          deudaActiva
                            ? `${PREFIJO_DEUDA_GRUPO}${deudaActiva.id}`
                            : !esConceptoMensualidad
                              ? `${PREFIJO_CONCEPTO_PASO}${conceptoAcademiaDesdePreset(presetDeudaSimple) ?? 'OTRO'}`
                              : mesAPagar ||
                                (elegirConceptoDescuento ? LINEA_ADEUDO_TOTAL : null)
                        }
                        baseLabel={
                          cobroMultiple
                            ? 'Conceptos (predefinido)'
                            : elegirConceptoDescuento
                              ? 'Concepto elegido'
                              : esConceptoMensualidad
                                ? totalDeudaCombinada > adeudoBase + 0.009
                                  ? 'Deuda total'
                                  : brutoReferenciaSimple > adeudoBase + 0.009
                                    ? 'Adeudo + anticipo'
                                    : 'Adeudo'
                                : 'Concepto'
                        }
                        baseMonto={
                          cobroMultiple ? totalBrutoLineasCobro(lineasCobro) : brutoReferenciaCobro
                        }
                      />

                      {!cobroMultiple &&
                        esConceptoMensualidad &&
                        aplicarDescuento &&
                        montoDescuentoNum > 0 &&
                        brutoReferenciaSimple > adeudoBase + 0.009 && (
                          <p className="text-[10px] text-emerald-700 font-medium">
                            El bono anticipa mensualidades: bruto{' '}
                            {formatMonto(brutoReferenciaSimple)}
                            {tarifaAlumno > 0
                              ? ` (${Math.round(brutoReferenciaSimple / tarifaAlumno)} × ${formatMonto(tarifaAlumno)})`
                              : ''}
                            .
                          </p>
                        )}
                    </div>
                  </details>

                  {!cobroMultiple && brutoDeudaSimple > 0 ? (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/90 px-3 py-2.5 space-y-0.5">
                      <p className="text-[10px] font-black uppercase tracking-wider text-emerald-900">
                        {deudaExistenteConcepto || registrarDeudaPendiente
                          ? 'Referencia a cobrar'
                          : 'Deuda registrada'}
                      </p>
                      <p className="text-sm font-black text-emerald-950">
                        {formatMonto(
                          deudaExistenteConcepto
                            ? deudaExistenteConcepto.pendiente
                            : netoDeudaSimple
                        )}
                      </p>
                      <p className="text-[10px] text-emerald-800">
                        {deudaExistenteConcepto ? (
                          <>
                            {deudaExistenteConcepto.conceptoTexto ??
                              deudaExistenteConcepto.concepto ??
                              'Deuda'}{' '}
                            · folio {deudaExistenteConcepto.folio || deudaExistenteConcepto.id.slice(0, 8)}
                            {totalDeudaCombinada > deudaExistenteConcepto.pendiente + 0.009
                              ? ` · deuda total alumno ${formatMonto(totalDeudaCombinada)}`
                              : ''}
                          </>
                        ) : registrarDeudaPendiente ? (
                          <>
                            Bruto concepto {formatMonto(brutoDeudaSimple)}
                            {montoDescuentoNum > 0
                              ? ` · desc. −${formatMonto(montoDescuentoNum)}`
                              : ''}
                            {' · '}
                            se registrará al guardar la deuda
                          </>
                        ) : (
                          <>
                            Bruto {formatMonto(brutoDeudaSimple)}
                            {montoDescuentoNum > 0
                              ? ` · desc. −${formatMonto(montoDescuentoNum)}`
                              : ''}
                          </>
                        )}
                      </p>
                    </div>
                  ) : null}

                  {alumnoSeleccionado &&
                    resumenFinanciero &&
                    resumenFinanciero.totalDescuentos > 0 && (
                      <p className="text-xs text-amber-700">
                        Descuentos del mes: {formatMonto(resumenFinanciero.totalDescuentos)}
                        {aplicarDescuento && montoDescuentoNum > 0
                          ? ` · + ${formatMonto(montoDescuentoNum)} en este cobro`
                          : ''}
                      </p>
                    )}
                </>
                  )}
                </>
              }
              pasoPago={
                <>
                  {cobroMultiple ? (
                    <div className="space-y-2">
                      <label className="block rounded-xl border-2 border-emerald-300 bg-emerald-50/80 px-3 py-2.5">
                        <span className="text-[9px] font-black uppercase tracking-wider text-emerald-900">
                          Monto que paga el cliente
                        </span>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          disabled={submitting || lineasPlantillaCobro(lineasCobro).length === 0}
                          value={montoClienteMultiple || ''}
                          onChange={(e) => {
                            const v = e.target.value === '' ? 0 : Number(e.target.value);
                            if (lineasPlantillaCobro(lineasCobro).length === 0) {
                              setMontoClienteMultiple(Math.max(0, v));
                              return;
                            }
                            aplicarMontoClienteMultiple(v);
                          }}
                          placeholder={
                            deudaActiva
                              ? `Pendiente deuda ${formatMonto(deudaActiva.pendiente)}`
                              : totalReferenciaMultiple > 0
                                ? `Total conceptos ${formatMonto(totalReferenciaMultiple)}`
                                : 'Elige conceptos arriba'
                          }
                          className="mt-1 w-full py-2.5 px-3 border border-emerald-200 rounded-lg text-base font-black bg-white"
                        />
                        {deudaActiva ? (
                          <p className="mt-1 text-[10px] text-emerald-800/90">
                            Deuda pendiente {formatMonto(deudaActiva.pendiente)} · puedes cobrar más o
                            menos
                          </p>
                        ) : null}
                      </label>
                      <CobroMultipleLineas
                        lineas={lineasCobro}
                        onChange={actualizarLineasCobro}
                        sugerencias={sugerenciasCobroMultiple}
                        disabled={submitting}
                        tone="emerald"
                        montoDescuento={0}
                        descuentosPorLinea={mapaDescuentosLinea}
                        montoInicialAlAgregar="cero"
                        titulo="Reparto del pago"
                      />
                      {totalReferenciaMultiple > 0 &&
                      totalACobrarMultiple + 0.009 < totalReferenciaMultiple ? (
                        <p className="text-[10px] font-medium text-amber-800 bg-amber-50 rounded-lg px-3 py-2">
                          Abono parcial: cobras {formatMonto(totalACobrarMultiple)} de{' '}
                          {formatMonto(totalReferenciaMultiple)} en conceptos.
                        </p>
                      ) : null}
                      {previewCoberturaMultiple && textoPreviewCoberturaMultiple ? (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/90 px-3 py-2 space-y-1.5">
                          <p className="text-[10px] font-black uppercase tracking-wider text-emerald-900">
                            Reparto mensualidades
                          </p>
                          <p className="text-[11px] text-emerald-900 font-semibold leading-snug">
                            {textoPreviewCoberturaMultiple}
                          </p>
                          <ul className="flex flex-wrap gap-1">
                            {previewCoberturaMultiple.lineas.map((l) => (
                              <li
                                key={l.mes}
                                className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                                  esMesAnticipoAcademia(l.mes)
                                    ? 'bg-teal-600 text-white'
                                    : l.completo
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-white text-emerald-800 border border-emerald-300'
                                }`}
                              >
                                {labelMesAdeudo(l.mes)}
                                {esMesAnticipoAcademia(l.mes)
                                  ? ` · anticipo ${formatMonto(l.montoAplicado)}`
                                  : l.completo
                                    ? ` · ${formatMonto(l.montoAplicado)}`
                                    : ` · abono ${formatMonto(l.montoAplicado)}`}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="block rounded-xl border-2 border-emerald-300 bg-emerald-50/80 px-3 py-2.5">
                        <span className="text-[9px] font-black uppercase tracking-wider text-emerald-900">
                          Monto que paga el cliente
                        </span>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          disabled={submitting}
                          title="Valor a pagar en efectivo. Puede ser parcial respecto a la deuda total."
                          value={form.monto || ''}
                          onChange={(e) =>
                            patchForm(
                              { monto: e.target.value === '' ? 0 : Number(e.target.value) },
                              ['monto']
                            )
                          }
                          placeholder={
                            brutoCobroReferencia > 0.009
                              ? aplicarDescuento && montoDescuentoNum > 0
                                ? `Total con descuento ${formatMonto(aPagarTrasDescuento)}`
                                : `Deuda total ${formatMonto(brutoCobroReferencia)}`
                              : deudaActiva
                                ? `Pendiente ${formatMonto(deudaActiva.pendiente)}`
                                : adeudoBase > 0
                                  ? `Adeudo ${formatMonto(adeudoBase)}`
                                  : undefined
                          }
                          className="mt-1 w-full py-2.5 px-3 border border-emerald-200 rounded-lg text-base font-black bg-white"
                        />
                        {brutoCobroReferencia > 0.009 ? (
                          <div className="mt-2 space-y-1 text-[10px]">
                            <div className="flex justify-between gap-3 text-emerald-900/90">
                              <span>Deuda total del alumno</span>
                              <span className="font-bold tabular-nums">
                                {formatMonto(brutoCobroReferencia)}
                              </span>
                            </div>
                            {aplicarDescuento && montoDescuentoNum > 0 ? (
                              <>
                                <div className="flex justify-between gap-3 text-violet-800 font-semibold">
                                  <span>Descuento</span>
                                  <span className="font-bold tabular-nums">
                                    −{formatMonto(montoDescuentoNum)}
                                  </span>
                                </div>
                                <div className="flex justify-between gap-3 pt-1 border-t border-emerald-200/80 text-emerald-900 font-bold">
                                  <span>Total a pagar</span>
                                  <span className="tabular-nums text-sm">
                                    {formatMonto(aPagarTrasDescuento)}
                                  </span>
                                </div>
                              </>
                            ) : null}
                            <p className="text-emerald-800/80 pt-0.5">
                              El cobro aplica primero a conceptos y después a mensualidades.
                            </p>
                          </div>
                        ) : deudaActiva ? (
                          <p className="mt-1 text-[10px] text-emerald-800/90">
                            Deuda pendiente {formatMonto(deudaActiva.pendiente)} · puedes cobrar más o
                            menos
                          </p>
                        ) : null}
                      </label>
                      {!cobroMultiple &&
                        aplicarDescuento &&
                        esConceptoMensualidad &&
                        montoDescuentoNum > 0 &&
                        form.monto > aPagarTrasDescuento + 0.009 && (
                          <p className="text-[10px] text-emerald-700 font-medium">
                            Anticipo en efectivo: el excedente de{' '}
                            {formatMonto(form.monto - aPagarTrasDescuento)} quedará a favor de
                            mensualidades futuras (junto con el descuento).
                          </p>
                        )}
                      {previewCobertura && textoPreviewCobertura && (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/90 px-3 py-2 space-y-1.5">
                          <p className="text-[10px] font-black uppercase tracking-wider text-emerald-900">
                            Cobertura del pago
                          </p>
                          <p className="text-[11px] text-emerald-900 font-semibold leading-snug">
                            {textoPreviewCobertura}
                          </p>
                          <ul className="flex flex-wrap gap-1">
                            {previewCobertura.lineas.map((l) => (
                              <li
                                key={l.id}
                                className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                                  l.tipo === 'anticipo'
                                    ? 'bg-teal-600 text-white'
                                    : l.tipo === 'concepto'
                                      ? l.completo
                                        ? 'bg-amber-600 text-white'
                                        : 'bg-white text-amber-900 border border-amber-300'
                                      : l.completo
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-white text-emerald-800 border border-emerald-300'
                                }`}
                              >
                                {l.label}
                                {l.tipo === 'anticipo'
                                  ? ` · anticipo ${formatMonto(l.montoAplicado)}`
                                  : l.completo
                                    ? ` · ${formatMonto(l.montoAplicado)}`
                                    : ` · abono ${formatMonto(l.montoAplicado)}`}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="rounded-xl border-2 border-sky-200 bg-sky-50/80 px-3 py-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[9px] font-black uppercase tracking-wider text-sky-900 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 shrink-0" />
                          Fecha en que se realizará el pago
                          <span className="ml-1 rounded bg-sky-200/80 px-1.5 py-0.5 text-[8px] font-bold text-sky-900 normal-case tracking-normal">
                            Provisional
                          </span>
                        </p>
                        <p className="text-[10px] text-sky-800/90 mt-0.5 leading-snug">
                          El sistema registrará el pago con esta fecha (historial, adeudos y nota).
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => patchForm({ fecha: getLocalTodayISO() }, ['fecha'])}
                        className="shrink-0 text-[10px] font-bold text-sky-800 hover:text-sky-950 underline cursor-pointer"
                      >
                        Usar hoy
                      </button>
                    </div>
                    <input
                      type="date"
                      value={form.fecha}
                      onChange={(e) => patchForm({ fecha: e.target.value }, ['fecha'])}
                      className="w-full px-3 py-2 border border-sky-200 rounded-lg text-xs bg-white block focus:outline-none focus:ring-2 focus:ring-sky-400/40 focus:border-sky-400"
                    />
                    {fieldErrors.fecha ? (
                      <p className="text-[10px] text-red-600">{fieldErrors.fecha}</p>
                    ) : form.fecha !== getLocalTodayISO() ? (
                      <p className="text-[10px] font-semibold text-sky-900">
                        Se aplicará: {formatFechaPago(form.fecha)}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label className="text-[9px] font-bold text-gray-400 uppercase">
                      Responsable
                      <div className="relative mt-1">
                        <Shield className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400" />
                        <input
                          value={form.responsable}
                          onChange={(e) => patchForm({ responsable: e.target.value }, ['responsable'])}
                          className="w-full pl-8 pr-2 py-2 border rounded-lg text-xs"
                        />
                      </div>
                      {fieldErrors.responsable && (
                        <p className="text-[10px] text-red-600">{fieldErrors.responsable}</p>
                      )}
                    </label>
                  </div>

                  <div>
                    <span className="block mb-1 text-[9px] font-bold text-gray-400 uppercase">
                      Cómo paga
                    </span>
                    <div className="flex gap-2">
                      {METODOS_PAGO.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => patchForm({ metodoPago: m.id }, ['metodoPago'])}
                          className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold cursor-pointer flex items-center justify-center gap-1 ${
                            form.metodoPago === m.id
                              ? 'bg-betis-green text-white'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          <CreditCard className="w-3 h-3" />
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {permitePrecargaNaval && !modoActualizarPago ? (
                    <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2.5 space-y-2">
                      <label className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={modoPrecargaNaval}
                          onChange={(e) => setModoPrecargaNaval(e.target.checked)}
                          className="mt-0.5 rounded border-sky-400 text-sky-700 focus:ring-sky-500"
                        />
                        <span>
                          <span className="block text-xs font-black text-sky-900">
                            Precargar (sin verificar aún)
                          </span>
                          <span className="block text-[10px] text-sky-800/80 mt-0.5">
                            No afecta caja ni adeudos. Luego confirma en la pestaña Precargas.
                          </span>
                        </span>
                      </label>
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={
                      submitting ||
                      !form.jugadorId ||
                      !pagoHabilitado ||
                      (cobroMultiple &&
                        (lineasCobro.every((l) => !lineaCobroActiva(l)) ||
                          montoClienteMultiple <= 0.009)) ||
                      (!cobroMultiple && form.monto <= 0.009 && !(aplicarDescuento && montoDescuentoNum > 0))
                    }
                    className={`w-full py-3 text-white rounded-xl font-black text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
                      permitePrecargaNaval && modoPrecargaNaval
                        ? 'bg-sky-700 hover:bg-sky-800'
                        : 'bg-betis-green'
                    }`}
                  >
                    <Save className="w-4 h-4" />
                    {submitting
                      ? permitePrecargaNaval && modoPrecargaNaval
                        ? 'Precargando...'
                        : 'Guardando...'
                      : permitePrecargaNaval && modoPrecargaNaval
                        ? cobroMultiple && lineasCobro.some(lineaCobroActiva)
                          ? `Precargar cobro · ${formatMonto(
                              Math.max(0, montoClienteMultiple || totalACobrarMultiple)
                            )}`
                          : 'Precargar pago (pendiente de confirmar)'
                        : cobroMultiple && lineasCobro.some(lineaCobroActiva)
                          ? `Registrar cobro múltiple · ${formatMonto(
                              Math.max(0, montoClienteMultiple || totalACobrarMultiple)
                            )}`
                          : modoActualizarPago && aplicarDescuento && montoDescuentoNum > 0
                            ? 'Actualizar pago con descuento'
                            : modoActualizarPago
                              ? 'Actualizar pago'
                              : aplicarDescuento && montoDescuentoNum > 0
                                ? 'Registrar pago con descuento'
                                : 'Registrar pago alumno'}
                  </button>
                </>
              }
            />
                </div>
              ) : null}

              </form>

              {!ocultarHistorialYNotas && form.jugadorId ? (
                <div className="w-full space-y-2 pt-1">
                  <details className="rounded-xl border border-slate-200 bg-white group overflow-hidden">
                    <summary className="cursor-pointer list-none flex items-center justify-between gap-2 px-3 py-2.5 select-none bg-slate-50/80 [&::-webkit-details-marker]:hidden">
                      <span className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-slate-800">
                        <History className="w-3.5 h-3.5 shrink-0" />
                        Historial de pagos
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500">
                        {historialFilas.length} movimiento{historialFilas.length === 1 ? '' : 's'}
                      </span>
                      <ChevronDown className="w-4 h-4 text-slate-500 shrink-0 transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="px-2 pb-3 pt-1 border-t border-slate-100">
                      <HistorialPagosTabla
                        filas={historialFilas}
                        puedeCancelarPagos={puedeCancelar}
                        onCancelarPago={handleSolicitarCancelarPago}
                        titulo="Historial de pagos / estado de cuenta"
                        accionesExtra={
                          <button
                            type="button"
                            onClick={() =>
                              imprimirEstadoCuentaAlumno({
                                nombreAlumno:
                                  alumnoActivo?.nombre ||
                                  alumnoSeleccionado?.nombre ||
                                  'Alumno',
                                grupoNombre:
                                  alumnoActivo?.grupoNombre ||
                                  grupos.find((g) => g.id === form.grupoId)?.nombre,
                                estatusPago: estatusMostrado || alumnoActivo?.estatusPago,
                                resumen: resumenAdeudos,
                                historial: historialFilas,
                                deudasGrupo: deudasGrupoAlumno,
                                onBloqueoPopup: () =>
                                  showMsg(
                                    'Permite ventanas emergentes para imprimir el estado de cuenta.',
                                    'error'
                                  ),
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold hover:bg-emerald-100 cursor-pointer"
                            title="Imprimir estado de cuenta en etiquetera 80 mm del alumno"
                          >
                            <Printer className="w-3 h-3" />
                            Imprimir estado de cuenta
                          </button>
                        }
                      />
                    </div>
                  </details>

                  <details className="rounded-xl border border-slate-200 bg-white group overflow-hidden">
                    <summary className="cursor-pointer list-none flex items-center justify-between gap-2 px-3 py-2.5 select-none bg-slate-50/80 [&::-webkit-details-marker]:hidden">
                      <span className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-slate-800">
                        <StickyNote className="w-3.5 h-3.5 shrink-0" />
                        Notas de pago
                      </span>
                      <ChevronDown className="w-4 h-4 text-slate-500 shrink-0 transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="px-3 pb-3 pt-2 border-t border-slate-100">
                      <NotasPagoInscritoPanel
                        alumnoId={form.jugadorId}
                        origen="ACADEMIA"
                        tipoComprobante="PAGO"
                        refreshKey={notasRefreshKey + (seleccionAlumno?.key ?? 0)}
                      />
                    </div>
                  </details>
                </div>
              ) : null}

              <CancelarPagoModal
                target={cancelarTarget}
                onClose={() => setCancelarTarget(null)}
                onCancelado={(msg) => void handlePagoCancelado(msg)}
                onError={(msg) => showMsg(msg, 'error')}
              />

              <AprobarDescuentoModal
                open={aprobarDescOpen}
                context={aprobarDescCtx}
                onClose={() => {
                  setAprobarDescOpen(false);
                  setAprobarDescCtx(null);
                  submitPendienteTrasLlaveRef.current = false;
                  claveDescuentoRef.current = null;
                }}
                onAprobado={async (clave) => {
                  claveDescuentoRef.current = clave;
                  setAprobarDescOpen(false);
                  setAprobarDescCtx(null);
                  if (submitPendienteTrasLlaveRef.current) {
                    submitPendienteTrasLlaveRef.current = false;
                    const fakeEvent = {
                      preventDefault() {},
                    } as FormEvent;
                    await handleSubmitAlumno(fakeEvent);
                  }
                }}
              />

              <ErrorAlertModal
                message={pagoError}
                suggestedMonto={
                  aplicarDescuento && aPagarTrasDescuento > 0
                    ? aPagarTrasDescuento
                    : adeudoBase > 0
                      ? adeudoBase
                      : null
                }
                onUsarSugerido={(m) => patchForm({ monto: m }, ['monto'])}
                onClose={() => setPagoError(null)}
              />
            </>
      )}
    </div>
  );
}
