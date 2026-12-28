/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { UserRound } from 'lucide-react';
import { resolveMediaUrl } from '../utils/mediaUrl';

interface AlumnoAvatarProps {
  nombre: string;
  fotoUrl?: string | null;
  size?: number;
  className?: string;
}

function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

export default function AlumnoAvatar({
  nombre,
  fotoUrl,
  size = 32,
  className = '',
}: AlumnoAvatarProps) {
  const [imgError, setImgError] = useState(false);
  const src = resolveMediaUrl(fotoUrl);
  const showImage = Boolean(src) && !imgError;

  return (
    <div
      className={`shrink-0 rounded-full overflow-hidden border border-gray-200 bg-emerald-50 flex items-center justify-center ${className}`}
      style={{ width: size, height: size }}
      title={nombre}
    >
      {showImage ? (
        <img
          src={src!}
          alt={nombre}
          className="w-full h-full object-cover"
          loading="lazy"
          onError={() => setImgError(true)}
        />
      ) : (
        <span
          className="font-black text-betis-green leading-none select-none"
          style={{ fontSize: Math.max(9, Math.round(size * 0.32)) }}
        >
          {iniciales(nombre) || <UserRound className="w-3.5 h-3.5 text-betis-green/70" />}
        </span>
      )}
    </div>
  );
}
