/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState, useRef } from 'react';
import { User, ModuloIngresos, AppView } from '../types';
import PagosPage from './PagosPage';
import TorneosIngresosPage from './TorneosIngresosPage';
import CursoVeranoPagosPage from './CursoVeranoPagosPage';
import RentaCanchasPage from './RentaCanchasPage';
import BuscadorCobroCajero, { type ResultadoCobroCajero } from './BuscadorCobroCajero';
import { GraduationCap, Trophy, Receipt, Sun, ArrowLeft, Landmark, Search } from 'lucide-react';
import { canAccederPagosCursoVerano, hasPermiso, PERMISO_CAJA_VER, PERMISO_PAGOS_REGISTRAR } from '../utils/permisos';
import { canVerTorneosCatalogo, canVerRentaCanchas } from '../utils/permisosCatalogo';
import {
  peekPagosAlumnoReturn,
  peekPagosCvReturn,
  setPagosAlumnoReturn,
  setPagosCvReturn,
} from '../utils/catalogoFocus';

interface PagosHubPageProps {
  user: User;
  setView?: (view: AppView) => void;
}

const MODULOS: { id: ModuloIngresos; label: string; icon: typeof GraduationCap; color: string }[] = [
  { id: 'academia', label: 'Academia', icon: GraduationCap, color: 'text-emerald-300' },
  { id: 'torneos', label: 'Torneos', icon: Trophy, color: 'text-amber-300' },
  { id: 'curso-verano', label: 'Curso de verano', icon: Sun, color: 'text-orange-300' },
  { id: 'renta-canchas', label: 'Renta de canchas', icon: Landmark, color: 'text-teal-300' },
];

