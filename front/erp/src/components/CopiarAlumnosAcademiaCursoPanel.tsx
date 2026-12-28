/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Busca candidatos para inscribir al curso: alumnos de academia y/o
 * participantes ya dados de alta en otros cursos de verano de la sede.
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { ApiService } from '../api';
import type { Sede, User } from '../types';
import type {
  CursoVerano,
  InscripcionCursoVerano,
  ModalidadAsistenciaVerano,
} from '../api/cursosVeranoMappers';
import type { AlumnoAcademiaCursoBusqueda } from '../api/cursoVeranoExtrasMappers';
import { resolveInitialSedeId } from '../utils/roles';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import {
  Copy,
  GraduationCap,
  Loader2,
  Search,
  CheckSquare,
  Square,
  MapPin,
  Gift,
  Sun,
} from 'lucide-react';

type OrigenFiltro = 'todos' | 'academia' | 'curso-verano';

type CandidatoInscripcion =
  | {
      key: string;
      origen: 'academia';
      alumnoId: string;
      nombreCompleto: string;
      detalle: string;
    }
  | {
      key: string;
      origen: 'curso-verano';
      inscripcionId: string;
      cursoOrigenId: string;
      alumnoId: string | null;
      nombreCompleto: string;
      detalle: string;
      perfil: InscripcionCursoVerano;
    };

interface CopiarAlumnosAcademiaCursoPanelProps {
  curso: CursoVerano;
  user?: User;
  /** Sede activa en la página (p. ej. selector de pagos). */
  sedeIdPorDefecto?: string;
  showMsg?: (text: string, type: 'success' | 'error') => void;
  /** Tras inscribir: ids para abrir cobro del recién inscrito. */
  onCopiados?: (detalle?: { alumnoIds: string[]; inscripcionIds?: string[] }) => void;
  /** Sin marco ni título (dentro del acordeón de inscripción). */
  compacto?: boolean;
}

