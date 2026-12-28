/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Catálogo: horarios de entrenamiento por sede o por grupo (override).
 */

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { Sede, Grupo } from '../../types';
import { ApiService } from '../../api';
import type {
  DiaSemana,
  HorarioEntrenamientoPayload,
  HorariosEntrenamientoConsulta,
} from '../../api/horariosEntrenamientoMappers';
import { leyendaResponsableBaja } from '../../utils/activoEstado';
import { DIAS_SEMANA, etiquetaDiaSemana } from '../../utils/horariosEntrenamiento';
import { Clock, Plus, Save, Trash2, Loader2, Building2, Users } from 'lucide-react';

interface HorariosEntrenamientoPanelProps {
  sedes: Sede[];
  grupos: Grupo[];
  sedeId: string;
  puedeGestionar: boolean;
  showMsg: (text: string, type: 'success' | 'error') => void;
}

type Alcance = 'sede' | 'grupo';

interface FilaHorario extends HorarioEntrenamientoPayload {
  key: string;
}

function nuevaFila(): FilaHorario {
  return {
    key: `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    diaSemana: 'LUNES',
    horaInicio: '18:00',
    horaFin: '20:00',
  };
}

export default function HorariosEntrenamientoPanel({
  sedes,
  grupos,
  sedeId,
  puedeGestionar,
  showMsg,
}: HorariosEntrenamientoPanelProps) {
  const [alcance, setAlcance] = useState<Alcance>('sede');
  const [grupoId, setGrupoId] = useState('');
  const [filas, setFilas] = useState<FilaHorario[]>([nuevaFila()]);
  const [usaHorarioGrupo, setUsaHorarioGrupo] = useState(false);
  const [loading, setLoading] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [bajasRecientes, setBajasRecientes] = useState<
    NonNullable<HorariosEntrenamientoConsulta['bajasRecientes']>
  >([]);

  const gruposSede = grupos.filter((g) => g.sedeId === sedeId && g.activo !== false);

  useEffect(() => {
    if (gruposSede.length > 0 && !grupoId) {
      setGrupoId(gruposSede[0].id);
    } else if (gruposSede.length === 0) {
      setGrupoId('');
    } else if (!gruposSede.some((g) => g.id === grupoId)) {
      setGrupoId(gruposSede[0]?.id ?? '');
    }
  }, [gruposSede, grupoId]);

  const cargar = useCallback(async () => {
    if (alcance === 'sede' && !sedeId) {
      setFilas([nuevaFila()]);
      setBajasRecientes([]);
      return;
    }
    if (alcance === 'grupo' && !grupoId) {
      setFilas([nuevaFila()]);
      setBajasRecientes([]);
      return;
    }
    setLoading(true);
    try {
      const res = await ApiService.getHorariosEntrenamiento(
        alcance === 'grupo' ? { grupoId } : { sedeId }
      );
      setUsaHorarioGrupo(res.usaHorarioGrupo === true);
      setBajasRecientes(res.bajasRecientes ?? []);
      const lista =
        res.horarios.length > 0
          ? res.horarios.map((h, i) => ({
              key: h.id ?? `loaded-${i}`,
              diaSemana: h.diaSemana,
              horaInicio: h.horaInicio,
              horaFin: h.horaFin,
            }))
          : [nuevaFila()];
      setFilas(lista);
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudieron cargar los horarios.', 'error');
      setFilas([nuevaFila()]);
    } finally {
      setLoading(false);
    }
  }, [alcance, sedeId, grupoId, showMsg]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const actualizarFila = (key: string, patch: Partial<FilaHorario>) => {
    setFilas((prev) => prev.map((f) => (f.key === key ? { ...f, ...patch } : f)));
  };

  const eliminarFila = (key: string) => {
    setFilas((prev) => (prev.length <= 1 ? prev : prev.filter((f) => f.key !== key)));
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!puedeGestionar) return;
    if (alcance === 'sede' && !sedeId) {
      showMsg('Selecciona una sede.', 'error');
      return;
    }
    if (alcance === 'grupo' && !grupoId) {
      showMsg('Selecciona un grupo.', 'error');
      return;
    }
    const horarios: HorarioEntrenamientoPayload[] = filas.map(({ diaSemana, horaInicio, horaFin }) => ({
      diaSemana,
      horaInicio,
      horaFin,
    }));
    for (const h of horarios) {
      if (!h.horaInicio || !h.horaFin || h.horaInicio >= h.horaFin) {
        showMsg('Revisa que cada horario tenga inicio y fin válidos.', 'error');
        return;
      }
    }
    setGuardando(true);
    try {
      if (alcance === 'grupo') {
        await ApiService.updateHorariosEntrenamientoGrupo(grupoId, horarios);
        showMsg('Horarios del grupo actualizados.', 'success');
      } else {
        await ApiService.updateHorariosEntrenamientoSede(sedeId, horarios);
        showMsg('Horarios de la sede actualizados.', 'success');
      }
      await cargar();
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudieron guardar los horarios.', 'error');
    } finally {
      setGuardando(false);
    }
  };

  const sedeNombre = sedes.find((s) => s.id === sedeId)?.nombre ?? '—';
  const inputCls =
    'w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500';

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 text-xs text-indigo-900 leading-relaxed">
        <strong>Ventana de pase de lista:</strong> el entrenador solo puede editar la asistencia
        durante el horario de entrenamiento del día (zona Ciudad de México). Los horarios de sede se
        copian a grupos nuevos; un grupo puede tener horarios propios que reemplazan los de la sede.
      </div>
      {bajasRecientes.length > 0 ? (
        <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-xs text-gray-600">
          <p className="font-bold text-gray-700 mb-1">Horarios quitados</p>
          <ul className="space-y-0.5">
            {bajasRecientes.map((baja) => (
              <li key={`${baja.nombre}-${baja.creadoEn}`}>
                {baja.nombre}
                {leyendaResponsableBaja(baja) ? ` · ${leyendaResponsableBaja(baja)}` : ''}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setAlcance('sede')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
            alcance === 'sede'
              ? 'bg-indigo-600 border-indigo-600 text-white'
              : 'bg-white border-gray-200 text-gray-600'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" /> Por sede
        </button>
        <button
          type="button"
          onClick={() => setAlcance('grupo')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
            alcance === 'grupo'
              ? 'bg-indigo-600 border-indigo-600 text-white'
              : 'bg-white border-gray-200 text-gray-600'
          }`}
        >
          <Users className="w-3.5 h-3.5" /> Por grupo
        </button>
      </div>

      {alcance === 'sede' ? (
        <p className="text-xs text-gray-500 font-semibold">
          Sede: <span className="text-gray-800">{sedeNombre}</span>
        </p>
      ) : (
        <div>
          <label className="text-[9px] font-bold text-gray-400 uppercase block mb-1">Grupo</label>
          <select
            value={grupoId}
            onChange={(e) => setGrupoId(e.target.value)}
            className="w-full max-w-md py-2 px-3 border rounded-lg text-xs font-bold bg-white cursor-pointer"
          >
            {gruposSede.length === 0 ? (
              <option value="">Sin grupos en esta sede</option>
            ) : (
              gruposSede.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nombre}
                </option>
              ))
            )}
          </select>
          {alcance === 'grupo' && !usaHorarioGrupo && filas.length <= 1 && !loading && (
            <p className="text-[11px] text-amber-700 mt-2 font-semibold">
              Este grupo aún no tiene horario propio; hereda el de la sede hasta que guardes uno
              aquí.
            </p>
          )}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-gray-400 flex items-center gap-2 py-8">
          <Loader2 className="w-4 h-4 animate-spin" /> Cargando horarios…
        </p>
      ) : (
        <form onSubmit={guardar} className="space-y-3">
          <div className="overflow-x-auto rounded-xl border border-gray-100">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-gray-400 border-b border-gray-100 bg-gray-50">
                  <th className="px-3 py-2.5 font-black">Día</th>
                  <th className="px-3 py-2.5 font-black">Inicio</th>
                  <th className="px-3 py-2.5 font-black">Fin</th>
                  {puedeGestionar && <th className="px-3 py-2.5 font-black w-12" />}
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.key} className="border-b border-gray-50">
                    <td className="px-3 py-2">
                      <select
                        value={f.diaSemana}
                        onChange={(e) =>
                          actualizarFila(f.key, { diaSemana: e.target.value as DiaSemana })
                        }
                        disabled={!puedeGestionar}
                        className={`${inputCls} cursor-pointer disabled:opacity-70`}
                      >
                        {DIAS_SEMANA.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="time"
                        value={f.horaInicio}
                        onChange={(e) => actualizarFila(f.key, { horaInicio: e.target.value })}
                        disabled={!puedeGestionar}
                        className={inputCls}
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="time"
                        value={f.horaFin}
                        onChange={(e) => actualizarFila(f.key, { horaFin: e.target.value })}
                        disabled={!puedeGestionar}
                        className={inputCls}
                      />
                    </td>
                    {puedeGestionar && (
                      <td className="px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => eliminarFila(f.key)}
                          className="text-red-500 hover:text-red-700 cursor-pointer"
                          title="Quitar este día"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {puedeGestionar && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFilas((prev) => [...prev, nuevaFila()])}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-gray-200 bg-white hover:bg-gray-50 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Agregar horario
              </button>
              <button
                type="submit"
                disabled={guardando}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer disabled:opacity-60"
              >
                {guardando ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Guardar horarios
              </button>
            </div>
          )}

          {!puedeGestionar && (
            <p className="text-xs text-gray-400 italic">Solo lectura — sin permiso de gestión.</p>
          )}
        </form>
      )}

      {filas.length > 0 && !loading && (
        <p className="text-[11px] text-gray-400 flex items-center gap-1">
          <Clock className="w-3.5 h-3.5" />
          {filas.map((f) => `${etiquetaDiaSemana(f.diaSemana)} ${f.horaInicio}–${f.horaFin}`).join(' · ')}
        </p>
      )}
    </div>
  );
}
