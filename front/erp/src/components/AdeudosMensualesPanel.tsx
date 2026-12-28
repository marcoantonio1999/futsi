/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState } from 'react';
import { User } from '../types';
import { ApiService } from '../api';
import { ResumenAdeudosAlumno, AdeudoMensualAlumno, mesesAdeudoAlumno } from '../utils/adeudosAlumno';
import { formatMonto } from '../constants/pagos';
import { canJustificarAdeudoAlumno } from '../utils/roles';
import CamposDescuentoJustificacion, {
  resolverDescuentoJustificacion,
  type ModoDescuentoJustificacion,
} from './CamposDescuentoJustificacion';
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  Loader2,
  ShieldCheck,
  Printer,
} from 'lucide-react';

interface AdeudosMensualesPanelProps {
  user: User;
  jugadorId: string;
  /** Tarifa local del grupo (fallback si el API no la devuelve). */
  tarifaMensual?: number;
  resumen: ResumenAdeudosAlumno | null;
  loading?: boolean;
  onJustificado?: (resumen: ResumenAdeudosAlumno) => void;
  showMsg?: (text: string, type: 'success' | 'error') => void;
  /** Acción opcional para imprimir estado de cuenta. */
  onImprimirEstadoCuenta?: () => void;
}

function badgeEstado(estado: AdeudoMensualAlumno['estado']) {
  switch (estado) {
    case 'pagado':
      return 'bg-emerald-100 text-emerald-800';
    case 'justificado':
      return 'bg-sky-100 text-sky-800';
    case 'parcial':
      return 'bg-amber-100 text-amber-900';
    default:
      return 'bg-red-100 text-red-800';
  }
}

function labelEstado(estado: AdeudoMensualAlumno['estado']) {
  switch (estado) {
    case 'pagado':
      return 'Pagado';
    case 'justificado':
      return 'Justificado';
    case 'parcial':
      return 'Pago parcial';
    default:
      return 'Adeudo';
  }
}

function labelJustificacionAlumno(v?: string) {
  if (v === 'PERMISO') return 'Permiso';
  if (v === 'LESION') return 'Lesión';
  if (v === 'INGRESO_TARDIO') return 'Ingreso tardío';
  return 'No aplica';
}

