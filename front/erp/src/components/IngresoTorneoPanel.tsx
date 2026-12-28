/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Otros ingresos de torneo (distintos a la cuota). Flujo en stepper:
 * 1) Equipo opcional → 2) Cobro → 3) Comprobante / otro pago.
 * POST /torneos/ingresos (libre) o /torneos/equipos/{equipoId}/ingresos
 */

import { useState, useEffect, useCallback, useRef, useMemo, type FormEvent } from 'react';
import { MetodoPago, TorneoBusquedaResultado } from '../types';
import { ApiService } from '../api';
import type { IngresoTorneoHistorial } from '../api/torneosIngresosMappers';
import type { NotaPago } from '../api/notasPagoMappers';
import HistorialPagosTabla, { type FilaHistorialPago } from './HistorialPagosTabla';
import BuscadorTorneos from './BuscadorTorneos';
import CobroMultipleLineas, { type SugerenciaLineaCobro } from './CobroMultipleLineas';
import SelectorConceptosPorClasificacion from './SelectorConceptosPorClasificacion';
import NotaPagoBanner from './NotaPagoBanner';
import NotasPagoInscritoPanel from './NotasPagoInscritoPanel';
import PasoPostCobroAcciones from './PasoPostCobroAcciones';
import StepperPagos, { type PasoStepperPagos } from './StepperPagos';
import CancelarPagoModal, { type CancelarPagoTarget } from './CancelarPagoModal';
import { formatMonto, getLocalTodayISO, METODOS_PAGO } from '../constants/pagos';
import {
  useClavesIngresoModulo,
  useMontosClaveIngresoSede,
} from '../hooks/useConceptosIngresoModulo';
import {
  totalLineasCobro,
  type LineaCobroMultiple,
} from '../utils/cobroMultiple';
import { abrirComprobanteNotaPago } from '../utils/notaPagoPdf';
import { imprimirEstadoCuentaOtrosIngresosTorneo } from '../utils/imprimirEstadoCuenta';
import {
  Calendar,
  DollarSign,
  Save,
  Loader2,
  Tag,
  PlusCircle,
  CreditCard,
  Hash,
  X,
  Trophy,
  ArrowRight,
  Building2,
  Printer,
  Wallet,
} from 'lucide-react';

interface EquipoSeleccionadoIngreso {
  equipoId: string;
  etiqueta: string;
  nombreEquipo?: string;
  nombreTorneo?: string;
  nombreRepresentante?: string;
}

interface IngresoTorneoPanelProps {
  showMsg?: (text: string, type: 'success' | 'error') => void;
  /** Si venís del cobro, reutiliza el mismo equipo. */
  equipoPreseleccionado?: EquipoSeleccionadoIngreso | null;
  /** Filtra el buscador y permite ingresos sin equipo. */
  sedeId?: string;
  sedeNombre?: string;
  /** Permite cancelar ingresos del historial (pagos.cancelar). */
  puedeCancelar?: boolean;
  onRegistrado?: () => void;
  onCancelado?: () => void;
}

/** Claves que NO son ingresos de equipo (mensualidad/egresos arbitrales). */
const CLAVES_EXCLUIDAS = new Set(['ACA', 'ARB', 'ANT', 'REN']);

const PASOS_OTROS_INGRESOS = [
  { id: 1 as const, titulo: 'Equipo', descripcion: 'Opcional o solo sede' },
  { id: 2 as const, titulo: 'Cobro', descripcion: 'Concepto y monto' },
  { id: 3 as const, titulo: 'Listo', descripcion: 'Comprobante e historial' },
];

