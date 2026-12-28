/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Banner de grupo de cobro abierto (abonos parciales / descuento pendiente de efectivo).
 */

import { Layers, X } from 'lucide-react';
import type { GrupoCobroCursoVerano } from '../api/cursoVeranoExtrasMappers';
import { formatMonto } from '../constants/pagos';

interface GrupoCobroBannerProps {
  grupo: GrupoCobroCursoVerano;
  onCerrar?: () => void;
  onContinuarAbono?: () => void;
}

export default function GrupoCobroBanner({
  grupo,
  onCerrar,
  onContinuarAbono,
}: GrupoCobroBannerProps) {
  const abierto = grupo.estado === 'ABIERTO';
  return (
    <div
      className={`rounded-xl border p-4 space-y-3 ${
        abierto
          ? 'border-amber-200 bg-amber-50/80'
          : 'border-emerald-200 bg-emerald-50/80'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2 min-w-0">
          <Layers
            className={`w-5 h-5 shrink-0 mt-0.5 ${abierto ? 'text-amber-700' : 'text-emerald-700'}`}
          />
          <div className="min-w-0">
            <p
              className={`text-sm font-black ${abierto ? 'text-amber-900' : 'text-emerald-900'}`}
            >
              {abierto ? 'Grupo de cobro abierto' : 'Grupo de cobro cubierto'}
            </p>
            <p
              className={`text-xs font-mono truncate ${
                abierto ? 'text-amber-800' : 'text-emerald-800'
              }`}
            >
              {grupo.folio || grupo.id}
            </p>
            <p className="text-xs text-gray-600 mt-1">
              {String(grupo.concepto)}
              {grupo.semana ? ` · sem. ${grupo.semana}` : ''}
            </p>
          </div>
        </div>
        {onCerrar ? (
          <button
            type="button"
            onClick={onCerrar}
            className="p-1 rounded-lg text-gray-500 hover:bg-white/80 cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
        <span className="text-gray-600">
          Subtotal: <strong className="text-gray-900">{formatMonto(grupo.montoBruto)}</strong>
        </span>
        {grupo.montoDescuento > 0 ? (
          <span className="text-gray-600">
            Descuento:{' '}
            <strong className="text-violet-700">−{formatMonto(grupo.montoDescuento)}</strong>
          </span>
        ) : null}
        <span className="text-gray-600">
          Total: <strong className="text-gray-900">{formatMonto(grupo.montoNeto)}</strong>
        </span>
        <span className="text-gray-600">
          Pagado: <strong className="text-gray-900">{formatMonto(grupo.montoPagado)}</strong>
        </span>
        <span className="text-gray-600">
          Pendiente:{' '}
          <strong className={grupo.pendiente > 0 ? 'text-amber-700' : 'text-emerald-700'}>
            {formatMonto(grupo.pendiente)}
          </strong>
        </span>
        {grupo.abonos && grupo.abonos.length > 0 ? (
          <span className="text-gray-600">
            Abonos: <strong className="text-gray-900">{grupo.abonos.length}</strong>
          </span>
        ) : null}
      </div>

      {abierto && onContinuarAbono ? (
        <button
          type="button"
          onClick={onContinuarAbono}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-black uppercase tracking-wider cursor-pointer"
        >
          Continuar abono
        </button>
      ) : null}
    </div>
  );
}
