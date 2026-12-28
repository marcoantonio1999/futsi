/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Sugiere fichas duplicadas/parecidas; el usuario corrobora cuáles son el mismo
 * jugador y migra hacia la ficha que elija conservar (con clave).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiService } from '../../api';
import type {
  AlumnoFusionResumen,
  GrupoDuplicadosSugerido,
  PreviewFusionAlumno,
} from '../../api/alumnosFusionMappers';
import { Check, GitMerge, Loader2, X, KeyRound, AlertTriangle } from 'lucide-react';

interface FusionDuplicadosModalProps {
  open: boolean;
  sedeId?: string;
  onClose: () => void;
  onMigrado: () => void;
  showMsg: (text: string, type: 'success' | 'error') => void;
}

function fmtFecha(iso: string): string {
  try {
    return new Date(iso).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

function fichasDelGrupo(g: GrupoDuplicadosSugerido): AlumnoFusionResumen[] {
  return [g.mantener, ...g.duplicados];
}

function claveGrupo(g: GrupoDuplicadosSugerido): string {
  return `${g.sedeId}-${g.mantener.id}`;
}

function FichaCard({
  title,
  a,
  highlight,
}: {
  title: string;
  a: AlumnoFusionResumen;
  highlight?: 'keep' | 'dup';
}) {
  return (
    <div
      className={`rounded-xl border px-3 py-2.5 text-xs space-y-1 ${
        highlight === 'keep'
          ? 'border-emerald-200 bg-emerald-50'
          : highlight === 'dup'
            ? 'border-amber-200 bg-amber-50'
            : 'border-slate-200 bg-white'
      }`}
    >
      <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">{title}</p>
      <p className="font-bold text-slate-900">{a.nombreCompleto}</p>
      <p className="text-slate-600">
        {a.sedeNombre} · {a.grupoNombre}
        {a.grupoActivo === false ? ' (grupo inactivo)' : ''}
      </p>
      <p className="text-slate-500">
        Alta: {fmtFecha(a.createdAt)} · Cliente {a.numeroCliente} · Usuario {a.numeroUsuario}
        {a.activo ? '' : ' · Baja'}
      </p>
      <p className="text-slate-500">
        Pagos {a.conteos.pagos} · Movs {a.conteos.movimientos} · Notas {a.conteos.notasPago} ·
        Asist. {a.conteos.asistencias}
      </p>
    </div>
  );
}

type SeleccionGrupo = {
  /** IDs marcados como “es el mismo jugador”. */
  mismosIds: Set<string>;
  /** Ficha a conservar (debe estar en mismosIds). */
  conservarId: string | null;
};

export default function FusionDuplicadosModal({
  open,
  sedeId,
  onClose,
  onMigrado,
  showMsg,
}: FusionDuplicadosModalProps) {
  const [loading, setLoading] = useState(false);
  const [grupos, setGrupos] = useState<GrupoDuplicadosSugerido[]>([]);
  const [seleccion, setSeleccion] = useState<Record<string, SeleccionGrupo>>({});
  const [descartados, setDescartados] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<PreviewFusionAlumno | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [clave, setClave] = useState('');
  const [migrating, setMigrating] = useState(false);
  /** Cola de migraciones tras corroborar varios duplicados. */
  const [colaMigracion, setColaMigracion] = useState<
    Array<{ mantenerId: string; duplicadoId: string }>
  >([]);

  const cargar = useCallback(async () => {
    setLoading(true);
    setPreview(null);
    setColaMigracion([]);
    setClave('');
    setDescartados(new Set());
    try {
      const data = await ApiService.listarAlumnosDuplicados(sedeId || undefined);
      setGrupos(data.grupos);
      const init: Record<string, SeleccionGrupo> = {};
      for (const g of data.grupos) {
        // Empieza sin marcar: el usuario debe corroborar.
        init[claveGrupo(g)] = { mismosIds: new Set(), conservarId: null };
      }
      setSeleccion(init);
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudieron cargar duplicados.', 'error');
      setGrupos([]);
      setSeleccion({});
    } finally {
      setLoading(false);
    }
  }, [sedeId, showMsg]);

  useEffect(() => {
    if (open) void cargar();
  }, [open, cargar]);

  const gruposVisibles = useMemo(
    () => grupos.filter((g) => !descartados.has(claveGrupo(g))),
    [grupos, descartados]
  );

  const toggleMismo = (gKey: string, alumnoId: string, fichas: AlumnoFusionResumen[]) => {
    setSeleccion((prev) => {
      const cur = prev[gKey] ?? { mismosIds: new Set<string>(), conservarId: null };
      const next = new Set(cur.mismosIds);
      if (next.has(alumnoId)) next.delete(alumnoId);
      else next.add(alumnoId);

      let conservarId = cur.conservarId;
      if (conservarId && !next.has(conservarId)) conservarId = null;
      if (!conservarId && next.size > 0) {
        // Por defecto conservar la más antigua entre las marcadas.
        const marcadas = fichas
          .filter((f) => next.has(f.id))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        conservarId = marcadas[0]?.id ?? null;
      }
      return { ...prev, [gKey]: { mismosIds: next, conservarId } };
    });
    setPreview(null);
    setColaMigracion([]);
  };

  const setConservar = (gKey: string, alumnoId: string) => {
    setSeleccion((prev) => {
      const cur = prev[gKey] ?? { mismosIds: new Set<string>(), conservarId: null };
      const mismosIds = new Set(cur.mismosIds);
      mismosIds.add(alumnoId);
      return { ...prev, [gKey]: { mismosIds, conservarId: alumnoId } };
    });
    setPreview(null);
    setColaMigracion([]);
  };

  const marcarTodos = (gKey: string, fichas: AlumnoFusionResumen[]) => {
    const ids = new Set(fichas.map((f) => f.id));
    const masAntigua = [...fichas].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    setSeleccion((prev) => ({
      ...prev,
      [gKey]: { mismosIds: ids, conservarId: masAntigua?.id ?? null },
    }));
    setPreview(null);
    setColaMigracion([]);
  };

  const limpiarSeleccion = (gKey: string) => {
    setSeleccion((prev) => ({
      ...prev,
      [gKey]: { mismosIds: new Set(), conservarId: null },
    }));
    setPreview(null);
    setColaMigracion([]);
  };

  const descartarGrupo = (gKey: string) => {
    setDescartados((prev) => new Set(prev).add(gKey));
    setPreview(null);
    setColaMigracion([]);
  };

  const abrirPreviewCola = async (
    pares: Array<{ mantenerId: string; duplicadoId: string }>
  ) => {
    if (pares.length === 0) return;
    setColaMigracion(pares);
    setPreviewLoading(true);
    setClave('');
    try {
      const primero = pares[0]!;
      const data = await ApiService.previewFusionAlumnos(
        primero.mantenerId,
        primero.duplicadoId
      );
      setPreview(data);
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo previsualizar.', 'error');
      setColaMigracion([]);
      setPreview(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const corroborarGrupo = (g: GrupoDuplicadosSugerido) => {
    const gKey = claveGrupo(g);
    const sel = seleccion[gKey];
    if (!sel || sel.mismosIds.size < 2) {
      showMsg('Marca al menos 2 fichas que sean el mismo jugador.', 'error');
      return;
    }
    if (!sel.conservarId || !sel.mismosIds.has(sel.conservarId)) {
      showMsg('Elige cuál ficha conservar.', 'error');
      return;
    }
    const duplicados = [...sel.mismosIds].filter((id) => id !== sel.conservarId);
    void abrirPreviewCola(
      duplicados.map((duplicadoId) => ({
        mantenerId: sel.conservarId!,
        duplicadoId,
      }))
    );
  };

  const confirmar = async () => {
    if (!preview || colaMigracion.length === 0) return;
    if (clave.trim().length < 8) {
      showMsg('Ingresa la clave de autorización (mín. 8 caracteres).', 'error');
      return;
    }
    setMigrating(true);
    try {
      const actual = colaMigracion[0]!;
      const res = await ApiService.migrarFusionAlumnos({
        alumnoIdA: actual.mantenerId,
        alumnoIdB: actual.duplicadoId,
        claveAutorizacion: clave.trim(),
      });
      const resto = colaMigracion.slice(1);
      if (resto.length === 0) {
        showMsg(res.mensaje, 'success');
        setPreview(null);
        setColaMigracion([]);
        setClave('');
        onMigrado();
        await cargar();
      } else {
        showMsg(
          `${res.mensaje} Quedan ${resto.length} ficha(s) por migrar en esta corroboración.`,
          'success'
        );
        setColaMigracion(resto);
        setClave('');
        const siguiente = resto[0]!;
        const data = await ApiService.previewFusionAlumnos(
          siguiente.mantenerId,
          siguiente.duplicadoId
        );
        setPreview(data);
        onMigrado();
      }
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo migrar.', 'error');
    } finally {
      setMigrating(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="w-full max-w-3xl max-h-[90vh] overflow-hidden rounded-2xl bg-white shadow-xl flex flex-col">
        <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
              <GitMerge className="w-5 h-5 text-indigo-700" />
              Corroborar duplicados
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Revisa cada sugerencia, marca solo las fichas que sean el mismo jugador, elige cuál
              conservar y confirma. Las que no apliquen déjalas sin marcar o descarta el grupo.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-slate-100 cursor-pointer"
            title="Cerrar"
          >
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" /> Buscando duplicados…
            </div>
          ) : gruposVisibles.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              No hay fichas iguales o parecidas sugeridas{sedeId ? ' en esta sede' : ''}.
            </p>
          ) : (
            gruposVisibles.map((g) => {
              const gKey = claveGrupo(g);
              const fichas = fichasDelGrupo(g);
              const sel = seleccion[gKey] ?? {
                mismosIds: new Set<string>(),
                conservarId: null,
              };
              const marcados = sel.mismosIds.size;

              return (
                <div
                  key={gKey}
                  className="rounded-xl border border-slate-200 p-3 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-black text-slate-900">{g.nombreCompleto}</p>
                        {g.tipoCoincidencia ? (
                          <span
                            className={`text-[9px] font-black uppercase tracking-wide px-1.5 py-0.5 rounded ${
                              g.tipoCoincidencia === 'exacto'
                                ? 'bg-slate-200 text-slate-800'
                                : g.tipoCoincidencia === 'contenido'
                                  ? 'bg-sky-100 text-sky-900'
                                  : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {g.motivo || g.tipoCoincidencia}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[11px] text-slate-500">{g.sedeNombre}</p>
                      <p className="text-[11px] text-indigo-700 mt-1">{g.sugerencia}</p>
                      <p className="text-[10px] text-slate-500 mt-1">
                        Marcadas como mismo jugador: {marcados} de {fichas.length}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => marcarTodos(gKey, fichas)}
                        className="px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                      >
                        Marcar todas
                      </button>
                      <button
                        type="button"
                        onClick={() => limpiarSeleccion(gKey)}
                        className="px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                      >
                        Limpiar
                      </button>
                      <button
                        type="button"
                        onClick={() => descartarGrupo(gKey)}
                        className="px-2 py-1 rounded-lg text-[10px] font-bold bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        No son el mismo
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {fichas.map((f) => {
                      const marcado = sel.mismosIds.has(f.id);
                      const esConservar = sel.conservarId === f.id;
                      return (
                        <div
                          key={f.id}
                          className={`rounded-xl border px-3 py-2.5 flex flex-col sm:flex-row sm:items-start gap-2 ${
                            esConservar
                              ? 'border-emerald-300 bg-emerald-50/80'
                              : marcado
                                ? 'border-amber-200 bg-amber-50/50'
                                : 'border-slate-200 bg-white'
                          }`}
                        >
                          <label className="flex items-start gap-2 cursor-pointer min-w-0 flex-1">
                            <input
                              type="checkbox"
                              checked={marcado}
                              onChange={() => toggleMismo(gKey, f.id, fichas)}
                              className="mt-1 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            <span className="min-w-0 text-xs space-y-0.5">
                              <span className="block font-bold text-slate-900">
                                {f.nombreCompleto}
                              </span>
                              <span className="block text-slate-600">
                                {f.grupoNombre}
                                {f.grupoActivo === false ? ' (inactivo)' : ''} · Alta{' '}
                                {fmtFecha(f.createdAt)}
                                {f.activo ? '' : ' · Baja'}
                              </span>
                              <span className="block text-slate-500">
                                Cliente {f.numeroCliente} · Usuario {f.numeroUsuario} · Pagos{' '}
                                {f.conteos.pagos} · Movs {f.conteos.movimientos} · Asist.{' '}
                                {f.conteos.asistencias}
                              </span>
                            </span>
                          </label>
                          <button
                            type="button"
                            disabled={!marcado && sel.mismosIds.size === 0}
                            onClick={() => setConservar(gKey, f.id)}
                            className={`shrink-0 self-start px-2.5 py-1.5 rounded-lg text-[10px] font-bold cursor-pointer disabled:opacity-40 ${
                              esConservar
                                ? 'bg-emerald-700 text-white'
                                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {esConservar ? (
                              <span className="inline-flex items-center gap-1">
                                <Check className="w-3 h-3" /> Conservar
                              </span>
                            ) : (
                              'Conservar esta'
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={previewLoading || marcados < 2 || !sel.conservarId}
                    onClick={() => corroborarGrupo(g)}
                    className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2"
                  >
                    {previewLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Preparando…
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Corroborar selección y previsualizar
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}

          {preview ? (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-3">
              <div className="flex items-start gap-2 text-indigo-950">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="font-black">
                    Confirmar migración
                    {colaMigracion.length > 1
                      ? ` (1 de ${colaMigracion.length} en esta corroboración)`
                      : ''}
                  </p>
                  <p>{preview.migracion.regla}</p>
                  {preview.migracion.notaGrupo ? (
                    <p
                      className={
                        preview.migracion.migrarGrupo
                          ? 'font-semibold text-amber-900'
                          : 'opacity-80'
                      }
                    >
                      {preview.migracion.notaGrupo}
                    </p>
                  ) : null}
                  <p className="opacity-80">{preview.migracion.despues}</p>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-2">
                <FichaCard title="Destino (conservar)" a={preview.mantener} highlight="keep" />
                <FichaCard title="Origen (se da de baja)" a={preview.duplicado} highlight="dup" />
              </div>
              <ul className="text-[11px] text-slate-700 grid grid-cols-2 gap-x-3 gap-y-0.5">
                {Object.entries(preview.migracion.registrosAMover).map(([k, v]) =>
                  v > 0 ? (
                    <li key={k}>
                      {k}: <strong>{v}</strong>
                    </li>
                  ) : null
                )}
              </ul>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500">
                Clave de autorización
                <div className="mt-1 flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    value={clave}
                    onChange={(e) => setClave(e.target.value)}
                    disabled={migrating}
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono"
                    placeholder="Clave personal admin/coord"
                  />
                  <button
                    type="button"
                    disabled={migrating}
                    onClick={() => void confirmar()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {migrating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <KeyRound className="w-3.5 h-3.5" />
                    )}
                    Migrar y dar de baja
                  </button>
                </div>
              </label>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
