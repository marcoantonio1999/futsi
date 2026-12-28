/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { ApiService } from '../api';
import {
  CATEGORIAS_TIPO_TORNEO,
  labelCategoriaTipoTorneo,
  labelTipoPagoTorneo,
  mockTiposTorneoIniciales,
  TorneoMonto,
  TipoTorneoCatalogo,
} from '../api/torneosMontosMappers';
import { formatMonto } from '../constants/pagos';
import type { CategoriaTipoTorneo, TipoPagoTorneo } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import {
  DollarSign,
  Save,
  RotateCcw,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Tag,
  Trash2,
  Trophy,
  Flag,
  ShieldAlert,
  FileCheck,
  ClipboardList,
} from 'lucide-react';

interface FilaTorneoEditable {
  tipoTorneoId: string;
  codigo: string;
  descripcion: string;
  categoria: CategoriaTipoTorneo;
  tipoPago?: TipoPagoTorneo;
  monto: number;
}

interface MontosTorneosPanelProps {
  sedeId: string;
  sedeNombre: string;
  puedeEditar?: boolean;
}

const ICONO_CATEGORIA: Record<CategoriaTipoTorneo, typeof Trophy> = {
  TORNEO: Trophy,
  SANCION: ShieldAlert,
  PERMISO: FileCheck,
  REGISTRO: ClipboardList,
};

function mergeTorneosConCatalogo(
  montosApi: TorneoMonto[],
  tiposApi: TipoTorneoCatalogo[]
): FilaTorneoEditable[] {
  const porId = new Map(montosApi.map((m) => [m.tipoTorneoId, m]));
  const porCodigo = new Map(
    montosApi.filter((m) => m.codigo).map((m) => [m.codigo!, m])
  );

  if (tiposApi.length > 0) {
    return tiposApi
      .filter((t) => t.activo !== false)
      .map((t) => {
        const fromApi = porId.get(t.id) ?? porCodigo.get(t.codigo);
        return {
          tipoTorneoId: t.id,
          codigo: t.codigo,
          descripcion: t.descripcion || fromApi?.descripcion || t.codigo,
          categoria: t.categoria,
          tipoPago: t.categoria === 'TORNEO' ? (t.tipoPago ?? fromApi?.tipoPago) : undefined,
          monto: fromApi?.monto ?? 0,
        };
      })
      .sort((a, b) => {
        const cat = a.categoria.localeCompare(b.categoria);
        return cat !== 0 ? cat : a.codigo.localeCompare(b.codigo);
      });
  }

  if (montosApi.length > 0) {
    return montosApi
      .map((m) => ({
        tipoTorneoId: m.tipoTorneoId,
        codigo: m.codigo || '—',
        descripcion: m.descripcion || m.codigo || '—',
        categoria: m.categoria,
        tipoPago: m.categoria === 'TORNEO' ? (m.tipoPago ?? 'TORNEO_COMPLETO') : undefined,
        monto: m.monto,
      }))
      .sort((a, b) => {
        const cat = a.categoria.localeCompare(b.categoria);
        return cat !== 0 ? cat : a.codigo.localeCompare(b.codigo);
      });
  }

  return mockTiposTorneoIniciales().map((t) => ({
    tipoTorneoId: t.id,
    codigo: t.codigo,
    descripcion: t.descripcion,
    categoria: t.categoria,
    tipoPago: t.tipoPago,
    monto:
      t.categoria === 'TORNEO'
        ? t.tipoPago === 'TORNEO_COMPLETO'
          ? 8500
          : 450
        : t.categoria === 'SANCION'
          ? 150
          : t.categoria === 'PERMISO'
            ? 100
            : 250,
  }));
}

