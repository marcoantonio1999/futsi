/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Paso final del flujo de egresos: confirmación, imprimir comprobante u otro gasto.
 */

import { useState } from 'react';
import { Printer, PlusCircle, Loader2, CheckCircle2 } from 'lucide-react';
import type { AcentoStepperPagos } from './StepperPagos';

interface PasoPostGastoAccionesProps {
  titulo?: string;
  descripcion: string;
  onImprimir: () => Promise<void> | void;
  onOtroGasto: () => void;
  acento?: AcentoStepperPagos;
}

function esAmbar(acento: AcentoStepperPagos): boolean {
  return acento === 'verano' || acento === 'torneo';
}

export default function PasoPostGastoAcciones({
  titulo = 'Egreso registrado',
  descripcion,
  onImprimir,
  onOtroGasto,
  acento = 'academia',
}: PasoPostGastoAccionesProps) {
  const [imprimiendo, setImprimiendo] = useState(false);
  const ambar = esAmbar(acento);
  const btnPrimary = ambar
    ? 'bg-amber-500 hover:bg-amber-600'
    : 'bg-red-600 hover:bg-red-700';
  const ring = ambar
    ? 'border-amber-200 bg-amber-50/80'
    : 'border-red-200 bg-red-50/80';
  const iconBg = ambar ? 'bg-amber-500' : 'bg-red-600';

  return (
    <div className={`rounded-2xl border-2 ${ring} p-5 sm:p-6 space-y-4`}>
      <div className="flex items-start gap-3">
        <span
          className={`flex items-center justify-center w-11 h-11 rounded-2xl text-white shrink-0 ${iconBg}`}
        >
          <CheckCircle2 className="w-6 h-6" />
        </span>
        <div className="min-w-0">
          <p className="text-lg font-bold text-gray-900">{titulo}</p>
          <p className="text-sm text-gray-600 mt-0.5">{descripcion}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
        <button
          type="button"
          onClick={onOtroGasto}
          className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl border-2 border-gray-200 bg-white text-gray-800 font-bold text-sm hover:bg-gray-50 cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" />
          Registrar otro egreso
        </button>
      </div>
    </div>
  );
}
