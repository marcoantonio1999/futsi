/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Desglose de pagos y adeudo en la hoja del equipo (torneos).
 */

import { CheckCircle2 } from 'lucide-react';
import type { HojaEquipoTorneo } from '../types';
import { formatDia, formatMonto } from '../constants/pagos';
import { buildAdeudoTicketTorneo, buildPagosDesgloseTorneo, listarAdelantosSemanasTorneo } from '../utils/torneoTicket';

interface DesgloseFinancieroTorneoProps {
  hoja: HojaEquipoTorneo;
}

export default function DesgloseFinancieroTorneo({ hoja }: DesgloseFinancieroTorneoProps) {
  const pagos = buildPagosDesgloseTorneo(hoja);
  const adeudo = buildAdeudoTicketTorneo(hoja);
  const totalPagado = pagos.reduce((s, p) => s + p.montoNeto, 0);
  const esSemanal = hoja.resumenFinanciero.tipoPago === 'SEMANAL';
  const adelantos =
    hoja.resumenFinanciero.tipoPago === 'SEMANAL'
      ? listarAdelantosSemanasTorneo(hoja.resumenFinanciero)
      : [];

  return (
    <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/40 to-white p-5 lg:p-6 space-y-4">
      <p className="text-xs font-black uppercase text-amber-900 tracking-wider">
        Desglose de pagos y adeudo
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-2 min-w-0">
          <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wide">
            Pagos registrados
          </p>
          {pagos.length === 0 ? (
            <p className="text-xs text-gray-400 italic">Aún no hay pagos registrados.</p>
          ) : (
            <ul className="space-y-1.5 rounded-xl border border-gray-100 bg-white divide-y divide-gray-50">
              {pagos.map((p) => (
                <li
                  key={p.id}
                  className="flex items-start justify-between gap-3 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-800 truncate">{p.concepto}</p>
                    <p className="text-[10px] text-gray-400 font-mono mt-0.5">
                      {formatDia(p.fecha)}
                      {p.montoDescuento > 0
                        ? ` · Desc. −${formatMonto(p.montoDescuento)}`
                        : ''}
                    </p>
                  </div>
                  <span className="font-black text-emerald-700 shrink-0">
                    {formatMonto(p.montoNeto)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {pagos.length > 0 ? (
            <p className="text-[10px] text-gray-500 text-right pt-1">
              Total cobrado:{' '}
              <strong className="text-emerald-800">{formatMonto(totalPagado)}</strong>
            </p>
          ) : null}
        </div>

        <div className="space-y-2 min-w-0">
          <p className="text-[10px] font-bold text-red-700 uppercase tracking-wide">
            {esSemanal ? 'Adeudo por semana' : 'Adeudo pendiente'}
          </p>
          {adeudo.adeudoPendiente > 0 ? (
            <>
              <ul className="space-y-1.5 rounded-xl border border-red-100 bg-red-50/30 divide-y divide-red-100/60">
                {adeudo.adeudoDetalle.map((d) => (
                  <li
                    key={d.mes}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <span className="text-gray-800 font-medium min-w-0 truncate">
                      {d.mesLabel ?? d.mes}
                    </span>
                    <span className="font-black text-red-700 shrink-0">
                      {formatMonto(d.monto)}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-[10px] text-red-800 text-right pt-1 font-bold">
                Total adeudo: {formatMonto(adeudo.adeudoPendiente)}
              </p>
            </>
          ) : (
            <p className="text-xs text-emerald-700 flex items-center gap-1.5 font-semibold px-1">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {esSemanal ? 'Sin adeudo de semanas vencidas' : 'Sin adeudo pendiente'}
            </p>
          )}

          {adelantos.length > 0 ? (
            <div className="pt-3 space-y-2">
              <p className="text-[10px] font-bold text-emerald-800 uppercase tracking-wide">
                Adelantos (semanas futuras)
              </p>
              <ul className="space-y-1.5 rounded-xl border border-emerald-100 bg-emerald-50/50 divide-y divide-emerald-100/60">
                {adelantos.map((a) => (
                  <li
                    key={`adelanto-${a.numero}`}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <span className="text-emerald-900 font-medium min-w-0 truncate">
                      {a.etiqueta}
                      {a.completo ? '' : ' · parcial'}
                    </span>
                    <span className="font-black text-emerald-700 shrink-0">
                      {formatMonto(a.monto)}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-[10px] text-emerald-800/90">
                Al llegar cada semana solo se cobra la diferencia respecto al adelanto.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
