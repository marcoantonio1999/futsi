/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Gerencia → Lista de revisión (double check de asistencia)
 * GET/POST /asistencia/chequeo, GET /asistencia/chequeo/resumen-mensual
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { User, Sede, Grupo } from '../types';
import { ApiService } from '../api';
import {
  ComparacionAsistenciaResponse,
  ChequeoAsistenciaConsulta,
  ChequeoJugadorFila,
  ComentarioChequeo,
  buildFilasChequeoDesdeConsulta,
  labelEstadoChequeo,
  ResumenChequeoMensualItem,
  revisionMapFromFilas,
  buildComparacionFromFilas,
} from '../api/chequeoAsistenciaMappers';
import {
  isSedeLocked,
  resolveInitialSedeId,
} from '../utils/roles';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import { canGestionarListaRevision } from '../utils/permisos';
import type { EstadoBinario } from '../utils/asistenciaHistorial';
import { motion, AnimatePresence } from 'motion/react';
import {
  MapPin,
  Calendar,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Save,
  ListChecks,
  ClipboardList,
  ShieldCheck,
  X,
  UserRound,
  MessageSquarePlus,
  Send,
} from 'lucide-react';
import AlumnoAvatar from './AlumnoAvatar';

interface ListaRevisionPageProps {
  user: User;
}

function mesActualIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function hoyIso(): string {
  const today = new Date();
  const tzoffset = today.getTimezoneOffset() * 60000;
  return new Date(today.getTime() - tzoffset).toISOString().slice(0, 10);
}

