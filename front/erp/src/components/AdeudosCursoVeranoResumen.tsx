/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Resumen de adeudos: pagos realizados y periodos pendientes (engloba semanas/días).
 */

import type { AdeudosInscritoCursoVerano, LineaAdeudoCursoVerano } from '../api/cursoVeranoExtrasMappers';
import { formatMonto } from '../constants/pagos';
import {
  etiquetaRangoDias,
  etiquetaSemanaHabil,
  formatDiaMes,
} from '../utils/cursoVeranoPeriodoCobro';
import { saldoPositivoCursoVerano } from '../utils/cursoVeranoCobros';

interface AdeudosCursoVeranoResumenProps {
  adeudos: AdeudosInscritoCursoVerano;
  esDiario?: boolean;
}

function etiquetaPeriodoLinea(linea: LineaAdeudoCursoVerano, esDiario: boolean): string {
  if (esDiario && linea.fecha) return formatDiaMes(linea.fecha);
  if (!esDiario && linea.semana) {
    return /^\d{4}-W\d{2}$/i.test(linea.semana)
      ? etiquetaSemanaHabil(linea.semana)
      : linea.semana;
  }
  if (linea.fecha) return formatDiaMes(linea.fecha);
  return String(linea.concepto || 'Periodo');
}

function LineaPendiente({ linea }: { linea: LineaAdeudoCursoVerano }) {
  const desc = linea.descuentos ?? 0;
  const neto = linea.montoAPagar ?? linea.pendiente;
  const bruto = Math.max(linea.pendiente, Math.max(0, linea.precio - linea.pagado));

  if (neto <= 0 && linea.pagado <= 0) return null;

  if (neto > 0 && linea.pagado > 0 && linea.pagado < linea.precio) {
    return (
      <div className="text-sm mt-1 space-y-0.5">
        <p className="text-amber-700 font-medium">
          Pago parcial: {formatMonto(linea.pagado)} de {formatMonto(linea.precio)}
        </p>
        {desc > 0 && (
          <p className="text-violet-700 font-semibold">Descuentos: −{formatMonto(desc)}</p>
        )}
        <p className="text-red-600 font-bold">A pagar: {formatMonto(neto)}</p>
      </div>
    );
  }

  if (neto <= 0) return null;

  if (desc > 0) {
    return (
      <div className="text-sm mt-1 space-y-0.5">
        <p className="text-gray-600">Bruto: {formatMonto(bruto)}</p>
        <p className="text-violet-700 font-semibold">Descuentos: −{formatMonto(desc)}</p>
        <p className="text-red-600 font-bold">A pagar: {formatMonto(neto)}</p>
      </div>
    );
  }

  return (
    <p className="text-sm text-red-600 font-semibold mt-1">
      Falta por pagar: {formatMonto(neto)}
    </p>
  );
}

