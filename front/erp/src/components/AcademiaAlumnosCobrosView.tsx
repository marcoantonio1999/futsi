/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cobros academia con stepper: alumno → cobro → comprobante/historial.
 * También permite ingresos operativos sin alumno.
 */

import { useState, useEffect, useMemo, type FormEvent } from 'react';
import { User, Sede, Grupo, AppView, type Jugador } from '../types';
import { ApiService } from '../api';
import BuscadorAlumnoPagos, {
  cargarSeleccionAlumno,
  type SeleccionAlumnoPagos,
} from './BuscadorAlumnoPagos';
import PanelIngresosUnificado from './PanelIngresosUnificado';
import RegistroContablePanel from './RegistroContablePanel';
import StepperPagos, { type PasoStepperPagos } from './StepperPagos';
import PasoPostCobroAcciones from './PasoPostCobroAcciones';
import NotasPagoInscritoPanel from './NotasPagoInscritoPanel';
import HistorialPagosTabla from './HistorialPagosTabla';
import CancelarPagoModal, { type CancelarPagoTarget } from './CancelarPagoModal';
import { filasHistorialPagosAcademia } from '../utils/buscarAlumnosPagos';
import { abrirUltimaNotaPagoPersona } from '../utils/notaPagoPdf';
import { imprimirEstadoCuentaAlumno } from '../utils/imprimirEstadoCuenta';
import { listarDeudasGrupoAcademia } from '../utils/adeudoTicketAcademia';
import { canGestionarGrupos, canGestionarJugadores } from '../utils/permisosCatalogo';
import { hasPermiso, PERMISO_PAGOS_REGISTRAR } from '../utils/permisos';
import { filterGruposActivos } from '../utils/grupos';
import {
  encontrarJugadorPorNombreEnSede,
  jugadorCoincidente,
  mensajeJugadorYaExiste,
  nombreDePilaJugador,
} from '../utils/jugadorDuplicado';
import AutocompletarNombreJugador from './AutocompletarNombreJugador';
import AltaGrupoAcademiaPanel from './AltaGrupoAcademiaPanel';
import EditarGruposAcademiaPanel from './EditarGruposAcademiaPanel';
import {
  UserPlus,
  Search,
  Wallet,
  Users,
  Loader2,
  ArrowLeft,
  ChevronDown,
  History,
  StickyNote,
  PlusCircle,
  Printer,
  Pencil,
} from 'lucide-react';

type ModoInicio = 'inicio' | 'buscar' | 'nuevo' | 'nuevo-grupo' | 'editar-grupos' | 'otros';

interface AcademiaAlumnosCobrosViewProps {
  user: User;
  sedeId: string;
  sedeNombre?: string;
  sedes: Sede[];
  grupoId: string;
  grupos: Grupo[];
  tarifaMensual: number;
  seleccionAlumno: SeleccionAlumnoPagos | null;
  onSeleccionAlumnoChange: (sel: SeleccionAlumnoPagos | null) => void;
  onGrupoIdChange?: (grupoId: string) => void;
  onGrupoCreado?: (grupo: Grupo) => void;
  onGrupoActualizado?: (grupo: Grupo) => void;
  showMsg: (text: string, type: 'success' | 'error') => void;
  onCambio?: () => void;
  buscadorRefreshKey?: number;
  onAlumnoEstatusActualizado?: (jugadorId: string, estatusPago?: string) => void;
  setView?: (view: AppView) => void;
  /** Desde búsqueda unificada del cajero / catálogo: salta directo al cobro sin menú inicial. */
  modoCobroRapido?: boolean;
  /** Texto del enlace para salir del cobro rápido (p. ej. volver a catálogos). */
  etiquetaSalirCobroRapido?: string;
}