export default function IngresoTorneoPanel({
  showMsg,
  equipoPreseleccionado,
  sedeId,
  sedeNombre,
  puedeCancelar = false,
  onRegistrado,
  onCancelado,
}: IngresoTorneoPanelProps) {
  useMontosClaveIngresoSede(sedeId);
  const clavesPrecarga = useClavesIngresoModulo(CLAVES_EXCLUIDAS, { modulo: 'TORNEO' });
  const [paso, setPaso] = useState<PasoStepperPagos>(1);
  const [equipo, setEquipo] = useState<EquipoSeleccionadoIngreso | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [clave, setClave] = useState('');
  const [monto, setMonto] = useState<number>(0);
  const [fecha, setFecha] = useState(getLocalTodayISO());
  const [concepto, setConcepto] = useState('');
  const [nombre, setNombre] = useState('');
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('EFECTIVO');
  const [cobroMultiple, setCobroMultiple] = useState(false);
  const [lineasCobro, setLineasCobro] = useState<LineaCobroMultiple[]>([]);
  const [ultimaNota, setUltimaNota] = useState<NotaPago | null>(null);

  const [historial, setHistorial] = useState<IngresoTorneoHistorial[]>([]);
  const [loadingHist, setLoadingHist] = useState(false);
  const [notasRefreshKey, setNotasRefreshKey] = useState(0);
  const [cancelarTarget, setCancelarTarget] = useState<CancelarPagoTarget | null>(null);

  const sugerenciasCobroMultiple = useMemo((): SugerenciaLineaCobro[] => {
    return clavesPrecarga.map((c) => ({
      id: `clave-${c.clave}`,
      label: c.label,
      monto: c.montoSugerido ?? 0,
      clasificacion: c.clasificacionNombre,
      meta: {
        clave: c.clave,
        presetId: c.id,
        montoEsperado: c.montoSugerido,
      },
    }));
  }, [clavesPrecarga]);

  useEffect(() => {
    if (!clavesPrecarga.length) return;
    setClave((prev) => prev || clavesPrecarga[0].clave);
    setConcepto((prev) => prev || clavesPrecarga[0].label);
    setMonto((prev) => (prev > 0 ? prev : clavesPrecarga[0].montoSugerido ?? 0));
  }, [clavesPrecarga]);

  useEffect(() => {
    if (!equipoPreseleccionado?.equipoId) return;
    setEquipo((prev) => {
      if (prev?.equipoId === equipoPreseleccionado.equipoId) return prev;
      if (prev) return prev;
      return equipoPreseleccionado;
    });
    setPaso((p) => (p === 1 ? 2 : p));
  }, [equipoPreseleccionado]);

  const sedePrevRef = useRef(sedeId);
  useEffect(() => {
    if (sedePrevRef.current === sedeId) return;
    sedePrevRef.current = sedeId;
    setEquipo(null);
    setPaso(1);
    setUltimaNota(null);
  }, [sedeId]);

  useEffect(() => {
    if (equipo?.nombreRepresentante) {
      setNombre((prev) => prev || equipo.nombreRepresentante || '');
    }
  }, [equipo]);

  const equipoId = equipo?.equipoId ?? '';

  const cargarHistorial = useCallback(async () => {
    if (!equipoId && !sedeId) {
      setHistorial([]);
      return;
    }
    setLoadingHist(true);
    try {
      const res = await ApiService.getIngresosTorneo(
        equipoId ? { equipoId } : { sedeId: sedeId! }
      );
      setHistorial(res.ingresos);
    } catch {
      setHistorial([]);
    } finally {
      setLoadingHist(false);
    }
  }, [equipoId, sedeId]);

  useEffect(() => {
    void cargarHistorial();
  }, [cargarHistorial]);

  const aplicarClave = useCallback((claveItem: (typeof clavesPrecarga)[number]) => {
    setClave(claveItem.clave);
    setConcepto(claveItem.label);
    if (claveItem.montoSugerido && claveItem.montoSugerido > 0) {
      setMonto(claveItem.montoSugerido);
    }
  }, []);

  const irACobro = () => {
    if (!sedeId && !equipoId) {
      showMsg?.('Selecciona una sede operativa para continuar.', 'error');
      return;
    }
    setPaso(2);
  };

  const seleccionarEquipo = (resultado: TorneoBusquedaResultado) => {
    setEquipo({
      equipoId: resultado.equipoId,
      etiqueta: resultado.etiqueta,
      nombreEquipo: resultado.nombreEquipo,
      nombreTorneo: resultado.nombreTorneo,
      nombreRepresentante: resultado.nombreRepresentante,
    });
    if (resultado.nombreRepresentante) {
      setNombre(resultado.nombreRepresentante);
    }
    setPaso(2);
  };

  const resetFormularioCobro = () => {
    setMonto(0);
    setConcepto(clavesPrecarga[0]?.label || '');
    setClave(clavesPrecarga[0]?.clave || '');
    setCobroMultiple(false);
    setLineasCobro([]);
    setFecha(getLocalTodayISO());
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!equipoId && !sedeId) {
      showMsg?.('Selecciona una sede o un equipo para registrar el ingreso.', 'error');
      return;
    }

    const lineasEfectivas: LineaCobroMultiple[] = cobroMultiple
      ? lineasCobro.filter((l) => l.monto > 0 && l.concepto.trim())
      : [
          {
            id: 'unica',
            concepto: concepto.trim() || 'Ingreso torneo',
            monto,
            meta: {
              clave: clave || undefined,
              montoEsperado: monto > 0 ? monto : undefined,
            },
          },
        ];

    if (lineasEfectivas.length === 0 || totalLineasCobro(lineasEfectivas) <= 0) {
      showMsg?.(
        cobroMultiple
          ? 'Agrega al menos un concepto con monto en el cobro múltiple.'
          : 'Indica un monto válido.',
        'error'
      );
      return;
    }
    if (!cobroMultiple && !clave) {
      showMsg?.('Selecciona una clave de ingreso.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const notasEmitidas: NotaPago[] = [];
      for (const linea of lineasEfectivas) {
        const claveLinea = String(linea.meta?.clave || clave || '').trim().toUpperCase();
        if (!claveLinea) {
          showMsg?.(`La línea «${linea.concepto}» no tiene clave de ingreso.`, 'error');
          setSubmitting(false);
          return;
        }
        const { notaPago } = await ApiService.registrarIngresoTorneo({
          monto: linea.monto,
          fecha,
          clave: claveLinea,
          concepto: linea.concepto.trim() || undefined,
          nombre: nombre.trim() || undefined,
          metodoPago,
          ...(equipoId ? { equipoId } : { sedeId: sedeId! }),
        });
        if (notaPago) notasEmitidas.push(notaPago);
      }

      const notaUnificada = await ApiService.unificarNotasDesdeEmitidas(notasEmitidas, {
        lineas: lineasEfectivas,
        sedeId: sedeId || '',
        origen: 'TORNEO',
        metodoPago,
        fechaPago: fecha,
        tipoComprobante: 'PAGO',
        beneficiarioNombre:
          equipo?.nombreEquipo || equipo?.etiqueta || nombre.trim() || 'Ingreso torneo',
        equipoTorneoId: equipoId || undefined,
        equipoTorneoNombre: equipo?.nombreEquipo || equipo?.etiqueta || undefined,
        torneoNombre: equipo?.nombreTorneo || undefined,
      });

      setUltimaNota(notaUnificada);
      resetFormularioCobro();
      setNotasRefreshKey((k) => k + 1);
      setPaso(3);
      showMsg?.(
        lineasEfectivas.length > 1
          ? `Cobro múltiple registrado (${lineasEfectivas.length} conceptos). Nota: ${notaUnificada.folio}.`
          : `Ingreso de torneo registrado.${notaUnificada.folio ? ` Nota: ${notaUnificada.folio}.` : ''}`,
        'success'
      );
      await cargarHistorial();
      onRegistrado?.();
    } catch (err: unknown) {
      showMsg?.(err instanceof Error ? err.message : 'Error al registrar el ingreso.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const filasHistorial: FilaHistorialPago[] = useMemo(() => {
    const fuente = equipoId
      ? historial.filter((i) => i.equipoId === equipoId)
      : historial;
    return fuente.map((i) => ({
      id: i.id,
      monto: i.monto,
      fecha: i.fecha,
      hora: i.createdAt,
      metodoPago: i.metodoPago,
      concepto:
        [i.clave, i.concepto, i.nombre].filter(Boolean).join(' · ') || i.concepto || '—',
      recibo: i.folio || undefined,
      notaPagoId: i.notaPagoId || undefined,
      notaUnificadaId: i.notaUnificadaId || undefined,
      notaUnificadaFolio: i.notaUnificadaFolio || undefined,
    }));
  }, [historial, equipoId]);

  const totalPagadoSinEquipo = useMemo(
    () =>
      Math.round(filasHistorial.reduce((s, f) => s + (Number(f.monto) || 0), 0) * 100) / 100,
    [filasHistorial]
  );

  const nombreEquipoMostrar =
    equipo?.nombreEquipo || equipo?.etiqueta?.split('·')[0]?.trim() || equipo?.etiqueta;

  const nombrePostPago =
    equipo?.nombreEquipo ||
    equipo?.etiqueta ||
    nombre.trim() ||
    'ingreso de torneo';

  const totalForm = cobroMultiple ? totalLineasCobro(lineasCobro) : monto || 0;
  const puedeRegistrar =
    Boolean(equipoId || sedeId) &&
    (cobroMultiple ? totalForm > 0 : Boolean(clave && monto));

  const idsHistorialOtros = useMemo(
    () => new Set(filasHistorial.map((i) => i.id)),
    [filasHistorial]
  );

  const filtrarNotasOtrosIngresos = useCallback(
    (nota: NotaPago) => {
      if (nota.movimientoId && idsHistorialOtros.has(nota.movimientoId)) return true;
      if (nota.unificada || (nota.notasFuenteFolios?.length ?? 0) > 0) {
        const foliosHist = new Set(
          filasHistorial
            .map((i) => (i.recibo || i.notaUnificadaFolio || '').trim().toUpperCase())
            .filter(Boolean)
        );
        if ((nota.notasFuenteFolios ?? []).some((f) => foliosHist.has(f.trim().toUpperCase()))) {
          return true;
        }
        if (nota.folio && foliosHist.has(nota.folio.trim().toUpperCase())) return true;
      }
      if (nota.folio) {
        return filasHistorial.some(
          (i) =>
            (i.recibo || i.notaUnificadaFolio || '').trim().toUpperCase() ===
            nota.folio.trim().toUpperCase()
        );
      }
      return false;
    },
    [filasHistorial, idsHistorialOtros]
  );

  const imprimirEstadoCuentaSede = () => {
    if (equipoId) return;
    imprimirEstadoCuentaOtrosIngresosTorneo({
      sedeNombre,
      historial: filasHistorial,
      onBloqueoPopup: () =>
        showMsg?.('Permite ventanas emergentes para imprimir el estado de cuenta.', 'error'),
    });
  };

  const solicitarCancelar = (fila: FilaHistorialPago) => {
    // Otros ingresos son MovimientoFinanciero (no PagoTorneoEquipo):
    // cancelar por POST /pagos/cancelar sin equipoId.
    setCancelarTarget({
      pagoId: fila.pagoIds?.[0] ?? fila.id,
      pagoIds: fila.pagoIds,
      tipo: 'TORNEO',
      monto: fila.monto,
      fecha: fila.fecha,
      concepto: fila.concepto,
    });
  };

  const handleIngresoCancelado = async (mensaje?: string) => {
    setCancelarTarget(null);
    showMsg?.(mensaje || 'Ingreso cancelado correctamente.', 'success');
    setNotasRefreshKey((k) => k + 1);
    await cargarHistorial();
    onCancelado?.();
  };

  const estadoCuentaSinEquipo =
    !equipoId && sedeId ? (
      <div className="rounded-2xl border-2 border-amber-100 bg-gradient-to-br from-amber-50/60 to-white p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h4 className="text-sm font-black text-gray-900">Estado de cuenta · sede</h4>
              <p className="text-xs text-gray-500">
                Otros ingresos de torneo de la sede
                {sedeNombre ? ` · ${sedeNombre}` : ''}.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={imprimirEstadoCuentaSede}
            disabled={filasHistorial.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir estado de cuenta
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-amber-100 bg-white px-3 py-2.5">
            <p className="text-[10px] uppercase font-bold tracking-wider text-gray-500">
              Total pagado
            </p>
            <p className="text-base font-black text-amber-800 mt-0.5">
              {formatMonto(totalPagadoSinEquipo)}
            </p>
          </div>
          <div className="rounded-xl border border-gray-100 bg-white px-3 py-2.5">
            <p className="text-[10px] uppercase font-bold tracking-wider text-gray-500">
              Movimientos
            </p>
            <p className="text-base font-black text-gray-900 mt-0.5">
              {filasHistorial.length}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-100 bg-white px-3 py-2.5">
            <p className="text-[10px] uppercase font-bold tracking-wider text-gray-500">
              Faltante
            </p>
            <p className="text-base font-black text-emerald-700 mt-0.5">{formatMonto(0)}</p>
          </div>
        </div>
      </div>
    ) : null;

  const historialBlock = (
    <div className="space-y-4 w-full">
      {estadoCuentaSinEquipo}
      {sedeId ? (
        <NotasPagoInscritoPanel
          sedeId={sedeId}
          origen="TORNEO"
          tipoComprobante="PAGO"
          refreshKey={notasRefreshKey}
          titulo="Notas de otros ingresos"
          emptyMessage={
            equipoId
              ? 'Aún no hay notas de otros ingresos para este equipo.'
              : 'Aún no hay notas de otros ingresos de torneo en esta sede.'
          }
          filtrarNotas={filtrarNotasOtrosIngresos}
        />
      ) : null}
      <div className="rounded-2xl border border-gray-100 bg-white overflow-hidden w-full">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-gray-100 bg-gray-50">
          <h4 className="text-sm font-black text-gray-800 uppercase tracking-wider">
            Historial de ingresos
            {nombreEquipoMostrar ? (
              <span className="text-gray-400 font-bold normal-case"> · {nombreEquipoMostrar}</span>
            ) : sedeId ? (
              <span className="text-gray-400 font-bold normal-case"> · sede</span>
            ) : null}
          </h4>
          <div className="flex items-center gap-2">
            {!equipoId && sedeId && filasHistorial.length > 0 ? (
              <button
                type="button"
                onClick={imprimirEstadoCuentaSede}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 hover:underline cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Estado de cuenta
              </button>
            ) : null}
            {loadingHist ? <Loader2 className="w-4 h-4 animate-spin text-gray-400" /> : null}
          </div>
        </div>
        {equipoId || sedeId ? (
          <HistorialPagosTabla
            filas={filasHistorial}
            titulo=""
            mensajeVacio={
              equipoId
                ? 'Aún no hay otros ingresos para este equipo.'
                : 'Aún no hay otros ingresos de torneo en esta sede.'
            }
            puedeCancelarPagos={puedeCancelar}
            onCancelarPago={solicitarCancelar}
          />
        ) : (
          <p className="text-sm text-gray-400 px-5 py-8 text-center">
            Selecciona una sede para ver el historial.
          </p>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-5 w-full">
      <StepperPagos pasoActivo={paso} acento="torneo" pasos={PASOS_OTROS_INGRESOS} />

      {paso === 1 ? (
        <div className="space-y-5">
          <div className="text-center space-y-1">
            <h3 className="text-lg font-bold text-gray-900">¿A qué equipo ligas el ingreso?</h3>
            <p className="text-sm text-gray-500">
              Puedes buscar un equipo o continuar solo con la sede (sin reducir la cuota).
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border-2 border-amber-200 bg-gradient-to-br from-amber-50 to-white p-5 space-y-3">
              <div className="flex items-center gap-2 text-amber-900">
                <Trophy className="w-5 h-5" />
                <p className="text-sm font-black">Buscar equipo</p>
              </div>
              <BuscadorTorneos
                variant="compact"
                sedeId={sedeId}
                onSeleccionar={seleccionarEquipo}
                placeholder="Equipo, jugador o liga…"
              />
              <p className="text-[11px] text-gray-500">
                Al seleccionar un equipo pasas al cobro automáticamente.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setEquipo(null);
                setNombre('');
                irACobro();
              }}
              disabled={!sedeId}
              className="rounded-2xl border-2 border-gray-200 bg-white hover:border-amber-300 hover:bg-amber-50/40 p-5 text-left cursor-pointer transition disabled:opacity-50 disabled:cursor-not-allowed space-y-3"
            >
              <div className="flex items-center gap-2 text-gray-800">
                <Building2 className="w-5 h-5 text-amber-600" />
                <p className="text-sm font-black">Continuar sin equipo</p>
              </div>
              <p className="text-xs text-gray-500">
                El ingreso queda registrado solo en la sede operativa.
              </p>
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-800">
                Ir al cobro <ArrowRight className="w-4 h-4" />
              </span>
            </button>
          </div>
        </div>
      ) : null}

      {paso === 2 ? (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-amber-100 bg-white p-5 lg:p-6 space-y-5 w-full"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                <PlusCircle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-lg font-black text-gray-900">Registrar ingreso</h3>
                <p className="text-xs text-gray-500">
                  Uniformes, registros, sanciones, eventos… No reduce el adeudo de cuota.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPaso(1)}
              className="shrink-0 text-[11px] font-bold text-amber-900 hover:underline cursor-pointer"
            >
              Cambiar equipo
            </button>
          </div>

          <div className="rounded-xl border border-amber-100 bg-amber-50/50 px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              {equipo ? (
                <>
                  <p className="text-sm font-black text-gray-900 truncate">{nombreEquipoMostrar}</p>
                  {(equipo.nombreTorneo || equipo.etiqueta) && (
                    <p className="text-[11px] text-amber-800 font-semibold truncate">
                      {equipo.nombreTorneo || equipo.etiqueta}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm font-bold text-gray-700">
                  Sin equipo · ingreso de sede
                </p>
              )}
            </div>
            {equipo ? (
              <button
                type="button"
                onClick={() => {
                  setEquipo(null);
                  setNombre('');
                }}
                className="shrink-0 inline-flex items-center gap-1 text-[11px] font-bold text-amber-900 hover:underline cursor-pointer"
              >
                <X className="w-3.5 h-3.5" /> Quitar
              </button>
            ) : null}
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
                      concepto: concepto.trim() || 'Ingreso torneo',
                      monto: monto || 0,
                      meta: {
                        clave: clave || undefined,
                        montoEsperado: monto > 0 ? monto : undefined,
                      },
                    },
                  ]);
                }
                if (!on) setLineasCobro([]);
              }}
              className="rounded border-amber-300"
            />
            Cobro múltiple (varios conceptos · una nota)
          </label>

          {cobroMultiple ? (
            <CobroMultipleLineas
              lineas={lineasCobro}
              onChange={setLineasCobro}
              sugerencias={sugerenciasCobroMultiple}
              disabled={submitting}
              tone="amber"
            />
          ) : (
            <>
              <div>
                <label className="text-[10px] uppercase font-bold text-gray-500 tracking-wider mb-2 block">
                  Concepto
                </label>
                <SelectorConceptosPorClasificacion
                  valorId={clavesPrecarga.find((c) => c.clave === clave)?.id}
                  onElegir={(id) => {
                    const elegida = clavesPrecarga.find((c) => c.id === id);
                    if (elegida) aplicarClave(elegida);
                  }}
                  opciones={clavesPrecarga.map((c) => ({
                    id: c.id,
                    label: c.label,
                    clasificacion: c.clasificacionNombre,
                    detalle: c.montoSugerido ? formatMonto(c.montoSugerido) : undefined,
                  }))}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="text-[10px] uppercase font-bold text-gray-500 tracking-wider flex items-center gap-1 mb-1">
                    <Hash className="w-3.5 h-3.5" /> Clave
                  </label>
                  <input
                    type="text"
                    value={clave}
                    onChange={(e) => setClave(e.target.value.toUpperCase())}
                    maxLength={10}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-mono font-bold focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </div>

                <div>
                  <label className="text-[10px] uppercase font-bold text-gray-500 tracking-wider flex items-center gap-1 mb-1">
                    <DollarSign className="w-3.5 h-3.5" /> Monto
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={monto || ''}
                    onChange={(e) => setMonto(Number(e.target.value))}
                    placeholder="0.00"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-2">
                  <label className="text-[10px] uppercase font-bold text-gray-500 tracking-wider flex items-center gap-1 mb-1">
                    <Tag className="w-3.5 h-3.5" /> Concepto
                  </label>
                  <input
                    type="text"
                    value={concepto}
                    onChange={(e) => setConcepto(e.target.value)}
                    placeholder="Detalle del ingreso"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </div>
              </div>
            </>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="text-[10px] uppercase font-bold text-gray-500 tracking-wider flex items-center gap-1 mb-1">
                <Calendar className="w-3.5 h-3.5" /> Fecha
              </label>
              <input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div>
              <label className="text-[10px] uppercase font-bold text-gray-500 tracking-wider mb-1 block">
                Método de pago
              </label>
              <div className="flex gap-2">
                {METODOS_PAGO.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMetodoPago(m.id)}
                    className={`flex-1 py-2 rounded-lg text-[10px] font-bold transition cursor-pointer flex items-center justify-center gap-1 ${
                      metodoPago === m.id
                        ? 'bg-amber-600 text-white'
                        : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                    }`}
                  >
                    <CreditCard className="w-3 h-3" />
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-1">
              <label className="text-[10px] uppercase font-bold text-gray-500 tracking-wider mb-1 block">
                Pagador (opcional)
              </label>
              <input
                type="text"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder={
                  equipo
                    ? 'Por defecto el representante del equipo'
                    : 'Nombre de quien paga'
                }
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-sm text-gray-500">
              Total: <span className="font-black text-amber-700">{formatMonto(totalForm)}</span>
              {!equipoId ? (
                <span className="ml-2 text-[11px] text-amber-800 font-semibold">· Sin equipo</span>
              ) : null}
            </p>
            <button
              type="submit"
              disabled={submitting || !puedeRegistrar}
              className="flex items-center gap-2 px-5 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl text-sm font-black cursor-pointer transition"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {cobroMultiple ? 'Registrar cobro múltiple' : 'Registrar ingreso'}
            </button>
          </div>
        </form>
      ) : null}

      {(paso === 1 || paso === 2) && (equipoId || sedeId) ? historialBlock : null}

      {paso === 3 ? (
        <PasoPostCobroAcciones
          nombrePersona={nombrePostPago}
          acento="torneo"
          labelOtro="Otro ingreso"
          labelCobrarOtraVez={
            equipoId ? 'Otro pago (mismo equipo)' : 'Realizar otro pago'
          }
          onImprimir={async () => {
            if (!ultimaNota) {
              showMsg?.('No hay comprobante disponible para imprimir.', 'error');
              return;
            }
            await abrirComprobanteNotaPago(ultimaNota);
          }}
          onCobrarOtraVez={() => {
            setUltimaNota(null);
            setPaso(2);
          }}
          onOtroAlumno={() => {
            setUltimaNota(null);
            setEquipo(null);
            setNombre('');
            resetFormularioCobro();
            setPaso(1);
          }}
        >
          {ultimaNota ? (
            <NotaPagoBanner nota={ultimaNota} onCerrar={() => setUltimaNota(null)} />
          ) : null}
          {historialBlock}
        </PasoPostCobroAcciones>
      ) : null}

      <CancelarPagoModal
        target={cancelarTarget}
        onClose={() => setCancelarTarget(null)}
        onCancelado={(msg) => void handleIngresoCancelado(msg)}
        onError={(msg) => showMsg?.(msg, 'error')}
      />
    </div>
  );
}
