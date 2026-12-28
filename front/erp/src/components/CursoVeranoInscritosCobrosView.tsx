/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cobros del curso de verano: búsqueda en toda la sede, cobro operativo con selector de curso,
 * cobro al participante al seleccionarlo.
 */

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { ApiService } from '../api';
import type { AppView, Grupo, User } from '../types';
import type { CursoVerano, ModalidadAsistenciaVerano } from '../api/cursosVeranoMappers';
import type { SeleccionInscritoCurso } from './BuscadorInscritoCursoVerano';
import { cargarSeleccionInscrito } from './BuscadorInscritoCursoVerano';
import BuscadorInscritoCursoVerano from './BuscadorInscritoCursoVerano';
import PanelInscripcionCursoVerano from './PanelInscripcionCursoVerano';
import CursoVeranoIngresoOperativoPanel from './CursoVeranoIngresoOperativoPanel';
import CopiarAlumnosAcademiaCursoPanel from './CopiarAlumnosAcademiaCursoPanel';
import NotasPagoInscritoPanel from './NotasPagoInscritoPanel';
import HistorialPagosTabla, { type FilaHistorialPago } from './HistorialPagosTabla';
import CancelarPagoModal, { type CancelarPagoTarget } from './CancelarPagoModal';
import StepperPagos, { type PasoStepperPagos } from './StepperPagos';
import PasoPostCobroAcciones from './PasoPostCobroAcciones';
import { filasHistorialPagosCursoVerano } from '../api/cursoVeranoExtrasMappers';
import { abrirUltimaNotaPagoPersona } from '../utils/notaPagoPdf';
import { setCatalogoInscritoCvFocus } from '../utils/catalogoFocus';
import { canGestionarJugadores } from '../utils/permisosCatalogo';
import {
  UserPlus,
  GraduationCap,
  Loader2,
  Gift,
  UserRound,
  Sun,
  Search,
  Wallet,
  ArrowLeft,
  Pencil,
} from 'lucide-react';

interface CursoVeranoInscritosCobrosViewProps {
  user: User;
  sedeId: string;
  seleccion: SeleccionInscritoCurso | null;
  onSeleccionar: (sel: SeleccionInscritoCurso | null) => void;
  showMsg?: (text: string, type: 'success' | 'error') => void;
  onCambio?: () => void;
  refreshKey?: number;
  puedeGestionarInscripciones?: boolean;
  puedeRegistrarPagos?: boolean;
  mostrarHistorial?: boolean;
  setView?: (view: AppView) => void;
}

const MODALIDAD_OPCIONES: { id: ModalidadAsistenciaVerano; label: string }[] = [
  { id: 'SEMANAL', label: 'Paga por semana' },
  { id: 'DIARIO', label: 'Paga por día' },
];

