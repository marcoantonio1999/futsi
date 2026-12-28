/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { User, Sede } from '../types';
import { ApiService } from '../api';
import { ClaveIngresoMonto } from '../api/clavesIngresoMontosMappers';
import { CLAVES_INGRESO, formatMonto } from '../constants/pagos';
import { syncMontosClaveIngresoDesdeApi } from '../utils/clavesIngresoCatalogo';
import {
  isSedeLocked,
  resolveInitialSedeId,
} from '../utils/roles';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import { motion, AnimatePresence } from 'motion/react';
import {
  DollarSign,
  Save,
  RotateCcw,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Coins,
  MapPin,
  Tag,
  Percent,
  Trophy,
  Plus,
  GraduationCap,
  Trash2,
} from 'lucide-react';
import MontosDescuentosPanel from './MontosDescuentosPanel';
import MontosTorneosPanel from './MontosTorneosPanel';
import MontosTorneosDescuentosPanel from './MontosTorneosDescuentosPanel';
import type { AmbitoClaveIngreso } from '../api/catalogoMappers';
import { registrarClaveIngresoExtra } from '../utils/clavesIngresoCatalogo';
import {
  categoriaPorClasificacion,
  clasificacionEstatica,
  type ClasificacionConceptoItem,
} from '../constants/clasificacionesConcepto';

type MontosTab = 'ingresos' | 'descuentos' | 'torneos' | 'descuentos-torneos';
type FiltroAmbitoIngresos = 'TODOS' | 'ACADEMIA' | 'TORNEO';

interface FilaMontoEditable {
  claveIngresoId: string;
  clave: string;
  descripcion: string;
  ambito: AmbitoClaveIngreso;
  clasificacionId: string;
  clasificacionNombre: string;
  monto: number;
}

interface MontosClavesIngresoPageProps {
  user: User;
}

