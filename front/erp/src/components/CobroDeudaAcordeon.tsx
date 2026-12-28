/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cobro en un solo paso: concepto, descuento y monto a pagar.
 */

import type { ReactNode } from 'react';
import { Wallet } from 'lucide-react';
import type { DeudaCobro } from '../api/deudaCobroMappers';
import type { CrearDeudaCobroPayload } from '../api/services/deudaCobroService';
import { formatMonto } from '../constants/pagos';
import DeudaCobroFlujo from './DeudaCobroFlujo';

type Tone = 'sky' | 'emerald' | 'amber';

const TONE: Record<
  Tone,
  {
    border: string;
    header: string;
    body: string;
    hint: string;
  }
> = {
  sky: {
    border: 'border-sky-200',
    header: 'bg-sky-50 text-sky-950',
    body: 'border-sky-100 bg-white',
    hint: 'text-sky-900/80',
  },
  emerald: {
    border: 'border-emerald-200',
    header: 'bg-emerald-50 text-emerald-950',
    body: 'border-emerald-100 bg-white',
    hint: 'text-emerald-900/80',
  },
  amber: {
    border: 'border-amber-200',
    header: 'bg-amber-50 text-amber-950',
    body: 'border-amber-100 bg-white',
    hint: 'text-amber-900/80',
  },
};

function deudaListaParaPago(deuda: DeudaCobro | null | undefined): boolean {
  if (!deuda) return false;
  if (deuda.estado !== 'PENDIENTE' && deuda.estado !== 'ABIERTO') return false;
  if (deuda.pendiente > 0.009) return true;
  return (
    Math.max(0, Number(deuda.montoDescuento) || 0) > 0.009 &&
    Math.max(0, Number(deuda.montoPagado) || 0) <= 0.009
  );
}

export interface CobroDeudaAcordeonProps {
  /** Si false, solo muestra el bloque de pago (p. ej. abono a grupo abierto). */
  activo: boolean;
  payload: CrearDeudaCobroPayload | null;
  deuda: DeudaCobro | null;
  onDeudaChange: (deuda: DeudaCobro | null) => void;
  disabled?: boolean;
  onError?: (msg: string) => void;
  onDeudaGuardada?: (deuda: DeudaCobro) => void;
  pasoDeuda: ReactNode;
  pasoPago: ReactNode;
  tone?: Tone;
  /** false si el concepto/descuento cambió respecto a la deuda guardada. */
  deudaSincronizada?: boolean;
  /** Permite cobrar aunque no haya deuda nueva que guardar. */
  pagoHabilitado?: boolean;
  /** Deuda total pendiente (mensualidades + conceptos) para referencia. */
  referenciaPendiente?: number;
  /** Si false, oculta el botón guardar deuda (cobro sobre deuda ya registrada). */
  requiereGuardarDeuda?: boolean;
  /** Cobro sobre deuda existente (actualizar pago / descuento). */
  modoActualizarPago?: boolean;
  aplicarDescuento?: boolean;
  montoDescuento?: number;
  montoNetoConDescuento?: number;
  partesDeudaTotal?: ReadonlyArray<{ label: string; monto: number }>;
}

