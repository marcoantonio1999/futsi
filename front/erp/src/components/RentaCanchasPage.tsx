/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Ingresos — Renta de canchas: cobro, clientes y cancelaciones.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { User, Sede, MetodoPago } from '../types';
import { ApiService } from '../api';
import { isSedeLocked, resolveInitialSedeId } from '../utils/roles';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import { canVerCancelacionesPagos } from '../utils/permisos';
import { canGestionarRentaCanchas } from '../utils/permisosCatalogo';
import {
  formatMonto,
  getLocalTodayISO,
  METODOS_PAGO,
} from '../constants/pagos';
import type {
  ClienteRentaCancha,
  DeudaRentaCancha,
  HojaClienteRenta,
} from '../api/services/rentaCanchaService';
import type { NotaPago } from '../api/notasPagoMappers';
import { abrirComprobanteNotaPago } from '../utils/notaPagoPdf';
import CancelacionesPagosPanel from './CancelacionesPagosPanel';
import CancelarPagoModal, { type CancelarPagoTarget } from './CancelarPagoModal';
import HistorialPagosTabla, { type FilaHistorialPago } from './HistorialPagosTabla';
import NotasPagoInscritoPanel from './NotasPagoInscritoPanel';
import StepperPagos, { type PasoStepperPagos } from './StepperPagos';
import PasoPostCobroAcciones from './PasoPostCobroAcciones';
import NotaPagoBanner from './NotaPagoBanner';
import { motion, AnimatePresence } from 'motion/react';
import { imprimirEstadoCuentaRentaCancha } from '../utils/imprimirEstadoCuenta';
import {
  Landmark,
  AlertCircle,
  CheckCircle2,
  Receipt,
  Ban,
  Search,
  UserPlus,
  ArrowLeft,
  MapPin,
  Loader2,
  Pencil,
  Users,
  Wallet,
  Plus,
  Printer,
} from 'lucide-react';

interface RentaCanchasPageProps {
  user: User;
}

type VistaRenta = 'cobro' | 'clientes' | 'cancelaciones';

