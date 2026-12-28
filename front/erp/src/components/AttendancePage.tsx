/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { User, Sede, Grupo, Jugador, RegistroAsistencia, EstadoAsistencia, JugadorAsistencia, VentanaEdicionAsistencia } from '../types';
import { ApiService } from '../api';
import {
  canTakeAttendance,
  canUnlockAttendance,
  isSedeLocked,
  resolveInitialSedeId,
} from '../utils/roles';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import { mensajeVentanaAsistencia } from '../utils/horariosEntrenamiento';
import {
  normalizarEstadoBinario,
  formatFechaColumna,
  mesLabelFromFecha,
  buildHistorialMap,
  fechasHistorialOrdenadas,
  type EstadoBinario,
} from '../utils/asistenciaHistorial';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Users, MapPin, Calendar, Search, Save, Lock, Unlock, CheckSquare,
  UserX, SlidersHorizontal, ClipboardCheck, UserRound, UserPlus, Trash2, Plus, X, Clock
} from 'lucide-react';
import AlumnoAvatar from './AlumnoAvatar';

type AsistenciaLocal = { estado: EstadoBinario | null; notas: string };

interface AttendancePageProps {
  user: User;
}

export default function AttendancePage({ user }: AttendancePageProps) {
  const soloConsulta = !canTakeAttendance(user);
  const puedeDesbloquear = canUnlockAttendance(user);
  const sedeLocked = isSedeLocked(user);

  // Catalogs
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [jugadores, setJugadores] = useState<Jugador[]>([]);
  const [jugadoresMuestra, setJugadoresMuestra] = useState<Jugador[]>([]);

  // Alta de jugador muestra (clase de prueba)
  const [showMuestraForm, setShowMuestraForm] = useState(false);
  const [muestraNombre, setMuestraNombre] = useState('');
  const [muestraApellido, setMuestraApellido] = useState('');
  const [muestraTelefono, setMuestraTelefono] = useState('');
  const [muestraTutor, setMuestraTutor] = useState('');
  const [savingMuestra, setSavingMuestra] = useState(false);

  // Selected state filters
  const [selectedSedeId, setSelectedSedeId] = useState<string>('');
  const [selectedGrupoId, setSelectedGrupoId] = useState<string>('');
  const [fecha, setFecha] = useState<string>(() => {
    const today = new Date();
    const tzoffset = today.getTimezoneOffset() * 60000;
    const localISOTime = (new Date(today.getTime() - tzoffset)).toISOString().slice(0, 10);
    return localISOTime;
  });

  // Active attendance state
  const [attendanceMap, setAttendanceMap] = useState<Record<string, AsistenciaLocal>>({});
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [lockMeta, setLockMeta] = useState<{ por?: string; en?: string }>({});
  const [claseId, setClaseId] = useState<string | null>(null);
  const [ventana, setVentana] = useState<VentanaEdicionAsistencia | null>(null);

  // Historial del mes
  const [historial, setHistorial] = useState<RegistroAsistencia[]>([]);
  const [loadingHistorial, setLoadingHistorial] = useState(false);
  const [historialRefreshKey, setHistorialRefreshKey] = useState(0);

  // Search & Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [posFiltro, setPosFiltro] = useState<string>('todos');

  // Load state and messaging
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [loadingPlayers, setLoadingPlayers] = useState(false);
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [actionMessage, setActionMessage] = useState<{ text: string; type: 'success' | 'all' | 'error' } | null>(null);
  const [showRecordatorioPaseLista, setShowRecordatorioPaseLista] = useState(false);

  const sedesVisibles = useMemo(() => sedes, [sedes]);
  const edicionBloqueada =
    soloConsulta ||
    isLocked ||
    (ventana != null ? !ventana.editable : true);
  const avisoVentana = useMemo(() => mensajeVentanaAsistencia(ventana), [ventana]);
  const claveRecordatorioPaseLista = useMemo(
    () => (selectedGrupoId && fecha ? `pase-lista-aviso:${selectedGrupoId}:${fecha}` : null),
    [selectedGrupoId, fecha]
  );

  // Load catalogs on init
  useEffect(() => {
    const loadCatalogs = async () => {
      setLoadingCatalog(true);
      try {
        const listSedes = await cargarSedesOperativas(user);
        setSedes(listSedes);

        const initialSede = resolveInitialSedeId(user, listSedes);

        if (sedeLocked && user.sedeId && listSedes.length === 0) {
          showMsg('Tu sede está inactiva. Contacta al administrador.', 'error');
        }

        setSelectedSedeId(initialSede);
      } catch (e) {
        console.error('Error loading catalogues', e);
        showMsg('Error cargando sedes desde el catálogo API.', 'error');
      } finally {
        setLoadingCatalog(false);
      }
    };
    loadCatalogs();
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load groups when selectedSedeId changes
  useEffect(() => {
    if (!selectedSedeId) return;

    const loadGrupos = async () => {
      try {
        const listGrupos = await ApiService.getGrupos(selectedSedeId);
        setGrupos(listGrupos);
        if (listGrupos.length > 0) {
          setSelectedGrupoId(listGrupos[0].id);
        } else {
          setSelectedGrupoId('');
          setJugadores([]);
          setAttendanceMap({});
        }
      } catch (e) {
        console.error('Error loading grupos', e);
        showMsg('Error al conectar grupos de esta sede.', 'error');
      }
    };
    loadGrupos();
  }, [selectedSedeId]);

  // Load players and existing attendance record when selectedGrupoId or date changes
  useEffect(() => {
    if (!selectedGrupoId || !fecha) {
      setJugadores([]);
      setJugadoresMuestra([]);
      setAttendanceMap({});
      setIsLocked(false);
      setVentana(null);
      setClaseId(null);
      return;
    }

    const loadPlayersAndAttendance = async () => {
      setLoadingPlayers(true);
      setErrorState(null);
      try {
        // 1. Alumnos del grupo con foto (operación / cancha)
        let listJugadores: Jugador[];
        try {
          listJugadores = await ApiService.getAlumnosOperacion(selectedGrupoId);
        } catch {
          listJugadores = await ApiService.getJugadores(selectedGrupoId);
        }

        // 1b. Jugadores de clase muestra (prueba) del grupo
        const listMuestra = await ApiService.getAlumnosPrueba({ grupoId: selectedGrupoId }).catch(
          () => [] as Jugador[]
        );

        // El endpoint de operación ya incluye a los jugadores muestra; los
        // excluimos de la lista regular para no duplicarlos (provocaba el error
        // "Jugadores no pertenecen al grupo o no existen" al guardar).
        const idsMuestra = new Set(listMuestra.map((m) => m.id));
        const listRegulares = listJugadores.filter((j) => !idsMuestra.has(j.id));
        setJugadores(listRegulares);
        setJugadoresMuestra(listMuestra);

        // 2. Clear pre-existing
        const initialMap: Record<string, AsistenciaLocal> = {};
        [...listRegulares, ...listMuestra].forEach((j) => {
          initialMap[j.id] = { estado: null, notas: '' };
        });

        // 3. Fetch past attendance and editing window from server
        const consulta = await ApiService.getAsistencia(selectedGrupoId, fecha);
        const registroExistente = consulta.registro;
        setVentana(consulta.ventana);

        if (registroExistente) {
          registroExistente.jugadores.forEach(jAsist => {
            if (initialMap[jAsist.jugadorId]) {
              initialMap[jAsist.jugadorId] = {
                estado: normalizarEstadoBinario(jAsist.estado),
                notas: jAsist.notas || ''
              };
            }
          });
          setIsLocked(registroExistente.bloqueado);
          setClaseId(registroExistente.id || null);
          setLockMeta({
            por: registroExistente.creadoPor,
            en: registroExistente.bloqueadoEn ? new Date(registroExistente.bloqueadoEn).toLocaleTimeString() : undefined
          });
        } else {
          setIsLocked(false);
          setClaseId(null);
          setLockMeta({});
        }

        setAttendanceMap(initialMap);
      } catch (err: any) {
        console.error('Error loading player list or attendance history', err);
        showMsg('Error de carga de jugadores. Mostrando plantilla local.', 'all');
      } finally {
        setLoadingPlayers(false);
      }
    };

    loadPlayersAndAttendance();
  }, [selectedGrupoId, fecha]);

  useEffect(() => {
    if (!selectedGrupoId || !fecha) return;
    const tick = () => {
      void ApiService.getAsistencia(selectedGrupoId, fecha).then((c) => setVentana(c.ventana));
    };
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, [selectedGrupoId, fecha]);

  // Recordatorio al entrenador mientras esté en horario y aún no pase lista.
  useEffect(() => {
    if (soloConsulta || loadingPlayers || !claveRecordatorioPaseLista) {
      setShowRecordatorioPaseLista(false);
      return;
    }
    if (!ventana?.enHorarioEntrenamiento || isLocked) {
      setShowRecordatorioPaseLista(false);
      return;
    }

    const leerDismissUntil = () => {
      try {
        const raw = sessionStorage.getItem(claveRecordatorioPaseLista);
        if (!raw) return 0;
        const n = Number(raw);
        return Number.isFinite(n) ? n : 0;
      } catch {
        return 0;
      }
    };

    const evaluar = () => {
      if (Date.now() < leerDismissUntil()) {
        setShowRecordatorioPaseLista(false);
        return;
      }
      setShowRecordatorioPaseLista(true);
    };

    evaluar();
    const id = window.setInterval(evaluar, 30_000);
    return () => window.clearInterval(id);
  }, [
    soloConsulta,
    loadingPlayers,
    claveRecordatorioPaseLista,
    ventana?.enHorarioEntrenamiento,
    isLocked,
  ]);

  const cerrarRecordatorioPaseLista = useCallback(
    (posponerMinutos = 10) => {
      if (claveRecordatorioPaseLista) {
        try {
          sessionStorage.setItem(
            claveRecordatorioPaseLista,
            String(Date.now() + posponerMinutos * 60_000)
          );
        } catch {
          /* ignore */
        }
      }
      setShowRecordatorioPaseLista(false);
    },
    [claveRecordatorioPaseLista]
  );

  // Cargar historial del mes para columnas de días anteriores
  useEffect(() => {
    if (!selectedGrupoId || !fecha) {
      setHistorial([]);
      return;
    }

    const mes = fecha.slice(0, 7);
    const loadHistorial = async () => {
      setLoadingHistorial(true);
      try {
        const registros = await ApiService.getHistorialAsistencia(selectedGrupoId, mes);
        setHistorial(registros);
      } catch (err) {
        console.error('Error loading attendance history', err);
      } finally {
        setLoadingHistorial(false);
      }
    };
    loadHistorial();
  }, [selectedGrupoId, fecha, historialRefreshKey]);

  const refreshHistorial = useCallback(() => {
    setHistorialRefreshKey((k) => k + 1);
  }, []);

  const recargarMuestra = useCallback(async () => {
    if (!selectedGrupoId) return;
    const lista = await ApiService.getAlumnosPrueba({ grupoId: selectedGrupoId }).catch(
      () => [] as Jugador[]
    );
    setJugadoresMuestra(lista);
    // Evita que un jugador muestra quede duplicado en la lista regular.
    const idsMuestra = new Set(lista.map((m) => m.id));
    setJugadores((prev) => prev.filter((j) => !idsMuestra.has(j.id)));
    setAttendanceMap((prev) => {
      const updated = { ...prev };
      lista.forEach((j) => {
        if (!updated[j.id]) updated[j.id] = { estado: null, notas: '' };
      });
      return updated;
    });
  }, [selectedGrupoId]);

  // Helpers
  const setErrorState = (txt: string | null) => {
    if (txt) {
      setActionMessage({ text: txt, type: 'error' });
    } else {
      setActionMessage(null);
    }
  };

  const showMsg = (text: string, type: 'success' | 'all' | 'error') => {
    setActionMessage({ text, type });
    setTimeout(() => {
      setActionMessage(null);
    }, 5000);
  };

  // Change individual player attendance
  const handleStatusChange = (jugadorId: string, nuevoEstado: EstadoBinario) => {
    if (edicionBloqueada) {
      if (soloConsulta) {
        showMsg('Modo consulta: los administradores solo pueden visualizar la asistencia.', 'all');
      } else if (avisoVentana) {
        showMsg(avisoVentana, 'all');
      } else {
        showMsg('¡Atención! Este registro está bloqueado para edición.', 'all');
      }
      return;
    }
    setAttendanceMap((prev) => ({
      ...prev,
      [jugadorId]: {
        estado: nuevoEstado,
        notas: prev[jugadorId]?.notas ?? '',
      },
    }));
  };

  // Change individual player notes
  const handleNotasChange = (jugadorId: string, notas: string) => {
    if (edicionBloqueada) return;
    setAttendanceMap((prev) => ({
      ...prev,
      [jugadorId]: {
        estado: prev[jugadorId]?.estado ?? null,
        notas,
      },
    }));
  };

  // Mark all players with one click (Mass helper)
  const handleMarkAll = (estado: EstadoBinario) => {
    if (edicionBloqueada) return;
    setAttendanceMap(prev => {
      const updated = { ...prev };
      [...filteredJugadores, ...filteredMuestra].forEach((j) => {
        updated[j.id] = { estado, notas: updated[j.id]?.notas ?? '' };
      });
      return updated;
    });
    showMsg(`Se marcaron todos como: ${estado === 'presente' ? 'PRESENTE' : 'FALTA'}`, 'success');
  };

  // Registrar un jugador de clase muestra (prueba)
  const handleAgregarMuestra = async () => {
    if (soloConsulta) {
      showMsg('Modo consulta: no puedes agregar jugadores muestra.', 'all');
      return;
    }
    if (!selectedGrupoId) {
      showMsg('Selecciona un grupo antes de agregar un jugador muestra.', 'error');
      return;
    }
    if (!muestraNombre.trim() || !muestraApellido.trim()) {
      showMsg('Nombre y apellido del jugador muestra son obligatorios.', 'error');
      return;
    }
    setSavingMuestra(true);
    try {
      await ApiService.crearAlumnoPrueba({
        nombre: muestraNombre.trim(),
        apellido: muestraApellido.trim(),
        grupoId: selectedGrupoId,
        telefono: muestraTelefono.trim() || undefined,
        padreTutor: muestraTutor.trim() || undefined,
      });
      setMuestraNombre('');
      setMuestraApellido('');
      setMuestraTelefono('');
      setMuestraTutor('');
      setShowMuestraForm(false);
      await recargarMuestra();
      showMsg('Jugador muestra agregado correctamente.', 'success');
    } catch (err: any) {
      showMsg(err?.message || 'No se pudo agregar el jugador muestra.', 'error');
    } finally {
      setSavingMuestra(false);
    }
  };

  const handleEliminarMuestra = async (jugador: Jugador) => {
    if (soloConsulta) return;
    const ok = window.confirm(
      `¿Quitar al jugador muestra "${jugador.nombre}" de la lista?`
    );
    if (!ok) return;
    try {
      await ApiService.eliminarAlumnoPrueba(jugador.id);
      setAttendanceMap((prev) => {
        const updated = { ...prev };
        delete updated[jugador.id];
        return updated;
      });
      await recargarMuestra();
      showMsg('Jugador muestra eliminado.', 'success');
    } catch (err: any) {
      showMsg(err?.message || 'No se pudo eliminar el jugador muestra.', 'error');
    }
  };

  // SUBMIT & LOCK ATTENDANCE FLOW
  const handleSaveAndLock = async () => {
    if (soloConsulta) {
      showMsg('Los administradores no pueden pasar lista. Solo consulta.', 'error');
      return;
    }
    if (ventana && !ventana.editable) {
      showMsg(avisoVentana || 'No se puede guardar fuera del horario de entrenamiento.', 'error');
      return;
    }
    const listaCompleta = [...jugadores, ...jugadoresMuestra];
    if (!selectedGrupoId || listaCompleta.length === 0) {
      showMsg('No hay jugadores disponibles para registrar asistencia.', 'error');
      return;
    }

    const sinMarcar = listaCompleta.filter((j) => !attendanceMap[j.id]?.estado);
    if (sinMarcar.length > 0) {
      showMsg(
        `Marca presente o falta para todos los alumnos (${sinMarcar.length} pendiente${sinMarcar.length === 1 ? '' : 's'}).`,
        'error'
      );
      return;
    }

    setSavingAttendance(true);
    setErrorState(null);

    const vistos = new Set<string>();
    const arrayJugadores: JugadorAsistencia[] = listaCompleta
      .filter((j) => {
        if (vistos.has(j.id)) return false;
        vistos.add(j.id);
        return true;
      })
      .map((j) => ({
        jugadorId: j.id,
        estado: attendanceMap[j.id]!.estado as EstadoAsistencia,
        notas: attendanceMap[j.id]?.notas || undefined,
      }));

    try {
      const payload = {
        grupoId: selectedGrupoId,
        fecha,
        creadoPor: user.nombre,
        jugadores: arrayJugadores,
        bloqueado: true // Permanently Locks Edit on Save according to requirements
      };

      const result = await ApiService.guardarAsistencia(payload);
      setIsLocked(true);
      setShowRecordatorioPaseLista(false);
      setClaseId(result.id || null);
      setLockMeta({
        por: result.creadoPor,
        en: result.bloqueadoEn ? new Date(result.bloqueadoEn).toLocaleTimeString() : new Date().toLocaleTimeString()
      });
      const consulta = await ApiService.getAsistencia(selectedGrupoId, fecha);
      setVentana(consulta.ventana);
      showMsg('¡Asistencia guardada y registro bloqueado!', 'success');
      refreshHistorial();
    } catch (err: any) {
      showMsg(err?.message || 'Error al guardar. Verifica la conexión con tu puerto Swagger 3012.', 'error');
    } finally {
      setSavingAttendance(false);
    }
  };

  // Desbloquear: PATCH /asistencia/:claseId/bloqueo { bloqueado: false }
  // Dentro de horario (ventana.puedeDesbloquear) o admin (puedeDesbloquear).
  const handleDesbloquear = async () => {
    if (!ventana?.puedeDesbloquear && !puedeDesbloquear) {
      showMsg(
        avisoVentana || 'No se puede desbloquear fuera del horario de entrenamiento.',
        'error'
      );
      return;
    }

    if (!claseId) {
      showMsg('Aún no hay un registro guardado para desbloquear.', 'error');
      return;
    }

    const confirmation = window.confirm(
      ventana?.puedeDesbloquear
        ? '¿Desea desbloquear este registro de asistencia?\n\nPodrás editarlo mientras dure el horario de entrenamiento.'
        : '¿Desea desbloquear este registro de asistencia?\n\nEl entrenador o coordinador podrá editarlo nuevamente.'
    );
    if (!confirmation) return;

    setSavingAttendance(true);
    try {
      await ApiService.setBloqueoAsistencia(claseId, false);
      setIsLocked(false);
      setLockMeta({});
      const consulta = await ApiService.getAsistencia(selectedGrupoId, fecha);
      setVentana(consulta.ventana);
      if (consulta.registro) {
        setIsLocked(consulta.registro.bloqueado);
        setClaseId(consulta.registro.id || claseId);
      }
      showMsg(
        ventana?.puedeDesbloquear
          ? 'Registro desbloqueado. Puedes editarlo durante el horario de entrenamiento.'
          : 'Registro desbloqueado. El entrenador o coordinador asignado puede volver a editarlo.',
        'success'
      );
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo desbloquear el registro.', 'error');
    } finally {
      setSavingAttendance(false);
    }
  };

  // Calculate Metrics (incluye jugadores muestra)
  const metrics = useMemo(() => {
    const counts = { presente: 0, ausente: 0, sinMarcar: 0 };
    const lista = [...jugadores, ...jugadoresMuestra];
    lista.forEach((j) => {
      const st = attendanceMap[j.id]?.estado;
      if (st === 'presente') counts.presente++;
      else if (st === 'ausente') counts.ausente++;
      else counts.sinMarcar++;
    });
    const marcados = counts.presente + counts.ausente;
    return {
      ...counts,
      total: lista.length,
      porcentaje:
        marcados > 0 ? Math.round((counts.presente / marcados) * 100) : 0,
    };
  }, [jugadores, jugadoresMuestra, attendanceMap]);

  const fechasHistorial = useMemo(
    () => fechasHistorialOrdenadas(historial, fecha),
    [historial, fecha]
  );

  const historialPorFecha = useMemo(
    () => buildHistorialMap(historial, fecha),
    [historial, fecha]
  );

  const mesLabel = useMemo(() => mesLabelFromFecha(fecha), [fecha]);

  // Filter players based on search and position
  const filtrarLista = useCallback(
    (lista: Jugador[]) =>
      lista.filter((j) => {
        const matchSearch =
          j.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
          j.numero.toString() === searchTerm;
        const matchPos =
          posFiltro === 'todos' || j.posicion.toLowerCase() === posFiltro.toLowerCase();
        return matchSearch && matchPos;
      }),
    [searchTerm, posFiltro]
  );

  const filteredJugadores = useMemo(() => filtrarLista(jugadores), [jugadores, filtrarLista]);
  const filteredMuestra = useMemo(
    () => filtrarLista(jugadoresMuestra),
    [jugadoresMuestra, filtrarLista]
  );

  const formatFechaEs = (fechaStr: string) => {
    if (!fechaStr) return '';
    const parts = fechaStr.split('-');
    if (parts.length !== 3) return fechaStr;
    const year = parts[0];
    const monthIdx = parseInt(parts[1], 10) - 1;
    const months = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
    return `${parts[2]} ${months[monthIdx] || ''} ${year}`;
  };

  const activeSedeNombre = sedesVisibles.find(s => s.id === selectedSedeId)?.nombre || sedes.find(s => s.id === selectedSedeId)?.nombre || '—';
  const activeGrupoNombre = grupos.find(g => g.id === selectedGrupoId)?.nombre || 'Sub-15 A';

  const renderFilaJugador = (jugador: Jugador, esMuestra: boolean) => {
    const currentVal = attendanceMap[jugador.id] ?? { estado: null, notas: '' };
    const isPresente = currentVal.estado === 'presente';
    const isAusente = currentVal.estado === 'ausente';
    const sinMarcar = currentVal.estado === null;
    const rowBase = esMuestra ? 'bg-amber-50/40' : 'bg-white';
    const rowHover = esMuestra ? 'group-hover:bg-amber-50/70' : 'group-hover:bg-emerald-50/30';
    const avatarBorder = esMuestra ? 'border-amber-300' : 'border-emerald-200';

    return (
      <tr
        id={`player-row-${jugador.id}`}
        key={jugador.id}
        className={`${esMuestra ? 'hover:bg-amber-50/60' : 'hover:bg-emerald-50/30'} transition group`}
      >
        <td className={`sticky left-0 z-10 border border-gray-200 px-1 py-2 text-center font-mono font-bold text-gray-400 ${rowBase} ${rowHover} align-middle w-8`}>
          {jugador.numero.toString().padStart(2, '0')}
        </td>
        <td className={`sticky left-8 z-10 border-y border-l border-gray-200 border-r-0 pl-1.5 pr-0 py-2 ${rowBase} ${rowHover} w-[8.75rem] sm:w-[9.5rem] align-middle`}>
          <div className="flex items-center gap-1.5 min-w-0">
            <AlumnoAvatar
              nombre={jugador.nombre}
              fotoUrl={jugador.fotoUrl}
              size={56}
              className={`border-2 ${avatarBorder} shadow-sm shrink-0`}
            />
            <div className="min-w-0 overflow-hidden">
              <span className="font-bold text-gray-700 block truncate leading-tight text-[11px]">
                {jugador.nombre}
              </span>
              {esMuestra && (
                <span className="inline-flex items-center gap-1 text-[8px] font-black uppercase tracking-wider text-amber-700 bg-amber-100 border border-amber-200 rounded px-1 py-px mt-0.5">
                  Muestra
                </span>
              )}
              {!edicionBloqueada && (
                <input
                  id={`input-notas-${jugador.id}`}
                  type="text"
                  value={currentVal.notas}
                  onChange={(e) => handleNotasChange(jugador.id, e.target.value)}
                  placeholder="Observación..."
                  className="mt-0.5 w-full bg-transparent text-[10px] text-gray-400 outline-none placeholder-gray-300"
                />
              )}
              {edicionBloqueada && currentVal.notas && (
                <span className="text-[10px] text-gray-400 block mt-0.5 truncate">{currentVal.notas}</span>
              )}
            </div>
            {esMuestra && !edicionBloqueada && (
              <button
                type="button"
                title="Quitar jugador muestra"
                onClick={() => handleEliminarMuestra(jugador)}
                className="ml-auto shrink-0 text-red-400 hover:text-red-600 transition cursor-pointer p-0.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </td>
        <td className={`sticky left-[calc(2rem+8.75rem)] sm:left-[calc(2rem+9.5rem)] z-10 border border-gray-200 pl-0 pr-0.5 py-2 ${esMuestra ? 'bg-amber-100/40' : 'bg-betis-green/5'} ${rowHover} w-[2.75rem] text-center align-middle shadow-[4px_0_6px_-2px_rgba(0,0,0,0.06)]`}>
          {edicionBloqueada ? (
            <div className="w-6 h-6 mx-auto border border-gray-300 bg-white flex items-center justify-center rounded">
              {isPresente && (
                <span className="text-betis-green font-bold text-base leading-none">•</span>
              )}
              {isAusente && (
                <span className="text-red-500 font-bold text-sm leading-none">/</span>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-0.5 items-center">
              <button
                type="button"
                id={`btn-asist-${jugador.id}-presente`}
                onClick={() => handleStatusChange(jugador.id, 'presente')}
                className={`w-6 h-5 rounded text-[8px] font-black transition cursor-pointer ${
                  isPresente
                    ? 'bg-betis-green text-white shadow-sm'
                    : sinMarcar
                      ? 'bg-white border border-dashed border-gray-300 text-gray-400 hover:border-betis-green hover:text-betis-green'
                      : 'bg-gray-100 text-gray-400 hover:bg-gray-200'
                }`}
              >
                P
              </button>
              <button
                type="button"
                id={`btn-asist-${jugador.id}-ausente`}
                onClick={() => handleStatusChange(jugador.id, 'ausente')}
                className={`w-6 h-5 rounded text-[8px] font-black transition cursor-pointer ${
                  isAusente
                    ? 'bg-red-500 text-white shadow-sm'
                    : sinMarcar
                      ? 'bg-white border border-dashed border-gray-300 text-gray-400 hover:border-red-400 hover:text-red-500'
                      : 'bg-gray-100 text-gray-400 hover:bg-gray-200'
                }`}
              >
                F
              </button>
            </div>
          )}
        </td>
        {fechasHistorial.map((f) => {
          const estadoHist = historialPorFecha[f]?.[jugador.id];
          return (
            <td key={f} className="border border-gray-200 p-1 text-center bg-gray-50/30">
              <div className="w-6 h-6 mx-auto border border-gray-300 bg-white flex items-center justify-center">
                {estadoHist === 'presente' && (
                  <span className="text-betis-green font-bold text-base leading-none">•</span>
                )}
                {estadoHist === 'ausente' && (
                  <span className="text-red-500 font-bold text-sm leading-none">/</span>
                )}
              </div>
            </td>
          );
        })}
      </tr>
    );
  };

  const totalColumnas = 3 + fechasHistorial.length;

  return (
    <div id="attendance-view" className="w-full mx-auto p-1.5 sm:p-4">
      <div id="phone-shell" className="bg-white shadow-2xl rounded-3xl overflow-hidden flex flex-col border border-gray-100 min-h-[750px] text-neutral-800">
        
        <div className="bg-slate-50 border-b border-slate-200 p-5 sm:p-6 space-y-4">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-slate-600" />
              <span className="font-semibold text-sm text-slate-800">Control operativo</span>
            </div>
            {soloConsulta ? (
              <span id="badge-status-readonly" className="flex items-center gap-1.5 text-[10px] bg-sky-950/80 text-sky-200 px-3 py-1 rounded-full border border-sky-500/30 font-bold uppercase tracking-widest">
                <ClipboardCheck className="w-3 h-3" /> SOLO CONSULTA
              </span>
            ) : edicionBloqueada ? (
              <span id="badge-status-locked" className="flex items-center gap-1.5 text-[10px] bg-red-950/80 text-red-200 px-3 py-1 rounded-full border border-red-500/30 font-bold uppercase tracking-widest">
                <Lock className="w-3 h-3" /> {isLocked ? 'CERRADO' : 'FUERA DE HORARIO'}
              </span>
            ) : (
              <span id="badge-status-edit" className="flex items-center gap-1.5 text-[10px] bg-emerald-950/80 text-emerald-300 px-3 py-1 rounded-full border border-emerald-500/30 font-bold uppercase tracking-widest animate-pulse">
                <Unlock className="w-3 h-3" /> EDICIÓN ABIERTA
              </span>
            )}
          </div>

          {/* Catalog Selection Fields Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-[10px] uppercase font-medium text-slate-500 tracking-wider block">Sede activa</label>
              <div className="relative">
                <MapPin className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                <select
                  id="select-attendance-sede"
                  value={selectedSedeId}
                  onChange={(e) => setSelectedSedeId(e.target.value)}
                  disabled={sedeLocked || sedesVisibles.length <= 1}
                  className="w-full bg-white border border-slate-200 rounded-xl pl-8.5 pr-3 py-2 text-slate-800 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer disabled:opacity-80 disabled:cursor-not-allowed"
                >
                  {loadingCatalog ? (
                    <option>Cargando sedes...</option>
                  ) : (
                    sedesVisibles.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)
                  )}
                </select>
                {sedeLocked && user.sedeId && (
                  <p className="text-[8px] text-slate-500 mt-0.5 font-medium uppercase tracking-wider">
                    Sede fijada a tu asignación
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] uppercase font-medium text-slate-500 tracking-wider block">Grupo / categoría</label>
              <div className="relative">
                <Users className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                <select
                  id="select-attendance-grupo"
                  value={selectedGrupoId}
                  onChange={(e) => setSelectedGrupoId(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl pl-8.5 pr-3 py-2 text-slate-800 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
                  disabled={grupos.length === 0}
                >
                  {grupos.length === 0 ? (
                    <option>Sin grupos</option>
                  ) : (
                    grupos.map(g => <option key={g.id} value={g.id}>{g.nombre}</option>)
                  )}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] uppercase font-medium text-slate-500 tracking-wider block">Fecha control</label>
              <div className="relative">
                <Calendar className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                <input
                  id="input-attendance-fecha"
                  type="date"
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl pl-8.5 pr-2 py-2 text-slate-800 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>

        {/* The Beautiful SPECIFIED "Geometric Balance" Top Brief Banner */}
        <div className="p-6 bg-white border-b border-gray-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex gap-4 items-center">
            <div className="w-1 h-11 bg-slate-900 rounded-full shrink-0" />
            <div>
              <h3 className="text-xl font-semibold text-slate-900 leading-tight">
                {soloConsulta ? 'Consulta de Asistencia' : 'Toma de Asistencia'}
              </h3>
              <p className="text-[11px] text-gray-400 font-bold uppercase tracking-wider mt-0.5">
                Sede: {activeSedeNombre} / Grupo: {activeGrupoNombre}
              </p>
            </div>
          </div>
          <div className="sm:text-right shrink-0">
            <p className="text-[9px] font-bold text-gray-400 uppercase tracking-widest">Fecha de Registro</p>
            <p className="text-lg font-black text-betis-green uppercase">{formatFechaEs(fecha)}</p>
          </div>
        </div>

        {soloConsulta && (
          <div className="bg-sky-50/90 border-b border-sky-100 px-6 py-3 text-xs text-sky-900 flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-sky-600 shrink-0" />
            <span>
              <strong>Modo consulta:</strong> como administrador puedes revisar la asistencia registrada, pero no pasar ni modificar lista.
            </span>
          </div>
        )}

        {avisoVentana && !soloConsulta && (
          <div className="bg-amber-50/90 border-b border-amber-100 px-6 py-3 text-xs text-amber-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{avisoVentana}</span>
            {ventana?.horarioDelDia && (
              <span className="ml-auto text-[10px] font-bold text-amber-700 whitespace-nowrap">
                Horario: {ventana.horarioDelDia.horaInicio} – {ventana.horarioDelDia.horaFin}
                {ventana.usaHorarioGrupo ? ' (grupo)' : ' (sede)'}
              </span>
            )}
          </div>
        )}

        {/* Lock Meta Banner Overlay */}
        {isLocked && (
          <div id="lock-alert-banner" className="bg-red-50/80 border-b border-red-100 px-6 py-3 text-xs text-red-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 leading-snug">
              <Lock className="w-4 h-4 text-red-600 shrink-0 animate-bounce" />
              <span>
                <strong>Asistencia Bloqueada:</strong> Firmada y guardada por{' '}
                <span className="font-bold text-red-900">{lockMeta.por || 'Entrenador'}</span> a las{' '}
                <span className="font-bold text-red-900">{lockMeta.en || '—'}</span>.
              </span>
            </div>

            {(ventana?.puedeDesbloquear || puedeDesbloquear) && (
              <button
                id="btn-admin-unlock"
                onClick={() => void handleDesbloquear()}
                disabled={savingAttendance}
                className="px-3 py-1 bg-white border border-red-250 hover:bg-red-100 text-[10px] font-bold text-red-700 rounded-lg transition shrink-0 cursor-pointer disabled:opacity-50"
              >
                Desbloquear
              </button>
            )}
          </div>
        )}

        {/* Active Notifications banner */}
        <AnimatePresence>
          {actionMessage && (
            <motion.div
              id="attendance-alert"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className={`px-6 py-3 text-xs border-b ${
                actionMessage.type === 'error'
                  ? 'bg-red-50 text-red-850 border-red-100'
                  : actionMessage.type === 'success'
                  ? 'bg-emerald-50 text-emerald-850 border-emerald-100'
                  : 'bg-amber-50 text-amber-850 border-amber-100'
              }`}
            >
              <span>{actionMessage.text}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Resumen presente / falta */}
        <div id="performance-dashboard-bar" className="bg-gray-50/60 p-4 border-b border-gray-100 grid grid-cols-3 gap-3 text-center select-none">
          <div className="bg-white p-2.5 rounded-2xl border border-gray-100 shadow-sm">
            <div className="text-sm text-emerald-600 font-extrabold flex items-center justify-center gap-1">
              <CheckSquare className="w-4 h-4 text-betis-green" /> {metrics.presente}
            </div>
            <div className="text-[10px] text-gray-400 uppercase font-semibold mt-0.5">Presentes</div>
          </div>
          <div className="bg-white p-2.5 rounded-2xl border border-gray-100 shadow-sm">
            <div className="text-sm text-red-500 font-extrabold flex items-center justify-center gap-1">
              <UserX className="w-4 h-4 text-red-500" /> {metrics.ausente}
            </div>
            <div className="text-[10px] text-gray-400 uppercase font-semibold mt-0.5">Faltas</div>
          </div>
          <div className="bg-white p-2.5 rounded-2xl border border-gray-100 shadow-sm">
            <div className="text-sm text-amber-600 font-extrabold flex items-center justify-center gap-1">
              {metrics.sinMarcar}
            </div>
            <div className="text-[10px] text-gray-400 uppercase font-semibold mt-0.5">Sin marcar</div>
          </div>
        </div>

        {/* Search & Fast Position Filters */}
        <div className="p-4 bg-gray-50/30 border-b border-gray-100 flex flex-col gap-3">
          <div className="relative">
            <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-gray-400">
              <Search className="w-4 h-4" />
            </span>
            <input
              id="input-squad-search"
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar jugador por nombre o dorsal de camiseta..."
              className="w-full pl-10 pr-4 py-2 hover:bg-gray-50 bg-white border border-gray-200 rounded-xl text-xs text-neutral-800 focus:outline-none focus:ring-1 focus:ring-betis-green focus:border-betis-green transition placeholder-gray-400"
            />
          </div>

          <div className="flex items-center justify-between text-[11px] flex-wrap gap-2">
            <div className="flex items-center gap-1.5 text-gray-400 font-bold uppercase tracking-wider text-[9px]">
              <SlidersHorizontal className="w-3.5 h-3.5" /> Posición:
            </div>
            <div className="flex gap-1 flex-wrap">
              {['todos', 'portero', 'defensa', 'medio', 'delantero'].map(pos => (
                <button
                  id={`btn-filter-pos-${pos}`}
                  key={pos}
                  onClick={() => setPosFiltro(pos)}
                  className={`px-3 py-1 rounded-full text-[10px] font-bold transition cursor-pointer ${
                    posFiltro === pos 
                      ? 'bg-betis-green text-white font-extrabold shadow-sm' 
                      : 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-100'
                  }`}
                >
                  {pos === 'todos' ? 'Todos' : pos.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Mass Quick Autocompletion triggers when unlocked */}
        {!edicionBloqueada && metrics.total > 0 && (
          <div id="mass-action-control-bar" className="px-6 py-2 bg-gray-50 border-b border-gray-100 flex items-center justify-between text-xs">
            <span className="text-gray-400 font-bold uppercase tracking-wider text-[9px]">Firmar Lote:</span>
            <div className="flex gap-2">
              <button
                id="btn-mass-present"
                onClick={() => handleMarkAll('presente')}
                className="px-3 py-1 bg-emerald-50 border border-emerald-200 text-betis-dark hover:bg-emerald-100 font-bold text-[10px] rounded-lg transition cursor-pointer"
              >
                Poner Presentes a Todos
              </button>
              <button
                id="btn-mass-absent"
                onClick={() => handleMarkAll('ausente')}
                className="px-3 py-1 bg-red-50 border border-red-150 text-red-700 hover:bg-red-100 font-bold text-[10px] rounded-lg transition cursor-pointer"
              >
                Ausentar Todos
              </button>
            </div>
          </div>
        )}

        {/* Alta de jugador muestra (clase de prueba) */}
        {!soloConsulta && selectedGrupoId && (
          <div className="px-4 py-3 bg-amber-50/40 border-b border-amber-100">
            {!showMuestraForm ? (
              <button
                type="button"
                onClick={() => setShowMuestraForm(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-[11px] font-black uppercase tracking-wider transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Agregar jugador muestra
              </button>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-widest text-amber-700 flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5" /> Nuevo jugador muestra
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowMuestraForm(false)}
                    className="text-amber-600 hover:text-amber-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={muestraNombre}
                    onChange={(e) => setMuestraNombre(e.target.value)}
                    placeholder="Nombre *"
                    className="px-3 py-2 rounded-lg border border-amber-200 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-amber-400"
                  />
                  <input
                    type="text"
                    value={muestraApellido}
                    onChange={(e) => setMuestraApellido(e.target.value)}
                    placeholder="Apellido *"
                    className="px-3 py-2 rounded-lg border border-amber-200 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-amber-400"
                  />
                  <input
                    type="text"
                    value={muestraTutor}
                    onChange={(e) => setMuestraTutor(e.target.value)}
                    placeholder="Padre / Tutor"
                    className="px-3 py-2 rounded-lg border border-amber-200 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-amber-400"
                  />
                  <input
                    type="tel"
                    value={muestraTelefono}
                    onChange={(e) => setMuestraTelefono(e.target.value)}
                    placeholder="Teléfono"
                    className="px-3 py-2 rounded-lg border border-amber-200 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-amber-400"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAgregarMuestra}
                  disabled={savingMuestra}
                  className="flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-lg text-[11px] font-black uppercase tracking-wider transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {savingMuestra ? 'Guardando...' : 'Agregar a la lista'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Tabla pase de lista: hoy junto al nombre, historial a la derecha */}
        <div id="players-scroll-container" className="flex-1 overflow-x-auto overflow-y-auto max-h-[480px] bg-white">
          {loadingPlayers ? (
            <div className="flex flex-col items-center justify-center p-14 space-y-3 text-neutral-500">
              <div className="w-9 h-9 rounded-full border-2 border-betis-green border-t-transparent animate-spin" />
              <p className="text-xs font-bold text-gray-400">Consultando cantera...</p>
            </div>
          ) : filteredJugadores.length === 0 && filteredMuestra.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-14 text-center text-neutral-500 space-y-2">
              <UserRound className="w-10 h-10 opacity-20 text-gray-400" />
              <p className="text-xs font-bold text-gray-505">No se tienen registros de jugadores</p>
              <p className="text-[10px] text-gray-400">Verifica que existan convocados asignados a esta división.</p>
            </div>
          ) : (
            <table className="w-full min-w-max border-collapse text-xs">
              <thead className="sticky top-0 z-20">
                {fechasHistorial.length > 0 && (
                  <tr className="bg-emerald-100/80">
                    <th
                      colSpan={3}
                      className="sticky left-0 z-30 border border-gray-200 px-2 py-1 bg-emerald-100/80 text-[9px] font-black uppercase tracking-widest text-betis-dark text-left"
                    >
                      Hoy · {formatFechaColumna(fecha)}
                    </th>
                    <th
                      colSpan={fechasHistorial.length}
                      className="border border-gray-200 px-2 py-1 text-[10px] font-black uppercase tracking-widest text-emerald-900"
                    >
                      Historial {mesLabel}
                    </th>
                  </tr>
                )}
                <tr className="bg-emerald-50 text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                  <th className="sticky left-0 z-30 border border-gray-200 px-1 py-2 w-8 text-center bg-emerald-50">
                    No.
                  </th>
                  <th className="sticky left-8 z-30 border-y border-l border-gray-200 border-r-0 pl-1.5 pr-0 py-2 text-left w-[8.75rem] sm:w-[9.5rem] bg-emerald-50">
                    Alumno
                  </th>
                  <th className="sticky left-[calc(2rem+8.75rem)] sm:left-[calc(2rem+9.5rem)] z-30 border border-gray-200 pl-0 pr-0.5 py-2 text-center w-[2.75rem] bg-betis-green/10 shadow-[4px_0_6px_-2px_rgba(0,0,0,0.08)]">
                    Hoy
                  </th>
                  {fechasHistorial.map((f) => (
                    <th
                      key={f}
                      className="border border-gray-200 px-0.5 py-1 w-9 text-center align-bottom bg-gray-50/80"
                      title={f}
                    >
                      <span
                        className="inline-block text-[9px] font-bold text-gray-500 whitespace-nowrap"
                        style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
                      >
                        {formatFechaColumna(f)}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredJugadores.length > 0 && (
                  <tr className="bg-emerald-50/60">
                    <td
                      colSpan={totalColumnas}
                      className="sticky left-0 z-10 border-y border-gray-200 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-emerald-800"
                    >
                      Jugadores del grupo · {filteredJugadores.length}
                    </td>
                  </tr>
                )}
                {filteredJugadores.map((jugador) => renderFilaJugador(jugador, false))}

                {filteredMuestra.length > 0 && (
                  <tr className="bg-amber-100/70">
                    <td
                      colSpan={totalColumnas}
                      className="sticky left-0 z-10 border-y border-amber-200 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-amber-800 flex items-center gap-1.5"
                    >
                      <UserPlus className="w-3 h-3" /> Jugadores muestra (prueba) · {filteredMuestra.length}
                    </td>
                  </tr>
                )}
                {filteredMuestra.map((jugador) => renderFilaJugador(jugador, true))}
              </tbody>
            </table>
          )}
          {loadingHistorial && fechasHistorial.length === 0 && !loadingPlayers && (
            <p className="text-center text-[10px] text-gray-400 py-2">Cargando historial del mes...</p>
          )}
        </div>

        {/* The Beautiful SPECIFIED "Geometric Balance" Bottom Dashboard controller */}
        <div className="p-6 bg-white border-t border-gray-100 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 mt-auto">
          {/* Circular Dots counters */}
          <div className="flex items-center gap-6 justify-center md:justify-start">
            <div className="flex items-center gap-2">
              <div className="w-3.5 h-3.5 rounded-full bg-betis-green shadow-xs" />
              <span className="text-[11px] font-black text-gray-500 uppercase">Presentes: {metrics.presente}</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3.5 h-3.5 rounded-full bg-red-500 shadow-xs" />
              <span className="text-[11px] font-black text-gray-500 uppercase">Faltas: {metrics.ausente}</span>
            </div>
          </div>

          <div className="flex justify-center gap-3">
            {soloConsulta ? (
              <div className="text-[11px] text-sky-700 font-bold bg-sky-50/70 border border-sky-100 px-4 py-3 rounded-xl flex items-center gap-2">
                <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Vista de solo lectura — selecciona sede, grupo y fecha para consultar</span>
              </div>
            ) : edicionBloqueada ? (
              <div className="text-[11px] text-red-600 font-bold bg-red-50/70 border border-red-100 px-4 py-3 rounded-xl flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isLocked
                    ? 'Bloqueado — desbloquea durante el horario de entrenamiento para editar'
                    : avisoVentana || 'Fuera del horario de entrenamiento'}
                </span>
              </div>
            ) : (
              <button
                id="btn-attendance-save-lock"
                onClick={handleSaveAndLock}
                disabled={
                  savingAttendance || metrics.total === 0 || metrics.sinMarcar > 0
                }
                title={
                  metrics.sinMarcar > 0
                    ? `Faltan ${metrics.sinMarcar} alumno(s) por marcar`
                    : undefined
                }
                className="px-8 py-3.5 bg-betis-green text-white rounded-xl font-black text-sm shadow-lg shadow-green-150 hover:bg-emerald-600 transition cursor-pointer flex items-center gap-2 border-b-4 border-[#098A4D] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Save className="w-4 h-4" />
                {savingAttendance
                  ? 'Guardando...'
                  : metrics.sinMarcar > 0
                    ? `Marcar ${metrics.sinMarcar} pendiente(s)`
                    : 'Guardar y Bloquear'}
              </button>
            )}
          </div>
        </div>
      </div>

      <AnimatePresence>
        {showRecordatorioPaseLista ? (
          <motion.div
            key="recordatorio-pase-lista"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/45"
            role="dialog"
            aria-modal="true"
            aria-labelledby="recordatorio-pase-lista-titulo"
          >
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-100 overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-emerald-100 bg-emerald-50/90 flex items-start gap-3">
                <div className="mt-0.5 rounded-xl bg-white p-2 shadow-sm border border-emerald-100">
                  <ClipboardCheck className="w-5 h-5 text-emerald-700" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2
                    id="recordatorio-pase-lista-titulo"
                    className="text-base font-black text-emerald-950 leading-snug"
                  >
                    Recuerda pasar lista
                  </h2>
                  <p className="text-xs text-emerald-900/80 mt-1 leading-relaxed">
                    Estás en la ventana de pase de lista
                    {ventana?.horarioDelDia
                      ? ` (${ventana.horarioDelDia.horaInicio} – ${ventana.horarioDelDia.horaFin}, ±10 min)`
                      : ''}
                    . Marca asistencia de{' '}
                    <strong className="font-bold">{activeGrupoNombre}</strong> y guarda el
                    registro antes de que cierre.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => cerrarRecordatorioPaseLista(10)}
                  className="shrink-0 rounded-lg p-1.5 text-emerald-800/70 hover:bg-emerald-100 cursor-pointer"
                  aria-label="Cerrar recordatorio"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="px-5 py-4 flex flex-col sm:flex-row gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => cerrarRecordatorioPaseLista(10)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Más tarde
                </button>
                <button
                  type="button"
                  onClick={() => {
                    cerrarRecordatorioPaseLista(15);
                    document
                      .getElementById('btn-attendance-save-lock')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}
                  className="px-4 py-2.5 rounded-xl bg-betis-green text-white text-xs font-black hover:bg-emerald-600 cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  Pasar lista ahora
                </button>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