export default function AdeudosCursoVeranoResumen({
  adeudos,
  esDiario = false,
}: AdeudosCursoVeranoResumenProps) {
  const brutoInsc = adeudos.inscripcion?.pendiente ?? 0;
  const brutoCuota = adeudos.cuotaActual?.pendiente ?? 0;
  const brutoTotal = adeudos.totalFalta ?? brutoInsc + brutoCuota;
  const netoInsc = adeudos.inscripcion?.montoAPagar ?? brutoInsc;
  const netoCuota = adeudos.cuotaActual?.montoAPagar ?? brutoCuota;
  const netoTotal = adeudos.montoAPagar ?? netoInsc + netoCuota;
  const descTotal =
    adeudos.totalDescuentos ?? (brutoTotal > netoTotal ? brutoTotal - netoTotal : 0);
  const saldo = saldoPositivoCursoVerano(adeudos);
  const unidadLabel = esDiario ? 'día(s)' : 'semana(s)';

  const periodos = (adeudos.lineas ?? []).filter(
    (l) =>
      String(l.concepto).toUpperCase() === 'SEMANAL' ||
      String(l.concepto).toUpperCase() === 'DIARIO' ||
      l.semana ||
      l.fecha
  );
  const periodosPagados = periodos.filter(
    (l) => l.cubierto || (l.montoAPagar ?? l.pendiente) <= 0
  );
  const periodosPendientes = periodos.filter(
    (l) => !l.cubierto && (l.montoAPagar ?? l.pendiente) > 0
  );
  const totalPagadoPeriodos = periodos.reduce((s, l) => s + Math.max(0, l.pagado), 0);
  const totalPendientePeriodos = periodosPendientes.reduce(
    (s, l) => s + Math.max(0, l.montoAPagar ?? l.pendiente),
    0
  );

  const rangoPagado =
    periodosPagados.length > 0
      ? (() => {
          const refs = periodosPagados
            .map((l) => (esDiario ? l.fecha : l.semana) || '')
            .filter(Boolean)
            .sort();
          if (refs.length === 0) return null;
          const primero = periodosPagados.find(
            (l) => (esDiario ? l.fecha : l.semana) === refs[0]
          );
          const ultimo = periodosPagados.find(
            (l) => (esDiario ? l.fecha : l.semana) === refs[refs.length - 1]
          );
          if (!primero || !ultimo) return null;
          if (esDiario && primero.fecha && ultimo.fecha) {
            return etiquetaRangoDias(primero.fecha, ultimo.fecha);
          }
          if (!esDiario && primero.semana && ultimo.semana) {
            const a = etiquetaSemanaHabil(primero.semana);
            const b = etiquetaSemanaHabil(ultimo.semana);
            return a === b ? a : `${a} → ${b}`;
          }
          return null;
        })()
      : null;

  return (
    <div className="space-y-4 text-base">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-xl bg-emerald-50/80 border border-emerald-100 px-4 py-3">
          <p className="text-[10px] uppercase font-black text-emerald-800 tracking-wider mb-1">
            Pagos realizados
          </p>
          <p className="font-bold text-emerald-950 text-lg">
            {formatMonto(
              Math.max(
                totalPagadoPeriodos,
                (adeudos.inscripcion?.pagado ?? 0) + (adeudos.cuotaActual?.pagado ?? 0)
              )
            )}
          </p>
          {periodosPagados.length > 0 && (
            <p className="text-xs text-emerald-800 mt-1">
              {periodosPagados.length} {unidadLabel} cubierto(s)
              {rangoPagado ? ` · ${rangoPagado}` : ''}
            </p>
          )}
          {adeudos.inscripcion && adeudos.inscripcion.pagado > 0 && (
            <p className="text-xs text-emerald-700 mt-0.5">
              Inscripción: {formatMonto(adeudos.inscripcion.pagado)}
              {adeudos.inscripcion.precio > 0
                ? ` de ${formatMonto(adeudos.inscripcion.precio)}`
                : ''}
            </p>
          )}
        </div>
        <div className="rounded-xl bg-red-50/80 border border-red-100 px-4 py-3">
          <p className="text-[10px] uppercase font-black text-red-800 tracking-wider mb-1">
            Por pagar
          </p>
          <p className="font-bold text-red-950 text-lg">
            {formatMonto(
              Math.max(
                netoTotal,
                totalPendientePeriodos +
                  (adeudos.inscripcion && (adeudos.inscripcion.montoAPagar ?? adeudos.inscripcion.pendiente) > 0
                    ? adeudos.inscripcion.montoAPagar ?? adeudos.inscripcion.pendiente
                    : 0)
              )
            )}
          </p>
          {periodosPendientes.length > 0 && (
            <p className="text-xs text-red-800 mt-1">
              {periodosPendientes.length} {unidadLabel} con saldo
            </p>
          )}
        </div>
      </div>

      {adeudos.inscripcion && (adeudos.inscripcion.precio > 0 || adeudos.inscripcion.pagado > 0) && (
        <div className="rounded-xl bg-gray-50 px-4 py-3 border border-gray-100">
          <p className="text-xs uppercase font-bold text-gray-500 mb-1">Inscripción</p>
          <p className="font-bold text-gray-900">
            {formatMonto(adeudos.inscripcion.pagado)} de {formatMonto(adeudos.inscripcion.precio)}
          </p>
          <LineaPendiente linea={adeudos.inscripcion} />
        </div>
      )}

      {periodos.length > 0 ? (
        <div className="rounded-xl border border-gray-100 overflow-hidden">
          <p className="text-[10px] uppercase font-black text-gray-500 tracking-wider px-3 py-2 bg-gray-50 border-b border-gray-100">
            Detalle por {esDiario ? 'día' : 'semana'}
          </p>
          <ul className="divide-y divide-gray-50 max-h-56 overflow-y-auto">
            {periodos.map((l, idx) => {
              const neto = l.montoAPagar ?? l.pendiente;
              const ok = l.cubierto || neto <= 0;
              return (
                <li
                  key={`${l.semana || l.fecha || l.concepto}-${idx}`}
                  className="px-3 py-2 flex items-start justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-800">
                      {etiquetaPeriodoLinea(l, esDiario)}
                    </p>
                    <p className="text-xs text-gray-500">
                      {formatMonto(l.pagado)} / {formatMonto(l.precio)}
                    </p>
                  </div>
                  {ok ? (
                    <span className="shrink-0 text-[10px] font-black uppercase tracking-wide text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                      Pagado
                    </span>
                  ) : (
                    <span className="shrink-0 text-xs font-bold text-red-700">
                      Falta {formatMonto(neto)}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : adeudos.cuotaActual ? (
        <div className="rounded-xl bg-gray-50 px-4 py-3 border border-gray-100">
          <p className="text-xs uppercase font-bold text-gray-500 mb-1">
            Cuota {esDiario ? 'diaria' : 'semanal'}
            {adeudos.cuotaActual.semana ? (
              <span className="font-normal normal-case text-gray-400 ml-1">
                ·{' '}
                {esDiario
                  ? formatDiaMes(adeudos.cuotaActual.semana)
                  : /^\d{4}-W\d{2}$/i.test(adeudos.cuotaActual.semana)
                    ? etiquetaSemanaHabil(adeudos.cuotaActual.semana)
                    : adeudos.cuotaActual.semana}
              </span>
            ) : null}
          </p>
          <p className="font-bold text-gray-900 text-lg">
            {formatMonto(adeudos.cuotaActual.pagado)} de {formatMonto(adeudos.cuotaActual.precio)}
          </p>
          <LineaPendiente linea={adeudos.cuotaActual} />
        </div>
      ) : null}

      {saldo ? (
        <p className="text-sm text-emerald-800 font-semibold bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2 space-y-0.5">
          <span className="block font-black text-emerald-900">
            Saldo a favor: {formatMonto(saldo.valorTotal)}
          </span>
          {saldo.unidadesCompletas > 0 && (
            <span className="block text-emerald-700">
              {saldo.unidadesCompletas} {unidadLabel} adelantada(s)
              {saldo.precioUnitario > 0
                ? ` · ${formatMonto(saldo.unidadesCompletas * saldo.precioUnitario)}`
                : ''}
            </span>
          )}
          {saldo.creditoParcial > 0 && (
            <span className="block text-emerald-700">
              + {formatMonto(saldo.creditoParcial)} de crédito parcial
              {saldo.precioUnitario > 0
                ? ` (~${((saldo.creditoParcial / saldo.precioUnitario) * 100).toFixed(0)}% de una ${esDiario ? 'día' : 'semana'})`
                : ''}
            </span>
          )}
        </p>
      ) : null}

      {brutoTotal > 0 && (
        <p className="text-sm font-bold text-red-700">
          {descTotal > 0 ? (
            <>
              Total a pagar ahora: {formatMonto(netoTotal)}
              <span className="font-normal text-gray-500 ml-1 block sm:inline sm:ml-1">
                · bruto {formatMonto(brutoTotal)} − descuentos {formatMonto(descTotal)}
              </span>
            </>
          ) : (
            <>Total pendiente actual: {formatMonto(netoTotal)}</>
          )}
        </p>
      )}
    </div>
  );
}
