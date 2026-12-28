/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { APP_NAME, APP_TAGLINE } from '../constants/brand';

interface BrandLogoProps {
  /** Tamaño compacto para header. */
  compact?: boolean;
  /** Variante sobre fondo oscuro (sidebar login). */
  inverted?: boolean;
  className?: string;
}

export default function BrandLogo({ compact = false, inverted = false, className = '' }: BrandLogoProps) {
  const markSize = compact ? 'w-9 h-9 text-sm' : 'w-11 h-11 text-base';
  const titleClass = compact ? 'text-base' : 'text-xl';
  const markBg = inverted
    ? 'bg-white/10 border-white/20 text-white'
    : 'bg-slate-900 border-slate-200 text-white';
  const titleColor = inverted ? 'text-white' : 'text-slate-900';
  const tagColor = inverted ? 'text-slate-300' : 'text-slate-500';

  return (
    <div className={`flex items-center gap-3 min-w-0 ${className}`}>
      <div
        className={`${markSize} shrink-0 rounded-xl border flex items-center justify-center font-bold tracking-tight shadow-sm ${markBg}`}
        aria-hidden
      >
        B
      </div>
      <div className="min-w-0">
        <p className={`${titleClass} font-semibold tracking-tight leading-none truncate ${titleColor}`}>
          {APP_NAME}
        </p>
        {!compact && (
          <p className={`text-[10px] font-medium uppercase tracking-[0.14em] mt-1 truncate ${tagColor}`}>
            {APP_TAGLINE}
          </p>
        )}
      </div>
    </div>
  );
}
