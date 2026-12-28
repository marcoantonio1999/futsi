/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Editor de líneas para cobro / egreso múltiple.
 */

import { Plus, Trash2, Layers, Users } from 'lucide-react';
import {
  nuevaLineaCobro,
  totalBrutoLineasCobro,
  analizarLineasCobroMultiple,
  etiquetaEstadoCobroLinea,
  resolverDescuentoLineaId,
  saldoPendienteLineaCobro,
  type LineaCobroConEstado,
  type LineaCobroMultiple,
} from '../utils/cobroMultiple';
import { formatMonto, esEgresoNominaCoaches, CONCEPTO_NOMINA_COACH, conceptoNominaCoach } from '../constants/pagos';
import type { UsuarioCoach } from '../api/usuariosCoachesMappers';
import { useEffect, useMemo } from 'react';
import SelectorConceptosPorClasificacion from './SelectorConceptosPorClasificacion';

export interface SugerenciaLineaCobro {
  id: string;
  label: string;
  monto: number;
  clasificacion?: string;
  meta?: LineaCobroMultiple['meta'];
}

interface CobroMultipleLineasProps {
  lineas: LineaCobroMultiple[];
  onChange: (lineas: LineaCobroMultiple[]) => void;
  sugerencias?: SugerenciaLineaCobro[];
  disabled?: boolean;
  /** Clase de acento. */
  tone?: 'emerald' | 'amber' | 'sky' | 'rose';
  /** Título del bloque (default: Conceptos del cobro). */
  titulo?: string;
  /** Coaches para líneas de nómina (COA). */
  coaches?: UsuarioCoach[];
  loadingCoaches?: boolean;
  /** Montos de nómina configurados por coach (entrenadorId → monto). */
  montosNominaPorCoach?: Record<string, number>;
  /**
   * Descuento del cobro múltiple (se aplica a la línea seleccionada
   * o se reparte si no hay selección).
   */
  montoDescuento?: number;
  /** Id de la línea a la que se aplica el descuento. */
  descuentoLineaId?: string | null;
  onDescuentoLineaIdChange?: (lineaId: string | null) => void;
  /** Varios descuentos repartidos por línea (preferido sobre descuentoLineaId). */
  descuentosPorLinea?: Record<string, number>;
  /** Al elegir sugerencia: 'cero' deja el reparto al monto del cliente. */
  montoInicialAlAgregar?: 'referencia' | 'cero';
}

const TONES = {
  emerald: {
    box: 'border-emerald-100 bg-emerald-50/50',
    title: 'text-emerald-900',
    chip: 'border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-50',
    chipOn: 'border-emerald-400 bg-emerald-100 text-emerald-900',
    total: 'text-emerald-900',
  },
  amber: {
    box: 'border-amber-100 bg-amber-50/50',
    title: 'text-amber-900',
    chip: 'border-amber-200 bg-white text-amber-800 hover:bg-amber-50',
    chipOn: 'border-amber-400 bg-amber-100 text-amber-900',
    total: 'text-amber-900',
  },
  sky: {
    box: 'border-sky-100 bg-sky-50/50',
    title: 'text-sky-900',
    chip: 'border-sky-200 bg-white text-sky-800 hover:bg-sky-50',
    chipOn: 'border-sky-400 bg-sky-100 text-sky-900',
    total: 'text-sky-900',
  },
  rose: {
    box: 'border-red-100 bg-red-50/50',
    title: 'text-red-900',
    chip: 'border-red-200 bg-white text-red-800 hover:bg-red-50',
    chipOn: 'border-red-400 bg-red-100 text-red-900',
    total: 'text-red-900',
  },
} as const;

function esLineaNominaCoach(l: LineaCobroMultiple): boolean {
  return (
    Boolean(l.meta?.requiereCoach) ||
    esEgresoNominaCoaches(l.meta?.clave, l.meta?.presetId)
  );
}

function claveSugerencia(s: SugerenciaLineaCobro): string {
  if (s.meta?.mes) return `mes:${s.meta.mes}`;
  return (
    s.meta?.presetId ||
    s.meta?.clave ||
    s.meta?.semana ||
    s.meta?.conceptoApi ||
    s.label
  );
}

function claveLinea(l: LineaCobroMultiple): string {
  if (esLineaNominaCoach(l)) {
    return `${l.meta?.presetId || l.meta?.clave || 'coa'}::${l.meta?.coachId || l.id}`;
  }
  if (l.meta?.mes) return `mes:${l.meta.mes}`;
  return (
    l.meta?.presetId ||
    l.meta?.clave ||
    l.meta?.semana ||
    l.meta?.conceptoApi ||
    l.concepto
  );
}

