/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Ingresos operativos del curso de verano (sin participante seleccionado).
 * Soporta cobro múltiple con nota de pago unificada (mismo patrón que academia).
 */

import { useState, useEffect, useCallback, useMemo, type FormEvent } from 'react';
import { MetodoPago } from '../types';
import { ApiService } from '../api';
import type { CursoVerano } from '../api/cursosVeranoMappers';
import { filaHistorialMovimientoCurso } from '../api/cursosVeranoMappers';
import HistorialPagosTabla, { type FilaHistorialPago } from './HistorialPagosTabla';
import BuscarNotaPagoPorFolio from './BuscarNotaPagoPorFolio';
import CobroMultipleLineas, { type SugerenciaLineaCobro } from './CobroMultipleLineas';
import SelectorConceptosPorClasificacion from './SelectorConceptosPorClasificacion';
import type { NotaPago } from '../api/notasPagoMappers';
import {
  formatMonto,
  getLocalTodayISO,
  METODOS_PAGO,
  conceptosPagoCursoVerano,
  calcularMontoSugerido,
  type ConceptoCursoVeranoPreset,
} from '../constants/pagos';
import { useConceptosPagoCursoVerano } from '../hooks/useConceptosIngresoModulo';
import {
  totalLineasCobro,
  enlazarNotaUnificadaEnHistorial,
  type LineaCobroMultiple,
} from '../utils/cobroMultiple';
import { consolidarFilasPorNotaUnificada } from '../utils/historialPagosDisplay';
import { Save, Loader2, Receipt, CreditCard, Sun } from 'lucide-react';

interface CursoVeranoIngresoOperativoPanelProps {
  sedeId: string;
  /** Preselección: curso del participante buscado o el último usado. */
  cursoIdInicial?: string | null;
  showMsg?: (text: string, type: 'success' | 'error') => void;
  refreshKey?: number;
  onRegistrado?: () => void;
}

