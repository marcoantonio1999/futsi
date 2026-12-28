/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState } from 'react';
import { User, ModuloEgresos } from '../types';
import EgresosAcademiaPage from './EgresosAcademiaPage';
import EgresosTorneosPage from './EgresosTorneosPage';
import EgresosCursoVeranoPage from './EgresosCursoVeranoPage';
import { GraduationCap, Trophy, ArrowDownCircle, Sun, ArrowLeft } from 'lucide-react';
import {
  canAccederEgresosCursoVerano,
  hasPermiso,
  PERMISO_EGRESOS_REGISTRAR,
} from '../utils/permisos';
import { canVerTorneosCatalogo } from '../utils/permisosCatalogo';
import BuscarNotaPagoPorFolio from './BuscarNotaPagoPorFolio';

interface EgresosHubPageProps {
  user: User;
}

const MODULOS: { id: ModuloEgresos; label: string; icon: typeof GraduationCap; color: string }[] = [
  { id: 'academia', label: 'Academia', icon: GraduationCap, color: 'text-emerald-300' },
  { id: 'torneos', label: 'Torneos', icon: Trophy, color: 'text-amber-300' },
  { id: 'curso-verano', label: 'Curso de verano', icon: Sun, color: 'text-orange-300' },
];

export default function EgresosHubPage({ user }: EgresosHubPageProps) {
  const esCajero = user.rol === 'cajero';

  const modulosVisibles = useMemo(() => {
    const puedeAcademia = hasPermiso(user, PERMISO_EGRESOS_REGISTRAR);
    return MODULOS.filter((m) => {
      if (m.id === 'academia') return puedeAcademia;
      if (m.id === 'curso-verano') return canAccederEgresosCursoVerano(user);
      if (m.id === 'torneos') return canVerTorneosCatalogo(user);
      return true;
    });
  }, [user]);

  const [modulo, setModulo] = useState<ModuloEgresos | null>(() =>
    esCajero && modulosVisibles[0] ? modulosVisibles[0]!.id : null
  );

  const volverHub = () => setModulo(null);

  if (modulo) {
    return (
      <div className="w-full">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={volverHub}
            className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> {esCajero ? 'Egresos' : 'Módulos'}
          </button>
          {modulosVisibles
            .filter((m) => m.id !== modulo)
            .map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModulo(m.id)}
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <Icon className="w-3.5 h-3.5" /> {m.label}
                </button>
              );
            })}
        </div>
        {modulo === 'academia' && (
          <EgresosAcademiaPage user={user} modoEgresoRapido={esCajero} />
        )}
        {modulo === 'torneos' && (
          <EgresosTorneosPage user={user} modoEgresoRapido={esCajero} />
        )}
        {modulo === 'curso-verano' && (
          <EgresosCursoVeranoPage user={user} modoEgresoRapido={esCajero} />
        )}
      </div>
    );
  }

  if (esCajero) {
    return (
      <div id="egresos-hub-cajero" className="w-full mx-auto p-1.5 sm:p-4 max-w-3xl">
        <div className="bg-white shadow-2xl rounded-3xl border border-gray-100 text-neutral-800 overflow-hidden">
          <div className="shell-page-header p-8 text-center space-y-2">
            <ArrowDownCircle className="w-8 h-8 mx-auto text-rose-200" />
            <h2 className="text-2xl font-semibold tracking-tight">Egresos</h2>
            <p className="text-sm text-slate-300 max-w-md mx-auto">
              Elige el módulo y registra el gasto al momento. También puedes consultar una nota por
              folio.
            </p>
          </div>
          <div className="p-6 sm:p-8 space-y-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {modulosVisibles.map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    id={`btn-modulo-egresos-cajero-${m.id}`}
                    onClick={() => setModulo(m.id)}
                    className="flex items-center gap-3 p-4 rounded-2xl border-2 border-slate-100 hover:border-rose-300 hover:bg-rose-50/40 transition cursor-pointer text-left"
                  >
                    <span className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </span>
                    <span className="font-black text-sm text-gray-800">{m.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="pt-2 border-t border-gray-100">
              <BuscarNotaPagoPorFolio titulo="Buscar por folio" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div id="egresos-hub" className="w-full mx-auto p-1.5 sm:p-4 max-w-4xl">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden border border-gray-100 text-neutral-800">
        <div className="shell-page-header p-8 text-center space-y-2">
          <ArrowDownCircle className="w-8 h-8 mx-auto text-slate-300" />
          <h2 className="text-2xl font-semibold tracking-tight">Egresos</h2>
          <p className="text-sm text-slate-300 max-w-md mx-auto">
            Registra salidas de efectivo de academia escolar, torneos o curso de verano.
          </p>
        </div>

        <div className="px-6 sm:px-8 pt-5">
          <BuscarNotaPagoPorFolio titulo="Buscar nota por folio" />
        </div>

        <div
          className={`p-6 sm:p-8 grid grid-cols-1 gap-4 ${
            modulosVisibles.length > 1 ? 'sm:grid-cols-3' : 'max-w-md mx-auto'
          }`}
        >
          {modulosVisibles.map((m) => {
            const Icon = m.icon;
            const btnClass =
              m.id === 'academia'
                ? 'border-emerald-100 from-emerald-50 hover:border-betis-green'
                : m.id === 'torneos'
                  ? 'border-amber-100 from-amber-50 hover:border-amber-500'
                  : 'border-orange-100 from-orange-50 hover:border-orange-500';
            const iconBg =
              m.id === 'academia'
                ? 'bg-betis-green'
                : m.id === 'torneos'
                  ? 'bg-amber-500'
                  : 'bg-orange-500';
            const desc =
              m.id === 'academia'
                ? 'Nóminas, rentas, servicios e insumos de la sede escolar.'
                : m.id === 'torneos'
                  ? 'Arbitraje, canchas, traslados, premiaciones y gastos de torneo.'
                  : 'Coaches, materiales, insumos y demás gastos del curso de verano.';
            return (
              <button
                key={m.id}
                type="button"
                id={`btn-modulo-egresos-${m.id}`}
                onClick={() => setModulo(m.id)}
                className={`group text-left p-6 rounded-2xl border-2 bg-gradient-to-br to-white hover:shadow-lg transition cursor-pointer ${btnClass}`}
              >
                <div
                  className={`w-12 h-12 rounded-xl text-white flex items-center justify-center mb-4 group-hover:scale-105 transition ${iconBg}`}
                >
                  <Icon className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-black text-gray-800">{m.label}</h3>
                <p className="text-xs text-gray-500 mt-2 leading-relaxed">{desc}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