export default function CursoVeranoInscritosCobrosView({
  user,
  sedeId,
  seleccion,
  onSeleccionar,
  showMsg,
  onCambio,
  refreshKey = 0,
  puedeGestionarInscripciones = false,
  puedeRegistrarPagos = false,
  mostrarHistorial = true,
  setView,
}: CursoVeranoInscritosCobrosViewProps) {
  const [cursos, setCursos] = useState<CursoVerano[]>([]);
  const [cursoParticipante, setCursoParticipante] = useState<CursoVerano | null>(null);
  const [loadingCursoParticipante, setLoadingCursoParticipante] = useState(false);
  const [gruposSede, setGruposSede] = useState<Grupo[]>([]);

  const [modo, setModo] = useState<'inicio' | 'buscar' | 'nuevo' | 'otros'>('inicio');
  const [paso, setPaso] = useState<PasoStepperPagos>(1);
  const [notasRefreshKey, setNotasRefreshKey] = useState(0);

  const [modoAgregar, setModoAgregar] = useState<'externo' | 'academia'>('externo');
  const [inscribirCursoId, setInscribirCursoId] = useState('');
  const [mostrarExtras, setMostrarExtras] = useState(false);

  const [nombre, setNombre] = useState('');
  const [apellido, setApellido] = useState('');
  const [fechaNac, setFechaNac] = useState('');
  const [telefono, setTelefono] = useState('');
  const [padreTutor, setPadreTutor] = useState('');
  const [padreTutor2, setPadreTutor2] = useState('');
  const [padreTutor2Telefono, setPadreTutor2Telefono] = useState('');
  /** Tras inscribir, conserva familia/contacto y limpia nombre/fecha nac. para dar de alta un hermano. */
  const [agregarHermano, setAgregarHermano] = useState(false);
  const [modalidad, setModalidad] = useState<ModalidadAsistenciaVerano>('SEMANAL');
  const [kitEntregado, setKitEntregado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [cancelarTarget, setCancelarTarget] = useState<CancelarPagoTarget | null>(null);
  // Curso de verano: siempre ofrecer cancelar en historial (requiere clave de gerencia).
  const puedeCancelar = true;

  const [confirmarAltaAcademia, setConfirmarAltaAcademia] = useState(false);
  const [altaGrupoId, setAltaGrupoId] = useState('');
  const [altaProcesando, setAltaProcesando] = useState(false);
  const puedeAltaAcademia =
    puedeGestionarInscripciones && canGestionarJugadores(user);

  useEffect(() => {
    void ApiService.listCursosVerano({ sedeId })
      .then((lista) => {
        const activos = lista.filter((c) => c.activo);
        setCursos(activos);
        if (activos.length > 0) {
          setInscribirCursoId((prev) =>
            prev && activos.some((c) => c.id === prev) ? prev : activos[0].id
          );
        }
      })
      .catch(() => setCursos([]));
  }, [sedeId, refreshKey]);

  useEffect(() => {
    if (!sedeId) {
      setGruposSede([]);
      return;
    }
    void ApiService.getGrupos(sedeId, { soloActivos: true })
      .then((lista) => {
        setGruposSede(lista);
        setAltaGrupoId((prev) =>
          prev && lista.some((g) => g.id === prev) ? prev : lista[0]?.id ?? ''
        );
      })
      .catch(() => setGruposSede([]));
  }, [sedeId]);

  useEffect(() => {
    if (!seleccion) {
      setCursoParticipante(null);
      setConfirmarAltaAcademia(false);
      return;
    }
    const cursoId = seleccion.inscripcion.cursoVeranoId;
    if (!cursoId) {
      setCursoParticipante(null);
      return;
    }
    setLoadingCursoParticipante(true);
    void ApiService.getCursoVerano(cursoId)
      .then(setCursoParticipante)
      .catch(() => setCursoParticipante(null))
      .finally(() => setLoadingCursoParticipante(false));
  }, [seleccion]);

  const irAEditarEnCatalogo = () => {
    if (!seleccion || !cursoParticipante || !setView) return;
    setCatalogoInscritoCvFocus({
      sedeId,
      cursoId: cursoParticipante.id,
      inscripcionId: seleccion.inscripcion.id,
      nombre: `${seleccion.inscripcion.nombre} ${seleccion.inscripcion.apellido}`.trim(),
      cursoNombre: cursoParticipante.nombre,
    });
    setView('gerencia-catalogos');
  };

  const ejecutarAltaAcademia = async () => {
    if (!seleccion || !cursoParticipante || !altaGrupoId) {
      showMsg?.('Selecciona el grupo de academia destino.', 'error');
      return;
    }
    setAltaProcesando(true);
    try {
      const res = await ApiService.altaAcademiaDesdeInscripcion(
        cursoParticipante.id,
        seleccion.inscripcion.id,
        { grupoId: altaGrupoId, vincularNotas: true }
      );
      const insc = {
        ...seleccion.inscripcion,
        ...res.inscripcion,
        cursoVeranoId: res.inscripcion.cursoVeranoId || cursoParticipante.id,
        alumnoId: res.alumnoId || res.inscripcion.alumnoId,
        esAlumnoAcademia: true,
      };
      onSeleccionar(await cargarSeleccionInscrito(cursoParticipante.id, insc));
      setConfirmarAltaAcademia(false);
      onCambio?.();
      showMsg?.(
        res.creado
          ? 'Alumno creado en academia y vinculado a la inscripción.'
          : 'Inscripción vinculada a alumno de academia.',
        'success'
      );
    } catch (err) {
      showMsg?.(
        err instanceof Error ? err.message : 'No se pudo inscribir en academia.',
        'error'
      );
    } finally {
      setAltaProcesando(false);
    }
  };

  const cursoInscribir = cursos.find((c) => c.id === inscribirCursoId) ?? null;

  const abrirCobroInscrito = useCallback(
    async (cursoId: string, insc: Parameters<typeof cargarSeleccionInscrito>[1]) => {
      try {
        const sel = await cargarSeleccionInscrito(cursoId, insc);
        onSeleccionar(sel);
        setPaso(2);
      } catch {
        showMsg?.('Inscrito, pero no se pudo abrir el cobro. Búscalo en el paso 1.', 'error');
      }
    },
    [onSeleccionar, showMsg]
  );

  const inscribirExterno = async (e: FormEvent) => {
    e.preventDefault();
    if (!inscribirCursoId) {
      showMsg?.('Selecciona el curso donde inscribir al participante.', 'error');
      return;
    }
    if (!nombre.trim()) {
      showMsg?.('Escribe al menos el nombre del participante.', 'error');
      return;
    }
    setGuardando(true);
    try {
      const insc = await ApiService.inscribirParticipanteCurso(inscribirCursoId, {
        nombre: nombre.trim(),
        apellido: apellido.trim() || undefined,
        fechaNac: fechaNac.trim() || undefined,
        telefono: telefono.trim() || undefined,
        padreTutor: padreTutor.trim() || undefined,
        padreTutor2: padreTutor2.trim() || undefined,
        padreTutor2Telefono: padreTutor2Telefono.trim() || undefined,
        modalidadAsistencia: modalidad,
        kitBienvenidaEntregado: kitEntregado || undefined,
      });
      onCambio?.();

      if (agregarHermano) {
        // Misma familia: conserva curso, apellido, tutores, teléfonos y modalidad.
        setNombre('');
        setFechaNac('');
        setMostrarExtras(true);
        showMsg?.(
          `${nombre.trim()} inscrito. Escribe el nombre del hermano y vuelve a inscribir.`,
          'success'
        );
        requestAnimationFrame(() => {
          document.getElementById('cv-alta-nombre')?.focus();
        });
      } else {
        setNombre('');
        setApellido('');
        setFechaNac('');
        setTelefono('');
        setPadreTutor('');
        setPadreTutor2('');
        setPadreTutor2Telefono('');
        setKitEntregado(false);
        setAgregarHermano(false);
        showMsg?.('Participante inscrito. Continúa con el cobro.', 'success');
        await abrirCobroInscrito(inscribirCursoId, insc);
      }
    } catch (err) {
      showMsg?.(err instanceof Error ? err.message : 'No se pudo inscribir.', 'error');
    } finally {
      setGuardando(false);
    }
  };

  const inputCls =
    'w-full border-2 border-gray-200 rounded-xl px-4 py-3 text-base focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100';

  const historialFilas = seleccion
    ? filasHistorialPagosCursoVerano(seleccion.historialPagos, {
        precioSemanal: cursoParticipante?.precioSemanal,
        precioDiario: cursoParticipante?.precioDiario,
      })
    : [];

  const recargarSeleccion = useCallback(async () => {
    if (!seleccion || !cursoParticipante) return;
    try {
      onSeleccionar(await cargarSeleccionInscrito(cursoParticipante.id, seleccion.inscripcion));
      onCambio?.();
    } catch {
      /* ignore */
    }
  }, [seleccion, cursoParticipante, onSeleccionar, onCambio]);

  const handleSolicitarCancelarPago = useCallback((fila: FilaHistorialPago) => {
    setCancelarTarget({
      pagoId: fila.pagoIds?.[0] ?? fila.id,
      pagoIds: fila.pagoIds,
      tipo: 'CURSO_VERANO',
      monto: fila.monto,
      fecha: fila.fecha,
      concepto: fila.concepto,
    });
  }, []);

  const handlePagoCancelado = useCallback(
    async (mensaje?: string) => {
      setCancelarTarget(null);
      showMsg?.(mensaje || 'Pago cancelado correctamente.', 'success');
      await recargarSeleccion();
    },
    [showMsg, recargarSeleccion]
  );

  const cursoIdSugerido =
    seleccion?.inscripcion.cursoVeranoId || inscribirCursoId || cursos[0]?.id;

  useEffect(() => {
    if (!seleccion) return;
    if (modo === 'inicio' || modo === 'otros') {
      setModo('buscar');
      setPaso(2);
    } else if (paso === 1) {
      setPaso(2);
    }
  }, [seleccion?.key]);

  const volverInicio = () => {
    setModo('inicio');
    setPaso(1);
    onSeleccionar(null);
  };

  const iniciarModo = (m: 'buscar' | 'nuevo' | 'otros') => {
    onSeleccionar(null);
    setPaso(1);
    setModo(m);
  };

  const imprimirComprobante = async () => {
    if (!seleccion) return;
    try {
      await abrirUltimaNotaPagoPersona({
        inscripcionId: seleccion.inscripcion.id,
        origen: 'CURSO_VERANO',
      });
    } catch (err) {
      showMsg?.(
        err instanceof Error ? err.message : 'No se pudo abrir el comprobante.',
        'error'
      );
    }
  };

  const formNuevoParticipante =
    puedeGestionarInscripciones && cursos.length > 0 ? (
      <div className="rounded-2xl border-2 border-amber-200 bg-gradient-to-br from-amber-50/80 to-white p-4 sm:p-5 space-y-5">
        <div className="rounded-xl bg-amber-50 border border-amber-100 p-4 space-y-2">
          <label className="text-sm font-bold text-amber-900 flex items-center gap-2">
            <Sun className="w-4 h-4" />
            ¿En qué curso se inscribe? *
          </label>
          <select
            value={inscribirCursoId}
            onChange={(e) => setInscribirCursoId(e.target.value)}
            className={inputCls}
          >
            {cursos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>

        <p className="text-sm text-gray-600">
          Elige si es alguien nuevo o si ya está en academia / otro curso de verano.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setModoAgregar('externo')}
            className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 text-center cursor-pointer transition ${
              modoAgregar === 'externo'
                ? 'border-amber-400 bg-amber-50'
                : 'border-gray-100 hover:border-gray-200'
            }`}
          >
            <UserPlus className="w-6 h-6 text-amber-600" />
            <span className="text-sm font-bold text-gray-800">Persona nueva</span>
          </button>
          <button
            type="button"
            onClick={() => setModoAgregar('academia')}
            className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 text-center cursor-pointer transition ${
              modoAgregar === 'academia'
                ? 'border-violet-400 bg-violet-50'
                : 'border-gray-100 hover:border-gray-200'
            }`}
          >
            <GraduationCap className="w-6 h-6 text-violet-600" />
            <span className="text-sm font-bold text-gray-800">Buscar existente</span>
            <span className="text-[10px] text-gray-500">Academia o cursos de verano</span>
          </button>
        </div>

        {modoAgregar === 'externo' ? (
          <form onSubmit={inscribirExterno} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">Nombre *</label>
                <input
                  id="cv-alta-nombre"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder={agregarHermano ? 'Nombre del hermano' : 'Ej. Juan'}
                  className={inputCls}
                  required
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">Apellido</label>
                <input
                  value={apellido}
                  onChange={(e) => setApellido(e.target.value)}
                  placeholder="Ej. Pérez"
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-sm font-medium text-gray-700 block mb-1">
                  Fecha de nacimiento
                </label>
                <input
                  type="date"
                  value={fechaNac}
                  onChange={(e) => setFechaNac(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
            <label className="flex items-start gap-2.5 cursor-pointer text-sm text-gray-700 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5">
              <input
                type="checkbox"
                checked={agregarHermano}
                onChange={(e) => {
                  const on = e.target.checked;
                  setAgregarHermano(on);
                  if (on) setMostrarExtras(true);
                }}
                className="rounded border-gray-300 text-amber-600 w-4 h-4 mt-0.5"
              />
              <span>
                <span className="font-bold text-amber-950 block">Niño con hermano</span>
                <span className="text-xs text-amber-800/90">
                  Conserva familia; limpia nombre y fecha de nacimiento.
                </span>
              </span>
            </label>
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-2">
                ¿Cómo va a pagar el curso?
              </label>
              <div className="flex flex-wrap gap-2">
                {MODALIDAD_OPCIONES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setModalidad(m.id)}
                    className={`px-4 py-2.5 rounded-xl text-sm font-bold cursor-pointer ${
                      modalidad === m.id
                        ? 'bg-amber-500 text-white'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMostrarExtras((v) => !v)}
              className="text-sm font-medium text-amber-700 cursor-pointer"
            >
              {mostrarExtras ? 'Ocultar contacto' : 'Añadir teléfono y tutores (opcional)'}
            </button>
            {mostrarExtras && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  placeholder="Tel. tutor 1"
                  className={inputCls}
                />
                <input
                  value={padreTutor}
                  onChange={(e) => setPadreTutor(e.target.value)}
                  placeholder="Padre / tutor 1"
                  className={inputCls}
                />
                <input
                  value={padreTutor2Telefono}
                  onChange={(e) => setPadreTutor2Telefono(e.target.value)}
                  placeholder="Tel. tutor 2"
                  className={inputCls}
                />
                <input
                  value={padreTutor2}
                  onChange={(e) => setPadreTutor2(e.target.value)}
                  placeholder="Padre / tutor 2"
                  className={inputCls}
                />
              </div>
            )}
            <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-700">
              <input
                type="checkbox"
                checked={kitEntregado}
                onChange={(e) => setKitEntregado(e.target.checked)}
                className="rounded border-gray-300 text-emerald-600 w-4 h-4"
              />
              <Gift className="w-4 h-4" /> Ya se entregó el kit de bienvenida
            </label>
            <button
              type="submit"
              disabled={guardando || !inscribirCursoId}
              className="w-full py-3.5 bg-amber-500 hover:bg-amber-600 text-white text-base font-bold rounded-xl cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {guardando ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <UserPlus className="w-5 h-5" />
              )}
              {agregarHermano ? 'Inscribir y agregar hermano' : 'Inscribir y continuar al cobro'}
            </button>
          </form>
        ) : cursoInscribir ? (
          <CopiarAlumnosAcademiaCursoPanel
            curso={cursoInscribir}
            user={user}
            sedeIdPorDefecto={sedeId}
            showMsg={showMsg}
            compacto
            onCopiados={(detalle) => {
              onCambio?.();
              const alumnoIds = detalle?.alumnoIds ?? [];
              const inscripcionIds = detalle?.inscripcionIds ?? [];
              void (async () => {
                try {
                  const res = await ApiService.getInscripcionesCurso(cursoInscribir.id, {
                    incluirInactivos: false,
                  });
                  const porInscripcion = inscripcionIds.length
                    ? res.inscripciones.find((i) => inscripcionIds.includes(i.id))
                    : null;
                  const porAlumno = alumnoIds.length
                    ? res.inscripciones.find(
                        (i) => i.alumnoId != null && alumnoIds.includes(i.alumnoId)
                      )
                    : null;
                  const insc =
                    porInscripcion ??
                    porAlumno ??
                    [...res.inscripciones].sort((a, b) =>
                      (b.createdAt || '').localeCompare(a.createdAt || '')
                    )[0];
                  if (insc) await abrirCobroInscrito(cursoInscribir.id, insc);
                } catch {
                  /* ignore */
                }
              })();
            }}
          />
        ) : null}
      </div>
    ) : (
      <p className="text-sm text-gray-500 text-center py-6">
        No hay cursos activos o no tienes permiso para inscribir.
      </p>
    );

  if (modo === 'inicio') {
    return (
      <div className="space-y-5 w-full max-w-none p-1 sm:p-0">
        <div>
          <h2 className="text-xl font-bold text-gray-900">¿Qué quieres hacer?</h2>
          <p className="text-sm text-gray-500 mt-1">
            Busca o inscribe un participante para cobrar, u otro ingreso del curso.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => iniciarModo('buscar')}
            className="flex flex-col items-center gap-3 p-6 rounded-2xl border-2 border-amber-200 bg-gradient-to-br from-amber-50 to-white hover:border-amber-400 text-center cursor-pointer transition shadow-sm"
          >
            <Search className="w-8 h-8 text-amber-700" />
            <span className="text-base font-bold text-gray-900">Buscar participante</span>
            <span className="text-xs text-gray-500">Ya inscrito en un curso de la sede</span>
          </button>
          {puedeGestionarInscripciones ? (
            <button
              type="button"
              onClick={() => iniciarModo('nuevo')}
              className="flex flex-col items-center gap-3 p-6 rounded-2xl border-2 border-amber-200 bg-gradient-to-br from-amber-50 to-white hover:border-amber-400 text-center cursor-pointer transition shadow-sm"
            >
              <UserPlus className="w-8 h-8 text-amber-700" />
              <span className="text-base font-bold text-gray-900">Participante nuevo</span>
              <span className="text-xs text-gray-500">Inscribir y cobrar en el mismo flujo</span>
            </button>
          ) : null}
          {puedeRegistrarPagos ? (
            <button
              type="button"
              onClick={() => iniciarModo('otros')}
              className="flex flex-col items-center gap-3 p-6 rounded-2xl border-2 border-gray-200 bg-white hover:border-gray-300 text-center cursor-pointer transition shadow-sm"
            >
              <Wallet className="w-8 h-8 text-gray-600" />
              <span className="text-base font-bold text-gray-900">Otros ingresos</span>
              <span className="text-xs text-gray-500">Cobro operativo del curso (sin inscrito)</span>
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  if (modo === 'otros') {
    return (
      <div className="space-y-4 w-full max-w-none">
        <button
          type="button"
          onClick={volverInicio}
          className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-800 hover:text-amber-950 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver al inicio
        </button>
        <div>
          <h2 className="text-lg font-bold text-gray-900">Otros ingresos del curso</h2>
          <p className="text-sm text-gray-500">Cobro operativo: elige el curso en el formulario.</p>
        </div>
        <CursoVeranoIngresoOperativoPanel
          sedeId={sedeId}
          cursoIdInicial={cursoIdSugerido}
          showMsg={showMsg}
          refreshKey={refreshKey}
          onRegistrado={onCambio}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5 w-full max-w-none">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={volverInicio}
          className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-800 hover:text-amber-950 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Cambiar de opción
        </button>
        <p className="text-xs font-bold uppercase tracking-wide text-gray-400">
          {modo === 'nuevo' ? 'Inscripción + cobro' : 'Buscar + cobro'}
        </p>
      </div>

      <StepperPagos
        pasoActivo={paso}
        acento="verano"
        pasos={[
          {
            id: 1,
            titulo: modo === 'nuevo' ? 'Inscribir' : 'Buscar',
            descripcion: modo === 'nuevo' ? 'Datos del participante' : 'Elegir inscrito',
          },
          { id: 2, titulo: 'Cobro', descripcion: 'Multipagos y descuentos' },
          { id: 3, titulo: 'Listo', descripcion: 'Comprobante e historial' },
        ]}
      />

      {paso === 1 && modo === 'buscar' ? (
        <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
          <h2 className="text-base font-bold text-gray-900">Busca al participante</h2>
          <BuscadorInscritoCursoVerano
            sedeId={sedeId}
            cursoIdReferencia={cursoIdSugerido}
            variant="lista"
            seleccionActual={null}
            onSeleccionar={(sel) => {
              onSeleccionar(sel);
              setPaso(2);
            }}
            refreshKey={refreshKey}
          />
        </section>
      ) : null}

      {paso === 1 && modo === 'nuevo' ? formNuevoParticipante : null}

      {paso === 2 && seleccion ? (
        loadingCursoParticipante || !cursoParticipante ? (
          <p className="text-sm text-gray-400 py-8 flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin" /> Cargando datos del participante…
          </p>
        ) : (
          <section id="cv-cobro-participante" className="space-y-4 scroll-mt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 rounded-xl border-2 border-amber-300 bg-amber-50 px-4 py-3 min-w-0 flex-1">
                <UserRound className="w-6 h-6 text-amber-700 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-base font-bold text-gray-900 truncate">
                    {`${seleccion.inscripcion.nombre} ${seleccion.inscripcion.apellido}`.trim()}
                  </p>
                  <p className="text-sm text-gray-600 truncate">
                    {cursoParticipante.nombre} · {seleccion.inscripcion.modalidadLabel}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 self-center">
                  {puedeGestionarInscripciones && setView ? (
                    <button
                      type="button"
                      title="Editar"
                      onClick={irAEditarEnCatalogo}
                      className="p-1.5 rounded-lg border border-amber-200 bg-white text-amber-900 hover:bg-amber-100 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                  {puedeAltaAcademia &&
                  seleccion.inscripcion.activo !== false &&
                  !seleccion.inscripcion.alumnoId &&
                  !seleccion.inscripcion.esAlumnoAcademia ? (
                    <button
                      type="button"
                      title="Inscribir en academia"
                      onClick={() => setConfirmarAltaAcademia(true)}
                      className="p-1.5 rounded-lg border border-violet-200 bg-white text-violet-700 hover:bg-violet-50 cursor-pointer"
                    >
                      <GraduationCap className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSeleccionar(null);
                  setConfirmarAltaAcademia(false);
                  setPaso(1);
                }}
                className="text-sm font-bold text-amber-800 cursor-pointer hover:underline shrink-0"
              >
                Cambiar participante
              </button>
            </div>

            <PanelInscripcionCursoVerano
              curso={cursoParticipante}
              sedeId={sedeId}
              user={user}
              seleccion={seleccion}
              showMsg={showMsg}
              onRegistrado={() => {
                onCambio?.();
                setNotasRefreshKey((k) => k + 1);
                void recargarSeleccion().then(() => setPaso(3));
              }}
              onSeleccionActualizada={onSeleccionar}
              puedeRegistrar={puedeRegistrarPagos}
              puedeGestionarKit={puedeGestionarInscripciones}
              mostrarHistorial
              mostrarBuscarNotaFolio={false}
            />
          </section>
        )
      ) : null}

      {paso === 2 && !seleccion ? (
        <p className="text-sm text-gray-500 text-center py-8">
          Selecciona o inscribe un participante para continuar al cobro.
        </p>
      ) : null}

      {paso === 3 && seleccion ? (
        <PasoPostCobroAcciones
          nombrePersona={`${seleccion.inscripcion.nombre} ${seleccion.inscripcion.apellido}`.trim()}
          acento="verano"
          onImprimir={imprimirComprobante}
          onCobrarOtraVez={() => setPaso(2)}
          onOtroAlumno={() => {
            onSeleccionar(null);
            setPaso(1);
          }}
        >
          <div className="w-full space-y-4">
            <div>
              <h3 className="text-sm font-bold text-gray-800 mb-2">Notas de pago</h3>
              <NotasPagoInscritoPanel
                inscripcionId={seleccion.inscripcion.id}
                origen="CURSO_VERANO"
                tipoComprobante="PAGO"
                refreshKey={refreshKey + notasRefreshKey + seleccion.key}
              />
            </div>
            {mostrarHistorial ? (
              <HistorialPagosTabla
                mensajeVacio="Aún no hay pagos registrados."
                filas={historialFilas}
                puedeCancelarPagos={puedeCancelar}
                onCancelarPago={handleSolicitarCancelarPago}
              />
            ) : null}
            <CancelarPagoModal
              target={cancelarTarget}
              onClose={() => setCancelarTarget(null)}
              onCancelado={(msg) => void handlePagoCancelado(msg)}
              onError={(msg) => showMsg?.(msg, 'error')}
            />
          </div>
        </PasoPostCobroAcciones>
      ) : null}

      {confirmarAltaAcademia && seleccion ? (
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
                    {`${seleccion.inscripcion.nombre} ${seleccion.inscripcion.apellido}`.trim()}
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
                className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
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
              Se copiará el perfil del curso y se vincularán las notas de pago al nuevo alumno.
            </p>
            <div className="flex flex-wrap gap-2 justify-end">
              <button
                type="button"
                disabled={altaProcesando}
                onClick={() => setConfirmarAltaAcademia(false)}
                className="px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold text-gray-600 hover:bg-gray-50 cursor-pointer disabled:opacity-60"
              >
                No, cancelar
              </button>
              <button
                type="button"
                disabled={altaProcesando || !altaGrupoId}
                onClick={() => void ejecutarAltaAcademia()}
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
      ) : null}
    </div>
  );
}
