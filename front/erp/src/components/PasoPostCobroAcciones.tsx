/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Paso 3 del stepper de cobros: imprimir comprobante o continuar con otro cobro.
 */

import { useState } from 'react';
import { Printer, UserRound, RotateCcw, Loader2, CheckCircle2 } from 'lucide-react';
import type { ReactNode } from 'react';
import type { AcentoStepperPagos } from './StepperPagos';

interface PasoPostCobroAccionesProps {
  nombrePersona: string;
  /** Imprime / abre la última nota de pago disponible. */
  onImprimir: () => Promise<void> | void;
  /** Volver al paso de cobro con la misma persona. */
  onCobrarOtraVez?: () => void;
  /** Limpiar y buscar / registrar otra persona. */
  onOtroAlumno: () => void;
  /** Contenido bajo las acciones (notas + historial). */
  children?: ReactNode;
  acento?: AcentoStepperPagos;
  /** Texto del botón de cambiar persona (default: Otro alumno). */
  labelOtro?: string;
  /** Texto del botón de otro cobro (default: Otro pago al mismo alumno). */
  labelCobrarOtraVez?: string;
}

function esAmbar(acento: AcentoStepperPagos): boolean {
  return acento === 'verano' || acento === 'torneo';
}

function esTeal(acento: AcentoStepperPagos): boolean {
  return acento === 'renta';
}

export default function PasoPostCobroAcciones({
  nombrePersona,
  onImprimir,
  onCobrarOtraVez,
  onOtroAlumno,
  children,
  acento = 'academia',
  labelOtro = 'Otro alumno',
  labelCobrarOtraVez = 'Otro pago al mismo alumno',
}: PasoPostCobroAccionesProps) {
  const [imprimiendo, setImprimiendo] = useState(false);
  const ambar = esAmbar(acento);
  const teal = esTeal(acento);
  const btnPrimary = teal
    ? 'bg-teal-600 hover:bg-teal-700'
    : ambar
      ? 'bg-amber-500 hover:bg-amber-600'
      : 'bg-betis-green hover:bg-emerald-700';
  const ring = teal
    ? 'border-teal-200 bg-teal-50/80'
    : ambar
      ? 'border-amber-200 bg-amber-50/80'
      : 'border-emerald-200 bg-emerald-50/80';
  const iconBg = teal ? 'bg-teal-600' : ambar ? 'bg-amber-500' : 'bg-betis-green';

  return (
    <div className="space-y-5 w-full">
      <div className={`rounded-2xl border-2 ${ring} p-5 sm:p-6 space-y-4`}>
        <div className="flex items-start gap-3">
          <span
            className={`flex items-center justify-center w-11 h-11 rounded-2xl text-white shrink-0 ${iconBg}`}
          >
            <CheckCircle2 className="w-6 h-6" />
          </span>
          <div className="min-w-0">
            <p className="text-lg font-bold text-gray-900">Pago registrado</p>
            <p className="text-sm text-gray-600 mt-0.5">
              Cobro de <strong>{nombrePersona}</strong> guardado. Puedes imprimir el comprobante o
              continuar.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={imprimiendo}
            onClick={() => {
              setImprimiendo(true);
              void Promise.resolve(onImprimir()).finally(() => setImprimiendo(false));
            }}
            className={`flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl text-white font-bold text-sm cursor-pointer disabled:opacity-60 ${btnPrimary}`}
          >
            {imprimiendo ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Printer className="w-4 h-4" />
            )}
            Imprimir comprobante
          </button>
          {onCobrarOtraVez ? (
            <button
              type="button"
              onClick={onCobrarOtraVez}
              className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl border-2 border-gray-200 bg-white text-gray-800 font-bold text-sm hover:bg-gray-50 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              {labelCobrarOtraVez}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onOtroAlumno}
            className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl border-2 border-gray-200 bg-white text-gray-800 font-bold text-sm hover:bg-gray-50 cursor-pointer"
          >
            <UserRound className="w-4 h-4" />
            {labelOtro}
          </button>
        </div>
      </div>

      {children}
    </div>
  );
}
