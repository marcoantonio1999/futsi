/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Editor de uno o varios descuentos en un cobro.
 */

import { Plus, Trash2 } from 'lucide-react';
import { formatMonto, calcularMontoSugerido, type ConceptoPreset } from '../constants/pagos';
import {
  nuevoItemDescuentoCobro,
  totalDescuentosCobro,
  type ItemDescuentoCobro,
} from '../utils/descuentosCobro';
import {
  descuentoParaTarifaOperativa,
  tarifaOperativaPorDescuentoId,
} from '../utils/academiaTarifasOperativas';
import {
  lineaCobroActiva,
  montoReferenciaLineaCobro,
  type LineaCobroMultiple,
} from '../utils/cobroMultiple';
import { LINEA_ADEUDO_TOTAL } from '../utils/adeudoTicketAcademia';

/** Concepto/motivo por defecto al activar o agregar un descuento en cobros. */
export const CONCEPTO_DESCUENTO_DEFAULT = 'Pago efectivo';

/** Monto neto de referencia del descuento «Pago efectivo» (tarifa operativa). */
export const MONTO_DESCUENTO_PAGO_EFECTIVO = 2750;

/** Prefiere «Pago efectivo» operativo en vez del primer tipo del catálogo. */
function tipoDescuentoDefault(disponibles: ConceptoPreset[]): ConceptoPreset | undefined {
  return (
    disponibles.find((d) => d.id === 'desc-pago-efectivo') ||
    disponibles.find((d) => d.id === 'otro-descuento') ||
    disponibles.find((d) => /pago en efectivo|pago efectivo/i.test(d.label)) ||
    disponibles.find((d) => /otro descuento/i.test(d.label)) ||
    disponibles[disponibles.length - 1] ||
    disponibles[0]
  );
}

function esPagoEnEfectivo(tipo: ConceptoPreset | undefined): boolean {
  if (!tipo) return true;
  return (
    tipo.id === 'desc-pago-efectivo' ||
    tipo.id === 'otro-descuento' ||
    /pago en efectivo|pago efectivo/i.test(tipo.label)
  );
}

/** Monto sugerido al elegir/activar un tipo; tarifas operativas → bruto − neto. */
function montoInicialDescuento(tipo: ConceptoPreset | undefined, base: number): number {
  const tarifaOp = tarifaOperativaPorDescuentoId(tipo?.id);
  if (tarifaOp) {
    return descuentoParaTarifaOperativa(base, tarifaOp.montoNeto);
  }
  const sugerido = tipo ? calcularMontoSugerido(tipo, base) : undefined;
  if (sugerido != null) return sugerido;
  if (esPagoEnEfectivo(tipo)) {
    return descuentoParaTarifaOperativa(base, MONTO_DESCUENTO_PAGO_EFECTIVO);
  }
  return 0;
}

interface DescuentosCobroEditorProps {
  activo: boolean;
  onActivoChange: (activo: boolean) => void;
  items: ItemDescuentoCobro[];
  onChange: (items: ItemDescuentoCobro[]) => void;
  descuentosDisponibles: ConceptoPreset[];
  tarifaRef: number;
  disabled?: boolean;
  /** Líneas del cobro múltiple (para elegir destino por descuento). */
  lineasCobro?: LineaCobroMultiple[];
  cobroMultiple?: boolean;
  /** Cobro simple con desglose: permite elegir adeudo total o un concepto. */
  elegirConceptoDestino?: boolean;
  /** Texto del resumen de base (adeudo / subtotal). */
  baseLabel?: string;
  baseMonto?: number;
  /** Neto a cobrar de referencia (p. ej. deuda total) para el resumen inferior. */
  montoNetoReferencia?: number;
  /** Línea preseleccionada al activar (p. ej. concepto elegido en paso 1). */
  lineaDescuentoDefaultId?: string | null;
  /** Desglose de la deuda total (para mostrar parcialidades). */
  partesDeudaTotal?: ReadonlyArray<{ label: string; monto: number }>;
}

