/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Catálogos → Equipos: gestión de equipos por torneo y de sus integrantes
 * (jugadores mayores y alumnos de academia).
 * API: http://74.208.219.66:3000/api-docs/ (tag Torneos).
 */

import { useState, useEffect, useCallback, useMemo, type FormEvent } from 'react';
import { ApiService } from '../../api';
import type { Grupo, Jugador } from '../../types';
import type { TorneoCatalogo } from '../../api/catalogoMappers';
import type {
  EquipoTorneo,
  EquipoTorneoDetalle,
  JugadorMayor,
} from '../../api/equiposMappers';
import { resolveMediaUrl } from '../../utils/mediaUrl';
import { filterGruposActivos } from '../../utils/grupos';
import { leyendaActivoEstado, leyendaResponsableBaja } from '../../utils/activoEstado';
import { useUndo } from '../../undo/UndoProvider';
import { exportarExcel } from '../../utils/exportarExcel';
import {
  CATALOGO_PAGE_SIZES,
  type CatalogoPageSize,
  fechaEnRango,
  fechaIsoDia,
  paginarCatalogo,
  textoContiene,
} from '../../utils/catalogoTabla';
import {
  Trophy,
  Plus,
  Pencil,
  X,
  Loader2,
  GraduationCap,
  UserCog,
  Save,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  Search,
  Download,
} from 'lucide-react';

type EquipoLista = EquipoTorneo & { torneoNombre?: string };

type FiltrosEquipoColumna = {
  nombre: string;
  representante: string;
  telefono: string;
  email: string;
  monto: string;
  torneo: string;
  activo: '' | 'activo' | 'inactivo';
  fechaActivacionDesde: string;
  fechaActivacionHasta: string;
};

const EMPTY_FILTROS_EQUIPO: FiltrosEquipoColumna = {
  nombre: '',
  representante: '',
  telefono: '',
  email: '',
  monto: '',
  torneo: '',
  activo: '',
  fechaActivacionDesde: '',
  fechaActivacionHasta: '',
};

interface EquiposCatalogoPanelProps {
  sedeId: string;
  torneos: TorneoCatalogo[];
  torneoIdInicial?: string;
  canGestionar: boolean;
  showMsg: (text: string, type: 'success' | 'error') => void;
}

