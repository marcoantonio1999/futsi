/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Persistencia de deuda (con descuento) dentro del cobro en un solo paso.
 */

import { useState } from 'react';
import { FileText, Loader2, Save } from 'lucide-react';
import { ApiService } from '../api';
import type { DeudaCobro } from '../api/deudaCobroMappers';
import { deudaCobroCobrable } from '../api/deudaCobroMappers';
import type { CrearDeudaCobroPayload } from '../api/services/deudaCobroService';
import { formatMonto } from '../constants/pagos';

interface DeudaCobroFlujoProps {
  payload: CrearDeudaCobroPayload | null;
  deuda: DeudaCobro | null;
  onDeudaChange: (deuda: DeudaCobro | null) => void;
  disabled?: boolean;
  onError?: (msg: string) => void;
  onSaved?: (deuda: DeudaCobro) => void;
  /** Dentro de CobroDeudaAcordeon (sin caja exterior). */
  embedded?: boolean;
  /** El formulario coincide con la deuda guardada. */
  deudaSincronizada?: boolean;
  /** false = cobro sobre deuda existente; oculta el botón de guardar deuda. */
  requiereGuardarDeuda?: boolean;
  /** Solo actualizar descuento de deuda ya registrada (sin crear concepto nuevo). */
  soloActualizarDeuda?: boolean;
}

export default function DeudaCobroFlujo({
  payload,
  deuda,
  onDeudaChange,
  disabled,
  onError,
  onSaved,
  embedded,
  deudaSincronizada = true,
  requiereGuardarDeuda = true,
  soloActualizarDeuda = false,
}: DeudaCobroFlujoProps) {
  const [guardando, setGuardando] = useState(false);

  const guardarDeuda = async () => {
    if (!payload || disabled) return;
    setGuardando(true);
    try {
      const creada = await ApiService.crear(payload);
      onDeudaChange(creada);
      onSaved?.(creada);
    } catch (err: unknown) {
      onError?.(err instanceof Error ? err.message : 'No se pudo guardar la deuda.');
    } finally {
      setGuardando(false);
    }
  };

  const actualizarDescuento = async () => {
    if (!deuda || !payload || disabled) return;
    if ((payload.montoDescuento ?? 0) <= 0 && !payload.motivoDescuento) return;
    setGuardando(true);
    try {
      const actualizada = await ApiService.actualizarDescuento(deuda.id, {
        montoDescuento: payload.montoDescuento ?? 0,
        motivoDescuento: payload.motivoDescuento,
        tipoDescuentoId: payload.tipoDescuentoId ?? null,
      });
      onDeudaChange(actualizada);
      onSaved?.(actualizada);
    } catch (err: unknown) {
      onError?.(err instanceof Error ? err.message : 'No se pudo actualizar el descuento.');
    } finally {
      setGuardando(false);
    }
  };

  const descuentoCambio =
    deuda &&
    deudaSincronizada &&
    (deuda.estado === 'PENDIENTE' || deuda.estado === 'ABIERTO') &&
    payload &&
    (Math.abs((payload.montoDescuento ?? 0) - deuda.montoDescuento) > 0.009 ||
      (payload.motivoDescuento ?? '') !== (deuda.motivoDescuento ?? ''));

  const puedeActualizarDescuento = Boolean(
    deuda &&
      deudaCobroCobrable(deuda) &&
      payload &&
      (payload.montoDescuento ?? 0) > 0 &&
      descuentoCambio
  );

  const necesitaGuardar = Boolean(
    requiereGuardarDeuda && payload && (!deuda || !deudaSincronizada)
  );
  const descNeto = payload
    ? Math.max(0, payload.montoBruto - (payload.montoDescuento ?? 0))
    : 0;

  if (!payload) {
    return embedded ? (
      <p className="text-[11px] text-amber-800 bg-amber-50 rounded-lg px-3 py-2">
        Elige un concepto con monto para registrar la deuda.
      </p>
    ) : null;
  }

  const contenido = (
    <>
      {!embedded ? (
        <>
          <div className="flex items-center gap-2 text-sky-950">
            <FileText className="w-4 h-4 shrink-0" />
            <p className="text-xs font-bold">Concepto a cobrar</p>
          </div>
          <p className="text-[11px] text-sky-900/80">
            Referencia del concepto{payload.montoDescuento ? ' con descuento' : ''}. Al registrar el
            pago se guarda solo.
          </p>
        </>
      ) : null}

      <div className="rounded-lg border border-gray-100 bg-gray-50/90 px-3 py-2 text-[11px] text-gray-800 space-y-1">
        <p>
          <strong>{payload.conceptoTexto}</strong>
        </p>
        <p>
          Bruto <strong>{formatMonto(payload.montoBruto)}</strong>
          {(payload.montoDescuento ?? 0) > 0 ? (
            <>
              {' '}
              · desc. −{formatMonto(payload.montoDescuento ?? 0)} · neto{' '}
              <strong>{formatMonto(descNeto)}</strong>
            </>
          ) : (
            <>
              {' '}
              · neto <strong>{formatMonto(descNeto)}</strong>
            </>
          )}
        </p>
        {descNeto > 0 ? (
          <p className="text-[10px] font-semibold text-sky-900">
            Referencia a cobrar al guardar: <strong>{formatMonto(descNeto)}</strong>
          </p>
        ) : null}
      </div>

      {deuda && deudaSincronizada ? (
        <div className="rounded-lg border border-sky-100 bg-white/90 p-2 text-[11px] space-y-1">
          <p>
            Folio: <strong className="font-mono">{deuda.folio || deuda.id}</strong>
            {' · '}
            Estado: <strong>{deuda.estado}</strong>
          </p>
          <p>
            Pendiente <strong>{formatMonto(deuda.pendiente)}</strong>
          </p>
          {soloActualizarDeuda ? (
            <p className="text-[10px] text-violet-800 font-medium">
              Deuda registrada · aplica descuento arriba y actualízala aquí antes del pago.
            </p>
          ) : null}
          {puedeActualizarDescuento ? (
            <button
              type="button"
              disabled={guardando || disabled}
              onClick={() => void actualizarDescuento()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-violet-600 text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
            >
              {guardando ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
              Actualizar descuento en deuda
            </button>
          ) : null}
          {!deudaCobroCobrable(deuda) ? (
            <p className="text-emerald-700 font-medium">Deuda cubierta.</p>
          ) : null}
        </div>
      ) : null}

      {deuda && !deudaSincronizada ? (
        <p className="text-[10px] text-amber-800 font-medium">
          Cambiaste concepto o montos. Guarda de nuevo la deuda antes de cobrar.
        </p>
      ) : null}

      {necesitaGuardar ? (
        <div className="space-y-2">
          <p className="text-[10px] text-sky-900/90 bg-sky-50 rounded-lg px-3 py-2">
            Al pulsar <strong>Registrar pago</strong> se guarda este concepto automáticamente.
          </p>
          <button
            type="button"
            disabled={guardando || disabled || payload.montoBruto <= 0}
            onClick={() => void guardarDeuda()}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-sky-200 bg-white text-sky-900 text-[11px] font-bold cursor-pointer disabled:opacity-50 hover:bg-sky-50"
          >
            {guardando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {deuda && !deudaSincronizada ? 'Actualizar concepto ahora' : 'Preparar concepto ahora'}
          </button>
        </div>
      ) : null}
    </>
  );

  if (embedded) {
    return <div className="space-y-2">{contenido}</div>;
  }

  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 space-y-2">{contenido}</div>
  );
}

export { deudaCobroCobrable };