export default function RentaCanchasPage({ user }: RentaCanchasPageProps) {
  const sedeLocked = isSedeLocked(user);
  const puedeVerCancelaciones = canVerCancelacionesPagos(user);
  const puedeGestionar = canGestionarRentaCanchas(user);

  const [sedes, setSedes] = useState<Sede[]>([]);
  const [sedeId, setSedeId] = useState('');
  const [loadingSedes, setLoadingSedes] = useState(false);
  const [vista, setVista] = useState<VistaRenta>('cobro');
  const [paso, setPaso] = useState<PasoStepperPagos>(1);

  const [clientes, setClientes] = useState<ClienteRentaCancha[]>([]);
  const [loadingClientes, setLoadingClientes] = useState(false);
  const [qCliente, setQCliente] = useState('');
  const [clienteId, setClienteId] = useState<string | null>(null);
  const [clienteLabel, setClienteLabel] = useState('');
  const [mostrarAltaRapida, setMostrarAltaRapida] = useState(false);

  const [hoja, setHoja] = useState<HojaClienteRenta | null>(null);
  const [loadingHoja, setLoadingHoja] = useState(false);
  const [hojaRefreshKey, setHojaRefreshKey] = useState(0);
  const [cancelacionesRefreshKey, setCancelacionesRefreshKey] = useState(0);
  const [ultimaNotaPago, setUltimaNotaPago] = useState<NotaPago | null>(null);

  const [actionMessage, setActionMessage] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);

  const showMsg = useCallback((text: string, type: 'success' | 'error') => {
    setActionMessage({ text, type });
    setTimeout(() => setActionMessage(null), 5000);
  }, []);

  useEffect(() => {
    const loadSedes = async () => {
      setLoadingSedes(true);
      try {
        const list = await cargarSedesOperativas(user);
        setSedes(list);
        setSedeId(resolveInitialSedeId(user, list));
      } catch {
        showMsg('Error cargando sedes.', 'error');
      } finally {
        setLoadingSedes(false);
      }
    };
    void loadSedes();
  }, [user, showMsg]);

  const sedeNombre = sedes.find((s) => s.id === sedeId)?.nombre ?? 'Sede';

  const cambiarSede = (id: string) => {
    setSedeId(id);
    setClienteId(null);
    setClienteLabel('');
    setHoja(null);
    setUltimaNotaPago(null);
    setMostrarAltaRapida(false);
    setPaso(1);
    setQCliente('');
  };

  useEffect(() => {
    if (vista === 'cancelaciones' && !puedeVerCancelaciones) {
      setVista('cobro');
    }
  }, [vista, puedeVerCancelaciones]);

  const tabs = useMemo(() => {
    const base: { id: VistaRenta; label: string; icon: typeof Receipt }[] = [
      { id: 'cobro', label: 'Cobro', icon: Receipt },
      { id: 'clientes', label: 'Clientes', icon: Users },
    ];
    if (puedeVerCancelaciones) {
      base.push({ id: 'cancelaciones', label: 'Cancelaciones', icon: Ban });
    }
    return base;
  }, [puedeVerCancelaciones]);

  const cargarClientes = useCallback(
    async (opts?: { q?: string; activo?: 'true' | 'false' }) => {
      if (!sedeId) {
        setClientes([]);
        return;
      }
      setLoadingClientes(true);
      try {
        const list = await ApiService.listClientesRenta({
          sedeId,
          q: opts?.q,
          activo: opts?.activo,
        });
        setClientes(list);
      } catch (err) {
        setClientes([]);
        showMsg(
          err instanceof Error ? err.message : 'No se pudieron cargar los clientes.',
          'error'
        );
      } finally {
        setLoadingClientes(false);
      }
    },
    [sedeId, showMsg]
  );

  useEffect(() => {
    if (vista === 'cobro' && paso === 1) {
      void cargarClientes({ q: qCliente, activo: 'true' });
    }
    if (vista === 'clientes') {
      void cargarClientes({ q: qCliente });
    }
  }, [vista, paso, sedeId, cargarClientes]);

  useEffect(() => {
    if (vista !== 'cobro' || paso === 1 || !clienteId) return;
    let cancelled = false;
    const load = async () => {
      setLoadingHoja(true);
      try {
        const data = await ApiService.getHojaClienteRenta(clienteId);
        if (!cancelled) setHoja(data);
      } catch (err) {
        if (!cancelled) {
          setHoja(null);
          showMsg(
            err instanceof Error ? err.message : 'No se pudo cargar el estado de cuenta.',
            'error'
          );
        }
      } finally {
        if (!cancelled) setLoadingHoja(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [vista, paso, clienteId, hojaRefreshKey, showMsg]);

  const seleccionarCliente = (c: ClienteRentaCancha) => {
    setClienteId(c.id);
    setClienteLabel(c.nombre);
    setUltimaNotaPago(null);
    setMostrarAltaRapida(false);
    setPaso(2);
  };

  const limpiarCliente = () => {
    setClienteId(null);
    setClienteLabel('');
    setHoja(null);
    setUltimaNotaPago(null);
    setMostrarAltaRapida(false);
    setPaso(1);
  };

  const onPagoRegistrado = (nota: NotaPago | null) => {
    setUltimaNotaPago(nota);
    setHojaRefreshKey((k) => k + 1);
    setCancelacionesRefreshKey((k) => k + 1);
    setPaso(3);
  };

  const imprimirComprobante = async () => {
    if (!ultimaNotaPago) {
      showMsg('Aún no hay comprobante para imprimir.', 'error');
      return;
    }
    try {
      await abrirComprobanteNotaPago(ultimaNotaPago);
    } catch (err) {
      showMsg(
        err instanceof Error ? err.message : 'No se pudo abrir el comprobante.',
        'error'
      );
    }
  };

  return (
    <div id="renta-canchas-view" className="w-full mx-auto p-1.5 sm:p-4">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden flex flex-col border border-gray-100 min-h-[700px] text-neutral-800">
        <div className="bg-gradient-to-r from-teal-700 via-teal-600 to-cyan-600 text-white p-6 sm:p-8 space-y-4">
          <div className="text-center space-y-3">
            <Landmark className="w-10 h-10 mx-auto text-white/90" />
            <h2 className="text-2xl font-black tracking-tight">Ingresos — Renta de canchas</h2>
            <p className="text-sm text-teal-50/95 max-w-lg mx-auto">
              Busca o registra un cliente, consulta el estado de cuenta, crea cargos y cobra
              (parcial o con excedente a saldo a favor).
            </p>
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <label className="text-[9px] uppercase font-bold text-teal-100 tracking-wider block">
              Sede
            </label>
            <div className="relative">
              <MapPin className="absolute left-3 top-2.5 w-3.5 h-3.5 text-teal-200" />
              <select
                id="select-renta-canchas-sede"
                value={sedeId}
                onChange={(e) => cambiarSede(e.target.value)}
                disabled={sedeLocked || sedes.length <= 1 || loadingSedes}
                className="w-full bg-teal-950/30 border border-teal-300/30 rounded-xl pl-8.5 pr-3 py-2 text-white text-xs font-bold focus:outline-none focus:ring-1 focus:ring-white cursor-pointer disabled:opacity-80"
              >
                {loadingSedes ? (
                  <option>Cargando...</option>
                ) : sedes.length === 0 ? (
                  <option value="">Sin sedes activas</option>
                ) : (
                  sedes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre}
                    </option>
                  ))
                )}
              </select>
            </div>
            <p className="text-[10px] text-teal-50/80 text-center">
              Solo sedes activas · {sedeNombre}
            </p>
          </div>
        </div>

        <div className="flex border-b border-gray-100 bg-gray-50/60 overflow-x-auto">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setVista(id)}
              className={`flex items-center gap-1.5 px-5 py-3 text-[11px] font-black uppercase tracking-wider transition cursor-pointer border-b-2 whitespace-nowrap ${
                vista === id
                  ? 'border-teal-500 text-teal-700 bg-white'
                  : 'border-transparent text-gray-400 hover:text-gray-600 hover:bg-gray-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        <AnimatePresence>
          {actionMessage && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className={`px-6 py-3 text-xs border-b flex items-center gap-2 ${
                actionMessage.type === 'error'
                  ? 'bg-red-50 text-red-800 border-red-100'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-100'
              }`}
            >
              {actionMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{actionMessage.text}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {vista === 'clientes' && (
          <div className="p-5 sm:p-8 flex-1">
            <ClientesRentaPanel
              sedeId={sedeId}
              puedeGestionar={puedeGestionar}
              clientes={clientes}
              loading={loadingClientes}
              q={qCliente}
              onQChange={setQCliente}
              onBuscar={() => void cargarClientes({ q: qCliente })}
              onRefresh={() => void cargarClientes({ q: qCliente })}
              showMsg={showMsg}
              onIrACobro={(c) => {
                setVista('cobro');
                seleccionarCliente(c);
              }}
            />
          </div>
        )}

        {vista === 'cancelaciones' && puedeVerCancelaciones && (
          <div className="p-5 sm:p-8 flex-1">
            <CancelacionesPagosPanel
              tipo="RENTA_CANCHA"
              origenModulo="RENTA_CANCHA"
              sedeId={sedeId || undefined}
              refreshKey={cancelacionesRefreshKey}
              showMsg={showMsg}
              variante="renta"
            />
          </div>
        )}

        {vista === 'cobro' && (
          <div className="p-5 sm:p-8 flex-1 space-y-5">
            <StepperPagos
              pasoActivo={paso}
              acento="renta"
              pasos={[
                { id: 1, titulo: 'Cliente', descripcion: 'Buscar o registrar' },
                { id: 2, titulo: 'Cobro', descripcion: 'Estado de cuenta y pago' },
                { id: 3, titulo: 'Listo', descripcion: 'Comprobante' },
              ]}
            />

            {paso === 1 ? (
              <div className="space-y-5">
                <div className="rounded-2xl border border-teal-100 bg-gradient-to-b from-teal-50/50 to-white p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="flex-1 min-w-[200px] space-y-1">
                      <label className="text-[10px] uppercase font-bold text-teal-800 tracking-wider">
                        Buscar cliente
                      </label>
                      <div className="relative">
                        <Search className="absolute left-3 top-2.5 w-4 h-4 text-teal-400" />
                        <input
                          type="search"
                          value={qCliente}
                          onChange={(e) => setQCliente(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void cargarClientes({ q: qCliente, activo: 'true' });
                            }
                          }}
                          placeholder="Nombre, teléfono o email"
                          className="w-full border border-teal-200 rounded-xl pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void cargarClientes({ q: qCliente, activo: 'true' })}
                      className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold cursor-pointer"
                    >
                      Buscar
                    </button>
                    {puedeGestionar ? (
                      <button
                        type="button"
                        onClick={() => setMostrarAltaRapida((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border-2 border-teal-200 bg-white text-teal-800 text-sm font-bold hover:border-teal-400 cursor-pointer"
                      >
                        <UserPlus className="w-4 h-4" />
                        Cliente nuevo
                      </button>
                    ) : null}
                  </div>

                  {mostrarAltaRapida && puedeGestionar ? (
                    <AltaClienteRentaForm
                      sedeId={sedeId}
                      showMsg={showMsg}
                      onCreado={(c) => {
                        showMsg('Cliente registrado.', 'success');
                        seleccionarCliente(c);
                      }}
                      onCancel={() => setMostrarAltaRapida(false)}
                    />
                  ) : null}

                  {loadingClientes ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-teal-700 text-sm">
                      <Loader2 className="w-4 h-4 animate-spin" /> Cargando clientes…
                    </div>
                  ) : clientes.length === 0 ? (
                    <div className="py-8 text-center text-gray-400 space-y-2">
                      <Landmark className="w-12 h-12 mx-auto opacity-30" />
                      <p className="text-sm font-semibold">Sin clientes activos en esta sede</p>
                      <p className="text-xs max-w-md mx-auto">
                        Busca por nombre o registra un cliente nuevo para comenzar el cobro.
                      </p>
                    </div>
                  ) : (
                    <ul className="divide-y divide-teal-50 rounded-xl border border-teal-100 overflow-hidden">
                      {clientes.map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            onClick={() => seleccionarCliente(c)}
                            className="w-full text-left px-4 py-3 hover:bg-teal-50/80 cursor-pointer flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-gray-900 truncate">{c.nombre}</p>
                              <p className="text-xs text-gray-500">
                                {[c.telefono, c.email].filter(Boolean).join(' · ') || 'Sin contacto'}
                              </p>
                            </div>
                            {c.saldoAFavor > 0.009 ? (
                              <span className="text-[11px] font-bold text-teal-700 bg-teal-50 border border-teal-100 rounded-lg px-2 py-1">
                                Saldo a favor {formatMonto(c.saldoAFavor)}
                              </span>
                            ) : null}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : null}

            {paso === 2 && clienteId ? (
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-bold text-teal-800 uppercase tracking-wider">
                    Estado de cuenta · {clienteLabel}
                  </p>
                  <button
                    type="button"
                    onClick={limpiarCliente}
                    className="text-sm font-bold text-teal-800 cursor-pointer hover:underline"
                  >
                    Cambiar cliente
                  </button>
                </div>
                {loadingHoja && !hoja ? (
                  <div className="flex items-center justify-center gap-2 py-12 text-teal-700 text-sm">
                    <Loader2 className="w-4 h-4 animate-spin" /> Cargando hoja…
                  </div>
                ) : hoja ? (
                  <HojaCobroRentaPanel
                    hoja={hoja}
                    puedeGestionar={puedeGestionar}
                    puedeCancelar={puedeVerCancelaciones}
                    showMsg={showMsg}
                    onRefresh={() => setHojaRefreshKey((k) => k + 1)}
                    onPagoRegistrado={onPagoRegistrado}
                    onHojaLocal={(h) => setHoja(h)}
                  />
                ) : (
                  <p className="text-sm text-gray-500 text-center py-8">
                    No se pudo cargar el estado de cuenta.
                  </p>
                )}
              </section>
            ) : null}

            {paso === 2 && !clienteId ? (
              <p className="text-sm text-gray-500 text-center py-8">
                Selecciona un cliente para continuar al cobro.
              </p>
            ) : null}

            {paso === 3 && clienteId ? (
              <PasoPostCobroAcciones
                nombrePersona={clienteLabel || 'cliente'}
                acento="renta"
                labelOtro="Otro cliente"
                labelCobrarOtraVez="Otro cobro (mismo cliente)"
                onImprimir={imprimirComprobante}
                onCobrarOtraVez={() => {
                  setUltimaNotaPago(null);
                  setPaso(2);
                  setHojaRefreshKey((k) => k + 1);
                }}
                onOtroAlumno={limpiarCliente}
              >
                <div className="space-y-4">
                  {ultimaNotaPago ? (
                    <NotaPagoBanner
                      nota={ultimaNotaPago}
                      onCerrar={() => setUltimaNotaPago(null)}
                    />
                  ) : null}
                  {hoja ? (
                    <EstadoCuentaResumen hoja={hoja} soloLectura />
                  ) : null}
                </div>
              </PasoPostCobroAcciones>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

function AltaClienteRentaForm({
  sedeId,
  showMsg,
  onCreado,
  onCancel,
  initial,
}: {
  sedeId: string;
  showMsg: (t: string, ty: 'success' | 'error') => void;
  onCreado: (c: ClienteRentaCancha) => void;
  onCancel?: () => void;
  initial?: ClienteRentaCancha | null;
}) {
  const [nombre, setNombre] = useState(initial?.nombre ?? '');
  const [telefono, setTelefono] = useState(initial?.telefono ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');
  const [notas, setNotas] = useState(initial?.notas ?? '');
  const [saving, setSaving] = useState(false);
  const editando = Boolean(initial?.id);

  const guardar = async () => {
    if (!nombre.trim()) {
      showMsg('El nombre es obligatorio.', 'error');
      return;
    }
    if (!editando && !sedeId) {
      showMsg('Selecciona una sede.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editando && initial) {
        const c = await ApiService.updateClienteRenta(initial.id, {
          nombre: nombre.trim(),
          telefono: telefono.trim() || null,
          email: email.trim() || null,
          notas: notas.trim() || null,
        });
        onCreado(c);
      } else {
        const c = await ApiService.createClienteRenta({
          sedeId,
          nombre: nombre.trim(),
          ...(telefono.trim() ? { telefono: telefono.trim() } : {}),
          ...(email.trim() ? { email: email.trim() } : {}),
          ...(notas.trim() ? { notas: notas.trim() } : {}),
        });
        onCreado(c);
      }
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudo guardar el cliente.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-teal-200 bg-white p-4 space-y-3">
      <p className="text-sm font-bold text-gray-900">
        {editando ? 'Editar cliente' : 'Alta rápida de cliente'}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="space-y-1 sm:col-span-2">
          <span className="text-[10px] uppercase font-bold text-gray-500">Nombre *</span>
          <input
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30"
          />
        </label>
        <label className="space-y-1">
          <span className="text-[10px] uppercase font-bold text-gray-500">Teléfono</span>
          <input
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30"
          />
        </label>
        <label className="space-y-1">
          <span className="text-[10px] uppercase font-bold text-gray-500">Email</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30"
          />
        </label>
        <label className="space-y-1 sm:col-span-2">
          <span className="text-[10px] uppercase font-bold text-gray-500">Notas</span>
          <textarea
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            rows={2}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30"
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void guardar()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold cursor-pointer disabled:opacity-60"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          {editando ? 'Guardar cambios' : 'Crear y cobrar'}
        </button>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-gray-200 text-sm font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            Cancelar
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ClientesRentaPanel({
  sedeId,
  puedeGestionar,
  clientes,
  loading,
  q,
  onQChange,
  onBuscar,
  onRefresh,
  showMsg,
  onIrACobro,
}: {
  sedeId: string;
  puedeGestionar: boolean;
  clientes: ClienteRentaCancha[];
  loading: boolean;
  q: string;
  onQChange: (v: string) => void;
  onBuscar: () => void;
  onRefresh: () => void;
  showMsg: (t: string, ty: 'success' | 'error') => void;
  onIrACobro: (c: ClienteRentaCancha) => void;
}) {
  const [modo, setModo] = useState<'lista' | 'nuevo' | 'editar'>('lista');
  const [editando, setEditando] = useState<ClienteRentaCancha | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const toggleActivo = async (c: ClienteRentaCancha) => {
    if (!puedeGestionar) return;
    setTogglingId(c.id);
    try {
      await ApiService.updateClienteRenta(c.id, { activo: !c.activo });
      showMsg(c.activo ? 'Cliente dado de baja.' : 'Cliente activado.', 'success');
      onRefresh();
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudo actualizar.', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-gray-900">Clientes de renta</h3>
          <p className="text-sm text-gray-500">Alta, edición y activación por sede.</p>
        </div>
        {puedeGestionar && modo === 'lista' ? (
          <button
            type="button"
            onClick={() => {
              setEditando(null);
              setModo('nuevo');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Nuevo cliente
          </button>
        ) : null}
      </div>

      {modo === 'nuevo' || modo === 'editar' ? (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => {
              setModo('lista');
              setEditando(null);
            }}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-teal-800 hover:text-teal-950 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> Volver al listado
          </button>
          <AltaClienteRentaForm
            sedeId={sedeId}
            initial={modo === 'editar' ? editando : null}
            showMsg={showMsg}
            onCreado={() => {
              showMsg(
                modo === 'editar' ? 'Cliente actualizado.' : 'Cliente registrado.',
                'success'
              );
              setModo('lista');
              setEditando(null);
              onRefresh();
            }}
            onCancel={() => {
              setModo('lista');
              setEditando(null);
            }}
          />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
              <input
                value={q}
                onChange={(e) => onQChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onBuscar();
                  }
                }}
                placeholder="Buscar…"
                className="w-full border border-gray-200 rounded-xl pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              />
            </div>
            <button
              type="button"
              onClick={onBuscar}
              className="px-4 py-2 rounded-xl bg-teal-600 text-white text-sm font-bold cursor-pointer hover:bg-teal-700"
            >
              Buscar
            </button>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-teal-700 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" /> Cargando…
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-gray-100">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-[10px] uppercase tracking-wider text-gray-500">
                  <tr>
                    <th className="text-left px-3 py-2 font-bold">Nombre</th>
                    <th className="text-left px-3 py-2 font-bold">Contacto</th>
                    <th className="text-right px-3 py-2 font-bold">Saldo a favor</th>
                    <th className="text-center px-3 py-2 font-bold">Activo</th>
                    <th className="text-right px-3 py-2 font-bold">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {clientes.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-8 text-center text-gray-400">
                        Sin clientes
                      </td>
                    </tr>
                  ) : (
                    clientes.map((c) => (
                      <tr key={c.id} className="hover:bg-teal-50/40">
                        <td className="px-3 py-2.5 font-semibold text-gray-900">{c.nombre}</td>
                        <td className="px-3 py-2.5 text-xs text-gray-500">
                          {[c.telefono, c.email].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium">
                          {formatMonto(c.saldoAFavor)}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            className={`inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                              c.activo
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-gray-100 text-gray-500'
                            }`}
                          >
                            {c.activo ? 'Sí' : 'Baja'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onIrACobro(c)}
                            className="text-xs font-bold text-teal-700 hover:underline cursor-pointer"
                          >
                            Cobrar
                          </button>
                          {puedeGestionar ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditando(c);
                                  setModo('editar');
                                }}
                                className="inline-flex items-center gap-0.5 text-xs font-bold text-gray-600 hover:text-gray-900 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" /> Editar
                              </button>
                              <button
                                type="button"
                                disabled={togglingId === c.id}
                                onClick={() => void toggleActivo(c)}
                                className="text-xs font-bold text-gray-500 hover:text-gray-800 cursor-pointer disabled:opacity-50"
                              >
                                {c.activo ? 'Dar de baja' : 'Activar'}
                              </button>
                            </>
                          ) : null}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function EstadoCuentaResumen({
  hoja,
  soloLectura,
}: {
  hoja: HojaClienteRenta;
  soloLectura?: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <ResumenChip label="Adeudo" value={formatMonto(hoja.totalAdeudo)} tone="warn" />
        <ResumenChip
          label="Saldo a favor"
          value={formatMonto(hoja.saldoAFavor)}
          tone="ok"
        />
        <ResumenChip
          label="Pagado"
          value={formatMonto(hoja.resumen.montoPagado)}
          tone="neutral"
        />
        <ResumenChip
          label="Descuentos"
          value={formatMonto(hoja.resumen.montoDescuentos)}
          tone="neutral"
        />
      </div>

      <div className="rounded-xl border border-gray-100 overflow-hidden">
        <div className="bg-gray-50 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-gray-500">
          Deudas abiertas
        </div>
        {hoja.deudas.length === 0 ? (
          <p className="px-3 py-4 text-sm text-gray-400">Sin deudas pendientes.</p>
        ) : (
          <ul className="divide-y divide-gray-50">
            {hoja.deudas.map((d) => (
              <li
                key={d.id}
                className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900">
                    {d.conceptoTexto || 'Cargo renta'}
                  </p>
                  <p className="text-xs text-gray-500">
                    Neto {formatMonto(d.montoNeto)} · Pagado {formatMonto(d.montoPagado)}
                  </p>
                </div>
                <span className="font-bold text-amber-700">
                  {formatMonto(d.montoPendiente)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {!soloLectura ? null : (
        <div className="rounded-xl border border-gray-100 overflow-hidden">
          <div className="bg-gray-50 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-gray-500">
            Historial reciente
          </div>
          {hoja.historial.length === 0 ? (
            <p className="px-3 py-4 text-sm text-gray-400">Sin pagos registrados.</p>
          ) : (
            <ul
              className={`divide-y divide-gray-50 ${
                hoja.historial.length > 6 ? 'max-h-64 overflow-y-auto' : ''
              }`}
            >
              {[...hoja.historial].reverse().slice(0, 8).map((h) => (
                <li
                  key={h.id}
                  className="px-3 py-2 flex flex-wrap justify-between gap-2 text-sm"
                >
                  <div>
                    <p className="font-medium text-gray-800">{h.concepto || 'Pago'}</p>
                    <p className="text-xs text-gray-500">
                      {h.fechaTexto || h.fecha}
                      {h.folio ? ` · ${h.folio}` : ''}
                    </p>
                  </div>
                  <span className="font-bold text-teal-700">{formatMonto(h.monto)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function ResumenChip({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: 'ok' | 'warn' | 'neutral';
}) {
  const cls =
    tone === 'ok'
      ? 'border-teal-100 bg-teal-50/80 text-teal-900'
      : tone === 'warn'
        ? 'border-amber-100 bg-amber-50/80 text-amber-900'
        : 'border-gray-100 bg-gray-50 text-gray-800';
  return (
    <div className={`rounded-xl border p-3 ${cls}`}>
      <p className="text-[10px] uppercase font-bold tracking-wider opacity-70">{label}</p>
      <p className="text-base font-black mt-0.5">{value}</p>
    </div>
  );
}

function HojaCobroRentaPanel({
  hoja,
  puedeGestionar,
  puedeCancelar = false,
  showMsg,
  onRefresh,
  onPagoRegistrado,
  onHojaLocal,
}: {
  hoja: HojaClienteRenta;
  puedeGestionar: boolean;
  puedeCancelar?: boolean;
  showMsg: (t: string, ty: 'success' | 'error') => void;
  onRefresh: () => void;
  onPagoRegistrado: (nota: NotaPago | null) => void;
  onHojaLocal: (h: HojaClienteRenta) => void;
}) {
  const NUEVO_CARGO = '__nuevo__';
  const SOLO_PAGO = '__solo_pago__';
  const deudaDefault = hoja.deudas[0] ?? null;
  const alCorriente = !deudaDefault || deudaDefault.montoPendiente <= 0.009;

  const [destinoCobro, setDestinoCobro] = useState(
    deudaDefault?.id ?? SOLO_PAGO
  );
  const [concepto, setConcepto] = useState(
    deudaDefault?.conceptoTexto || (alCorriente ? 'Anticipo renta cancha' : 'Renta de cancha')
  );
  const [montoBruto, setMontoBruto] = useState(
    deudaDefault && deudaDefault.montoPendiente > 0
      ? String(deudaDefault.montoPendiente)
      : ''
  );
  const [descuento, setDescuento] = useState('');
  const [montoPago, setMontoPago] = useState(
    deudaDefault && deudaDefault.montoPendiente > 0
      ? String(deudaDefault.montoPendiente)
      : ''
  );
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('EFECTIVO');
  const [fechaPago, setFechaPago] = useState(getLocalTodayISO());
  const [aplicarSaldo, setAplicarSaldo] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cancelarTarget, setCancelarTarget] = useState<CancelarPagoTarget | null>(null);

  const filasHistorial: FilaHistorialPago[] = useMemo(
    () =>
      hoja.historial.map((h) => {
        const fechaIso = (h.fecha || '').trim();
        const fechaDia = fechaIso.slice(0, 10) || fechaIso;
        return {
          id: h.id,
          monto: h.monto,
          fecha: fechaDia,
          // Hora del pago (no createdAt: migraciones pueden diferir del día real).
          hora: fechaIso.includes('T') ? fechaIso : undefined,
          metodoPago: h.metodoPago,
          concepto: h.concepto || 'Pago renta cancha',
          recibo: h.folio || undefined,
          notaPagoId: h.notaPago?.id,
          cancelable: true,
        } satisfies FilaHistorialPago;
      }),
    [hoja.historial]
  );

  const imprimirEstadoCuenta = () => {
    imprimirEstadoCuentaRentaCancha({
      nombreCliente: hoja.cliente.nombre,
      sedeNombre: hoja.cliente.sede?.nombre,
      telefono: hoja.cliente.telefono,
      totalAdeudo: hoja.totalAdeudo,
      saldoAFavor: hoja.saldoAFavor,
      montoPagado: hoja.resumen.montoPagado,
      montoDescuentos: hoja.resumen.montoDescuentos,
      deudas: hoja.deudas,
      historial: filasHistorial,
      onBloqueoPopup: () =>
        showMsg('Permite ventanas emergentes para imprimir el estado de cuenta.', 'error'),
    });
  };

  const esNuevoCargo = destinoCobro === NUEVO_CARGO;
  const esSoloPago = destinoCobro === SOLO_PAGO;
  const deudaSeleccionada: DeudaRentaCancha | null =
    esNuevoCargo || esSoloPago
      ? null
      : (hoja.deudas.find((d) => d.id === destinoCobro) ?? null);

  const brutoNum = Number(montoBruto) || 0;
  const descNum = Math.min(Math.max(0, Number(descuento) || 0), brutoNum);
  const netoCargo = Math.round((brutoNum - descNum) * 100) / 100;

  useEffect(() => {
    const d = hoja.deudas[0];
    if (d && d.montoPendiente > 0.009) {
      setDestinoCobro(d.id);
      setConcepto(d.conceptoTexto || 'Renta de cancha');
      setMontoBruto(String(d.montoPendiente));
      setMontoPago(String(d.montoPendiente));
      setDescuento('');
    } else {
      // Al corriente: anticipo por defecto; también puede crear nuevo cargo.
      setDestinoCobro(SOLO_PAGO);
      setConcepto('Anticipo renta cancha');
      setMontoBruto('');
      setMontoPago('');
      setDescuento('');
    }
  }, [hoja.cliente.id, hoja.deudas]);

  const seleccionarDestino = (value: string) => {
    setDestinoCobro(value);
    if (value === NUEVO_CARGO) {
      setConcepto('Renta de cancha');
      setMontoBruto('');
      setMontoPago('');
      setDescuento('');
      return;
    }
    if (value === SOLO_PAGO) {
      setConcepto('Anticipo renta cancha');
      setMontoBruto('');
      setMontoPago('');
      setDescuento('');
      return;
    }
    const d = hoja.deudas.find((x) => x.id === value);
    if (!d) return;
    setConcepto(d.conceptoTexto || 'Renta de cancha');
    setMontoBruto(String(d.montoPendiente));
    setMontoPago(String(d.montoPendiente));
    setDescuento('');
  };

  const sincronizarMontoPagoConNeto = (bruto: string, desc: string) => {
    const b = Number(bruto) || 0;
    const d = Math.min(Math.max(0, Number(desc) || 0), b);
    const neto = Math.round((b - d) * 100) / 100;
    setMontoPago(neto > 0 ? String(neto) : '');
  };

  const registrarCobro = async () => {
    if (!fechaPago) {
      showMsg('Indica la fecha del pago.', 'error');
      return;
    }
    const monto = Number(montoPago);
    if (!(monto > 0)) {
      showMsg('Indica un monto de cobro válido.', 'error');
      return;
    }
    if (esNuevoCargo) {
      if (!(brutoNum > 0)) {
        showMsg('Indica el monto del cargo.', 'error');
        return;
      }
      if (!concepto.trim()) {
        showMsg('El concepto es obligatorio.', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      let grupoCobroId: string | undefined;

      if (esNuevoCargo) {
        const cargo = await ApiService.crearCargoRenta({
          clienteId: hoja.cliente.id,
          montoBruto: brutoNum,
          montoDescuento: descNum,
          conceptoTexto: concepto.trim(),
        });
        grupoCobroId = cargo.id;
      } else if (!esSoloPago) {
        grupoCobroId = deudaSeleccionada?.id;
      }

      const result = await ApiService.registrarPagoRenta({
        clienteId: hoja.cliente.id,
        monto,
        metodoPago,
        fecha: fechaPago,
        concepto: concepto.trim() || undefined,
        ...(grupoCobroId ? { grupoCobroId } : {}),
        montoDescuento: esNuevoCargo || esSoloPago ? 0 : descNum,
        aplicarSaldoAFavor: esSoloPago ? false : aplicarSaldo,
        soloAnticipo: esSoloPago,
      });

      if (result.hoja) onHojaLocal(result.hoja);
      showMsg(
        esNuevoCargo
          ? 'Cargo y pago registrados.'
          : esSoloPago
            ? 'Pago registrado como anticipo / saldo a favor.'
            : 'Pago registrado.',
        'success'
      );
      onPagoRegistrado(result.notaPago);
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudo registrar el cobro.', 'error');
      onRefresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
          Resumen del cliente
        </p>
        <button
          type="button"
          onClick={imprimirEstadoCuenta}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-100 text-teal-950 border border-teal-300 text-xs font-bold hover:bg-teal-200 cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          Estado de cuenta
        </button>
      </div>

      <EstadoCuentaResumen hoja={hoja} />

      {puedeGestionar ? (
        <div className="rounded-2xl border-2 border-teal-100 bg-gradient-to-br from-teal-50/40 to-white p-4 sm:p-5 space-y-4">
          <div>
            <h4 className="text-sm font-black text-gray-900 flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-teal-700" /> Cobro de renta
            </h4>
            <p className="text-xs text-gray-500 mt-0.5">
              Aunque esté al corriente puedes adelantar (anticipo) o crear un cargo nuevo y
              cobrarlo.
            </p>
          </div>

          {hoja.totalAdeudo <= 0.009 ? (
            <p className="text-[11px] text-teal-800 bg-teal-50 border border-teal-100 rounded-lg px-3 py-2">
              Cliente al corriente
              {hoja.saldoAFavor > 0.009
                ? ` · saldo a favor ${formatMonto(hoja.saldoAFavor)}`
                : ''}
              . Puedes registrar un anticipo o un nuevo cargo.
            </p>
          ) : null}

          <label className="block space-y-1">
            <span className="text-[10px] uppercase font-bold text-gray-500">Qué cobras</span>
            <select
              value={destinoCobro}
              onChange={(e) => seleccionarDestino(e.target.value)}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-semibold"
            >
              <option value={SOLO_PAGO}>Pago sin cargo (anticipo / saldo a favor)</option>
              <option value={NUEVO_CARGO}>+ Nuevo cargo de renta</option>
              {hoja.deudas.map((d) => (
                <option key={d.id} value={d.id}>
                  {(d.conceptoTexto || 'Cargo') +
                    ` · pend. ${formatMonto(d.montoPendiente)}`}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[10px] uppercase font-bold text-gray-500">Concepto</span>
            <input
              value={concepto}
              onChange={(e) => setConcepto(e.target.value)}
              disabled={!esNuevoCargo && !esSoloPago}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm disabled:bg-gray-50 disabled:text-gray-600"
            />
          </label>

          {esSoloPago ? (
            <p className="text-[11px] text-teal-800 bg-teal-50 border border-teal-100 rounded-lg px-3 py-2">
              No se crea deuda. El monto cobrado queda como saldo a favor del cliente.
            </p>
          ) : null}

          <div
            className={`grid grid-cols-1 gap-3 ${
              esSoloPago ? 'sm:grid-cols-1 max-w-xs' : 'sm:grid-cols-3'
            }`}
          >
            {!esSoloPago ? (
              <>
                <label className="block space-y-1">
                  <span className="text-[10px] uppercase font-bold text-gray-500">
                    {esNuevoCargo ? 'Monto del cargo' : 'Pendiente'}
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={montoBruto}
                    disabled={!esNuevoCargo}
                    onChange={(e) => {
                      setMontoBruto(e.target.value);
                      sincronizarMontoPagoConNeto(e.target.value, descuento);
                    }}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm disabled:bg-gray-50"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] uppercase font-bold text-gray-500">Descuento</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={descuento}
                    onChange={(e) => {
                      setDescuento(e.target.value);
                      if (esNuevoCargo) {
                        sincronizarMontoPagoConNeto(montoBruto, e.target.value);
                      }
                    }}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
                  />
                </label>
              </>
            ) : null}
            <label className="block space-y-1">
              <span className="text-[10px] uppercase font-bold text-gray-500">
                Monto a cobrar
              </span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={montoPago}
                onChange={(e) => setMontoPago(e.target.value)}
                className="w-full border border-teal-200 rounded-lg px-3 py-2 text-sm font-bold text-teal-900"
              />
            </label>
          </div>

          {esNuevoCargo && netoCargo > 0 ? (
            <p className="text-[11px] text-teal-800 bg-teal-50 border border-teal-100 rounded-lg px-3 py-2">
              Neto del cargo: <span className="font-black">{formatMonto(netoCargo)}</span>
              {Number(montoPago) > netoCargo + 0.009
                ? ` · excedente estimado ${formatMonto(Number(montoPago) - netoCargo)}`
                : Number(montoPago) > 0 && Number(montoPago) + 0.009 < netoCargo
                  ? ` · abono parcial (resta ${formatMonto(netoCargo - Number(montoPago))})`
                  : ''}
            </p>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[10px] uppercase font-bold text-gray-500">Fecha</span>
              <input
                type="date"
                value={fechaPago}
                onChange={(e) => setFechaPago(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase font-bold text-gray-500">
                Método de pago
              </span>
              <select
                value={metodoPago}
                onChange={(e) => setMetodoPago(e.target.value as MetodoPago)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
              >
                {METODOS_PAGO.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {!esSoloPago && hoja.saldoAFavor > 0.009 ? (
            <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={aplicarSaldo}
                onChange={(e) => setAplicarSaldo(e.target.checked)}
                className="rounded border-gray-300 text-teal-600 focus:ring-teal-500"
              />
              Aplicar saldo a favor ({formatMonto(hoja.saldoAFavor)}) antes del efectivo
            </label>
          ) : null}

          <button
            type="button"
            disabled={saving}
            onClick={() => void registrarCobro()}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-black cursor-pointer disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Registrando…
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" />
                {esNuevoCargo
                  ? 'Registrar cargo y cobro'
                  : esSoloPago
                    ? 'Registrar pago sin cargo'
                    : 'Registrar cobro'}
              </>
            )}
          </button>
        </div>
      ) : (
        <p className="text-sm text-gray-500 text-center py-2">
          Solo lectura: necesitas permiso de gestión para cargos y cobros.
        </p>
      )}

      <div className="space-y-4">
        <NotasPagoInscritoPanel
          sedeId={hoja.cliente.sedeId}
          origen="RENTA_CANCHA"
          tipoComprobante="PAGO"
          refreshKey={hoja.historial.length}
          titulo="Notas de pago"
          emptyMessage="Aún no hay notas de renta de cancha para este cliente."
          filtrarNotas={(nota) => {
            const folios = new Set(
              hoja.historial
                .map((h) => (h.folio || '').trim().toUpperCase())
                .filter(Boolean)
            );
            if (nota.folio && folios.has(nota.folio.trim().toUpperCase())) return true;
            if (nota.pagadorNombre?.trim() === hoja.cliente.nombre.trim()) return true;
            return false;
          }}
        />

        <HistorialPagosTabla
          filas={filasHistorial}
          titulo="Historial de pagos"
          mensajeVacio="Sin pagos registrados."
          puedeCancelarPagos={puedeCancelar || puedeGestionar}
          accionesExtra={
            <button
              type="button"
              onClick={imprimirEstadoCuenta}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-800 hover:underline cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Estado de cuenta
            </button>
          }
          onCancelarPago={(fila) =>
            setCancelarTarget({
              pagoId: fila.id,
              tipo: 'RENTA_CANCHA',
              monto: fila.monto,
              fecha: fila.fecha,
              concepto: fila.concepto || 'Pago renta cancha',
            })
          }
        />
      </div>

      <CancelarPagoModal
        target={cancelarTarget}
        onClose={() => setCancelarTarget(null)}
        onCancelado={(msg) => {
          setCancelarTarget(null);
          showMsg(msg || 'Pago cancelado.', 'success');
          onRefresh();
        }}
        onError={(msg) => showMsg(msg, 'error')}
      />
    </div>
  );
}

