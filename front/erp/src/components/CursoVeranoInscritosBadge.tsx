/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Users, CalendarDays } from 'lucide-react';
import type { CursoVerano } from '../api/cursosVeranoMappers';

type Accent = 'green' | 'red' | 'amber';
type Size = 'sm' | 'lg';

interface CursoVeranoInscritosBadgeProps {
  total: number;
  semanal: number;
  diario: number;
  size?: Size;
  accent?: Accent;
  /** Para cabeceras oscuras (pagos / egresos). */
  onDark?: boolean;
  className?: string;
}

const ACCENT_STYLES: Record<
  Accent,
  { border: string; bg: string; icon: string; total: string; label: string; chip: string }
> = {
  green: {
    border: 'border-emerald-200',
    bg: 'bg-gradient-to-br from-emerald-50 to-white',
    icon: 'bg-betis-green text-white',
    total: 'text-betis-dark',
    label: 'text-emerald-700',
    chip: 'bg-emerald-100/80 text-emerald-800',
  },
  red: {
    border: 'border-rose-200',
    bg: 'bg-gradient-to-br from-rose-50 to-white',
    icon: 'bg-red-600 text-white',
    total: 'text-red-900',
    label: 'text-rose-700',
    chip: 'bg-rose-100/80 text-rose-800',
  },
  amber: {
    border: 'border-amber-200',
    bg: 'bg-gradient-to-br from-amber-50 to-white',
    icon: 'bg-amber-500 text-white',
    total: 'text-amber-950',
    label: 'text-amber-800',
    chip: 'bg-amber-100/80 text-amber-900',
  },
};

const DARK_STYLES = {
  border: 'border-amber-200/40',
  bg: 'bg-orange-900/35',
  icon: 'bg-white/20 text-amber-100 border border-white/25',
  total: 'text-white',
  label: 'text-amber-100',
  chip: 'bg-white/15 text-amber-50 border border-white/20',
};

export function inscritosDeCurso(curso: CursoVerano) {
  return {
    total: curso.inscritos,
    semanal: curso.inscritosSemanal,
    diario: curso.inscritosDiario,
  };
}

export default function CursoVeranoInscritosBadge({
  total,
  semanal,
  diario,
  size = 'lg',
  accent = 'green',
  onDark = false,
  className = '',
}: CursoVeranoInscritosBadgeProps) {
  const s = onDark ? DARK_STYLES : ACCENT_STYLES[accent];
  const isLg = size === 'lg';

  return (
    <div
      className={`rounded-2xl border-2 ${s.border} ${s.bg} ${
        isLg ? 'px-5 py-4 min-w-[148px]' : 'px-3 py-2'
      } ${className}`}
      title="Alumnos inscritos en el curso"
    >
      <div className="flex items-center gap-3">
        <div
          className={`${s.icon} rounded-xl flex items-center justify-center shrink-0 ${
            isLg ? 'w-11 h-11' : 'w-8 h-8'
          }`}
        >
          <Users className={isLg ? 'w-5 h-5' : 'w-4 h-4'} />
        </div>
        <div>
          <p
            className={`font-black leading-none tabular-nums ${s.total} ${
              isLg ? 'text-4xl' : 'text-2xl'
            }`}
          >
            {total}
          </p>
          <p
            className={`uppercase font-bold tracking-wider ${s.label} ${
              isLg ? 'text-[10px] mt-1' : 'text-[9px] mt-0.5'
            }`}
          >
            {total === 1 ? 'Inscrito' : 'Inscritos'}
          </p>
        </div>
      </div>
      <div className={`flex flex-wrap gap-1.5 ${isLg ? 'mt-3' : 'mt-2'}`}>
        <span
          className={`inline-flex items-center gap-1 rounded-lg font-bold ${s.chip} ${
            isLg ? 'text-[10px] px-2 py-1' : 'text-[9px] px-1.5 py-0.5'
          }`}
        >
          <CalendarDays className="w-3 h-3 opacity-70" />
          {semanal} semanal{semanal !== 1 ? 'es' : ''}
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-lg font-bold ${s.chip} ${
            isLg ? 'text-[10px] px-2 py-1' : 'text-[9px] px-1.5 py-0.5'
          }`}
        >
          <CalendarDays className="w-3 h-3 opacity-70" />
          {diario} diario{diario !== 1 ? 's' : ''}
        </span>
      </div>
    </div>
  );
}
