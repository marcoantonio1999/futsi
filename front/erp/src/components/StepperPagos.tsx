/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Stepper visual para el flujo de cobros (academia / curso de verano / torneos / renta).
 */

import { Check } from 'lucide-react';

export type PasoStepperPagos = 1 | 2 | 3;

export interface StepperPagosPaso {
  id: PasoStepperPagos;
  titulo: string;
  descripcion?: string;
}

const PASOS_DEFAULT: StepperPagosPaso[] = [
  { id: 1, titulo: 'Alumno', descripcion: 'Buscar o registrar' },
  { id: 2, titulo: 'Cobro', descripcion: 'Conceptos y descuentos' },
  { id: 3, titulo: 'Listo', descripcion: 'Comprobante e historial' },
];

export type AcentoStepperPagos = 'academia' | 'verano' | 'torneo' | 'renta';

interface StepperPagosProps {
  pasoActivo: PasoStepperPagos;
  pasos?: StepperPagosPaso[];
  /** Acento visual: academia (verde), verano/torneo (ámbar), renta (teal). */
  acento?: AcentoStepperPagos;
  className?: string;
}

function esAmbar(acento: AcentoStepperPagos): boolean {
  return acento === 'verano' || acento === 'torneo';
}

function esTeal(acento: AcentoStepperPagos): boolean {
  return acento === 'renta';
}

export default function StepperPagos({
  pasoActivo,
  pasos = PASOS_DEFAULT,
  acento = 'academia',
  className = '',
}: StepperPagosProps) {
  const ambar = esAmbar(acento);
  const teal = esTeal(acento);
  const activoCls = teal
    ? 'bg-teal-600 text-white border-teal-600'
    : ambar
      ? 'bg-amber-500 text-white border-amber-500'
      : 'bg-betis-green text-white border-betis-green';
  const hechoCls = teal
    ? 'bg-teal-100 text-teal-800 border-teal-300'
    : ambar
      ? 'bg-amber-100 text-amber-800 border-amber-300'
      : 'bg-emerald-100 text-emerald-800 border-emerald-300';
  const lineaHecha = teal ? 'bg-teal-300' : ambar ? 'bg-amber-300' : 'bg-emerald-300';
  const textoActivo = teal ? 'text-teal-900' : ambar ? 'text-amber-900' : 'text-emerald-950';

  return (
    <nav aria-label="Pasos del cobro" className={`w-full ${className}`}>
      <ol className="flex items-stretch gap-0 sm:gap-1">
        {pasos.map((paso, idx) => {
          const hecho = paso.id < pasoActivo;
          const activo = paso.id === pasoActivo;
          return (
            <li key={paso.id} className="flex-1 flex items-center min-w-0">
              <div className="flex flex-col items-center text-center gap-1.5 min-w-0 w-full px-0.5">
                <span
                  className={`flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 text-sm font-black shrink-0 transition ${
                    activo
                      ? activoCls
                      : hecho
                        ? hechoCls
                        : 'bg-white text-gray-400 border-gray-200'
                  }`}
                >
                  {hecho ? <Check className="w-4 h-4 sm:w-5 sm:h-5" strokeWidth={3} /> : paso.id}
                </span>
                <div className="min-w-0 w-full">
                  <p
                    className={`text-[11px] sm:text-xs font-bold truncate ${
                      activo ? textoActivo : hecho ? 'text-gray-700' : 'text-gray-400'
                    }`}
                  >
                    {paso.titulo}
                  </p>
                  {paso.descripcion ? (
                    <p className="hidden sm:block text-[10px] text-gray-500 truncate">
                      {paso.descripcion}
                    </p>
                  ) : null}
                </div>
              </div>
              {idx < pasos.length - 1 ? (
                <div
                  className={`hidden sm:block h-0.5 w-4 lg:w-8 shrink-0 rounded-full mx-1 ${
                    paso.id < pasoActivo ? lineaHecha : 'bg-gray-200'
                  }`}
                  aria-hidden
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
