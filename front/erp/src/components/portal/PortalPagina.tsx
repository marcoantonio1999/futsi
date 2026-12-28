/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Vista única del portal de padres: información desglosada en una página.
 * El perfil vive en el header (junto al nombre).
 */

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { ApiService } from '../../api';
import type { HijoPortal, ResumenFaltasPortal } from '../../api/portalPadresMappers';
import { formatMonto } from '../../constants/pagos';
import type { ResumenAdeudosAlumno } from '../../utils/adeudosAlumno';
import {
  calendarioPagos,
  etiquetaDiasRestantes,
  formatFechaCorta,
  pagosVencidos,
  proximoPago,
  DIA_VENCIMIENTO_MENSUALIDAD,
} from '../../utils/portalCuenta';

interface PortalPaginaProps {
  hijo: HijoPortal;
  mesActual: string;
  mostrarFaltas?: boolean;
  saludoNombre: string;
}

const ESTADO_CUENTA_LABEL: Record<string, string> = {
  pagado: 'Pagado',
  adeudo: 'Adeudo',
  parcial: 'Parcial',
  justificado: 'Justificado',
};

const ESTADO_CUENTA_CLS: Record<string, string> = {
  pagado: 'bg-emerald-100 text-emerald-800',
  adeudo: 'bg-rose-100 text-rose-800',
  parcial: 'bg-amber-100 text-amber-900',
  justificado: 'bg-sky-100 text-sky-800',
};

const ESTADO_FALTA_LABEL: Record<string, string> = {
  ausente: 'Falta',
  retardo: 'Retardo',
  justificado: 'Justificado',
};