export default function CobroMultipleLineas({
  lineas,
  onChange,
  sugerencias = [],
  disabled = false,
  tone = 'emerald',
  titulo = 'Conceptos del cobro',
  coaches = [],
  loadingCoaches = false,
  montosNominaPorCoach = {},
  montoDescuento = 0,
  descuentoLineaId = null,
  onDescuentoLineaIdChange,
  descuentosPorLinea,
  montoInicialAlAgregar = 'referencia',
}: CobroMultipleLineasProps) {
  const estilos = TONES[tone];
  const totalBruto = totalBrutoLineasCobro(lineas);
  const descMapa = descuentosPorLinea
    ? Object.values(descuentosPorLinea).reduce((s, n) => s + Math.max(0, Number(n) || 0), 0)
    : 0;
  const desc = Math.max(0, Number(montoDescuento) || 0, descMapa);
  const idsMeta = new Set(lineas.map(claveLinea));
  const tieneNominaCoach = lineas.some(esLineaNominaCoach);
  const usaMapaDesc = Boolean(descuentosPorLinea && Object.keys(descuentosPorLinea).length > 0);
  const puedeElegirDesc =
    !usaMapaDesc && desc > 0 && Boolean(onDescuentoLineaIdChange);
  const lineaDescId = puedeElegirDesc
    ? resolverDescuentoLineaId(lineas, descuentoLineaId)
    : descuentoLineaId;
  const analisis = useMemo(
    () =>
      analizarLineasCobroMultiple(lineas, desc, {
        descuentoLineaId: usaMapaDesc ? null : lineaDescId,
        descuentosPorLinea: usaMapaDesc ? descuentosPorLinea : undefined,
      }),
    [lineas, desc, usaMapaDesc, lineaDescId, descuentosPorLinea]
  );
  const neto = useMemo(
    () =>
      Math.round(analisis.reduce((s, a) => s + (Number(a.montoNeto) || 0), 0) * 100) / 100,
    [analisis]
  );
  const estadoPorId = useMemo(
    () => new Map<string, LineaCobroConEstado>(analisis.map((a) => [a.id, a])),
    [analisis]
  );

  // Mantener selección válida y reflejar descuento en la línea elegida.
  useEffect(() => {
    if (!puedeElegirDesc || !onDescuentoLineaIdChange) return;
    const resolved = resolverDescuentoLineaId(lineas, descuentoLineaId);
    if (resolved !== descuentoLineaId) onDescuentoLineaIdChange(resolved);
  }, [puedeElegirDesc, lineas, descuentoLineaId, onDescuentoLineaIdChange]);

  const patchLinea = (id: string, patch: Partial<LineaCobroMultiple>) => {
    onChange(lineas.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const quitar = (id: string) => onChange(lineas.filter((l) => l.id !== id));

  const agregarVacia = () => {
    onChange([...lineas, nuevaLineaCobro({ concepto: '', monto: 0 })]);
  };

  const seleccionarCoach = (lineaId: string, coachId: string) => {
    const coach = coaches.find((c) => c.id === coachId);
    const montoConfig = coachId ? Number(montosNominaPorCoach[coachId]) || 0 : 0;
    const prev = lineas.find((l) => l.id === lineaId);
    patchLinea(lineaId, {
      concepto: conceptoNominaCoach(coach?.nombre),
      ...(montoConfig > 0
        ? { monto: montoConfig }
        : {}),
      meta: {
        ...(prev?.meta ?? {}),
        coachId: coachId || undefined,
        nombre: coach?.nombre || undefined,
        requiereCoach: true,
        ...(montoConfig > 0 ? { montoEsperado: montoConfig } : {}),
      },
    });
  };

  const toggleSugerencia = (s: SugerenciaLineaCobro) => {
    const esCoach =
      Boolean(s.meta?.requiereCoach) ||
      esEgresoNominaCoaches(s.meta?.clave, s.meta?.presetId);

    // Nómina coaches: cada clic agrega otra línea (un coach por línea).
    if (esCoach) {
      onChange([
        ...lineas,
        nuevaLineaCobro({
          concepto: CONCEPTO_NOMINA_COACH,
          monto: s.monto,
          meta: {
            ...s.meta,
            montoEsperado: s.monto > 0 ? s.monto : s.meta?.montoEsperado,
            requiereCoach: true,
            clave: s.meta?.clave,
            presetId: s.meta?.presetId,
          },
        }),
      ]);
      return;
    }

    const key = claveSugerencia(s);
    const existente = lineas.find((l) => !esLineaNominaCoach(l) && claveLinea(l) === key);
    if (existente) {
      onChange(lineas.filter((l) => l.id !== existente.id));
      return;
    }
    onChange([
      ...lineas,
      nuevaLineaCobro({
        concepto: s.label,
        monto: montoInicialAlAgregar === 'cero' ? 0 : s.monto,
        meta: {
          ...s.meta,
          montoEsperado: s.monto > 0 ? s.monto : s.meta?.montoEsperado,
        },
      }),
    ]);
  };

  const sugerenciaActiva = (s: SugerenciaLineaCobro): boolean => {
    const esCoach =
      Boolean(s.meta?.requiereCoach) ||
      esEgresoNominaCoaches(s.meta?.clave, s.meta?.presetId);
    if (esCoach) return tieneNominaCoach;
    return idsMeta.has(claveSugerencia(s));
  };

  return (
    <div className={`rounded-xl border p-3 space-y-3 ${estilos.box}`}>
      <div className="flex items-center justify-between gap-2">
        <p className={`text-xs font-black flex items-center gap-1.5 ${estilos.title}`}>
          <Layers className="w-3.5 h-3.5" />
          {titulo}
        </p>
        <div className="text-right">
          <p className={`text-sm font-black ${estilos.total}`}>
            {desc > 0 ? formatMonto(neto) : formatMonto(totalBruto)}
          </p>
          {desc > 0 ? (
            <p className="text-[10px] text-violet-700 font-medium">
              {formatMonto(totalBruto)} − desc. {formatMonto(desc)}
            </p>
          ) : null}
        </div>
      </div>

      {sugerencias.length > 0 && sugerencias.some((s) => s.clasificacion) ? (
        <SelectorConceptosPorClasificacion
          modo="agregar"
          disabled={disabled}
          opciones={sugerencias.map((s) => ({
            id: s.id,
            label: s.label,
            clasificacion: s.clasificacion,
            detalle: s.monto > 0 ? formatMonto(s.monto) : undefined,
          }))}
          onElegir={(id) => {
            const sugerencia = sugerencias.find((s) => s.id === id);
            if (sugerencia && !sugerenciaActiva(sugerencia)) toggleSugerencia(sugerencia);
          }}
        />
      ) : sugerencias.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {sugerencias.map((s) => {
            const on = sugerenciaActiva(s);
            return (
              <button
                key={s.id}
                type="button"
                disabled={disabled}
                onClick={() => toggleSugerencia(s)}
                className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer disabled:opacity-50 ${
                  on ? estilos.chipOn : estilos.chip
                }`}
              >
                {s.label}
                <span className="opacity-70 ml-1">{formatMonto(s.monto)}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {lineas.length === 0 ? (
        <p className="text-[11px] text-gray-500">
          Elige conceptos arriba o agrega una línea manual.
        </p>
      ) : (
        <ul className="space-y-2">
          {puedeElegirDesc ? (
            <p className="text-[10px] text-violet-800 font-medium">
              Elige a qué concepto se aplica el descuento · {formatMonto(desc)}.
            </p>
          ) : usaMapaDesc && desc > 0 ? (
            <p className="text-[10px] text-violet-800 font-medium">
              Descuentos aplicados por concepto · {formatMonto(desc)}.
            </p>
          ) : null}
          {lineas.map((l, idx) => {
            const esCoach = esLineaNominaCoach(l);
            const info = estadoPorId.get(l.id);
            const estadoLabel = etiquetaEstadoCobroLinea(info?.estado ?? null);
            const saldoPendiente = saldoPendienteLineaCobro(
              info?.montoNeto ?? l.monto,
              info?.esperadoNeto ?? l.meta?.montoEsperado
            );
            const llevaDesc =
              (puedeElegirDesc && lineaDescId === l.id) ||
              Boolean(info && info.descuentoLinea > 0);
            return (
              <li
                key={l.id}
                className={`space-y-1.5 rounded-lg ${
                  llevaDesc ? 'ring-1 ring-violet-300 bg-violet-50/60 p-2 -mx-0.5' : ''
                }`}
              >
                <div className="grid grid-cols-[1fr_88px_32px] gap-2 items-start">
                  <div className="flex items-start gap-1.5 min-w-0">
                    {puedeElegirDesc ? (
                      <label
                        className="mt-1.5 shrink-0 cursor-pointer"
                        title="Aplicar descuento a este concepto"
                      >
                        <input
                          type="radio"
                          name="descuento-linea-cobro"
                          checked={llevaDesc}
                          disabled={disabled || !(l.monto > 0 && l.concepto.trim())}
                          onChange={() => onDescuentoLineaIdChange?.(l.id)}
                          className="accent-violet-600"
                        />
                      </label>
                    ) : null}
                    <input
                      value={l.concepto}
                      disabled={disabled || esCoach}
                      onChange={(e) => patchLinea(l.id, { concepto: e.target.value })}
                      placeholder={`Concepto ${idx + 1}`}
                      className={`w-full px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs ${
                        esCoach ? 'bg-gray-50 text-gray-700' : 'bg-white'
                      }`}
                    />
                  </div>
                  <input
                    type="number"
                    min={0}
                    disabled={disabled || Boolean(l.meta?.autoGenerada)}
                    title={
                      l.meta?.autoGenerada
                        ? 'Línea generada por anticipo de mensualidad'
                        : l.meta?.montoEsperado && l.meta.montoEsperado > 0
                        ? `Abono hacia ${formatMonto(l.meta.montoEsperado)}. Puedes cobrar menos (parcial) o más (anticipa mensualidades).`
                        : llevaDesc
                          ? 'Valor a pagar. El descuento se calcula sobre el concepto predefinido, no sobre este monto.'
                          : undefined
                    }
                    placeholder={
                      l.meta?.montoEsperado && l.meta.montoEsperado > 0
                        ? `Abono (ref. ${formatMonto(l.meta.montoEsperado)})`
                        : undefined
                    }
                    value={l.monto || ''}
                    onChange={(e) =>
                      patchLinea(l.id, {
                        monto: e.target.value === '' ? 0 : Number(e.target.value),
                      })
                    }
                    className="w-full px-2 py-1.5 border border-gray-200 rounded-lg text-xs font-bold bg-white"
                  />
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => quitar(l.id)}
                    className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                    aria-label="Quitar línea"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                {(estadoLabel ||
                  (info && info.descuentoLinea > 0) ||
                  l.meta?.montoEsperado ||
                  llevaDesc) && (
                  <div className="flex flex-wrap items-center gap-1.5 pl-0.5">
                    {llevaDesc ? (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-200 text-violet-950">
                        Descuento aquí
                      </span>
                    ) : null}
                    {estadoLabel ? (
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          info?.estado === 'parcial'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-emerald-100 text-emerald-900'
                        }`}
                      >
                        {estadoLabel}
                      </span>
                    ) : null}
                    {estadoLabel === 'Parcial' && saldoPendiente != null ? (
                      <span className="text-[10px] text-amber-800 font-medium">
                        Faltan {formatMonto(saldoPendiente)} para completar
                      </span>
                    ) : null}
                    {l.meta?.montoEsperado != null && l.meta.montoEsperado > 0 && !llevaDesc ? (
                      <span className="text-[10px] text-gray-500">
                        Ref. {formatMonto(l.meta.montoEsperado)}
                      </span>
                    ) : null}
                    {llevaDesc && info && info.descuentoLinea > 0 ? (
                      <div className="w-full rounded-md border border-violet-200 bg-white/90 px-2 py-1.5 text-[10px] text-violet-950 space-y-0.5">
                        <p>
                          Concepto (predefinido):{' '}
                          <strong className="text-gray-800">{formatMonto(info.montoBruto)}</strong>
                        </p>
                        <p>
                          Descuento:{' '}
                          <strong className="text-violet-700">−{formatMonto(info.descuentoLinea)}</strong>
                        </p>
                        <p>
                          Valor a pagar:{' '}
                          <strong className="text-emerald-800">{formatMonto(info.montoNeto)}</strong>
                          <span className="text-violet-600 font-normal">
                            {' '}
                            (editable; el descuento no se recalcula sobre este monto)
                          </span>
                        </p>
                      </div>
                    ) : info && info.descuentoLinea > 0 ? (
                      <span className="text-[10px] text-violet-700 font-medium">
                        {formatMonto(info.montoBruto)} − {formatMonto(info.descuentoLinea)} ={' '}
                        <strong>cobra {formatMonto(info.montoNeto)}</strong>
                      </span>
                    ) : null}
                  </div>
                )}
                {esCoach && (
                  <div className="relative pl-0.5">
                    <Users className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                    <select
                      value={l.meta?.coachId || ''}
                      disabled={disabled || loadingCoaches}
                      onChange={(e) => seleccionarCoach(l.id, e.target.value)}
                      className="w-full pl-8 pr-2 py-1.5 border border-gray-200 rounded-lg text-xs font-bold bg-white appearance-none cursor-pointer disabled:opacity-60"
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
                    {!loadingCoaches && coaches.length === 0 ? (
                      <p className="text-[10px] text-amber-700 mt-1">
                        No hay coaches activos en esta sede.
                      </p>
                    ) : l.meta?.nombre ? (
                      <p className="text-[10px] text-gray-500 mt-1">
                        Concepto: {conceptoNominaCoach(l.meta.nombre)}
                      </p>
                    ) : (
                      <p className="text-[10px] text-gray-400 mt-1">
                        Elige el coach de esta nómina.
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={agregarVacia}
        className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-gray-600 hover:text-gray-900 cursor-pointer disabled:opacity-50"
      >
        <Plus className="w-3.5 h-3.5" />
        Agregar línea
      </button>
    </div>
  );
}
