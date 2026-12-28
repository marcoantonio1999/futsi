/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useRef, useEffect, useMemo } from 'react';
import { User, AppView } from '../types';
import {
  canVerListaRevision,
  canVerUsuariosEnGerencia,
  isSoloAgregarUsuarios,
  canVerPagos,
  canVerGastos,
  canVerAsistencia,
  canVerVentas,
  canVerEstimacionCursoVerano,
  canVerAuditoria,
  canVerCorporativo,
  canVerMontos,
  canVerNominaCoaches,
  canVerDesempenoCoaches,
  canVerTemporadasAcademia,
  canGenerarClavesCancelacion,
} from '../utils/permisos';
import { canAutorizarDescuentoCobro } from '../utils/roles';
import { ApiService } from '../api';
import { canVerGerenciaCatalogos } from '../utils/permisosCatalogo';
import BrandLogo from './BrandLogo';
import {
  LogOut,
  ClipboardCheck,
  Receipt,
  ShieldAlert,
  BarChart3,
  Building2,
  ArrowDownCircle,
  Coins,
  Users,
  ChevronDown,
  Briefcase,
  ListChecks,
  UserCircle,
  Database,
  Sun,
  Trophy,
  KeyRound,
  Wallet,
  Banknote,
  CalendarRange,
  Bell,
  ClipboardList,
} from 'lucide-react';

interface HeaderProps {
  user: User | null;
  onLogout: () => void;
  activeView: AppView;
  setView: (view: AppView) => void;
}

interface GerenciaOption {
  view: AppView;
  label: string;
  icon: typeof BarChart3;
}

function navBtnClass(active: boolean) {
  return `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
    active
      ? 'bg-slate-900 text-white shadow-sm'
      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
  }`;
}

