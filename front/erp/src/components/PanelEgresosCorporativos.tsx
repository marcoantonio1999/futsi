/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Panel Corporativo — consume exclusivamente la API /egresos-corporativos (Swagger).
 */

import { useState, useEffect, useCallback, useMemo, type FormEvent } from 'react';
import { User, RegistroFinanciero, MetodoPago } from '../types';
import { ApiService } from '../api';
import { ClaveCorporativaCatalogo } from '../api/egresosCorporativosMappers';
import HistorialPagosTabla from './HistorialPagosTabla';
import {
  formatMonto,
  getLocalTodayISO,
  METODOS_PAGO,
} from '../constants/pagos';
import {
  getRegistroFieldErrors,
  registroFinancieroSchema,
  RegistroFinancieroFormValues,
} from '../schemas/registroFinancieroSchema';
import { mesToDateRange } from '../api/mappers';
import {
  Save,
  RotateCcw,
  Calendar,
  DollarSign,
  Tag,
  FileText,
  Shield,
  Loader2,
} from 'lucide-react';

interface PanelEgresosCorporativosProps {
  user: User;
  sedeImputacionId: string;
  vistaGlobal: boolean;
  onRegistroGuardado?: () => void;
  showMsg?: (text: string, type: 'success' | 'error') => void;
}

function emptyCorpForm(
  sedeId: string,
  responsable: string
): RegistroFinancieroFormValues {
  return {
    sedeId,
    seccion: 'gasto_corporativo',
    fecha: getLocalTodayISO(),
    clave: '',
    nombre: '',
    concepto: '',
    conceptoPresetId: '',
    monto: 0,
    recibo: '',
    responsable,
    metodoPago: 'EFECTIVO',
    notas: '',
  };
}