export default function CobroDeudaAcordeon({
  activo,
  payload,
  deuda,
  onDeudaChange,
  disabled,
  onError,
  onDeudaGuardada,
  pasoDeuda,
  pasoPago,
  tone = 'sky',
  deudaSincronizada = true,
  pagoHabilitado,
  referenciaPendiente,
  requiereGuardarDeuda = true,
  modoActualizarPago = false,
  aplicarDescuento = false,
  montoDescuento = 0,
  montoNetoConDescuento,
  partesDeudaTotal = [],
}: CobroDeudaAcordeonProps) {
  const styles = TONE[tone];

  const puedePagar = Boolean(
    pagoHabilitado ||
      (referenciaPendiente != null && referenciaPendiente > 0.009) ||
      (deudaListaParaPago(deuda) && deudaSincronizada)
  );
  const montoReferencia =
    referenciaPendiente != null && referenciaPendiente > 0
      ? referenciaPendiente
      : deuda?.pendiente ?? 0;
  const descuentoActivo = aplicarDescuento && montoDescuento > 0.009;
  const netoReferencia =
    descuentoActivo && montoNetoConDescuento != null
      ? Math.max(0, montoNetoConDescuento)
      : descuentoActivo
        ? Math.max(0, Math.round((montoReferencia - montoDescuento) * 100) / 100)
        : montoReferencia;

  const mostrarFlujoDeuda = Boolean(
    requiereGuardarDeuda || (modoActualizarPago && deuda && deudaListaParaPago(deuda))
  );

  if (!activo) {
    return <div className="space-y-3">{pasoPago}</div>;
  }

  return (
    <div className={`rounded-xl border overflow-hidden ${styles.border}`}>
      <div className={`px-4 py-3 ${styles.header}`}>
        <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wide">
          <Wallet className="w-4 h-4 shrink-0" />
          {modoActualizarPago ? 'Actualizar pago' : 'Registrar cobro'}
        </p>
        <p className={`mt-1 text-[11px] ${styles.hint}`}>
          Concepto, descuento y monto en un solo paso. Indica cuánto paga el cliente y confirma.
        </p>
      </div>

      <div className={`p-3 sm:p-4 space-y-4 border-t ${styles.body}`}>
        {pasoDeuda}

        {mostrarFlujoDeuda ? (
          <DeudaCobroFlujo
            payload={payload}
            deuda={deuda}
            deudaSincronizada={deudaSincronizada}
            requiereGuardarDeuda={requiereGuardarDeuda}
            soloActualizarDeuda={modoActualizarPago && !requiereGuardarDeuda}
            onDeudaChange={onDeudaChange}
            disabled={disabled}
            onError={onError}
            onSaved={onDeudaGuardada}
            embedded
          />
        ) : null}

        {puedePagar && montoReferencia > 0 ? (
          <div
            className={`rounded-xl border-2 px-4 py-3 space-y-2 ${styles.border} bg-gradient-to-br from-white to-gray-50/80`}
          >
            <p className="text-[10px] font-black uppercase tracking-wider opacity-80">
              {tone === 'amber' ? 'Deuda total del equipo' : 'Deuda total del alumno'}
            </p>
            {descuentoActivo ? (
              <>
                <div className="flex justify-between items-baseline gap-3 text-sm">
                  <span className="text-gray-600">Subtotal</span>
                  <span className="font-bold tabular-nums">{formatMonto(montoReferencia)}</span>
                </div>
                <div className="flex justify-between items-baseline gap-3 text-sm">
                  <span className="font-semibold text-violet-800">Descuento</span>
                  <span className="font-bold tabular-nums text-violet-700">
                    −{formatMonto(montoDescuento)}
                  </span>
                </div>
                <div className="pt-2 border-t border-gray-200/80 flex justify-between items-baseline gap-3">
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900">
                    Total a pagar
                  </span>
                  <span className="text-2xl font-black tabular-nums leading-none text-emerald-800">
                    {formatMonto(netoReferencia)}
                  </span>
                </div>
              </>
            ) : (
              <p className="text-2xl font-black tabular-nums leading-none">
                {formatMonto(montoReferencia)}
              </p>
            )}
            {partesDeudaTotal.length > 0 ? (
              <ul className="space-y-0.5 pt-1 border-t border-gray-100/80">
                <li className="text-[9px] font-black uppercase tracking-wider opacity-70 pb-0.5">
                  Parcialidades de la deuda
                </li>
                {partesDeudaTotal.map((p) => (
                  <li
                    key={`${p.label}-${p.monto}`}
                    className="flex justify-between gap-3 text-[10px] opacity-80"
                  >
                    <span className="truncate">{p.label}</span>
                    <span className="font-semibold tabular-nums shrink-0">
                      {formatMonto(p.monto)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {deuda && deudaListaParaPago(deuda) ? (
              <p className="text-[10px] opacity-75">
                Concepto activo: {deuda.conceptoTexto ?? deuda.concepto ?? 'Deuda'} · pendiente{' '}
                {formatMonto(deuda.pendiente)}
                {montoReferencia > deuda.pendiente + 0.009
                  ? ` · ${Math.round((deuda.pendiente / montoReferencia) * 100)}% de la deuda total`
                  : ''}
              </p>
            ) : null}
          </div>
        ) : deuda ? (
          <div
            className={`rounded-xl border-2 px-4 py-3 space-y-1 ${styles.border} bg-gradient-to-br from-white to-gray-50/80`}
          >
            <p className="text-[10px] font-black uppercase tracking-wider opacity-80">
              A cobrar (referencia)
            </p>
            <p className="text-2xl font-black tabular-nums leading-none">
              {formatMonto(deuda.pendiente)}
            </p>
            <p className="text-[10px] opacity-75">
              Deuda neto {formatMonto(deuda.montoNeto)}
              {(deuda.montoDescuento ?? 0) > 0
                ? ` · bruto ${formatMonto(deuda.montoBruto)} · desc. −${formatMonto(deuda.montoDescuento ?? 0)}`
                : ` · bruto ${formatMonto(deuda.montoBruto)}`}
            </p>
          </div>
        ) : null}

        {puedePagar ? (
          <div className="space-y-3 border-t border-gray-100 pt-3">{pasoPago}</div>
        ) : deuda && deudaListaParaPago(deuda) && !deudaSincronizada && requiereGuardarDeuda ? (
          <p className="text-[10px] text-amber-800 bg-amber-50 rounded-lg px-3 py-2">
            Guarda de nuevo la deuda para habilitar el cobro con los cambios actuales.
          </p>
        ) : (
          <p className={`text-[10px] ${styles.hint}`}>
            {tone === 'amber'
              ? 'Selecciona un equipo con deuda pendiente o guarda una deuda nueva para cobrar.'
              : 'Selecciona un alumno con deuda pendiente o guarda una deuda nueva para cobrar.'}
          </p>
        )}
      </div>
    </div>
  );
}

export { deudaListaParaPago };