export default function Header({ user, onLogout, activeView, setView }: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [activeView]);
  const [gerenciaOpen, setGerenciaOpen] = useState(false);
  const [pendientesVerificar, setPendientesVerificar] = useState(0);
  const gerenciaRef = useRef<HTMLDivElement>(null);
  const puedeVerificarDescuentos = user ? canAutorizarDescuentoCobro(user) : false;

  useEffect(() => {
    if (!puedeVerificarDescuentos) {
      setPendientesVerificar(0);
      return;
    }
    let cancelado = false;
    const cargar = () => {
      Promise.all([
        ApiService.conteoPagosPorVerificar().catch(() => ({ pendientes: 0 })),
        ApiService.conteoSolicitudesCancelacion().catch(() => ({ pendientes: 0 })),
      ])
        .then(([desc, canc]) => {
          if (!cancelado) {
            setPendientesVerificar(
              (Number(desc.pendientes) || 0) + (Number(canc.pendientes) || 0)
            );
          }
        })
        .catch(() => {
          if (!cancelado) setPendientesVerificar(0);
        });
    };
    cargar();
    const timer = window.setInterval(cargar, 30000);
    return () => {
      cancelado = true;
      window.clearInterval(timer);
    };
  }, [puedeVerificarDescuentos, activeView]);

  const gerenciaOptions = useMemo((): GerenciaOption[] => {
    if (!user) return [];
    const opts: GerenciaOption[] = [];
    if (canVerVentas(user)) {
      opts.push({ view: 'ventas', label: 'Ventas', icon: BarChart3 });
    }
    if (canVerEstimacionCursoVerano(user)) {
      opts.push({ view: 'ventas-curso-verano', label: 'Curso de verano', icon: Sun });
    }
    if (canVerAuditoria(user)) {
      opts.push({ view: 'auditoria', label: 'Auditoría', icon: ShieldAlert });
    }
    if (canVerDesempenoCoaches(user)) {
      opts.push({ view: 'desempeno-coaches', label: 'Desempeño coaches', icon: Trophy });
    }
    if (canVerTemporadasAcademia(user)) {
      opts.push({ view: 'temporadas-academia', label: 'Temporadas academia', icon: CalendarRange });
    }
    if (canVerUsuariosEnGerencia(user)) {
      opts.push({
        view: 'admin-usuarios',
        label: isSoloAgregarUsuarios(user) ? 'Agregar usuarios' : 'Usuarios',
        icon: Users,
      });
    }
    if (canVerCorporativo(user)) {
      opts.push({ view: 'corporativo', label: 'Corporativo', icon: Building2 });
    }
    if (canVerMontos(user)) {
      opts.push({ view: 'montos-ingreso', label: 'Montos', icon: Coins });
    }
    if (canVerNominaCoaches(user)) {
      opts.push({ view: 'nomina-coaches', label: 'Nómina por sede', icon: Wallet });
    }
    if (canAutorizarDescuentoCobro(user)) {
      opts.push({
        view: 'pagos-por-verificar',
        label:
          pendientesVerificar > 0
            ? `Por autorizar (${pendientesVerificar > 99 ? '99+' : pendientesVerificar})`
            : 'Por autorizar',
        icon: Bell,
      });
    }
    if (canGenerarClavesCancelacion(user)) {
      opts.push({
        view: 'claves-cancelacion-pagos',
        label: 'Mi clave autorización',
        icon: KeyRound,
      });
    }
    if (canVerListaRevision(user)) {
      opts.push({ view: 'lista-revision', label: 'Lista de revisión', icon: ListChecks });
    }
    // Disponible para cualquier usuario autenticado (staff).
    opts.push({ view: 'corte-caja-diario', label: 'Corte de caja', icon: Banknote });
    if (canVerGerenciaCatalogos(user)) {
      opts.push({ view: 'gerencia-catalogos', label: 'Catálogos', icon: Database });
    }
    return opts;
  }, [user, pendientesVerificar]);

  const activeGerencia = gerenciaOptions.find((o) => o.view === activeView);
  const gerenciaActiva = Boolean(activeGerencia);
  const GerenciaIcon = activeGerencia?.icon ?? Briefcase;

  useEffect(() => {
    if (!gerenciaOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (gerenciaRef.current && !gerenciaRef.current.contains(e.target as Node)) {
        setGerenciaOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [gerenciaOpen]);

  const puedePagos = user ? canVerPagos(user) : false;
  const puedeGastos = user ? canVerGastos(user) : false;
  const puedeAsistencia = user ? canVerAsistencia(user) : false;

  return (
    <header className="w-full bg-white/90 backdrop-blur-md border-b border-slate-200 text-slate-900 shadow-sm relative z-40">
      <div className="max-w-[1400px] mx-auto px-4 py-3 flex items-center justify-between gap-4">
        <button type="button" aria-expanded={menuOpen} aria-controls="erp-nav"
          onClick={() => setMenuOpen(!menuOpen)}
          className="min-h-11 px-3 rounded-lg border font-semibold text-sm lg:hidden">
          {menuOpen ? 'Cerrar' : '☰ Menú'}
        </button>
        <BrandLogo compact className="shrink-0" />

        <div id="erp-nav" className={`${menuOpen ? 'flex' : 'hidden'} lg:flex items-center gap-2 min-w-0`}>
          {user ? (
            <div className="flex items-center gap-2 sm:gap-3">
              <div className="flex items-center gap-0.5 bg-slate-100/80 rounded-xl p-1 border border-slate-200/80">
                {puedePagos && (
                  <button
                    id="btn-nav-pagos"
                    onClick={() => {
                      setView('pagos');
                      setGerenciaOpen(false);
                    }}
                    className={navBtnClass(activeView === 'pagos')}
                  >
                    <Receipt className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Pagos</span>
                  </button>
                )}

                {puedePagos && (
                  <button
                    id="btn-nav-precargas"
                    onClick={() => {
                      setView('precargas');
                      setGerenciaOpen(false);
                    }}
                    className={navBtnClass(activeView === 'precargas')}
                  >
                    <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Precargas</span>
                  </button>
                )}

                {puedeGastos && (
                  <button
                    id="btn-nav-egresos"
                    onClick={() => {
                      setView('egresos');
                      setGerenciaOpen(false);
                    }}
                    className={navBtnClass(activeView === 'egresos')}
                  >
                    <ArrowDownCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Gastos</span>
                  </button>
                )}

                {puedeVerificarDescuentos && (
                  <button
                    id="btn-nav-pagos-verificar"
                    type="button"
                    onClick={() => {
                      setView('pagos-por-verificar');
                      setGerenciaOpen(false);
                    }}
                    className={`${navBtnClass(activeView === 'pagos-por-verificar')} relative`}
                  >
                    <Bell className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden md:inline">Por verificar</span>
                    {pendientesVerificar > 0 ? (
                      <span className="min-w-[1.1rem] h-4 px-1 rounded-full bg-orange-600 text-white text-[9px] font-black leading-4 text-center">
                        {pendientesVerificar > 99 ? '99+' : pendientesVerificar}
                      </span>
                    ) : null}
                  </button>
                )}

                {puedeAsistencia && (
                  <button
                    id="btn-nav-asistencia"
                    onClick={() => {
                      setView('attendance');
                      setGerenciaOpen(false);
                    }}
                    className={navBtnClass(activeView === 'attendance')}
                  >
                    <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden md:inline">Asistencia</span>
                  </button>
                )}

                {gerenciaOptions.length > 0 && (
                  <div className="relative" ref={gerenciaRef}>
                    <button
                      id="btn-nav-gerencia"
                      type="button"
                      onClick={() => setGerenciaOpen((o) => !o)}
                      className={`flex items-center gap-1 pl-2.5 pr-1.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                        gerenciaActiva
                          ? 'bg-slate-900 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                      aria-expanded={gerenciaOpen}
                      aria-haspopup="menu"
                    >
                      <GerenciaIcon className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline max-w-[7rem] truncate">
                        {activeGerencia?.label ?? 'Gerencia'}
                      </span>
                      <ChevronDown
                        className={`w-3 h-3 shrink-0 transition-transform ${gerenciaOpen ? 'rotate-180' : ''}`}
                      />
                    </button>

                    {gerenciaOpen && (
                      <div
                        id="menu-nav-gerencia"
                        role="menu"
                        className="absolute right-0 top-full mt-1.5 min-w-[12rem] py-1 bg-white border border-slate-200 rounded-xl shadow-lg shadow-slate-200/50 z-50"
                      >
                        {!gerenciaActiva && (
                          <p className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                            Gerencia
                          </p>
                        )}
                        {gerenciaOptions.map((opt) => {
                          const Icon = opt.icon;
                          const selected = activeView === opt.view;
                          return (
                            <button
                              key={opt.view}
                              id={`btn-nav-gerencia-${opt.view}`}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setView(opt.view);
                                setGerenciaOpen(false);
                              }}
                              className={`w-full flex items-center gap-2 px-3 py-2 text-left text-xs font-medium transition cursor-pointer ${
                                selected
                                  ? 'bg-slate-100 text-slate-900'
                                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5 shrink-0" />
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <button
                id="btn-nav-perfil"
                type="button"
                onClick={() => {
                  setView('perfil');
                  setGerenciaOpen(false);
                }}
                className={`hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-lg border transition cursor-pointer shrink-0 text-left ${
                  activeView === 'perfil'
                    ? 'bg-blue-50 border-blue-200'
                    : 'border-transparent hover:bg-slate-100 hover:border-slate-200'
                }`}
                title="Mi perfil"
              >
                <UserCircle
                  className={`w-4 h-4 shrink-0 ${activeView === 'perfil' ? 'text-blue-600' : 'text-slate-500'}`}
                />
                <div className="flex flex-col min-w-0">
                  <span className="text-xs font-medium text-slate-800 truncate max-w-[8rem]">
                    {user.nombre}
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono uppercase truncate max-w-[8rem]">
                    {user.rol}
                  </span>
                </div>
              </button>

              <button
                id="btn-nav-perfil-mobile"
                type="button"
                onClick={() => {
                  setView('perfil');
                  setGerenciaOpen(false);
                }}
                className={`sm:hidden p-2 rounded-lg border transition cursor-pointer ${
                  activeView === 'perfil'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
                title="Mi perfil"
              >
                <UserCircle className="w-4 h-4" />
              </button>

              <div className="hidden sm:block h-6 w-px bg-slate-200 shrink-0" />

              <button
                id="btn-logout-header"
                onClick={onLogout}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-white border border-slate-200 hover:border-red-200 hover:bg-red-50 text-slate-600 hover:text-red-600 rounded-lg text-xs font-medium transition cursor-pointer shrink-0"
                title="Cerrar sesión"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Salir</span>
              </button>
            </div>
          ) : (
            <button
              id="btn-switch-login"
              onClick={() => setView('login')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                activeView === 'login'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Ingresar
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