export default function AdeudosMensualesPanel({
  user,
  jugadorId,
  tarifaMensual,
  resumen,
  loading,
  onJustificado,
  showMsg,
  onImprimirEstadoCuenta,
}: AdeudosMensualesPanelProps) {
  const puedeJustificarRol = canJustificarAdeudoAlumno(user);
  const justificacionActiva =
    resumen?.justificacionAlumno === 'PERMISO' ||
    resumen?.justificacionAlumno === 'LESION' ||
    resumen?.justificacionAlumno === 'INGRESO_TARDIO';
  const puedeJustificar = puedeJustificarRol;
  const [mesJustificar, setMesJustificar] = useState<string | null>(null);
  const [comentarios, setComentarios] = useState('');
  const [modoDescuento, setModoDescuento] = useState<ModoDescuentoJustificacion>('PORCENTAJE');
  const [porcentajeTexto, setPorcentajeTexto] = useState('50');
  const [montoTexto, setMontoTexto] = useState('');
  const [tipoJustificacion, setTipoJustificacion] = useState<
    'PERMISO' | 'LESION' | 'INGRESO_TARDIO'
  >('PERMISO');
  const [submitting, setSubmitting] = useState(false);

  const mesesVisibles = mesesAdeudoAlumno(resumen).filter(
    (m) => m.estado !== 'pagado' || m.justificacion || m.justificacionDescuento
  );

  const mesSeleccionado = useMemo(
    () => mesesVisibles.find((m) => m.mes === mesJustificar) ?? null,
    [mesesVisibles, mesJustificar]
  );

  const montoBase = mesSeleccionado
    ? mesSeleccionado.montoExigible > 0
      ? mesSeleccionado.montoExigible
      : mesSeleccionado.montoAdeudado
    : 0;
  const descuento = resolverDescuentoJustificacion({
    modo: modoDescuento,
    porcentajeTexto,
    montoTexto,
    montoBase,
  });

  const abrirJustificar = (mes: string) => {
    setMesJustificar(mes);
    setComentarios('');
    setModoDescuento('PORCENTAJE');
    setPorcentajeTexto('50');
    setMontoTexto('');
    const vigente = resumen?.justificacionAlumno;
    setTipoJustificacion(
      vigente === 'LESION' || vigente === 'INGRESO_TARDIO' || vigente === 'PERMISO'
        ? vigente
        : 'PERMISO'
    );
  };

  const cerrarJustificar = () => {
    setMesJustificar(null);
    setComentarios('');
    setModoDescuento('PORCENTAJE');
    setPorcentajeTexto('50');
    setMontoTexto('');
  };

  const enviarJustificacion = async () => {
    if (!mesJustificar || comentarios.trim().length < 3) {
      showMsg?.('Los comentarios deben tener al menos 3 caracteres.', 'error');
      return;
    }
    if (!descuento.ok) {
      showMsg?.(descuento.error, 'error');
      return;
    }
    setSubmitting(true);
    try {
      const actualizado = await ApiService.justificarAdeudoAlumno(jugadorId, {
        mes: mesJustificar,
        comentarios: comentarios.trim(),
        modo: descuento.modo,
        ...(descuento.modo === 'PORCENTAJE'
          ? { porcentajeDescuento: descuento.porcentaje }
          : { montoDescuento: descuento.monto }),
        tipo: tipoJustificacion,
        ...(tarifaMensual && tarifaMensual > 0 ? { tarifaMensual } : {}),
      });
      onJustificado?.(actualizado);
      showMsg?.(
        descuento.modo === 'PORCENTAJE'
          ? `Justificación aplicada: ${descuento.porcentaje}% de descuento (${formatMonto(descuento.montoAplicado)}).`
          : `Justificación aplicada: descuento de ${formatMonto(descuento.montoAplicado)}.`,
        'success'
      );
      cerrarJustificar();
    } catch (err: unknown) {
      showMsg?.(err instanceof Error ? err.message : 'No se pudo justificar.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-6 flex justify-center text-emerald-600">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }

  if (!resumen) return null;

  return (
    <div className="rounded-xl border border-red-100 bg-gradient-to-br from-red-50/40 to-white overflow-hidden">
      <div className="px-4 py-3 border-b border-red-100 flex flex-wrap items-center justify-between gap-2 bg-white/80">
        <div>
          <p className="text-xs font-black uppercase text-gray-500 tracking-wider">
            Adeudos mensuales
          </p>
          <p className="text-[10px] text-gray-400">
            {resumen.temporada
              ? `${resumen.temporada.nombre} · ${resumen.mesDesde} — ${resumen.mesHasta}`
              : `${resumen.mesDesde} — ${resumen.mesHasta}`}
          </p>
          <p className="text-[10px] text-gray-500 mt-0.5">
            Justificación alumno:{' '}
            <span
              className={`font-bold ${
                justificacionActiva ? 'text-sky-700' : 'text-gray-400'
              }`}
            >
              {labelJustificacionAlumno(resumen.justificacionAlumno)}
            </span>
          </p>
        </div>
        <div className="text-right space-y-1">
          {onImprimirEstadoCuenta ? (
            <button
              type="button"
              onClick={onImprimirEstadoCuenta}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-red-200 text-red-800 text-[10px] font-bold hover:bg-red-50 cursor-pointer"
              title="Imprimir estado de cuenta en etiquetera 80 mm"
            >
              <Printer className="w-3 h-3" />
              Estado de cuenta
            </button>
          ) : null}
          <p className="text-[10px] font-bold text-gray-400 uppercase">Total exigible</p>
          <p
            className={`text-lg font-black ${
              resumen.totalAdeudoPendiente > 0 ? 'text-red-600' : 'text-emerald-600'
            }`}
          >
            {formatMonto(resumen.totalAdeudoPendiente)}
          </p>
          <p className="text-[10px] text-gray-500">
            {resumen.totalMesesConAdeudo} mes(es) con adeudo
          </p>
        </div>
      </div>

      {puedeJustificarRol && !justificacionActiva ? (
        <p className="px-4 py-2 text-[10px] text-gray-600 bg-gray-50 border-b border-gray-100 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          Al justificar elige <strong>Permiso</strong>, <strong>Lesión</strong> o{' '}
          <strong>Ingreso tardío</strong>. Ese dato se guarda en el jugador.
        </p>
      ) : null}

      {resumen.totalAdeudoPendiente <= 0 && mesesVisibles.length === 0 ? (
        <div className="px-4 py-6 text-center space-y-1">
          <p className="text-xs text-emerald-700 inline-flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            Sin adeudos de mensualidad en el periodo
          </p>
          <p className="text-[10px] font-medium text-emerald-800/80">
            Otras deudas (Liga Local, uniforme, etc.) se ven en el resumen del cobro / deudores.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto max-h-64">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 sticky top-0">
              <tr className="text-gray-400 uppercase tracking-wider text-[9px]">
                <th className="px-3 py-2 text-left">Mes</th>
                <th className="px-3 py-2 text-right">Pagado</th>
                <th className="px-3 py-2 text-right">Adeudo</th>
                <th className="px-3 py-2 text-right">Exigible</th>
                <th className="px-3 py-2 text-left">Estado</th>
                <th className="px-3 py-2 text-left">Justificación</th>
                {puedeJustificarRol && <th className="px-3 py-2" />}
              </tr>
            </thead>
            <tbody>
              {mesesVisibles.length === 0 ? (
                <tr>
                  <td
                    colSpan={puedeJustificarRol ? 7 : 6}
                    className="px-4 py-6 text-center text-gray-400"
                  >
                    Todos los meses del periodo están pagados
                  </td>
                </tr>
              ) : (
                mesesVisibles.map((m) => (
                  <tr key={m.mes} className="border-t border-gray-50">
                    <td className="px-3 py-2 font-semibold text-gray-800">{m.mesLabel}</td>
                    <td className="px-3 py-2 text-right text-emerald-700 font-bold">
                      {formatMonto(m.montoPagado)}
                    </td>
                    <td className="px-3 py-2 text-right text-red-600 font-bold">
                      {formatMonto(m.montoAdeudado)}
                    </td>
                    <td className="px-3 py-2 text-right font-black">
                      {formatMonto(m.montoExigible)}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${badgeEstado(m.estado)}`}
                      >
                        {labelEstado(m.estado)}
                      </span>
                    </td>
                    <td className="px-3 py-2 max-w-[220px]">
                      {m.justificacionDescuento || m.justificacion ? (
                        <div className="space-y-0.5">
                          <p className="text-[10px] text-gray-700 flex items-start gap-1">
                            <ShieldCheck className="w-3 h-3 text-sky-600 shrink-0 mt-0.5" />
                            <span>
                              <strong>
                                {m.justificacionDescuento?.justificadoPor ||
                                  m.justificacion?.justificadoPor}
                              </strong>
                              {m.justificacion?.justificadoPorEmail && (
                                <span className="text-gray-500 font-normal">
                                  {' '}
                                  · {m.justificacion.justificadoPorEmail}
                                </span>
                              )}
                            </span>
                          </p>
                          {m.justificacionDescuento ? (
                            <p className="text-[10px] font-bold text-violet-800">
                              {labelJustificacionAlumno(m.justificacionDescuento.tipo)} ·{' '}
                              {m.justificacionDescuento.porcentajeDescuento}% · −
                              {formatMonto(m.justificacionDescuento.monto)}
                            </p>
                          ) : null}
                          <p className="text-[10px] text-gray-600 leading-snug">
                            {m.justificacionDescuento?.comentarios || m.justificacion?.razon}
                          </p>
                        </div>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                    {puedeJustificarRol && (
                      <td className="px-3 py-2 text-right">
                        {m.estado !== 'justificado' &&
                          m.montoAdeudado > 0 &&
                          !m.justificacionDescuento && (
                          <button
                            type="button"
                            disabled={!puedeJustificar}
                            onClick={() => abrirJustificar(m.mes)}
                            title="Aplicar descuento por justificación"
                            className="text-[10px] font-bold text-sky-700 hover:underline cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:no-underline disabled:cursor-not-allowed"
                          >
                            Justificar pago
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {mesJustificar && puedeJustificar && (
        <div className="border-t border-sky-100 bg-sky-50/60 p-4 space-y-3">
          <p className="text-xs font-black text-sky-900 flex items-center gap-1.5">
            <FileCheck2 className="w-4 h-4" />
            Justificar pago · {mesJustificar} · {labelJustificacionAlumno(tipoJustificacion)}
          </p>
          <p className="text-[10px] text-sky-800">
            Elige porcentaje o un valor en pesos sobre el adeudo del mes (
            {formatMonto(montoBase)}). El porcentaje se puede escribir a mano. Quedan registrados
            el tipo, los comentarios y el monto. Ingreso tardío se guarda en la ficha del jugador.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-[9px] font-bold text-sky-800 uppercase">
              Tipo
              <select
                value={tipoJustificacion}
                onChange={(e) =>
                  setTipoJustificacion(e.target.value as 'PERMISO' | 'LESION' | 'INGRESO_TARDIO')
                }
                className="w-full mt-1 px-3 py-2 border border-sky-200 rounded-lg text-xs bg-white font-bold"
              >
                <option value="PERMISO">Permiso</option>
                <option value="LESION">Lesión</option>
                <option value="INGRESO_TARDIO">Ingreso tardío</option>
              </select>
            </label>
            <div className="sm:col-span-2">
              <CamposDescuentoJustificacion
                modo={modoDescuento}
                onModo={setModoDescuento}
                porcentajeTexto={porcentajeTexto}
                onPorcentajeTexto={setPorcentajeTexto}
                montoTexto={montoTexto}
                onMontoTexto={setMontoTexto}
                montoBase={montoBase}
              />
            </div>
          </div>
          <textarea
            value={comentarios}
            onChange={(e) => setComentarios(e.target.value)}
            rows={3}
            placeholder="Comentarios de la justificación…"
            className="w-full px-3 py-2 border border-sky-200 rounded-lg text-xs resize-none"
          />
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={cerrarJustificar}
              className="px-3 py-1.5 text-xs font-bold text-gray-600 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={submitting || comentarios.trim().length < 3 || !descuento.ok}
              onClick={() => void enviarJustificacion()}
              className="px-4 py-1.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-lg text-xs font-black cursor-pointer"
            >
              {submitting ? 'Guardando…' : 'Aplicar justificación'}
            </button>
          </div>
        </div>
      )}

      {resumen.totalAdeudoPendiente > 0 && (
        <p className="px-4 py-2 text-[10px] text-amber-800 bg-amber-50 border-t border-amber-100 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          Puedes elegir un mes concreto en el formulario, o dejar automático para cubrir los
          adeudos según el monto (del más antiguo al más reciente).
        </p>
      )}
    </div>
  );
}
