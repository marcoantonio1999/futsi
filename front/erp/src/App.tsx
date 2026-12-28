/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from 'react';
import Header from './components/Header';

import AttendancePage from './components/AttendancePage';
import PagosHubPage from './components/PagosHubPage';
import PrecargasNavalPage from './components/PrecargasNavalPage';
import EgresosHubPage from './components/EgresosHubPage';
import CorporativoPage from './components/CorporativoPage';
import DashboardDuenoPage from './components/DashboardDuenoPage';
import EstimacionVentasPage from './components/EstimacionVentasPage';
import EstimacionCursoVeranoPage from './components/EstimacionCursoVeranoPage';
import MontosClavesIngresoPage from './components/MontosClavesIngresoPage';
import NominaCoachesPage from './components/NominaCoachesPage';
import AdminUsuariosPage from './components/AdminUsuariosPage';
import AgregarUsuariosPage from './components/AgregarUsuariosPage';
import ListaRevisionPage from './components/ListaRevisionPage';
import GerenciaCatalogosPage from './components/gerencia/GerenciaCatalogosPage';
import CorteCajaDiarioPage from './components/CorteCajaDiarioPage';
import DesempenoCoachesPage from './components/gerencia/DesempenoCoachesPage';
import TemporadasAcademiaPage from './components/gerencia/TemporadasAcademiaPage';
import ClavesCancelacionPagosPage from './components/gerencia/ClavesCancelacionPagosPage';
import PagosPorVerificarPage from './components/PagosPorVerificarPage';
import MiPerfilPage from './components/MiPerfilPage';
import ApiLogger from './components/ApiLogger';
import PortalApp from './components/portal/PortalApp';
import { AppView } from './types';
import { useSession } from './auth/AuthProvider';
import {
  canGestionarUsuarios,
  canVerListaRevision,
  isSoloAgregarUsuarios,
  canVerDesempenoCoaches,
  canVerTemporadasAcademia,
  canVerPagos,
  canVerGastos,
  canVerCorporativo,
  canVerMontos,
  canVerNominaCoaches,
  canVerVentas,
  canVerEstimacionCursoVerano,
  canVerAuditoria,
  canGenerarClavesCancelacion,
  vistaInicialTrasLogin,
  isPortalUser,
} from './utils/permisos';
import { canVerGerenciaCatalogos } from './utils/permisosCatalogo';
import { AlertCircle } from 'lucide-react';
import { APP_COPYRIGHT, APP_VERSION } from './constants/brand';

