/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Catálogos → Jugadores curso de verano: listado, edición y alta a academia.
 * Similar a Jugadores (academia), filtrado por curso de la sede.
 */

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { ApiService } from '../../api';
import { leyendaResponsableBaja } from '../../utils/activoEstado';
import type { Grupo } from '../../types';
import type {
  CursoVerano,
  InscripcionCursoVerano,
  ModalidadAsistenciaVerano,
} from '../../api/cursosVeranoMappers';
import {
  clearCatalogoFocus,
  peekPagosCvReturn,
  setPagosCvReturn,
} from '../../utils/catalogoFocus';
import { labelEstatusPago } from '../../utils/pagosAlumno';
import {
  ArrowLeft,
  GraduationCap,
  Loader2,
  Pencil,
  Save,
  Search,
  Sun,
  UserRound,
  X,
} from 'lucide-react';

const MODALIDAD_OPCIONES: { id: ModalidadAsistenciaVerano; label: string }[] = [
  { id: 'SEMANAL', label: 'Paga por semana' },
  { id: 'DIARIO', label: 'Paga por día' },
];

interface JugadoresCursoVeranoCatalogoPanelProps {
  sedeId: string;
  grupos: Grupo[];
  puedeGestionar: boolean;
  puedeAltaAcademia: boolean;
  showMsg?: (text: string, type: 'success' | 'error') => void;
  focusCursoId?: string | null;
  focusInscripcionId?: string | null;
  onFocusConsumed?: () => void;
  onVolverAPagos?: () => void;
}