export default function CopiarAlumnosAcademiaCursoPanel({
  curso,
  user,
  sedeIdPorDefecto,
  showMsg,
  onCopiados,
  compacto = false,
}: CopiarAlumnosAcademiaCursoPanelProps) {
  const [query, setQuery] = useState('');
  const [origenFiltro, setOrigenFiltro] = useState<OrigenFiltro>('todos');
  const [sedeFiltro, setSedeFiltro] = useState('');
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [candidatos, setCandidatos] = useState<CandidatoInscripcion[]>([]);
  const [loading, setLoading] = useState(false);
  const [seleccionados, setSeleccionados] = useState<Map<string, ModalidadAsistenciaVerano>>(
    new Map()
  );
  const [modalidadDefault, setModalidadDefault] = useState<ModalidadAsistenciaVerano>('SEMANAL');
  const [kitEntregado, setKitEntregado] = useState(false);
  const [copiando, setCopiando] = useState(false);

  const sedeCurso = curso.sedeId || sedeIdPorDefecto || '';

  useEffect(() => {
    if (!user) {
      setSedes([]);
      return;
    }
    void cargarSedesOperativas(user)
      .then((list) => setSedes(list))
      .catch(() => setSedes([]));
  }, [user]);

  const sedesVisibles = useMemo(() => sedes, [sedes]);

  const puedeVerTodasLasSedes = sedesVisibles.length > 1;

  useEffect(() => {
    if (puedeVerTodasLasSedes) return;
    const id =
      (sedeIdPorDefecto && sedesVisibles.some((s) => s.id === sedeIdPorDefecto)
        ? sedeIdPorDefecto
        : null) ||
      (user ? resolveInitialSedeId(user, sedesVisibles) : null) ||
      sedesVisibles[0]?.id ||
      '';
    if (id) setSedeFiltro(id);
  }, [puedeVerTodasLasSedes, sedeIdPorDefecto, user, sedesVisibles]);

  const buscar = useCallback(async () => {
    const q = query.trim();
    if (q.length < 2) {
      setCandidatos([]);
      return;
    }
    setLoading(true);
    try {
      const sedeBusqueda = sedeFiltro || sedeIdPorDefecto || undefined;
      const buscarAcademia = origenFiltro === 'todos' || origenFiltro === 'academia';
      const buscarCv = origenFiltro === 'todos' || origenFiltro === 'curso-verano';

      const [academiaRaw, cvHits] = await Promise.all([
        buscarAcademia
          ? ApiService.buscarAlumnosAcademiaCurso(curso.id, {
              q,
              limit: 50,
              todasLasSedes: puedeVerTodasLasSedes && !sedeFiltro,
              sedeId: sedeBusqueda,
            }).catch(() => [] as AlumnoAcademiaCursoBusqueda[])
          : Promise.resolve([] as AlumnoAcademiaCursoBusqueda[]),
        buscarCv && sedeCurso
          ? ApiService.buscarInscripcionesCursosVeranoSede(sedeCurso, q, {
              cursoActualId: curso.id,
              incluirInactivos: false,
            }).catch(() => [])
          : Promise.resolve([]),
      ]);

      const academiaDisponible = academiaRaw.filter((a) => !a.yaInscritoEnCurso);
      const alumnoIdsAcademia = new Set(academiaDisponible.map((a) => a.alumnoId));
      const alumnoIdsYaEnCurso = new Set(
        academiaRaw.filter((a) => a.yaInscritoEnCurso).map((a) => a.alumnoId)
      );

      const deAcademia: CandidatoInscripcion[] = academiaDisponible.map((a) => ({
        key: `aca-${a.alumnoId}`,
        origen: 'academia',
        alumnoId: a.alumnoId,
        nombreCompleto: a.nombreCompleto,
        detalle: [a.sedeNombre ?? 'Sede —', a.grupoNombre].filter(Boolean).join(' · '),
      }));

      // Deduplicar por alumnoId: si ya aparece en academia, no repetir desde CV.
      // Excluir inscritos del curso actual y quienes ya están en el curso destino.
      const vistosCv = new Set<string>();
      const deCursoVerano: CandidatoInscripcion[] = [];
      for (const hit of cvHits) {
        if (hit.cursoId === curso.id) continue;
        const insc = hit.inscripcion;
        if (insc.alumnoId) {
          if (alumnoIdsAcademia.has(insc.alumnoId)) continue;
          if (alumnoIdsYaEnCurso.has(insc.alumnoId)) continue;
          if (vistosCv.has(`alum-${insc.alumnoId}`)) continue;
          vistosCv.add(`alum-${insc.alumnoId}`);
        } else {
          const firma = `${insc.nombre}|${insc.apellido}|${insc.fechaNac || ''}`.toLowerCase();
          if (vistosCv.has(firma)) continue;
          vistosCv.add(firma);
        }
        deCursoVerano.push({
          key: `cv-${insc.id}`,
          origen: 'curso-verano',
          inscripcionId: insc.id,
          cursoOrigenId: hit.cursoId,
          alumnoId: insc.alumnoId,
          nombreCompleto: `${insc.nombre} ${insc.apellido}`.trim(),
          detalle: `Curso de verano · ${hit.cursoNombre}`,
          perfil: insc,
        });
      }

      const unidos = [...deAcademia, ...deCursoVerano].sort((a, b) =>
        a.nombreCompleto.localeCompare(b.nombreCompleto, 'es', { sensitivity: 'base' })
      );
      setCandidatos(unidos);
      setSeleccionados((prev) => {
        const next = new Map<string, ModalidadAsistenciaVerano>();
        for (const [k, v] of prev) {
          if (unidos.some((c) => c.key === k)) next.set(k, v);
        }
        return next;
      });
    } catch (err) {
      setCandidatos([]);
      showMsg?.(
        err instanceof Error ? err.message : 'No se pudo buscar participantes.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [
    curso.id,
    query,
    origenFiltro,
    sedeFiltro,
    sedeIdPorDefecto,
    sedeCurso,
    puedeVerTodasLasSedes,
    showMsg,
  ]);

  useEffect(() => {
    const t = setTimeout(() => void buscar(), 300);
    return () => clearTimeout(t);
  }, [buscar]);

  const toggle = (c: CandidatoInscripcion) => {
    setSeleccionados((prev) => {
      const next = new Map(prev);
      if (next.has(c.key)) next.delete(c.key);
      else next.set(c.key, modalidadDefault);
      return next;
    });
  };

  const toggleTodos = () => {
    if (seleccionados.size === candidatos.length) {
      setSeleccionados(new Map());
    } else {
      const next = new Map<string, ModalidadAsistenciaVerano>();
      candidatos.forEach((c) => next.set(c.key, modalidadDefault));
      setSeleccionados(next);
    }
  };

  const inscribirSeleccionados = async () => {
    if (!seleccionados.size) {
      showMsg?.('Marca al menos un participante de la lista.', 'error');
      return;
    }
    setCopiando(true);
    try {
      const academiaItems: { alumnoId: string; modalidadAsistencia: ModalidadAsistenciaVerano }[] =
        [];
      const cvItems: {
        perfil: InscripcionCursoVerano;
        modalidadAsistencia: ModalidadAsistenciaVerano;
      }[] = [];

      for (const [key, modalidad] of seleccionados) {
        const cand = candidatos.find((c) => c.key === key);
        if (!cand) continue;
        if (cand.origen === 'academia') {
          academiaItems.push({ alumnoId: cand.alumnoId, modalidadAsistencia: modalidad });
        } else {
          cvItems.push({ perfil: cand.perfil, modalidadAsistencia: modalidad });
        }
      }

      let copiadosAcademia = 0;
      let omitidos = 0;
      const alumnoIds: string[] = [];
      const inscripcionIds: string[] = [];

      if (academiaItems.length) {
        const res = await ApiService.copiarAlumnosCurso(curso.id, {
          alumnos: academiaItems,
          ...(kitEntregado ? { kitBienvenidaEntregado: true } : {}),
        });
        copiadosAcademia = res.copiados;
        omitidos += res.omitidosYaInscritos;
        alumnoIds.push(
          ...(res.alumnoIds.length
            ? res.alumnoIds
            : academiaItems.map((a) => a.alumnoId))
        );
      }

      let inscritosCv = 0;
      for (const item of cvItems) {
        const p = item.perfil;
        const insc = await ApiService.inscribirParticipanteCurso(curso.id, {
          ...(p.alumnoId ? { alumnoId: p.alumnoId } : {}),
          nombre: p.nombre,
          apellido: p.apellido,
          fechaNac: p.fechaNac || undefined,
          telefono: p.telefono || undefined,
          padreTutor: p.padreTutor || undefined,
          padreTutor2: p.padreTutor2 || undefined,
          padreTutor2Telefono: p.padreTutor2Telefono || undefined,
          modalidadAsistencia: item.modalidadAsistencia,
          ...(kitEntregado ? { kitBienvenidaEntregado: true } : {}),
        });
        inscritosCv += 1;
        inscripcionIds.push(insc.id);
        if (insc.alumnoId) alumnoIds.push(insc.alumnoId);
      }

      const total = copiadosAcademia + inscritosCv;
      showMsg?.(
        total > 0
          ? `Inscritos ${total} participante(s)${
              omitidos > 0 ? ` (${omitidos} ya estaban en el curso)` : ''
            }.`
          : omitidos > 0
            ? 'Los seleccionados ya estaban inscritos en el curso.'
            : 'No se inscribió a nadie.',
        total > 0 ? 'success' : 'error'
      );

      setSeleccionados(new Map());
      setQuery('');
      setCandidatos([]);
      setKitEntregado(false);
      if (total > 0) {
        onCopiados?.({ alumnoIds, inscripcionIds });
      }
    } catch (err) {
      showMsg?.(err instanceof Error ? err.message : 'No se pudo inscribir.', 'error');
    } finally {
      setCopiando(false);
    }
  };

  return (
    <div
      className={
        compacto
          ? 'space-y-3'
          : 'rounded-2xl border border-violet-100 bg-violet-50/30 p-5 space-y-4'
      }
    >
      {!compacto && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="text-sm font-black text-violet-900 uppercase tracking-wider flex items-center gap-2">
            <Copy className="w-4 h-4" /> Buscar existente
          </h4>
          <select
            value={modalidadDefault}
            onChange={(e) => setModalidadDefault(e.target.value as ModalidadAsistenciaVerano)}
            className="text-xs font-bold border border-violet-200 rounded-lg px-2 py-1 cursor-pointer"
          >
            <option value="SEMANAL">Modalidad semanal</option>
            <option value="DIARIO">Modalidad diaria</option>
          </select>
        </div>
      )}

      {compacto && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-violet-800 font-medium">Modalidad del curso:</span>
          {(['SEMANAL', 'DIARIO'] as ModalidadAsistenciaVerano[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setModalidadDefault(m)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                modalidadDefault === m
                  ? 'bg-violet-600 text-white'
                  : 'bg-violet-100 text-violet-800'
              }`}
            >
              {m === 'SEMANAL' ? 'Semanal' : 'Diario'}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: 'todos', label: 'Todos' },
            { id: 'academia', label: 'Academia' },
            { id: 'curso-verano', label: 'Cursos de verano' },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setOrigenFiltro(f.id)}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
              origenFiltro === f.id
                ? 'bg-violet-600 text-white'
                : 'bg-violet-100 text-violet-800 hover:bg-violet-200'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {!compacto && (
        <p className="text-[10px] text-violet-800/80 font-medium">
          Busca alumnos de academia o participantes ya inscritos en otros cursos de verano de la
          sede.
        </p>
      )}

      <label className="flex items-center gap-2 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={kitEntregado}
          onChange={(e) => setKitEntregado(e.target.checked)}
          className="rounded border-violet-300 text-violet-600 focus:ring-violet-400 cursor-pointer"
        />
        <span className="text-xs font-bold text-violet-900 flex items-center gap-1.5">
          <Gift className="w-3.5 h-3.5" />
          Marcar kit de bienvenida como entregado al inscribir
        </span>
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="relative sm:col-span-2">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Busca por nombre o apellido (mínimo 2 letras)…"
            className="w-full pl-9 py-2 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-400"
          />
        </div>
        {puedeVerTodasLasSedes && origenFiltro !== 'curso-verano' && (
          <div className="relative">
            <MapPin className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
            <select
              value={sedeFiltro}
              onChange={(e) => setSedeFiltro(e.target.value)}
              className="w-full pl-9 py-2 rounded-xl border border-gray-200 text-sm font-semibold cursor-pointer focus:outline-none focus:ring-2 focus:ring-violet-400"
            >
              <option value="">Todas las sedes (academia)</option>
              {sedesVisibles.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {loading ? (
        <p className="text-xs text-gray-400 py-4 text-center">
          <Loader2 className="w-5 h-5 animate-spin inline" />
        </p>
      ) : query.trim().length < 2 ? (
        <p className="text-sm text-gray-500">
          Escribe al menos 2 letras para buscar en academia y cursos de verano.
        </p>
      ) : candidatos.length === 0 ? (
        <p className="text-xs text-gray-500">No hay participantes disponibles con ese nombre.</p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={toggleTodos}
              className="text-[11px] font-bold text-violet-700 flex items-center gap-1 cursor-pointer"
            >
              {seleccionados.size === candidatos.length ? (
                <CheckSquare className="w-3.5 h-3.5" />
              ) : (
                <Square className="w-3.5 h-3.5" />
              )}
              {seleccionados.size === candidatos.length
                ? 'Quitar todos'
                : 'Marcar todos los de la lista'}
            </button>
            <span className="text-[11px] text-gray-500">
              {seleccionados.size} seleccionados · {candidatos.length} encontrados
            </span>
          </div>
          <ul className="max-h-56 overflow-y-auto rounded-xl border border-gray-100 bg-white divide-y divide-gray-50">
            {candidatos.map((c) => {
              const marcado = seleccionados.has(c.key);
              return (
                <li key={c.key}>
                  <button
                    type="button"
                    onClick={() => toggle(c)}
                    className={`w-full text-left px-3 py-2 flex items-center gap-2 cursor-pointer hover:bg-violet-50/50 ${
                      marcado ? 'bg-violet-50' : ''
                    }`}
                  >
                    {marcado ? (
                      <CheckSquare className="w-4 h-4 text-violet-600 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-gray-300 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-sm font-semibold text-gray-800">{c.nombreCompleto}</p>
                        <span
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                            c.origen === 'academia'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {c.origen === 'academia' ? (
                            <GraduationCap className="w-2.5 h-2.5" />
                          ) : (
                            <Sun className="w-2.5 h-2.5" />
                          )}
                          {c.origen === 'academia' ? 'Academia' : 'CV'}
                        </span>
                      </div>
                      <p className="text-[10px] text-gray-400 truncate">{c.detalle}</p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          disabled={copiando || seleccionados.size === 0}
          onClick={() => void inscribirSeleccionados()}
          className="flex items-center gap-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-bold px-5 py-2.5 rounded-xl cursor-pointer disabled:opacity-60"
        >
          {copiando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Copy className="w-4 h-4" />}
          Inscribir seleccionado{seleccionados.size !== 1 ? 's' : ''}
          {seleccionados.size > 0 ? ` (${seleccionados.size})` : ''}
        </button>
      </div>
    </div>
  );
}