export default function EquiposCatalogoPanel({
  sedeId,
  torneos,
  torneoIdInicial,
  canGestionar,
  showMsg,
}: EquiposCatalogoPanelProps) {
  const { offerUndo } = useUndo();
  const [torneoId, setTorneoId] = useState(torneoIdInicial ?? '');
  const [equipos, setEquipos] = useState<EquipoLista[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Alta de equipo
  const [eqNombre, setEqNombre] = useState('');
  const [eqRep, setEqRep] = useState('');
  const [eqTel, setEqTel] = useState('');
  const [eqEmail, setEqEmail] = useState('');
  const [eqMonto, setEqMonto] = useState('');

  // Edición de equipo
  const [editEquipoId, setEditEquipoId] = useState<string | null>(null);
  const [editNombre, setEditNombre] = useState('');
  const [editRep, setEditRep] = useState('');
  const [editMonto, setEditMonto] = useState('');

  // Equipo expandido para gestionar integrantes
  const [equipoAbierto, setEquipoAbierto] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [soloActivos, setSoloActivos] = useState(true);
  const [filtrosCol, setFiltrosCol] = useState<FiltrosEquipoColumna>(EMPTY_FILTROS_EQUIPO);
  const [pageSize, setPageSize] = useState<CatalogoPageSize>(20);
  const [page, setPage] = useState(1);
  const [togglingActivoId, setTogglingActivoId] = useState<string | null>(null);

  useEffect(() => {
    if (torneoIdInicial) {
      setTorneoId(torneoIdInicial);
      setEquipoAbierto(null);
      setEditEquipoId(null);
    }
  }, [torneoIdInicial]);

  useEffect(() => {
    setBusqueda('');
    setFiltrosCol(EMPTY_FILTROS_EQUIPO);
    setPage(1);
  }, [torneoId, soloActivos]);

  const torneoNombre = useCallback(
    (id?: string | null) => torneos.find((t) => t.id === id)?.nombre || '—',
    [torneos]
  );

  const cargarEquipos = useCallback(async () => {
    setLoading(true);
    try {
      let list: EquipoLista[] = [];
      if (torneoId) {
        const detalle = await ApiService.getTorneoConEquipos(torneoId, {
          incluirInactivos: !soloActivos,
        });
        list = detalle.equipos.map((eq) => ({
          ...eq,
          torneoId: eq.torneoId || torneoId,
          torneoNombre: detalle.nombre,
        }));
      } else if (torneos.length > 0) {
        const partes = await Promise.all(
          torneos.map(async (t) => {
            try {
              const detalle = await ApiService.getTorneoConEquipos(t.id, {
                incluirInactivos: !soloActivos,
              });
              return detalle.equipos.map((eq) => ({
                ...eq,
                torneoId: eq.torneoId || t.id,
                torneoNombre: detalle.nombre || t.nombre,
              }));
            } catch {
              return [] as EquipoLista[];
            }
          })
        );
        list = partes.flat();
      }
      if (soloActivos) list = list.filter((eq) => eq.activo !== false);
      setEquipos(list);
    } catch (err: unknown) {
      setEquipos([]);
      showMsg(err instanceof Error ? err.message : 'No se pudieron cargar los equipos.', 'error');
    } finally {
      setLoading(false);
    }
  }, [torneoId, torneos, soloActivos, showMsg]);

  useEffect(() => {
    void cargarEquipos();
  }, [cargarEquipos]);

  const equiposFiltrados = useMemo(() => {
    return equipos.filter((eq) => {
      if (busqueda.trim()) {
        const haystack = [
          eq.nombre,
          eq.representanteNombre,
          eq.representanteTelefono,
          eq.representanteEmail,
          eq.montoTotalPactado != null ? String(eq.montoTotalPactado) : '',
          eq.torneoNombre,
          eq.activo === false ? 'inactivo' : 'activo',
          fechaIsoDia(eq.fechaActivacion) ?? '',
        ]
          .filter(Boolean)
          .join(' ');
        if (!textoContiene(haystack, busqueda)) return false;
      }
      if (!textoContiene(eq.nombre, filtrosCol.nombre)) return false;
      if (!textoContiene(eq.representanteNombre, filtrosCol.representante)) return false;
      if (!textoContiene(eq.representanteTelefono, filtrosCol.telefono)) return false;
      if (!textoContiene(eq.representanteEmail, filtrosCol.email)) return false;
      if (
        !textoContiene(
          eq.montoTotalPactado != null ? String(eq.montoTotalPactado) : '',
          filtrosCol.monto
        )
      )
        return false;
      if (!textoContiene(eq.torneoNombre, filtrosCol.torneo)) return false;
      if (filtrosCol.activo === 'activo' && eq.activo === false) return false;
      if (filtrosCol.activo === 'inactivo' && eq.activo !== false) return false;
      if (
        !fechaEnRango(
          eq.fechaActivacion,
          filtrosCol.fechaActivacionDesde,
          filtrosCol.fechaActivacionHasta
        )
      )
        return false;
      return true;
    });
  }, [equipos, busqueda, filtrosCol]);

  useEffect(() => {
    setPage(1);
  }, [busqueda, filtrosCol, pageSize]);

  const { pageItems: equiposPagina, totalPages, page: pageSafe } = useMemo(
    () => paginarCatalogo(equiposFiltrados, page, pageSize),
    [equiposFiltrados, page, pageSize]
  );

  useEffect(() => {
    if (page !== pageSafe) setPage(pageSafe);
  }, [page, pageSafe]);

  const patchFiltro = <K extends keyof FiltrosEquipoColumna>(
    key: K,
    value: FiltrosEquipoColumna[K]
  ) => {
    setFiltrosCol((prev) => ({ ...prev, [key]: value }));
  };

  const hayFiltrosColumna = useMemo(
    () => Object.values(filtrosCol).some((v) => String(v).trim() !== ''),
    [filtrosCol]
  );

  const handleExportarExcel = () => {
    if (equiposFiltrados.length === 0) {
      showMsg('No hay equipos para exportar con los filtros actuales.', 'error');
      return;
    }
    const alcance = torneoId
      ? `Torneo: ${torneoNombre(torneoId)}`
      : sedeId
        ? 'Todos los torneos de la sede'
        : '—';
    const filas = equiposFiltrados.map((eq) => [
      eq.nombre,
      eq.torneoNombre || torneoNombre(eq.torneoId),
      eq.representanteNombre || '',
      eq.representanteTelefono || '',
      eq.representanteEmail || '',
      eq.montoTotalPactado ?? '',
      eq.activo === false ? 'Inactivo' : 'Activo',
      fechaIsoDia(eq.fechaActivacion) || '',
      fechaIsoDia(eq.fechaDesactivacion) || '',
    ]);
    exportarExcel({
      nombreArchivo: `equipos_catalogo_${torneoId || sedeId || 'lista'}`,
      nombreHoja: 'Equipos',
      lineasPrevias: [
        ['Catálogo de equipos'],
        ['Alcance', alcance],
        ['Solo activos', soloActivos ? 'Sí' : 'No'],
        ['Búsqueda', busqueda.trim() || '—'],
        [
          'Fecha activación',
          filtrosCol.fechaActivacionDesde || filtrosCol.fechaActivacionHasta
            ? `${filtrosCol.fechaActivacionDesde || '…'} a ${filtrosCol.fechaActivacionHasta || '…'}`
            : 'Todas',
        ],
        ['Registros exportados', equiposFiltrados.length],
      ],
      encabezados: [
        'Equipo',
        'Torneo',
        'Representante',
        'Teléfono',
        'Email',
        'Monto pactado',
        'Activo',
        'Fecha activación',
        'Fecha desactivación',
      ],
      filas,
    });
    showMsg(`Exportados ${equiposFiltrados.length} equipo(s).`, 'success');
  };

  const handleCrearEquipo = async (e: FormEvent) => {
    e.preventDefault();
    if (!canGestionar || !torneoId) return;
    if (!eqNombre.trim() || !eqRep.trim()) {
      showMsg('Nombre del equipo y representante son obligatorios.', 'error');
      return;
    }
    setSaving(true);
    try {
      await ApiService.createEquipoTorneo(torneoId, {
        nombre: eqNombre.trim(),
        representanteNombre: eqRep.trim(),
        ...(eqTel.trim() ? { representanteTelefono: eqTel.trim() } : {}),
        ...(eqEmail.trim() ? { representanteEmail: eqEmail.trim() } : {}),
        ...(eqMonto && Number(eqMonto) > 0 ? { montoTotalPactado: Number(eqMonto) } : {}),
      });
      setEqNombre('');
      setEqRep('');
      setEqTel('');
      setEqEmail('');
      setEqMonto('');
      showMsg('Equipo registrado en el torneo.', 'success');
      await cargarEquipos();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo registrar el equipo.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const startEditEquipo = (eq: EquipoTorneo) => {
    setEditEquipoId(eq.id);
    setEditNombre(eq.nombre);
    setEditRep(eq.representanteNombre ?? '');
    setEditMonto(eq.montoTotalPactado != null ? String(eq.montoTotalPactado) : '');
  };

  const handleGuardarEquipo = async (eq: EquipoTorneo) => {
    setSaving(true);
    try {
      await ApiService.updateEquipoTorneo(eq.id, {
        nombre: editNombre.trim(),
        representanteNombre: editRep.trim(),
        ...(editMonto && Number(editMonto) >= 0 ? { montoTotalPactado: Number(editMonto) } : {}),
      });
      showMsg('Equipo actualizado.', 'success');
      setEditEquipoId(null);
      await cargarEquipos();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo actualizar el equipo.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEquipoActivo = async (eq: EquipoTorneo) => {
    if (!canGestionar) return;
    const next = eq.activo === false;
    setTogglingActivoId(eq.id);
    try {
      const updated = await ApiService.setEquipoTorneoActivo(eq.id, next);
      setEquipos((prev) => prev.map((x) => (x.id === eq.id ? { ...x, ...updated } : x)));
      if (!next && equipoAbierto === eq.id) setEquipoAbierto(null);
      if (next) {
        showMsg(`${eq.nombre} activado.`, 'success');
      } else {
        offerUndo({
          message: `${eq.nombre} inactivado.`,
          onUndo: async () => {
            const restored = await ApiService.setEquipoTorneoActivo(eq.id, true);
            setEquipos((prev) => prev.map((x) => (x.id === eq.id ? { ...x, ...restored } : x)));
            showMsg(`${eq.nombre} reactivado.`, 'success');
          },
          onError: (err) =>
            showMsg(err instanceof Error ? err.message : 'No se pudo deshacer.', 'error'),
        });
      }
    } catch (err: unknown) {
      showMsg(
        err instanceof Error ? err.message : 'No se pudo cambiar el estado del equipo.',
        'error'
      );
    } finally {
      setTogglingActivoId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="px-1 flex flex-wrap items-end gap-3">
        <div className="min-w-[12rem] flex-1 max-w-md">
          <label className="text-[9px] font-bold text-gray-400 uppercase block mb-1">Torneo</label>
          <select
            value={torneoId}
            onChange={(e) => {
              setTorneoId(e.target.value);
              setEquipoAbierto(null);
              setEditEquipoId(null);
            }}
            className="w-full py-2 px-3 border rounded-lg text-xs font-bold bg-white cursor-pointer"
          >
            <option value="">Todos los equipos de la sede</option>
            {torneos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre}
              </option>
            ))}
          </select>
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer pb-2">
          <input
            type="checkbox"
            checked={soloActivos}
            onChange={(e) => setSoloActivos(e.target.checked)}
            className="rounded border-gray-300 text-betis-green focus:ring-betis-green"
          />
          Solo activos
        </label>
      </div>

      {canGestionar && torneoId && (
        <form
          onSubmit={handleCrearEquipo}
          className="p-4 rounded-xl border border-gray-100 bg-gray-50/50 space-y-3"
        >
          <p className="text-xs font-black uppercase tracking-wide text-gray-700 flex items-center gap-1.5">
            <Trophy className="w-4 h-4" /> Registrar equipo
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Nombre del equipo *
              <input
                required
                value={eqNombre}
                onChange={(e) => setEqNombre(e.target.value)}
                className="w-full mt-1 py-2 px-3 border rounded-lg text-sm font-bold"
                placeholder="Tiburones FC"
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Representante *
              <input
                required
                value={eqRep}
                onChange={(e) => setEqRep(e.target.value)}
                className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
                placeholder="Juan Pérez"
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Teléfono
              <input
                value={eqTel}
                onChange={(e) => setEqTel(e.target.value)}
                className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Email
              <input
                type="email"
                value={eqEmail}
                onChange={(e) => setEqEmail(e.target.value)}
                className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Monto pactado ($)
              <input
                type="number"
                min={0}
                value={eqMonto}
                onChange={(e) => setEqMonto(e.target.value)}
                className="w-full mt-1 py-2 px-3 border rounded-lg text-sm"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Registrar equipo
          </button>
        </form>
      )}

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-black text-gray-500 uppercase tracking-wider">
            {torneoId ? 'Equipos del torneo' : 'Equipos de la sede'} · {equipos.length}
            {equiposFiltrados.length !== equipos.length || busqueda.trim() || hayFiltrosColumna ? (
              <span className="normal-case font-semibold text-gray-400">
                {' '}
                · {equiposFiltrados.length} filtrado
                {equiposFiltrados.length === 1 ? '' : 's'}
              </span>
            ) : null}
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar equipo o representante…"
                className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>
            <label className="flex items-center gap-1.5 text-[10px] font-bold text-gray-500 uppercase">
              Mostrar
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value) as CatalogoPageSize)}
                className="py-1.5 px-2 border border-gray-200 rounded-lg text-xs font-bold bg-white cursor-pointer"
              >
                {CATALOGO_PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            {hayFiltrosColumna ? (
              <button
                type="button"
                onClick={() => setFiltrosCol(EMPTY_FILTROS_EQUIPO)}
                className="text-[10px] font-bold text-gray-500 hover:text-gray-800 cursor-pointer"
              >
                Limpiar filtros
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleExportarExcel}
              disabled={equiposFiltrados.length === 0}
              className="inline-flex items-center gap-1.5 py-2 px-3 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-bold hover:bg-emerald-100 disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Excel
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 p-2 rounded-xl border border-gray-100 bg-gray-50/60">
          <label className="text-[9px] font-bold text-gray-400 uppercase">
            Equipo
            <input
              value={filtrosCol.nombre}
              onChange={(e) => patchFiltro('nombre', e.target.value)}
              className="w-full mt-0.5 py-1.5 px-2 border rounded-lg text-xs font-normal bg-white"
            />
          </label>
          {!torneoId ? (
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Torneo
              <input
                value={filtrosCol.torneo}
                onChange={(e) => patchFiltro('torneo', e.target.value)}
                className="w-full mt-0.5 py-1.5 px-2 border rounded-lg text-xs font-normal bg-white"
              />
            </label>
          ) : null}
          <label className="text-[9px] font-bold text-gray-400 uppercase">
            Representante
            <input
              value={filtrosCol.representante}
              onChange={(e) => patchFiltro('representante', e.target.value)}
              className="w-full mt-0.5 py-1.5 px-2 border rounded-lg text-xs font-normal bg-white"
            />
          </label>
          <label className="text-[9px] font-bold text-gray-400 uppercase">
            Teléfono
            <input
              value={filtrosCol.telefono}
              onChange={(e) => patchFiltro('telefono', e.target.value)}
              className="w-full mt-0.5 py-1.5 px-2 border rounded-lg text-xs font-normal bg-white"
            />
          </label>
          <label className="text-[9px] font-bold text-gray-400 uppercase">
            Email
            <input
              value={filtrosCol.email}
              onChange={(e) => patchFiltro('email', e.target.value)}
              className="w-full mt-0.5 py-1.5 px-2 border rounded-lg text-xs font-normal bg-white"
            />
          </label>
          <label className="text-[9px] font-bold text-gray-400 uppercase">
            Monto
            <input
              value={filtrosCol.monto}
              onChange={(e) => patchFiltro('monto', e.target.value)}
              className="w-full mt-0.5 py-1.5 px-2 border rounded-lg text-xs font-normal bg-white"
            />
          </label>
          <label className="text-[9px] font-bold text-gray-400 uppercase">
            Activo
            <select
              value={filtrosCol.activo}
              onChange={(e) =>
                patchFiltro('activo', e.target.value as FiltrosEquipoColumna['activo'])
              }
              className="w-full mt-0.5 py-1.5 px-2 border rounded-lg text-xs font-normal bg-white"
            >
              <option value="">Todos</option>
              <option value="activo">Activo</option>
              <option value="inactivo">Inactivo</option>
            </select>
          </label>
          <label className="text-[9px] font-bold text-gray-400 uppercase">
            Activación desde
            <input
              type="date"
              value={filtrosCol.fechaActivacionDesde}
              onChange={(e) => patchFiltro('fechaActivacionDesde', e.target.value)}
              className="w-full mt-0.5 py-1.5 px-2 border rounded-lg text-xs font-normal bg-white"
            />
          </label>
          <label className="text-[9px] font-bold text-gray-400 uppercase">
            Activación hasta
            <input
              type="date"
              value={filtrosCol.fechaActivacionHasta}
              onChange={(e) => patchFiltro('fechaActivacionHasta', e.target.value)}
              className="w-full mt-0.5 py-1.5 px-2 border rounded-lg text-xs font-normal bg-white"
            />
          </label>
        </div>

        {loading ? (
          <p className="text-sm text-gray-400 flex items-center gap-2 py-8 justify-center">
            <Loader2 className="w-4 h-4 animate-spin" /> Cargando…
          </p>
        ) : torneos.length === 0 ? (
          <p className="text-xs text-gray-400 italic py-6 text-center">
            No hay torneos en esta sede.
          </p>
        ) : equipos.length === 0 ? (
          <p className="text-xs text-gray-400 italic py-6 text-center">
            {soloActivos
              ? 'No hay equipos activos con el alcance seleccionado.'
              : 'No hay equipos con el alcance seleccionado.'}
          </p>
        ) : equiposFiltrados.length === 0 ? (
          <p className="text-xs text-gray-400 italic py-6 text-center">
            Sin coincidencias para los filtros aplicados.
          </p>
        ) : (
          <>
            <div className="space-y-2">
              {equiposPagina.map((eq) => {
                const isActivo = eq.activo !== false;
                const toggling = togglingActivoId === eq.id;
                return (
                  <div
                    key={eq.id}
                    className={`border border-gray-100 rounded-xl overflow-hidden ${
                      isActivo ? '' : 'opacity-70'
                    }`}
                  >
                    <div
                      className={`flex items-center gap-2 p-3 ${isActivo ? 'bg-white' : 'bg-gray-50'}`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setEquipoAbierto((prev) => (prev === eq.id ? null : eq.id))
                        }
                        className="p-1 text-gray-400 hover:text-gray-700 cursor-pointer"
                        title="Gestionar integrantes"
                        disabled={!isActivo}
                      >
                        {equipoAbierto === eq.id ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </button>

                      {editEquipoId === eq.id ? (
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            value={editNombre}
                            onChange={(e) => setEditNombre(e.target.value)}
                            className="py-1.5 px-2 border rounded-lg text-xs font-bold"
                            placeholder="Nombre"
                          />
                          <input
                            value={editRep}
                            onChange={(e) => setEditRep(e.target.value)}
                            className="py-1.5 px-2 border rounded-lg text-xs"
                            placeholder="Representante"
                          />
                          <input
                            type="number"
                            min={0}
                            value={editMonto}
                            onChange={(e) => setEditMonto(e.target.value)}
                            className="py-1.5 px-2 border rounded-lg text-xs"
                            placeholder="Monto"
                          />
                        </div>
                      ) : (
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-gray-800 truncate">
                            {eq.nombre}
                            {eq.representanteNombre ? (
                              <span className="font-semibold text-gray-500">
                                {' '}
                                · {eq.representanteNombre}
                              </span>
                            ) : null}
                          </p>
                          <p className="text-[10px] text-gray-500 truncate">
                            {!torneoId ? `${eq.torneoNombre || 'Torneo'} · ` : ''}
                            Rep.: {eq.representanteNombre || '—'}
                            {eq.montoTotalPactado != null ? ` · $${eq.montoTotalPactado}` : ''}
                            {fechaIsoDia(eq.fechaActivacion)
                              ? ` · Act.: ${fechaIsoDia(eq.fechaActivacion)}`
                              : ''}
                          </p>
                          <p
                            className={`text-[10px] font-semibold mt-0.5 ${
                              isActivo ? 'text-emerald-800' : 'text-gray-500'
                            }`}
                          >
                            {leyendaActivoEstado(
                              isActivo,
                              eq.fechaActivacion,
                              eq.fechaDesactivacion
                            )}
                          </p>
                          {!isActivo && eq.bajaRegistro ? (
                            <p className="text-[10px] text-gray-500">
                              {leyendaResponsableBaja(eq.bajaRegistro)}
                            </p>
                          ) : null}
                        </div>
                      )}

                      {canGestionar && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isActivo}
                            disabled={toggling || saving}
                            onClick={() => void handleToggleEquipoActivo(eq)}
                            title={isActivo ? 'Inactivar equipo' : 'Activar equipo'}
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                              isActivo ? 'bg-betis-green' : 'bg-gray-300'
                            }`}
                          >
                            {toggling ? (
                              <Loader2 className="absolute inset-0 m-auto w-3 h-3 animate-spin text-white" />
                            ) : (
                              <span
                                className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                                  isActivo ? 'translate-x-4' : 'translate-x-0.5'
                                }`}
                              />
                            )}
                          </button>
                          {editEquipoId === eq.id ? (
                            <>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleGuardarEquipo(eq)}
                                className="p-1.5 rounded-lg hover:bg-emerald-50 text-emerald-700 cursor-pointer"
                                title="Guardar"
                              >
                                <Save className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditEquipoId(null)}
                                className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 cursor-pointer"
                                title="Cancelar"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => startEditEquipo(eq)}
                                disabled={!isActivo}
                                className="p-1.5 rounded-lg hover:bg-indigo-50 text-indigo-700 cursor-pointer disabled:opacity-40"
                                title="Editar equipo"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    {equipoAbierto === eq.id && isActivo && (
                      <EquipoMiembros
                        equipoId={eq.id}
                        sedeId={sedeId}
                        canGestionar={canGestionar}
                        showMsg={showMsg}
                      />
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-[11px] text-gray-500">
                Mostrando {(pageSafe - 1) * pageSize + 1}–
                {Math.min(pageSafe * pageSize, equiposFiltrados.length)} de{' '}
                {equiposFiltrados.length}
              </p>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={pageSafe <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg border border-gray-200 text-gray-600 disabled:opacity-40 cursor-pointer hover:bg-gray-50"
                  title="Anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-[11px] font-bold text-gray-600 px-2">
                  {pageSafe} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={pageSafe >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded-lg border border-gray-200 text-gray-600 disabled:opacity-40 cursor-pointer hover:bg-gray-50"
                  title="Siguiente"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

interface EquipoMiembrosProps {
  equipoId: string;
  sedeId: string;
  canGestionar: boolean;
  showMsg: (text: string, type: 'success' | 'error') => void;
}

function EquipoMiembros({ equipoId, sedeId, canGestionar, showMsg }: EquipoMiembrosProps) {
  const [detalle, setDetalle] = useState<EquipoTorneoDetalle | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  // Jugadores mayores
  const [mayores, setMayores] = useState<JugadorMayor[]>([]);
  const [modoMayor, setModoMayor] = useState<'existente' | 'nuevo'>('existente');
  const [mayorSel, setMayorSel] = useState('');
  const [mayorNombre, setMayorNombre] = useState('');
  const [mayorApellido, setMayorApellido] = useState('');
  const [mayorTel, setMayorTel] = useState('');
  const [mayorCamiseta, setMayorCamiseta] = useState('');

  // Alumnos de academia
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [grupoSel, setGrupoSel] = useState('');
  const [alumnos, setAlumnos] = useState<Jugador[]>([]);
  const [alumnoSel, setAlumnoSel] = useState('');
  const [alumnoCamiseta, setAlumnoCamiseta] = useState('');

  const cargarDetalle = useCallback(async () => {
    setLoading(true);
    try {
      const d = await ApiService.getEquipoTorneo(equipoId);
      setDetalle(d);
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo cargar el equipo.', 'error');
    } finally {
      setLoading(false);
    }
  }, [equipoId, showMsg]);

  useEffect(() => {
    void cargarDetalle();
  }, [cargarDetalle]);

  useEffect(() => {
    if (!canGestionar) return;
    ApiService.getJugadoresMayores().then(setMayores).catch(() => setMayores([]));
    ApiService.getGrupos(sedeId || undefined, { soloActivos: true })
      .then((gs) => {
        const activos = filterGruposActivos(gs);
        setGrupos(activos);
        if (activos[0]) setGrupoSel((prev) => prev || activos[0].id);
      })
      .catch(() => setGrupos([]));
  }, [canGestionar, sedeId]);

  useEffect(() => {
    if (!grupoSel) {
      setAlumnos([]);
      return;
    }
    ApiService.getJugadores(grupoSel)
      .then((list) => {
        setAlumnos(list);
        setAlumnoSel(list[0]?.id ?? '');
      })
      .catch(() => setAlumnos([]));
  }, [grupoSel]);

  const yaEnEquipoAlumnos = new Set((detalle?.alumnos ?? []).map((a) => a.alumnoId));

  const handleAgregarMayor = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const camiseta = mayorCamiseta ? Number(mayorCamiseta) : undefined;
      if (modoMayor === 'existente') {
        if (!mayorSel) {
          showMsg('Selecciona un jugador mayor.', 'error');
          setBusy(false);
          return;
        }
        await ApiService.asignarJugadorEquipo(equipoId, {
          jugadorMayorId: mayorSel,
          ...(camiseta ? { numeroCamiseta: camiseta } : {}),
        });
      } else {
        if (!mayorNombre.trim() || !mayorApellido.trim()) {
          showMsg('Nombre y apellido del jugador son obligatorios.', 'error');
          setBusy(false);
          return;
        }
        await ApiService.asignarJugadorEquipo(equipoId, {
          nombre: mayorNombre.trim(),
          apellido: mayorApellido.trim(),
          ...(mayorTel.trim() ? { telefono: mayorTel.trim() } : {}),
          ...(camiseta ? { numeroCamiseta: camiseta } : {}),
        });
      }
      setMayorSel('');
      setMayorNombre('');
      setMayorApellido('');
      setMayorTel('');
      setMayorCamiseta('');
      showMsg('Jugador agregado al equipo.', 'success');
      await cargarDetalle();
      ApiService.getJugadoresMayores().then(setMayores).catch(() => undefined);
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo agregar el jugador.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleQuitarMayor = async (jugadorMayorId: string) => {
    setBusy(true);
    try {
      await ApiService.quitarJugadorEquipo(equipoId, jugadorMayorId);
      showMsg('Jugador removido del equipo.', 'success');
      await cargarDetalle();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo quitar el jugador.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAgregarAlumno = async (e: FormEvent) => {
    e.preventDefault();
    if (!alumnoSel) {
      showMsg('Selecciona un alumno de academia.', 'error');
      return;
    }
    setBusy(true);
    try {
      await ApiService.asignarAlumnoEquipo(equipoId, {
        alumnoId: alumnoSel,
        ...(alumnoCamiseta ? { numeroCamiseta: Number(alumnoCamiseta) } : {}),
      });
      setAlumnoCamiseta('');
      showMsg('Alumno agregado al equipo.', 'success');
      await cargarDetalle();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo agregar el alumno.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleQuitarAlumno = async (alumnoId: string) => {
    setBusy(true);
    try {
      await ApiService.quitarAlumnoEquipo(equipoId, alumnoId);
      showMsg('Alumno removido del equipo.', 'success');
      await cargarDetalle();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo quitar el alumno.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-t border-gray-100 bg-gray-50/60 p-4 space-y-5">
      {loading ? (
        <p className="text-xs text-gray-400 flex items-center gap-2 py-4 justify-center">
          <Loader2 className="w-4 h-4 animate-spin" /> Cargando integrantes…
        </p>
      ) : (
        <>
          {/* Jugadores mayores */}
          <div className="space-y-2">
            <p className="text-[11px] font-black uppercase tracking-wider text-gray-600 flex items-center gap-1.5">
              <UserCog className="w-3.5 h-3.5" /> Jugadores mayores · {detalle?.jugadoresMayores.length ?? 0}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(detalle?.jugadoresMayores ?? []).map((m) => (
                <span
                  key={m.jugadorMayorId}
                  className="inline-flex items-center gap-1.5 bg-white border border-gray-200 rounded-full pl-3 pr-1.5 py-1 text-xs"
                >
                  {m.numeroCamiseta != null && (
                    <span className="font-mono text-[10px] text-gray-400">#{m.numeroCamiseta}</span>
                  )}
                  <span className="font-semibold text-gray-700">{m.nombreCompleto}</span>
                  {canGestionar && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleQuitarMayor(m.jugadorMayorId)}
                      className="p-0.5 rounded-full hover:bg-rose-50 text-rose-600 cursor-pointer"
                      title="Quitar"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
              {(detalle?.jugadoresMayores.length ?? 0) === 0 && (
                <span className="text-[11px] text-gray-400 italic">Sin jugadores mayores.</span>
              )}
            </div>

            {canGestionar && (
              <form
                onSubmit={handleAgregarMayor}
                className="mt-2 p-3 rounded-lg border border-gray-200 bg-white space-y-2"
              >
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setModoMayor('existente')}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                      modoMayor === 'existente' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    Existente
                  </button>
                  <button
                    type="button"
                    onClick={() => setModoMayor('nuevo')}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                      modoMayor === 'nuevo' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    Nuevo
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                  {modoMayor === 'existente' ? (
                    <label className="text-[9px] font-bold text-gray-400 uppercase sm:col-span-3">
                      Jugador mayor
                      <select
                        value={mayorSel}
                        onChange={(e) => setMayorSel(e.target.value)}
                        className="w-full mt-1 py-2 px-3 border rounded-lg text-xs bg-white"
                      >
                        <option value="">Selecciona…</option>
                        {mayores.map((j) => (
                          <option key={j.id} value={j.id}>
                            {j.nombreCompleto}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <>
                      <label className="text-[9px] font-bold text-gray-400 uppercase">
                        Nombre
                        <input
                          value={mayorNombre}
                          onChange={(e) => setMayorNombre(e.target.value)}
                          className="w-full mt-1 py-2 px-3 border rounded-lg text-xs"
                        />
                      </label>
                      <label className="text-[9px] font-bold text-gray-400 uppercase">
                        Apellido
                        <input
                          value={mayorApellido}
                          onChange={(e) => setMayorApellido(e.target.value)}
                          className="w-full mt-1 py-2 px-3 border rounded-lg text-xs"
                        />
                      </label>
                      <label className="text-[9px] font-bold text-gray-400 uppercase">
                        Teléfono
                        <input
                          value={mayorTel}
                          onChange={(e) => setMayorTel(e.target.value)}
                          className="w-full mt-1 py-2 px-3 border rounded-lg text-xs"
                        />
                      </label>
                    </>
                  )}
                  <label className="text-[9px] font-bold text-gray-400 uppercase">
                    Camiseta
                    <input
                      type="number"
                      min={1}
                      value={mayorCamiseta}
                      onChange={(e) => setMayorCamiseta(e.target.value)}
                      className="w-full mt-1 py-2 px-3 border rounded-lg text-xs"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="py-1.5 px-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Agregar jugador mayor
                </button>
              </form>
            )}
          </div>

          {/* Alumnos de academia */}
          <div className="space-y-2">
            <p className="text-[11px] font-black uppercase tracking-wider text-gray-600 flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5" /> Alumnos de academia · {detalle?.alumnos.length ?? 0}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(detalle?.alumnos ?? []).map((a) => {
                const foto = resolveMediaUrl(a.fotoUrl);
                return (
                  <span
                    key={a.alumnoId}
                    className="inline-flex items-center gap-1.5 bg-white border border-gray-200 rounded-full pl-1.5 pr-1.5 py-1 text-xs"
                  >
                    {foto ? (
                      <img src={foto} alt={a.nombreCompleto} className="w-5 h-5 rounded-full object-cover" />
                    ) : (
                      <span className="w-5 h-5 rounded-full bg-gray-100 flex items-center justify-center">
                        <GraduationCap className="w-3 h-3 text-gray-400" />
                      </span>
                    )}
                    {a.numeroCamiseta != null && (
                      <span className="font-mono text-[10px] text-gray-400">#{a.numeroCamiseta}</span>
                    )}
                    <span className="font-semibold text-gray-700">{a.nombreCompleto}</span>
                    {canGestionar && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleQuitarAlumno(a.alumnoId)}
                        className="p-0.5 rounded-full hover:bg-rose-50 text-rose-600 cursor-pointer"
                        title="Quitar"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                );
              })}
              {(detalle?.alumnos.length ?? 0) === 0 && (
                <span className="text-[11px] text-gray-400 italic">Sin alumnos de academia.</span>
              )}
            </div>

            {canGestionar && (
              <form
                onSubmit={handleAgregarAlumno}
                className="mt-2 p-3 rounded-lg border border-gray-200 bg-white grid grid-cols-1 sm:grid-cols-4 gap-2 items-end"
              >
                <label className="text-[9px] font-bold text-gray-400 uppercase">
                  Grupo
                  <select
                    value={grupoSel}
                    onChange={(e) => setGrupoSel(e.target.value)}
                    className="w-full mt-1 py-2 px-3 border rounded-lg text-xs bg-white"
                  >
                    {grupos.length === 0 && <option value="">Sin grupos</option>}
                    {grupos.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.nombre}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-[9px] font-bold text-gray-400 uppercase sm:col-span-2">
                  Alumno
                  <select
                    value={alumnoSel}
                    onChange={(e) => setAlumnoSel(e.target.value)}
                    className="w-full mt-1 py-2 px-3 border rounded-lg text-xs bg-white"
                  >
                    {alumnos.length === 0 && <option value="">Sin alumnos</option>}
                    {alumnos.map((a) => (
                      <option key={a.id} value={a.id} disabled={yaEnEquipoAlumnos.has(a.id)}>
                        {a.nombre}
                        {yaEnEquipoAlumnos.has(a.id) ? ' (ya en equipo)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex gap-2 items-end">
                  <label className="text-[9px] font-bold text-gray-400 uppercase flex-1">
                    Camiseta
                    <input
                      type="number"
                      min={1}
                      value={alumnoCamiseta}
                      onChange={(e) => setAlumnoCamiseta(e.target.value)}
                      className="w-full mt-1 py-2 px-3 border rounded-lg text-xs"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={busy || !alumnoSel}
                    className="py-2 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Agregar
                  </button>
                </div>
              </form>
            )}
          </div>
        </>
      )}
    </div>
  );
}