export default function CursoVeranoIngresoOperativoPanel({
  sedeId,
  cursoIdInicial,
  showMsg,
  refreshKey = 0,
  onRegistrado,
}: CursoVeranoIngresoOperativoPanelProps) {
  const [cursos, setCursos] = useState<CursoVerano[]>([]);
  const [cursoId, setCursoId] = useState('');
  const [loadingCursos, setLoadingCursos] = useState(true);

  const curso = useMemo(
    () => cursos.find((c) => c.id === cursoId) ?? null,
    [cursos, cursoId]
  );

  const conceptosSeed = useMemo(
    () =>
      curso
        ? conceptosPagoCursoVerano({
            precioInscripcion: curso.precioInscripcion,
            precioSemanal: curso.precioSemanal,
            precioDiario: curso.precioDiario,
          })
        : [],
    [curso]
  );
  const conceptos = useConceptosPagoCursoVerano(conceptosSeed, sedeId);
  const conceptosTipoCobro = useMemo(() => {
    const permitidos = new Set(['cuv-semanal', 'cuv-diario', 'otro-cuv']);
    return conceptos.filter((p) => permitidos.has(p.id));
  }, [conceptos]);

  const [presetId, setPresetId] = useState('cuv-semanal');
  const [clave, setClave] = useState('CUV');
  const [concepto, setConcepto] = useState('Cuota semanal');
  const [monto, setMonto] = useState<number | ''>('');
  const [fecha, setFecha] = useState(getLocalTodayISO());
  const [pagador, setPagador] = useState('');
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('EFECTIVO');
  const [submitting, setSubmitting] = useState(false);
  const [cobroMultiple, setCobroMultiple] = useState(false);
  const [lineasCobro, setLineasCobro] = useState<LineaCobroMultiple[]>([]);

  const [historial, setHistorial] = useState<FilaHistorialPago[]>([]);
  const [totalIngresos, setTotalIngresos] = useState(0);
  const [loadingHist, setLoadingHist] = useState(false);

  const filasHistorial = useMemo(
    () =>
      consolidarFilasPorNotaUnificada(historial, {
        etiquetaMultiple: (n) => `Cobro múltiple (${n} conceptos)`,
      }),
    [historial]
  );

  const sugerenciasCobroMultiple = useMemo((): SugerenciaLineaCobro[] => {
    return conceptosTipoCobro.map((p) => {
      const monto =
        calcularMontoSugerido(p, curso?.precioSemanal ?? 0) ?? p.montoSugerido ?? 0;
      return {
        id: p.id,
        label: p.label,
        monto,
        clasificacion: p.clasificacionNombre || 'Cursos',
        meta: {
          presetId: p.id,
          clave: p.clave ?? 'CUV',
          montoEsperado: monto > 0 ? monto : undefined,
        },
      };
    });
  }, [conceptosTipoCobro, curso?.precioSemanal]);

  useEffect(() => {
    setLoadingCursos(true);
    void ApiService.listCursosVerano({ sedeId })
      .then((lista) => {
        const activos = lista.filter((c) => c.activo);
        setCursos(activos);
        if (activos.length === 0) {
          setCursoId('');
          return;
        }
        const preferido =
          (cursoIdInicial && activos.find((c) => c.id === cursoIdInicial)?.id) ||
          (cursoId && activos.find((c) => c.id === cursoId)?.id) ||
          activos[0].id;
        setCursoId(preferido);
      })
      .catch(() => {
        setCursos([]);
        setCursoId('');
      })
      .finally(() => setLoadingCursos(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sedeId, refreshKey]);

  useEffect(() => {
    if (cursoIdInicial && cursos.some((c) => c.id === cursoIdInicial)) {
      setCursoId(cursoIdInicial);
    }
  }, [cursoIdInicial, cursos]);

  const aplicarPreset = (preset: ConceptoCursoVeranoPreset, c: CursoVerano) => {
    setPresetId(preset.id);
    setClave(preset.clave ?? 'CUV');
    setConcepto(preset.label);
    const sugerido = calcularMontoSugerido(preset, c.precioSemanal);
    setMonto(sugerido ?? preset.montoSugerido ?? '');
  };

  useEffect(() => {
    if (!curso) return;
    const inicial = conceptos.find((c) => c.id === 'cuv-semanal') ?? conceptos[1] ?? conceptos[0];
    if (inicial) aplicarPreset(inicial, curso);
  }, [curso?.id, conceptos, curso]);

  const cargar = useCallback(async () => {
    if (!curso) {
      setHistorial([]);
      setTotalIngresos(0);
      return;
    }
    setLoadingHist(true);
    try {
      const ingresosRes = await ApiService.getIngresosCurso(curso.id);
      setTotalIngresos(ingresosRes.total);
      setHistorial(ingresosRes.ingresos.map(filaHistorialMovimientoCurso));
    } catch {
      setHistorial([]);
      setTotalIngresos(0);
    } finally {
      setLoadingHist(false);
    }
  }, [curso]);

  useEffect(() => {
    void cargar();
  }, [cargar, refreshKey]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!curso) {
      showMsg?.('Selecciona el curso al que pertenece este cobro.', 'error');
      return;
    }

    const lineasEfectivas: LineaCobroMultiple[] = cobroMultiple
      ? lineasCobro.filter((l) => l.monto > 0 && l.concepto.trim())
      : [
          {
            id: 'unica',
            concepto: concepto.trim() || 'Ingreso curso',
            monto: monto === '' ? 0 : Number(monto),
            meta: {
              clave,
              presetId,
              montoEsperado: monto === '' ? undefined : Number(monto),
            },
          },
        ];

    if (lineasEfectivas.length === 0 || totalLineasCobro(lineasEfectivas) <= 0) {
      showMsg?.(
        cobroMultiple
          ? 'Agrega al menos un concepto con monto en el cobro múltiple.'
          : 'Indica un monto mayor a cero.',
        'error'
      );
      return;
    }

    setSubmitting(true);
    try {
      const notasEmitidas: NotaPago[] = [];
      const idsMovimientos: string[] = [];

      for (const linea of lineasEfectivas) {
        const { notaPago } = await ApiService.registrarIngresoCurso(curso.id, {
          fecha,
          monto: linea.monto,
          clave: String(linea.meta?.clave || clave || 'CUV'),
          concepto: linea.concepto.trim() || undefined,
          nombre: pagador.trim() || undefined,
          metodoPago,
        });
        if (notaPago) {
          notasEmitidas.push(notaPago);
          if (notaPago.movimientoId) idsMovimientos.push(notaPago.movimientoId);
        }
      }

      const notaUnificada = await ApiService.unificarNotasDesdeEmitidas(notasEmitidas, {
        lineas: lineasEfectivas,
        sedeId,
        origen: 'CURSO_VERANO',
        metodoPago,
        fechaPago: fecha,
        tipoComprobante: 'PAGO',
      });

      showMsg?.(
        lineasEfectivas.length > 1
          ? `Cobro múltiple registrado (${lineasEfectivas.length} conceptos). Nota del pago: ${notaUnificada.folio}.`
          : `Cobro registrado en «${curso.nombre}».${notaUnificada.folio ? ` Nota: ${notaUnificada.folio}.` : ''}`,
        'success'
      );
      setPagador('');
      setCobroMultiple(false);
      setLineasCobro([]);
      await cargar();
      setHistorial((prev) =>
        enlazarNotaUnificadaEnHistorial(prev, {
          notaUnificada,
          idsNotasEmitidas: notasEmitidas.map((n) => n.id),
          foliosNotasEmitidas: notasEmitidas.map((n) => n.folio),
          idsMovimientos: idsMovimientos.length ? idsMovimientos : undefined,
        })
      );
      onRegistrado?.();
    } catch (err) {
      showMsg?.(err instanceof Error ? err.message : 'No se pudo registrar el cobro.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls =
    'w-full border-2 border-gray-200 rounded-xl px-4 py-3 text-base focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100';

  if (loadingCursos) {
    return (
      <p className="text-sm text-gray-400 py-8 flex items-center justify-center gap-2">
        <Loader2 className="w-5 h-5 animate-spin" /> Cargando cursos…
      </p>
    );
  }

  if (cursos.length === 0) {
    return (
      <p className="text-sm text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-4 py-6 text-center">
        No hay cursos activos en esta sede. Crea un curso desde el módulo de gastos o configuración
        antes de registrar cobros operativos.
      </p>
    );
  }

  return (
    <div className="space-y-5 w-full">
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5 space-y-5 w-full"
        noValidate
      >
        <div className="flex items-start gap-3">
          <Receipt className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-base font-bold text-gray-900">Cobro operativo</h3>
            <p className="text-sm text-gray-500 mt-0.5">
              Indica a qué curso pertenece el ingreso. Si el pago es de un inscrito, búscalo arriba.
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-amber-50 border border-amber-100 p-4 space-y-2">
          <label className="text-sm font-bold text-amber-900 flex items-center gap-2">
            <Sun className="w-4 h-4" />
            ¿A qué curso pertenece este cobro? *
          </label>
          <select
            value={cursoId}
            onChange={(e) => setCursoId(e.target.value)}
            className={`${inputCls} font-medium`}
            required
          >
            {cursos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
          <p className="text-xs text-amber-800/80">
            El movimiento quedará registrado en el curso elegido y aparecerá en su historial.
          </p>
        </div>

        {curso && (
          <>
            <label className="flex items-center gap-2 text-xs text-amber-900 cursor-pointer font-medium">
              <input
                type="checkbox"
                checked={cobroMultiple}
                onChange={(e) => {
                  const on = e.target.checked;
                  setCobroMultiple(on);
                  if (on && lineasCobro.length === 0 && concepto && Number(monto) > 0) {
                    setLineasCobro([
                      {
                        id: `linea-${Date.now()}`,
                        concepto,
                        monto: Number(monto) || 0,
                        meta: {
                          clave,
                          presetId,
                          montoEsperado: Number(monto) || undefined,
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
                  <p className="text-sm font-medium text-gray-700 mb-2">Tipo de ingreso</p>
                  <SelectorConceptosPorClasificacion
                    valorId={presetId}
                    onElegir={(id) => {
                      const preset = conceptosTipoCobro.find((p) => p.id === id);
                      if (preset && curso) aplicarPreset(preset, curso);
                    }}
                    opciones={conceptosTipoCobro.map((p) => ({
                      id: p.id,
                      label: p.label,
                      clasificacion: p.clasificacionNombre || 'Cursos',
                      detalle:
                        (p.montoSugerido ?? 0) > 0 ? formatMonto(p.montoSugerido ?? 0) : undefined,
                    }))}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="text-sm font-medium text-gray-700 block mb-1">Concepto</label>
                    <input
                      value={concepto}
                      onChange={(e) => setConcepto(e.target.value)}
                      className={inputCls}
                      placeholder="Descripción del cobro"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-700 block mb-1">Monto *</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={monto}
                      onChange={(e) => setMonto(e.target.value === '' ? '' : Number(e.target.value))}
                      className={inputCls}
                      required={!cobroMultiple}
                    />
                  </div>
                </div>
              </>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">Fecha</label>
                <input
                  type="date"
                  value={fecha}
                  max={getLocalTodayISO()}
                  onChange={(e) => setFecha(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">
                  Nombre del pagador (opcional)
                </label>
                <input
                  value={pagador}
                  onChange={(e) => setPagador(e.target.value)}
                  placeholder="Quién entrega el dinero"
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">Forma de pago</p>
              <div className="flex flex-wrap gap-2">
                {METODOS_PAGO.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMetodoPago(m.id)}
                    className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold cursor-pointer ${
                      metodoPago === m.id
                        ? 'bg-amber-500 text-white'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        <button
          type="submit"
          disabled={submitting || !curso}
          className="w-full py-3.5 bg-betis-green hover:bg-betis-dark text-white rounded-xl font-bold text-base flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
          {cobroMultiple && lineasCobro.length > 1
            ? `Guardar cobro múltiple (${lineasCobro.filter((l) => l.monto > 0).length})`
            : 'Guardar cobro operativo'}
        </button>
      </form>

      <BuscarNotaPagoPorFolio sedeId={sedeId} origen="CURSO_VERANO" />

      {curso && (
        <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden w-full">
          <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-gray-100 bg-gray-50">
            <h4 className="text-sm font-bold text-gray-800">
              Cobros operativos recientes — {curso.nombre}
            </h4>
            <span className="text-sm font-bold text-amber-700">
              {filasHistorial.length} reg. · {formatMonto(totalIngresos)}
            </span>
          </div>
          <div className="p-3">
            <HistorialPagosTabla
              titulo=""
              mensajeVacio="Aún no hay cobros operativos en este curso."
              loading={loadingHist}
              filas={filasHistorial}
            />
          </div>
        </div>
      )}
    </div>
  );
}