export default function JugadoresCursoVeranoCatalogoPanel({
  sedeId,
  grupos,
  puedeGestionar,
  puedeAltaAcademia,
  showMsg,
  focusCursoId = null,
  focusInscripcionId = null,
  onFocusConsumed,
  onVolverAPagos,
}: JugadoresCursoVeranoCatalogoPanelProps) {
  const [cursos, setCursos] = useState<CursoVerano[]>([]);
  const [cursoId, setCursoId] = useState('');
  const [inscritos, setInscritos] = useState<InscripcionCursoVerano[]>([]);
  const [loadingCursos, setLoadingCursos] = useState(false);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [nombre, setNombre] = useState('');
  const [apellido, setApellido] = useState('');
  const [fechaNac, setFechaNac] = useState('');
  const [telefono, setTelefono] = useState('');
  const [padreTutor, setPadreTutor] = useState('');
  const [padreTutor2, setPadreTutor2] = useState('');
  const [padreTutor2Telefono, setPadreTutor2Telefono] = useState('');
  const [modalidad, setModalidad] = useState<ModalidadAsistenciaVerano>('SEMANAL');
  const [kit, setKit] = useState(false);
  const [activo, setActivo] = useState(true);
  const [guardando, setGuardando] = useState(false);

  const [altaTarget, setAltaTarget] = useState<InscripcionCursoVerano | null>(null);
  const [altaGrupoId, setAltaGrupoId] = useState('');
  const [altaProcesando, setAltaProcesando] = useState(false);

  const curso = cursos.find((c) => c.id === cursoId) ?? null;
  const gruposSede = grupos.filter((g) => g.sedeId === sedeId && g.activo !== false);

  useEffect(() => {
    if (!sedeId) {
      setCursos([]);
      setCursoId('');
      return;
    }
    setLoadingCursos(true);
    void ApiService.listCursosVerano({ sedeId, incluirInactivos: true })
      .then((lista) => {
        setCursos(lista);
        setCursoId((prev) => {
          if (focusCursoId && lista.some((c) => c.id === focusCursoId)) return focusCursoId;
          if (prev && lista.some((c) => c.id === prev)) return prev;
          return lista[0]?.id ?? '';
        });
      })
      .catch(() => {
        showMsg?.('No se pudieron cargar los cursos de verano.', 'error');
        setCursos([]);
        setCursoId('');
      })
      .finally(() => setLoadingCursos(false));
  }, [sedeId, focusCursoId, showMsg]);

  const cargar = useCallback(async () => {
    if (!cursoId) {
      setInscritos([]);
      return;
    }
    setLoading(true);
    try {
      const res = await ApiService.getInscripcionesCurso(cursoId, {
        incluirInactivos: true,
        q: q.trim() || undefined,
      });
      setInscritos(res.inscripciones);
    } catch {
      showMsg?.('No se pudieron cargar los jugadores del curso.', 'error');
      setInscritos([]);
    } finally {
      setLoading(false);
    }
  }, [cursoId, q, showMsg]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const startEdit = useCallback((insc: InscripcionCursoVerano) => {
    setEditId(insc.id);
    setNombre(insc.nombre ?? '');
    setApellido(insc.apellido ?? '');
    setFechaNac(insc.fechaNac?.slice(0, 10) ?? '');
    setTelefono(insc.telefono ?? '');
    setPadreTutor(insc.padreTutor ?? '');
    setPadreTutor2(insc.padreTutor2 ?? '');
    setPadreTutor2Telefono(insc.padreTutor2Telefono ?? '');
    setModalidad(insc.modalidadAsistencia);
    setKit(insc.kitBienvenidaEntregado);
    setActivo(insc.activo !== false);
    requestAnimationFrame(() => {
      document.getElementById('cv-jugador-form-card')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  }, []);

  useEffect(() => {
    if (!focusInscripcionId || !cursoId || !puedeGestionar) return;
    const found = inscritos.find((i) => i.id === focusInscripcionId);
    if (found) {
      startEdit(found);
      clearCatalogoFocus();
      onFocusConsumed?.();
      return;
    }
    if (loading || loadingCursos) return;
    void ApiService.getInscripcionCurso(cursoId, focusInscripcionId)
      .then((insc) => {
        startEdit(insc);
        clearCatalogoFocus();
        onFocusConsumed?.();
      })
      .catch(() => {
        showMsg?.('No se pudo cargar el jugador para editar.', 'error');
        onFocusConsumed?.();
      });
  }, [
    focusInscripcionId,
    inscritos,
    loading,
    loadingCursos,
    puedeGestionar,
    cursoId,
    startEdit,
    onFocusConsumed,
    showMsg,
  ]);

  const resetForm = () => {
    setEditId(null);
    setNombre('');
    setApellido('');
    setFechaNac('');
    setTelefono('');
    setPadreTutor('');
    setPadreTutor2('');
    setPadreTutor2Telefono('');
    setModalidad('SEMANAL');
    setKit(false);
    setActivo(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editId || !puedeGestionar || !cursoId) return;
    if (!nombre.trim() || !apellido.trim()) {
      showMsg?.('Nombre y apellido son obligatorios.', 'error');
      return;
    }
    setGuardando(true);
    try {
      await ApiService.updateInscripcionCurso(cursoId, editId, {
        nombre: nombre.trim(),
        apellido: apellido.trim(),
        fechaNac: fechaNac.trim() || null,
        telefono: telefono.trim() || null,
        padreTutor: padreTutor.trim() || null,
        padreTutor2: padreTutor2.trim() || null,
        padreTutor2Telefono: padreTutor2Telefono.trim() || null,
        modalidadAsistencia: modalidad,
        kitBienvenidaEntregado: kit,
        activo,
      });
      showMsg?.('Jugador actualizado.', 'success');
      await cargar();
      const ret = peekPagosCvReturn();
      if (ret?.inscripcionId === editId) {
        setPagosCvReturn({
          ...ret,
          nombre: `${nombre.trim()} ${apellido.trim()}`.trim(),
        });
      }
    } catch (err) {
      showMsg?.(err instanceof Error ? err.message : 'No se pudo actualizar.', 'error');
    } finally {
      setGuardando(false);
    }
  };

  const confirmarAltaAcademia = async () => {
    if (!altaTarget || !altaGrupoId || !cursoId) {
      showMsg?.('Selecciona el grupo de academia destino.', 'error');
      return;
    }
    setAltaProcesando(true);
    try {
      const res = await ApiService.altaAcademiaDesdeInscripcion(cursoId, altaTarget.id, {
        grupoId: altaGrupoId,
        vincularNotas: true,
      });
      showMsg?.(
        res.creado
          ? 'Alumno creado en academia y vinculado a la inscripción.'
          : 'Inscripción vinculada a alumno de academia.',
        'success'
      );
      setAltaTarget(null);
      setAltaGrupoId('');
      await cargar();
      if (editId === altaTarget.id) {
        startEdit(res.inscripcion);
      }
    } catch (err) {
      showMsg?.(
        err instanceof Error ? err.message : 'No se pudo inscribir en academia.',
        'error'
      );
    } finally {
      setAltaProcesando(false);
    }
  };

  const inputCls =
    'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100';

  return (
    <div className="space-y-5">
      {onVolverAPagos && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 py-2 rounded-xl border border-amber-100 bg-amber-50/70">
          <p className="text-xs text-amber-950 font-semibold">
            Editando desde Pagos (curso de verano). Puedes volver con el participante
            seleccionado.
          </p>
          <button
            type="button"
            onClick={() => {
              const ret = peekPagosCvReturn();
              const editando = editId ? inscritos.find((i) => i.id === editId) : undefined;
              setPagosCvReturn({
                sedeId: ret?.sedeId || sedeId,
                cursoId: cursoId || ret?.cursoId || '',
                inscripcionId: editando?.id || editId || ret?.inscripcionId || '',
                nombre: editando
                  ? `${editando.nombre} ${editando.apellido}`.trim()
                  : ret?.nombre,
                cursoNombre: curso?.nombre || ret?.cursoNombre,
              });
              onVolverAPagos();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-white text-xs font-bold hover:bg-amber-600 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver a pagos
          </button>
        </div>
      )}

      <div className="px-1">
        <label className="text-[9px] font-bold text-gray-400 uppercase block mb-1">Curso</label>
        <div className="relative max-w-md">
          <Sun className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-amber-500" />
          <select
            value={cursoId}
            onChange={(e) => {
              setCursoId(e.target.value);
              resetForm();
            }}
            disabled={loadingCursos || cursos.length === 0}
            className="w-full pl-8 py-2 px-3 border rounded-lg text-xs font-bold bg-white cursor-pointer disabled:opacity-60"
          >
            {cursos.length === 0 ? (
              <option value="">Sin cursos en la sede</option>
            ) : (
              cursos.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                  {!c.activo ? ' (inactivo)' : ''}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {puedeGestionar && editId && cursoId ? (
        <form
          id="cv-jugador-form-card"
          onSubmit={handleSubmit}
          className="p-4 rounded-xl border border-amber-100 bg-amber-50/40 space-y-3"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-black uppercase tracking-wide text-gray-700 flex items-center gap-1.5">
              <UserRound className="w-4 h-4" />
              Editar jugador
            </p>
            <button
              type="button"
              onClick={resetForm}
              className="text-[10px] font-bold text-gray-500 hover:text-gray-800 flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3 h-3" /> Cancelar edición
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Nombre *
              <input
                required
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                className={`mt-1 ${inputCls}`}
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Apellido *
              <input
                required
                value={apellido}
                onChange={(e) => setApellido(e.target.value)}
                className={`mt-1 ${inputCls}`}
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Fecha nac.
              <input
                type="date"
                value={fechaNac}
                onChange={(e) => setFechaNac(e.target.value)}
                className={`mt-1 ${inputCls}`}
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Teléfono tutor
              <input
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                className={`mt-1 ${inputCls}`}
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Padre/tutor
              <input
                value={padreTutor}
                onChange={(e) => setPadreTutor(e.target.value)}
                className={`mt-1 ${inputCls}`}
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase">
              Segundo tutor
              <input
                value={padreTutor2}
                onChange={(e) => setPadreTutor2(e.target.value)}
                className={`mt-1 ${inputCls}`}
              />
            </label>
            <label className="text-[9px] font-bold text-gray-400 uppercase sm:col-span-2">
              Teléfono segundo tutor
              <input
                value={padreTutor2Telefono}
                onChange={(e) => setPadreTutor2Telefono(e.target.value)}
                className={`mt-1 ${inputCls}`}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            {MODALIDAD_OPCIONES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setModalidad(m.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                  modalidad === m.id
                    ? 'bg-amber-500 text-white'
                    : 'bg-white text-gray-600 border border-gray-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-4 text-xs text-gray-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={kit}
                onChange={(e) => setKit(e.target.checked)}
                className="rounded border-gray-300 text-amber-600"
              />
              Kit entregado
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={activo}
                onChange={(e) => setActivo(e.target.checked)}
                className="rounded border-gray-300 text-amber-600"
              />
              Activo
            </label>
          </div>
          <button
            type="submit"
            disabled={guardando}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            {guardando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Guardar cambios
          </button>
        </form>
      ) : null}

      <div className="flex flex-wrap items-end gap-2">
        <label className="text-[9px] font-bold text-gray-400 uppercase flex-1 min-w-[180px]">
          Buscar jugador
          <div className="relative mt-1">
            <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Nombre o apellido…"
              className={`pl-8 ${inputCls}`}
            />
          </div>
        </label>
        <button
          type="button"
          onClick={() => void cargar()}
          disabled={!cursoId}
          className="px-3 py-2 rounded-lg border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50 cursor-pointer disabled:opacity-50"
        >
          Actualizar
        </button>
      </div>

      <div className="rounded-xl border border-gray-100 overflow-hidden">
        {!cursoId || loadingCursos ? (
          <p className="text-sm text-gray-400 py-10 text-center">
            {loadingCursos ? 'Cargando cursos…' : 'Selecciona un curso.'}
          </p>
        ) : loading ? (
          <p className="text-sm text-gray-400 py-10 text-center flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Cargando jugadores…
          </p>
        ) : inscritos.length === 0 ? (
          <p className="text-sm text-gray-400 py-10 text-center">Sin jugadores en este curso.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 text-[10px] uppercase tracking-wider text-gray-500 border-b">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Nombre</th>
                  <th className="px-3 py-2 text-left font-medium">Modalidad</th>
                  <th className="px-3 py-2 text-left font-medium">Estatus</th>
                  <th className="px-3 py-2 text-left font-medium">Academia</th>
                  <th className="px-3 py-2 text-left font-medium">Activo</th>
                  <th className="px-3 py-2 text-right font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {inscritos.map((insc) => {
                  const nombreCompleto = `${insc.nombre} ${insc.apellido}`.trim();
                  const yaEnAcademia = Boolean(insc.alumnoId || insc.esAlumnoAcademia);
                  const isActivo = insc.activo !== false;
                  return (
                    <tr
                      key={insc.id}
                      className={`hover:bg-amber-50/40 ${editId === insc.id ? 'bg-amber-50' : ''}`}
                    >
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-gray-900">{nombreCompleto}</p>
                        {insc.telefono ? (
                          <p className="text-[10px] text-gray-400">{insc.telefono}</p>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-gray-600">{insc.modalidadLabel}</td>
                      <td className="px-3 py-2.5 text-gray-600">
                        {labelEstatusPago(insc.estatusPago)}
                      </td>
                      <td className="px-3 py-2.5">
                        {yaEnAcademia ? (
                          <span className="text-[10px] font-bold text-emerald-700">Vinculado</span>
                        ) : (
                          <span className="text-[10px] text-gray-400">No</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`text-[10px] font-black uppercase ${
                            isActivo ? 'text-emerald-700' : 'text-gray-400'
                          }`}
                        >
                          {isActivo ? 'Sí' : 'No'}
                        </span>
                        {!isActivo && insc.bajaRegistro ? (
                          <p className="text-[9px] text-gray-500 mt-0.5">
                            {leyendaResponsableBaja(insc.bajaRegistro)}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          {puedeGestionar && (
                            <button
                              type="button"
                              title="Editar"
                              onClick={() => startEdit(insc)}
                              className="p-1.5 rounded-lg hover:bg-amber-50 text-amber-800 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {puedeAltaAcademia && !yaEnAcademia && isActivo && (
                            <button
                              type="button"
                              title="Inscribir en academia"
                              onClick={() => {
                                setAltaTarget(insc);
                                setAltaGrupoId(gruposSede[0]?.id ?? '');
                              }}
                              className="p-1.5 rounded-lg hover:bg-violet-50 text-violet-700 cursor-pointer"
                            >
                              <GraduationCap className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {altaTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-gray-100 p-5 space-y-4"
          >
            <div className="flex items-start gap-3">
              <span className="flex items-center justify-center w-10 h-10 rounded-xl bg-violet-100 text-violet-700 shrink-0">
                <GraduationCap className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-base font-bold text-gray-900">Inscribir en academia</h3>
                <p className="text-sm text-gray-600 mt-1">
                  ¿Confirmas crear a{' '}
                  <strong>
                    {`${altaTarget.nombre} ${altaTarget.apellido}`.trim()}
                  </strong>{' '}
                  como alumno de academia con los datos de esta inscripción?
                </p>
              </div>
            </div>
            <label className="block text-[9px] font-bold text-gray-400 uppercase">
              Grupo destino *
              <select
                value={altaGrupoId}
                onChange={(e) => setAltaGrupoId(e.target.value)}
                className={`mt-1 ${inputCls}`}
              >
                {gruposSede.length === 0 ? (
                  <option value="">Sin grupos en la sede</option>
                ) : (
                  gruposSede.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.nombre}
                    </option>
                  ))
                )}
              </select>
            </label>
            <p className="text-[11px] text-gray-500">
              Se reutilizará el perfil del curso (tutores, teléfono, etc.) y se vincularán las
              notas de pago del CV al nuevo alumno.
            </p>
            <div className="flex flex-wrap gap-2 justify-end">
              <button
                type="button"
                disabled={altaProcesando}
                onClick={() => {
                  setAltaTarget(null);
                  setAltaGrupoId('');
                }}
                className="px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold text-gray-600 hover:bg-gray-50 cursor-pointer disabled:opacity-60"
              >
                No, cancelar
              </button>
              <button
                type="button"
                disabled={altaProcesando || !altaGrupoId}
                onClick={() => void confirmarAltaAcademia()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {altaProcesando ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <GraduationCap className="w-4 h-4" />
                )}
                Sí, inscribir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