export default function PanelEgresosCorporativos({
  user,
  sedeImputacionId,
  vistaGlobal,
  onRegistroGuardado,
  showMsg,
}: PanelEgresosCorporativosProps) {
  const [claves, setClaves] = useState<ClaveCorporativaCatalogo[]>([]);
  const [registros, setRegistros] = useState<RegistroFinanciero[]>([]);
  const [mesHistorial, setMesHistorial] = useState(() => getLocalTodayISO().slice(0, 7));
  const [form, setForm] = useState<RegistroFinancieroFormValues>(() =>
    emptyCorpForm(sedeImputacionId, user.nombre)
  );
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof RegistroFinancieroFormValues, string>>
  >({});
  const [loadingClaves, setLoadingClaves] = useState(true);
  const [loadingHistorial, setLoadingHistorial] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const clavesPermitidas = useMemo(() => claves.map((c) => c.clave), [claves]);

  useEffect(() => {
    setLoadingClaves(true);
    ApiService.getEgresosCorporativosClaves()
      .then(setClaves)
      .catch(() => setClaves([]))
      .finally(() => setLoadingClaves(false));
  }, []);

  useEffect(() => {
    setForm((prev) => ({ ...prev, sedeId: sedeImputacionId }));
  }, [sedeImputacionId]);

  const cargarHistorial = useCallback(async () => {
    setLoadingHistorial(true);
    try {
      const { fechaDesde, fechaHasta } = mesToDateRange(mesHistorial);
      const lista = await ApiService.getEgresosCorporativos(
        vistaGlobal ? undefined : sedeImputacionId,
        undefined,
        { fechaDesde, fechaHasta }
      );
      setRegistros(lista);
    } catch {
      setRegistros([]);
      showMsg?.('No se pudo cargar el historial.', 'error');
    } finally {
      setLoadingHistorial(false);
    }
  }, [mesHistorial, sedeImputacionId, vistaGlobal, showMsg]);

  useEffect(() => {
    if (!vistaGlobal && !sedeImputacionId) return;
    void cargarHistorial();
  }, [cargarHistorial, vistaGlobal, sedeImputacionId]);

  const aplicarClave = (item: ClaveCorporativaCatalogo) => {
    setForm((prev) => ({
      ...prev,
      clave: item.clave,
      concepto: item.label,
      conceptoPresetId: item.clave.toLowerCase(),
      monto: item.montoSugerido ?? prev.monto,
    }));
    setFieldErrors((e) => {
      const next = { ...e };
      delete next.clave;
      delete next.concepto;
      delete next.monto;
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!sedeImputacionId) {
      showMsg?.('Selecciona la sede de imputación antes de registrar.', 'error');
      return;
    }

    const parsed = registroFinancieroSchema.safeParse({
      ...form,
      sedeId: sedeImputacionId,
      seccion: 'gasto_corporativo' as const,
      responsable: form.responsable?.trim() || user.nombre,
    });

    if (!parsed.success) {
      setFieldErrors(getRegistroFieldErrors(parsed.error));
      return;
    }

    const clave = parsed.data.clave?.toUpperCase();
    if (clave && clavesPermitidas.length > 0 && !clavesPermitidas.includes(clave)) {
      setFieldErrors({ clave: 'Clave no permitida por /egresos-corporativos/claves.' });
      return;
    }

    setSubmitting(true);
    try {
      const nuevo = await ApiService.registrarEgresoCorporativo({
        sedeId: sedeImputacionId,
        seccion: 'gasto_corporativo',
        fecha: parsed.data.fecha,
        clave: clave || 'OTR',
        concepto: parsed.data.concepto,
        monto: parsed.data.monto,
        recibo: parsed.data.recibo?.trim() || undefined,
        responsable: parsed.data.responsable?.trim() || user.nombre,
        metodoPago: parsed.data.metodoPago,
        notas: parsed.data.notas?.trim() || undefined,
        registradoPor: user.nombre,
      });
      setRegistros((prev) => [nuevo, ...prev]);
      setForm(emptyCorpForm(sedeImputacionId, user.nombre));
      setFieldErrors({});
      showMsg?.('Egreso corporativo registrado.', 'success');
      onRegistroGuardado?.();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al registrar.';
      setFieldErrors({ concepto: message });
      showMsg?.(message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col bg-white">
      <form onSubmit={handleSubmit} className="p-5 space-y-4 border-b border-gray-100" noValidate>
        <div>
          <h4 className="text-sm font-black text-gray-800">Registrar egreso corporativo</h4>
        </div>

        {loadingClaves ? (
          <p className="text-xs text-gray-400 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Cargando claves…
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {claves.map((item) => (
              <button
                key={item.clave}
                type="button"
                onClick={() => aplicarClave(item)}
                className={`px-2.5 py-1 rounded-full text-[9px] font-bold cursor-pointer border ${
                  form.clave === item.clave
                    ? 'bg-indigo-100 text-indigo-900 border-indigo-300'
                    : 'bg-gray-50 border-gray-200 text-gray-500 hover:bg-gray-100'
                }`}
              >
                <span className="font-mono">{item.clave}</span> {item.label}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="text-[9px] font-bold text-gray-400 uppercase">
            Clave
            <select
              value={form.clave || ''}
              onChange={(e) => {
                const item = claves.find((c) => c.clave === e.target.value);
                if (item) aplicarClave(item);
              }}
              className="mt-1 w-full px-2 py-1.5 border rounded-lg text-xs font-mono font-bold block"
            >
              <option value="">— Seleccionar —</option>
              {claves.map((c) => (
                <option key={c.clave} value={c.clave}>
                  {c.clave} — {c.label}
                </option>
              ))}
            </select>
            {fieldErrors.clave && (
              <p className="text-[10px] text-red-600 mt-0.5">{fieldErrors.clave}</p>
            )}
          </label>

          <label className="text-[9px] font-bold text-gray-400 uppercase">
            Fecha
            <div className="relative mt-1">
              <Calendar className="absolute left-2 top-2 w-3.5 h-3.5 text-gray-400" />
              <input
                type="date"
                value={form.fecha}
                max={getLocalTodayISO()}
                onChange={(e) => setForm((p) => ({ ...p, fecha: e.target.value }))}
                className="w-full pl-8 pr-2 py-1.5 border rounded-lg text-xs font-bold"
              />
            </div>
          </label>

          <label className="sm:col-span-2 lg:col-span-1 text-[9px] font-bold text-gray-400 uppercase">
            Concepto
            <div className="relative mt-1">
              <Tag className="absolute left-2 top-2 w-3.5 h-3.5 text-gray-400" />
              <input
                value={form.concepto}
                onChange={(e) => setForm((p) => ({ ...p, concepto: e.target.value }))}
                className="w-full pl-8 py-1.5 border rounded-lg text-xs block"
              />
            </div>
            {fieldErrors.concepto && (
              <p className="text-[10px] text-red-600">{fieldErrors.concepto}</p>
            )}
          </label>

          <label className="text-[9px] font-bold text-gray-400 uppercase">
            Monto
            <div className="relative mt-1">
              <DollarSign className="absolute left-2 top-2 w-3.5 h-3.5 text-gray-400" />
              <input
                type="number"
                min={1}
                value={form.monto || ''}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    monto: e.target.value === '' ? 0 : Number(e.target.value),
                  }))
                }
                className="w-full pl-8 py-1.5 border rounded-lg text-xs font-black"
              />
            </div>
          </label>

          <label className="text-[9px] font-bold text-gray-400 uppercase">
            Recibo (opcional)
            <div className="relative mt-1">
              <FileText className="absolute left-2 top-2 w-3.5 h-3.5 text-gray-400" />
              <input
                value={form.recibo || ''}
                onChange={(e) => setForm((p) => ({ ...p, recibo: e.target.value }))}
                placeholder="No. recibo"
                className="w-full pl-8 py-1.5 border rounded-lg text-xs"
              />
            </div>
          </label>

          <label className="sm:col-span-2 lg:col-span-3 text-[9px] font-bold text-gray-400 uppercase">
            Responsable
            <div className="relative mt-1">
              <Shield className="absolute left-2 top-2 w-3.5 h-3.5 text-gray-400" />
              <input
                value={form.responsable}
                onChange={(e) => setForm((p) => ({ ...p, responsable: e.target.value }))}
                className="w-full pl-8 py-1.5 border rounded-lg text-xs"
              />
            </div>
          </label>

          <div className="sm:col-span-2 lg:col-span-3">
            <span className="text-[9px] font-bold text-gray-400 uppercase block mb-1">
              Método de pago
            </span>
            <div className="flex gap-2">
              {METODOS_PAGO.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, metodoPago: m.id as MetodoPago }))}
                  className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                    form.metodoPago === m.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-gray-100 text-gray-500'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setForm(emptyCorpForm(sedeImputacionId, user.nombre))}
            className="px-3 py-2 bg-gray-100 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Limpiar
          </button>
          <button
            type="submit"
            disabled={submitting || !sedeImputacionId}
            className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {submitting ? 'Guardando…' : 'Registrar'}
          </button>
        </div>
      </form>

      <div className="px-5 pb-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
            Periodo del historial
          </p>
          <input
            type="month"
            value={mesHistorial}
            onChange={(e) => setMesHistorial(e.target.value)}
            className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs font-bold focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>
        <HistorialPagosTabla
          titulo="Historial de egresos corporativos"
          mensajeVacio={`Sin egresos corporativos en ${mesHistorial}`}
          loading={loadingHistorial}
          maxHeightClass="max-h-[28rem]"
          mostrarRealizadoPor
          filas={registros.map((r) => ({
            id: r.id,
            monto: r.monto,
            fecha: r.fecha,
            metodoPago: r.metodoPago,
            concepto: r.concepto,
            realizadoPor: r.registradoPor,
            recibo: r.recibo,
          }))}
        />
        {!loadingHistorial && registros.length > 0 && (
          <p className="text-[10px] font-bold text-indigo-700 text-right">
            Total del periodo: {formatMonto(registros.reduce((s, r) => s + r.monto, 0))}
          </p>
        )}
      </div>
    </div>
  );
}
