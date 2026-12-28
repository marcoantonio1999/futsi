/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ArrowUpDown } from 'lucide-react';
import {
  ORDEN_HISTORIAL_OPCIONES,
  type OrdenHistorial,
} from '../utils/ordenHistorial';

interface SelectorOrdenHistorialProps {
  value: OrdenHistorial;
  onChange: (orden: OrdenHistorial) => void;
  className?: string;
}

export default function SelectorOrdenHistorial({
  value,
  onChange,
  className = '',
}: SelectorOrdenHistorialProps) {
  return (
    <label
      className={`inline-flex items-center gap-1.5 text-[10px] font-bold text-gray-500 ${className}`}
    >
      <ArrowUpDown className="w-3 h-3 text-gray-400 shrink-0" />
      <span className="sr-only sm:not-sr-only uppercase tracking-wide">Orden</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as OrdenHistorial)}
        className="border border-gray-200 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-gray-700 cursor-pointer focus:outline-none focus:border-gray-400"
      >
        {ORDEN_HISTORIAL_OPCIONES.map((op) => (
          <option key={op.id} value={op.id}>
            {op.label}
          </option>
        ))}
      </select>
    </label>
  );
}