export default function MontosTorneosPanel({
  sedeId,
  sedeNombre,
  puedeEditar = false,
}: MontosTorneosPanelProps) {
  const [filas, setFilas] = useState<FilaTorneoEditable[]>([]);
  const [filasOriginales, setFilasOriginales] = useState<FilaTorneoEditable[]>([]);
  const [categoriaActiva, setCategoriaActiva] = useState<CategoriaTipoTorneo>('TORNEO');
  const [tipoSeleccionado, setTipoSeleccionado] = useState('');
  const [montoForm, setMontoForm] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionMessage, setActionMessage] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);

  const showMsg = useCallback((text: string, type: 'success' | 'error') => {
    setActionMessage({ text, type });
    setTimeout(() => setActionMessage(null), 5000);
  }, []);

  const cargarMontos = useCallback(async () => {
    if (!sedeId) return;
    setLoading(true);
    try {
      const [informe, tipos] = await Promise.all([
        ApiService.getTorneosMontos(sedeId),
        ApiService.getTiposTorneo(sedeId).catch(() => [] as TipoTorneoCatalogo[]),
      ]);
      const merged = mergeTorneosConCatalogo(informe.montos, tipos);
      setFilas(merged);
      setFilasOriginales(merged.map((f) => ({ ...f })));
      const inicial =
        merged.find((f) => f.categoria === 'TORNEO' && f.tipoPago === 'SEMANAL') ??
        merged.find((f) => f.categoria === 'TORNEO') ??
        merged[0];
      if (inicial) {
        setCategoriaActiva(inicial.categoria);
        setTipoSeleccionado(inicial.tipoTorneoId);
        setMontoForm(inicial.monto);
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'No se pudieron cargar los montos de torneo.';
      showMsg(message, 'error');
      setFilas([]);
      setFilasOriginales([]);
    } finally {
      setLoading(false);
    }
  }, [sedeId, showMsg]);

  useEffect(() => {
    void cargarMontos();
  }, [cargarMontos]);

  const filasCategoria = useMemo(
    () => filas.filter((f) => f.categoria === categoriaActiva),
    [filas, categoriaActiva]
  );

  const filaSeleccionada = useMemo(
    () => filas.find((f) => f.tipoTorneoId === tipoSeleccionado),
    [filas, tipoSeleccionado]
  );

  const filasSemanales = useMemo(
    () => filas.filter((f) => f.categoria === 'TORNEO' && f.tipoPago === 'SEMANAL'),
    [filas]
  );
  const filasCompletas = useMemo(
    () => filas.filter((f) => f.categoria === 'TORNEO' && f.tipoPago === 'TORNEO_COMPLETO'),
    [filas]
  );

  const conteoPorCategoria = useMemo(() => {
    const map = new Map<CategoriaTipoTorneo, number>();
    for (const cat of CATEGORIAS_TIPO_TORNEO) {
      map.set(cat, filas.filter((f) => f.categoria === cat).length);
    }
    return map;
  }, [filas]);

  const hayCambios = useMemo(() => {
    const originales = new Map<string, FilaTorneoEditable>(
      filasOriginales.map((f) => [f.tipoTorneoId, f])
    );
    if (filas.length !== filasOriginales.length) return true;
    return filas.some((f) => {
      const original = originales.get(f.tipoTorneoId);
      if (!original) return true;
      return (
        f.monto !== original.monto ||
        f.codigo !== original.codigo ||
        f.descripcion !== original.descripcion
      );
    });
  }, [filas, filasOriginales]);

  const cambiarCategoria = (cat: CategoriaTipoTorneo) => {
    setCategoriaActiva(cat);
    const primera = filas.find((f) => f.categoria === cat);
    if (primera) {
      setTipoSeleccionado(primera.tipoTorneoId);
      setMontoForm(primera.monto);
    } else {
      setTipoSeleccionado('');
      setMontoForm(0);
    }
  };

  const seleccionarTipo = (fila: FilaTorneoEditable) => {
    setCategoriaActiva(fila.categoria);
    setTipoSeleccionado(fila.tipoTorneoId);
    setMontoForm(fila.monto);
  };

  const aplicarMontoForm = () => {
    if (!tipoSeleccionado) return;
    if (!Number.isFinite(montoForm) || montoForm < 0) {
      showMsg('Ingresa un monto válido mayor o igual a cero.', 'error');
      return;
    }
    setFilas((prev) =>
      prev.map((f) =>
        f.tipoTorneoId === tipoSeleccionado ? { ...f, monto: montoForm } : f
      )
    );
    showMsg(
      `Monto de ${filaSeleccionada?.codigo ?? 'cargo'} aplicado. Guarda para enviar al servidor.`,
      'success'
    );
  };

  const patchMontoDirecto = (tipoTorneoId: string, monto: number) => {
    setFilas((prev) =>
      prev.map((f) => (f.tipoTorneoId === tipoTorneoId ? { ...f, monto } : f))
    );
    if (tipoTorneoId === tipoSeleccionado) setMontoForm(monto);
  };

  const guardarMontos = async (
    montosEnviar: Array<{ tipoTorneoId: string; monto: number }>
  ) => {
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
          const original = filasOriginales.find((o) => o.tipoTorneoId === fila.tipoTorneoId);
          return original && (original.descripcion !== fila.descripcion || original.codigo !== fila.codigo);
        });
        for (const fila of cambios) {
          await ApiService.updateTipoTorneo(fila.tipoTorneoId, {
            codigo: fila.codigo,
            descripcion: fila.descripcion,
          });
        }
      }
      await ApiService.updateTorneosMontos(montosEnviar, sedeId);
      await cargarMontos();
      return true;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al guardar montos de torneo.';
      showMsg(message, 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleGuardarTodo = async () => {
    const ok = await guardarMontos(
      filas.map((f) => ({ tipoTorneoId: f.tipoTorneoId, monto: f.monto }))
    );
    if (ok) showMsg('Montos guardados correctamente.', 'success');
  };

  const handleGuardarPorCategoria = async (categoria: CategoriaTipoTorneo) => {
    const items = filas
      .filter((f) => f.categoria === categoria)
      .map((f) => ({ tipoTorneoId: f.tipoTorneoId, monto: f.monto }));
    if (items.length === 0) {
      showMsg(`No hay tipos en ${labelCategoriaTipoTorneo(categoria).toLowerCase()}.`, 'error');
      return;
    }
    const ok = await guardarMontos(items);
    if (ok) {
      showMsg(`Montos de ${labelCategoriaTipoTorneo(categoria).toLowerCase()} actualizados.`, 'success');
    }
  };

  const handleGuardarPorModalidad = async (modalidad: TipoPagoTorneo) => {
    const items = filas
      .filter((f) => f.categoria === 'TORNEO' && f.tipoPago === modalidad)
      .map((f) => ({ tipoTorneoId: f.tipoTorneoId, monto: f.monto }));
    if (items.length === 0) {
      showMsg('No hay tipos de torneo para esta modalidad.', 'error');
      return;
    }
    const ok = await guardarMontos(items);
    if (ok) {
      showMsg(
        modalidad === 'SEMANAL'
          ? 'Montos por partido (arbitraje semanal) actualizados.'
          : 'Montos de inscripción completa actualizados.',
        'success'
      );
    }
  };

  const handleGuardarTipoActual = async () => {
    if (!tipoSeleccionado) return;
    if (!Number.isFinite(montoForm) || montoForm < 0) {
      showMsg('Ingresa un monto válido mayor o igual a cero.', 'error');
      return;
    }
    setFilas((prev) =>
      prev.map((f) =>
        f.tipoTorneoId === tipoSeleccionado ? { ...f, monto: montoForm } : f
      )
    );
    const ok = await guardarMontos([
      { tipoTorneoId: tipoSeleccionado, monto: montoForm },
    ]);
    if (ok) showMsg(`Monto de ${filaSeleccionada?.codigo} guardado.`, 'success');
  };

  const handleRestablecer = () => {
    setFilas(filasOriginales.map((f) => ({ ...f })));
    if (filaSeleccionada) setMontoForm(filaSeleccionada.monto);
  };

  if (loading) {
    return (
      <p className="text-sm text-gray-400 flex items-center justify-center gap-2 py-20">
        <Loader2 className="w-5 h-5 animate-spin" /> Cargando torneos…
      </p>
    );
  }

  if (!sedeId) {
    return (
      <p className="text-sm text-gray-400 text-center py-20">
        Selecciona una sede para configurar montos de torneo.
      </p>
    );
  }

  return (
    <>
      <div className="p-6 bg-white border-b border-gray-100">
        <div className="flex gap-4 items-center">
          <div className="w-2.5 h-11 bg-sky-600 rounded-full shrink-0" />
          <div>
            <h3 className="text-xl font-black text-gray-800 leading-tight">
              Montos predefinidos de torneos
            </h3>
            <p className="text-[11px] text-gray-400 font-bold uppercase tracking-wider mt-0.5">
              Sede: {sedeNombre} · torneos, sanciones, permisos y registros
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

      <div className="px-5 sm:px-6 pt-5 flex flex-wrap gap-2">
        {CATEGORIAS_TIPO_TORNEO.map((cat) => {
          const Icon = ICONO_CATEGORIA[cat];
          const count = conteoPorCategoria.get(cat) ?? 0;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => cambiarCategoria(cat)}
              className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 border cursor-pointer transition ${
                categoriaActiva === cat
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {labelCategoriaTipoTorneo(cat)}
              <span
                className={`px-1.5 py-0.5 rounded-full text-[9px] ${
                  categoriaActiva === cat ? 'bg-white/20' : 'bg-gray-100'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {categoriaActiva === 'TORNEO' && (
        <div className="px-5 sm:px-6 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl border-2 border-sky-200 bg-sky-50/50 p-4 space-y-2">
            <p className="text-[10px] font-black uppercase text-sky-900 tracking-wider flex items-center gap-1">
              <Flag className="w-3.5 h-3.5" /> Por partido · {filasSemanales.length} tipo(s)
            </p>
            <p className="text-[10px] text-sky-800/80">
              Monto sugerido por jornada (liga semanal, arbitraje, etc.).
            </p>
            <button
              type="button"
              onClick={() => void handleGuardarPorModalidad('SEMANAL')}
              disabled={saving || filasSemanales.length === 0}
              className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer"
            >
              {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              Guardar por partido
            </button>
          </div>
          <div className="rounded-xl border-2 border-indigo-200 bg-indigo-50/50 p-4 space-y-2">
            <p className="text-[10px] font-black uppercase text-indigo-900 tracking-wider flex items-center gap-1">
              <Trophy className="w-3.5 h-3.5" /> Inscripción completa · {filasCompletas.length} tipo(s)
            </p>
            <p className="text-[10px] text-indigo-800/80">
              Monto total del torneo o copa de una sola exhibición.
            </p>
            <button
              type="button"
              onClick={() => void handleGuardarPorModalidad('TORNEO_COMPLETO')}
              disabled={saving || filasCompletas.length === 0}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer"
            >
              {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              Guardar inscripciones
            </button>
          </div>
        </div>
      )}

      {categoriaActiva !== 'TORNEO' && (
        <div className="px-5 sm:px-6 pt-4">
          <div className="rounded-xl border-2 border-gray-200 bg-gray-50/50 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-black uppercase text-gray-700 tracking-wider flex items-center gap-1">
                {(() => {
                  const Icon = ICONO_CATEGORIA[categoriaActiva];
                  return <Icon className="w-3.5 h-3.5" />;
                })()}
                {labelCategoriaTipoTorneo(categoriaActiva)} · {filasCategoria.length} tipo(s)
              </p>
              <p className="text-[10px] text-gray-500 mt-1">
                {categoriaActiva === 'SANCION' &&
                  'Montos predefinidos para sanciones y multas disciplinarias.'}
                {categoriaActiva === 'PERMISO' &&
                  'Montos por permisos de equipo o jugador.'}
                {categoriaActiva === 'REGISTRO' &&
                  'Montos por registros de equipo o jugador en torneo.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleGuardarPorCategoria(categoriaActiva)}
              disabled={saving || filasCategoria.length === 0}
              className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer"
            >
              {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              Guardar {labelCategoriaTipoTorneo(categoriaActiva).toLowerCase()}
            </button>
          </div>
        </div>
      )}

      <form
        className="mx-5 sm:mx-6 mt-4 p-4 rounded-xl border border-gray-100 bg-gray-50/50 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleGuardarTipoActual();
        }}
      >
        <p className="text-xs font-black text-gray-700">
          Configurar monto · {labelCategoriaTipoTorneo(categoriaActiva)}
        </p>

        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
          {filasCategoria.map((fila) => (
            <button
              key={fila.tipoTorneoId}
              type="button"
              onClick={() => seleccionarTipo(fila)}
              className={`px-2.5 py-1 rounded-full text-[9px] font-bold cursor-pointer border transition ${
                tipoSeleccionado === fila.tipoTorneoId
                  ? 'bg-sky-100 text-sky-950 border-sky-300'
                  : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-100'
              }`}
            >
              <span className="font-mono">{fila.codigo}</span> {formatMonto(fila.monto)}
            </button>
          ))}
        </div>

        {filasCategoria.length === 0 ? (
          <p className="text-xs text-gray-400">
            No hay tipos activos en esta categoría según el catálogo del servidor.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <label className="sm:col-span-2 text-[9px] font-bold text-gray-400 uppercase">
                Tipo seleccionado
                <div className="relative mt-1">
                  <Tag className="absolute left-2 top-2 w-3.5 h-3.5 text-gray-400" />
                  <input
                    readOnly
                    value={
                      filaSeleccionada
                        ? `${filaSeleccionada.codigo} — ${filaSeleccionada.descripcion}`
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

            {filaSeleccionada?.categoria === 'TORNEO' && filaSeleccionada.tipoPago && (
              <p className="text-[10px] text-gray-500">
                Modalidad:{' '}
                <strong className="text-gray-700">
                  {labelTipoPagoTorneo(filaSeleccionada.tipoPago)}
                </strong>
                {filaSeleccionada.tipoPago === 'SEMANAL'
                  ? ' — se cobra por cada partido registrado.'
                  : ' — monto único de inscripción al torneo.'}
              </p>
            )}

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
                disabled={!tipoSeleccionado || saving}
                className="px-4 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Guardar este tipo
              </button>
            </div>
          </>
        )}
      </form>

      <div className="p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-black uppercase text-gray-500 tracking-wider">
              Todos los cargos de torneo de la sede · {filas.length} tipos
            </p>
            <p className="text-[10px] text-gray-400 mt-1 font-medium normal-case leading-snug max-w-xl">
              Inscripciones (completas o por partido), sanciones, permisos y registros con
              monto predefinido. Edita aquí en bloque o usa el formulario de arriba por tipo.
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
              className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer"
            >
              <Save className="w-3 h-3" />
              Guardar todos
            </button>
          </div>
        </div>

        {filas.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-10">
            No hay tipos activos en el catálogo de torneos.
          </p>
        ) : (
          <div className="rounded-xl border border-gray-100 overflow-hidden">
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-xs">
                <thead className="bg-gray-100 sticky top-0">
                  <tr className="text-gray-500 uppercase tracking-wider text-[9px]">
                    <th className="px-3 py-2 text-left font-black">Categoría</th>
                    <th className="px-3 py-2 text-left font-black">Código</th>
                    <th className="px-3 py-2 text-left font-black">Descripción</th>
                    <th className="px-3 py-2 text-left font-black w-28">Modalidad</th>
                    <th className="px-3 py-2 text-right font-black w-36">Monto ($)</th>
                    {puedeEditar ? <th className="px-3 py-2 w-16" /> : null}
                  </tr>
                </thead>
                <tbody>
                  {filas.map((fila) => (
                    <tr
                      key={fila.tipoTorneoId}
                      className={`border-t border-gray-100 cursor-pointer ${
                        tipoSeleccionado === fila.tipoTorneoId
                          ? 'bg-sky-50'
                          : fila.categoria === 'SANCION'
                            ? 'bg-red-50/20'
                            : fila.categoria === 'PERMISO'
                              ? 'bg-violet-50/20'
                              : fila.categoria === 'REGISTRO'
                                ? 'bg-emerald-50/20'
                                : fila.tipoPago === 'SEMANAL'
                                  ? 'bg-sky-50/20'
                                  : 'bg-white'
                      }`}
                      onClick={() => seleccionarTipo(fila)}
                    >
                      <td className="px-3 py-2">
                        <span className="inline-block px-2 py-0.5 rounded-full text-[9px] font-bold bg-gray-100 text-gray-700">
                          {labelCategoriaTipoTorneo(fila.categoria)}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono font-bold text-sky-900" onClick={(e) => e.stopPropagation()}>
                        {puedeEditar ? (
                          <input
                            value={fila.codigo}
                            maxLength={10}
                            onChange={(e) =>
                              setFilas((prev) =>
                                prev.map((f) =>
                                  f.tipoTorneoId === fila.tipoTorneoId
                                    ? { ...f, codigo: e.target.value.toUpperCase() }
                                    : f
                                )
                              )
                            }
                            className="w-24 px-2 py-1 border border-gray-200 rounded-lg text-xs font-mono"
                          />
                        ) : (
                          fila.codigo
                        )}
                      </td>
                      <td className="px-3 py-2 text-gray-700" onClick={(e) => e.stopPropagation()}>
                        {puedeEditar ? (
                          <input
                            value={fila.descripcion}
                            onChange={(e) =>
                              setFilas((prev) =>
                                prev.map((f) =>
                                  f.tipoTorneoId === fila.tipoTorneoId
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
                      <td className="px-3 py-2">
                        {fila.categoria === 'TORNEO' && fila.tipoPago ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[9px] font-bold ${
                              fila.tipoPago === 'SEMANAL'
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-indigo-100 text-indigo-800'
                            }`}
                          >
                            {labelTipoPagoTorneo(fila.tipoPago)}
                          </span>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="number"
                          min={0}
                          value={fila.monto}
                          onChange={(e) =>
                            patchMontoDirecto(
                              fila.tipoTorneoId,
                              e.target.value === '' ? 0 : Number(e.target.value)
                            )
                          }
                          className="w-full max-w-[120px] ml-auto block px-2 py-1 border border-gray-200 rounded-lg text-xs font-black text-right focus:outline-none focus:ring-1 focus:ring-sky-500"
                        />
                      </td>
                      {puedeEditar ? (
                        <td className="px-2 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            title="Desactivar concepto"
                            disabled={saving}
                            onClick={() => {
                              if (!window.confirm(`¿Desactivar «${fila.descripcion}»?`)) return;
                              setSaving(true);
                              void ApiService.deleteTipoTorneo(fila.tipoTorneoId)
                                .then(() => cargarMontos())
                                .then(() => showMsg(`Tipo ${fila.codigo} eliminado.`, 'success'))
                                .catch((err: unknown) =>
                                  showMsg(err instanceof Error ? err.message : 'No se pudo eliminar.', 'error')
                                )
                                .finally(() => setSaving(false));
                            }}
                            className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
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
  );
}
