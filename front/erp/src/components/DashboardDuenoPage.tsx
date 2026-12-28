/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback } from 'react';
import { User, Sede, Grupo, InformeAuditoria, TipoAlertaAuditoria } from '../types';
import { ApiService } from '../api';
import { labelAlerta } from '../utils/auditoria';
import { formatMonto, getLocalTodayISO } from '../constants/pagos';
import { motion } from 'motion/react';
import {
  ShieldAlert,
  Search,
  Filter,
  AlertTriangle,
  CheckCircle2,
  Users,
  Calendar,
  MapPin,
  RefreshCw,
  BarChart3,
} from 'lucide-react';

interface DashboardDuenoPageProps {
  user: User;
}

const ALERTA_STYLE: Record<
  TipoAlertaAuditoria,
  { row: string; badge: string; dot: string }
> = {
  asistio_sin_pago: {
    row: 'bg-red-50 border-l-4 border-red-500 hover:bg-red-100/80',
    badge: 'bg-red-100 text-red-800 border-red-200',
    dot: 'bg-red-500',
  },
  pago_sin_asistencia: {
    row: 'bg-amber-50 border-l-4 border-amber-400 hover:bg-amber-100/80',
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
    dot: 'bg-amber-400',
  },
  al_corriente: {
    row: 'bg-white border-l-4 border-emerald-400 hover:bg-emerald-50/50',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    dot: 'bg-betis-green',
  },
  sin_actividad: {
    row: 'bg-gray-50 border-l-4 border-gray-200 hover:bg-gray-100/80',
    badge: 'bg-gray-100 text-gray-600 border-gray-200',
    dot: 'bg-gray-300',
  },
};