function sugerirClaveDesdeDescripcion(descripcion: string, usadas: Set<string>): string {
  const base = descripcion
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
  let candidate = (base.length >= 2 ? base : `C${base || 'X'}`).slice(0, 10);
  if (!usadas.has(candidate)) return candidate;
  for (let i = 2; i < 100; i += 1) {
    const suffix = String(i);
    const next = `${candidate.slice(0, Math.max(2, 10 - suffix.length))}${suffix}`;
    if (!usadas.has(next)) return next;
  }
  return `C${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

function mergeMontosConCatalogo(
  montosApi: ClaveIngresoMonto[],
  clavesApi: Awaited<ReturnType<typeof ApiService.getClavesIngreso>>
): FilaMontoEditable[] {
  const porId = new Map(montosApi.map((m) => [m.claveIngresoId, m]));
  const porClave = new Map(montosApi.filter((m) => m.clave).map((m) => [m.clave!, m]));

  if (clavesApi.length > 0) {
    return clavesApi
      .filter((c) => c.activo !== false)
      .map((c) => {
        const fromApi = porId.get(c.id) ?? porClave.get(c.clave);
        return {
          claveIngresoId: c.id,
          clave: c.clave,
          descripcion: c.descripcion || fromApi?.descripcion || c.clave,
          ambito: (c.ambito || fromApi?.ambito || 'AMBOS') as AmbitoClaveIngreso,
          clasificacionId: c.clasificacionId || '',
          clasificacionNombre: c.clasificacionNombre || clasificacionEstatica(c.clave),
          monto: fromApi?.monto ?? 0,
        };
      })
      .sort((a, b) => a.clave.localeCompare(b.clave));
  }

  if (montosApi.length > 0) {
    return montosApi
      .map((m) => ({
        claveIngresoId: m.claveIngresoId,
        clave: m.clave || '—',
        descripcion: m.descripcion || m.clave || '—',
        ambito: (m.ambito || 'AMBOS') as AmbitoClaveIngreso,
        clasificacionId: '',
        clasificacionNombre: clasificacionEstatica(m.clave),
        monto: m.monto,
      }))
      .sort((a, b) => a.clave.localeCompare(b.clave));
  }

  return CLAVES_INGRESO.map((c) => ({
    claveIngresoId: `mock-clave-${c.clave.toLowerCase()}`,
    clave: c.clave,
    descripcion: c.label,
    ambito: 'AMBOS' as AmbitoClaveIngreso,
    clasificacionId: '',
    clasificacionNombre: clasificacionEstatica(c.clave),
    monto: c.montoSugerido ?? (c.clave === 'ACA' ? 875 : c.clave === 'LIG' ? 350 : 0),
  }));
}

export default function MontosClavesIngresoPage({ user }: MontosClavesIngresoPageProps) {
  const sedeLocked = isSedeLocked(user);

  const [sedes, setSedes] = useState<Sede[]>([]);
  const [sedeId, setSedeId] = useState('');
  const [filas, setFilas] = useState<FilaMontoEditable[]>([]);
  const [filasOriginales, setFilasOriginales] = useState<FilaMontoEditable[]>([]);
  const [claveSeleccionada, setClaveSeleccionada] = useState('');
  const [montoForm, setMontoForm] = useState<number>(0);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<MontosTab>('ingresos');
  const [filtroAmbito, setFiltroAmbito] = useState<FiltroAmbitoIngresos>('TODOS');
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoClave, setNuevoClave] = useState('');
  const [nuevoAmbito, setNuevoAmbito] = useState<AmbitoClaveIngreso>('ACADEMIA');
  const [nuevoMonto, setNuevoMonto] = useState(0);
  const [clasificaciones, setClasificaciones] = useState<ClasificacionConceptoItem[]>([]);
  const [nuevoClasificacionId, setNuevoClasificacionId] = useState('');
  const [creandoConcepto, setCreandoConcepto] = useState(false);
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
      setLoadingCatalog(true);
      try {
        const list = await cargarSedesOperativas(user);
        setSedes(list);
        setSedeId(resolveInitialSedeId(user, list));
      } catch {
        showMsg('Error al cargar sedes.', 'error');
      } finally {
        setLoadingCatalog(false);
      }
    };
    void loadSedes();
  }, [user, showMsg]);

  useEffect(() => {
    void ApiService.getClasificacionesConcepto()
      .then((lista) => {
        setClasificaciones(lista);
        setNuevoClasificacionId((prev) => prev || lista[0]?.id || '');
      })
      .catch(() => setClasificaciones([]));
  }, []);

  const sedesVisibles = useMemo(() => sedes, [sedes]);
  const sedeNombre = sedesVisibles.find((s) => s.id === sedeId)?.nombre || '—';
  const puedeEditar = user.rol === 'administrador' || user.rol === 'coordinador';

  const cargarMontos = useCallback(async () => {
    if (!sedeId) return;
    setLoading(true);
    try {
      const [informe, claves] = await Promise.all([
        ApiService.getClavesIngresoMontos(sedeId),
        ApiService.getClavesIngreso(true, sedeId).catch(() => [] as Awaited<
          ReturnType<typeof ApiService.getClavesIngreso>
        >),
      ]);
      const merged = mergeMontosConCatalogo(informe.montos, claves);
      setFilas(merged);
      setFilasOriginales(merged.map((f) => ({ ...f })));
      syncMontosClaveIngresoDesdeApi(merged);
      const inicial = merged.find((f) => f.clave === 'ACA') ?? merged[0];
      if (inicial) {
        setClaveSeleccionada(inicial.claveIngresoId);
        setMontoForm(inicial.monto);
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'No se pudieron cargar los montos predefinidos.';
      showMsg(message, 'error');
      setFilas([]);
      setFilasOriginales([]);
    } finally {
      setLoading(false);
    }
  }, [sedeId, showMsg]);

  useEffect(() => {
    if (loadingCatalog) return;
    void cargarMontos();
  }, [cargarMontos, loadingCatalog]);

  const filaSeleccionada = useMemo(
    () => filas.find((f) => f.claveIngresoId === claveSeleccionada),
    [filas, claveSeleccionada]
  );

  const filaAca = useMemo(() => filas.find((f) => f.clave === 'ACA'), [filas]);
  const filaLig = useMemo(() => filas.find((f) => f.clave === 'LIG'), [filas]);

  const filasFiltradas = useMemo(() => {
    if (filtroAmbito === 'TODOS') return filas;
    return filas.filter(
      (f) => f.ambito === 'AMBOS' || f.ambito === filtroAmbito
    );
  }, [filas, filtroAmbito]);

  const hayCambios = useMemo(() => {
    const originales = new Map<string, FilaMontoEditable>(
      filasOriginales.map((f) => [f.claveIngresoId, f])
    );
    if (filas.length !== filasOriginales.length) return true;
    return filas.some((f) => {
      const original = originales.get(f.claveIngresoId);
      if (!original) return true;
      return (
        f.monto !== original.monto ||
        f.descripcion !== original.descripcion ||
        f.ambito !== original.ambito ||
        f.clasificacionId !== original.clasificacionId
      );
    });
  }, [filas, filasOriginales]);

  const seleccionarClave = (fila: FilaMontoEditable) => {
    setClaveSeleccionada(fila.claveIngresoId);
    setMontoForm(fila.monto);
  };

  const aplicarMontoForm = () => {
    if (!claveSeleccionada) return;
    if (!Number.isFinite(montoForm) || montoForm < 0) {
      showMsg('Ingresa un monto válido mayor o igual a cero.', 'error');
      return;
    }
    setFilas((prev) =>
      prev.map((f) =>
        f.claveIngresoId === claveSeleccionada ? { ...f, monto: montoForm } : f
      )
    );
    showMsg(
      `Monto de ${filaSeleccionada?.clave ?? 'clave'} aplicado. Guarda para enviar al servidor.`,
      'success'
    );
  };

  const patchMontoDirecto = (claveIngresoId: string, monto: number) => {
    setFilas((prev) =>
      prev.map((f) => (f.claveIngresoId === claveIngresoId ? { ...f, monto } : f))
    );
    if (claveIngresoId === claveSeleccionada) setMontoForm(monto);
  };

  const guardarMontos = async (montosEnviar: Array<{ claveIngresoId: string; monto: number }>) => {
    if (!sedeId) {
      showMsg('Selecciona una sede antes de guardar.', 'error');
      return false;
    }
    const invalidas = montosEnviar.filter((m) => !Number.isFinite(m.monto) || m.monto < 0);
    if (invalidas.length > 0) {
      showMsg('Todos los montos deben ser números válidos.', 'error');
      return false;
    }
    setSaving(true);
    try {
      if (puedeEditar) {
        const cambios = filas.filter((fila) => {
          const original = filasOriginales.find((o) => o.claveIngresoId === fila.claveIngresoId);
          return (
            original &&
            (original.descripcion !== fila.descripcion ||
              original.ambito !== fila.ambito ||
              (fila.clasificacionId && original.clasificacionId !== fila.clasificacionId))
          );
        });
        for (const fila of cambios) {
          await ApiService.updateClaveIngreso(fila.claveIngresoId, {
            descripcion: fila.descripcion,
            ambito: fila.ambito,
            ...(fila.clasificacionId &&
            fila.clasificacionId !==
              filasOriginales.find((o) => o.claveIngresoId === fila.claveIngresoId)?.clasificacionId
              ? { clasificacionId: fila.clasificacionId }
              : {}),
          });
        }
      }
      await ApiService.updateClavesIngresoMontos(montosEnviar, sedeId);
      await cargarMontos();
      return true;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al guardar montos.';
      showMsg(message, 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleGuardarTodo = async () => {
    const ok = await guardarMontos(
      filas.map((f) => ({ claveIngresoId: f.claveIngresoId, monto: f.monto }))
    );
    if (ok) showMsg('Montos predefinidos guardados correctamente.', 'success');
  };

  const handleGuardarMensualidadLiga = async () => {
    const items: Array<{ claveIngresoId: string; monto: number }> = [];
    if (filaAca) items.push({ claveIngresoId: filaAca.claveIngresoId, monto: filaAca.monto });
    if (filaLig) items.push({ claveIngresoId: filaLig.claveIngresoId, monto: filaLig.monto });
    if (items.length === 0) {
      showMsg('No se encontraron las claves ACA o LIG.', 'error');
      return;
    }
    const ok = await guardarMontos(items);
    if (ok) showMsg('Mensualidad y liga actualizadas.', 'success');
  };

  const handleGuardarClaveActual = async () => {
    if (!claveSeleccionada) return;
    if (!Number.isFinite(montoForm) || montoForm < 0) {
      showMsg('Ingresa un monto válido mayor o igual a cero.', 'error');
      return;
    }
    setFilas((prev) =>
      prev.map((f) =>
        f.claveIngresoId === claveSeleccionada ? { ...f, monto: montoForm } : f
      )
    );
    const ok = await guardarMontos([
      { claveIngresoId: claveSeleccionada, monto: montoForm },
    ]);
    if (ok) showMsg(`Monto de ${filaSeleccionada?.clave} guardado.`, 'success');
  };

  const handleRestablecer = () => {
    setFilas(filasOriginales.map((f) => ({ ...f })));
    if (filaSeleccionada) setMontoForm(filaSeleccionada.monto);
  };

  const handleCrearConceptoSede = async () => {
    if (!sedeId) {
      showMsg('Selecciona una sede antes de crear el concepto.', 'error');
      return;
    }
    const descripcion = nuevoNombre.trim();
    if (!descripcion) {
      showMsg('Indica el nombre del concepto.', 'error');
      return;
    }
    const clasificacion = clasificaciones.find((c) => c.id === nuevoClasificacionId);
    if (!clasificacion) {
      showMsg('Selecciona la clasificación del concepto.', 'error');
      return;
    }
    if (!Number.isFinite(nuevoMonto) || nuevoMonto < 0) {
      showMsg('Ingresa un monto válido.', 'error');
      return;
    }
    const usadas = new Set<string>(filas.map((f) => f.clave));
    const clave =
      nuevoClave.trim().toUpperCase() || sugerirClaveDesdeDescripcion(descripcion, usadas);
    if (clave.length < 2 || clave.length > 10 || !/^[A-Z0-9]+$/.test(clave)) {
      showMsg('La clave debe tener 2–10 letras/números.', 'error');
      return;
    }
    setCreandoConcepto(true);
    try {
      const creada = await ApiService.createClaveIngreso({
        clave,
        descripcion,
        categoria: categoriaPorClasificacion(clasificacion.nombre),
        ambito: nuevoAmbito,
        sedeId,
        clasificacionId: clasificacion.id,
      });
      registrarClaveIngresoExtra({
        clave: creada.clave,
        descripcion: creada.descripcion,
        id: creada.id,
        ambito: creada.ambito ?? nuevoAmbito,
        montoSugerido: nuevoMonto,
        clasificacionId: clasificacion.id,
        clasificacionNombre: clasificacion.nombre,
      });
      const ok = await guardarMontos([
        { claveIngresoId: creada.id, monto: nuevoMonto },
      ]);
      if (ok) {
        showMsg(
          `Concepto ${creada.clave} creado para ${
            nuevoAmbito === 'ACADEMIA' ? 'academia' : nuevoAmbito === 'TORNEO' ? 'torneo' : 'ambos'
          } en ${sedeNombre}. Ya aparece en cobro.`,
          'success'
        );
        setNuevoNombre('');
        setNuevoClave('');
        setNuevoMonto(0);
        await cargarMontos();
      }
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo crear el concepto.', 'error');
    } finally {
      setCreandoConcepto(false);
    }
  };

  const handleEliminarConcepto = async (fila: FilaMontoEditable) => {
    if (!puedeEditar) return;
    const alcance = fila.claveIngresoId
      ? `Se dará de baja «${fila.descripcion}» (${fila.clave}).`
      : '';
    if (
      !window.confirm(
        `¿Desactivar el concepto «${fila.descripcion}» (${fila.clave})? Dejará de usarse en esta sede.`
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      await ApiService.deleteClaveIngreso(fila.claveIngresoId);
      showMsg(`Concepto ${fila.clave} eliminado.`, 'success');
      await cargarMontos();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo eliminar el concepto.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div id="montos-ingreso-view" className="w-full mx-auto p-1.5 sm:p-4">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden flex flex-col border border-gray-100 min-h-[650px] text-neutral-800">
        <div className="bg-gradient-to-r from-emerald-900 via-betis-green to-emerald-600 text-white p-5 sm:p-6 space-y-4 shadow-md">
          <div className="flex items-center gap-2">
            <Coins className="w-5 h-5 text-emerald-100" />
            <span className="font-extrabold text-sm uppercase tracking-wider">
              Montos predefinidos
            </span>
          </div>
          <p className="text-xs text-emerald-100/90 max-w-xl">
            Configura importes sugeridos de ingresos, descuentos, torneos y descuentos de torneo por sede.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              id="btn-montos-tab-ingresos"
              onClick={() => setActiveTab('ingresos')}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer transition ${
                activeTab === 'ingresos'
                  ? 'bg-white text-betis-dark shadow'
                  : 'bg-emerald-950/30 text-emerald-100 border border-emerald-400/30 hover:bg-emerald-950/50'
              }`}
            >
              <Coins className="w-3 h-3 inline mr-1 -mt-0.5" />
              Ingresos
            </button>
            <button
              type="button"
              id="btn-montos-tab-descuentos"
              onClick={() => setActiveTab('descuentos')}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer transition ${
                activeTab === 'descuentos'
                  ? 'bg-white text-amber-900 shadow'
                  : 'bg-emerald-950/30 text-emerald-100 border border-emerald-400/30 hover:bg-emerald-950/50'
              }`}
            >
              <Percent className="w-3 h-3 inline mr-1 -mt-0.5" />
              Descuentos
            </button>
            <button
              type="button"
              id="btn-montos-tab-torneos"
              onClick={() => setActiveTab('torneos')}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer transition ${
                activeTab === 'torneos'
                  ? 'bg-white text-sky-900 shadow'
                  : 'bg-emerald-950/30 text-emerald-100 border border-emerald-400/30 hover:bg-emerald-950/50'
              }`}
            >
              <Trophy className="w-3 h-3 inline mr-1 -mt-0.5" />
              Torneos
            </button>
            <button
              type="button"
              id="btn-montos-tab-descuentos-torneos"
              onClick={() => setActiveTab('descuentos-torneos')}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer transition ${
                activeTab === 'descuentos-torneos'
                  ? 'bg-white text-indigo-900 shadow'
                  : 'bg-emerald-950/30 text-emerald-100 border border-emerald-400/30 hover:bg-emerald-950/50'
              }`}
            >
              <Percent className="w-3 h-3 inline mr-1 -mt-0.5" />
              Desc. torneos
            </button>
          </div>
          <div className="max-w-md space-y-1">
            <label className="text-[9px] uppercase font-bold text-emerald-100 tracking-wider block">
              Sede
            </label>
            <div className="relative">
              <MapPin className="absolute left-3 top-2.5 w-3.5 h-3.5 text-emerald-200" />
              <select
                id="select-montos-ingreso-sede"
                value={sedeId}
                onChange={(e) => setSedeId(e.target.value)}
                disabled={sedeLocked || sedesVisibles.length <= 1 || loadingCatalog}
                className="w-full bg-emerald-950/40 border border-emerald-400/30 rounded-xl pl-8.5 pr-3 py-2 text-white text-xs font-bold focus:outline-none focus:ring-1 focus:ring-white cursor-pointer disabled:opacity-80"
              >
                {loadingCatalog ? (
                  <option>Cargando...</option>
                ) : (
                  sedesVisibles.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
        </div>

        {loadingCatalog ? (
          <p className="text-sm text-gray-400 flex items-center justify-center gap-2 py-20">
            <Loader2 className="w-5 h-5 animate-spin" /> Cargando sedes…
          </p>
        ) : !sedeId ? (
          <p className="text-sm text-gray-400 text-center py-20">
            Selecciona una sede para configurar montos.
          </p>
        ) : activeTab === 'descuentos' ? (
          <MontosDescuentosPanel sedeId={sedeId} sedeNombre={sedeNombre} puedeEditar={puedeEditar} />
        ) : activeTab === 'torneos' ? (
          <MontosTorneosPanel sedeId={sedeId} sedeNombre={sedeNombre} puedeEditar={puedeEditar} />
        ) : activeTab === 'descuentos-torneos' ? (
          <MontosTorneosDescuentosPanel sedeId={sedeId} sedeNombre={sedeNombre} puedeEditar={puedeEditar} />
        ) : loading ? (
          <p className="text-sm text-gray-400 flex items-center justify-center gap-2 py-20">
            <Loader2 className="w-5 h-5 animate-spin" /> Cargando montos…
          </p>
        ) : (
          <>
            <div className="p-6 bg-white border-b border-gray-100">
              <div className="flex gap-4 items-center">
                <div className="w-2.5 h-11 bg-betis-green rounded-full shrink-0" />
                <div>
                  <h3 className="text-xl font-black text-gray-800 leading-tight">
                    Agregar / editar montos de ingreso
                  </h3>
                  <p className="text-[11px] text-gray-400 font-bold uppercase tracking-wider mt-0.5">
                    Sede: {sedeNombre}
                  </p>
                </div>
              </div>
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

            {/* Mensualidad y liga — acceso rápido */}
            <div className="px-5 sm:px-6 pt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filaAca && (
                <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
                  <p className="text-[10px] font-black uppercase text-emerald-800 tracking-wider">
                    Mensualidad · ACA
                  </p>
                  <div className="relative">
                    <DollarSign className="absolute left-2 top-2.5 w-4 h-4 text-emerald-600" />
                    <input
                      type="number"
                      min={0}
                      value={filaAca.monto}
                      onChange={(e) =>
                        patchMontoDirecto(
                          filaAca.claveIngresoId,
                          e.target.value === '' ? 0 : Number(e.target.value)
                        )
                      }
                      className="w-full pl-8 pr-3 py-2 border border-emerald-200 rounded-lg text-sm font-black focus:outline-none focus:ring-1 focus:ring-betis-green"
                    />
                  </div>
                </div>
              )}
              {filaLig && (
                <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
                  <p className="text-[10px] font-black uppercase text-emerald-800 tracking-wider">
                    Liga local · LIG
                  </p>
                  <div className="relative">
                    <DollarSign className="absolute left-2 top-2.5 w-4 h-4 text-emerald-600" />
                    <input
                      type="number"
                      min={0}
                      value={filaLig.monto}
                      onChange={(e) =>
                        patchMontoDirecto(
                          filaLig.claveIngresoId,
                          e.target.value === '' ? 0 : Number(e.target.value)
                        )
                      }
                      className="w-full pl-8 pr-3 py-2 border border-emerald-200 rounded-lg text-sm font-black focus:outline-none focus:ring-1 focus:ring-betis-green"
                    />
                  </div>
                </div>
              )}
              {(filaAca || filaLig) && (
                <div className="sm:col-span-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => void handleGuardarMensualidadLiga()}
                    disabled={saving}
                    className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer"
                  >
                    {saving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    Guardar mensualidad y liga
                  </button>
                </div>
              )}
            </div>

            {/* Crear concepto nuevo + monto por sede */}
            <div className="mx-5 sm:mx-6 mt-4 p-4 rounded-xl border-2 border-emerald-200 bg-emerald-50/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-black text-emerald-950">
                  Nuevo concepto con monto para esta sede
                </p>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      ['TODOS', 'Todos'],
                      ['ACADEMIA', 'Academia'],
                      ['TORNEO', 'Torneo'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFiltroAmbito(id)}
                      className={`px-2.5 py-1 rounded-full text-[9px] font-bold cursor-pointer ${
                        filtroAmbito === id
                          ? 'bg-emerald-700 text-white'
                          : 'bg-white text-emerald-900 border border-emerald-200'
                      }`}
                    >
                      {id === 'ACADEMIA' ? (
                        <GraduationCap className="w-3 h-3 inline mr-0.5 -mt-0.5" />
                      ) : id === 'TORNEO' ? (
                        <Trophy className="w-3 h-3 inline mr-0.5 -mt-0.5" />
                      ) : null}
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[10px] text-emerald-900/80">
                La clasificación es la misma en todas las sedes. El monto de este concepto solo
                aplica en {sedeNombre}. En cobro se elige el concepto dentro de su clasificación.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                <label className="text-[9px] font-bold text-emerald-800 uppercase lg:col-span-2">
                  Clasificación
                  <select
                    value={nuevoClasificacionId}
                    onChange={(e) => setNuevoClasificacionId(e.target.value)}
                    className="mt-1 w-full px-3 py-2 border border-emerald-200 rounded-lg text-xs font-bold bg-white cursor-pointer"
                  >
                    <option value="">Selecciona…</option>
                    {clasificaciones.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-[9px] font-bold text-emerald-800 uppercase lg:col-span-2">
                  Nombre del concepto
                  <input
                    value={nuevoNombre}
                    onChange={(e) => {
                      setNuevoNombre(e.target.value);
                      if (!nuevoClave) {
                        setNuevoClave(
                          sugerirClaveDesdeDescripcion(
                            e.target.value,
                            new Set(filas.map((f) => f.clave))
                          )
                        );
                      }
                    }}
                    className="mt-1 w-full px-3 py-2 border border-emerald-200 rounded-lg text-xs font-semibold bg-white"
                    placeholder="Ej. Uniforme especial"
                  />
                </label>
                <label className="text-[9px] font-bold text-emerald-800 uppercase">
                  Clave
                  <input
                    value={nuevoClave}
                    maxLength={10}
                    onChange={(e) => setNuevoClave(e.target.value.toUpperCase())}
                    className="mt-1 w-full px-3 py-2 border border-emerald-200 rounded-lg text-xs font-mono font-bold bg-white"
                    placeholder="UNI2"
                  />
                </label>
                <label className="text-[9px] font-bold text-emerald-800 uppercase">
                  Ámbito
                  <select
                    value={nuevoAmbito}
                    onChange={(e) => setNuevoAmbito(e.target.value as AmbitoClaveIngreso)}
                    className="mt-1 w-full px-3 py-2 border border-emerald-200 rounded-lg text-xs font-bold bg-white cursor-pointer"
                  >
                    <option value="ACADEMIA">Academia</option>
                    <option value="TORNEO">Torneo</option>
                    <option value="AMBOS">Ambos</option>
                  </select>
                </label>
                <label className="text-[9px] font-bold text-emerald-800 uppercase">
                  Monto sede ($)
                  <div className="relative mt-1">
                    <DollarSign className="absolute left-2 top-2 w-3.5 h-3.5 text-emerald-600" />
                    <input
                      type="number"
                      min={0}
                      value={nuevoMonto || ''}
                      onChange={(e) =>
                        setNuevoMonto(e.target.value === '' ? 0 : Number(e.target.value))
                      }
                      className="w-full pl-8 pr-2 py-2 border border-emerald-200 rounded-lg text-xs font-black bg-white"
                    />
                  </div>
                </label>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={creandoConcepto || saving}
                  onClick={() => void handleCrearConceptoSede()}
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-lg text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {creandoConcepto ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  Crear y usar en cobro
                </button>
              </div>
            </div>

            {/* Formulario por clave */}
            <form
              className="mx-5 sm:mx-6 mt-4 p-4 rounded-xl border border-gray-100 bg-gray-50/50 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void handleGuardarClaveActual();
              }}
            >
              <p className="text-xs font-black text-gray-700">Agregar monto por clave</p>

              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {filasFiltradas.map((fila) => (
                  <button
                    key={fila.claveIngresoId}
                    type="button"
                    onClick={() => seleccionarClave(fila)}
                    className={`px-2.5 py-1 rounded-full text-[9px] font-bold cursor-pointer border transition ${
                      claveSeleccionada === fila.claveIngresoId
                        ? 'bg-emerald-100 text-betis-dark border-emerald-300'
                        : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-100'
                    }`}
                  >
                    <span className="font-mono">{fila.clave}</span>{' '}
                    {formatMonto(fila.monto)}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <label className="sm:col-span-2 text-[9px] font-bold text-gray-400 uppercase">
                  Concepto seleccionado
                  <div className="relative mt-1">
                    <Tag className="absolute left-2 top-2 w-3.5 h-3.5 text-gray-400" />
                    <input
                      readOnly
                      value={
                        filaSeleccionada
                          ? `${filaSeleccionada.clave} — ${filaSeleccionada.descripcion}`
                          : '—'
                      }
                      className="w-full pl-8 py-1.5 border rounded-lg text-xs bg-white"
                    />
                  </div>
                </label>
                <label className="text-[9px] font-bold text-gray-400 uppercase">
                  Monto ($)
                  <div className="relative mt-1">
                    <DollarSign className="absolute left-2 top-2 w-3.5 h-3.5 text-gray-400" />
                    <input
                      type="number"
                      min={0}
                      value={montoForm}
                      onChange={(e) =>
                        setMontoForm(e.target.value === '' ? 0 : Number(e.target.value))
                      }
                      className="w-full pl-8 py-1.5 border rounded-lg text-xs font-black"
                    />
                  </div>
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={aplicarMontoForm}
                  className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-bold cursor-pointer hover:bg-gray-50"
                >
                  Aplicar al listado
                </button>
                <button
                  type="submit"
                  disabled={!claveSeleccionada || saving}
                  className="px-4 py-2 bg-betis-green hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Guardar esta clave
                </button>
              </div>
            </form>

            {/* Tabla completa */}
            <div className="p-5 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-black uppercase text-gray-500 tracking-wider">
                    Claves de ingreso · {filasFiltradas.length}
                    {filtroAmbito !== 'TODOS' ? ` · ${filtroAmbito.toLowerCase()}` : ''}
                  </p>
                  <p className="text-[10px] text-gray-400 mt-1 font-medium normal-case leading-snug max-w-xl">
                    Aquí ves el catálogo base y los conceptos creados en {sedeNombre}. Edita el
                    nombre, el ámbito o el monto y guarda. Desactivar da de baja el concepto.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleRestablecer}
                    disabled={!hayCambios || saving}
                    className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 disabled:opacity-40 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Deshacer
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleGuardarTodo()}
                    disabled={!hayCambios || saving}
                    className="px-3 py-1.5 bg-betis-green hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer"
                  >
                    <Save className="w-3 h-3" />
                    Guardar todos
                  </button>
                </div>
              </div>

              {filasFiltradas.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-10">
                  No hay claves de ingreso para este filtro.
                </p>
              ) : (
                <div className="rounded-xl border border-gray-100 overflow-hidden">
                  <div className="overflow-x-auto max-h-64">
                    <table className="w-full text-xs">
                      <thead className="bg-gray-100 sticky top-0">
                        <tr className="text-gray-500 uppercase tracking-wider text-[9px]">
                          <th className="px-3 py-2 text-left font-black">Clave</th>
                          <th className="px-3 py-2 text-left font-black">Concepto</th>
                          <th className="px-3 py-2 text-left font-black">Clasificación</th>
                          <th className="px-3 py-2 text-left font-black">Ámbito</th>
                          <th className="px-3 py-2 text-right font-black w-36">Monto ($)</th>
                          {puedeEditar ? (
                            <th className="px-3 py-2 text-right font-black w-16"> </th>
                          ) : null}
                        </tr>
                      </thead>
                      <tbody>
                        {filasFiltradas.map((fila) => (
                          <tr
                            key={fila.claveIngresoId}
                            className={`border-t border-gray-100 cursor-pointer ${
                              claveSeleccionada === fila.claveIngresoId
                                ? 'bg-emerald-50'
                                : fila.clave === 'ACA' || fila.clave === 'LIG'
                                  ? 'bg-emerald-50/30'
                                  : 'bg-white'
                            }`}
                            onClick={() => seleccionarClave(fila)}
                          >
                            <td className="px-3 py-2 font-mono font-bold text-betis-dark">
                              {fila.clave}
                            </td>
                            <td className="px-3 py-2 text-gray-700" onClick={(e) => e.stopPropagation()}>
                              {puedeEditar ? (
                                <input
                                  value={fila.descripcion}
                                  onChange={(e) =>
                                    setFilas((prev) =>
                                      prev.map((f) =>
                                        f.claveIngresoId === fila.claveIngresoId
                                          ? { ...f, descripcion: e.target.value }
                                          : f
                                      )
                                    )
                                  }
                                  className="w-full px-2 py-1 border border-gray-200 rounded-lg text-xs"
                                />
                              ) : (
                                fila.descripcion
                              )}
                            </td>
                            <td className="px-3 py-2 text-[10px] font-bold text-gray-500" onClick={(e) => e.stopPropagation()}>
                              {puedeEditar && clasificaciones.length > 0 ? (
                                <select
                                  value={fila.clasificacionId}
                                  onChange={(e) => {
                                    const id = e.target.value;
                                    const nombre =
                                      clasificaciones.find((c) => c.id === id)?.nombre ||
                                      fila.clasificacionNombre;
                                    setFilas((prev) =>
                                      prev.map((f) =>
                                        f.claveIngresoId === fila.claveIngresoId
                                          ? { ...f, clasificacionId: id, clasificacionNombre: nombre }
                                          : f
                                      )
                                    );
                                  }}
                                  className="px-2 py-1 border border-gray-200 rounded-lg text-[10px] font-bold bg-white max-w-[160px]"
                                >
                                  {!fila.clasificacionId ? (
                                    <option value="">{fila.clasificacionNombre}</option>
                                  ) : null}
                                  {clasificaciones.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.nombre}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                fila.clasificacionNombre
                              )}
                            </td>
                            <td className="px-3 py-2 text-[10px] font-bold text-gray-500" onClick={(e) => e.stopPropagation()}>
                              {puedeEditar ? (
                                <select
                                  value={fila.ambito}
                                  onChange={(e) =>
                                    setFilas((prev) =>
                                      prev.map((f) =>
                                        f.claveIngresoId === fila.claveIngresoId
                                          ? { ...f, ambito: e.target.value as AmbitoClaveIngreso }
                                          : f
                                      )
                                    )
                                  }
                                  className="px-2 py-1 border border-gray-200 rounded-lg text-[10px] font-bold bg-white"
                                >
                                  <option value="ACADEMIA">ACADEMIA</option>
                                  <option value="TORNEO">TORNEO</option>
                                  <option value="AMBOS">AMBOS</option>
                                </select>
                              ) : (
                                fila.ambito
                              )}
                            </td>
                            <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="number"
                                min={0}
                                value={fila.monto}
                                onChange={(e) =>
                                  patchMontoDirecto(
                                    fila.claveIngresoId,
                                    e.target.value === '' ? 0 : Number(e.target.value)
                                  )
                                }
                                className="w-full max-w-[120px] ml-auto block px-2 py-1 border border-gray-200 rounded-lg text-xs font-black text-right focus:outline-none focus:ring-1 focus:ring-betis-green"
                              />
                            </td>
                            {puedeEditar ? (
                              <td className="px-2 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  title="Desactivar concepto"
                                  disabled={saving}
                                  onClick={() => void handleEliminarConcepto(fila)}
                                  className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-40 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            ) : null}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
