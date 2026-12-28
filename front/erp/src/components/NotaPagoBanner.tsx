/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from 'react';
import { FileText, Printer, X, Loader2 } from 'lucide-react';
import type { NotaPago } from '../api/notasPagoMappers';
import { etiquetaDescuentoNota } from '../api/notasPagoMappers';
import { formatMonto } from '../constants/pagos';
import {
  abrirComprobanteNotaPago,
  contraparteNotaPago,
  leyendaSaldoAFavorNota,
  netearAdeudoYSaldoNota,
  resumenNotaPago,
} from '../utils/notaPagoPdf';
import {
  esConceptoExcedenteTicket,
  montoLineaTicket,
  montoCobradoEnNota,
} from '../utils/cobroMultiple';
import { prepararNotaParaTicket } from '../utils/notaPagoTicket';
import { etiquetaEstadoPartidoTorneo } from '../utils/torneoTicket';

interface NotaPagoBannerProps {
  nota: NotaPago;
  onCerrar?: () => void;
}

export default function NotaPagoBanner({ nota, onCerrar }: NotaPagoBannerProps) {
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notaVista, setNotaVista] = useState<NotaPago>(nota);

  useEffect(() => {
    let activo = true;
    setNotaVista(nota);
    void prepararNotaParaTicket(nota)
      .then((enriquecida) => {
        if (activo) setNotaVista(enriquecida);
      })
      .catch(() => {
        if (activo) setNotaVista(nota);
      });
    return () => {
      activo = false;
    };
  }, [nota]);

  const esEgreso = notaVista.tipoComprobante === 'EGRESO';
  const tieneGrupo = Boolean(notaVista.grupoCobroFolio || notaVista.grupoCobroId);
  const contraparte = contraparteNotaPago(notaVista);
  const netoNota =
    notaVista.origen === 'TORNEO'
      ? {
          adeudoPendiente: Math.max(0, Number(notaVista.adeudoPendiente) || 0),
          saldoAFavor: Math.max(0, Number(notaVista.saldoAFavor) || 0),
        }
      : netearAdeudoYSaldoNota(notaVista);
  const adeudoNeto = netoNota.adeudoPendiente;
  const saldoNeto = netoNota.saldoAFavor;
  const tituloFaltaPorPagar =
    notaVista.origen === 'TORNEO' ? 'Adeudo por semana' : 'Falta por pagar';
  const lineasDesglosePrincipal = (notaVista.lineas ?? []).filter(
    (l) =>
      !l.esExcedente &&
      !esConceptoExcedenteTicket(l.concepto, notaVista.origen)
  );
  const lineasAnticipoExcedente = (notaVista.lineas ?? []).filter(
    (l) =>
      l.esExcedente ||
      esConceptoExcedenteTicket(l.concepto, notaVista.origen)
  );
  const partidosTorneo = notaVista.partidosTorneoDetalle ?? [];
  const tienePartidosTorneo = notaVista.origen === 'TORNEO' && partidosTorneo.length > 0;
  const estilos = esEgreso
    ? {
        border: 'border-red-200',
        bg: 'bg-red-50/80',
        icon: 'text-red-700',
        title: 'text-red-900',
        folio: 'text-red-800',
        detail: 'text-red-700',
        btn: 'bg-red-700 hover:bg-red-800',
        close: 'text-red-600 hover:bg-red-100',
        box: 'bg-white/70 border-red-100',
      }
    : {
        border: 'border-emerald-200',
        bg: 'bg-emerald-50/80',
        icon: 'text-emerald-700',
        title: 'text-emerald-900',
        folio: 'text-emerald-800',
        detail: 'text-emerald-700',
        btn: 'bg-emerald-700 hover:bg-emerald-800',
        close: 'text-emerald-600 hover:bg-emerald-100',
        box: 'bg-white/70 border-emerald-100',
      };

  const imprimir = async () => {
    setCargando(true);
    setError(null);
    try {
      await abrirComprobanteNotaPago(notaVista);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo abrir el PDF.');
    } finally {
      setCargando(false);
    }
  };

  return (
    <div className={`rounded-xl border ${estilos.border} ${estilos.bg} p-4 space-y-3`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2 min-w-0">
          <FileText className={`w-5 h-5 ${estilos.icon} shrink-0 mt-0.5`} />
          <div className="min-w-0">
            <p className={`text-sm font-black ${estilos.title}`}>
              {esEgreso ? 'Nota de egreso' : 'Nota del pago'}
            </p>
            <p className={`text-xs font-mono truncate ${estilos.folio}`}>{notaVista.folio}</p>
            <p className={`text-xs mt-1 truncate ${estilos.detail}`} title={resumenNotaPago(notaVista)}>
              {notaVista.concepto}
              {!tieneGrupo &&
                !(notaVista.lineas && notaVista.lineas.length > 1) &&
                (notaVista.montoDescuento > 0 ? (
                  <>
                    {' '}
                    · {formatMonto(notaVista.montoBruto)} − {formatMonto(notaVista.montoDescuento)} ={' '}
                    <span className="font-bold">{formatMonto(notaVista.montoNeto)}</span>
                  </>
                ) : (
                  <> · {formatMonto(notaVista.montoNeto)}</>
                ))}
            </p>
            {contraparte ? (
              <p className={`text-[11px] mt-1 ${estilos.detail}`}>
                {contraparte.etiqueta}:{' '}
                <strong className="text-gray-800">{contraparte.valor}</strong>
              </p>
            ) : null}
          </div>
        </div>
        {onCerrar ? (
          <button
            type="button"
            onClick={onCerrar}
            className={`p-1 rounded-lg cursor-pointer ${estilos.close}`}
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        ) : null}
      </div>

      {lineasDesglosePrincipal.length > 0 ? (
        <div className={`rounded-lg border ${estilos.box} px-3 py-2.5 space-y-1.5 text-xs`}>
          <div className={`flex flex-wrap gap-x-3 gap-y-1 ${estilos.detail}`}>
            {notaVista.montoDescuento > 0 ? (
              <span>
                {etiquetaDescuentoNota(notaVista)}:{' '}
                <strong
                  className={
                    notaVista.descuentoEstado === 'PENDIENTE' ? 'text-orange-700' : 'text-violet-700'
                  }
                >
                  −{formatMonto(notaVista.montoDescuento)}
                </strong>
              </span>
            ) : null}
            <span>
              Total cobrado:{' '}
              <strong className="text-gray-900">
                {formatMonto(
                  (notaVista.lineas?.reduce((s, l) => s + montoLineaTicket(l), 0) ?? 0) > 0.009
                    ? Math.round(
                        (notaVista.lineas?.reduce((s, l) => s + montoLineaTicket(l), 0) ?? 0) *
                          100
                      ) / 100
                    : montoCobradoEnNota(notaVista)
                )}
              </strong>
            </span>
          </div>
          <p
            className={`text-[10px] font-black uppercase tracking-wider pt-1 border-t border-black/5 ${estilos.detail}`}
          >
            Desglose
          </p>
          <ul className="space-y-1">
            {lineasDesglosePrincipal
              .map((l, i) => {
              const neto = montoLineaTicket(l);
              const esParcial = /\bparcial\b/i.test(l.detalle || '');
              const esCompletoLn = /\bcompleto\b/i.test(l.detalle || '');
              const descMatch = (l.detalle || '').match(/Desc\.\s*−?\s*\$?([\d,.]+)/i);
              const tieneDeudaRef =
                l.montoNeto != null && l.monto > neto + 0.009;
              const faltaLinea =
                l.saldoPendiente != null && l.saldoPendiente > 0
                  ? l.saldoPendiente
                  : tieneDeudaRef
                    ? Math.max(0, Math.round((l.monto - neto) * 100) / 100)
                    : null;
              return (
              <li
                key={`${l.concepto}-${i}`}
                className="text-gray-800"
              >
                <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate flex items-center gap-1.5">
                  {l.concepto}
                  {esParcial || esCompletoLn ? (
                    <span
                      className={`shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded ${
                        esParcial
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-emerald-100 text-emerald-900'
                      }`}
                    >
                      {esParcial ? 'Parcial' : 'Completo'}
                    </span>
                  ) : null}
                  {descMatch ? (
                    <span className="shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded bg-violet-100 text-violet-900">
                      Desc.
                    </span>
                  ) : null}
                </span>
                <span className="font-bold shrink-0">{formatMonto(neto)}</span>
                </div>
                {tieneDeudaRef && !(notaVista.origen === 'TORNEO') ? (
                  <div className="flex justify-between gap-3 mt-0.5 text-[10px] text-gray-600 font-medium">
                    <span className="truncate">
                      Deuda {formatMonto(l.monto)} − Cobrado {formatMonto(neto)}
                    </span>
                    <span className="shrink-0 font-semibold text-red-700">
                      Pend. {formatMonto(faltaLinea ?? 0)}
                    </span>
                  </div>
                ) : null}
              </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {lineasAnticipoExcedente.length > 0 &&
      (notaVista.origen === 'TORNEO' ||
        notaVista.origen === 'ACADEMIA' ||
        notaVista.origen === 'CURSO_VERANO') ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2.5 space-y-1.5 text-xs">
          <p className="text-[10px] font-black uppercase tracking-wider text-emerald-800">
            {notaVista.origen === 'TORNEO'
              ? 'Adelantos (semanas futuras)'
              : 'Anticipos (meses futuros)'}
          </p>
          <ul className="space-y-1">
            {lineasAnticipoExcedente.map((l, i) => (
                <li
                  key={`adelanto-${l.concepto}-${i}`}
                  className="flex justify-between gap-3 text-emerald-900"
                >
                  <span className="min-w-0 truncate font-medium">{l.concepto}</span>
                  <span className="font-bold shrink-0">{formatMonto(montoLineaTicket(l))}</span>
                </li>
              ))}
          </ul>
          <p className="text-[10px] text-emerald-700/90">
            {leyendaSaldoAFavorNota(notaVista.origen)}
          </p>
        </div>
      ) : null}

      {tieneGrupo ? (
        <div className={`rounded-lg border ${estilos.box} px-3 py-2.5 space-y-1.5 text-xs`}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px]">
            {notaVista.grupoCobroFolio ? (
              <span className={`font-bold ${estilos.folio}`}>{notaVista.grupoCobroFolio}</span>
            ) : null}
            {notaVista.numeroAbono != null ? (
              <span className={estilos.detail}>Abono {notaVista.numeroAbono}</span>
            ) : null}
          </div>
          <div className={`grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1 ${estilos.detail}`}>
            <span>
              Subtotal: <strong className="text-gray-800">{formatMonto(notaVista.montoBruto)}</strong>
            </span>
            {notaVista.montoDescuento > 0 ? (
              <span>
                {etiquetaDescuentoNota(notaVista)}:{' '}
                <strong
                  className={
                    notaVista.descuentoEstado === 'PENDIENTE' ? 'text-orange-700' : 'text-violet-700'
                  }
                >
                  −{formatMonto(notaVista.montoDescuento)}
                </strong>
              </span>
            ) : null}
            <span>
              Total cobro: <strong className="text-gray-900">{formatMonto(notaVista.montoNeto)}</strong>
            </span>
            {notaVista.esteAbono != null ? (
              <span>
                Este abono:{' '}
                <strong className="text-emerald-800">{formatMonto(notaVista.esteAbono)}</strong>
              </span>
            ) : null}
            {notaVista.pagadoAcumulado != null ? (
              <span>
                Pagado acum.:{' '}
                <strong className="text-gray-800">{formatMonto(notaVista.pagadoAcumulado)}</strong>
              </span>
            ) : null}
            {notaVista.pendiente != null && notaVista.origen !== 'TORNEO' ? (
              <span>
                Falta por pagar:{' '}
                <strong
                  className={notaVista.pendiente > 0 ? 'text-amber-700' : 'text-emerald-700'}
                >
                  {formatMonto(notaVista.pendiente)}
                </strong>
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {tienePartidosTorneo ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-2.5 space-y-1.5 text-xs">
          <p className="text-[10px] font-black uppercase tracking-wider text-amber-900">
            Deuda por partido
          </p>
          <ul className="space-y-1">
            {partidosTorneo.map((p) => (
              <li
                key={p.id}
                className={`flex justify-between gap-3 ${
                  p.estado === 'pagado'
                    ? 'text-emerald-700'
                    : p.estado === 'parcial'
                      ? 'text-amber-800'
                      : 'text-red-700'
                }`}
              >
                <span className="min-w-0 truncate font-medium">{p.mesLabel}</span>
                <span className="font-bold shrink-0 text-right">
                  {etiquetaEstadoPartidoTorneo(p)}
                </span>
              </li>
            ))}
          </ul>
          <div
            className={`flex justify-between gap-3 pt-1 border-t border-black/5 font-bold ${
              adeudoNeto > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            <span>{adeudoNeto > 0 ? 'Total falta por pagar' : 'Estado'}</span>
            <span>
              {adeudoNeto > 0 ? formatMonto(adeudoNeto) : 'Al corriente'}
            </span>
          </div>
        </div>
      ) : null}

      {!esEgreso && adeudoNeto > 0 && !tienePartidosTorneo ? (
        <div className={`rounded-lg border ${estilos.box} px-3 py-2.5 space-y-1.5 text-xs`}>
          <p className={`text-[10px] font-black uppercase tracking-wider ${estilos.detail}`}>
            {tituloFaltaPorPagar}
          </p>
          {notaVista.adeudoDetalle && notaVista.adeudoDetalle.length > 0 ? (
            <ul className="space-y-1">
              {notaVista.adeudoDetalle.map((d) => (
                <li key={d.mes} className="flex justify-between gap-3 text-gray-800">
                  <span className="min-w-0 truncate">{d.mesLabel ?? d.mes}</span>
                  <span className="font-bold shrink-0 text-red-700">{formatMonto(d.monto)}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex justify-between gap-3 font-bold text-red-700 pt-1 border-t border-black/5">
            <span>Total falta por pagar</span>
            <span>{formatMonto(adeudoNeto)}</span>
          </div>
        </div>
      ) : null}

      {!esEgreso && saldoNeto > 0 && lineasAnticipoExcedente.length === 0 ? (
        <div className={`rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2.5 text-xs`}>
          <p className={`text-[10px] font-black uppercase tracking-wider text-emerald-800`}>
            {notaVista.origen === 'TORNEO'
              ? 'Adelantos (semanas futuras)'
              : notaVista.origen === 'ACADEMIA' || notaVista.origen === 'CURSO_VERANO'
                ? 'Anticipos (meses futuros)'
                : 'Saldo a favor'}
          </p>
          <div className="flex justify-between gap-3 font-bold text-emerald-700 mt-1">
            <span>
              {notaVista.origen === 'TORNEO'
                ? 'Total adelantado'
                : notaVista.origen === 'ACADEMIA' || notaVista.origen === 'CURSO_VERANO'
                  ? 'Total anticipado'
                  : 'Total saldo a favor'}
            </span>
            <span>{formatMonto(saldoNeto)}</span>
          </div>
          <p className="text-[10px] text-emerald-700/90 mt-1">
            {leyendaSaldoAFavorNota(notaVista.origen)}
          </p>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => void imprimir()}
        disabled={cargando}
        className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-white text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50 ${estilos.btn}`}
      >
        {cargando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5" />}
        Ver / imprimir PDF
      </button>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </div>
  );
}