export default function DashboardDuenoPage({ user }: DashboardDuenoPageProps) {
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [informe, setInforme] = useState<InformeAuditoria | null>(null);
  const [loading, setLoading] = useState(false);

  const [mes, setMes] = useState(() => getLocalTodayISO().slice(0, 7));
  const [sedeId, setSedeId] = useState('');
  const [grupoId, setGrupoId] = useState('');
  const [soloAlertas, setSoloAlertas] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [filtroAlerta, setFiltroAlerta] = useState<TipoAlertaAuditoria | 'todos'>('todos');

  useEffect(() => {
    ApiService.getSedes().then(setSedes).catch(() => {});
  }, []);

  useEffect(() => {
    if (!sedeId) {
      setGrupos([]);
      return;
    }
    ApiService.getGrupos(sedeId).then(setGrupos).catch(() => setGrupos([]));
  }, [sedeId]);

  const cargarInforme = useCallback(async () => {
    setLoading(true);
    try {
      const data = await ApiService.getInformeAuditoria({
        mes,
        sedeId: sedeId || undefined,
        grupoId: grupoId || undefined,
        soloAlertas,
        busqueda: busqueda.trim() || undefined,
      });
      setInforme(data);
    } catch {
      setInforme(null);
    } finally {
      setLoading(false);
    }
  }, [mes, sedeId, grupoId, soloAlertas, busqueda]);

  useEffect(() => {
    cargarInforme();
  }, [cargarInforme]);

  const filasVisibles =
    informe?.filas.filter((f) => filtroAlerta === 'todos' || f.tipoAlerta === filtroAlerta) || [];

  return (
    <div id="dashboard-dueno" className="w-full mx-auto p-1.5 sm:p-4">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden border border-gray-100 text-neutral-800 min-h-[700px]">
        {/* Header */}
        <div className="bg-gradient-to-r from-neutral-900 via-neutral-800 to-neutral-900 text-white p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center">
                <ShieldAlert className="w-5 h-5 text-amber-300" />
              </div>
              <div>
                <h2 className="text-lg font-black tracking-tight">Dashboard del Dueño</h2>
                <p className="text-[10px] text-neutral-400 uppercase tracking-widest font-bold">
                  Auditoría · Cruce Asistencia vs Pagos
                </p>
              </div>
            </div>
            <div className="text-right text-[10px] text-neutral-400">
              <p className="font-bold text-neutral-200">{user.nombre}</p>
              <p className="uppercase tracking-wider">{user.rol}</p>
            </div>
          </div>
        </div>

        {/* KPIs */}
        {informe && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-gray-50 border-b border-gray-100">
            <KpiCard
              icon={AlertTriangle}
              label="Alertas rojas"
              value={informe.resumen.alertasRojas.toString()}
              sub="Asistió sin pagar"
              color="text-red-600"
              bg="bg-red-50 border-red-100"
            />
            <KpiCard
              icon={Users}
              label="Al corriente"
              value={informe.resumen.alCorriente.toString()}
              sub="Asistió y pagó"
              color="text-betis-green"
              bg="bg-emerald-50 border-emerald-100"
            />
            <KpiCard
              icon={BarChart3}
              label="Cumplimiento"
              value={`${informe.resumen.porcentajeCumplimiento}%`}
              sub="Sobre asistentes"
              color="text-sky-600"
              bg="bg-sky-50 border-sky-100"
            />
            <KpiCard
              icon={CheckCircle2}
              label="Registros"
              value={informe.resumen.totalAlumnos.toString()}
              sub={`Mes ${mes}`}
              color="text-gray-700"
              bg="bg-white border-gray-100"
            />
          </div>
        )}

        {/* Filtros */}
        <div className="p-4 border-b border-gray-100 space-y-3 bg-white">
          <div className="flex items-center gap-2 text-[10px] font-bold text-gray-400 uppercase tracking-widest">
            <Filter className="w-3.5 h-3.5" /> Filtros de auditoría
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label className="text-[9px] font-bold text-gray-400 uppercase">Mes</label>
              <div className="relative">
                <Calendar className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400" />
                <input
                  type="month"
                  value={mes}
                  onChange={(e) => setMes(e.target.value)}
                  className="w-full pl-8 pr-2 py-2 border border-gray-200 rounded-xl text-xs font-bold"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[9px] font-bold text-gray-400 uppercase">Sede</label>
              <div className="relative">
                <MapPin className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400" />
                <select
                  value={sedeId}
                  onChange={(e) => {
                    setSedeId(e.target.value);
                    setGrupoId('');
                  }}
                  className="w-full pl-8 pr-2 py-2 border border-gray-200 rounded-xl text-xs font-bold cursor-pointer"
                >
                  <option value="">Todas las sedes</option>
                  {sedes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[9px] font-bold text-gray-400 uppercase">Grupo</label>
              <select
                value={grupoId}
                onChange={(e) => setGrupoId(e.target.value)}
                disabled={!sedeId}
                className="w-full px-2 py-2 border border-gray-200 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <option value="">Todos los grupos</option>
                {grupos.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[9px] font-bold text-gray-400 uppercase">Buscar alumno</label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400" />
                <input
                  type="text"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Nombre o dorsal..."
                  className="w-full pl-8 pr-2 py-2 border border-gray-200 rounded-xl text-xs"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSoloAlertas(!soloAlertas)}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider cursor-pointer transition ${
                soloAlertas
                  ? 'bg-red-100 text-red-700 border border-red-200'
                  : 'bg-gray-100 text-gray-500 border border-gray-200'
              }`}
            >
              Solo alertas
            </button>
            {(
              [
                ['todos', 'Todos'],
                ['asistio_sin_pago', 'Rojo'],
                ['pago_sin_asistencia', 'Amarillo'],
                ['al_corriente', 'Verde'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFiltroAlerta(id)}
                className={`px-3 py-1.5 rounded-lg text-[10px] font-bold cursor-pointer transition ${
                  filtroAlerta === id
                    ? 'bg-neutral-800 text-white'
                    : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                }`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={cargarInforme}
              disabled={loading}
              className="ml-auto flex items-center gap-1.5 px-3 py-1.5 bg-betis-green text-white rounded-lg text-[10px] font-bold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>
        </div>

        {/* Leyenda */}
        <div className="px-4 py-2 bg-red-50/60 border-b border-red-100 flex flex-wrap gap-4 text-[10px]">
          <span className="flex items-center gap-1.5 font-bold text-red-700">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
            Rojo: asistió y no ha pagado
          </span>
          <span className="flex items-center gap-1.5 font-bold text-amber-700">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
            Amarillo: pagó sin asistencia
          </span>
          <span className="flex items-center gap-1.5 font-bold text-emerald-700">
            <span className="w-2.5 h-2.5 rounded-full bg-betis-green" />
            Verde: al corriente
          </span>
        </div>

        {/* Tabla */}
        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="bg-neutral-800 text-white uppercase tracking-wider text-[9px]">
                <th className="px-4 py-3 text-left font-black">No.</th>
                <th className="px-4 py-3 text-left font-black">Alumno</th>
                <th className="px-4 py-3 text-left font-black">Grupo / Sede</th>
                <th className="px-4 py-3 text-center font-black">Asist.</th>
                <th className="px-4 py-3 text-center font-black">Pagos</th>
                <th className="px-4 py-3 text-right font-black">Monto</th>
                <th className="px-4 py-3 text-left font-black">Alerta</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-16 text-center text-gray-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2" />
                    Generando reporte de auditoría...
                  </td>
                </tr>
              ) : filasVisibles.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-16 text-center text-gray-400 font-bold">
                    No hay registros con los filtros actuales.
                  </td>
                </tr>
              ) : (
                filasVisibles.map((fila) => {
                  const style = ALERTA_STYLE[fila.tipoAlerta];
                  return (
                    <motion.tr
                      key={fila.jugadorId}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className={`transition ${style.row}`}
                    >
                      <td className="px-4 py-3 font-mono font-bold text-gray-500">
                        {fila.numero.toString().padStart(2, '0')}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-bold text-gray-800">{fila.jugadorNombre}</span>
                        {fila.ultimaAsistencia && (
                          <span className="block text-[9px] text-gray-400">
                            Última: {fila.ultimaAsistencia}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-gray-700">{fila.grupoNombre}</span>
                        <span className="block text-[9px] text-gray-400 truncate max-w-[140px]">
                          {fila.sedeNombre}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center font-black text-gray-700">
                        {fila.asistenciasMes}
                      </td>
                      <td className="px-4 py-3 text-center font-black text-gray-700">
                        {fila.pagosMes}
                      </td>
                      <td className="px-4 py-3 text-right font-black">
                        {fila.montoPagadoMes > 0 ? formatMonto(fila.montoPagadoMes) : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider border ${style.badge}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
                          {labelAlerta(fila.tipoAlerta)}
                        </span>
                      </td>
                    </motion.tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  sub,
  color,
  bg,
}: {
  icon: typeof AlertTriangle;
  label: string;
  value: string;
  sub: string;
  color: string;
  bg: string;
}) {
  return (
    <div className={`rounded-2xl border p-3 ${bg}`}>
      <div className="flex items-center gap-1.5 mb-1">
        <Icon className={`w-3.5 h-3.5 ${color}`} />
        <span className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">{label}</span>
      </div>
      <p className={`text-xl font-black ${color}`}>{value}</p>
      <p className="text-[9px] text-gray-400 font-semibold">{sub}</p>
    </div>
  );
}