export default function AcademiaAlumnosCobrosView({
  user,
  sedeId,
  sedeNombre,
  sedes,
  grupoId,
  grupos,
  tarifaMensual,
  seleccionAlumno,
  onSeleccionAlumnoChange,
  onGrupoIdChange,
  onGrupoCreado,
  onGrupoActualizado,
  showMsg,
  onCambio,
  buscadorRefreshKey = 0,
  onAlumnoEstatusActualizado,
  setView,
  modoCobroRapido = false,
  etiquetaSalirCobroRapido = 'Buscar otro',
}: AcademiaAlumnosCobrosViewProps) {
  const gruposActivos = filterGruposActivos(grupos);
  const puedeAgregarAlumnos =
    canGestionarJugadores(user) || hasPermiso(user, PERMISO_PAGOS_REGISTRAR);
  const puedeGestionarGrupos = canGestionarGrupos(user);

  const [modo, setModo] = useState<ModoInicio>(() =>
    seleccionAlumno || modoCobroRapido ? 'buscar' : 'inicio'
  );
  const [paso, setPaso] = useState<PasoStepperPagos>(() =>
    seleccionAlumno || modoCobroRapido ? 2 : 1
  );
  const [notasRefreshKey, setNotasRefreshKey] = useState(0);
  const [cancelarTarget, setCancelarTarget] = useState<CancelarPagoTarget | null>(null);

  const [agregarGrupoId, setAgregarGrupoId] = useState('');
  const [nombre, setNombre] = useState('');
  const [apellido, setApellido] = useState('');
  const [fechaNac, setFechaNac] = useState('');
  const [telefono, setTelefono] = useState('');
  const [padreTutor, setPadreTutor] = useState('');
  const [padreTutor2, setPadreTutor2] = useState('');
  const [padreTutor2Telefono, setPadreTutor2Telefono] = useState('');
  const [mostrarExtras, setMostrarExtras] = useState(false);
  const [agregarHermano, setAgregarHermano] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [registradosSede, setRegistradosSede] = useState<Jugador[]>([]);

  useEffect(() => {
    if (modo !== 'nuevo' || !sedeId) return;
    let cancelado = false;
    ApiService.getAlumnos({ sedeId })
      .then((rows) => {
        if (!cancelado) setRegistradosSede(rows);
      })
      .catch(() => {
        if (!cancelado) setRegistradosSede([]);
      });
    return () => {
      cancelado = true;
    };
  }, [modo, sedeId]);

  const duplicadoAlta = useMemo(
    () => (modo === 'nuevo' ? jugadorCoincidente(registradosSede, nombre, apellido) : null),
    [modo, registradosSede, nombre, apellido]
  );

  const nombreGrupo = (grupoIdJugador: string) => {
    const grupo = grupos.find((g) => g.id === grupoIdJugador);
    if (!grupo) return '';
    return grupo.activo === false ? `${grupo.nombre} (inactivo)` : grupo.nombre;
  };

  useEffect(() => {
    if (gruposActivos.length === 0) {
      setAgregarGrupoId('');
      return;
    }
    setAgregarGrupoId((prev) =>
      prev && gruposActivos.some((g) => g.id === prev)
        ? prev
        : grupoId && gruposActivos.some((g) => g.id === grupoId)
          ? grupoId
          : gruposActivos[0].id
    );
  }, [gruposActivos, grupoId]);

  // Si hay selección externa (deudores, etc.), entrar al stepper en cobro.
  useEffect(() => {
    if (!seleccionAlumno) return;
    if (modo === 'inicio' || modo === 'otros') {
      setModo('buscar');
      setPaso(2);
    } else if (paso === 1) {
      setPaso(2);
    }
  }, [seleccionAlumno?.key]);

  // Cobro rápido del hub: nunca mostrar la grilla intermedia de opciones.
  useEffect(() => {
    if (!modoCobroRapido) return;
    setModo('buscar');
    setPaso(2);
  }, [modoCobroRapido]);

  const inputCls =
    'w-full border-2 border-gray-200 rounded-xl px-4 py-3 text-base focus:outline-none focus:border-betis-green focus:ring-2 focus:ring-emerald-100';

  const volverInicio = () => {
    if (modoCobroRapido) {
      onSeleccionAlumnoChange(null);
      return;
    }
    setModo('inicio');
    setPaso(1);
    onSeleccionAlumnoChange(null);
  };

  const iniciarModo = (m: Exclude<ModoInicio, 'inicio'>) => {
    onSeleccionAlumnoChange(null);
    setPaso(1);
    setModo(m);
  };

  const registrarAlumno = async (e: FormEvent) => {
    e.preventDefault();
    if (!agregarGrupoId) {
      showMsg('Selecciona el grupo donde registrar al alumno.', 'error');
      return;
    }
    if (!nombre.trim()) {
      showMsg('Escribe al menos el nombre del alumno.', 'error');
      return;
    }
    if (!padreTutor.trim()) {
      showMsg('El tutor es obligatorio.', 'error');
      return;
    }
    if (!telefono.trim()) {
      showMsg('El teléfono del tutor es obligatorio.', 'error');
      return;
    }
    setGuardando(true);
    try {
      const existente = await encontrarJugadorPorNombreEnSede(
        sedeId,
        nombre.trim(),
        apellido.trim() || undefined
      );
      if (existente) {
        showMsg(mensajeJugadorYaExiste(existente), 'error');
        return;
      }
      const creado = await ApiService.createJugador({
        nombre: nombre.trim(),
        apellido: apellido.trim() || '—',
        grupoId: agregarGrupoId,
        fechaNac: fechaNac.trim() || undefined,
        telefono: telefono.trim(),
        padreTutor: padreTutor.trim(),
        padreTutor2: padreTutor2.trim() || undefined,
        padreTutor2Telefono: padreTutor2Telefono.trim() || undefined,
        estatusPago: 'DEUDOR',
      });
      onGrupoIdChange?.(agregarGrupoId);
      onAlumnoEstatusActualizado?.(creado.id);
      onCambio?.();

      if (agregarHermano) {
        setNombre('');
        setFechaNac('');
        setMostrarExtras(true);
        showMsg(
          `${nombre.trim()} registrado. No. de usuario: ${creado.numeroUsuario ?? '—'}. Escribe el nombre del hermano y vuelve a registrar.`,
          'success'
        );
        requestAnimationFrame(() => {
          document.getElementById('academia-alta-nombre')?.focus();
        });
      } else {
        setNombre('');
        setApellido('');
        setFechaNac('');
        setTelefono('');
        setPadreTutor('');
        setPadreTutor2('');
        setPadreTutor2Telefono('');
        setMostrarExtras(false);
        setAgregarHermano(false);
        showMsg(
          `Alumno registrado. No. de usuario: ${creado.numeroUsuario ?? '—'}. Continúa con el cobro.`,
          'success'
        );

        const grupo = gruposActivos.find((g) => g.id === agregarGrupoId);
        onSeleccionAlumnoChange(
          await cargarSeleccionAlumno({
            jugadorId: creado.id,
            nombre: creado.nombre,
            grupoId: agregarGrupoId,
            grupoNombre: grupo?.nombre ?? '',
            sedeId,
            estatusPago: creado.estatusPago,
          })
        );
        setPaso(2);
      }
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudo registrar el alumno.', 'error');
    } finally {
      setGuardando(false);
    }
  };

  const historialFilas = seleccionAlumno
    ? filasHistorialPagosAcademia(seleccionAlumno.historialPagos)
    : [];

  const imprimirEstadoCuenta = async () => {
    if (!seleccionAlumno) return;
    try {
      const [resumen, deudas] = await Promise.all([
        ApiService.getAdeudosMensualesAlumno(seleccionAlumno.jugadorId).catch(() => null),
        listarDeudasGrupoAcademia(seleccionAlumno.jugadorId).catch(() => []),
      ]);
      imprimirEstadoCuentaAlumno({
        nombreAlumno: seleccionAlumno.nombre,
        grupoNombre: seleccionAlumno.grupoNombre,
        estatusPago: seleccionAlumno.estatusPago,
        resumen,
        historial: historialFilas,
        deudasGrupo: deudas,
        onBloqueoPopup: () =>
          showMsg(
            'Permite ventanas emergentes para imprimir el estado de cuenta.',
            'error'
          ),
      });
    } catch (err) {
      showMsg(
        err instanceof Error ? err.message : 'No se pudo generar el estado de cuenta.',
        'error'
      );
    }
  };

  const imprimirComprobante = async () => {
    if (!seleccionAlumno) return;
    try {
      await abrirUltimaNotaPagoPersona({
        alumnoId: seleccionAlumno.jugadorId,
        origen: 'ACADEMIA',
      });
    } catch (err) {
      showMsg(
        err instanceof Error ? err.message : 'No se pudo abrir el comprobante.',
        'error'
      );
    }
  };

  const recargarSeleccion = async () => {
    if (!seleccionAlumno) return;
    try {
      onSeleccionAlumnoChange(
        await cargarSeleccionAlumno({
          jugadorId: seleccionAlumno.jugadorId,
          nombre: seleccionAlumno.nombre,
          grupoId: seleccionAlumno.grupoId,
          grupoNombre: seleccionAlumno.grupoNombre,
          sedeId: seleccionAlumno.sedeId,
          estatusPago: seleccionAlumno.estatusPago,
          esPrueba: seleccionAlumno.esPrueba,
          activo: seleccionAlumno.activo,
          ligaLocalPerdonada: seleccionAlumno.ligaLocalPerdonada,
        })
      );
      setNotasRefreshKey((k) => k + 1);
    } catch {
      /* ignore */
    }
  };

  if (modoCobroRapido && !seleccionAlumno) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-20 text-sm text-emerald-800">
        <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
        Abriendo cobro del alumno…
      </div>
    );
  }

  if (modo === 'inicio') {
    const opcionesExtra =
      (puedeAgregarAlumnos && gruposActivos.length > 0 ? 1 : 0) +
      (puedeGestionarGrupos ? 2 : 0);
    const columnas =
      opcionesExtra >= 2
        ? 'sm:grid-cols-2 lg:grid-cols-4'
        : opcionesExtra === 1
          ? 'sm:grid-cols-2 max-w-2xl mx-auto'
          : 'max-w-md mx-auto';

    return (
      <div className="space-y-5 w-full max-w-none p-4 sm:p-6">
        <div>
          <h2 className="text-xl font-bold text-gray-900">¿Qué quieres hacer?</h2>
          <p className="text-sm text-gray-500 mt-1">
            Elige buscar o registrar un alumno para cobrar
            {puedeGestionarGrupos ? ', crear o editar grupos' : ''}
            , u otro ingreso de sede.
          </p>
        </div>
        <div className={`grid grid-cols-1 gap-3 ${columnas}`}>
          <button
            type="button"
            onClick={() => iniciarModo('buscar')}
            className="flex flex-col items-center gap-3 p-6 rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50 to-white hover:border-emerald-400 text-center cursor-pointer transition shadow-sm"
          >
            <Search className="w-8 h-8 text-emerald-700" />
            <span className="text-base font-bold text-gray-900">Buscar alumno</span>
            <span className="text-xs text-gray-500 leading-snug">
              Cobrar a alguien que ya está en la academia
            </span>
          </button>
          {puedeAgregarAlumnos && gruposActivos.length > 0 ? (
            <button
              type="button"
              onClick={() => iniciarModo('nuevo')}
              className="flex flex-col items-center gap-3 p-6 rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50 to-white hover:border-emerald-400 text-center cursor-pointer transition shadow-sm"
            >
              <UserPlus className="w-8 h-8 text-emerald-700" />
              <span className="text-base font-bold text-gray-900">Alumno nuevo</span>
              <span className="text-xs text-gray-500 leading-snug">
                Dar de alta y cobrar en el mismo flujo
              </span>
            </button>
          ) : null}
          {puedeGestionarGrupos ? (
            <button
              type="button"
              onClick={() => iniciarModo('nuevo-grupo')}
              className="flex flex-col items-center gap-3 p-6 rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50 to-white hover:border-emerald-400 text-center cursor-pointer transition shadow-sm"
            >
              <PlusCircle className="w-8 h-8 text-emerald-700" />
              <span className="text-base font-bold text-gray-900">Grupo nuevo</span>
              <span className="text-xs text-gray-500 leading-snug">
                {gruposActivos.length === 0
                  ? 'Crea el primer grupo de la sede'
                  : 'Agregar otro grupo a la sede'}
              </span>
            </button>
          ) : null}
          {puedeGestionarGrupos ? (
            <button
              type="button"
              onClick={() => iniciarModo('editar-grupos')}
              className="flex flex-col items-center gap-3 p-6 rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50 to-white hover:border-emerald-400 text-center cursor-pointer transition shadow-sm"
            >
              <Pencil className="w-8 h-8 text-emerald-700" />
              <span className="text-base font-bold text-gray-900">Editar grupos</span>
              <span className="text-xs text-gray-500 leading-snug">
                Nombre y estado activo/inactivo
              </span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => iniciarModo('otros')}
            className="flex flex-col items-center gap-3 p-6 rounded-2xl border-2 border-gray-200 bg-white hover:border-gray-300 text-center cursor-pointer transition shadow-sm"
          >
            <Wallet className="w-8 h-8 text-gray-600" />
            <span className="text-base font-bold text-gray-900">Otros ingresos</span>
            <span className="text-xs text-gray-500 leading-snug">
              Nómina, patrocinios u operativos de sede
            </span>
          </button>
        </div>
        {puedeAgregarAlumnos && gruposActivos.length === 0 && puedeGestionarGrupos ? (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 font-medium">
            No hay grupos activos en esta sede. Crea uno con «Grupo nuevo» antes de registrar
            alumnos.
          </p>
        ) : null}
      </div>
    );
  }

  if (modo === 'nuevo-grupo') {
    const sedeNombre = sedes.find((s) => s.id === sedeId)?.nombre;
    return (
      <div className="space-y-4 w-full max-w-none p-4 sm:p-6">
        <button
          type="button"
          onClick={volverInicio}
          className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-800 hover:text-emerald-950 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Cambiar de opción
        </button>
        <AltaGrupoAcademiaPanel
          sedeId={sedeId}
          sedeNombre={sedeNombre}
          showMsg={showMsg}
          onGrupoCreado={(grupo) => {
            onGrupoCreado?.(grupo);
            onGrupoIdChange?.(grupo.id);
            onCambio?.();
            if (puedeAgregarAlumnos) {
              setAgregarGrupoId(grupo.id);
              setModo('nuevo');
              setPaso(1);
            } else {
              volverInicio();
            }
          }}
        />
      </div>
    );
  }

  if (modo === 'editar-grupos') {
    return (
      <div className="space-y-4 w-full max-w-none p-4 sm:p-6">
        <button
          type="button"
          onClick={volverInicio}
          className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-800 hover:text-emerald-950 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Cambiar de opción
        </button>
        <div>
          <h2 className="text-lg font-bold text-gray-900">Editar grupos</h2>
          <p className="text-sm text-gray-500">Modifica nombre o estado de los grupos de la sede.</p>
        </div>
        <EditarGruposAcademiaPanel
          user={user}
          sedeId={sedeId}
          showMsg={showMsg}
          onGrupoActualizado={(grupo) => {
            onGrupoActualizado?.(grupo);
            onCambio?.();
          }}
        />
      </div>
    );
  }

  if (modo === 'otros') {
    return (
      <div className="space-y-4 w-full max-w-none p-4 sm:p-6">
        <button
          type="button"
          onClick={volverInicio}
          className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-800 hover:text-emerald-950 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver al inicio
        </button>
        <div>
          <h2 className="text-lg font-bold text-gray-900">Otros ingresos de sede</h2>
          <p className="text-sm text-gray-500">Sin alumno: nómina, eventos u otros conceptos.</p>
        </div>
        <RegistroContablePanel
          user={user}
          sedeId={sedeId}
          secciones={['nomina']}
          tarifaReferencia={tarifaMensual}
          mostrarTablasSeccion={false}
          mostrarBarraSuperior={false}
          historialColapsable
          onRegistroGuardado={onCambio}
        />
      </div>
    );
  }

  // Stepper: buscar | nuevo
  return (
    <div className="space-y-5 w-full max-w-none p-4 sm:p-6">
      {!modoCobroRapido ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={volverInicio}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-800 hover:text-emerald-950 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Cambiar de opción
          </button>
          <p className="text-xs font-bold uppercase tracking-wide text-gray-400">
            {modo === 'nuevo' ? 'Alta + cobro' : 'Buscar + cobro'}
          </p>
        </div>
      ) : null}

      {!modoCobroRapido ? (
        <StepperPagos
          pasoActivo={paso}
          acento="academia"
          pasos={[
            {
              id: 1,
              titulo: modo === 'nuevo' ? 'Registrar' : 'Buscar',
              descripcion: modo === 'nuevo' ? 'Datos del alumno' : 'Elegir alumno',
            },
            { id: 2, titulo: 'Cobro', descripcion: 'Multipagos y descuentos' },
            { id: 3, titulo: 'Listo', descripcion: 'Comprobante e historial' },
          ]}
        />
      ) : null}

      {paso === 1 && modo === 'buscar' ? (
        <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
          <h2 className="text-base font-bold text-gray-900">Busca al alumno</h2>
          <p className="text-sm text-gray-500">
            Nombre, apellido o folio NP-/NPU- (abre el historial para cancelar).
          </p>
          <BuscadorAlumnoPagos
            sedeId={sedeId}
            sedes={sedes}
            grupos={grupos}
            variant="lista"
            seleccionActual={null}
            onSeleccionar={(sel) => {
              onGrupoIdChange?.(sel.grupoId);
              onSeleccionAlumnoChange(sel);
              setPaso(2);
            }}
            refreshKey={buscadorRefreshKey}
          />
        </section>
      ) : null}

      {paso === 1 && modo === 'nuevo' ? (
        <section className="rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50/80 to-white p-4 sm:p-5 space-y-4">
          <h2 className="text-base font-bold text-emerald-950">Registrar alumno nuevo</h2>
          <div className="rounded-xl bg-white border border-emerald-100 p-4 space-y-2">
            <label className="text-sm font-bold text-emerald-900 flex items-center gap-2">
              <Users className="w-4 h-4" />
              Grupo *
            </label>
            <select
              value={agregarGrupoId}
              onChange={(e) => setAgregarGrupoId(e.target.value)}
              className={inputCls}
            >
              {gruposActivos.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nombre}
                  {g.categoria ? ` · ${g.categoria}` : ''}
                </option>
              ))}
            </select>
          </div>
          <form onSubmit={(e) => void registrarAlumno(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="academia-alta-nombre" className="text-sm font-medium text-gray-700 block mb-1">
                  Nombre *
                </label>
                <AutocompletarNombreJugador
                  id="academia-alta-nombre"
                  campo="nombre"
                  value={nombre}
                  onChange={setNombre}
                  jugadores={registradosSede}
                  etiquetaGrupo={nombreGrupo}
                  onElegirJugador={(j) => {
                    setNombre(nombreDePilaJugador(j) || j.nombre);
                    setApellido((j.apellido || '').replace(/^—$/, '').trim());
                  }}
                  placeholder={agregarHermano ? 'Nombre del hermano' : 'Escribe para ver registrados'}
                  className={inputCls}
                  required
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">Apellido</label>
                <AutocompletarNombreJugador
                  campo="apellido"
                  value={apellido}
                  onChange={setApellido}
                  jugadores={registradosSede}
                  placeholder="Escribe para ver registrados"
                  className={inputCls}
                />
              </div>
              {duplicadoAlta ? (
                <p
                  role="alert"
                  className="sm:col-span-2 text-sm font-medium text-red-800 bg-red-50 border border-red-200 rounded-xl px-3 py-2"
                >
                  {mensajeJugadorYaExiste(duplicadoAlta)}
                </p>
              ) : null}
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
            <label className="flex items-start gap-2.5 cursor-pointer text-sm text-gray-700 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5">
              <input
                type="checkbox"
                checked={agregarHermano}
                onChange={(e) => {
                  const on = e.target.checked;
                  setAgregarHermano(on);
                  if (on) setMostrarExtras(true);
                }}
                className="rounded border-gray-300 text-emerald-600 w-4 h-4 mt-0.5"
              />
              <span>
                <span className="font-bold text-emerald-950 block">Niño con hermano</span>
                <span className="text-xs text-emerald-800/90">
                  Conserva familia; limpia nombre y fecha de nacimiento.
                </span>
              </span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">Tutor *</label>
                <input
                  value={padreTutor}
                  onChange={(e) => setPadreTutor(e.target.value)}
                  placeholder="Padre / tutor"
                  className={inputCls}
                  required
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">
                  Teléfono del tutor *
                </label>
                <input
                  type="tel"
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  placeholder="Tel. del tutor"
                  className={inputCls}
                  required
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMostrarExtras((v) => !v)}
              className="text-sm font-medium text-emerald-700 cursor-pointer"
            >
              {mostrarExtras ? 'Ocultar segundo tutor' : '+ Segundo tutor (opcional)'}
            </button>
            {mostrarExtras && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  value={padreTutor2}
                  onChange={(e) => setPadreTutor2(e.target.value)}
                  placeholder="Padre / tutor 2"
                  className={inputCls}
                />
                <input
                  value={padreTutor2Telefono}
                  onChange={(e) => setPadreTutor2Telefono(e.target.value)}
                  placeholder="Tel. tutor 2"
                  className={inputCls}
                />
              </div>
            )}
            <button
              type="submit"
              disabled={guardando || !agregarGrupoId || Boolean(duplicadoAlta)}
              className="w-full py-3.5 rounded-xl bg-betis-green hover:bg-emerald-700 text-white font-bold text-base flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {guardando ? <Loader2 className="w-5 h-5 animate-spin" /> : <UserPlus className="w-5 h-5" />}
              {agregarHermano ? 'Registrar y agregar hermano' : 'Registrar y continuar al cobro'}
            </button>
          </form>
        </section>
      ) : null}

      {paso === 2 && seleccionAlumno ? (
        <section className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                onSeleccionAlumnoChange(null);
                setModo('buscar');
                setPaso(1);
              }}
              className="text-sm font-bold text-emerald-800 cursor-pointer hover:underline"
            >
              {modoCobroRapido ? etiquetaSalirCobroRapido : 'Cambiar alumno'}
            </button>
          </div>
          <PanelIngresosUnificado
            user={user}
            sedeId={sedeId}
            sedeNombre={sedeNombre}
            grupoId={grupoId}
            grupos={grupos}
            tarifaMensual={tarifaMensual}
            showMsg={showMsg}
            seleccionAlumno={seleccionAlumno}
            modoCobroRapido={modoCobroRapido}
            onPagoRegistrado={(opts) => {
              onCambio?.();
              if (opts?.precarga) {
                setNotasRefreshKey((k) => k + 1);
                return;
              }
              setNotasRefreshKey((k) => k + 1);
              void recargarSeleccion().then(() => setPaso(3));
            }}
            onAlumnoEstatusActualizado={onAlumnoEstatusActualizado}
            setView={setView}
          />
        </section>
      ) : null}

      {paso === 2 && !seleccionAlumno && !modoCobroRapido ? (
        <p className="text-sm text-gray-500 text-center py-8">
          Selecciona o registra un alumno para continuar al cobro.
        </p>
      ) : null}

      {paso === 3 && seleccionAlumno ? (
        <PasoPostCobroAcciones
          nombrePersona={seleccionAlumno.nombre}
          acento="academia"
          onImprimir={imprimirComprobante}
          onCobrarOtraVez={() => {
            void recargarSeleccion().then(() => setPaso(2));
          }}
          onOtroAlumno={() => {
            onSeleccionAlumnoChange(null);
            setPaso(1);
          }}
        >
          <div className="w-full space-y-2">
            <details className="rounded-xl border border-slate-200 bg-white group overflow-hidden" open>
              <summary className="cursor-pointer list-none flex items-center justify-between gap-2 px-3 py-2.5 select-none bg-slate-50/80 [&::-webkit-details-marker]:hidden">
                <span className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-slate-800">
                  <History className="w-3.5 h-3.5 shrink-0" />
                  Historial de pagos
                </span>
                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              <div className="px-2 pb-3 pt-1 border-t border-slate-100">
                <HistorialPagosTabla
                  filas={historialFilas}
                  puedeCancelarPagos
                  onCancelarPago={(fila) =>
                    setCancelarTarget({
                      pagoId: fila.pagoIds?.[0] ?? fila.id,
                      pagoIds: fila.pagoIds,
                      tipo: 'ACADEMIA',
                      monto: fila.monto,
                      fecha: fila.fecha,
                      concepto: fila.concepto,
                    })
                  }
                  titulo="Historial de pagos / estado de cuenta"
                  accionesExtra={
                    <button
                      type="button"
                      onClick={() => void imprimirEstadoCuenta()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold hover:bg-emerald-100 cursor-pointer"
                      title="Imprimir estado de cuenta en etiquetera 80 mm del alumno"
                    >
                      <Printer className="w-3 h-3" />
                      Imprimir estado de cuenta
                    </button>
                  }
                />
              </div>
            </details>
            <details className="rounded-xl border border-slate-200 bg-white group overflow-hidden">
              <summary className="cursor-pointer list-none flex items-center justify-between gap-2 px-3 py-2.5 select-none bg-slate-50/80 [&::-webkit-details-marker]:hidden">
                <span className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-slate-800">
                  <StickyNote className="w-3.5 h-3.5 shrink-0" />
                  Notas de pago
                </span>
                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              <div className="px-3 pb-3 pt-2 border-t border-slate-100">
                <NotasPagoInscritoPanel
                  alumnoId={seleccionAlumno.jugadorId}
                  origen="ACADEMIA"
                  tipoComprobante="PAGO"
                  refreshKey={notasRefreshKey + seleccionAlumno.key}
                />
              </div>
            </details>
            <CancelarPagoModal
              target={cancelarTarget}
              onClose={() => setCancelarTarget(null)}
              onCancelado={(msg) => {
                setCancelarTarget(null);
                showMsg(msg || 'Pago cancelado.', 'success');
                void recargarSeleccion();
                onCambio?.();
              }}
              onError={(msg) => showMsg(msg, 'error')}
            />
          </div>
        </PasoPostCobroAcciones>
      ) : null}
    </div>
  );
}
