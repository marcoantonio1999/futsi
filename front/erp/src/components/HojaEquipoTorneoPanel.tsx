/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useMemo, useRef, type FormEvent } from 'react';
import { User, HojaEquipoTorneo, MetodoPago } from '../types';
import { ApiService } from '../api';
import {
  formatDia,
  formatMonto,
  getLocalTodayISO,
  METODOS_PAGO,
} from '../constants/pagos';
import HistorialPagosTabla, { type FilaHistorialPago } from './HistorialPagosTabla';
import CancelarPagoModal, { type CancelarPagoTarget } from './CancelarPagoModal';
import AprobarDescuentoModal, { type AprobarDescuentoContext } from './AprobarDescuentoModal';
import ErrorAlertModal, { mensajeErrorPago } from './ErrorAlertModal';
import NotaPagoBanner from './NotaPagoBanner';
import CobroMultipleLineas from './CobroMultipleLineas';
import SelectorConceptosPorClasificacion from './SelectorConceptosPorClasificacion';
import { suscribirDescuentosTorneo } from '../utils/descuentosEventos';
import {
  esAltaTardiaTorneoCompleto,
  requiereLlaveDescuentoTardio,
} from '../utils/inscripcionTardia';
import { canGenerarClavesCancelacion } from '../utils/permisos';
import {
  totalLineasCobro,
  totalBrutoLineasCobro,
  lineaCobroActiva,
  enlazarNotaUnificadaEnHistorial,
  lineasParaRegistrarConDescuento,
  analizarLineasCobroMultiple,
  resumenEstadosCobroMultiple,
  type LineaCobroMultiple,
} from '../utils/cobroMultiple';
import { metadatosTicketTorneo, buildDesgloseAdeudoTorneo, listarDeudasGrupoTorneo, desglosarCreditoPagoSemanasTorneo, listarAdelantosSemanasTorneo } from '../utils/torneoTicket';
import {
  DESCUENTOS_TORNEO_OPERATIVOS,
  esClaveDescuentoTorneoOperativa,
  montoDescuentoDesdePresetTorneo,
  type DescuentoTorneoPreset,
} from '../utils/torneoDescuentosOperativos';
import {
  useClavesIngresoModulo,
  useMontosClaveIngresoSede,
} from '../hooks/useConceptosIngresoModulo';
import DesgloseFinancieroTorneo from './DesgloseFinancieroTorneo';
import CobroDeudaAcordeon from './CobroDeudaAcordeon';
import {
  montoBrutoDeudaTorneo,
  netoDeudaDesdeBruto,
  type TipoConceptoDeudaTorneo,
} from '../utils/deudaCobroBruto';
import { deudaCobroCobrable } from './DeudaCobroFlujo';
import {
  deudaCoincideConcepto,
  deudaCoincidePayload,
  deudaExistenteParaPayload,
} from '../api/deudaCobroMappers';
import { useDeudaCobroPendiente } from '../hooks/useDeudaCobroPendiente';
import type { DeudaCobro } from '../api/deudaCobroMappers';
import { deudaListaParaPago } from './CobroDeudaAcordeon';
import type { CrearDeudaCobroPayload } from '../api/services/deudaCobroService';
import type { NotaPago } from '../api/notasPagoMappers';
import {
  agruparDescuentosPorFecha,
  etiquetaTipoDescuento,
  labelMetodoPago,
} from '../utils/historialPagosDisplay';
import {
  Trophy,
  UserRound,
  Phone,
  Mail,
  Calendar,
  DollarSign,
  Save,
  Loader2,
  CheckCircle2,
  Tag,
  Percent,
  Printer,
  ChevronDown,
  History,
  Sparkles,
  SlidersHorizontal,
} from 'lucide-react';
import { imprimirEstadoCuentaEquipoTorneo } from '../utils/imprimirEstadoCuenta';
import type { IngresoTorneoHistorial } from '../api/torneosIngresosMappers';

interface HojaEquipoTorneoPanelProps {
  user: User;
  equipoId: string;
  /** Sede operativa del cobro (fallback: user.sedeId). */
  sedeId?: string;
  onActualizada?: () => void;
  showMsg?: (text: string, type: 'success' | 'error') => void;
  /** Oculta banner de nota e historial (paso 2 del stepper). */
  ocultarHistorialYNotas?: boolean;
  /** Oculta el formulario de cobro; deja resumen + historial (paso 3). */
  ocultarFormularioCobro?: boolean;
  /** Se dispara tras un cobro exitoso (con la nota unificada si existe). */
  onPagoRegistrado?: (nota: NotaPago | null) => void;
}

