/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Inbox admin/coord: descuentos por verificar + cancelaciones pendientes / historial.
 */

import { useCallback, useEffect, useState } from 'react';
import { Ban, CheckCircle2, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { User } from '../types';
import { ApiService } from '../api';
import type {
  PagoPorVerificar,
  SolicitudCancelacionItem,
} from '../api/services/pagosAcademiaService';
import { formatMonto } from '../constants/pagos';
import { etiquetaTipoJustificacionCobro } from '../api/notasPagoMappers';

interface PagosPorVerificarPageProps {
  user: User;
  onCambio?: () => void;
}

function fechaCorta(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  return d.toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function chipEstadoCancelacion(estado: string): string {
  const e = estado.toUpperCase();
  if (e === 'APROBADA') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (e === 'RECHAZADA') return 'bg-red-100 text-red-800 border-red-200';
  return 'bg-amber-100 text-amber-900 border-amber-200';
}

function labelEstadoCancelacion(estado: string): string {
  const e = estado.toUpperCase();
  if (e === 'APROBADA') return 'Autorizada';
  if (e === 'RECHAZADA') return 'Denegada';
  if (e === 'PENDIENTE') return 'Pendiente';
  return estado || '—';
}

export default function PagosPorVerificarPage({ onCambio }: PagosPorVerificarPageProps) {
  const [tab, setTab] = useState<'CANCELACIONES' | 'DESCUENTOS'>('CANCELACIONES');
  const [filtroCanc, setFiltroCanc] = useState<'PENDIENTE' | 'HISTORIAL'>('PENDIENTE');
  const [filtroDesc, setFiltroDesc] = useState<'PENDIENTE' | 'AUTORIZADO'>('PENDIENTE');
  const [descuentos, setDescuentos] = useState<PagoPorVerificar[]>([]);
  const [cancelaciones, setCancelaciones] = useState<SolicitudCancelacionItem[]>([]);
  const [pendientesCanc, setPendientesCanc] = useState(0);
  const [pendientesDesc, setPendientesDesc] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [accionId, setAccionId] = useState<string | null>(null);
  const [clave, setClave] = useState('');

  const cargar = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [desc, conteoDesc, conteoCanc, cancRaw] = await Promise.all([
        ApiService.listarPagosPorVerificar(filtroDesc),
        ApiService.conteoPagosPorVerificar().catch(() => ({ pendientes: 0 })),
        ApiService.conteoSolicitudesCancelacion().catch(() => ({ pendientes: 0 })),
        filtroCanc === 'PENDIENTE'
          ? ApiService.listarSolicitudesCancelacion({ estado: 'PENDIENTE', limit: 100 })
          : ApiService.listarSolicitudesCancelacion({ estado: 'TODAS', limit: 100 }),
      ]);
      const cancLista = (
        filtroCanc === 'PENDIENTE'
          ? cancRaw
          : cancRaw.filter((c) => {
              const e = String(c.estado || '').toUpperCase();
              return e === 'APROBADA' || e === 'RECHAZADA';
            })
      ).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      setDescuentos(desc);
      setCancelaciones(cancLista);
      setPendientesDesc(Number(conteoDesc.pendientes) || 0);
      setPendientesCanc(Number(conteoCanc.pendientes) || 0);
    } catch (err: unknown) {
      setDescuentos([]);
      setCancelaciones([]);
      setError(err instanceof Error ? err.message : 'No se pudieron cargar las pendientes.');
    } finally {
      setLoading(false);
    }
  }, [filtroDesc, filtroCanc]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const autorizarDescuento = async (id: string) => {
    const claveTrim = clave.trim();
    if (claveTrim.length < 8) {
      setError('Ingresa tu clave personal (mín. 8 caracteres) para autorizar.');
      return;
    }
    setAccionId(id);
    setError('');
    try {
      await ApiService.autorizarPagoDescuento(id, claveTrim);
      onCambio?.();
      await cargar();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo autorizar el descuento.');
    } finally {
      setAccionId(null);
    }
  };

  const resolverCancelacion = async (id: string, accion: 'APROBAR' | 'RECHAZAR') => {
    const claveTrim = clave.trim();
    setAccionId(`${accion}-${id}`);
    setError('');
    try {
      await ApiService.resolverSolicitudCancelacion(id, {
        accion,
        ...(claveTrim.length >= 8 ? { claveAutorizacion: claveTrim } : {}),
      });
      onCambio?.();
      await cargar();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo resolver la solicitud.');
    } finally {
      setAccionId(null);
    }
  };

  return (
    <section className="w-full bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-700" />
              Por autorizar
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Cancelaciones: admin/coord aprueban sin clave. Descuentos: requiere tu clave personal.
            </p>
          </div>
          <div className="flex rounded-lg border border-slate-200 overflow-hidden text-xs font-bold">
            <button
              type="button"
              onClick={() => setTab('CANCELACIONES')}
              className={`px-3 py-1.5 cursor-pointer ${
                tab === 'CANCELACIONES' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'
              }`}
            >
              Cancelaciones
              {pendientesCanc > 0 ? ` (${pendientesCanc})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setTab('DESCUENTOS')}
              className={`px-3 py-1.5 cursor-pointer ${
                tab === 'DESCUENTOS' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'
              }`}
            >
              Descuentos
              {pendientesDesc > 0 ? ` (${pendientesDesc})` : ''}
            </button>
          </div>
        </div>

        {tab === 'DESCUENTOS' ? (
          <label className="block max-w-sm text-[10px] font-black uppercase tracking-wider text-slate-500">
            <span className="inline-flex items-center gap-1">
              <KeyRound className="w-3 h-3" /> Tu clave personal
            </span>
            <input
              type="password"
              autoComplete="off"
              value={clave}
              onChange={(e) => setClave(e.target.value)}
              placeholder="Clave de autorización"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono"
            />
          </label>
        ) : (
          <p className="text-[11px] text-slate-500">
            Puedes autorizar o denegar cancelaciones sin ingresar clave.
          </p>
        )}
      </div>

      {error ? (
        <p className="mx-5 mt-4 text-xs text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
          {error}
        </p>
      ) : null}

      {loading ? (
        <div className="py-16 flex justify-center text-emerald-700">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : tab === 'CANCELACIONES' ? (
        <>
          <div className="px-5 pt-3 flex rounded-lg overflow-hidden text-xs font-bold gap-1">
            <button
              type="button"
              onClick={() => setFiltroCanc('PENDIENTE')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                filtroCanc === 'PENDIENTE'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              Pendientes{pendientesCanc > 0 ? ` (${pendientesCanc})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setFiltroCanc('HISTORIAL')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                filtroCanc === 'HISTORIAL'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              Historial
            </button>
          </div>
          {cancelaciones.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-slate-500">
              {filtroCanc === 'PENDIENTE'
                ? 'No hay cancelaciones pendientes.'
                : 'Aún no hay cancelaciones en el historial.'}
            </p>
          ) : (
            <div className="overflow-x-auto mt-2">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-400 uppercase tracking-wider text-[9px]">
                  <tr>
                    <th className="px-4 py-2 text-left">Fecha</th>
                    <th className="px-4 py-2 text-left">Concepto</th>
                    <th className="px-4 py-2 text-left">Tipo</th>
                    <th className="px-4 py-2 text-right">Monto</th>
                    <th className="px-4 py-2 text-left">Solicita</th>
                    {filtroCanc === 'HISTORIAL' ? (
                      <th className="px-4 py-2 text-left">Estado</th>
                    ) : (
                      <th className="px-4 py-2" />
                    )}
                  </tr>
                </thead>
                <tbody>
                  {cancelaciones.map((f) => (
                    <tr key={f.id} className="border-t border-slate-100">
                      <td className="px-4 py-2 whitespace-nowrap text-slate-600">
                        {fechaCorta(f.createdAt)}
                      </td>
                      <td className="px-4 py-2 font-semibold text-slate-800 max-w-[220px]">
                        <p>{f.concepto}</p>
                        {f.motivo ? (
                          <p className="text-[10px] text-slate-500 font-normal">{f.motivo}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-2 text-slate-600">{f.tipo}</td>
                      <td className="px-4 py-2 text-right font-black">{formatMonto(f.monto)}</td>
                      <td className="px-4 py-2 text-slate-600">{f.solicitadoPorNombre}</td>
                      {filtroCanc === 'HISTORIAL' ? (
                        <td className="px-4 py-2">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wide ${chipEstadoCancelacion(f.estado)}`}
                          >
                            {labelEstadoCancelacion(f.estado)}
                          </span>
                        </td>
                      ) : (
                        <td className="px-4 py-2 text-right space-x-1 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={accionId != null}
                            onClick={() => void resolverCancelacion(f.id, 'APROBAR')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-[10px] font-black cursor-pointer"
                          >
                            {accionId === `APROBAR-${f.id}` ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3" />
                            )}
                            Autorizar
                          </button>
                          <button
                            type="button"
                            disabled={accionId != null}
                            onClick={() => void resolverCancelacion(f.id, 'RECHAZAR')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-[10px] font-black cursor-pointer"
                          >
                            {accionId === `RECHAZAR-${f.id}` ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Ban className="w-3 h-3" />
                            )}
                            Denegar
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="px-5 pt-3 flex rounded-lg overflow-hidden text-xs font-bold gap-1">
            <button
              type="button"
              onClick={() => setFiltroDesc('PENDIENTE')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                filtroDesc === 'PENDIENTE' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              Pendientes{pendientesDesc > 0 ? ` (${pendientesDesc})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setFiltroDesc('AUTORIZADO')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                filtroDesc === 'AUTORIZADO'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              Historial
            </button>
          </div>
          {descuentos.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-slate-500">
              {filtroDesc === 'PENDIENTE'
                ? 'No hay pagos con descuento pendientes de autorizar.'
                : 'Aún no hay descuentos en el historial.'}
            </p>
          ) : (
            <div className="overflow-x-auto mt-2">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-400 uppercase tracking-wider text-[9px]">
                  <tr>
                    <th className="px-4 py-2 text-left">Fecha</th>
                    <th className="px-4 py-2 text-left">Alumno</th>
                    <th className="px-4 py-2 text-left">Folio</th>
                    <th className="px-4 py-2 text-left">Justificación</th>
                    <th className="px-4 py-2 text-right">Descuento</th>
                    <th className="px-4 py-2 text-left">Cajero</th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {descuentos.map((f) => (
                    <tr key={f.id} className="border-t border-slate-100">
                      <td className="px-4 py-2 whitespace-nowrap text-slate-600">
                        {fechaCorta(f.creadoEn)}
                      </td>
                      <td className="px-4 py-2 font-semibold text-slate-800">{f.alumnoNombre}</td>
                      <td className="px-4 py-2 font-mono text-[10px]">{f.folio || '—'}</td>
                      <td className="px-4 py-2 max-w-[240px]">
                        <p className="font-bold text-sky-800">
                          {etiquetaTipoJustificacionCobro(f.tipoJustificacion)}
                        </p>
                        <p className="text-slate-600 leading-snug">{f.comentarios}</p>
                      </td>
                      <td className="px-4 py-2 text-right font-black text-violet-800">
                        −{formatMonto(f.montoDescuento)}
                      </td>
                      <td className="px-4 py-2 text-slate-600">{f.solicitadoPorNombre}</td>
                      <td className="px-4 py-2 text-right">
                        {f.estado === 'PENDIENTE' ? (
                          <button
                            type="button"
                            disabled={accionId === f.id}
                            onClick={() => void autorizarDescuento(f.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-[10px] font-black cursor-pointer"
                          >
                            {accionId === f.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3" />
                            )}
                            Autorizar
                          </button>
                        ) : (
                          <span className="text-[10px] font-bold text-emerald-700">Autorizado</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
