/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { ApiService } from '../api';
import type { CursoVerano } from '../api/cursosVeranoMappers';
import { formatMonto, getLocalTodayISO } from '../constants/pagos';
import { Sun, Plus, Pencil, Trash2, Loader2, X, Check, CalendarDays } from 'lucide-react';
import CursoVeranoInscritosBadge, { inscritosDeCurso } from './CursoVeranoInscritosBadge';

interface CursoVeranoSelectorProps {
  sedeId: string;
  cursoSeleccionado: CursoVerano | null;
  onSeleccionar: (curso: CursoVerano | null) => void;
  showMsg?: (text: string, type: 'success' | 'error') => void;
  permitirCrear?: boolean;
  permitirEditar?: boolean;
  /** @deprecated Usa permitirCrear y permitirEditar */
  permitirGestion?: boolean;
  accent?: 'green' | 'red';
  /** Cambia para forzar recarga externa (p. ej. al registrar un movimiento). */
  refreshKey?: number;
  /** Lista provista por el padre: evita un fetch duplicado (p. ej. catálogo). */
  listaExterna?: CursoVerano[] | null;
  /** Incluir cursos inactivos al cargar (solo si no hay listaExterna). */
  incluirInactivos?: boolean;
  /** Tras crear, editar o dar de baja — el padre puede recargar su lista. */
  onMutacion?: () => void;
  /** Al cargar, preseleccionar el primer curso si no hay selección válida. */
  autoSeleccionarPrimero?: boolean;
  /** Muestra badge de inscritos y tarifas (pagos). En gastos conviene ocultarlo. */
  mostrarDetalleInscritos?: boolean;
}