export default function HojaEquipoTorneoPanel({
  user,
  equipoId,
  sedeId: sedeIdProp,
  onActualizada,
  showMsg,
  ocultarHistorialYNotas = false,
  ocultarFormularioCobro = false,
  onPagoRegistrado,
}: HojaEquipoTorneoPanelProps) {
  const sedeOperativa = sedeIdProp || user.sedeId || '';
  const [hoja, setHoja] = useState<HojaEquipoTorneo | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [monto, setMonto] = useState(0);
  const [fecha, setFecha] = useState(getLocalTodayISO());
  const [concepto, setConcepto] = useState('');
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('EFECTIVO');
  const [detalleCobroAbierto, setDetalleCobroAbierto] = useState(false);
  const [precargaUltimoPago, setPrecargaUltimoPago] = useState<{
    concepto: string;
    monto: number;
    metodoPago: MetodoPago;
  } | null>(null);
  const [descuentos, setDescuentos] = useState<DescuentoTorneoPreset[]>([]);
  const [aplicarDescuento, setAplicarDescuento] = useState(false);
  const [descuentoSelId, setDescuentoSelId] = useState('');
  const [montoDescuento, setMontoDescuento] = useState(0);
  const [motivoDescuento, setMotivoDescuento] = useState('');
  const [cobroMultiple, setCobroMultiple] = useState(false);
  const [lineasCobro, setLineasCobro] = useState<LineaCobroMultiple[]>([]);
  const [tipoConceptoDeuda, setTipoConceptoDeuda] = useState<TipoConceptoDeudaTorneo>('cuota');
  const [partidoDeudaId, setPartidoDeudaId] = useState<string | null>(null);
  const [ultimaNotaPago, setUltimaNotaPago] = useState<NotaPago | null>(null);
  const [cancelarTarget, setCancelarTarget] = useState<CancelarPagoTarget | null>(null);
  const [pagoError, setPagoError] = useState<string | null>(null);
  const [aprobarDescOpen, setAprobarDescOpen] = useState(false);
  const [aprobarDescCtx, setAprobarDescCtx] = useState<AprobarDescuentoContext | null>(null);
  const claveDescuentoRef = useRef<string | null>(null);
  const submitPendienteTrasLlaveRef = useRef(false);
  const puedeGenerarLlavesDesc = canGenerarClavesCancelacion(user);
  const [deudasGrupo, setDeudasGrupo] = useState<DeudaCobro[]>([]);
  const [ingresosExtraEquipo, setIngresosExtraEquipo] = useState<IngresoTorneoHistorial[]>([]);
  const { deuda: deudaActiva, setDeuda: setDeudaActiva } = useDeudaCobroPendiente(
    hoja ? equipoId : null,
    hoja ? { origen: 'TORNEO', equipoTorneoId: equipoId } : null
  );
  const puedeCancelar = true; // Igual que academia: la clave de gerencia autoriza el efecto.
  useMontosClaveIngresoSede(sedeOperativa);
  const clavesConceptoSede = useClavesIngresoModulo(
    ['ACA', 'ARB', 'ANT', 'REN'],
    { modulo: 'TORNEO' }
  );
  const conceptosSedeSugeridos = useMemo(
    () =>
      clavesConceptoSede
        .filter((c) => (c.montoSugerido ?? 0) > 0 || Boolean(c.label))
        .map((c) => ({
          id: `clave-${c.clave}`,
          label: c.label,
          monto: c.montoSugerido ?? 0,
          clasificacion: c.clasificacionNombre,
          meta: {
            clave: c.clave,
            presetId: c.id,
            montoEsperado: c.montoSugerido,
          },
        })),
    [clavesConceptoSede]
  );

  // Descuentos de torneo (GET /descuentos-torneos/*) + presets operativos fijos.
  const cargarDescuentos = useCallback(async () => {
    const sedeId = sedeOperativa;
    const operativos = [...DESCUENTOS_TORNEO_OPERATIVOS];
    if (!sedeId) {
      setDescuentos([
        ...operativos,
        { id: 'otro-descuento-torneo', label: 'Otro descuento', modo: 'MONTO', valor: 0 },
      ]);
      return;
    }
    try {
      const [claves, informe] = await Promise.all([
        ApiService.getClavesDescuentoTorneo(),
        ApiService.getTorneosDescuentosMontos(sedeId).catch(() => ({ montos: [] })),
      ]);
      const porClave = new Map(
        (informe.montos || []).map((m) => [m.claveIngresoId, m] as const)
      );
      const presetsApi: DescuentoTorneoPreset[] = claves
        .filter((t) => t.activo !== false && !esClaveDescuentoTorneoOperativa(t.clave))
        .map((t) => {
          const cfg = porClave.get(t.id);
          return {
            id: t.id,
            label: t.descripcion || t.clave,
            modo: cfg?.modoDescuento === 'PORCENTAJE' ? 'PORCENTAJE' : 'MONTO',
            valor: cfg?.monto ?? 0,
          };
        });
      setDescuentos([
        ...operativos,
        ...presetsApi,
        { id: 'otro-descuento-torneo', label: 'Otro descuento', modo: 'MONTO', valor: 0 },
      ]);
    } catch {
      setDescuentos([
        ...operativos,
        { id: 'otro-descuento-torneo', label: 'Otro descuento', modo: 'MONTO', valor: 0 },
      ]);
    }
  }, [sedeOperativa]);

  useEffect(() => {
    void cargarDescuentos();
  }, [cargarDescuentos]);

  // Mostrar automáticamente los nuevos tipos creados en Gerencia → Catálogos.
  useEffect(
    () => suscribirDescuentosTorneo(() => void cargarDescuentos()),
    [cargarDescuentos]
  );

  const cargarHoja = async () => {
    setLoading(true);
    try {
      const data = await ApiService.getHojaEquipoTorneo(equipoId);
      const [deudas, ingresosRes] = await Promise.all([
        listarDeudasGrupoTorneo(equipoId).catch(() => [] as DeudaCobro[]),
        ApiService.getIngresosTorneo({ equipoId }).catch(() => ({
          total: 0,
          cantidad: 0,
          ingresos: [] as IngresoTorneoHistorial[],
        })),
      ]);
      setHoja(data);
      setDeudasGrupo(deudas);
      // Todos los ingresos del equipo que no son cuota (REG, SAN, PER, LIG, etc.).
      setIngresosExtraEquipo(ingresosRes.ingresos || []);
      const desglose = buildDesgloseAdeudoTorneo(data, deudas);
      const esCompletoHoja = data.resumenFinanciero.tipoPago === 'TORNEO_COMPLETO';
      const cuota =
        data.resumenFinanciero.montoCuota ||
        data.torneo.montoPartido ||
        (data.resumenFinanciero.tipoPago === 'TORNEO_COMPLETO'
          ? data.resumenFinanciero.montoTotalAPagar
          : 0) ||
        0;
      const desc = aplicarDescuento ? Math.max(0, montoDescuento) : 0;
      const adeudoRestante =
        desglose.adeudoPendiente > 0
          ? desglose.adeudoPendiente
          : data.resumenFinanciero.montoAdeudado;
      // COMPLETO: deuda = pendiente real (no reinscribir la cuota completa).
      const tipoConcepto: TipoConceptoDeudaTorneo = esCompletoHoja ? 'pendiente' : 'cuota';
      setTipoConceptoDeuda(tipoConcepto);
      setPartidoDeudaId(null);
      const bruto = montoBrutoDeudaTorneo({
        tipoConcepto,
        tarifaCuota: cuota,
        adeudoBase: adeudoRestante,
        adeudoSemanaActual:
          data.resumenFinanciero.tipoPago === 'SEMANAL'
            ? data.resumenFinanciero.adeudoSemanaActual
            : undefined,
        aplicarDescuento: desc > 0,
        montoDescuento: desc,
      });
      setMonto(Math.max(0, Math.round((bruto - desc) * 100) / 100));
      setDetalleCobroAbierto(false);
      const ultimoPago = data.resumenFinanciero.pagosRealizados?.find(
        (p) => (Number(p.monto) || 0) > 0.009 && p.metodoPago
      );
      if (ultimoPago?.metodoPago) {
        setMetodoPago(ultimoPago.metodoPago);
        setPrecargaUltimoPago({
          concepto: ultimoPago.concepto || 'Pago torneo',
          monto: Number(ultimoPago.monto) || 0,
          metodoPago: ultimoPago.metodoPago,
        });
      } else {
        setPrecargaUltimoPago(null);
      }
      const deudaExistente = deudas.find(deudaCobroCobrable);
      setConcepto(
        esCompletoHoja
          ? (deudaExistente?.conceptoTexto ?? deudaExistente?.concepto)?.trim() ||
              `Cuota torneo ${data.torneo.nombre}`
          : `Adeudo semana ${
              data.resumenFinanciero.tipoPago === 'SEMANAL'
                ? data.resumenFinanciero.semanaActual ?? 1
                : 1
            }`
      );
    } catch (err: unknown) {
      setHoja(null);
      showMsg?.(
        err instanceof Error ? err.message : 'No se pudo cargar la hoja del equipo.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void cargarHoja();
  }, [equipoId]); // eslint-disable-line react-hooks/exhaustive-deps

  const tarifaCuota = useMemo(() => {
    if (!hoja) return 0;
    const r = hoja.resumenFinanciero;
    return (
      r.montoCuota ||
      hoja.torneo.montoPartido ||
      (r.tipoPago === 'TORNEO_COMPLETO' ? r.montoTotalAPagar : 0) ||
      0
    );
  }, [hoja]);

  const adeudoBase = hoja?.resumenFinanciero.montoAdeudado ?? 0;

  const desgloseAdeudo = useMemo(
    () => buildDesgloseAdeudoTorneo(hoja, deudasGrupo),
    [hoja, deudasGrupo]
  );
  const totalDeudaCombinada = desgloseAdeudo.adeudoPendiente;
  const saldoAFavorVisible = desgloseAdeudo.saldoAFavor;

  const montoPartidoDeuda = useMemo(() => {
    if (!partidoDeudaId || !hoja) return 0;
    const resumen = hoja.resumenFinanciero;
    if (resumen.tipoPago !== 'SEMANAL') return 0;
    return resumen.partidos.find((p) => p.id === partidoDeudaId)?.monto ?? 0;
  }, [partidoDeudaId, hoja]);

  /** Bruto para persistir deuda: cuota o partido elegido (no el adeudo total por defecto). */
  const brutoDeudaTorneo = useMemo(
    () =>
      montoBrutoDeudaTorneo({
        tipoConcepto: tipoConceptoDeuda,
        tarifaCuota,
        adeudoBase,
        montoPartido: montoPartidoDeuda,
        adeudoSemanaActual:
          hoja?.resumenFinanciero.tipoPago === 'SEMANAL'
            ? hoja.resumenFinanciero.adeudoSemanaActual
            : undefined,
        aplicarDescuento,
        montoDescuento: aplicarDescuento ? Math.max(0, montoDescuento) : 0,
      }),
    [
      tipoConceptoDeuda,
      tarifaCuota,
      adeudoBase,
      montoPartidoDeuda,
      hoja,
      aplicarDescuento,
      montoDescuento,
    ]
  );

  const netoDeudaTorneo = useMemo(
    () =>
      netoDeudaDesdeBruto(
        brutoDeudaTorneo,
        aplicarDescuento ? Math.max(0, montoDescuento) : 0
      ),
    [brutoDeudaTorneo, aplicarDescuento, montoDescuento]
  );

  /** Bruto de referencia al registrar el pago (anticipo / excedente). */
  const brutoReferencia = useMemo(() => {
    let base = brutoDeudaTorneo > 0 ? brutoDeudaTorneo : tarifaCuota;
    const desc = aplicarDescuento ? Math.max(0, montoDescuento) : 0;
    if (desc > 0 && tarifaCuota > 0 && desc > base + 0.009) {
      base = tarifaCuota * Math.max(1, Math.ceil(desc / tarifaCuota));
    }
    return Math.round(base * 100) / 100;
  }, [brutoDeudaTorneo, tarifaCuota, aplicarDescuento, montoDescuento]);

  const aPagarTrasDescuento = netoDeudaTorneo;

  const seleccionarConceptoDeuda = useCallback(
    (
      tipo: TipoConceptoDeudaTorneo,
      opts?: { partidoId?: string; conceptoTexto?: string }
    ) => {
      setTipoConceptoDeuda(tipo);
      setPartidoDeudaId(opts?.partidoId ?? null);
      if (opts?.conceptoTexto) setConcepto(opts.conceptoTexto);
    },
    []
  );

  const payloadDeudaTorneo = useMemo((): CrearDeudaCobroPayload | null => {
    if (!hoja || !sedeOperativa) return null;

    if (cobroMultiple) {
      const plantilla = lineasCobro.filter(lineaCobroActiva);
      if (plantilla.length === 0) return null;
      const bruto = totalBrutoLineasCobro(plantilla);
      if (bruto <= 0 && !(aplicarDescuento && montoDescuento > 0)) return null;
      return {
        origen: 'TORNEO',
        sedeId: sedeOperativa,
        equipoTorneoId: equipoId,
        montoBruto: bruto > 0 ? bruto : montoDescuento,
        conceptoTexto:
          plantilla.length === 1
            ? plantilla[0].concepto.trim() || `Pago ${hoja.torneo.nombre}`
            : `Cobro múltiple · ${plantilla.length} conceptos`,
        montoDescuento: aplicarDescuento ? Math.max(0, montoDescuento) : 0,
        motivoDescuento: aplicarDescuento ? motivoDescuento.trim() || undefined : undefined,
        fecha,
      };
    }

    const bruto = brutoDeudaTorneo;
    if (bruto <= 0) return null;
    return {
      origen: 'TORNEO',
      sedeId: sedeOperativa,
      equipoTorneoId: equipoId,
      montoBruto: bruto,
      conceptoTexto: concepto.trim() || `Pago ${hoja.torneo.nombre}`,
      montoDescuento: aplicarDescuento ? Math.max(0, montoDescuento) : 0,
      motivoDescuento: aplicarDescuento ? motivoDescuento.trim() || undefined : undefined,
      fecha,
    };
  }, [
    hoja,
    sedeOperativa,
    cobroMultiple,
    lineasCobro,
    brutoDeudaTorneo,
    equipoId,
    concepto,
    aplicarDescuento,
    montoDescuento,
    motivoDescuento,
    fecha,
  ]);

  const esConceptoCuotaTorneoLike = (texto: string) => {
    const s = texto.trim().toLowerCase();
    return (
      s.startsWith('cuota torneo') ||
      s.startsWith('abono ') ||
      /^adeudo semana/.test(s) ||
      /^adeudo · partido/.test(s) ||
      /^adeudo partido/.test(s) ||
      /^pago\s+torneo/.test(s)
    );
  };

  /** Deuda abierta del equipo compatible con el concepto del formulario (como academia). */
  const deudaExistenteConcepto = useMemo((): DeudaCobro | null => {
    if (!payloadDeudaTorneo) return null;
    const exacta = deudaExistenteParaPayload(deudasGrupo, payloadDeudaTorneo);
    if (exacta) return exacta;
    const ct = (payloadDeudaTorneo.conceptoTexto ?? '').trim();
    if (!esConceptoCuotaTorneoLike(ct)) return null;
    return (
      deudasGrupo
        .filter(deudaCobroCobrable)
        .find((d) =>
          esConceptoCuotaTorneoLike((d.conceptoTexto ?? d.concepto ?? '').trim())
        ) ?? null
    );
  }, [deudasGrupo, payloadDeudaTorneo]);

  const deudaSincronizada = useMemo(() => {
    if (!deudaActiva || !payloadDeudaTorneo) return true;
    if (deudaExistenteConcepto?.id === deudaActiva.id) return true;
    if (deudaCoincidePayload(deudaActiva, payloadDeudaTorneo)) return true;
    if (deudaCoincideConcepto(deudaActiva, payloadDeudaTorneo)) return true;
    // TORNEO_COMPLETO: el GrupoCobro conserva el bruto original; el pendiente
    // tras abonos es lo que debe coincidir con la referencia a cobrar.
    if (hoja?.resumenFinanciero.tipoPago === 'TORNEO_COMPLETO') {
      const netoPayload = Math.max(
        0,
        Math.round(
          (payloadDeudaTorneo.montoBruto - (payloadDeudaTorneo.montoDescuento ?? 0)) * 100
        ) / 100
      );
      return Math.abs(deudaActiva.pendiente - netoPayload) <= 0.01;
    }
    return false;
  }, [deudaActiva, payloadDeudaTorneo, hoja, deudaExistenteConcepto?.id]);

  /** Solo exige “guardar deuda” si hay concepto nuevo y aún no hay cobrable; al corriente = pago/adelanto directo. */
  const registrarDeudaPendiente = useMemo(() => {
    if (!payloadDeudaTorneo) return false;
    if (deudaExistenteConcepto) return false;
    if (
      !cobroMultiple &&
      (totalDeudaCombinada > 0.009 || deudaListaParaPago(deudaActiva))
    ) {
      return false;
    }
    // Equipo al corriente: adelanto/pago directo sin GrupoCobro (evita cancelación fantasma).
    if (totalDeudaCombinada <= 0.009 && !deudaListaParaPago(deudaActiva)) {
      return false;
    }
    if (cobroMultiple) {
      return Boolean(!deudaActiva || !deudaSincronizada);
    }
    return !deudaActiva || !deudaSincronizada;
  }, [
    payloadDeudaTorneo,
    deudaExistenteConcepto,
    cobroMultiple,
    totalDeudaCombinada,
    deudaActiva,
    deudaSincronizada,
  ]);

  /** Misma fuente que “Pendiente de cobro” (hoja); el GrupoCobro puede estar desfasado. */
  const referenciaPagoPendiente = useMemo(() => {
    if (totalDeudaCombinada > 0.009) {
      return Math.round(totalDeudaCombinada * 100) / 100;
    }
    if (deudaActiva && deudaCobroCobrable(deudaActiva) && deudaActiva.pendiente > 0.009) {
      return Math.round(deudaActiva.pendiente * 100) / 100;
    }
    return 0;
  }, [deudaActiva, totalDeudaCombinada]);

  const partesDeudaTotal = useMemo(
    () =>
      desgloseAdeudo.adeudoDetalle
        .filter((d) => d.monto > 0.009)
        .map((d) => ({
          label: (d.mesLabel ?? d.mes).trim() || 'Adeudo',
          monto: Math.round(d.monto * 100) / 100,
        })),
    [desgloseAdeudo.adeudoDetalle]
  );

  const modoActualizarPago = useMemo(
    () => !cobroMultiple && !registrarDeudaPendiente && referenciaPagoPendiente > 0.009,
    [cobroMultiple, registrarDeudaPendiente, referenciaPagoPendiente]
  );

  /** Permite cobrar / adelantar aunque el equipo esté al corriente. */
  const pagoHabilitado = useMemo(() => {
    if (referenciaPagoPendiente > 0.009) return true;
    if (totalDeudaCombinada > 0.009) return true;
    if (deudaListaParaPago(deudaActiva) && (deudaSincronizada || !registrarDeudaPendiente)) {
      return true;
    }
    if (cobroMultiple && totalLineasCobro(lineasCobro) > 0.009) return true;
    if (monto > 0.009 && (tarifaCuota > 0 || Boolean(hoja))) return true;
    if (aplicarDescuento && montoDescuento > 0.009) return true;
    return false;
  }, [
    referenciaPagoPendiente,
    totalDeudaCombinada,
    deudaActiva,
    deudaSincronizada,
    registrarDeudaPendiente,
    cobroMultiple,
    lineasCobro,
    monto,
    tarifaCuota,
    hoja,
    aplicarDescuento,
    montoDescuento,
  ]);

  useEffect(() => {
    if (cobroMultiple) return;
    if (payloadDeudaTorneo) {
      const existente = deudaExistenteConcepto;
      if (existente) {
        if (deudaActiva?.id !== existente.id) setDeudaActiva(existente);
        return;
      }
    }
    if (!deudaActiva) {
      const cobrable = deudasGrupo.find(deudaCobroCobrable);
      if (cobrable) setDeudaActiva(cobrable);
    }
  }, [
    cobroMultiple,
    payloadDeudaTorneo,
    deudaExistenteConcepto,
    deudasGrupo,
    deudaActiva,
    setDeudaActiva,
  ]);

  const sugerirMontoConDescuento = useCallback(
    (desc: number) => {
      const bruto = montoBrutoDeudaTorneo({
        tipoConcepto: tipoConceptoDeuda,
        tarifaCuota,
        adeudoBase,
        montoPartido: montoPartidoDeuda,
        adeudoSemanaActual:
          hoja?.resumenFinanciero.tipoPago === 'SEMANAL'
            ? hoja.resumenFinanciero.adeudoSemanaActual
            : undefined,
        aplicarDescuento: desc > 0,
        montoDescuento: desc,
      });
      setMonto(Math.max(0, Math.round((bruto - desc) * 100) / 100));
    },
    [tipoConceptoDeuda, tarifaCuota, adeudoBase, montoPartidoDeuda, hoja]
  );

  const aplicarDescuentoPreset = (preset: DescuentoTorneoPreset) => {
    setDescuentoSelId(preset.id);
    setMotivoDescuento(preset.label);
    setAplicarDescuento(true);
    const desc = montoDescuentoDesdePresetTorneo(preset, {
      adeudoBase:
        tipoConceptoDeuda === 'pendiente'
          ? adeudoBase
          : brutoDeudaTorneo > 0
            ? brutoDeudaTorneo
            : adeudoBase,
      tarifaCuota,
      montoPartido:
        tipoConceptoDeuda === 'partido' && montoPartidoDeuda > 0
          ? montoPartidoDeuda
          : undefined,
    });
    setMontoDescuento(desc);
    sugerirMontoConDescuento(desc);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!hoja) {
      showMsg?.('No hay hoja del equipo.', 'error');
      return;
    }
    const descMonto = aplicarDescuento ? Math.max(0, montoDescuento) : 0;
    if (aplicarDescuento && descMonto <= 0) {
      showMsg?.('Indica un monto de descuento válido o desactiva el descuento.', 'error');
      return;
    }

    const esCompletoSubmit = hoja.resumenFinanciero.tipoPago === 'TORNEO_COMPLETO';
    const necesitaLlaveDesc = requiereLlaveDescuentoTardio({
      montoDescuento: descMonto,
      torneoFechaInicio: hoja.torneo.fechaInicio,
      torneoTipoPago: hoja.torneo.tipoPago,
      puedeGenerarLlaves: puedeGenerarLlavesDesc,
    });
    if (necesitaLlaveDesc && !claveDescuentoRef.current) {
      setAprobarDescCtx({
        titulo: 'Alta tardía (torneo completo)',
        detalle:
          'El torneo ya inició. Para aplicar descuento se requiere llave de administrador o coordinador.',
        montoDescuento: descMonto,
        montoCobro: Math.max(0, monto),
      });
      submitPendienteTrasLlaveRef.current = true;
      setAprobarDescOpen(true);
      return;
    }
    const claveAuthDescuento = claveDescuentoRef.current;
    claveDescuentoRef.current = null;

    const partidoSel =
      hoja && hoja.resumenFinanciero.tipoPago === 'SEMANAL'
        ? hoja.resumenFinanciero.partidos.find((p) => concepto.includes(p.rival))
        : undefined;

    const creditoCobro = Math.round((monto + descMonto) * 100) / 100;
    const lineasSemana =
      !esCompletoSubmit && !cobroMultiple
        ? desglosarCreditoPagoSemanasTorneo(hoja, creditoCobro)
        : [];

    const lineasEfectivas = cobroMultiple
      ? lineasCobro.filter((l) => l.monto > 0 && l.concepto.trim())
      : lineasSemana.length > 0
        ? lineasSemana.map((l) => ({
            id: `sem-${l.numero}`,
            concepto: l.concepto,
            monto: l.monto,
            meta: {
              montoEsperado: l.montoEsperado,
              autoGenerada: l.adelanto,
            },
          }))
        : [
            {
              id: 'unica',
              concepto: concepto.trim() || 'Pago torneo',
              monto,
              meta: {
                montoEsperado:
                  partidoSel?.monto ??
                  (adeudoSemanaActualMonto > 0.009
                    ? adeudoSemanaActualMonto
                    : brutoReferencia > 0
                      ? brutoReferencia
                      : monto > 0
                        ? monto
                        : undefined),
                fecha: partidoSel?.fecha,
                nombre: partidoSel?.rival,
              },
            },
          ];

    if (cobroMultiple && lineasEfectivas.length === 0) {
      showMsg?.('Agrega al menos un concepto con monto.', 'error');
      return;
    }
    if (!cobroMultiple && monto <= 0 && descMonto <= 0) {
      const deudaSoloDesc =
        deudaActiva &&
        Math.max(0, Number(deudaActiva.montoDescuento) || 0) > 0.009 &&
        Math.max(0, Number(deudaActiva.pendiente) || 0) <= 0.009;
      if (!deudaSoloDesc) {
        showMsg?.('Indica un monto válido o un descuento.', 'error');
        return;
      }
    }
    if (!pagoHabilitado) {
      showMsg?.(
        referenciaPagoPendiente <= 0.009
          ? 'Indica un monto para adelantar o cobrar.'
          : 'Abre el detalle para elegir el concepto a cobrar.',
        'error'
      );
      setDetalleCobroAbierto(true);
      return;
    }

    // Concepto nuevo: se crea sola al cobrar (sin pedir «guardar deuda» antes).
    let deudaPreviaSubmit = deudaActiva;
    if (
      registrarDeudaPendiente &&
      !deudaCobroCobrable(deudaPreviaSubmit) &&
      payloadDeudaTorneo &&
      payloadDeudaTorneo.montoBruto > 0.009
    ) {
      try {
        deudaPreviaSubmit = await ApiService.crear(payloadDeudaTorneo);
        setDeudaActiva(deudaPreviaSubmit);
      } catch (err: unknown) {
        showMsg?.(
          err instanceof Error ? err.message : 'No se pudo preparar el cobro del concepto.',
          'error'
        );
        setDetalleCobroAbierto(true);
        return;
      }
    } else if (registrarDeudaPendiente && !deudaCobroCobrable(deudaPreviaSubmit)) {
      showMsg?.('Abre el detalle para elegir el concepto a cobrar.', 'error');
      setDetalleCobroAbierto(true);
      return;
    }

    const lineasRegistro =
      cobroMultiple && descMonto > 0 && !deudaPreviaSubmit
        ? lineasParaRegistrarConDescuento(lineasEfectivas, descMonto)
        : lineasEfectivas;
    const analisisMulti =
      cobroMultiple && lineasEfectivas.length > 0
        ? analizarLineasCobroMultiple(lineasEfectivas, deudaPreviaSubmit ? 0 : descMonto)
        : [];
    const resumenEstados = resumenEstadosCobroMultiple(analisisMulti);

    setSubmitting(true);
    try {
      const notasEmitidas: NotaPago[] = [];
      const authDescFields = (desc: number) =>
        desc > 0.009 && claveAuthDescuento
          ? { claveAutorizacion: claveAuthDescuento }
          : {};

      if (cobroMultiple) {
        // En cobro múltiple el descuento se reparte por línea (neto); se envía embebido.
        for (const analizada of analisisMulti.length > 0 ? analisisMulti : lineasRegistro.map((l) => ({
          ...l,
          montoNeto: l.monto,
          descuentoLinea: 0,
        }))) {
          const neto = 'montoNeto' in analizada ? analizada.montoNeto : analizada.monto;
          const descLinea =
            'descuentoLinea' in analizada ? Number(analizada.descuentoLinea) || 0 : 0;
          if (neto <= 0 && descLinea <= 0) continue;
          if (deudaPreviaSubmit?.id && descLinea > 0.009) {
            await ApiService.actualizarDescuento(deudaPreviaSubmit.id, {
              montoDescuento: Math.round(
                ((deudaPreviaSubmit.montoDescuento || 0) + descLinea) * 100
              ) / 100,
              motivoDescuento: motivoDescuento.trim() || 'Descuento torneo',
            }).catch(() => null);
          }
          const { notaPago } = await ApiService.registrarPagoTorneoEquipo(equipoId, {
            monto: Math.max(0, neto),
            fecha,
            metodoPago,
            concepto: analizada.concepto.trim() || 'Pago torneo',
            ...(deudaPreviaSubmit?.id ? { grupoCobroId: deudaPreviaSubmit.id } : {}),
            ...(descLinea > 0
              ? {
                  montoDescuento: descLinea,
                  motivoDescuento: motivoDescuento.trim() || 'Descuento torneo',
                  ...authDescFields(descLinea),
                }
              : {}),
          });
          if (notaPago) notasEmitidas.push(notaPago);
        }
      } else {
        // Un solo cobro: efectivo (neto) + descuento embebido vía GrupoCobro (anticipo permitido).
        // Si la deuda quedó en $0 por descuento, confirma el bono con abono $0.
        if (deudaPreviaSubmit?.id && descMonto > 0.009) {
          await ApiService.actualizarDescuento(deudaPreviaSubmit.id, {
            montoDescuento: Math.max(deudaPreviaSubmit.montoDescuento || 0, descMonto),
            motivoDescuento: motivoDescuento.trim() || 'Descuento torneo',
          }).catch(() => null);
        }
        const { notaPago } = await ApiService.registrarPagoTorneoEquipo(equipoId, {
          monto: Math.max(0, monto),
          fecha,
          metodoPago,
          concepto: concepto.trim() || 'Pago torneo',
          grupoCobroId: deudaPreviaSubmit?.id,
          ...(descMonto > 0
            ? {
                montoDescuento: descMonto,
                motivoDescuento: motivoDescuento.trim() || 'Descuento torneo',
                ...authDescFields(descMonto),
              }
            : motivoDescuento.trim()
              ? { motivoDescuento: motivoDescuento.trim() }
              : {}),
        });
        if (notaPago) notasEmitidas.push(notaPago);
      }

      const hojaTrasPago = await ApiService.getHojaEquipoTorneo(equipoId);
      const deudasTrasPago = await listarDeudasGrupoTorneo(equipoId).catch(() => [] as DeudaCobro[]);
      const ticketTorneo = metadatosTicketTorneo(hojaTrasPago, equipoId, deudasTrasPago);

      const notaUnificada = await ApiService.unificarNotasDesdeEmitidas(notasEmitidas, {
        lineas: lineasEfectivas,
        montoDescuento: descMonto,
        sedeId: sedeOperativa || '',
        origen: 'TORNEO',
        metodoPago,
        fechaPago: fecha,
        beneficiarioNombre: hoja.nombreEquipo,
        ...ticketTorneo,
      });
      setUltimaNotaPago(notaUnificada);
      const msgEstados =
        cobroMultiple && (resumenEstados.parciales > 0 || resumenEstados.completos > 0)
          ? ` ${[
              resumenEstados.completos > 0 ? `${resumenEstados.completos} completo(s)` : null,
              resumenEstados.parciales > 0 ? `${resumenEstados.parciales} parcial(es)` : null,
            ]
              .filter(Boolean)
              .join(', ')}.`
          : '';
      showMsg?.(
        lineasSemana.length > 1
          ? `Pago registrado · ${lineasSemana.filter((l) => !l.adelanto).length} semana(s) y ${
              lineasSemana.filter((l) => l.adelanto).length
            } adelanto(s). Nota: ${notaUnificada.folio}.`
          : lineasEfectivas.length > 1
          ? `Cobro múltiple registrado · ${lineasEfectivas.length} conceptos${
              descMonto > 0 ? ` · descuento ${formatMonto(descMonto)}` : ''
            }${msgEstados} Nota del pago: ${notaUnificada.folio}.`
          : descMonto > 0
            ? `Pago registrado con descuento de ${formatMonto(descMonto)}.`
            : 'Pago de torneo registrado correctamente.',
        'success'
      );
      setAplicarDescuento(false);
      setMontoDescuento(0);
      setDescuentoSelId('');
      setCobroMultiple(false);
      setLineasCobro([]);
      setMonto(0);
      setConcepto('');
      setHoja(hojaTrasPago);
      // Enlaza NPU/NEU en el historial si el API aún no trae notaUnificada.
      setHoja((prev) => {
        if (!prev) return prev;
        const pagos = enlazarNotaUnificadaEnHistorial(prev.resumenFinanciero.pagosRealizados, {
          notaUnificada,
          idsNotasEmitidas: notasEmitidas.map((n) => n.id),
          foliosNotasEmitidas: notasEmitidas.map((n) => n.folio),
        });
        return {
          ...prev,
          resumenFinanciero: {
            ...prev.resumenFinanciero,
            pagosRealizados: pagos,
          },
        };
      });
      setDeudasGrupo(deudasTrasPago);
      const deudaActualizada =
        (deudaActiva?.id
          ? deudasTrasPago.find((d) => d.id === deudaActiva.id)
          : null) ??
        deudasTrasPago.find(deudaCobroCobrable) ??
        null;
      setDeudaActiva(deudaCobroCobrable(deudaActualizada) ? deudaActualizada : null);
      onActualizada?.();
      onPagoRegistrado?.(notaUnificada);
    } catch (err: unknown) {
      setPagoError(mensajeErrorPago(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 flex justify-center text-amber-600">
        <Loader2 className="w-8 h-8 animate-spin" />
      </div>
    );
  }

  if (!hoja) {
    return (
      <div className="py-12 text-center text-gray-500 text-sm">
        No se encontró la hoja del equipo.
      </div>
    );
  }

  const res = hoja.resumenFinanciero;
  const esCompleto = res.tipoPago === 'TORNEO_COMPLETO';
  const semanaActualNum =
    !esCompleto && res.tipoPago === 'SEMANAL' ? res.semanaActual ?? 1 : 1;
  const esPorPartidos =
    !esCompleto && res.tipoPago === 'SEMANAL' && res.modoAdeudo !== 'SEMANAS';
  const adeudoSemanaActualMonto =
    !esCompleto && res.tipoPago === 'SEMANAL'
      ? Math.max(0, res.adeudoSemanaActual ?? res.montoAdeudado ?? 0)
      : 0;
  const etiquetaSemanaActual = esPorPartidos
    ? res.semanas?.find((s) => s.falta > 0.009)?.etiqueta ||
      `Adeudo partido ${semanaActualNum}`
    : `Adeudo semana ${semanaActualNum}`;
  const semanaCubierta = !esCompleto && adeudoSemanaActualMonto <= 0.009;
  const adelantosHoja =
    !esCompleto && res.tipoPago === 'SEMANAL' ? listarAdelantosSemanasTorneo(res) : [];
  const deudaReferencia = totalDeudaCombinada > 0.009 ? totalDeudaCombinada : res.montoAdeudado;

  // Legacy: descuentos registrados como pago con concepto "Descuento:…".
  // Nuevo: descuento embebido en PagoTorneoEquipo.montoDescuento.
  const esConceptoDescuento = (concepto?: string) => !!concepto && /descuento/i.test(concepto);
  const pagosTorneo = (res.pagosRealizados ?? []).filter(
    (p) => !esConceptoDescuento(p.concepto) || (p.montoDescuento ?? 0) > 0
  );
  const descuentosLegacy = (res.pagosRealizados ?? []).filter(
    (p) => esConceptoDescuento(p.concepto) && !(p.montoDescuento && p.montoDescuento > 0)
  );
  const descuentosPorFecha = agruparDescuentosPorFecha([
    ...descuentosLegacy.map((d) => ({
      fecha: d.fecha,
      concepto: d.concepto ?? '',
      monto: d.monto,
    })),
    ...pagosTorneo
      .filter((p) => (p.montoDescuento ?? 0) > 0)
      .map((p) => ({
        fecha: p.fecha,
        concepto: p.concepto ?? 'Descuento',
        monto: p.montoDescuento ?? 0,
      })),
  ]);
  const fechasConPago = new Set(pagosTorneo.map((p) => p.fecha));
  const filasHistorialTorneo: FilaHistorialPago[] = [
    ...pagosTorneo.map((p) => ({
      id: p.id,
      monto: p.monto,
      fecha: p.fecha,
      hora: p.createdAt,
      metodoPago: p.metodoPago,
      concepto: p.concepto ?? '',
      recibo: p.recibo,
      notaPagoId: p.notaPagoId,
      notaUnificadaId: p.notaUnificadaId,
      notaUnificadaFolio: p.notaUnificadaFolio,
      descuento: descuentosPorFecha.get(p.fecha),
      montoBruto:
        (p.montoDescuento ?? 0) > 0
          ? Math.round((p.monto + (p.montoDescuento ?? 0)) * 100) / 100
          : undefined,
      cancelable: p.monto > 0,
    })),
    ...descuentosLegacy
      .filter((d) => !fechasConPago.has(d.fecha))
      .map((d) => ({
        id: d.id,
        monto: d.monto,
        fecha: d.fecha,
        hora: d.createdAt,
        metodoPago: d.metodoPago,
        concepto: d.concepto ?? '',
        descuento: {
          tipo: etiquetaTipoDescuento(d.concepto ?? ''),
          monto: Math.abs(d.monto),
        },
        cancelable: false,
      })),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha));

  const etiquetaIngresoExtra = (i: IngresoTorneoHistorial): string => {
    const c = (i.clave || '').trim().toUpperCase();
    if (i.concepto?.trim()) return i.concepto.trim();
    if (c === 'SAN') return 'Sanción';
    if (c === 'REG') return 'Registro';
    if (c === 'PER') return 'Permiso';
    if (c === 'LIG') return 'Liga local';
    return c || 'Ingreso torneo';
  };

  const filaDesdeIngresoExtra = (i: IngresoTorneoHistorial): FilaHistorialPago => ({
    id: i.id,
    monto: i.monto,
    fecha: (i.fecha || '').slice(0, 10),
    hora: i.createdAt || i.fecha,
    metodoPago: i.metodoPago,
    concepto: etiquetaIngresoExtra(i),
    recibo: i.folio || i.notaUnificadaFolio || undefined,
    notaPagoId: i.notaPagoId || undefined,
    notaUnificadaId: i.notaUnificadaId || undefined,
    notaUnificadaFolio: i.notaUnificadaFolio || undefined,
    cancelable: false,
  });

  const filasHistorialRegistros = ingresosExtraEquipo
    .filter((i) => (i.clave || '').trim().toUpperCase() === 'REG')
    .map(filaDesdeIngresoExtra);
  const filasHistorialSanciones = ingresosExtraEquipo
    .filter((i) => (i.clave || '').trim().toUpperCase() === 'SAN')
    .map(filaDesdeIngresoExtra);
  const filasHistorialOtrosExtra = ingresosExtraEquipo
    .filter((i) => {
      const c = (i.clave || '').trim().toUpperCase();
      return c !== 'REG' && c !== 'SAN';
    })
    .map(filaDesdeIngresoExtra);
  const totalRegistrosEquipo =
    Math.round(
      filasHistorialRegistros.reduce((s, f) => s + (Number(f.monto) || 0), 0) * 100
    ) / 100;
  const totalSancionesEquipo =
    Math.round(
      filasHistorialSanciones.reduce((s, f) => s + (Number(f.monto) || 0), 0) * 100
    ) / 100;
  const totalOtrosExtraEquipo =
    Math.round(
      filasHistorialOtrosExtra.reduce((s, f) => s + (Number(f.monto) || 0), 0) * 100
    ) / 100;

  const imprimirEstadoCuentaEquipo = () => {
    imprimirEstadoCuentaEquipoTorneo({
      hoja,
      historial: filasHistorialTorneo,
      deudasGrupo,
      historialRegistros: filasHistorialRegistros,
      historialSanciones: filasHistorialSanciones,
      historialOtros: filasHistorialOtrosExtra,
      onBloqueoPopup: () =>
        showMsg?.(
          'Permite ventanas emergentes para imprimir el estado de cuenta.',
          'error'
        ),
    });
  };

  const handleSolicitarCancelarPago = (fila: FilaHistorialPago) => {
    setCancelarTarget({
      pagoId: fila.pagoIds?.[0] ?? fila.id,
      pagoIds: fila.pagoIds,
      tipo: 'TORNEO',
      equipoId,
      monto: fila.monto,
      fecha: fila.fecha,
      concepto: fila.concepto,
    });
  };

  const handlePagoCancelado = async (mensaje?: string) => {
    setCancelarTarget(null);
    showMsg?.(mensaje || 'Pago cancelado correctamente.', 'success');
    await cargarHoja();
    onActualizada?.();
  };

  const montoCobroRapido = cobroMultiple ? totalLineasCobro(lineasCobro) : monto;
  const puedeCobrarDesdeResumen =
    !submitting &&
    pagoHabilitado &&
    (cobroMultiple
      ? totalLineasCobro(lineasCobro) > 0.009
      : monto > 0.009 || (aplicarDescuento && montoDescuento > 0));

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        <div className="rounded-2xl border border-amber-100 bg-gradient-to-br from-amber-50/80 to-white p-4 sm:p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-lg font-black text-gray-900">{hoja.nombreEquipo}</h3>
              <p className="text-sm text-amber-800 font-semibold">
                {hoja.torneo.nombre}
                {' · '}
                {esCompleto
                  ? 'Pago completo'
                  : esPorPartidos
                    ? 'Semanal / partidos'
                    : `Semana ${semanaActualNum}`}
              </p>
              <p className="text-xs text-gray-600 mt-1">
                <UserRound className="w-3 h-3 inline mr-1 text-gray-400" />
                {hoja.nombreRepresentante}
                {hoja.representanteTelefono ? ` · ${hoja.representanteTelefono}` : ''}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-black uppercase text-gray-400 tracking-wider">
                Resumen financiero
              </p>
              <button
                type="button"
                onClick={imprimirEstadoCuentaEquipo}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-bold hover:bg-amber-100 cursor-pointer"
              >
                <Printer className="w-3 h-3" />
                Estado de cuenta
              </button>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              {esCompleto ? (
                <>
                  <span className="text-gray-500">Cuota del torneo</span>
                  <span className="font-black text-right">
                    {formatMonto(res.montoTotalAPagar)}
                  </span>
                </>
              ) : (res.montoCuota || hoja.torneo.montoPartido) > 0 ? (
                <>
                  <span className="text-gray-500">
                    {esPorPartidos ? 'Cuota por partido' : 'Cuota por semana'}
                  </span>
                  <span className="font-bold text-right">
                    {formatMonto(res.montoCuota || hoja.torneo.montoPartido || 0)}
                  </span>
                </>
              ) : null}
              <span className="text-gray-500">Ya pagado</span>
              <span className="font-bold text-emerald-700 text-right">
                {formatMonto(res.montoPagado)}
              </span>
              {(res.montoDescuentos ?? 0) > 0 ? (
                <>
                  <span className="text-violet-700">Descuentos</span>
                  <span className="font-bold text-violet-700 text-right">
                    −{formatMonto(res.montoDescuentos ?? 0)}
                  </span>
                </>
              ) : null}
              <span className="font-bold text-gray-800 pt-1 border-t border-gray-100">
                Pendiente
              </span>
              <span
                className={`text-lg font-black text-right pt-1 border-t border-gray-100 ${
                  totalDeudaCombinada > 0 ? 'text-red-600' : 'text-emerald-600'
                }`}
              >
                {formatMonto(totalDeudaCombinada)}
              </span>
            </div>
            {(saldoAFavorVisible ?? 0) > 0 ? (
              <p className="text-xs text-emerald-700 font-semibold">
                Adelantos: {formatMonto(saldoAFavorVisible ?? 0)}
              </p>
            ) : null}
            {totalDeudaCombinada <= 0 && !(saldoAFavorVisible && saldoAFavorVisible > 0) ? (
              <p className="text-xs text-emerald-700 flex items-center gap-1 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" /> Equipo al corriente
              </p>
            ) : null}

            <details className="rounded-lg border border-amber-100 bg-amber-50/30 group">
              <summary className="cursor-pointer list-none flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-bold text-amber-950 [&::-webkit-details-marker]:hidden">
                <span>Desglose</span>
                <ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180" />
              </summary>
              <div className="px-2 pb-2 border-t border-amber-100/80 pt-2">
                <DesgloseFinancieroTorneo hoja={hoja} />
              </div>
            </details>

            {!ocultarFormularioCobro ? (
              <div className="rounded-xl border-2 border-amber-300 bg-amber-50/70 p-3 space-y-2.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-amber-900">
                  Cobrar ahora
                </p>
                {precargaUltimoPago ? (
                  <p className="text-[10px] text-amber-900 font-semibold">
                    <Sparkles className="w-3 h-3 inline mr-1 text-amber-600" />
                    Autocompletado: {precargaUltimoPago.concepto} ·{' '}
                    {labelMetodoPago(precargaUltimoPago.metodoPago)}
                  </p>
                ) : (
                  <p className="text-[10px] text-amber-900/90">
                    Confirma monto y método. Para descuento u otro concepto, abre el detalle.
                  </p>
                )}
                {!esCompleto && tarifaCuota > 0 ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      const aCobrar = semanaCubierta
                        ? tarifaCuota
                        : adeudoSemanaActualMonto > 0.009
                          ? adeudoSemanaActualMonto
                          : tarifaCuota;
                      seleccionarConceptoDeuda('cuota', {
                        conceptoTexto: semanaCubierta
                          ? `Adelanto semana ${semanaActualNum + 1}`
                          : etiquetaSemanaActual,
                      });
                      const desc = aplicarDescuento ? Math.max(0, montoDescuento) : 0;
                      setMonto(Math.max(0, Math.round((aCobrar - desc) * 100) / 100));
                    }}
                    className="w-full text-left text-[10px] font-bold text-amber-950 bg-white border border-amber-200 rounded-lg px-2.5 py-2 cursor-pointer hover:bg-amber-100"
                  >
                    {semanaCubierta
                      ? `Usar adelanto · ${formatMonto(tarifaCuota)}`
                      : `Usar ${etiquetaSemanaActual} · ${formatMonto(adeudoSemanaActualMonto || tarifaCuota)}`}
                  </button>
                ) : null}
                {esCompleto && tarifaCuota > 0 && totalDeudaCombinada <= 0.009 ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      seleccionarConceptoDeuda('pendiente', {
                        conceptoTexto: `Anticipo ${hoja.torneo.nombre}`,
                      });
                      const desc = aplicarDescuento ? Math.max(0, montoDescuento) : 0;
                      setMonto(Math.max(0, Math.round((tarifaCuota - desc) * 100) / 100));
                    }}
                    className="w-full text-left text-[10px] font-bold text-amber-950 bg-white border border-amber-200 rounded-lg px-2.5 py-2 cursor-pointer hover:bg-amber-100"
                  >
                    Usar adelanto · {formatMonto(tarifaCuota)}
                  </button>
                ) : null}
                <label className="block">
                  <span className="text-[9px] font-bold text-amber-800 uppercase">
                    Monto que paga
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={submitting || cobroMultiple}
                    value={cobroMultiple ? totalLineasCobro(lineasCobro) || '' : monto || ''}
                    onChange={(e) =>
                      setMonto(e.target.value === '' ? 0 : Number(e.target.value))
                    }
                    className="mt-1 w-full py-2.5 px-3 border border-amber-200 rounded-lg text-base font-black bg-white"
                  />
                </label>
                <div className="flex gap-1.5">
                  {METODOS_PAGO.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMetodoPago(m.id)}
                      className={`flex-1 py-2 rounded-lg text-[10px] font-bold cursor-pointer ${
                        metodoPago === m.id
                          ? 'bg-amber-500 text-white'
                          : 'bg-white text-gray-600 border border-gray-200'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={!puedeCobrarDesdeResumen}
                  className="w-full py-3 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-black text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  {submitting
                    ? 'Guardando…'
                    : montoCobroRapido > 0.009
                      ? `Registrar pago · ${formatMonto(montoCobroRapido)}`
                      : 'Registrar pago'}
                </button>
                <button
                  type="button"
                  onClick={() => setDetalleCobroAbierto((v) => !v)}
                  className="w-full text-[11px] font-bold text-amber-900/80 hover:text-amber-950 cursor-pointer inline-flex items-center justify-center gap-1"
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
            ) : null}
          </div>
        </div>

      {!ocultarFormularioCobro && detalleCobroAbierto ? (
        <div className="rounded-xl border-2 border-amber-200 bg-white p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-black uppercase tracking-wider text-amber-900 inline-flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Registrar pago · detalle
            </p>
            <button
              type="button"
              onClick={() => setDetalleCobroAbierto(false)}
              className="text-[10px] font-bold text-amber-800 hover:underline cursor-pointer"
            >
              Cerrar
            </button>
          </div>

        <label className="flex items-center gap-2 text-xs text-amber-900 cursor-pointer font-medium">
          <input
            type="checkbox"
            checked={cobroMultiple}
            onChange={(e) => {
              const on = e.target.checked;
              setCobroMultiple(on);
              if (on && lineasCobro.length === 0 && (concepto || monto > 0)) {
                setLineasCobro([
                  {
                    id: `linea-${Date.now()}`,
                    concepto: concepto.trim() || 'Pago torneo',
                    monto: monto || deudaReferencia || 0,
                  },
                ]);
              }
              if (!on) setLineasCobro([]);
            }}
            className="rounded border-amber-300"
          />
          Cobro múltiple (varios conceptos del mismo equipo)
        </label>

        <CobroDeudaAcordeon
          activo
          payload={payloadDeudaTorneo}
          deuda={deudaActiva}
          deudaSincronizada={deudaSincronizada}
          pagoHabilitado={pagoHabilitado}
          referenciaPendiente={referenciaPagoPendiente}
          requiereGuardarDeuda={false}
          modoActualizarPago={modoActualizarPago}
          aplicarDescuento={aplicarDescuento}
          montoDescuento={aplicarDescuento ? Math.max(0, montoDescuento) : 0}
          montoNetoConDescuento={
            aplicarDescuento && montoDescuento > 0
              ? Math.max(
                  0,
                  Math.round((referenciaPagoPendiente - Math.max(0, montoDescuento)) * 100) / 100
                )
              : undefined
          }
          partesDeudaTotal={partesDeudaTotal}
          onDeudaChange={setDeudaActiva}
          disabled={submitting}
          onError={(msg) => showMsg?.(msg, 'error')}
          tone="amber"
          onDeudaGuardada={(d) => {
            if (cobroMultiple) {
              setLineasCobro((prev) => {
                const activas = prev.filter(lineaCobroActiva);
                const bruto = totalBrutoLineasCobro(activas);
                if (bruto <= 0) return prev;
                return prev.map((l) => {
                  if (!lineaCobroActiva(l)) return l;
                  const ref = l.monto > 0 ? l.monto : Number(l.meta?.montoEsperado) || 0;
                  const share = ref / bruto;
                  return {
                    ...l,
                    monto: Math.round(d.pendiente * share * 100) / 100,
                  };
                });
              });
            } else {
              setMonto(d.pendiente);
            }
          }}
          pasoDeuda={
            <>
              {!cobroMultiple ? (
                <>
                  <div className="space-y-1.5">
                    <p className="text-[9px] font-black uppercase text-gray-400 tracking-wider">
                      Concepto de la deuda
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          seleccionarConceptoDeuda(esCompleto ? 'pendiente' : 'cuota', {
                            conceptoTexto: esCompleto
                              ? (deudaActiva?.conceptoTexto ?? deudaActiva?.concepto)?.trim() ||
                                `Cuota torneo ${hoja.torneo.nombre}`
                              : etiquetaSemanaActual,
                          })
                        }
                        className={`px-2.5 py-1.5 rounded-full text-[10px] font-bold cursor-pointer ${
                          tipoConceptoDeuda === (esCompleto ? 'pendiente' : 'cuota')
                            ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300'
                            : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {esCompleto ? 'Cuota torneo' : etiquetaSemanaActual}
                        {(!esCompleto
                          ? adeudoSemanaActualMonto || tarifaCuota
                          : adeudoBase || tarifaCuota) > 0
                          ? ` · ${formatMonto(
                              !esCompleto && adeudoSemanaActualMonto > 0.009
                                ? adeudoSemanaActualMonto
                                : esCompleto && adeudoBase > 0.009
                                  ? adeudoBase
                                  : tarifaCuota
                            )}`
                          : ''}
                      </button>
                      {adeudoBase > 0 && !esCompleto ? (
                        <button
                          type="button"
                          onClick={() =>
                            seleccionarConceptoDeuda('pendiente', {
                              conceptoTexto: etiquetaSemanaActual,
                            })
                          }
                          className={`px-2.5 py-1.5 rounded-full text-[10px] font-bold cursor-pointer ${
                            tipoConceptoDeuda === 'pendiente'
                              ? 'bg-rose-100 text-rose-900 ring-1 ring-rose-300'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          Todo el pendiente · {formatMonto(adeudoBase)}
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {conceptosSedeSugeridos.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-[9px] font-black uppercase text-gray-400 tracking-wider">
                        Conceptos de la sede
                      </p>
                      <SelectorConceptosPorClasificacion
                        modo="agregar"
                        opciones={conceptosSedeSugeridos.map((c) => ({
                          id: c.id,
                          label: c.label,
                          clasificacion: c.clasificacion,
                          detalle: (c.monto ?? 0) > 0 ? formatMonto(c.monto) : undefined,
                        }))}
                        onElegir={(id) => {
                          const elegido = conceptosSedeSugeridos.find((c) => c.id === id);
                          if (!elegido) return;
                          setConcepto(elegido.label);
                          if ((elegido.monto ?? 0) > 0.009) setMonto(elegido.monto);
                        }}
                      />
                    </div>
                  ) : null}
                  <label className="block text-[9px] font-bold text-gray-400 uppercase">
                    Descripción
                    <input
                      value={concepto}
                      onChange={(e) => setConcepto(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border rounded-lg text-xs block"
                      placeholder={`Pago ${hoja.torneo.nombre}`}
                    />
                  </label>
                  {brutoDeudaTorneo > 0 ? (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-2.5 space-y-0.5">
                      <p className="text-[10px] font-black uppercase tracking-wider text-amber-900">
                        Referencia a cobrar
                      </p>
                      <p className="text-sm font-black text-amber-950">
                        {formatMonto(netoDeudaTorneo)}
                      </p>
                      <p className="text-[10px] text-amber-800">
                        Bruto concepto {formatMonto(brutoDeudaTorneo)}
                        {aplicarDescuento && montoDescuento > 0
                          ? ` · desc. −${formatMonto(montoDescuento)}`
                          : ''}
                        {' · '}
                        se registrará al guardar la deuda
                      </p>
                    </div>
                  ) : null}
                </>
              ) : null}

              {(deudaReferencia > 0 || (aplicarDescuento && montoDescuento > 0)) && (
                <p className="text-xs text-amber-800 bg-amber-50 rounded-lg px-3 py-2">
                  {deudaReferencia > 0 ? (
                    <>
                      Adeudo actual: <strong>{formatMonto(deudaReferencia)}</strong>
                    </>
                  ) : (
                    <>Al corriente</>
                  )}
                  {aplicarDescuento && montoDescuento > 0 ? (
                    <>
                      {' '}
                      − descuento{' '}
                      <strong className="text-violet-700">−{formatMonto(montoDescuento)}</strong>
                      {' = neto '}
                      <strong className="text-emerald-800">
                        {formatMonto(
                          cobroMultiple
                            ? Math.max(
                                0,
                                totalBrutoLineasCobro(lineasCobro.filter(lineaCobroActiva)) -
                                  montoDescuento
                              )
                            : netoDeudaTorneo
                        )}
                      </strong>
                    </>
                  ) : null}
                </p>
              )}

              {cobroMultiple ? (
                <CobroMultipleLineas
                  lineas={lineasCobro}
                  onChange={setLineasCobro}
                  sugerencias={[
                    ...(deudaReferencia > 0
                      ? [
                          {
                            id: 'adeudo-torneo',
                            label: esCompleto ? 'Pendiente torneo' : 'Todo el pendiente',
                            monto: deudaReferencia,
                            meta: { montoEsperado: deudaReferencia },
                          },
                        ]
                      : []),
                    ...(!esCompleto && (adeudoSemanaActualMonto > 0.009 || tarifaCuota > 0)
                      ? [
                          {
                            id: 'cuota-semanal-sug',
                            label: etiquetaSemanaActual,
                            monto:
                              adeudoSemanaActualMonto > 0.009
                                ? adeudoSemanaActualMonto
                                : tarifaCuota,
                            meta: {
                              montoEsperado:
                                adeudoSemanaActualMonto > 0.009
                                  ? adeudoSemanaActualMonto
                                  : tarifaCuota,
                            },
                          },
                        ]
                      : []),
                    ...conceptosSedeSugeridos,
                  ]}
                  disabled={submitting}
                  tone="amber"
                  titulo="Conceptos de la deuda"
                  montoInicialAlAgregar="referencia"
                />
              ) : null}

              {descuentos.length > 0 && (
                <div className="rounded-xl border border-violet-100 bg-violet-50/60 p-3 space-y-2">
                  <label className="flex items-center gap-2 text-xs text-violet-900 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={aplicarDescuento}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setAplicarDescuento(checked);
                        if (!checked) {
                          setMontoDescuento(0);
                          setDescuentoSelId('');
                          if (!cobroMultiple) setMonto(netoDeudaTorneo);
                        } else if (descuentos[0]) {
                          aplicarDescuentoPreset(descuentos[0]);
                        }
                      }}
                      className="rounded border-violet-300"
                    />
                    Aplicar descuento en la deuda
                    {esCompleto
                      ? ' (sobre la cuota del torneo)'
                      : tipoConceptoDeuda === 'pendiente'
                        ? ' (sobre todo el pendiente)'
                        : ' (sobre la cuota semanal)'}
                  </label>
                  {esCompleto &&
                  esAltaTardiaTorneoCompleto(hoja.torneo.fechaInicio, hoja.torneo.tipoPago) ? (
                    <p className="text-[10px] text-amber-900 bg-amber-50 border border-amber-100 rounded-lg px-2.5 py-1.5">
                      Torneo completo ya iniciado: el descuento requiere llave de administrador o
                      coordinador
                      {puedeGenerarLlavesDesc ? ' (tú puedes autorizarlo directamente).' : '.'}
                    </p>
                  ) : null}
                  {aplicarDescuento && (
                    <>
                      <p className="text-[10px] text-violet-800/90">
                        El descuento baja lo a cobrar y, al confirmar el pago, también reduce el
                        adeudo del equipo
                        {esCompleto ? ' (crédito del torneo).' : '.'}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {descuentos.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => aplicarDescuentoPreset(d)}
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                              descuentoSelId === d.id
                                ? 'bg-violet-200 text-violet-950 ring-1 ring-violet-300'
                                : 'bg-white text-gray-600 border border-violet-100'
                            }`}
                          >
                            {d.modo === 'PORCENTAJE' ? (
                              <Percent className="w-3 h-3" />
                            ) : (
                              <Tag className="w-3 h-3" />
                            )}
                            {d.label}
                          </button>
                        ))}
                      </div>
                      <label className="block text-[9px] font-bold text-violet-700 uppercase">
                        Monto descuento
                        <input
                          type="number"
                          min={0}
                          value={montoDescuento || ''}
                          onChange={(e) => {
                            const v = e.target.value === '' ? 0 : Number(e.target.value);
                            setMontoDescuento(v);
                            if (!cobroMultiple) sugerirMontoConDescuento(v);
                          }}
                          className="mt-1 w-full px-3 py-2 border border-violet-200 rounded-lg text-xs font-bold block bg-white"
                        />
                      </label>
                    </>
                  )}
                </div>
              )}
            </>
          }
          pasoPago={
            <>
              {cobroMultiple ? (
                <CobroMultipleLineas
                  lineas={lineasCobro}
                  onChange={setLineasCobro}
                  disabled={submitting}
                  tone="amber"
                  titulo="Montos a cobrar"
                />
              ) : (
                <>
                  <label className="block text-[9px] font-bold text-gray-400 uppercase">
                    Monto a cobrar
                    <div className="relative mt-1">
                      <DollarSign className="absolute left-2 top-2.5 w-3.5 h-3.5 text-gray-400" />
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        title="Valor a pagar en efectivo. Puede ser más o menos que la deuda registrada."
                        value={monto || ''}
                        onChange={(e) => setMonto(e.target.value === '' ? 0 : Number(e.target.value))}
                        placeholder={
                          deudaActiva
                            ? `Pendiente ${formatMonto(deudaActiva.pendiente)}`
                            : netoDeudaTorneo > 0
                              ? `Referencia ${formatMonto(netoDeudaTorneo)}`
                              : tarifaCuota > 0
                                ? `Cuota ${formatMonto(tarifaCuota)}`
                                : undefined
                        }
                        className="w-full pl-8 py-2.5 border rounded-lg text-sm font-black"
                      />
                    </div>
                  </label>
                  {!cobroMultiple &&
                    (() => {
                      const refPendiente = deudaActiva
                        ? Math.max(0, Number(deudaActiva.pendiente) || 0)
                        : aPagarTrasDescuento;
                      const excedente = monto - refPendiente;
                      if (excedente <= 0.009 || refPendiente < 0) return null;
                      const semanasAnticipo =
                        !esCompleto && tarifaCuota > 0
                          ? Math.max(1, Math.ceil((monto + (aplicarDescuento ? Math.max(0, montoDescuento) : 0)) / tarifaCuota - 1e-9))
                          : 0;
                      return (
                        <p className="text-[10px] text-emerald-700 font-medium">
                          Anticipo: el excedente de {formatMonto(excedente)}
                          {!esCompleto && semanasAnticipo > 1
                            ? ` se aplica como adelanto de semanas siguientes (a partir de la ${semanaActualNum + 1})`
                            : ' queda como adelanto de semanas futuras'}
                          .
                        </p>
                      );
                    })()}
                </>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-[9px] font-bold text-gray-400 uppercase">
                  Fecha
                  <div className="relative mt-1">
                    <Calendar className="absolute left-2 top-2.5 w-3.5 h-3.5 text-gray-400" />
                    <input
                      type="date"
                      value={fecha}
                      max={getLocalTodayISO()}
                      onChange={(e) => setFecha(e.target.value)}
                      className="w-full pl-8 py-2.5 border rounded-lg text-xs font-bold"
                    />
                  </div>
                </label>
                <div className="sm:col-span-2">
                  <span className="text-[9px] font-bold text-gray-400 uppercase block mb-1">
                    Método de pago
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {METODOS_PAGO.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMetodoPago(m.id)}
                        className={`flex-1 min-w-[100px] py-2 rounded-lg text-[10px] font-bold cursor-pointer ${
                          metodoPago === m.id
                            ? 'bg-amber-500 text-white'
                            : 'bg-gray-100 text-gray-500'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={!puedeCobrarDesdeResumen}
                className="w-full py-3 disabled:opacity-50 text-white rounded-xl font-black text-sm flex items-center justify-center gap-2 cursor-pointer bg-amber-500 hover:bg-amber-600"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                {submitting
                  ? 'Guardando…'
                  : cobroMultiple
                    ? `Registrar cobro múltiple · ${formatMonto(totalLineasCobro(lineasCobro))}`
                    : aplicarDescuento && montoDescuento > 0
                      ? 'Registrar pago con descuento'
                      : 'Registrar pago torneo'}
              </button>
            </>
          }
        />
        </div>
      ) : null}

      </form>

      {!ocultarHistorialYNotas && ultimaNotaPago ? (
        <NotaPagoBanner nota={ultimaNotaPago} onCerrar={() => setUltimaNotaPago(null)} />
      ) : null}

      {!ocultarHistorialYNotas ? (
        <div className="space-y-2">
          <details className="rounded-xl border border-slate-200 bg-white group overflow-hidden">
            <summary className="cursor-pointer list-none flex items-center justify-between gap-2 px-3 py-2.5 select-none bg-slate-50/80 [&::-webkit-details-marker]:hidden">
              <span className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-slate-800">
                <History className="w-3.5 h-3.5 shrink-0" />
                Historial de pagos
              </span>
              <span className="text-[10px] font-semibold text-slate-500">
                {filasHistorialTorneo.length} movimiento
                {filasHistorialTorneo.length === 1 ? '' : 's'}
              </span>
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            <div className="px-2 pb-3 pt-1 border-t border-slate-100 space-y-3">
              <HistorialPagosTabla
                filas={filasHistorialTorneo}
                puedeCancelarPagos={puedeCancelar}
                onCancelarPago={handleSolicitarCancelarPago}
                titulo="Historial de pagos / estado de cuenta"
                accionesExtra={
                  hoja ? (
                    <button
                      type="button"
                      onClick={imprimirEstadoCuentaEquipo}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-bold hover:bg-amber-100 cursor-pointer"
                      title="Imprimir estado de cuenta en etiquetera 80 mm del equipo"
                    >
                      <Printer className="w-3 h-3" />
                      Imprimir estado de cuenta
                    </button>
                  ) : null
                }
              />
              {filasHistorialRegistros.length > 0 ? (
                <HistorialPagosTabla
                  filas={filasHistorialRegistros}
                  titulo="Registros del equipo"
                  mensajeVacio="Sin registros."
                  puedeCancelarPagos={false}
                />
              ) : null}
              {filasHistorialSanciones.length > 0 ? (
                <HistorialPagosTabla
                  filas={filasHistorialSanciones}
                  titulo="Sanciones del equipo"
                  mensajeVacio="Sin sanciones."
                  puedeCancelarPagos={false}
                />
              ) : null}
              {filasHistorialOtrosExtra.length > 0 ? (
                <HistorialPagosTabla
                  filas={filasHistorialOtrosExtra}
                  titulo="Permisos y otros ingresos"
                  mensajeVacio="Sin otros ingresos."
                  puedeCancelarPagos={false}
                />
              ) : null}
            </div>
          </details>

          <CancelarPagoModal
            target={cancelarTarget}
            onClose={() => setCancelarTarget(null)}
            onCancelado={(msg) => void handlePagoCancelado(msg)}
            onError={(msg) => showMsg?.(msg, 'error')}
          />
        </div>
      ) : null}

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
            const fakeEvent = { preventDefault() {} } as FormEvent;
            await handleSubmit(fakeEvent);
          }
        }}
      />

      <ErrorAlertModal
        message={pagoError}
        suggestedMonto={
          aplicarDescuento && aPagarTrasDescuento >= 0
            ? aPagarTrasDescuento
            : deudaReferencia > 0
              ? deudaReferencia
              : null
        }
        onUsarSugerido={(m) => setMonto(m)}
        onClose={() => setPagoError(null)}
      />
    </div>
  );
}