export default function PagosHubPage({ user, setView }: PagosHubPageProps) {
  const esCajero = user.rol === 'cajero';
  const returnAcademiaRef = useRef(peekPagosAlumnoReturn());
  const returnCvRef = useRef(peekPagosCvReturn());
  const desdeCatalogoRef = useRef(returnAcademiaRef.current?.desdeCatalogo === true);
  const [modulo, setModulo] = useState<ModuloIngresos | null>(() => {
    if (returnCvRef.current) return 'curso-verano';
    if (returnAcademiaRef.current) return 'academia';
    return null;
  });
  const [torneoInicial, setTorneoInicial] = useState<{
    equipoId: string;
    etiqueta: string;
  } | null>(null);

  const modulosVisibles = useMemo(() => {
    const puedeAcademia =
      hasPermiso(user, PERMISO_PAGOS_REGISTRAR) || hasPermiso(user, PERMISO_CAJA_VER);
    return MODULOS.filter((m) => {
      if (m.id === 'academia') return puedeAcademia;
      if (m.id === 'curso-verano') return canAccederPagosCursoVerano(user);
      if (m.id === 'torneos') return canVerTorneosCatalogo(user);
      if (m.id === 'renta-canchas') return canVerRentaCanchas(user);
      return true;
    });
  }, [user]);

  const volverHub = () => {
    setModulo(null);
    setTorneoInicial(null);
  };

  const volverACatalogos = () => {
    if (!setView) {
      volverHub();
      return;
    }
    setView('gerencia-catalogos');
  };

  const handleResultadoCajero = (resultado: ResultadoCobroCajero) => {
    if (resultado.origen === 'academia') {
      const a = resultado.alumno;
      setPagosAlumnoReturn({
        sedeId: a.sedeId,
        grupoId: a.grupoId,
        jugadorId: a.jugadorId,
        nombre: a.nombre,
        grupoNombre: a.grupoNombre,
        modoCobroRapido: true,
      });
      setTorneoInicial(null);
      setModulo('academia');
      return;
    }
    if (resultado.origen === 'curso-verano') {
      setPagosCvReturn({
        sedeId: resultado.sedeId,
        cursoId: resultado.cursoId,
        inscripcionId: resultado.inscripcionId,
        nombre: resultado.nombre,
        cursoNombre: resultado.cursoNombre,
      });
      setTorneoInicial(null);
      setModulo('curso-verano');
      return;
    }
    const item = resultado.item;
    setTorneoInicial({
      equipoId: item.equipoId,
      etiqueta: item.etiqueta || `${item.nombreEquipo} · ${item.nombreTorneo}`,
    });
    setModulo('torneos');
  };

  if (modulo) {
    const desdeCatalogo = desdeCatalogoRef.current && modulo === 'academia';
    return (
      <div className="w-full">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={desdeCatalogo ? volverACatalogos : volverHub}
            className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />{' '}
            {desdeCatalogo ? 'Volver a catálogos' : esCajero ? 'Buscar' : 'Módulos'}
          </button>
          {!esCajero && !desdeCatalogo
            ? modulosVisibles
                .filter((m) => m.id !== modulo)
                .map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setTorneoInicial(null);
                        setModulo(m.id);
                      }}
                      className="flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <Icon className="w-3.5 h-3.5" /> {m.label}
                    </button>
                  );
                })
            : null}
        </div>
        {modulo === 'academia' && (
          <PagosPage user={user} setView={setView} desdeCatalogo={desdeCatalogo} />
        )}
        {modulo === 'torneos' && (
          <TorneosIngresosPage
            key={torneoInicial?.equipoId || 'torneos'}
            user={user}
            initialEquipoId={torneoInicial?.equipoId}
            initialEtiqueta={torneoInicial?.etiqueta}
          />
        )}
        {modulo === 'curso-verano' && <CursoVeranoPagosPage user={user} setView={setView} />}
        {modulo === 'renta-canchas' && <RentaCanchasPage user={user} />}
      </div>
    );
  }

  if (esCajero) {
    return (
      <div id="pagos-hub-cajero" className="w-full mx-auto p-1.5 sm:p-4 max-w-3xl">
        <div className="bg-white shadow-2xl rounded-3xl border border-gray-100 text-neutral-800 overflow-visible">
          <div className="shell-page-header p-8 text-center space-y-2 rounded-t-3xl">
            <Search className="w-8 h-8 mx-auto text-sky-200" />
            <h2 className="text-2xl font-semibold tracking-tight">Cobros</h2>
            <p className="text-sm text-slate-300 max-w-md mx-auto">
              Busca alumno, equipo, liga, representante o folio NP- para cobrar o cancelar.
            </p>
          </div>
          <div className="p-6 sm:p-10 pb-10">
            <BuscadorCobroCajero user={user} onSeleccionar={handleResultadoCajero} />
          </div>
        </div>
      </div>
    );
  }

  const gridCols =
    modulosVisibles.length >= 4
      ? 'sm:grid-cols-2 lg:grid-cols-4'
      : modulosVisibles.length > 1
        ? 'sm:grid-cols-3'
        : 'max-w-md mx-auto';

  return (
    <div id="pagos-hub" className="w-full mx-auto p-1.5 sm:p-4 max-w-5xl">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden border border-gray-100 text-neutral-800">
        <div className="shell-page-header p-8 text-center space-y-2">
          <Receipt className="w-8 h-8 mx-auto text-blue-200" />
          <h2 className="text-2xl font-semibold tracking-tight">Ingresos</h2>
          <p className="text-sm text-slate-300 max-w-md mx-auto">
            Busca alumno, equipo o folio, o elige un módulo para registrar cobros.
          </p>
        </div>

        <div className="px-6 sm:px-8 pt-5 pb-2 overflow-visible relative z-20">
          <BuscadorCobroCajero user={user} onSeleccionar={handleResultadoCajero} />
        </div>

        <div className={`p-6 sm:p-8 grid grid-cols-1 gap-4 ${gridCols}`}>
          {modulosVisibles.map((m) => {
            const Icon = m.icon;
            const btnClass =
              m.id === 'academia'
                ? 'border-emerald-100 from-emerald-50 hover:border-betis-green'
                : m.id === 'torneos'
                  ? 'border-amber-100 from-amber-50 hover:border-amber-500'
                  : m.id === 'renta-canchas'
                    ? 'border-teal-100 from-teal-50 hover:border-teal-500'
                    : 'border-orange-100 from-orange-50 hover:border-orange-500';
            const iconBg =
              m.id === 'academia'
                ? 'bg-betis-green'
                : m.id === 'torneos'
                  ? 'bg-amber-500'
                  : m.id === 'renta-canchas'
                    ? 'bg-teal-600'
                    : 'bg-orange-500';
            const desc =
              m.id === 'academia'
                ? 'Pagos por alumno, ingresos operativos y caja de la sede escolar.'
                : m.id === 'torneos'
                  ? 'Busca equipos o jugadores, consulta la hoja financiera y registra pagos de torneo.'
                  : m.id === 'renta-canchas'
                    ? 'Clientes de renta, estado de cuenta, cargos y cobros de cancha.'
                    : 'Inscritos, cuotas (CUV) y movimientos del curso de verano de la sede.';
            return (
              <button
                key={m.id}
                type="button"
                id={`btn-modulo-${m.id}`}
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