export default function App() {
  const { session, status, signOut } = useSession();
  const user = session?.user ?? null;
  const [activeView, setView] = useState<AppView>('login');

  useEffect(() => {
    if (status === 'loading') return;
    if (status === 'unauthenticated') {
      setView('login');
      return;
    }
    if (status === 'authenticated' && user) {
      setView((current) => {
        if (current === 'login') {
          return vistaInicialTrasLogin(user);
        }
        return current;
      });
    }
  }, [status, user?.id, user?.rol]);

  useEffect(() => {
    if (status !== 'authenticated' || !user) return;
    if (activeView === 'lista-revision' && !canVerListaRevision(user)) {
      setView(user.rol === 'administrador' ? 'auditoria' : 'attendance');
    }
    if (activeView === 'gerencia-catalogos' && !canVerGerenciaCatalogos(user)) {
      setView(user.rol === 'administrador' ? 'auditoria' : 'attendance');
    }
    if (activeView === 'desempeno-coaches' && !canVerDesempenoCoaches(user)) {
      setView(user.rol === 'administrador' ? 'auditoria' : 'attendance');
    }
    if (activeView === 'temporadas-academia' && !canVerTemporadasAcademia(user)) {
      setView(user.rol === 'administrador' ? 'auditoria' : 'attendance');
    }
    if (activeView === 'claves-cancelacion-pagos' && !canGenerarClavesCancelacion(user)) {
      setView(user.rol === 'administrador' ? 'auditoria' : 'attendance');
    }
    if (activeView === 'nomina-coaches' && !canVerNominaCoaches(user)) {
      setView(user.rol === 'administrador' ? 'auditoria' : 'attendance');
    }
    if (
      activeView === 'pagos-por-verificar' &&
      user.rol !== 'coordinador' &&
      user.rol !== 'administrador'
    ) {
      setView('pagos');
    }
  }, [status, user, activeView]);

  const handleLogout = () => {
    signOut();
    window.parent.postMessage({erpLogout:true}, location.origin);
  };

  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm">
        Cargando sesión…
      </div>
    );
  }

  if (user && isPortalUser(user)) {
    return (
      <div id="app-root-container" className="min-h-screen antialiased">
        <PortalApp user={user} onLogout={handleLogout} />
        {import.meta.env.DEV ? <ApiLogger /> : null}
      </div>
    );
  }

  return (
    <div
      id="app-root-container"
      className="min-h-screen bg-slate-50 text-slate-900 flex flex-col antialiased"
    >
      <a href="#/" target="_parent" className="flex min-h-11 items-center bg-slate-900 px-5 text-sm font-semibold text-white">← Volver a Futsi</a>
      <Header user={user} onLogout={handleLogout} activeView={activeView} setView={setView} />

      <main
        className={`flex-1 w-full mx-auto flex flex-col gap-6 items-stretch ${
          activeView === 'gerencia-catalogos'
            ? 'max-w-[100%] px-2 py-4 sm:px-3 md:px-4 md:py-5'
            : 'max-w-[1400px] px-4 py-6 md:py-8'
        }`}
      >
        <div className="w-full flex flex-col justify-center min-w-0">
          {activeView === 'login' && !user && (
            <div className="p-6 text-center">
              <p>No pudimos abrir el ERP con esta sesión.</p>
              <button className="min-h-11 px-4" onClick={()=>window.parent.location.reload()}>Reintentar</button>
            </div>
          )}

          {/* Authenticated views */}
          {user && activeView === 'attendance' && (
            <AttendancePage user={user} />
          )}

          {user && activeView === 'pagos' && (
            canVerPagos(user) ? (
              <PagosHubPage user={user} setView={setView} />
            ) : (
              <div className="text-center p-8 bg-neutral-950/60 border border-neutral-800 rounded-3xl max-w-sm mx-auto space-y-4">
                <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
                <div>
                  <h3 className="text-sm font-bold text-neutral-200">Acceso Restringido</h3>
                  <p className="text-xs text-neutral-400 mt-1">
                    No tienes permiso para registrar pagos e ingresos (pagos.registrar o caja.ver).
                  </p>
                </div>
                <button
                  id="btn-error-go-attendance"
                  onClick={() => setView('attendance')}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-xs transition cursor-pointer"
                >
                  Ir a Asistencia
                </button>
              </div>
            )
          )}

          {user && activeView === 'precargas' && (
            canVerPagos(user) ? (
              <PrecargasNavalPage user={user} />
            ) : (
              <div className="text-center p-8 bg-neutral-950/60 border border-neutral-800 rounded-3xl max-w-sm mx-auto space-y-4">
                <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
                <div>
                  <h3 className="text-sm font-bold text-neutral-200">Acceso Restringido</h3>
                  <p className="text-xs text-neutral-400 mt-1">
                    No tienes permiso para ver precargas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setView('attendance')}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-xs transition cursor-pointer"
                >
                  Ir a Asistencia
                </button>
              </div>
            )
          )}

          {user && activeView === 'egresos' && (
            canVerGastos(user) ? (
              <EgresosHubPage user={user} />
            ) : (
              <div className="text-center p-8 bg-neutral-950/60 border border-neutral-800 rounded-3xl max-w-sm mx-auto space-y-4">
                <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
                <div>
                  <h3 className="text-sm font-bold text-neutral-200">Acceso Restringido</h3>
                  <p className="text-xs text-neutral-400 mt-1">
                    No tienes permiso para registrar egresos (egresos.registrar o movimientos.registrar).
                  </p>
                </div>
                <button
                  id="btn-error-go-attendance-egresos"
                  onClick={() => setView('attendance')}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-xs transition cursor-pointer"
                >
                  Ir a Asistencia
                </button>
              </div>
            )
          )}

          {user && activeView === 'corporativo' && (
            canVerCorporativo(user) ? (
              <CorporativoPage user={user} />
            ) : (
              <div className="text-center p-8 bg-neutral-950/60 border border-neutral-800 rounded-3xl max-w-sm mx-auto space-y-4">
                <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
                <div>
                  <h3 className="text-sm font-bold text-neutral-200">Acceso Restringido</h3>
                  <p className="text-xs text-neutral-400 mt-1">
                    Solo coordinadores y administradores pueden registrar egresos corporativos.
                  </p>
                </div>
                <button
                  id="btn-error-go-attendance"
                  onClick={() => setView('attendance')}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-xs transition cursor-pointer"
                >
                  Ir a Asistencia
                </button>
              </div>
            )
          )}

          {user && activeView === 'ventas' && (
            canVerVentas(user) ? (
              <EstimacionVentasPage user={user} />
            ) : (
              <div className="text-center p-8 bg-neutral-950/60 border border-neutral-800 rounded-3xl max-w-sm mx-auto space-y-4">
                <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
                <div>
                  <h3 className="text-sm font-bold text-neutral-200">Acceso Restringido</h3>
                  <p className="text-xs text-neutral-400 mt-1">
                    La estimación de ventas es exclusiva para administradores.
                  </p>
                </div>
              </div>
            )
          )}

          {user && activeView === 'ventas-curso-verano' && (
            canVerEstimacionCursoVerano(user) ? (
              <EstimacionCursoVeranoPage user={user} />
            ) : (
              <div className="text-center p-8 bg-neutral-950/60 border border-neutral-800 rounded-3xl max-w-sm mx-auto space-y-4">
                <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
                <div>
                  <h3 className="text-sm font-bold text-neutral-200">Acceso Restringido</h3>
                  <p className="text-xs text-neutral-400 mt-1">
                    Necesitas permiso de reportes, inputs u outputs del curso de verano.
                  </p>
                </div>
              </div>
            )
          )}

          {user && activeView === 'lista-revision' && canVerListaRevision(user) && (
            <ListaRevisionPage user={user} />
          )}

          {user && activeView === 'gerencia-catalogos' && canVerGerenciaCatalogos(user) && (
            <GerenciaCatalogosPage user={user} setView={setView} />
          )}

          {user && activeView === 'corte-caja-diario' && (
            <CorteCajaDiarioPage user={user} />
          )}

          {user && activeView === 'claves-cancelacion-pagos' && canGenerarClavesCancelacion(user) && (
            <ClavesCancelacionPagosPage user={user} />
          )}

          {user &&
            activeView === 'pagos-por-verificar' &&
            (user.rol === 'coordinador' || user.rol === 'administrador') && (
            <PagosPorVerificarPage user={user} />
          )}

          {user && activeView === 'desempeno-coaches' && canVerDesempenoCoaches(user) && (
            <DesempenoCoachesPage user={user} />
          )}

          {user && activeView === 'temporadas-academia' && canVerTemporadasAcademia(user) && (
            <TemporadasAcademiaPage user={user} />
          )}

          {user && activeView === 'admin-usuarios' && (
            canGestionarUsuarios(user) ? (
              <AdminUsuariosPage user={user} />
            ) : isSoloAgregarUsuarios(user) ? (
              <AgregarUsuariosPage user={user} />
            ) : (
              <div className="text-center p-8 bg-neutral-950/60 border border-neutral-800 rounded-3xl max-w-sm mx-auto space-y-4">
                <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
                <div>
                  <h3 className="text-sm font-bold text-neutral-200">Acceso Restringido</h3>
                  <p className="text-xs text-neutral-400 mt-1">
                    Necesitas el permiso usuarios.agregar o usuarios.gestionar.
                  </p>
                </div>
              </div>
            )
          )}

          {user && activeView === 'montos-ingreso' && (
            canVerMontos(user) ? (
              <MontosClavesIngresoPage user={user} />
            ) : (
              <div className="text-center p-8 bg-neutral-950/60 border border-neutral-800 rounded-3xl max-w-sm mx-auto space-y-4">
                <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
                <div>
                  <h3 className="text-sm font-bold text-neutral-200">Acceso Restringido</h3>
                  <p className="text-xs text-neutral-400 mt-1">
                    La configuración de montos predefinidos es para coordinadores y administradores.
                  </p>
                </div>
              </div>
            )
          )}

          {user && activeView === 'nomina-coaches' && (
            canVerNominaCoaches(user) ? (
              <NominaCoachesPage user={user} />
            ) : (
              <div className="text-center p-8 bg-neutral-950/60 border border-neutral-800 rounded-3xl max-w-sm mx-auto space-y-4">
                <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
                <div>
                  <h3 className="text-sm font-bold text-neutral-200">Acceso Restringido</h3>
                  <p className="text-xs text-neutral-400 mt-1">
                    La configuración de nómina de coaches es para coordinadores y administradores.
                  </p>
                </div>
              </div>
            )
          )}

          {user && activeView === 'perfil' && <MiPerfilPage />}

          {user && activeView === 'auditoria' && (
            canVerAuditoria(user) || user.rol === 'administrador' ? (
              <DashboardDuenoPage user={user} />
            ) : (
              <div className="text-center p-8 shell-card max-w-sm mx-auto space-y-4">
                <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-800">Acceso restringido</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    El dashboard de auditoría es exclusivo para administradores.
                  </p>
                </div>
                <button
                  id="btn-error-go-attendance"
                  onClick={() => setView('attendance')}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-medium rounded-xl text-xs transition cursor-pointer"
                >
                  Ir a asistencia
                </button>
              </div>
            )
          )}

          {!user && activeView !== 'login' && (
            <div className="text-center p-8 shell-card max-w-sm mx-auto space-y-4">
              <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
              <div>
                <h3 className="text-sm font-semibold text-slate-800">Ingreso requerido</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Inicia sesión con tu cuenta para acceder a B-Power.
                </p>
              </div>
              <button
                id="btn-error-go-login"
                onClick={() => setView('login')}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-medium rounded-xl text-xs transition cursor-pointer"
              >
                Iniciar sesión
              </button>
            </div>
          )}
        </div>
      </main>

      <footer className="w-full text-center py-5 text-[10px] text-slate-400 space-y-0.5 mt-auto border-t border-slate-200/80 bg-white/60">
        <p>{APP_COPYRIGHT}</p>
        <p className="text-slate-400">Integración API · v{APP_VERSION}</p>
      </footer>

      {import.meta.env.DEV ? <ApiLogger /> : null}
    </div>
  );
}