function EstadoBadge({
  estado,
  variant,
}: {
  estado: 'presente' | 'falta' | null | undefined;
  variant: 'pase' | 'revision';
}) {
  if (estado == null) {
    return (
      <span className="text-[10px] font-bold text-gray-400 uppercase">—</span>
    );
  }
  const presente = estado === 'presente';
  const base =
    variant === 'pase'
      ? presente
        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
        : 'bg-gray-100 text-gray-600 border-gray-200'
      : presente
        ? 'bg-violet-100 text-violet-900 border-violet-200'
        : 'bg-rose-100 text-rose-800 border-rose-200';
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-black border ${base}`}>
      {presente ? 'P' : 'F'}
    </span>
  );
}

export default function ListaRevisionPage({ user }: ListaRevisionPageProps) {
  const sedeLocked = isSedeLocked(user);

  const [sedes, setSedes] = useState<Sede[]>([]);
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [selectedSedeId, setSelectedSedeId] = useState('');
  const [selectedGrupoId, setSelectedGrupoId] = useState('');
  const [fecha, setFecha] = useState(hoyIso);
  const [mesResumen, setMesResumen] = useState(mesActualIso);

  const [consulta, setConsulta] = useState<ChequeoAsistenciaConsulta | null>(null);
  const [revisionMap, setRevisionMap] = useState<Record<string, EstadoBinario>>({});
  const [chequeoExistente, setChequeoExistente] = useState(false);
  const [muestraIds, setMuestraIds] = useState<Set<string>>(new Set());

  const [resumen, setResumen] = useState<{
    totalChequeos: number;
    items: ResumenChequeoMensualItem[];
  }>({ totalChequeos: 0, items: [] });

  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [loadingConsulta, setLoadingConsulta] = useState(false);
  const [loadingResumen, setLoadingResumen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [comparacionGuardada, setComparacionGuardada] =
    useState<ComparacionAsistenciaResponse | null>(null);
  const [comentarios, setComentarios] = useState<ComentarioChequeo[]>([]);
  const [nuevoComentario, setNuevoComentario] = useState('');
  const [guardandoComentario, setGuardandoComentario] = useState(false);
  const [actionMessage, setActionMessage] = useState<{
    text: string;
    type: 'success' | 'error' | 'info';
  } | null>(null);

  const sedesVisibles = useMemo(() => sedes, [sedes]);
  const grupoActivo = useMemo(
    () => grupos.find((g) => g.id === selectedGrupoId),
    [grupos, selectedGrupoId]
  );
  const sedeActiva = useMemo(
    () => sedesVisibles.find((s) => s.id === selectedSedeId),
    [sedesVisibles, selectedSedeId]
  );

  const showMsg = useCallback((text: string, type: 'success' | 'error' | 'info') => {
    setActionMessage({ text, type });
    setTimeout(() => setActionMessage(null), 6000);
  }, []);

  useEffect(() => {
    const load = async () => {
      setLoadingCatalog(true);
      try {
        const listSedes = await cargarSedesOperativas(user);
        setSedes(listSedes);
        setSelectedSedeId(resolveInitialSedeId(user, listSedes));
      } catch {
        showMsg('Error cargando sedes.', 'error');
      } finally {
        setLoadingCatalog(false);
      }
    };
    void load();
  }, [user, showMsg]);

  useEffect(() => {
    if (!selectedSedeId) return;
    const load = async () => {
      try {
        const listGrupos = await ApiService.getGrupos(selectedSedeId);
        setGrupos(listGrupos);
        setSelectedGrupoId(listGrupos[0]?.id ?? '');
      } catch {
        showMsg('Error cargando grupos.', 'error');
        setGrupos([]);
        setSelectedGrupoId('');
      }
    };
    void load();
  }, [selectedSedeId, showMsg]);

  const cargarResumen = useCallback(async () => {
    if (!mesResumen) return;
    setLoadingResumen(true);
    try {
      const data = await ApiService.getResumenChequeoMensual({
        mes: mesResumen,
        sedeId: selectedSedeId || undefined,
        grupoId: selectedGrupoId || undefined,
      });
      const items = data.items.map((item) => ({
        ...item,
        grupoNombre:
          item.grupoNombre ??
          grupos.find((g) => g.id === item.grupoId)?.nombre ??
          (item.grupoId !== '—' ? item.grupoId : undefined),
      }));
      setResumen({ totalChequeos: data.totalChequeos, items });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo cargar el resumen mensual.';
      showMsg(msg, 'error');
      setResumen({ totalChequeos: 0, items: [] });
    } finally {
      setLoadingResumen(false);
    }
  }, [mesResumen, selectedSedeId, selectedGrupoId, grupos, showMsg]);

  useEffect(() => {
    void cargarResumen();
  }, [cargarResumen]);

  useEffect(() => {
    setComparacionGuardada(null);
  }, [selectedGrupoId, fecha]);

  const cargarConsulta = useCallback(async () => {
    if (!selectedGrupoId || !fecha) {
      setConsulta(null);
      setMuestraIds(new Set());
      return;
    }
    setLoadingConsulta(true);
    try {
      const data = await ApiService.getChequeoAsistencia(selectedGrupoId, fecha);
      const [alumnos, muestra] = await Promise.all([
        ApiService.getAlumnosOperacion(selectedGrupoId).catch(() => []),
        ApiService.getAlumnosPrueba({ grupoId: selectedGrupoId }).catch(() => []),
      ]);
      const rosterMap = new Map<string, { id: string; nombre: string; fotoUrl?: string | null }>();
      [...alumnos, ...muestra].forEach((a) => {
        rosterMap.set(a.id, { id: a.id, nombre: a.nombre, fotoUrl: a.fotoUrl });
      });
      setMuestraIds(new Set(muestra.map((m) => m.id)));
      // Incluye jugadores presentes en el pase/chequeo que no estén en el roster
      // (p. ej. jugadores muestra que ya fueron eliminados del grupo).
      data.jugadores.forEach((j) => {
        if (!rosterMap.has(j.jugadorId)) {
          rosterMap.set(j.jugadorId, { id: j.jugadorId, nombre: j.nombre, fotoUrl: j.fotoUrl });
        }
      });
      [...data.comparacion.items, ...data.comparacion.diferencias].forEach((c) => {
        if (!rosterMap.has(c.jugadorId)) {
          rosterMap.set(c.jugadorId, { id: c.jugadorId, nombre: c.nombre, fotoUrl: c.fotoUrl });
        }
      });
      const roster = [...rosterMap.values()];
      const jugadores = buildFilasChequeoDesdeConsulta(data, roster);

      const existe = Boolean(data.chequeo?.realizadoPor);
      setConsulta({ ...data, jugadores });
      setChequeoExistente(existe);
      setRevisionMap(revisionMapFromFilas(jugadores));
      // Al elegir un chequeo del historial, muestra también las diferencias.
      if (existe) {
        const comp =
          data.comparacion && data.comparacion.items.length > 0
            ? data.comparacion
            : buildComparacionFromFilas(jugadores);
        setComparacionGuardada(comp);
      } else {
        setComparacionGuardada(null);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo cargar la revisión.';
      showMsg(msg, 'error');
      setConsulta(null);
      setChequeoExistente(false);
      setRevisionMap({});
      setMuestraIds(new Set());
    } finally {
      setLoadingConsulta(false);
    }
  }, [selectedGrupoId, fecha, showMsg]);

  useEffect(() => {
    void cargarConsulta();
  }, [cargarConsulta]);

  useEffect(() => {
    setComentarios(consulta?.comentarios ?? []);
    setNuevoComentario('');
  }, [consulta]);

  const claseIdChequeo = consulta?.chequeo?.id ?? '';

  const handleAgregarComentario = async () => {
    const texto = nuevoComentario.trim();
    if (!texto || !claseIdChequeo) return;
    setGuardandoComentario(true);
    try {
      const creado = await ApiService.agregarComentarioChequeo(claseIdChequeo, texto);
      setComentarios((prev) => [...prev, creado]);
      setNuevoComentario('');
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo agregar el comentario.', 'error');
    } finally {
      setGuardandoComentario(false);
    }
  };

  const filas: ChequeoJugadorFila[] = consulta?.jugadores ?? [];
  const pendientes = filas.filter((f) => revisionMap[f.jugadorId] == null).length;
  const puedeRegistrarChequeo = canGestionarListaRevision(user);
  const edicionBloqueada = chequeoExistente || !puedeRegistrarChequeo;
  /** El pase del entrenador solo se revela tras guardar (o si ya existía chequeo). */
  const revelarPaseLista = chequeoExistente || comparacionGuardada !== null;

  const setEstadoRevision = (jugadorId: string, estado: EstadoBinario) => {
    if (edicionBloqueada) return;
    setRevisionMap((prev) => ({ ...prev, [jugadorId]: estado }));
  };

  const handleGuardarRevision = async () => {
    if (!selectedGrupoId || !consulta) return;
    if (chequeoExistente) {
      showMsg('Ya existe una revisión registrada para este día.', 'error');
      return;
    }
    if (pendientes > 0) {
      showMsg(`Marca presente o falta para todos (${pendientes} pendiente${pendientes === 1 ? '' : 's'}).`, 'error');
      return;
    }

    setSaving(true);
    try {
      const jugadores = filas.map((f) => ({
        jugadorId: f.jugadorId,
        estado: revisionMap[f.jugadorId]!,
      }));
      const result = await ApiService.guardarChequeoAsistencia(
        selectedGrupoId,
        fecha,
        jugadores,
        { bloqueado: true, realizadoPor: user.nombre }
      );

      const filasActualizadas: ChequeoJugadorFila[] = filas.map((f) => {
        const rev = revisionMap[f.jugadorId]!;
        return {
          ...f,
          estadoChequeo: rev,
          coincide:
            f.estadoPaseLista != null &&
            ((f.estadoPaseLista === 'presente' && rev === 'presente') ||
              (f.estadoPaseLista === 'falta' && rev === 'ausente')),
        };
      });

      const comparacion: ComparacionAsistenciaResponse =
        result.comparacion.items.length > 0
          ? result.comparacion
          : buildComparacionFromFilas(filasActualizadas);

      setConsulta((prev) =>
        prev
          ? {
              ...prev,
              jugadores: filasActualizadas,
              comparacion,
              chequeo: { id: result.claseId, realizadoPor: user.nombre, bloqueado: true },
            }
          : prev
      );
      setComparacionGuardada(comparacion);
      setChequeoExistente(true);
      setRevisionMap(revisionMapFromFilas(filasActualizadas));
      showMsg('Revisión guardada. Revisa las diferencias con el pase de lista original.', 'success');
      await cargarResumen();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al guardar la revisión.';
      showMsg(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto space-y-5 text-gray-900">
      {/* Banner diferenciado — NO es pase de lista */}
      <div className="rounded-2xl border-2 border-violet-300 bg-gradient-to-br from-violet-950 via-violet-900 to-indigo-950 p-5 sm:p-6 shadow-xl">
        <div className="flex flex-wrap gap-4 items-start justify-between">
          <div className="flex gap-3 items-start">
            <div className="w-12 h-12 rounded-xl bg-violet-500/30 border border-violet-400/40 flex items-center justify-center shrink-0">
              <ListChecks className="w-6 h-6 text-violet-200" />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-violet-300">
                Gerencia · Double check
              </p>
              <h2 className="text-xl sm:text-2xl font-black text-white leading-tight">
                Lista de revisión
              </h2>
              <p className="text-xs text-violet-200/80 mt-1 max-w-xl">
                Verificación independiente del pase de lista del entrenador. No sustituye la{' '}
                <strong className="text-white">Lista de asistencia</strong>; compara tu conteo con
                el registrado ese mismo día, sede y grupo.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 border border-white/15">
            <ClipboardList className="w-4 h-4 text-emerald-300" />
            <span className="text-[10px] text-violet-100">
              Pase original → <strong className="text-emerald-200">verde</strong>
            </span>
            <ShieldCheck className="w-4 h-4 text-violet-300 ml-2" />
            <span className="text-[10px] text-violet-100">
              Tu revisión → <strong className="text-violet-200">violeta</strong>
            </span>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {actionMessage && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className={`rounded-xl px-4 py-3 text-xs flex items-center gap-2 border ${
              actionMessage.type === 'error'
                ? 'bg-red-50 text-red-800 border-red-100'
                : actionMessage.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-100'
                  : 'bg-sky-50 text-sky-800 border-sky-100'
            }`}
          >
            {actionMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            {actionMessage.text}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Resumen mensual */}
      <section className="rounded-2xl bg-white border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-gray-800">Chequeos del mes</h3>
            <p className="text-[10px] text-gray-400 mt-0.5">
              Número de listas de revisión y responsable
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="month"
              value={mesResumen}
              onChange={(e) => setMesResumen(e.target.value)}
              className="text-xs border rounded-lg px-2 py-1.5 font-bold"
            />
            <span className="px-3 py-1.5 rounded-full bg-violet-100 text-violet-900 text-[10px] font-black">
              {loadingResumen ? '…' : `${resumen.totalChequeos} chequeo${resumen.totalChequeos === 1 ? '' : 's'}`}
            </span>
          </div>
        </div>
        <div className="overflow-x-auto max-h-48">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 sticky top-0">
              <tr className="text-[9px] uppercase text-gray-500 tracking-wider">
                <th className="px-3 py-2 text-left font-black">Fecha</th>
                <th className="px-3 py-2 text-left font-black">Grupo</th>
                <th className="px-3 py-2 text-left font-black">Realizado por</th>
                <th className="px-3 py-2 text-right font-black">Diferencias</th>
              </tr>
            </thead>
            <tbody className="text-gray-800">
              {resumen.items.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-8 text-center text-gray-500">
                    {loadingResumen ? 'Cargando…' : 'Sin chequeos en este mes.'}
                  </td>
                </tr>
              ) : (
                resumen.items.map((item) => (
                  <tr
                    key={`${item.grupoId}-${item.fecha}-${item.realizadoPor}`}
                    className="border-t border-gray-100 hover:bg-violet-50/30 cursor-pointer"
                    onClick={() => {
                      if (item.grupoId && item.grupoId !== '—') {
                        setSelectedGrupoId(item.grupoId);
                      }
                      if (item.fecha && item.fecha !== '—') {
                        setFecha(item.fecha);
                      }
                    }}
                  >
                    <td className="px-3 py-2 font-mono font-bold text-gray-900">
                      {item.fecha}
                    </td>
                    <td className="px-3 py-2 text-gray-800">
                      {item.grupoNombre ?? item.grupoId}
                    </td>
                    <td className="px-3 py-2 text-gray-800">
                      <span className="inline-flex items-center gap-1">
                        <UserRound className="w-3 h-3 text-violet-500" />
                        {item.realizadoPor || '—'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {item.tieneDiferencias ? (
                        <span className="font-black text-amber-700">{item.diferencias}</span>
                      ) : (
                        <span className="font-black text-emerald-600">0 ✓</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Filtros revisión del día */}
      <section className="rounded-2xl bg-white border border-violet-100 shadow-sm p-5 space-y-4">
        <h3 className="text-sm font-black text-gray-800">Revisión del día</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="text-[9px] font-bold text-gray-400 uppercase">
            Sede
            <div className="relative mt-1">
              <MapPin className="absolute left-2 top-2.5 w-3.5 h-3.5 text-gray-400" />
              <select
                value={selectedSedeId}
                onChange={(e) => setSelectedSedeId(e.target.value)}
                disabled={loadingCatalog || (sedeLocked && sedesVisibles.length <= 1)}
                className="w-full pl-8 py-2 border rounded-lg text-xs font-bold bg-white disabled:opacity-60"
              >
                {sedesVisibles.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </div>
          </label>
          <label className="text-[9px] font-bold text-gray-400 uppercase">
            Grupo
            <select
              value={selectedGrupoId}
              onChange={(e) => setSelectedGrupoId(e.target.value)}
              className="w-full mt-1 py-2 px-2 border rounded-lg text-xs font-bold bg-white"
            >
              {grupos.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[9px] font-bold text-gray-400 uppercase">
            Fecha
            <div className="relative mt-1">
              <Calendar className="absolute left-2 top-2.5 w-3.5 h-3.5 text-gray-400" />
              <input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className="w-full pl-8 py-2 border rounded-lg text-xs font-bold"
              />
            </div>
          </label>
        </div>

        {consulta && (
          <div className="flex flex-wrap gap-3 text-[10px]">
            {revelarPaseLista ? (
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-100 font-bold">
                Pase lista: {consulta.paseLista.creadoPor ?? '—'}
                {consulta.paseLista.bloqueado ? ' · bloqueado' : ''}
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-full bg-gray-100 text-gray-600 border border-gray-200 font-bold">
                Pase de lista registrado · oculto hasta guardar tu revisión
              </span>
            )}
            {consulta.chequeo?.realizadoPor && (
              <span className="px-2.5 py-1 rounded-full bg-violet-50 text-violet-900 border border-violet-100 font-bold">
                Revisión: {consulta.chequeo.realizadoPor}
              </span>
            )}
            {sedeActiva && grupoActivo && (
              <span className="px-2.5 py-1 rounded-full bg-gray-50 text-gray-600 border border-gray-100">
                {sedeActiva.nombre} · {grupoActivo.nombre}
              </span>
            )}
          </div>
        )}
      </section>

      {/* Tabla comparativa */}
      <section className="rounded-2xl bg-white border border-gray-100 shadow-sm overflow-hidden">
        {loadingConsulta ? (
          <p className="text-sm text-gray-400 flex items-center justify-center gap-2 py-16">
            <Loader2 className="w-5 h-5 animate-spin" /> Cargando revisión…
          </p>
        ) : !consulta ? (
          <p className="text-sm text-gray-400 text-center py-16 px-4">
            Selecciona sede, grupo y fecha. Debe existir un pase de lista previo para ese día.
          </p>
        ) : (
          <>
            <div className="px-5 py-3 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2 bg-violet-50/40">
              <p className="text-xs font-black text-violet-900">
                {revelarPaseLista
                  ? `Comparación · ${filas.length} alumnos`
                  : `Revisión ciega · ${filas.length} alumnos`}
              </p>
              {!revelarPaseLista && (
                <p className="text-[10px] text-violet-700/80 font-semibold">
                  Marca tu conteo sin ver el pase del entrenador
                </p>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs table-fixed">
                <thead className="bg-gray-100">
                  <tr className="text-[9px] uppercase text-gray-500 tracking-wider">
                    <th className="px-2 py-1.5 text-left font-black w-40 sm:w-52">Alumno</th>
                    {revelarPaseLista && (
                      <th className="px-1 py-1.5 text-center font-black w-16 bg-emerald-50/80">
                        Pase lista
                      </th>
                    )}
                    <th className="px-1 py-1.5 text-center font-black w-24 bg-violet-50/80">
                      Tu revisión
                    </th>
                    {revelarPaseLista && (
                      <th className="px-1 py-1.5 text-center font-black w-12">Match</th>
                    )}
                    <th className="w-full" aria-hidden="true" />
                  </tr>
                </thead>
                <tbody className="text-gray-800">
                  {filas.map((fila, idx) => {
                    const rev = revisionMap[fila.jugadorId] ?? fila.estadoChequeo ?? null;
                    const revApi =
                      rev === 'presente' ? 'presente' : rev === 'ausente' ? 'falta' : null;
                    const puedeComparar =
                      revelarPaseLista &&
                      fila.estadoPaseLista != null &&
                      revApi != null;
                    const match = puedeComparar
                      ? (fila.coincide ??
                        (fila.estadoPaseLista === revApi ||
                          (fila.estadoPaseLista === 'falta' && rev === 'ausente') ||
                          (fila.estadoPaseLista === 'presente' && rev === 'presente')))
                      : false;
                    const filaBg =
                      revelarPaseLista && rev != null && match === false
                        ? 'bg-amber-50/70'
                        : idx % 2 === 1
                          ? 'bg-gray-50'
                          : 'bg-white';
                    return (
                      <tr key={fila.jugadorId} className={`border-t border-gray-100 ${filaBg}`}>
                        <td className="px-2 py-1.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <AlumnoAvatar
                              nombre={fila.nombre}
                              fotoUrl={fila.fotoUrl}
                              size={28}
                            />
                            <span className="font-semibold text-gray-800 truncate">
                              {fila.nombre}
                            </span>
                            {muestraIds.has(fila.jugadorId) && (
                              <span className="shrink-0 text-[8px] font-black uppercase tracking-wider text-amber-700 bg-amber-100 border border-amber-200 rounded px-1 py-px">
                                Muestra
                              </span>
                            )}
                          </div>
                        </td>
                        {revelarPaseLista && (
                          <td className="px-1 py-1.5 text-center">
                            <EstadoBadge estado={fila.estadoPaseLista} variant="pase" />
                          </td>
                        )}
                        <td className="px-1 py-1.5 text-center">
                          {edicionBloqueada ? (
                            <EstadoBadge estado={revApi} variant="revision" />
                          ) : (
                            <div className="inline-flex rounded-lg border border-violet-200 overflow-hidden">
                              <button
                                type="button"
                                onClick={() => setEstadoRevision(fila.jugadorId, 'presente')}
                                className={`px-3 py-1 font-black text-[10px] cursor-pointer ${
                                  rev === 'presente'
                                    ? 'bg-violet-600 text-white'
                                    : 'bg-white text-gray-500 hover:bg-violet-50'
                                }`}
                              >
                                P
                              </button>
                              <button
                                type="button"
                                onClick={() => setEstadoRevision(fila.jugadorId, 'ausente')}
                                className={`px-3 py-1 font-black text-[10px] border-l border-violet-200 cursor-pointer ${
                                  rev === 'ausente'
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-white text-gray-500 hover:bg-rose-50'
                                }`}
                              >
                                F
                              </button>
                            </div>
                          )}
                        </td>
                        {revelarPaseLista && (
                          <td className="px-1 py-1.5 text-center">
                            {!puedeComparar ? (
                              <span className="text-gray-400">—</span>
                            ) : match ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500 mx-auto" />
                            ) : (
                              <AlertCircle className="w-4 h-4 text-amber-500 mx-auto" />
                            )}
                          </td>
                        )}
                        <td aria-hidden="true" />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {!puedeRegistrarChequeo && !chequeoExistente && (
              <div className="px-5 py-3 border-t border-gray-100 bg-gray-50">
                <p className="text-[10px] text-gray-500 font-semibold">
                  Solo lectura: no tienes permiso para registrar chequeos de asistencia.
                </p>
              </div>
            )}

            {!edicionBloqueada && (
              <div className="px-5 py-4 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
                <p className="text-[10px] text-gray-500">
                  {pendientes > 0
                    ? `${pendientes} alumno(s) sin marcar en la revisión.`
                    : 'Listo para guardar la revisión.'}
                </p>
                <button
                  type="button"
                  onClick={() => void handleGuardarRevision()}
                  disabled={saving || pendientes > 0}
                  className="px-5 py-2.5 bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center gap-2 cursor-pointer"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  Guardar lista de revisión
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Diferencias post-guardado — en la misma página */}
      <AnimatePresence>
        {comparacionGuardada && (
          <motion.section
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-2xl bg-white border border-violet-100 shadow-sm overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-violet-50">
              <div>
                <h3 className="text-sm font-black text-violet-900">
                  Diferencias con el pase de lista
                </h3>
                <p className="text-[10px] text-gray-500 mt-0.5">
                  {fecha} · {grupoActivo?.nombre ?? selectedGrupoId} · {sedeActiva?.nombre}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComparacionGuardada(null)}
                className="p-1 rounded-lg hover:bg-violet-100 cursor-pointer"
                title="Ocultar"
              >
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-xl bg-gray-50 p-3">
                  <p className="text-lg font-black text-gray-800">
                    {comparacionGuardada.totalJugadores}
                  </p>
                  <p className="text-[9px] uppercase text-gray-400 font-bold">Total</p>
                </div>
                <div className="rounded-xl bg-amber-50 p-3">
                  <p className="text-lg font-black text-amber-700">
                    {comparacionGuardada.diferencias.length}
                  </p>
                  <p className="text-[9px] uppercase text-amber-600 font-bold">Diferencias</p>
                </div>
              </div>

              {!comparacionGuardada.tieneDiferencias ? (
                <p className="text-sm text-emerald-700 font-bold text-center py-4 flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-5 h-5" />
                  La revisión coincide al 100% con el pase de lista.
                </p>
              ) : (
                <ul className="space-y-2">
                  {comparacionGuardada.diferencias.map((d) => (
                    <li
                      key={d.jugadorId}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-amber-100 bg-amber-50/50"
                    >
                      <span className="font-semibold text-gray-800 truncate">{d.nombre}</span>
                      <div className="flex items-center gap-2 shrink-0 text-[10px] font-bold">
                        <span className="text-emerald-700">
                          Lista: {labelEstadoChequeo(d.estadoPaseLista)}
                        </span>
                        <span className="text-violet-700">
                          Rev: {labelEstadoChequeo(d.estadoChequeo)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <div className="pt-3 mt-1 border-t border-gray-100 space-y-3">
                <div className="flex items-center gap-2">
                  <MessageSquarePlus className="w-4 h-4 text-violet-600" />
                  <h4 className="text-xs font-black text-violet-900 uppercase tracking-wider">
                    Comentarios {comentarios.length > 0 && `· ${comentarios.length}`}
                  </h4>
                </div>

                {comentarios.length === 0 ? (
                  <p className="text-[11px] text-gray-400 italic">
                    Sin comentarios. Agrega una nota sobre estas diferencias.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {comentarios.map((c) => (
                      <li
                        key={c.id}
                        className="rounded-xl border border-violet-100 bg-violet-50/40 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs text-gray-800 whitespace-pre-wrap break-words">
                            {c.texto}
                          </p>
                          {(c.autorNombre || c.createdAt) && (
                            <p className="text-[9px] text-gray-400 mt-1 font-semibold">
                              {c.autorNombre ?? 'Anónimo'}
                              {c.createdAt ? ` · ${c.createdAt.slice(0, 10)}` : ''}
                            </p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {puedeRegistrarChequeo &&
                  (claseIdChequeo ? (
                    <div className="flex items-start gap-2">
                      <textarea
                        value={nuevoComentario}
                        onChange={(e) => setNuevoComentario(e.target.value)}
                        maxLength={1000}
                        rows={2}
                        placeholder="Escribe un comentario sobre las diferencias…"
                        className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-violet-300"
                      />
                      <button
                        type="button"
                        disabled={guardandoComentario || !nuevoComentario.trim()}
                        onClick={handleAgregarComentario}
                        className="px-3 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5 self-stretch"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Agregar
                      </button>
                    </div>
                  ) : (
                    <p className="text-[10px] text-gray-400 italic">
                      Guarda la revisión para poder agregar comentarios.
                    </p>
                  ))}
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