export default function CursoVeranoSelector({
  sedeId,
  cursoSeleccionado,
  onSeleccionar,
  showMsg,
  permitirCrear = false,
  permitirEditar = false,
  permitirGestion = false,
  accent = 'green',
  refreshKey = 0,
  listaExterna,
  incluirInactivos = false,
  onMutacion,
  autoSeleccionarPrimero = true,
  mostrarDetalleInscritos = true,
}: CursoVeranoSelectorProps) {
  const puedeCrear = permitirGestion || permitirCrear;
  const puedeEditar = permitirGestion || permitirEditar;
  const [cursos, setCursos] = useState<CursoVerano[]>([]);
  const [loading, setLoading] = useState(false);
  const [creando, setCreando] = useState(false);
  const [editando, setEditando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const [fNombre, setFNombre] = useState('');
  const [fPrecioSemanal, setFPrecioSemanal] = useState<number | ''>('');
  const [fPrecioInscripcion, setFPrecioInscripcion] = useState<number | ''>('');
  const [fPrecioDiario, setFPrecioDiario] = useState<number | ''>('');
  const [fInicio, setFInicio] = useState('');
  const [fFin, setFFin] = useState('');

  const acc =
    accent === 'red'
      ? { btn: 'bg-red-600 hover:bg-red-700', ring: 'focus:ring-red-500', text: 'text-red-700' }
      : {
          btn: 'bg-betis-green hover:bg-betis-dark',
          ring: 'focus:ring-betis-green',
          text: 'text-betis-green',
        };

  const usarListaExterna = listaExterna !== undefined;

  const sincronizarSeleccion = useCallback(
    (lista: CursoVerano[]) => {
      const vigente =
        cursoSeleccionado && lista.find((c) => c.id === cursoSeleccionado.id);
      const siguiente =
        vigente ?? (autoSeleccionarPrimero ? (lista[0] ?? null) : cursoSeleccionado);
      if (siguiente?.id !== cursoSeleccionado?.id) {
        onSeleccionar(siguiente);
      }
    },
    [autoSeleccionarPrimero, cursoSeleccionado, onSeleccionar]
  );

  const cargar = useCallback(async () => {
    if (!sedeId) {
      setCursos([]);
      if (cursoSeleccionado !== null) onSeleccionar(null);
      return;
    }
    setLoading(true);
    try {
      const lista = await ApiService.listCursosVerano({
        sedeId,
        incluirInactivos,
      });
      setCursos(lista);
      sincronizarSeleccion(lista);
    } catch {
      showMsg?.('No se pudieron cargar los cursos de verano.', 'error');
      setCursos([]);
      if (cursoSeleccionado !== null) onSeleccionar(null);
    } finally {
      setLoading(false);
    }
  }, [sedeId, incluirInactivos, showMsg, sincronizarSeleccion, cursoSeleccionado, onSeleccionar]);

  useEffect(() => {
    if (usarListaExterna) {
      const lista = listaExterna ?? [];
      setCursos(lista);
      setLoading(false);
      sincronizarSeleccion(lista);
      return;
    }
    void cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usarListaExterna, listaExterna, sedeId, refreshKey]);

  const abrirCrear = () => {
    setEditando(false);
    setFNombre('');
    setFPrecioSemanal('');
    setFPrecioDiario('');
    setFInicio(getLocalTodayISO());
    setFFin('');
    setCreando(true);
  };

  const abrirEditar = () => {
    if (!cursoSeleccionado) return;
    setCreando(false);
    setFNombre(cursoSeleccionado.nombre);
    setFPrecioSemanal(cursoSeleccionado.precioSemanal || '');
    setFPrecioInscripcion(cursoSeleccionado.precioInscripcion || '');
    setFPrecioDiario(cursoSeleccionado.precioDiario || '');
    setFInicio(cursoSeleccionado.fechaInicio ?? '');
    setFFin(cursoSeleccionado.fechaFin ?? '');
    setEditando(true);
  };

  const cerrarForm = () => {
    setCreando(false);
    setEditando(false);
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!fNombre.trim()) {
      showMsg?.('Indica el nombre del curso.', 'error');
      return;
    }
    setGuardando(true);
    try {
      const precios = {
        precioSemanal: fPrecioSemanal === '' ? 0 : Number(fPrecioSemanal),
        precioInscripcion: fPrecioInscripcion === '' ? 0 : Number(fPrecioInscripcion),
        precioDiario: fPrecioDiario === '' ? 0 : Number(fPrecioDiario),
      };
      if (editando && cursoSeleccionado) {
        const actualizado = await ApiService.updateCursoVerano(cursoSeleccionado.id, {
          nombre: fNombre.trim(),
          ...precios,
          fechaInicio: fInicio || undefined,
          fechaFin: fFin || undefined,
        });
        showMsg?.('Curso actualizado.', 'success');
        setEditando(false);
        onSeleccionar(actualizado);
        if (usarListaExterna) {
          onMutacion?.();
        } else {
          await cargar();
        }
      } else {
        const creado = await ApiService.createCursoVerano({
          nombre: fNombre.trim(),
          sedeId,
          ...precios,
          fechaInicio: fInicio || undefined,
          fechaFin: fFin || undefined,
        });
        showMsg?.('Curso de verano creado.', 'success');
        setCreando(false);
        onSeleccionar(creado);
        if (usarListaExterna) {
          onMutacion?.();
        } else {
          await cargar();
        }
      }
    } catch (err) {
      showMsg?.(err instanceof Error ? err.message : 'No se pudo guardar el curso.', 'error');
    } finally {
      setGuardando(false);
    }
  };

  const darBaja = async () => {
    if (!cursoSeleccionado) return;
    if (!window.confirm(`¿Dar de baja el curso "${cursoSeleccionado.nombre}"?`)) return;
    setGuardando(true);
    try {
      await ApiService.bajaCursoVerano(cursoSeleccionado.id);
      showMsg?.('Curso dado de baja.', 'success');
      onSeleccionar(null);
      if (usarListaExterna) {
        onMutacion?.();
      } else {
        await cargar();
      }
    } catch (err) {
      showMsg?.(err instanceof Error ? err.message : 'No se pudo dar de baja.', 'error');
    } finally {
      setGuardando(false);
    }
  };

  const formAbierto = creando || editando;
  const cursoUnico = cursos.length === 1 ? cursos[0]! : null;
  const puedeCrearNuevo = puedeCrear && cursos.filter((c) => c.activo !== false).length === 0;

  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[200px]">
          <label className="text-[10px] uppercase font-bold text-gray-400 tracking-wider flex items-center gap-1">
            <Sun className={`w-3.5 h-3.5 ${acc.text}`} /> Curso de verano
            <span className="font-medium normal-case text-gray-400">(uno por sede)</span>
          </label>
          {cursoUnico && !loading ? (
            <p className="mt-1 w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-bold text-gray-800 bg-gray-50">
              {cursoUnico.nombre}
              {cursoUnico.activo === false ? ' · inactivo' : ''}
            </p>
          ) : (
            <select
              value={cursoSeleccionado?.id ?? ''}
              onChange={(e) => onSeleccionar(cursos.find((c) => c.id === e.target.value) ?? null)}
              disabled={loading || cursos.length === 0}
              className={`mt-1 w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-bold text-gray-800 focus:outline-none focus:ring-2 ${acc.ring} disabled:opacity-60 cursor-pointer`}
            >
              {loading ? (
                <option>Cargando…</option>
              ) : cursos.length === 0 ? (
                <option value="">Sin curso en esta sede</option>
              ) : (
                cursos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))
              )}
            </select>
          )}
        </div>

        {(puedeCrearNuevo || (puedeEditar && cursoSeleccionado)) && (
          <div className="flex items-center gap-2">
            {puedeCrearNuevo && (
              <button
                type="button"
                onClick={abrirCrear}
                className={`flex items-center gap-1.5 ${acc.btn} text-white text-xs font-bold px-3 py-2 rounded-xl transition cursor-pointer`}
              >
                <Plus className="w-3.5 h-3.5" /> Configurar
              </button>
            )}
            {cursoSeleccionado && puedeEditar && (
              <>
                <button
                  type="button"
                  onClick={abrirEditar}
                  className="flex items-center gap-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold px-3 py-2 rounded-xl transition cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" /> Editar
                </button>
                <button
                  type="button"
                  onClick={darBaja}
                  className="flex items-center gap-1.5 bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold px-3 py-2 rounded-xl transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Baja
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {cursoSeleccionado && !formAbierto && mostrarDetalleInscritos && (
        <div className="flex flex-col lg:flex-row gap-4 pt-1">
          <CursoVeranoInscritosBadge
            {...inscritosDeCurso(cursoSeleccionado)}
            accent={accent === 'red' ? 'red' : 'green'}
            size="lg"
          />
          <div className="flex-1 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-gray-500 font-semibold content-center">
            <span className="flex items-center gap-1 text-gray-700">
              Inscripción:{' '}
              <strong className={acc.text}>{formatMonto(cursoSeleccionado.precioInscripcion)}</strong>
            </span>
            <span className="flex items-center gap-1 text-gray-700">
              Semanal:{' '}
              <strong className={acc.text}>{formatMonto(cursoSeleccionado.precioSemanal)}</strong>
            </span>
            <span className="flex items-center gap-1 text-gray-700">
              Diario:{' '}
              <strong className={acc.text}>{formatMonto(cursoSeleccionado.precioDiario)}</strong>
            </span>
            {(cursoSeleccionado.fechaInicio || cursoSeleccionado.fechaFin) && (
              <span className="flex items-center gap-1">
                <CalendarDays className="w-3.5 h-3.5" />
                {cursoSeleccionado.fechaInicio ?? '—'} → {cursoSeleccionado.fechaFin ?? '—'}
              </span>
            )}
            {!cursoSeleccionado.activo && (
              <span className="text-red-500 font-bold">Curso inactivo</span>
            )}
          </div>
        </div>
      )}

      {cursoSeleccionado && !formAbierto && !mostrarDetalleInscritos && (
        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-gray-500">
          {(cursoSeleccionado.fechaInicio || cursoSeleccionado.fechaFin) && (
            <span className="inline-flex items-center gap-1.5 font-semibold text-gray-600">
              <CalendarDays className="w-3.5 h-3.5" />
              {cursoSeleccionado.fechaInicio ?? '—'} → {cursoSeleccionado.fechaFin ?? '—'}
            </span>
          )}
          {!cursoSeleccionado.activo && (
            <span className="text-red-500 font-bold">Curso inactivo</span>
          )}
        </div>
      )}

      {formAbierto && (
        <form onSubmit={guardar} className="border-t border-gray-100 pt-3 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">
                Nombre del curso
              </label>
              <input
                value={fNombre}
                onChange={(e) => setFNombre(e.target.value)}
                placeholder="Curso de verano 2026"
                className={`mt-1 w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 ${acc.ring}`}
              />
            </div>
            <div>
              <label className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">
                Precio semanal (sede)
              </label>
              <input
                type="number"
                min={0}
                value={fPrecioSemanal}
                onChange={(e) =>
                  setFPrecioSemanal(e.target.value === '' ? '' : Number(e.target.value))
                }
                className={`mt-1 w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 ${acc.ring}`}
              />
            </div>
            <div>
              <label className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">
                Precio inscripción
              </label>
              <input
                type="number"
                min={0}
                value={fPrecioInscripcion}
                onChange={(e) =>
                  setFPrecioInscripcion(e.target.value === '' ? '' : Number(e.target.value))
                }
                className={`mt-1 w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 ${acc.ring}`}
              />
            </div>
            <div>
              <label className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">
                Precio diario (sede)
              </label>
              <input
                type="number"
                min={0}
                value={fPrecioDiario}
                onChange={(e) =>
                  setFPrecioDiario(e.target.value === '' ? '' : Number(e.target.value))
                }
                className={`mt-1 w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 ${acc.ring}`}
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:col-span-2">
              <div>
                <label className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">
                  Inicio
                </label>
                <input
                  type="date"
                  value={fInicio}
                  onChange={(e) => setFInicio(e.target.value)}
                  className={`mt-1 w-full border border-gray-200 rounded-xl px-2 py-2 text-xs focus:outline-none focus:ring-2 ${acc.ring}`}
                />
              </div>
              <div>
                <label className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">
                  Fin
                </label>
                <input
                  type="date"
                  value={fFin}
                  onChange={(e) => setFFin(e.target.value)}
                  className={`mt-1 w-full border border-gray-200 rounded-xl px-2 py-2 text-xs focus:outline-none focus:ring-2 ${acc.ring}`}
                />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={guardando}
              className={`flex items-center gap-1.5 ${acc.btn} text-white text-xs font-bold px-4 py-2 rounded-xl transition cursor-pointer disabled:opacity-60`}
            >
              {guardando ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              {editando ? 'Guardar cambios' : 'Guardar curso de la sede'}
            </button>
            <button
              type="button"
              onClick={cerrarForm}
              className="flex items-center gap-1.5 bg-gray-100 hover:bg-gray-200 text-gray-600 text-xs font-bold px-4 py-2 rounded-xl transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" /> Cancelar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
