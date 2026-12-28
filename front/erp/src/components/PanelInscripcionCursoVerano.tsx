/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Panel de ingresos por inscrito — parcialidades y pagos adelantados (API curso de verano).
 */

import { useState, useEffect, useMemo, useCallback, useRef, type FormEvent } from 'react';
import { ApiService } from '../api';
import type { CursoVerano } from '../api/cursosVeranoMappers';
import type {
  AdeudosInscritoCursoVerano,
  ConceptoPagoCursoVerano,
  DescuentoCursoVerano,
  GrupoCobroCursoVerano,
  ResultadoFinalPagoCursoVerano,
} from '../api/cursoVeranoExtrasMappers';
import type { TipoDescuento } from '../api/descuentosMontosMappers';
import type { SeleccionInscritoCurso } from './BuscadorInscritoCursoVerano';
import {
  calcularMontoSugerido,
  conceptosPagoCursoVerano,
  CONCEPTOS_DESCUENTO,
  formatMonto,
  getLocalTodayISO,
  METODOS_PAGO,
  tarifaReferenciaCursoVerano,
  type ConceptoCursoVeranoPreset,
  type ConceptoPreset,
} from '../constants/pagos';
import {
  montoBrutoDeudaCursoVerano,
  netoDeudaDesdeBruto,
} from '../utils/deudaCobroBruto';
import { useConceptosPagoCursoVerano } from '../hooks/useConceptosIngresoModulo';
import { suscribirDescuentosAcademia } from '../utils/descuentosEventos';
import { semanaActualISO } from '../utils/semanaISO';
import {
  cantidadDesdeMonto,
  diasEntreInclusive,
  periodoCubiertoDiario,
  periodoCubiertoSemanal,
  semanasOpcionesCurso,
  sumarDiasISO,
  unidadesDesdeMonto,
} from '../utils/cursoVeranoPeriodoCobro';
import {
  Save,
  Loader2,
  CreditCard,
  Wallet,
  Gift,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import HistorialPagosTabla, { type FilaHistorialPago } from './HistorialPagosTabla';
import CancelarPagoModal, { type CancelarPagoTarget } from './CancelarPagoModal';
import ErrorAlertModal, { mensajeErrorPago } from './ErrorAlertModal';
import GrupoCobroBanner from './GrupoCobroBanner';
import CobroDeudaAcordeon from './CobroDeudaAcordeon';
import { deudaCobroCobrable } from './DeudaCobroFlujo';
import { deudaCoincidePayload } from '../api/deudaCobroMappers';
import { useDeudaCobroPendiente } from '../hooks/useDeudaCobroPendiente';
import type { DeudaCobro } from '../api/deudaCobroMappers';
import type { CrearDeudaCobroPayload } from '../api/services/deudaCobroService';
import type { User } from '../types';
import BuscarNotaPagoPorFolio from './BuscarNotaPagoPorFolio';
import CobroMultipleLineas, { type SugerenciaLineaCobro } from './CobroMultipleLineas';
import SelectorConceptosPorClasificacion from './SelectorConceptosPorClasificacion';
import DescuentosCobroEditor from './DescuentosCobroEditor';
import {
  descuentosPeriodoCursoVerano,
  enriquecerAdeudosConDescuentos,
  estaAlCorrienteConceptoCursoVerano,
  etiquetaTipoCobroCursoVerano,
  inferirTipoCobroCursoVerano,
  montoAPagarConceptoCursoVerano,
  montoAPagarCursoVerano,
  pendienteBrutoCursoVerano,
  referenciaPeriodoCursoVerano,
  saldoPositivoCursoVerano,
} from '../utils/cursoVeranoCobros';
import {
  totalLineasCobro,
  totalBrutoLineasCobro,
  enlazarNotaUnificadaEnHistorial,
  analizarLineasCobroMultiple,
  resumenEstadosCobroMultiple,
  sincronizarMontosAPagarTrasDescuento,
  lineaCobroActiva,
  type LineaCobroMultiple,
} from '../utils/cobroMultiple';
import {
  descuentosPorLineaMap,
  itemsDescuentoEnLinea,
  itemsDescuentoValidos,
  motivoDescuentosCombinado,
  primerTipoDescuentoId,
  totalDescuentosCobro,
  type ItemDescuentoCobro,
} from '../utils/descuentosCobro';
import { filasHistorialPagosCursoVerano, enriquecerPagosCursoConNotas } from '../api/cursoVeranoExtrasMappers';
import AdeudosCursoVeranoResumen from './AdeudosCursoVeranoResumen';
import type { NotaPago } from '../api/notasPagoMappers';
import { MetodoPago } from '../types';

interface PanelInscripcionCursoVeranoProps {
  curso: CursoVerano;
  sedeId: string;
  user?: User;
  seleccion: SeleccionInscritoCurso | null;
  showMsg?: (text: string, type: 'success' | 'error') => void;
  onRegistrado?: () => void;
  onSeleccionActualizada?: (sel: SeleccionInscritoCurso) => void;
  puedeRegistrar?: boolean;
  puedeGestionarKit?: boolean;
  mostrarHistorial?: boolean;
  mostrarDeuda?: boolean;
  mostrarBuscarNotaFolio?: boolean;
  /** Muestra el formulario de cobro aunque no haya participante seleccionado. */
  permitirFormularioSinInscrito?: boolean;
  /** Coloca el formulario de cobro antes del bloque de saldo. */
  formularioPrimero?: boolean;
  /** Muestra el bloque de registro de cobro/descuento. */
  mostrarFormulario?: boolean;
}

function pendienteConcepto(
  adeudos: AdeudosInscritoCursoVerano | null,
  concepto: ConceptoPagoCursoVerano
): number | null {
  const bruto = pendienteBrutoCursoVerano(adeudos, concepto);
  return bruto > 0 ? bruto : bruto === 0 ? 0 : null;
}

function mensajeResultadoPagoCurso(
  resultado: Awaited<ReturnType<typeof ApiService.registrarPagoCurso>>,
  opts: { prefijo: string; pendienteLabel?: string | null; incluirNota?: boolean }
): string {
  const { prefijo, pendienteLabel, incluirNota = true } = opts;
  const r = resultado.resultado;
  const grupo = resultado.grupoCobro;

  if (resultado.soloDescuento && r) {
    let msg = `${prefijo} Descuento: −${formatMonto(r.descuentoAplicado)}.`;
    if (grupo?.folio) {
      msg += ` Grupo ${grupo.folio} (${grupo.estado.toLowerCase()}).`;
    }
    if (pendienteLabel) msg += ` ${pendienteLabel}`;
    return msg;
  }

  const pago = resultado.pago;
  const credito = pago.creditoAplicado ?? r?.creditoAplicado ?? 0;
  const deuda = pago.deuda ?? r?.deuda ?? 0;
  const saldo = saldoPositivoCursoVerano(resultado.adeudos);

  let msg = prefijo;
  if (grupo?.folio) {
    msg += ` Grupo ${grupo.folio}`;
    if (resultado.numeroAbono) msg += ` · abono ${resultado.numeroAbono}`;
    msg += '.';
  }
  if (deuda > 0 && credito > 0 && credito < deuda) {
    msg += ` Pago parcial: ${formatMonto(credito)} de ${formatMonto(deuda)}.`;
  } else if (grupo && grupo.estado === 'ABIERTO' && grupo.pendiente > 0) {
    msg += ` Abono registrado. Pendiente del cobro: ${formatMonto(grupo.pendiente)}.`;
  } else if (deuda > 0 && credito >= deuda) {
    msg += ' Cuota cubierta.';
    if (saldo && saldo.creditoParcial > 0) {
      msg += ` Saldo a favor: ${formatMonto(saldo.creditoParcial)}.`;
    }
  } else if (saldo) {
    const partes: string[] = [];
    if (saldo.unidadesCompletas > 0) {
      partes.push(`${saldo.unidadesCompletas} unidad(es) adelantada(s)`);
    }
    if (saldo.creditoParcial > 0) {
      partes.push(`${formatMonto(saldo.creditoParcial)} de crédito parcial`);
    }
    if (partes.length) msg += ` Adelanto: ${partes.join(' + ')}.`;
  } else if (r && r.descuentoAplicado > 0) {
    msg += ` Bruto ${formatMonto(r.montoBruto)} − descuento ${formatMonto(r.descuentoAplicado)} = pago final ${formatMonto(r.pagoFinal)}.`;
  } else if (r && r.pagoFinal > 0) {
    msg += ` Pago final: ${formatMonto(r.pagoFinal)}.`;
  }
  if (pendienteLabel) msg += ` ${pendienteLabel}`;
  if (incluirNota && resultado.notaPago) msg += ` Nota: ${resultado.notaPago.folio}.`;
  return msg;
}

export default function PanelInscripcionCursoVerano({
  curso,
  sedeId,
  user,
  seleccion,
  showMsg,
  onRegistrado,
  onSeleccionActualizada,
  puedeRegistrar = false,
  puedeGestionarKit = false,
  mostrarHistorial = true,
  mostrarDeuda = true,
  mostrarBuscarNotaFolio = true,
  permitirFormularioSinInscrito = false,
  formularioPrimero = false,
  mostrarFormulario = true,
}: PanelInscripcionCursoVeranoProps) {
  const [historialAbierto, setHistorialAbierto] = useState(false);
  const [presetId, setPresetId] = useState('cuv-semanal');
  const [conceptoApi, setConceptoApi] = useState<ConceptoPagoCursoVerano>('SEMANAL');
  const [clave, setClave] = useState('CUV');
  const [conceptoTexto, setConceptoTexto] = useState('Cuota semanal (CUV)');
  const [monto, setMonto] = useState<number | ''>('');
  const [adelantoSemanasCompletas, setAdelantoSemanasCompletas] = useState(false);
  const [cantidad, setCantidad] = useState(1);
  const [semana, setSemana] = useState(semanaActualISO());
  const [fechaInicio, setFechaInicio] = useState(getLocalTodayISO());
  const [fechaFin, setFechaFin] = useState(getLocalTodayISO());
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('EFECTIVO');
  const [submitting, setSubmitting] = useState(false);
  const [descuentosCatalogo, setDescuentosCatalogo] = useState<ConceptoPreset[]>([]);
  const [adeudos, setAdeudos] = useState<AdeudosInscritoCursoVerano | null>(null);
  const [loadingAdeudos, setLoadingAdeudos] = useState(false);
  const [actualizandoKit, setActualizandoKit] = useState(false);
  const [ultimoResultado, setUltimoResultado] = useState<ResultadoFinalPagoCursoVerano | null>(null);
  const [ultimoSoloDescuento, setUltimoSoloDescuento] = useState(false);
  const [cancelarTarget, setCancelarTarget] = useState<CancelarPagoTarget | null>(null);
  const [pagoError, setPagoError] = useState<string | null>(null);
  const [grupoCobroActivo, setGrupoCobroActivo] = useState<GrupoCobroCursoVerano | null>(null);
  const [aplicarDescuentoEnCobro, setAplicarDescuentoEnCobro] = useState(false);
  const [itemsDescuento, setItemsDescuento] = useState<ItemDescuentoCobro[]>([]);
  const [cobroMultiple, setCobroMultiple] = useState(false);
  const [lineasCobro, setLineasCobro] = useState<LineaCobroMultiple[]>([]);
  const autoCobroInscritoRef = useRef<string | null>(null);
  const ultimaFirmaDescSyncRef = useRef('');
  const puedeCancelar = true;
  const [ultimoMontoAPagar, setUltimoMontoAPagar] = useState<number | null>(null);

  const inscrito = seleccion?.inscripcion;
  const { deuda: deudaActiva, setDeuda: setDeudaActiva } = useDeudaCobroPendiente(
    !grupoCobroActivo && inscrito ? inscrito.id : null,
    !grupoCobroActivo && inscrito
      ? { origen: 'CURSO_VERANO', inscripcionId: inscrito.id }
      : null
  );
  const modalidadInscrito = adeudos?.modalidadAsistencia ?? inscrito?.modalidadAsistencia;
  const esDiario = modalidadInscrito === 'DIARIO';
  const permiteAdelantado =
    conceptoApi === 'SEMANAL' || conceptoApi === 'DIARIO';

  const conceptosPagoSeed = useMemo(
    () =>
      conceptosPagoCursoVerano({
        precioInscripcion: curso.precioInscripcion,
        precioSemanal: curso.precioSemanal,
        precioDiario: curso.precioDiario,
      }),
    [curso]
  );
  const conceptosPago = useConceptosPagoCursoVerano(conceptosPagoSeed, sedeId);

  /** Tipo de cobro: solo cuota semanal, por día y otro concepto. */
  const conceptosPagoVisibles = useMemo(() => {
    const permitidos = new Set(['cuv-semanal', 'cuv-diario', 'otro-cuv']);
    return conceptosPago.filter((p) => permitidos.has(p.id));
  }, [conceptosPago]);

  const sugerenciasCobroMultiple = useMemo((): SugerenciaLineaCobro[] => {
    const conceptosCobro = new Set(['SEMANAL', 'DIARIO', 'OTRO']);
    const fromAdeudos: SugerenciaLineaCobro[] = (adeudos?.lineas ?? [])
      .filter(
        (l) =>
          conceptosCobro.has(String(l.concepto).toUpperCase()) &&
          (l.montoAPagar ?? l.pendiente) > 0 &&
          !l.cubierto
      )
      .map((l, idx) => {
        const monto = l.montoAPagar ?? l.pendiente;
        const label = [
          String(l.concepto),
          l.semana ? String(l.semana) : null,
          l.fecha ? String(l.fecha) : null,
        ]
          .filter(Boolean)
          .join(' · ');
        return {
          id: `adeudo-${l.concepto}-${l.semana || l.fecha || idx}`,
          label,
          monto,
          clasificacion: 'Cursos',
          meta: {
            conceptoApi: String(l.concepto),
            semana: l.semana,
            fecha: l.fecha,
            montoEsperado: monto > 0 ? monto : undefined,
          },
        };
      });

    const fromPresets: SugerenciaLineaCobro[] = conceptosPagoVisibles.map((p) => {
      const sugerido =
        calcularMontoSugerido(
          p,
          tarifaReferenciaCursoVerano(p.conceptoApi, curso, inscrito?.precioReferencia)
        ) ??
        tarifaReferenciaCursoVerano(p.conceptoApi, curso, inscrito?.precioReferencia) ??
        p.montoSugerido ??
        0;
      return {
        id: `preset-${p.id}`,
        label: p.label.replace(/\s*\([A-Z]+\)\s*$/, ''),
        monto: sugerido,
        clasificacion: p.clasificacionNombre || 'Cursos',
        meta: {
          conceptoApi: p.conceptoApi,
          presetId: p.id,
          clave: p.clave,
          semana: p.conceptoApi === 'SEMANAL' ? semana : null,
          fecha: p.conceptoApi === 'DIARIO' ? fechaInicio : null,
          montoEsperado: sugerido > 0 ? sugerido : undefined,
        },
      };
    });

    // Adeudos primero; presets que no dupliquen conceptoApi+periodo.
    const keys = new Set(
      fromAdeudos.map(
        (s) => `${s.meta?.conceptoApi || s.label}|${s.meta?.semana || s.meta?.fecha || ''}`
      )
    );
    const presetsSinDup = fromPresets.filter((s) => {
      const key = `${s.meta?.conceptoApi || s.label}|${s.meta?.semana || s.meta?.fecha || ''}`;
      return !keys.has(key);
    });
    return [...fromAdeudos, ...presetsSinDup];
  }, [
    adeudos,
    conceptosPagoVisibles,
    curso,
    inscrito?.precioReferencia,
    semana,
    fechaInicio,
  ]);

  const tarifaRef = tarifaReferenciaCursoVerano(
    conceptoApi,
    curso,
    inscrito?.precioReferencia
  );

  const historialPagos = seleccion?.historialPagos ?? [];

  const enriquecerAdeudos = useCallback(
    (raw: AdeudosInscritoCursoVerano | null) =>
      raw ? enriquecerAdeudosConDescuentos(raw, historialPagos) : null,
    [historialPagos]
  );

  const pendienteBruto = pendienteConcepto(adeudos, conceptoApi) ?? 0;

  const periodoRef = useMemo(
    () => referenciaPeriodoCursoVerano(adeudos, conceptoApi, semana, fechaInicio),
    [adeudos, conceptoApi, semana, fechaInicio]
  );

  const descuentosPeriodo = useMemo(
    () =>
      adeudos?.totalDescuentos ??
      descuentosPeriodoCursoVerano(historialPagos, {
        concepto: conceptoApi,
        semana: periodoRef.semana,
        fecha: periodoRef.fecha,
      }),
    [adeudos?.totalDescuentos, historialPagos, conceptoApi, periodoRef]
  );

  const montoAPagar = useMemo(() => {
    const netoConcepto = montoAPagarConceptoCursoVerano(adeudos, conceptoApi);
    if (netoConcepto > 0 || (adeudos && conceptoApi === 'INSCRIPCION' && adeudos.inscripcion)) {
      return netoConcepto;
    }
    return adeudos?.montoAPagar ?? montoAPagarCursoVerano(pendienteBruto, descuentosPeriodo);
  }, [adeudos, conceptoApi, pendienteBruto, descuentosPeriodo]);

  const montoDescuentoNum = aplicarDescuentoEnCobro ? totalDescuentosCobro(itemsDescuento) : 0;
  const mapaDescuentosLinea = useMemo(
    () =>
      aplicarDescuentoEnCobro && montoDescuentoNum > 0
        ? descuentosPorLineaMap(itemsDescuento, lineasCobro, {
            cobroMultiple,
            fallbackLineaId: cobroMultiple ? lineasCobro[0]?.id ?? null : 'unica',
          })
        : {},
    [aplicarDescuentoEnCobro, montoDescuentoNum, itemsDescuento, lineasCobro, cobroMultiple]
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
    if (!cobroMultiple || !aplicarDescuentoEnCobro || !firmaDescuentos) {
      ultimaFirmaDescSyncRef.current = '';
      return;
    }
    if (firmaDescuentos === ultimaFirmaDescSyncRef.current) return;
    ultimaFirmaDescSyncRef.current = firmaDescuentos;
    setLineasCobro((prev) => {
      const mapa = descuentosPorLineaMap(itemsDescuento, prev, {
        cobroMultiple: true,
        fallbackLineaId: prev[0]?.id ?? null,
      });
      if (Object.keys(mapa).length === 0) return prev;
      return sincronizarMontosAPagarTrasDescuento(prev, mapa);
    });
  }, [firmaDescuentos, aplicarDescuentoEnCobro, cobroMultiple, itemsDescuento]);

  const totalACobrarMultiple = useMemo(() => {
    if (!cobroMultiple) return 0;
    if (!aplicarDescuentoEnCobro || montoDescuentoNum <= 0) {
      return totalLineasCobro(lineasCobro);
    }
    return analizarLineasCobroMultiple(lineasCobro, montoDescuentoNum, {
      descuentosPorLinea: mapaDescuentosLinea,
    }).reduce((s, a) => s + (Number(a.montoNeto) || 0), 0);
  }, [
    cobroMultiple,
    aplicarDescuentoEnCobro,
    montoDescuentoNum,
    lineasCobro,
    mapaDescuentosLinea,
  ]);

  const pagoFinalEstimado = useMemo(() => {
    let base = montoAPagar;
    if (adelantoSemanasCompletas && tarifaRef > 0) {
      base = tarifaRef * Math.max(1, cantidad);
    } else if (
      montoDescuentoNum > montoAPagar + 0.009 &&
      tarifaRef > 0 &&
      (conceptoApi === 'SEMANAL' || conceptoApi === 'DIARIO')
    ) {
      base = tarifaRef * Math.max(1, Math.ceil(montoDescuentoNum / tarifaRef));
    }
    return Math.max(0, Math.round((base - montoDescuentoNum) * 100) / 100);
  }, [
    montoAPagar,
    montoDescuentoNum,
    adelantoSemanasCompletas,
    tarifaRef,
    cantidad,
    conceptoApi,
  ]);

  const montoNum = monto === '' ? 0 : Number(monto);

  const brutoDeudaCv = useMemo(
    () =>
      montoBrutoDeudaCursoVerano({
        conceptoApi,
        tarifaRef,
        adelantoSemanasCompletas,
        cantidad,
        aplicarDescuento: aplicarDescuentoEnCobro,
        montoDescuento: montoDescuentoNum,
      }),
    [
      conceptoApi,
      tarifaRef,
      adelantoSemanasCompletas,
      cantidad,
      aplicarDescuentoEnCobro,
      montoDescuentoNum,
    ]
  );

  const netoDeudaCv = useMemo(
    () => netoDeudaDesdeBruto(brutoDeudaCv, montoDescuentoNum),
    [brutoDeudaCv, montoDescuentoNum]
  );

  const payloadDeudaCv = useMemo((): CrearDeudaCobroPayload | null => {
    if (!inscrito || grupoCobroActivo || brutoDeudaCv <= 0) return null;

    if (cobroMultiple) {
      const plantilla = lineasCobro.filter(lineaCobroActiva);
      if (plantilla.length === 0) return null;
      const bruto = totalBrutoLineasCobro(plantilla);
      if (bruto <= 0 && montoDescuentoNum <= 0) return null;
      return {
        origen: 'CURSO_VERANO',
        sedeId: user.sedeId,
        inscripcionId: inscrito.id,
        cursoVeranoId: curso.id,
        conceptoCursoVerano: conceptoApi,
        conceptoTexto:
          plantilla.length === 1
            ? plantilla[0].concepto
            : `Cobro múltiple · ${plantilla.length} conceptos`,
        montoBruto: bruto > 0 ? bruto : montoDescuentoNum,
        montoDescuento: montoDescuentoNum,
        motivoDescuento:
          montoDescuentoNum > 0
            ? motivoDescuentosCombinado(itemsDescuentoValidos(itemsDescuento))
            : undefined,
        tipoDescuentoId:
          montoDescuentoNum > 0 ? primerTipoDescuentoId(itemsDescuentoValidos(itemsDescuento)) : undefined,
      };
    }

    return {
      origen: 'CURSO_VERANO',
      sedeId: user.sedeId,
      inscripcionId: inscrito.id,
      cursoVeranoId: curso.id,
      conceptoCursoVerano: conceptoApi,
      conceptoTexto: conceptosPago.find((c) => c.id === conceptoApi)?.label || conceptoApi,
      montoBruto: brutoDeudaCv,
      montoDescuento: montoDescuentoNum,
      motivoDescuento:
        montoDescuentoNum > 0 ? motivoDescuentosCombinado(itemsDescuentoValidos(itemsDescuento)) : undefined,
      tipoDescuentoId:
        montoDescuentoNum > 0 ? primerTipoDescuentoId(itemsDescuentoValidos(itemsDescuento)) : undefined,
      semana: conceptoApi === 'SEMANAL' ? semana : null,
      cantidad: conceptoApi === 'INSCRIPCION' ? 1 : cantidad,
      fechaInicio: conceptoApi === 'DIARIO' ? fechaInicio : null,
    };
  }, [
    inscrito,
    grupoCobroActivo,
    cobroMultiple,
    lineasCobro,
    brutoDeudaCv,
    user.sedeId,
    curso.id,
    conceptoApi,
    montoDescuentoNum,
    itemsDescuento,
    semana,
    cantidad,
    fechaInicio,
    conceptosPago,
  ]);

  const deudaSincronizada = useMemo(() => {
    if (!deudaActiva || !payloadDeudaCv) return true;
    return deudaCoincidePayload(deudaActiva, payloadDeudaCv);
  }, [deudaActiva, payloadDeudaCv]);

  const alCorrienteConcepto = estaAlCorrienteConceptoCursoVerano(adeudos, conceptoApi);
  const saldoPositivo = useMemo(() => saldoPositivoCursoVerano(adeudos), [adeudos]);
  const tipoCobroInferido = useMemo(
    () =>
      inferirTipoCobroCursoVerano({
        monto: montoNum,
        montoAPagar,
        tarifaUnitaria: tarifaRef,
        alCorriente: alCorrienteConcepto,
        adelantoSemanasCompletas,
        cantidadUnidades: cantidad,
      }),
    [
      montoNum,
      montoAPagar,
      tarifaRef,
      alCorrienteConcepto,
      adelantoSemanasCompletas,
      cantidad,
    ]
  );

  const semanasOpciones = useMemo(() => semanasOpcionesCurso(curso), [curso]);

  /** Periodo que cubre el cobro (auto por monto o por N unidades / rango de fechas). */
  const previewPeriodoCobro = useMemo(() => {
    if (conceptoApi !== 'SEMANAL' && conceptoApi !== 'DIARIO') return null;
    if (tarifaRef <= 0) return null;
    const desc = aplicarDescuentoEnCobro ? montoDescuentoNum : 0;
    const bruto =
      adelantoSemanasCompletas
        ? tarifaRef * Math.max(1, cantidad)
        : Math.max(0, montoNum) + desc;
    if (bruto <= 0 && !adelantoSemanasCompletas) return null;
    const unidades = adelantoSemanasCompletas
      ? Math.max(1, cantidad)
      : unidadesDesdeMonto(bruto, tarifaRef);
    const cantEntera = adelantoSemanasCompletas
      ? Math.max(1, cantidad)
      : Math.max(1, cantidadDesdeMonto(bruto, tarifaRef));
    if (conceptoApi === 'SEMANAL') {
      return periodoCubiertoSemanal(semana, cantEntera, unidades);
    }
    return periodoCubiertoDiario(fechaInicio, cantEntera, unidades);
  }, [
    conceptoApi,
    tarifaRef,
    adelantoSemanasCompletas,
    cantidad,
    montoNum,
    aplicarDescuentoEnCobro,
    montoDescuentoNum,
    semana,
    fechaInicio,
  ]);

  // Mantén cantidad / fecha fin alineadas con el monto (cascada automática).
  useEffect(() => {
    if (grupoCobroActivo || cobroMultiple) return;
    if (conceptoApi !== 'SEMANAL' && conceptoApi !== 'DIARIO') return;
    if (adelantoSemanasCompletas || tarifaRef <= 0) return;
    const desc = aplicarDescuentoEnCobro ? montoDescuentoNum : 0;
    const bruto = Math.max(0, montoNum) + desc;
    if (bruto <= 0) return;
    const n = cantidadDesdeMonto(bruto, tarifaRef);
    if (n !== cantidad) setCantidad(n);
    if (conceptoApi === 'DIARIO') {
      const fin = sumarDiasISO(fechaInicio, n - 1);
      if (fin !== fechaFin) setFechaFin(fin);
    }
  }, [
    grupoCobroActivo,
    cobroMultiple,
    conceptoApi,
    adelantoSemanasCompletas,
    tarifaRef,
    montoNum,
    aplicarDescuentoEnCobro,
    montoDescuentoNum,
    cantidad,
    fechaInicio,
    fechaFin,
  ]);

  const cargarAdeudos = useCallback(async () => {
    if (!inscrito) {
      setAdeudos(null);
      return;
    }
    setLoadingAdeudos(true);
    try {
      const res = await ApiService.getAdeudosInscripcionCurso(curso.id, inscrito.id, {
        semana: conceptoApi === 'SEMANAL' ? semana : undefined,
        fecha: conceptoApi === 'DIARIO' ? fechaInicio : undefined,
      });
      setAdeudos(enriquecerAdeudos(res));
    } catch {
      setAdeudos(null);
    } finally {
      setLoadingAdeudos(false);
    }
  }, [curso.id, inscrito, conceptoApi, semana, fechaInicio, enriquecerAdeudos]);

  useEffect(() => {
    void cargarAdeudos();
  }, [cargarAdeudos]);

  useEffect(() => {
    setGrupoCobroActivo(null);
    setAplicarDescuentoEnCobro(false);
    setItemsDescuento([]);
    setCobroMultiple(false);
    setLineasCobro([]);
    setUltimoSoloDescuento(false);
    setUltimoResultado(null);
  }, [inscrito?.id]);

  useEffect(() => {
    setAdeudos((prev) => (prev ? enriquecerAdeudos(prev) : null));
  }, [historialPagos, enriquecerAdeudos]);

  const cambiarKit = async (entregado: boolean) => {
    if (!inscrito || !seleccion || !puedeGestionarKit || actualizandoKit) return;
    setActualizandoKit(true);
    try {
      await ApiService.updateInscripcionCurso(curso.id, inscrito.id, {
        kitBienvenidaEntregado: entregado,
      });
      const actualizada = {
        ...inscrito,
        kitBienvenidaEntregado: entregado,
        kitBienvenidaLabel: entregado ? 'Entregado' : 'Pendiente',
      };
      onSeleccionActualizada?.({
        ...seleccion,
        inscripcion: actualizada,
      });
    } catch {
      showMsg?.('No se pudo actualizar el kit de bienvenida.', 'error');
    } finally {
      setActualizandoKit(false);
    }
  };

  const cargarDescuentos = useCallback(async () => {
    const labelDescuento = (r: DescuentoCursoVerano, tipos: TipoDescuento[]): string => {
      const tipo = tipos.find((t) => t.id === r.tipoDescuentoId);
      const desc = r.descripcion?.trim();
      if (desc && desc.toLowerCase() !== 'descuento') return desc;
      if (tipo?.descripcion?.trim()) return tipo.descripcion.trim();
      if (r.codigo?.trim()) return r.codigo.trim();
      if (tipo?.codigo?.trim()) return tipo.codigo.trim();
      return 'Descuento';
    };

    const toPreset = (r: DescuentoCursoVerano, tipos: TipoDescuento[]): ConceptoPreset => {
      const tipo = tipos.find((t) => t.id === r.tipoDescuentoId);
      return {
        id: r.tipoDescuentoId,
        label: labelDescuento(r, tipos),
        clave: r.codigo ?? tipo?.codigo ?? undefined,
        porcentajeMensualidad: r.modoDescuento === 'PORCENTAJE' ? r.monto : undefined,
        montoSugerido: r.modoDescuento === 'MONTO' ? r.monto : undefined,
      };
    };

    try {
      const [cursoDesc, tipos] = await Promise.all([
        ApiService.getDescuentosCursoVerano(curso.id).catch(() => []),
        ApiService.getTiposDescuento(sedeId).catch(() => [] as TipoDescuento[]),
      ]);

      if (cursoDesc.length > 0) {
        const mapped = cursoDesc
          .filter((r) => r.activo)
          .map((r) => toPreset(r, tipos));
        mapped.push({ id: 'otro-descuento', label: 'Pago en efectivo', montoSugerido: 100 });
        setDescuentosCatalogo(mapped);
        return;
      }

      const informe = sedeId
        ? await ApiService.getDescuentosMontos(sedeId).catch(() => ({ montos: [] }))
        : { montos: [] };
      const montoPorTipo = new Map((informe.montos ?? []).map((m) => [m.tipoDescuentoId, m]));
      const presets: ConceptoPreset[] = tipos
        .filter((t) => t.activo !== false)
        .map((t) => {
          const cfg = montoPorTipo.get(t.id);
          const preset: ConceptoPreset = {
            id: t.id,
            label: t.descripcion?.trim() || t.codigo?.trim() || 'Descuento',
            clave: t.codigo,
          };
          if (cfg) {
            if (cfg.modoDescuento === 'PORCENTAJE') preset.porcentajeMensualidad = cfg.monto;
            else preset.montoSugerido = cfg.monto;
          }
          return preset;
        });
      presets.push({ id: 'otro-descuento', label: 'Pago en efectivo', montoSugerido: 100 });
      setDescuentosCatalogo(presets.length > 1 ? presets : CONCEPTOS_DESCUENTO);
    } catch {
      setDescuentosCatalogo(CONCEPTOS_DESCUENTO);
    }
  }, [curso.id, sedeId]);

  useEffect(() => {
    void cargarDescuentos();
  }, [cargarDescuentos]);

  useEffect(
    () => suscribirDescuentosAcademia(() => void cargarDescuentos()),
    [cargarDescuentos]
  );

  const aplicarPresetPago = (preset: ConceptoCursoVeranoPreset) => {
    setPresetId(preset.id);
    setConceptoApi(preset.conceptoApi);
    setClave(preset.clave ?? 'CUV');
    setConceptoTexto(preset.label);
    setAdelantoSemanasCompletas(false);
    setCantidad(1);
    const sugerido =
      calcularMontoSugerido(
        preset,
        tarifaReferenciaCursoVerano(preset.conceptoApi, curso, inscrito?.precioReferencia)
      ) ??
      tarifaReferenciaCursoVerano(preset.conceptoApi, curso, inscrito?.precioReferencia);
    setMonto(sugerido);
  };

  useEffect(() => {
    if (inscrito) {
      const presetModalidad =
        inscrito.modalidadAsistencia === 'DIARIO' ? 'cuv-diario' : 'cuv-semanal';
      const p =
        conceptosPagoVisibles.find((c) => c.id === presetModalidad) ??
        conceptosPagoVisibles.find((c) => c.id === presetId) ??
        conceptosPagoVisibles[0];
      if (p) aplicarPresetPago(p);
      autoCobroInscritoRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inscrito?.id, inscrito?.modalidadAsistencia]);

  // Ya no se fuerza cobro de inscripción: solo cuota semanal / por día / otro.

  const descuentosDisponibles =
    descuentosCatalogo.length > 0 ? descuentosCatalogo : CONCEPTOS_DESCUENTO;

  const firmaDescSimpleCv = `${aplicarDescuentoEnCobro}:${montoDescuentoNum}:${montoAPagar}:${adelantoSemanasCompletas}:${cantidad}:${tarifaRef}`;
  const ultimaFirmaDescSimpleCvRef = useRef('');
  useEffect(() => {
    if (!aplicarDescuentoEnCobro || montoDescuentoNum <= 0 || grupoCobroActivo || cobroMultiple) {
      ultimaFirmaDescSimpleCvRef.current = '';
      return;
    }
    if (firmaDescSimpleCv === ultimaFirmaDescSimpleCvRef.current) return;
    ultimaFirmaDescSimpleCvRef.current = firmaDescSimpleCv;

    // Base del cobro: adelanto N unidades, o pendiente actual, o tarifa.
    // Si el bono supera lo pendiente, se amplía a las cuotas necesarias (anticipo).
    let baseBruto = 0;
    if (adelantoSemanasCompletas && tarifaRef > 0) {
      baseBruto = tarifaRef * Math.max(1, cantidad);
    } else if (montoAPagar > 0) {
      baseBruto = montoAPagar;
    } else if (tarifaRef > 0) {
      baseBruto = tarifaRef;
    }
    if (
      montoDescuentoNum > baseBruto + 0.009 &&
      tarifaRef > 0 &&
      (conceptoApi === 'SEMANAL' || conceptoApi === 'DIARIO')
    ) {
      const unidades = Math.max(1, Math.ceil(montoDescuentoNum / tarifaRef));
      baseBruto = tarifaRef * unidades;
      if (!adelantoSemanasCompletas) {
        setAdelantoSemanasCompletas(true);
        setCantidad(unidades);
      } else if (unidades > cantidad) {
        setCantidad(unidades);
      }
    }
    if (baseBruto <= 0) return;
    setMonto(Math.max(0, Math.round((baseBruto - montoDescuentoNum) * 100) / 100));
  }, [
    firmaDescSimpleCv,
    aplicarDescuentoEnCobro,
    montoDescuentoNum,
    montoAPagar,
    grupoCobroActivo,
    cobroMultiple,
    adelantoSemanasCompletas,
    cantidad,
    tarifaRef,
    conceptoApi,
  ]);

  const refrescarSeleccion = useCallback(
    async (enlaceUni?: {
      notaUnificada: NotaPago;
      idsNotasEmitidas?: string[];
      foliosNotasEmitidas?: string[];
    }) => {
      if (!inscrito || !seleccion) return;
      try {
        const [historial, notas, resInsc, adeudosAct] = await Promise.all([
          ApiService.getPagosCurso(curso.id, { inscripcionId: inscrito.id }),
          ApiService.listNotasPago({
            inscripcionCursoVeranoId: inscrito.id,
            origen: 'CURSO_VERANO',
            tipoComprobante: 'PAGO',
          }).catch(() => []),
          ApiService.getInscripcionesCurso(curso.id, {
            q: `${inscrito.nombre} ${inscrito.apellido}`.trim(),
            incluirInactivos: false,
          }).catch(() => null),
          ApiService.getAdeudosInscripcionCurso(curso.id, inscrito.id, {
            semana: conceptoApi === 'SEMANAL' ? semana : undefined,
            fecha: conceptoApi === 'DIARIO' ? fechaInicio : undefined,
          }).catch(() => null),
        ]);
        let historialEnriquecido = enriquecerPagosCursoConNotas(historial, notas);
        if (enlaceUni) {
          historialEnriquecido = enlazarNotaUnificadaEnHistorial(historialEnriquecido, enlaceUni);
        }
        const inscActualizada =
          resInsc?.inscripciones.find((i) => i.id === inscrito.id) ?? inscrito;
        if (adeudosAct) setAdeudos(enriquecerAdeudos(adeudosAct));
        onSeleccionActualizada?.({
          key: seleccion.key,
          inscripcion: inscActualizada,
          historialPagos: historialEnriquecido,
        });
      } catch {
        /* el historial previo sigue visible */
      }
    },
    [curso.id, inscrito, seleccion, onSeleccionActualizada, conceptoApi, semana, fechaInicio, enriquecerAdeudos]
  );

  const aplicarGrupoDesdeResultado = (
    resultado: Awaited<ReturnType<typeof ApiService.registrarPagoCurso>>
  ) => {
    if (resultado.grupoCobro) {
      setGrupoCobroActivo(
        resultado.grupoCobro.estado === 'ABIERTO' ? resultado.grupoCobro : null
      );
    } else if (resultado.grupoCobroId) {
      void ApiService.getGrupoCobroCurso(curso.id, resultado.grupoCobroId)
        .then((g) => setGrupoCobroActivo(g.estado === 'ABIERTO' ? g : null))
        .catch(() => setGrupoCobroActivo(null));
    } else {
      setGrupoCobroActivo(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!inscrito) {
      showMsg?.('Busca y selecciona un inscrito arriba.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const continuandoGrupo = Boolean(grupoCobroActivo?.id);
      const lineasEfectivas =
        cobroMultiple && !continuandoGrupo
          ? lineasCobro.filter(lineaCobroActiva)
          : null;

        if (lineasEfectivas) {
        if (lineasEfectivas.length === 0) {
          showMsg?.('Agrega al menos un concepto con monto en el cobro múltiple.', 'error');
          return;
        }
        if (!deudaCobroCobrable(deudaActiva) || !deudaSincronizada) {
          showMsg?.('Primero guarda la deuda en sistema.', 'error');
          return;
        }
        const itemsValidos = aplicarDescuentoEnCobro
          ? itemsDescuentoValidos(itemsDescuento)
          : [];
        const descMonto = deudaActiva
          ? 0
          : aplicarDescuentoEnCobro
            ? totalDescuentosCobro(itemsValidos)
            : 0;
        if (aplicarDescuentoEnCobro && (itemsValidos.length === 0 || descMonto <= 0)) {
          showMsg?.('Indica al menos un descuento con monto válido o desactívalo.', 'error');
          return;
        }
        const optsDescLinea = {
          cobroMultiple: true as const,
          fallbackLineaId: lineasEfectivas[0]?.id ?? null,
        };
        const mapaDesc = descuentosPorLineaMap(itemsValidos, lineasEfectivas, optsDescLinea);
        const analisisMulti = analizarLineasCobroMultiple(lineasEfectivas, descMonto, {
          descuentosPorLinea: mapaDesc,
        });
        const resumenEstados = resumenEstadosCobroMultiple(analisisMulti);
        let notasEmitidas: NotaPago[] = [];
        let ultimoResultadoLocal: Awaited<
          ReturnType<typeof ApiService.registrarPagoCurso>
        > | null = null;

        for (let i = 0; i < lineasEfectivas.length; i++) {
          const linea = lineasEfectivas[i];
          const analizada = analisisMulti.find((a) => a.id === linea.id);
          const conceptoLinea = (linea.meta?.conceptoApi ||
            conceptoApi) as ConceptoPagoCursoVerano;
          const descEnLinea = mapaDesc[linea.id] || 0;
          // El API interpreta `monto` como neto cuando hay montoDescuento
          // (bruto = monto + montoDescuento). Enviar el neto evita
          // "El abono excede lo pendiente del cobro".
          const montoEnviar =
            analizada && descEnLinea > 0 ? analizada.montoNeto : linea.monto;
          if (montoEnviar <= 0 && !(descEnLinea > 0)) {
            continue;
          }
          const payload: Parameters<typeof ApiService.registrarPagoCurso>[1] = {
            inscripcionId: inscrito.id,
            concepto: conceptoLinea,
            monto: Math.max(0, montoEnviar),
            metodoPago,
            ...(deudaActiva?.id ? { grupoCobroId: deudaActiva.id } : {}),
          };
          if (conceptoLinea === 'SEMANAL' && (linea.meta?.semana || semana)) {
            payload.semana = String(linea.meta?.semana || semana);
          }
          if (conceptoLinea === 'DIARIO' && (linea.meta?.fecha || fechaInicio)) {
            payload.fechaInicio = String(linea.meta?.fecha || fechaInicio);
          }
          if (!deudaActiva?.id && descEnLinea > 0 && analizada) {
            const itemsLinea = itemsDescuentoEnLinea(
              itemsValidos,
              linea.id,
              lineasEfectivas,
              optsDescLinea
            );
            payload.montoDescuento = descEnLinea;
            payload.tipoDescuentoId = primerTipoDescuentoId(itemsLinea);
            payload.motivoDescuento = motivoDescuentosCombinado(itemsLinea);
            // Si el descuento cubre todo, el API acepta monto 0 solo con descuento.
            if (analizada.montoNeto <= 0) {
              payload.monto = 0;
              payload.soloDescuento = true;
            }
          }
          const resultado = await ApiService.registrarPagoCurso(curso.id, payload);
          ultimoResultadoLocal = resultado;
          if (resultado.notaPago) notasEmitidas.push(resultado.notaPago);
          if (resultado.adeudos) setAdeudos(enriquecerAdeudos(resultado.adeudos));
          aplicarGrupoDesdeResultado(resultado);
        }

        if (ultimoResultadoLocal) {
          setUltimoSoloDescuento(false);
          setUltimoMontoAPagar(null);
          setUltimoResultado(ultimoResultadoLocal.resultado ?? null);
          const notaUnificada = await ApiService.unificarNotasDesdeEmitidas(notasEmitidas, {
            lineas: lineasEfectivas,
            montoDescuento: descMonto,
            descuentosPorLinea: mapaDesc,
            sedeId,
            origen: 'CURSO_VERANO',
            metodoPago,
            fechaPago: getLocalTodayISO(),
            inscripcionCursoVeranoId: inscrito.id,
            grupoCobroId:
              ultimoResultadoLocal?.grupoCobro?.id ||
              ultimoResultadoLocal?.grupoCobroId ||
              undefined,
          });
          const msgEstados =
            resumenEstados.parciales > 0 || resumenEstados.completos > 0
              ? `, ${[
                  resumenEstados.completos > 0
                    ? `${resumenEstados.completos} completo(s)`
                    : null,
                  resumenEstados.parciales > 0
                    ? `${resumenEstados.parciales} parcial(es)`
                    : null,
                ]
                  .filter(Boolean)
                  .join(', ')}`
              : '';
          const lineasConDesc = Object.keys(mapaDesc).filter((id) => (mapaDesc[id] || 0) > 0);
          const lineaDescLabel =
            lineasConDesc.length === 1
              ? lineasEfectivas.find((l) => l.id === lineasConDesc[0])?.concepto
              : lineasConDesc.length > 1
                ? 'varios conceptos'
                : null;
          showMsg?.(
            `Cobro múltiple registrado · ${lineasEfectivas.length} conceptos${
              descMonto > 0
                ? ` · descuento${itemsValidos.length > 1 ? 's' : ''} ${formatMonto(descMonto)}${
                    lineaDescLabel ? ` en «${lineaDescLabel}»` : ''
                  }`
                : ''
            }${msgEstados}. Nota del pago: ${notaUnificada.folio}.`,
            'success'
          );
          setCobroMultiple(false);
          setLineasCobro([]);
          setAplicarDescuentoEnCobro(false);
          setItemsDescuento([]);
          await refrescarSeleccion({
            notaUnificada,
            idsNotasEmitidas: notasEmitidas.map((n) => n.id),
            foliosNotasEmitidas: notasEmitidas.map((n) => n.folio),
          });
          setHistorialAbierto(true);
          onRegistrado?.();
        }
        return;
      }

      if (
        !continuandoGrupo &&
        !cobroMultiple &&
        montoNum > 0.009 &&
        !deudaCobroCobrable(deudaActiva) ||
        !deudaSincronizada
      ) {
        showMsg?.('Primero guarda la deuda en sistema.', 'error');
        setSubmitting(false);
        return;
      }

      const payload: Parameters<typeof ApiService.registrarPagoCurso>[1] = {
        inscripcionId: inscrito.id,
        concepto: continuandoGrupo
          ? String(grupoCobroActivo?.concepto || conceptoApi)
          : conceptoApi,
        metodoPago,
      };

      if (continuandoGrupo && grupoCobroActivo) {
        payload.grupoCobroId = grupoCobroActivo.id;
      } else if (deudaActiva?.id) {
        payload.grupoCobroId = deudaActiva.id;
      }

      const itemsValidosSimple =
        !continuandoGrupo && !deudaActiva && aplicarDescuentoEnCobro
          ? itemsDescuentoValidos(itemsDescuento)
          : [];
      const descMontoSimple = totalDescuentosCobro(itemsValidosSimple);
      if (
        !continuandoGrupo &&
        aplicarDescuentoEnCobro &&
        (itemsValidosSimple.length === 0 || descMontoSimple <= 0)
      ) {
        showMsg?.('Indica al menos un descuento con monto válido o desactívalo.', 'error');
        return;
      }
      if (descMontoSimple > 0) {
        payload.montoDescuento = descMontoSimple;
        payload.tipoDescuentoId = primerTipoDescuentoId(itemsValidosSimple);
        payload.motivoDescuento = motivoDescuentosCombinado(itemsValidosSimple);
      }

      const usarCantidad =
        !continuandoGrupo && adelantoSemanasCompletas && permiteAdelantado;

      if (usarCantidad) {
        payload.cantidad = Math.max(1, cantidad);
        if (conceptoApi === 'SEMANAL') payload.semana = semana;
        if (conceptoApi === 'DIARIO') payload.fechaInicio = fechaInicio;
        // Con descuento el API espera `monto` = neto (efectivo a cobrar).
        // Sin descuento se omite monto: el backend calcula tarifa × cantidad.
        if (descMontoSimple > 0) {
          const brutoAdelanto = tarifaRef * Math.max(1, cantidad);
          const neto = Math.max(
            0,
            Math.round((brutoAdelanto - descMontoSimple) * 100) / 100
          );
          if (neto <= 0) {
            payload.monto = 0;
            payload.soloDescuento = true;
          } else {
            payload.monto = neto;
          }
        }
      } else {
        const m = montoNum;
        if (m <= 0 && descMontoSimple <= 0) {
          showMsg?.('Indica un monto válido.', 'error');
          return;
        }
        if (m <= 0 && descMontoSimple > 0) {
          payload.monto = 0;
          payload.soloDescuento = true;
        } else {
          payload.monto = m;
        }
        if (!continuandoGrupo) {
          if (conceptoApi === 'SEMANAL') payload.semana = semana;
          if (conceptoApi === 'DIARIO') payload.fechaInicio = fechaInicio;
        }
        // El monto (o monto+descuento) determina cuántas semanas/días cubre.
        if (
          !continuandoGrupo &&
          tarifaRef > 0 &&
          (conceptoApi === 'SEMANAL' || conceptoApi === 'DIARIO')
        ) {
          const bruto = Math.max(m, 0) + descMontoSimple;
          if (bruto > 0) {
            payload.cantidad = Math.max(1, cantidadDesdeMonto(bruto, tarifaRef));
          }
        }
      }

      const resultado = await ApiService.registrarPagoCurso(curso.id, payload);
      const adeudosEnc = enriquecerAdeudos(resultado.adeudos);
      setAdeudos(adeudosEnc);
      setUltimoSoloDescuento(false);
      setUltimoMontoAPagar(null);
      setUltimoResultado(null);

      const montoLinea =
        resultado.notaPago?.montoNeto ||
        resultado.notaPago?.esteAbono ||
        payload.monto ||
        montoNum ||
        0;
      const lineasNota: LineaCobroMultiple[] = [
        {
          id: 'unica',
          concepto: resultado.notaPago?.concepto || conceptoTexto,
          monto: montoLinea,
          meta: {
            conceptoApi,
            presetId,
            clave,
            semana: conceptoApi === 'SEMANAL' ? semana : null,
            fecha: conceptoApi === 'DIARIO' ? fechaInicio : null,
            montoEsperado: montoAPagar > 0 ? montoAPagar : undefined,
          },
        },
      ];
      const descEnPago = descMontoSimple;
      const notasEmitidas = resultado.notaPago ? [resultado.notaPago] : [];
      const notaUnificada = await ApiService.unificarNotasDesdeEmitidas(notasEmitidas, {
        lineas: lineasNota,
        montoDescuento: descEnPago,
        descuentosPorLinea:
          descEnPago > 0
            ? descuentosPorLineaMap(itemsValidosSimple, lineasNota, {
                cobroMultiple: false,
                fallbackLineaId: 'unica',
              })
            : undefined,
        sedeId,
        origen: 'CURSO_VERANO',
        metodoPago,
        fechaPago: resultado.notaPago?.fechaPago || getLocalTodayISO(),
        inscripcionCursoVeranoId: inscrito.id,
        grupoCobroId: resultado.grupoCobro?.id || resultado.grupoCobroId || undefined,
      });

      aplicarGrupoDesdeResultado(resultado);
      const netoPendiente = montoAPagarConceptoCursoVerano(adeudosEnc, conceptoApi);
      const pendienteLabel =
        resultado.grupoCobro && resultado.grupoCobro.estado === 'ABIERTO'
          ? `Pendiente del grupo: ${formatMonto(resultado.grupoCobro.pendiente)}.`
          : netoPendiente > 0
            ? `A pagar: ${formatMonto(netoPendiente)}.`
            : ' Cuota cubierta.';
      showMsg?.(
        mensajeResultadoPagoCurso(resultado, {
          prefijo: continuandoGrupo
            ? `Abono registrado (${grupoCobroActivo?.folio || 'grupo'}).`
            : `Pago registrado (${clave} · ${conceptoTexto}).`,
          pendienteLabel,
        }) + (notaUnificada?.folio ? ` Nota: ${notaUnificada.folio}.` : ''),
        'success'
      );
      if (aplicarDescuentoEnCobro) {
        setAplicarDescuentoEnCobro(false);
        setItemsDescuento([]);
      }
      await refrescarSeleccion({
        notaUnificada,
        idsNotasEmitidas: notasEmitidas.map((n) => n.id),
        foliosNotasEmitidas: notasEmitidas.map((n) => n.folio),
      });
      setHistorialAbierto(true);
      onRegistrado?.();
    } catch (err) {
      setPagoError(mensajeErrorPago(err, 'No se pudo registrar.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (!inscrito && !permitirFormularioSinInscrito) {
    return (
      <div className="py-12 text-center rounded-xl border border-dashed border-gray-200 bg-gray-50/50">
        <p className="text-sm text-gray-500">
          Busca un participante arriba para ver su saldo y registrar cobros.
        </p>
      </div>
    );
  }

  const historialFilas = seleccion
    ? filasHistorialPagosCursoVerano(seleccion.historialPagos, {
        precioSemanal: curso.precioSemanal,
        precioDiario: curso.precioDiario,
      })
    : [];

  const handleSolicitarCancelarPago = (fila: FilaHistorialPago) => {
    setCancelarTarget({
      pagoId: fila.pagoIds?.[0] ?? fila.id,
      pagoIds: fila.pagoIds,
      tipo: 'CURSO_VERANO',
      monto: fila.monto,
      fecha: fila.fecha,
      concepto: fila.concepto,
    });
  };

  const handlePagoCancelado = async (mensaje?: string) => {
    setCancelarTarget(null);
    showMsg?.(mensaje || 'Pago cancelado correctamente.', 'success');
    await refrescarSeleccion();
  };

  const bloqueDeuda =
    inscrito && mostrarDeuda ? (
      <div className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5 space-y-3 w-full">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-bold text-gray-800 flex items-center gap-2">
            <Wallet className="w-4 h-4 text-amber-600" />             Lo que ha pagado y lo que debe
          </p>
          {puedeGestionarKit ? (
            <label className="inline-flex items-center gap-2 cursor-pointer text-sm font-medium text-gray-600">
              <input
                type="checkbox"
                checked={inscrito.kitBienvenidaEntregado}
                disabled={actualizandoKit}
                onChange={(e) => void cambiarKit(e.target.checked)}
                className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer disabled:opacity-50 w-4 h-4"
              />
              <Gift className="w-4 h-4" />
              Kit de bienvenida entregado
            </label>
          ) : (
            <span
              className={`text-sm font-bold rounded-full px-3 py-1 inline-flex items-center gap-1.5 ${
                inscrito.kitBienvenidaEntregado
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-orange-50 text-orange-700'
              }`}
            >
              <Gift className="w-4 h-4" />
              Kit {inscrito.kitBienvenidaLabel.toLowerCase()}
            </span>
          )}
        </div>
        {loadingAdeudos ? (
          <p className="text-sm text-gray-400 flex items-center gap-2 py-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Cargando saldo…
          </p>
        ) : adeudos ? (
          <AdeudosCursoVeranoResumen adeudos={adeudos} esDiario={esDiario} />
        ) : (
          <p className="text-sm text-gray-400">No hay información de saldo disponible.</p>
        )}
      </div>
    ) : null;

  const bloqueFormulario = !mostrarFormulario ? null : puedeRegistrar ? (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5 space-y-4 w-full"
      noValidate
    >
      {!inscrito && (
        <div className="rounded-xl bg-blue-50 border border-blue-100 px-4 py-3 text-sm text-blue-900">
          <strong>Paso 1:</strong> busca y selecciona un participante arriba. Después podrás guardar el
          cobro con el botón de abajo.
        </div>
      )}
      <p className="text-sm font-bold text-gray-800">
        {grupoCobroActivo ? 'Registrar abono' : 'Registrar cobro'}
      </p>
      {grupoCobroActivo?.estado === 'ABIERTO' ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-950 space-y-1">
          <p className="font-bold">
            Continuando grupo {grupoCobroActivo.folio || grupoCobroActivo.id}
          </p>
          <p className="text-xs text-amber-800">
            Pendiente del cobro: <strong>{formatMonto(grupoCobroActivo.pendiente)}</strong>
            {grupoCobroActivo.montoDescuento > 0
              ? ` · descuento ${formatMonto(grupoCobroActivo.montoDescuento)}`
              : ''}
            . El siguiente abono se ligará a este grupo.
          </p>
          <button
            type="button"
            onClick={() => setGrupoCobroActivo(null)}
            className="text-[11px] font-bold text-amber-700 underline cursor-pointer"
          >
            Cancelar y registrar cobro nuevo
          </button>
        </div>
      ) : null}

            {!grupoCobroActivo && (
              <label className="flex items-center gap-2 text-xs text-amber-900 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={cobroMultiple}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setCobroMultiple(on);
                    if (on && lineasCobro.length === 0 && conceptoTexto && Number(monto) > 0) {
                      const id = `linea-${Date.now()}`;
                      setLineasCobro([
                        {
                          id,
                          concepto: conceptoTexto,
                          monto: Number(monto) || 0,
                          meta: {
                            conceptoApi,
                            presetId,
                            clave,
                            semana: conceptoApi === 'SEMANAL' ? semana : null,
                            fecha: conceptoApi === 'DIARIO' ? fechaInicio : null,
                            montoEsperado: montoAPagar > 0 ? montoAPagar : Number(monto) || undefined,
                          },
                        },
                      ]);
                      if (aplicarDescuentoEnCobro) {
                        setItemsDescuento((prev) =>
                          prev.map((d) => ({ ...d, lineaId: d.lineaId || id }))
                        );
                      }
                    }
                    if (!on) {
                      setLineasCobro([]);
                      setItemsDescuento((prev) => prev.map((d) => ({ ...d, lineaId: null })));
                    }
                  }}
                  className="rounded border-amber-300"
                />
                Cobro múltiple (varios conceptos del mismo inscrito)
              </label>
            )}

            {grupoCobroActivo ? (
              <>
                <label className="block text-[9px] font-bold text-gray-400 uppercase">
                  Monto del abono
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={monto}
                    onChange={(e) => setMonto(e.target.value === '' ? '' : Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 border rounded-lg text-xs font-bold block"
                    placeholder={`Pendiente ${formatMonto(grupoCobroActivo.pendiente)}`}
                  />
                </label>
                <div>
                  <span className="text-[9px] font-bold text-gray-400 uppercase block mb-1">
                    Método de pago
                  </span>
                  <div className="flex gap-2">
                    {METODOS_PAGO.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMetodoPago(m.id)}
                        className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold cursor-pointer flex items-center justify-center gap-1 ${
                          metodoPago === m.id ? 'bg-amber-500 text-white' : 'bg-gray-100 text-gray-500'
                        }`}
                      >
                        <CreditCard className="w-3 h-3" />
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting || !inscrito}
                  className="w-full py-3.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-bold text-base flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Save className="w-5 h-5" />
                  {submitting
                    ? 'Guardando…'
                    : `Registrar abono · ${grupoCobroActivo.folio || 'grupo'}`}
                </button>
              </>
            ) : (
              <CobroDeudaAcordeon
                activo={Boolean(inscrito)}
                payload={payloadDeudaCv}
                deuda={deudaActiva}
                deudaSincronizada={deudaSincronizada}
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
                    {cobroMultiple ? (
                      <CobroMultipleLineas
                        lineas={lineasCobro}
                        onChange={setLineasCobro}
                        sugerencias={sugerenciasCobroMultiple}
                        disabled={submitting}
                        tone="amber"
                        titulo="Conceptos de la deuda"
                        montoInicialAlAgregar="referencia"
                      />
                    ) : (
                      <>
                        <div className="space-y-1.5">
                          <p className="text-[9px] font-black uppercase text-gray-400 tracking-wider">
                            Tipo de cobro
                          </p>
                          <SelectorConceptosPorClasificacion
                            valorId={presetId}
                            onElegir={(id) => {
                              const preset = conceptosPagoVisibles.find((p) => p.id === id);
                              if (preset) aplicarPresetPago(preset);
                            }}
                            opciones={conceptosPagoVisibles.map((p) => {
                              const tarifaPreset = tarifaReferenciaCursoVerano(
                                p.conceptoApi,
                                curso,
                                inscrito?.precioReferencia
                              );
                              const sugerido =
                                calcularMontoSugerido(p, tarifaPreset) ??
                                tarifaPreset ??
                                p.montoSugerido;
                              return {
                                id: p.id,
                                label: p.label,
                                clasificacion: p.clasificacionNombre || 'Cursos',
                                detalle:
                                  sugerido != null && sugerido > 0
                                    ? formatMonto(sugerido)
                                    : undefined,
                              };
                            })}
                          />
                        </div>
                        {(conceptoApi === 'INSCRIPCION' ||
                          conceptoApi === 'SEMANAL' ||
                          conceptoApi === 'DIARIO') &&
                        brutoDeudaCv > 0 ? (
                          <div className="rounded-xl bg-amber-50/80 border border-amber-100 p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-[9px] font-black uppercase text-amber-800 tracking-wider">
                                Referencia de la deuda
                              </p>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-200 text-amber-950">
                                {etiquetaTipoCobroCursoVerano(tipoCobroInferido, esDiario)}
                              </span>
                            </div>
                            {montoAPagar > 0 ? (
                              <p className="text-[10px] text-gray-600">
                                Pendiente: <strong>{formatMonto(montoAPagar)}</strong>
                                {descuentosPeriodo > 0 && (
                                  <span className="text-gray-500">
                                    {' '}
                                    · bruto {formatMonto(pendienteBruto)} − desc.{' '}
                                    {formatMonto(descuentosPeriodo)}
                                  </span>
                                )}
                              </p>
                            ) : alCorrienteConcepto && tarifaRef > 0 ? (
                              <p className="text-[10px] text-gray-600">
                                Al corriente · tarifa {formatMonto(tarifaRef)}
                              </p>
                            ) : null}
                            <div className="rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-2.5 space-y-0.5">
                              <p className="text-[10px] font-black uppercase tracking-wider text-amber-900">
                                Referencia a cobrar
                              </p>
                              <p className="text-sm font-black text-amber-950">
                                {formatMonto(netoDeudaCv)}
                              </p>
                              <p className="text-[10px] text-amber-800">
                                Bruto concepto {formatMonto(brutoDeudaCv)}
                                {montoDescuentoNum > 0
                                  ? ` · desc. −${formatMonto(montoDescuentoNum)}`
                                  : ''}
                                {' · '}
                                se registrará al guardar la deuda
                              </p>
                            </div>
                          </div>
                        ) : null}
                        {permiteAdelantado && (
                          <>
                            <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={adelantoSemanasCompletas}
                                onChange={(e) => setAdelantoSemanasCompletas(e.target.checked)}
                                className="rounded border-gray-300"
                              />
                              {alCorrienteConcepto
                                ? `Adelantar ${esDiario ? 'días' : 'semanas'} completas`
                                : `Pagar / adelantar ${esDiario ? 'días' : 'semanas'} completas`}
                            </label>
                            {adelantoSemanasCompletas && (
                              <label className="block text-[9px] font-bold text-gray-400 uppercase">
                                Cantidad ({esDiario ? 'días' : 'semanas'})
                                <input
                                  type="number"
                                  min={1}
                                  step={1}
                                  value={cantidad}
                                  onChange={(e) => {
                                    const n = Math.max(1, Number(e.target.value) || 1);
                                    setCantidad(n);
                                    if (conceptoApi === 'DIARIO') {
                                      setFechaFin(sumarDiasISO(fechaInicio, n - 1));
                                    }
                                  }}
                                  className="mt-1 w-full px-3 py-2 border rounded-lg text-xs font-bold block"
                                />
                              </label>
                            )}
                          </>
                        )}
                        {conceptoApi === 'SEMANAL' && (
                          <label className="block text-[9px] font-bold text-gray-400 uppercase">
                            Semana a pagar
                            <select
                              value={
                                semanasOpciones.some((o) => o.value === semana)
                                  ? semana
                                  : semanasOpciones[0]?.value || semana
                              }
                              onChange={(e) => e.target.value && setSemana(e.target.value)}
                              className="mt-1 w-full px-3 py-2 border rounded-lg text-xs block font-semibold"
                            >
                              {semanasOpciones.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        {conceptoApi === 'DIARIO' && (
                          <div className="grid grid-cols-2 gap-3">
                            <label className="text-[9px] font-bold text-gray-400 uppercase">
                              Del día
                              <input
                                type="date"
                                value={fechaInicio}
                                onChange={(e) => e.target.value && setFechaInicio(e.target.value)}
                                className="mt-1 w-full px-3 py-2 border rounded-lg text-xs block"
                              />
                            </label>
                            <label className="text-[9px] font-bold text-gray-400 uppercase">
                              Al día
                              <input
                                type="date"
                                value={fechaFin}
                                min={fechaInicio}
                                onChange={(e) => e.target.value && setFechaFin(e.target.value)}
                                className="mt-1 w-full px-3 py-2 border rounded-lg text-xs block"
                              />
                            </label>
                          </div>
                        )}
                      </>
                    )}

                    <DescuentosCobroEditor
                      activo={aplicarDescuentoEnCobro}
                      onActivoChange={(checked) => {
                        setAplicarDescuentoEnCobro(checked);
                        if (!checked && !cobroMultiple && netoDeudaCv > 0) setMonto(netoDeudaCv);
                      }}
                      items={itemsDescuento}
                      onChange={setItemsDescuento}
                      descuentosDisponibles={descuentosDisponibles}
                      tarifaRef={tarifaRef || curso.precioSemanal}
                      disabled={submitting}
                      lineasCobro={lineasCobro}
                      cobroMultiple={cobroMultiple}
                      baseLabel={
                        cobroMultiple
                          ? 'Conceptos (predefinido)'
                          : adelantoSemanasCompletas && tarifaRef > 0
                            ? `Adelanto (${cantidad} ${esDiario ? 'días' : 'semanas'})`
                            : 'Bruto del concepto'
                      }
                      baseMonto={
                        cobroMultiple
                          ? totalBrutoLineasCobro(lineasCobro)
                          : adelantoSemanasCompletas && tarifaRef > 0
                            ? tarifaRef * Math.max(1, cantidad)
                            : brutoDeudaCv
                      }
                    />
                  </>
                }
                pasoPago={
                  <>
                    {cobroMultiple ? (
                      <CobroMultipleLineas
                        lineas={lineasCobro}
                        onChange={setLineasCobro}
                        sugerencias={sugerenciasCobroMultiple}
                        disabled={submitting}
                        tone="amber"
                        titulo="Montos a cobrar"
                      />
                    ) : (
                      <>
                        <label className="block text-[9px] font-bold text-gray-400 uppercase">
                          Monto a cobrar
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            title="Valor a pagar. Puede ser más o menos que la deuda registrada."
                            value={monto}
                            onChange={(e) =>
                              setMonto(e.target.value === '' ? '' : Number(e.target.value))
                            }
                            className="mt-1 w-full px-3 py-2 border rounded-lg text-xs font-bold block"
                            placeholder={
                              deudaActiva
                                ? `Pendiente ${formatMonto(deudaActiva.pendiente)}`
                                : netoDeudaCv > 0
                                  ? `Referencia ${formatMonto(netoDeudaCv)}`
                                  : undefined
                            }
                          />
                        </label>
                        {previewPeriodoCobro &&
                          (conceptoApi === 'SEMANAL' || conceptoApi === 'DIARIO') && (
                            <div className="rounded-lg bg-amber-50 border border-amber-100 px-3 py-2">
                              <p className="text-xs font-bold text-amber-950">
                                {previewPeriodoCobro.etiqueta}
                              </p>
                            </div>
                          )}
                      </>
                    )}

                    <div>
                      <span className="text-[9px] font-bold text-gray-400 uppercase block mb-1">
                        Método de pago
                      </span>
                      <div className="flex gap-2">
                        {METODOS_PAGO.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setMetodoPago(m.id)}
                            className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold cursor-pointer flex items-center justify-center gap-1 ${
                              metodoPago === m.id ? 'bg-amber-500 text-white' : 'bg-gray-100 text-gray-500'
                            }`}
                          >
                            <CreditCard className="w-3 h-3" />
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={
                        submitting ||
                        !inscrito ||
                        !deudaCobroCobrable(deudaActiva) ||
                        !deudaSincronizada ||
                        (cobroMultiple
                          ? lineasCobro.every((l) => !lineaCobroActiva(l)) ||
                            totalLineasCobro(lineasCobro) <= 0.009
                          : montoNum <= 0.009)
                      }
                      className="w-full py-3.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-bold text-base flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Save className="w-5 h-5" />
                      {submitting
                        ? 'Guardando…'
                        : cobroMultiple
                          ? `Registrar cobro múltiple · ${formatMonto(
                              Math.max(0, totalACobrarMultiple)
                            )}`
                          : aplicarDescuentoEnCobro && montoDescuentoNum > 0
                            ? 'Registrar cobro con descuento'
                            : `Guardar cobro · ${etiquetaTipoCobroCursoVerano(tipoCobroInferido, esDiario)}`}
                    </button>
                  </>
                }
              />
            )}
      </form>
  ) : (
    <p className="text-sm text-gray-500 bg-gray-50 border border-gray-100 rounded-xl px-4 py-3 w-full">
      Solo puedes consultar: no tienes permiso para registrar cobros.
    </p>
  );

  const bloqueHistorial =
    mostrarHistorial && historialFilas.length > 0 ? (
      <div className="rounded-xl border border-gray-200 overflow-hidden w-full">
        <button
          type="button"
          onClick={() => setHistorialAbierto((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-3.5 bg-gray-50 hover:bg-gray-100 text-left cursor-pointer"
        >
          <span className="text-sm font-bold text-gray-800">
            Historial de pagos ({historialFilas.length} movimiento
            {historialFilas.length !== 1 ? 's' : ''})
          </span>
          {historialAbierto ? (
            <ChevronUp className="w-5 h-5 text-gray-400" />
          ) : (
            <ChevronDown className="w-5 h-5 text-gray-400" />
          )}
        </button>
        {historialAbierto && (
          <div className="px-2 pb-2 border-t border-gray-100">
            <HistorialPagosTabla
              titulo=""
              compacto
              mensajeVacio="Sin movimientos."
              filas={historialFilas}
              maxHeightClass="max-h-72"
              puedeCancelarPagos={puedeCancelar}
              onCancelarPago={handleSolicitarCancelarPago}
            />
          </div>
        )}
      </div>
    ) : null;

  return (
    <div className="space-y-4 w-full">
      {formularioPrimero ? (
        <>
          {bloqueFormulario}
          {bloqueDeuda}
        </>
      ) : (
        <>
          {bloqueDeuda}
          {bloqueFormulario}
        </>
      )}

      {ultimoSoloDescuento && ultimoResultado && ultimoResultado.descuentoAplicado > 0 ? (
        <div className="rounded-xl border border-violet-200 bg-violet-50/90 p-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-black text-violet-900">Descuento aplicado</p>
            <p className="text-sm text-violet-950 mt-1">
              − <span className="font-bold">{formatMonto(ultimoResultado.descuentoAplicado)}</span>
              {ultimoMontoAPagar != null && (
                <>
                  {' '}
                  → nuevo monto a pagar{' '}
                  <span className="text-lg font-black">{formatMonto(ultimoMontoAPagar)}</span>
                </>
              )}
            </p>
            <p className="text-xs text-violet-600 mt-1">
              Sin cobro ni nota de pago. El descuento se refleja en el saldo.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setUltimoResultado(null);
              setUltimoSoloDescuento(false);
              setUltimoMontoAPagar(null);
            }}
            className="text-violet-600 hover:bg-violet-100 p-1 rounded-lg cursor-pointer shrink-0"
            aria-label="Cerrar"
          >
            ×
          </button>
        </div>
      ) : null}

      {grupoCobroActivo?.estado === 'ABIERTO' ? (
        <GrupoCobroBanner
          grupo={grupoCobroActivo}
          onCerrar={() => setGrupoCobroActivo(null)}
          onContinuarAbono={() => {
            setMonto(
              grupoCobroActivo.pendiente > 0 ? grupoCobroActivo.pendiente : ''
            );
          }}
        />
      ) : null}

      {mostrarBuscarNotaFolio ? (
        <BuscarNotaPagoPorFolio sedeId={sedeId} origen="CURSO_VERANO" />
      ) : null}

      {bloqueHistorial}

      <CancelarPagoModal
        target={cancelarTarget}
        onClose={() => setCancelarTarget(null)}
        onCancelado={(msg) => void handlePagoCancelado(msg)}
        onError={(msg) => showMsg?.(msg, 'error')}
      />

      <ErrorAlertModal
        message={pagoError}
        suggestedMonto={
          grupoCobroActivo && grupoCobroActivo.pendiente > 0
            ? grupoCobroActivo.pendiente
            : aplicarDescuentoEnCobro && pagoFinalEstimado > 0
              ? pagoFinalEstimado
              : montoAPagar > 0
                ? montoAPagar
                : null
        }
        onUsarSugerido={(m) => setMonto(m)}
        onClose={() => setPagoError(null)}
      />
    </div>
  );
}