export default function PortalPagina({
  hijo,
  mesActual,
  mostrarFaltas = true,
  saludoNombre,
}: PortalPaginaProps) {
  const [resumen, setResumen] = useState<ResumenAdeudosAlumno | null>(null);
  const [loadingCuenta, setLoadingCuenta] = useState(true);
  const [errorCuenta, setErrorCuenta] = useState<string | null>(null);

  const [mesFaltas, setMesFaltas] = useState(mesActual);
  const [faltas, setFaltas] = useState<ResumenFaltasPortal | null>(null);
  const [loadingFaltas, setLoadingFaltas] = useState(mostrarFaltas);
  const [errorFaltas, setErrorFaltas] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadingCuenta(true);
    setErrorCuenta(null);
    void ApiService.getAdeudosHijoPortal(hijo.id)
      .then((r) => {
        if (!cancelled) setResumen(r);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setErrorCuenta(
            err instanceof Error ? err.message : 'No se pudo cargar el estado de cuenta.'
          );
          setResumen(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingCuenta(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hijo.id]);

  useEffect(() => {
    if (!mostrarFaltas) return;
    let cancelled = false;
    setLoadingFaltas(true);
    setErrorFaltas(null);
    void ApiService.getFaltasHijoPortal(hijo.id, mesFaltas)
      .then((r) => {
        if (!cancelled) setFaltas(r);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setErrorFaltas(
            err instanceof Error ? err.message : 'No se pudieron cargar las faltas.'
          );
          setFaltas(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingFaltas(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hijo.id, mesFaltas, mostrarFaltas]);

  const proximo = proximoPago(resumen);
  const vencidos = pagosVencidos(resumen);
  const calendario = calendarioPagos(resumen);
  const alCorriente =
    !loadingCuenta && !errorCuenta && (resumen?.totalAdeudoPendiente ?? 0) <= 0;

  return (
    <div className="space-y-7">
      {/* Bienvenida */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-800 via-emerald-700 to-teal-600 text-white px-5 py-6 sm:px-7 sm:py-7 shadow-lg shadow-emerald-900/15">
        <div
          className="pointer-events-none absolute -right-8 -top-10 w-40 h-40 rounded-full bg-white/10 blur-2xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -left-6 bottom-0 w-28 h-28 rounded-full bg-teal-300/20 blur-xl"
          aria-hidden
        />
        <div className="relative space-y-3">
          <p className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-emerald-100/90">
            <Sparkles className="w-3.5 h-3.5" />
            Tu espacio familiar
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">
            ¡Hola, {saludoNombre}!
          </h1>
          <p className="text-sm text-emerald-50/95 max-w-md leading-relaxed">
            Aquí tienes el panorama claro de{' '}
            <span className="font-semibold text-white">{hijo.nombre}</span>
            {hijo.grupoNombre ? (
              <>
                {' '}
                en <span className="font-semibold text-white">{hijo.grupoNombre}</span>
              </>
            ) : null}
            {hijo.sedeNombre ? <> · {hijo.sedeNombre}</> : null}.
          </p>
          {alCorriente ? (
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold bg-white/15 border border-white/20 rounded-full px-3 py-1 mt-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Cuenta al corriente
            </p>
          ) : null}
        </div>
      </section>

      {/* Resumen */}
      <section className="space-y-3">
        <h2 className="text-xs font-black uppercase tracking-[0.16em] text-slate-400 px-0.5">
          De un vistazo
        </h2>
        {loadingCuenta ? (
          <p className="text-sm text-slate-400 py-2">Actualizando cuenta…</p>
        ) : errorCuenta ? (
          <p className="text-sm text-rose-700 bg-rose-50 border border-rose-100 rounded-2xl px-4 py-3">
            {errorCuenta}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-3xl bg-white border border-emerald-100/80 p-5 shadow-sm shadow-emerald-900/5">
              <div className="flex items-center gap-2 text-emerald-700 mb-3">
                <span className="w-9 h-9 rounded-2xl bg-emerald-50 flex items-center justify-center">
                  <Wallet className="w-4 h-4" />
                </span>
                <span className="text-[10px] font-black uppercase tracking-wider">
                  Saldo pendiente
                </span>
              </div>
              <p className="text-3xl font-black text-slate-900 tabular-nums tracking-tight">
                {formatMonto(resumen?.totalAdeudoPendiente ?? 0)}
              </p>
              <p className="text-xs text-slate-500 mt-2">
                {(resumen?.totalMesesConAdeudo ?? 0) > 0
                  ? `${resumen?.totalMesesConAdeudo} mes(es) con saldo por cubrir`
                  : 'Todo en orden por ahora'}
              </p>
            </div>

            <div className="rounded-3xl bg-white border border-amber-100/80 p-5 shadow-sm shadow-amber-900/5">
              <div className="flex items-center gap-2 text-amber-800 mb-3">
                <span className="w-9 h-9 rounded-2xl bg-amber-50 flex items-center justify-center">
                  <CalendarClock className="w-4 h-4" />
                </span>
                <span className="text-[10px] font-black uppercase tracking-wider">
                  Próximo pago
                </span>
              </div>
              {proximo ? (
                <>
                  <p className="text-3xl font-black text-slate-900 tabular-nums tracking-tight">
                    {formatMonto(proximo.monto)}
                  </p>
                  <p
                    className={`text-xs mt-2 font-semibold ${
                      proximo.vencido ? 'text-rose-600' : 'text-slate-500'
                    }`}
                  >
                    {etiquetaDiasRestantes(proximo.diasRestantes)} · vence{' '}
                    {formatFechaCorta(proximo.fechaVencimiento)}
                  </p>
                </>
              ) : (
                <p className="text-sm text-emerald-700 font-semibold py-3">
                  No hay pagos pendientes
                </p>
              )}
            </div>
          </div>
        )}

        {vencidos.length > 0 ? (
          <div className="rounded-2xl border border-rose-200 bg-gradient-to-r from-rose-50 to-amber-50/60 px-4 py-3.5 flex gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-rose-900">
                {vencidos.length} pago{vencidos.length > 1 ? 's' : ''} vencido
                {vencidos.length > 1 ? 's' : ''}
              </p>
              <p className="text-xs text-rose-800/80 mt-0.5 leading-relaxed">
                {vencidos.map((v) => v.mesLabel).join(', ')} · total{' '}
                {formatMonto(vencidos.reduce((s, v) => s + (v.monto - v.montoPagado), 0))}
              </p>
            </div>
          </div>
        ) : null}
      </section>

      {/* Estado de cuenta */}
      <section className="space-y-3">
        <div className="px-0.5">
          <h2 className="text-lg font-semibold text-slate-900 tracking-tight">
            Estado de cuenta
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Mes a mes, fácil de seguir
            {resumen?.tarifaMensual
              ? ` · mensualidad ref. ${formatMonto(resumen.tarifaMensual)}`
              : ''}
          </p>
        </div>
        {loadingCuenta ? (
          <p className="text-sm text-slate-400 py-4 text-center">Cargando…</p>
        ) : errorCuenta ? null : (
          <div className="bg-white rounded-3xl border border-slate-100 overflow-hidden shadow-sm shadow-slate-900/5">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/90 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="text-left px-4 py-3 font-bold">Mes</th>
                  <th className="text-right px-4 py-3 font-bold">Cargo</th>
                  <th className="text-right px-4 py-3 font-bold">Pagado</th>
                  <th className="text-right px-4 py-3 font-bold">Estado</th>
                </tr>
              </thead>
              <tbody>
                {(resumen?.meses ?? []).map((m) => (
                  <tr key={m.mes} className="border-t border-slate-50 hover:bg-emerald-50/30">
                    <td className="px-4 py-3 font-semibold text-slate-800">{m.mesLabel}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                      {formatMonto(m.montoAPagar)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                      {formatMonto(m.montoPagado)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          ESTADO_CUENTA_CLS[m.estado] ?? 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {ESTADO_CUENTA_LABEL[m.estado] ?? m.estado}
                      </span>
                    </td>
                  </tr>
                ))}
                {(resumen?.meses.length ?? 0) === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                      Aún no hay periodos registrados
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Calendario */}
      <section className="space-y-3">
        <div className="px-0.5">
          <h2 className="text-lg font-semibold text-slate-900 tracking-tight">
            Calendario de pagos
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Cada cuota vence el día {DIA_VENCIMIENTO_MENSUALIDAD} · te mostramos cuántos días
            faltan
          </p>
        </div>
        {loadingCuenta ? (
          <p className="text-sm text-slate-400 py-4 text-center">Cargando…</p>
        ) : (
          <ul className="space-y-2.5">
            {calendario.map((f) => (
              <li
                key={f.mes}
                className={`rounded-2xl border px-4 py-3.5 bg-white shadow-sm ${
                  f.vencido
                    ? 'border-rose-200 bg-rose-50/40'
                    : f.estado === 'pagado'
                      ? 'border-emerald-100'
                      : 'border-amber-100'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{f.mesLabel}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Vence {formatFechaCorta(f.fechaVencimiento)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-black tabular-nums text-slate-900">
                      {formatMonto(
                        f.monto - f.montoPagado > 0 ? f.monto - f.montoPagado : 0
                      )}
                    </p>
                    <p
                      className={`text-[11px] font-semibold mt-0.5 ${
                        f.estado === 'pagado'
                          ? 'text-emerald-700'
                          : f.vencido
                            ? 'text-rose-600'
                            : 'text-amber-700'
                      }`}
                    >
                      {f.estado === 'pagado'
                        ? 'Listo · pagado'
                        : etiquetaDiasRestantes(f.diasRestantes)}
                    </p>
                  </div>
                </div>
              </li>
            ))}
            {calendario.length === 0 ? (
              <li className="text-sm text-slate-500 text-center py-8">
                Sin periodos de pago por mostrar
              </li>
            ) : null}
          </ul>
        )}
      </section>

      {/* Faltas */}
      {mostrarFaltas ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3 px-0.5">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 tracking-tight flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-emerald-600" />
                Asistencia
              </h2>
              <p className="text-sm text-slate-500 mt-0.5">
                Faltas y retardos del mes, con fechas
              </p>
            </div>
            <label className="text-xs font-bold text-slate-500">
              Mes
              <input
                type="month"
                value={mesFaltas}
                onChange={(e) => setMesFaltas(e.target.value)}
                className="mt-1 block px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:border-emerald-400"
              />
            </label>
          </div>

          {loadingFaltas ? (
            <p className="text-sm text-slate-400 py-4 text-center">Cargando…</p>
          ) : errorFaltas ? (
            <p className="text-sm text-rose-700 bg-rose-50 border border-rose-100 rounded-2xl px-4 py-3">
              {errorFaltas}
            </p>
          ) : (
            <>
              <div className="rounded-3xl bg-gradient-to-br from-slate-900 to-emerald-900 text-white p-6 text-center shadow-md shadow-slate-900/10">
                <p className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-200/90">
                  Días con falta o retardo
                </p>
                <p className="text-5xl font-black mt-2 tabular-nums tracking-tight">
                  {faltas?.totalFaltas ?? 0}
                </p>
                <p className="text-xs text-emerald-100/80 mt-2">en el mes seleccionado</p>
              </div>

              <ul className="bg-white rounded-3xl border border-slate-100 divide-y divide-slate-50 shadow-sm overflow-hidden">
                {(faltas?.faltas ?? []).map((f) => (
                  <li
                    key={f.fecha}
                    className="px-4 py-3.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-800">
                        {formatFechaCorta(f.fecha)}
                      </p>
                      {f.grupoNombre ? (
                        <p className="text-[11px] text-slate-400 mt-0.5">{f.grupoNombre}</p>
                      ) : null}
                    </div>
                    <span
                      className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-full ${
                        f.estado === 'ausente'
                          ? 'bg-rose-100 text-rose-800'
                          : f.estado === 'retardo'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-sky-100 text-sky-800'
                      }`}
                    >
                      {ESTADO_FALTA_LABEL[f.estado] ?? f.estado}
                    </span>
                  </li>
                ))}
                {(faltas?.faltas.length ?? 0) === 0 ? (
                  <li className="px-4 py-10 text-center text-sm text-slate-500">
                    ¡Buenas noticias! Sin faltas en este mes.
                  </li>
                ) : null}
              </ul>
            </>
          )}
        </section>
      ) : null}
    </div>
  );
}