export default function DescuentosCobroEditor({
  activo,
  onActivoChange,
  items,
  onChange,
  descuentosDisponibles,
  tarifaRef,
  disabled,
  lineasCobro = [],
  cobroMultiple = false,
  elegirConceptoDestino = false,
  baseLabel = 'Subtotal',
  baseMonto = 0,
  montoNetoReferencia,
  lineaDescuentoDefaultId = null,
  partesDeudaTotal = [],
}: DescuentosCobroEditorProps) {
  const totalDesc = totalDescuentosCobro(items);
  const referenciaNeto = montoNetoReferencia != null && montoNetoReferencia > 0 ? montoNetoReferencia : baseMonto;
  const aCobrar = Math.max(0, referenciaNeto - totalDesc);
  const lineasValidas = lineasCobro.filter(lineaCobroActiva);
  const mostrarSelectorDestino =
    lineasValidas.length > 0 && (cobroMultiple || elegirConceptoDestino);

  /** Base del %: concepto predefinido de la línea destino, no el cuadro «a pagar». */
  const baseParaItem = (item: ItemDescuentoCobro): number => {
    if (item.lineaId) {
      const linea = lineasCobro.find((l) => l.id === item.lineaId);
      if (linea) {
        const ref = montoReferenciaLineaCobro(linea);
        if (ref > 0) return ref;
      }
    }
    if (cobroMultiple && item.lineaId) {
      const linea = lineasCobro.find((l) => l.id === item.lineaId);
      if (linea) {
        const ref = montoReferenciaLineaCobro(linea);
        if (ref > 0) return ref;
      }
    }
    if (!cobroMultiple && lineasCobro[0] && !elegirConceptoDestino) {
      const ref = montoReferenciaLineaCobro(lineasCobro[0]);
      if (ref > 0) return ref;
    }
    return tarifaRef;
  };

  const patchItem = (id: string, patch: Partial<ItemDescuentoCobro>) => {
    onChange(items.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const aplicarTipo = (id: string, tipo: ConceptoPreset) => {
    const item = items.find((d) => d.id === id);
    const base = item ? baseParaItem(item) : tarifaRef;
    patchItem(id, {
      tipoDescuentoId: tipo.id,
      motivo: tipo.label,
      monto: montoInicialDescuento(tipo, base),
    });
  };

  const lineaDefaultDescuento = (): string | null => {
    if (
      lineaDescuentoDefaultId &&
      lineasValidas.some((l) => l.id === lineaDescuentoDefaultId)
    ) {
      return lineaDescuentoDefaultId;
    }
    return lineasValidas[0]?.id ?? null;
  };

  const agregar = () => {
    const tipoDefault = tipoDescuentoDefault(descuentosDisponibles);
    const lineaDefault = lineaDefaultDescuento();
    const base =
      lineaDefault != null
        ? montoReferenciaLineaCobro(
            lineasCobro.find((l) => l.id === lineaDefault) ?? lineasValidas[0]!
          )
        : tarifaRef;
    onChange([
      ...items,
      nuevoItemDescuentoCobro({
        tipoDescuentoId: tipoDefault?.id ?? '',
        motivo: CONCEPTO_DESCUENTO_DEFAULT,
        monto: montoInicialDescuento(tipoDefault, base || tarifaRef),
        lineaId: mostrarSelectorDestino ? lineaDefault : null,
      }),
    ]);
  };

  const activar = (checked: boolean) => {
    onActivoChange(checked);
    if (checked && items.length === 0) {
      const tipoDefault = tipoDescuentoDefault(descuentosDisponibles);
      const lineaDefault = mostrarSelectorDestino ? lineaDefaultDescuento() : null;
      const base =
        lineaDefault != null
          ? montoReferenciaLineaCobro(
              lineasCobro.find((l) => l.id === lineaDefault) ?? lineasValidas[0]!
            )
          : tarifaRef;
      onChange([
        nuevoItemDescuentoCobro({
          tipoDescuentoId: tipoDefault?.id ?? '',
          motivo: CONCEPTO_DESCUENTO_DEFAULT,
          monto: montoInicialDescuento(tipoDefault, base || tarifaRef),
          lineaId: lineaDefault,
        }),
      ]);
    }
    if (!checked) onChange([]);
  };

  if (descuentosDisponibles.length === 0) return null;

  return (
    <div className="rounded-xl border border-violet-100 bg-violet-50/60 p-3 space-y-2">
      <label className="flex items-center gap-2 text-xs text-violet-900 cursor-pointer font-medium">
        <input
          type="checkbox"
          checked={activo}
          disabled={disabled}
          onChange={(e) => activar(e.target.checked)}
          className="rounded border-violet-300"
        />
        Aplicar descuento{items.length > 1 ? 's' : ''} en este cobro
      </label>

      {activo && (
        <div className="space-y-3">
          {items.map((item, idx) => (
            <div
              key={item.id}
              className="rounded-lg border border-violet-100 bg-white/90 p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-violet-700">
                  Descuento {idx + 1}
                </p>
                {items.length > 1 ? (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onChange(items.filter((d) => d.id !== item.id))}
                    className="p-1 rounded-md text-red-600 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                    aria-label="Quitar descuento"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-1">
                {descuentosDisponibles.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => aplicarTipo(item.id, d)}
                    className={`px-2 py-1 rounded-full text-[10px] font-bold cursor-pointer disabled:opacity-50 ${
                      item.tipoDescuentoId === d.id
                        ? 'bg-violet-200 text-violet-950'
                        : 'bg-white text-gray-600 border border-violet-100'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="col-span-2 text-[9px] font-bold text-violet-700 uppercase">
                  Concepto
                  <input
                    value={item.motivo}
                    disabled={disabled}
                    onChange={(e) => patchItem(item.id, { motivo: e.target.value })}
                    placeholder={CONCEPTO_DESCUENTO_DEFAULT}
                    className="mt-1 w-full px-3 py-2 border border-violet-200 rounded-lg text-xs block bg-white"
                  />
                </label>
                <label
                  className={`text-[9px] font-bold text-violet-700 uppercase ${
                    mostrarSelectorDestino ? '' : 'col-span-2'
                  }`}
                >
                  Monto
                  <input
                    type="number"
                    min={0}
                    disabled={disabled}
                    value={item.monto || ''}
                    onChange={(e) =>
                      patchItem(item.id, {
                        monto: e.target.value === '' ? 0 : Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full px-3 py-2 border border-violet-200 rounded-lg text-xs font-bold block bg-white"
                  />
                </label>
                {mostrarSelectorDestino ? (
                  <label className="text-[9px] font-bold text-violet-700 uppercase">
                    Aplicar a
                    <select
                      disabled={disabled}
                      value={item.lineaId || lineasValidas[0]?.id || ''}
                      onChange={(e) => {
                        const lineaId = e.target.value || null;
                        const linea = lineasValidas.find((l) => l.id === lineaId);
                        const tipo = descuentosDisponibles.find(
                          (d) => d.id === item.tipoDescuentoId
                        );
                        const base = linea
                          ? montoReferenciaLineaCobro(linea)
                          : tarifaRef;
                        const sugerido = tipo
                          ? montoInicialDescuento(tipo, base || tarifaRef)
                          : undefined;
                        patchItem(item.id, {
                          lineaId,
                          ...(sugerido != null ? { monto: sugerido } : {}),
                        });
                      }}
                      className="mt-1 w-full px-2 py-2 border border-violet-200 rounded-lg text-xs font-bold block bg-white cursor-pointer"
                    >
                      {lineasValidas.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.concepto || 'Concepto'} · {formatMonto(montoReferenciaLineaCobro(l))}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {mostrarSelectorDestino &&
                (item.lineaId === LINEA_ADEUDO_TOTAL ||
                  (!item.lineaId && lineasValidas[0]?.id === LINEA_ADEUDO_TOTAL)) &&
                partesDeudaTotal.length > 0 ? (
                  <ul className="col-span-2 rounded-lg bg-white/70 border border-violet-100 px-2.5 py-1.5 space-y-0.5">
                    <li className="text-[9px] font-black uppercase tracking-wider text-violet-800/80">
                      Parcialidades de la deuda total
                    </li>
                    {partesDeudaTotal.map((p) => (
                      <li
                        key={`${p.label}-${p.monto}`}
                        className="flex justify-between gap-2 text-[10px] text-violet-950"
                      >
                        <span className="truncate">{p.label}</span>
                        <span className="font-semibold tabular-nums shrink-0">
                          {formatMonto(p.monto)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>
          ))}

          <button
            type="button"
            disabled={disabled}
            onClick={agregar}
            className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-violet-800 hover:text-violet-950 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Agregar otro descuento
          </button>

          {totalDesc > 0 && referenciaNeto > 0 ? (
            <div className="rounded-lg bg-white/80 border border-violet-100 px-3 py-2 text-xs text-violet-950">
              <p>
                {montoNetoReferencia != null && montoNetoReferencia > 0 && referenciaNeto !== baseMonto
                  ? `Deuda total ${formatMonto(referenciaNeto)}`
                  : (
                    <>
                      {baseLabel} <strong>{formatMonto(baseMonto)}</strong>
                    </>
                  )}
                {' − '}
                {itemsDescuentoLabel(items)}{' '}
                <strong className="text-violet-700">−{formatMonto(totalDesc)}</strong>
                {' = '}
                a cobrar <strong className="text-emerald-800">{formatMonto(aCobrar)}</strong>
              </p>
              {cobroMultiple || elegirConceptoDestino ? (
                <p className="text-[10px] text-violet-700 mt-0.5">
                  El % se calcula sobre el concepto elegido. Puedes editar el valor a pagar; eso no
                  cambia el descuento.
                </p>
              ) : (
                <p className="text-[10px] text-violet-700 mt-0.5">
                  El descuento usa la tarifa/adeudo predefinido. Puedes editar el monto a pagar
                  sin recalcular el descuento.
                </p>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

function itemsDescuentoLabel(items: ItemDescuentoCobro[]): string {
  const n = items.filter((d) => d.monto > 0).length;
  return n > 1 ? `descuentos (${n})` : 'descuento';
}
