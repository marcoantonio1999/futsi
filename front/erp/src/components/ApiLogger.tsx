/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from 'react';
import {
  ApiService,
  getApiLogs,
  clearApiLogs,
  subscribeToLogs,
  getApiConfig,
  setApiConfig,
} from '../api';
import { ApiLog } from '../types';
import { Terminal, Trash2, Wifi, WifiOff, Settings, AlertTriangle, ChevronDown, ChevronUp, CheckCircle, XCircle } from 'lucide-react';

export default function ApiLogger() {
  const [isOpen, setIsOpen] = useState(false);
  const [logs, setLogs] = useState<ApiLog[]>([]);
  const [config, setConfig] = useState(getApiConfig());
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'online' | 'offline'>('idle');
  const [activeTab, setActiveTab] = useState<'logs' | 'settings'>('logs');

  useEffect(() => {
    setLogs(getApiLogs());
    const unsubscribe = subscribeToLogs(() => {
      setLogs(getApiLogs());
    });

    const handleConfigChange = () => {
      setConfig(getApiConfig());
    };
    window.addEventListener('betis_config_changed', handleConfigChange);

    return () => {
      unsubscribe();
      window.removeEventListener('betis_config_changed', handleConfigChange);
    };
  }, []);

  // Ping test the real Swagger backend on localhost:3012
  const programmaticallyTestBackend = async () => {
    setTestStatus('testing');
    try {
      const health = await ApiService.checkHealth();
      setTestStatus(health.status === 'success' ? 'online' : 'offline');
    } catch {
      setTestStatus('offline');
    }
  };

  const handleToggleMock = () => {
    const newMock = !config.modoMock;
    setApiConfig({
      ...config,
      modoMock: newMock
    });
  };

  const handleUpdateUrl = (url: string) => {
    setApiConfig({
      ...config,
      apiBaseUrl: url
    });
  };

  return (
    <div id="api-logger-container" className="fixed bottom-4 right-4 z-50 max-w-full md:max-w-xl w-[92vw] font-mono text-xs">
      {/* Mini activator pill */}
      {!isOpen && (
        <button
          id="btn-logger-activate"
          onClick={() => setIsOpen(true)}
          className="flex items-center gap-2 px-3 py-2 bg-neutral-900 border border-neutral-700 text-neutral-300 rounded-full shadow-lg hover:bg-neutral-800 transition-all hover:scale-105 cursor-pointer"
        >
          <Terminal className="w-4 h-4 text-emerald-400 animate-pulse" />
          <span>Swagger API Logs</span>
          <span className={`w-2.5 h-2.5 rounded-full ${config.modoMock ? 'bg-amber-400' : 'bg-emerald-500'}`} />
        </button>
      )}

      {/* Main Dev Console */}
      {isOpen && (
        <div id="logger-panel" className="bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[420px]">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-neutral-900 border-b border-neutral-800">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-emerald-400" />
              <span className="font-semibold text-neutral-200">Consola de Integración Swagger</span>
            </div>
            
            <div className="flex items-center gap-2">
              <button
                id="btn-logger-tab-logs"
                onClick={() => setActiveTab('logs')}
                className={`px-2 py-0.5 rounded transition ${activeTab === 'logs' ? 'bg-neutral-800 text-white font-medium' : 'text-neutral-400 hover:text-white'}`}
              >
                Peticiones
              </button>
              <button
                id="btn-logger-tab-settings"
                onClick={() => setActiveTab('settings')}
                className={`px-2 py-0.5 rounded transition ${activeTab === 'settings' ? 'bg-neutral-800 text-white font-medium' : 'text-neutral-400 hover:text-white'}`}
              >
                Servidor Config
              </button>
              <button
                id="btn-logger-close"
                onClick={() => setIsOpen(false)}
                className="p-1 text-neutral-400 hover:text-white transition rounded"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Quick Connection Indicator Banner */}
          <div className="px-4 py-1.5 bg-neutral-900/60 border-b border-neutral-800 flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-1.5 text-neutral-400">
              <span className="text-neutral-500">Modo de Operación:</span>
              {config.modoMock ? (
                <span className="text-amber-400 font-bold bg-amber-400/10 px-1.5 py-0.5 rounded border border-amber-400/20">
                  MOCK (Persistente Local)
                </span>
              ) : (
                <span className="text-emerald-400 font-bold bg-emerald-400/10 px-1.5 py-0.5 rounded border border-emerald-400/20">
                  REAL SWAGGER CLIENT
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                id="btn-logger-toggle-quick"
                onClick={handleToggleMock}
                className="px-2 py-0.5 rounded bg-neutral-800 text-white font-medium hover:bg-neutral-700 transition cursor-pointer"
              >
                Cambiar a {config.modoMock ? 'Real' : 'Mock'}
              </button>
            </div>
          </div>

          {/* Body Content */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-[220px]">
            {activeTab === 'logs' ? (
              logs.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-44 text-neutral-500 space-y-2 py-6">
                  <Terminal className="w-8 h-8 opacity-25" />
                  <p className="text-center">No hay peticiones realizadas aún.</p>
                  <p className="text-[10px] text-neutral-600 max-w-xs text-center">Navega por la app, crea un usuario, loguéate o toma asistencia para ver los endpoints dispararse.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[10px] text-neutral-500 border-b border-neutral-900 pb-1.5">
                    <span>Logs de Requests Recientes</span>
                    <button
                      id="btn-clear-logs"
                      onClick={clearApiLogs}
                      className="flex items-center gap-1 hover:text-red-400 transition"
                    >
                      <Trash2 className="w-3 h-3" /> Limpiar
                    </button>
                  </div>
                  {logs.map((log) => (
                    <LogItem key={log.id} log={log} />
                  ))}
                </div>
              )
            ) : (
              <div className="space-y-4 py-2">
                <div>
                  <label className="block text-emerald-400 font-bold mb-1">Backend Swagger Base URL</label>
                  <input
                    id="input-logger-api-url"
                    type="text"
                    value={config.apiBaseUrl}
                    onChange={(e) => handleUpdateUrl(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-800 text-white rounded px-2 py-1.5 focus:outline-none focus:border-emerald-500"
                    placeholder="http://localhost:3012/api"
                  />
                  <p className="text-[10px] text-neutral-500 mt-1">
                    Apunte esto al host donde corre el Swagger oficial del Betis México. Por defecto es <span className="text-neutral-300">http://localhost:3012/api</span>.
                  </p>
                </div>

                <div className="p-3 bg-neutral-900/40 border border-neutral-800 rounded space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-neutral-200">Prueba de Conexión</span>
                    <button
                      id="btn-logger-test-conn"
                      onClick={programmaticallyTestBackend}
                      className="px-2.5 py-1 bg-neutral-800 text-white rounded hover:bg-neutral-700 transition cursor-pointer"
                    >
                      {testStatus === 'testing' ? 'Conectando...' : 'Probar URL'}
                    </button>
                  </div>

                  <div className="flex items-center gap-2 text-[11px]">
                    {testStatus === 'idle' && (
                      <span className="text-neutral-400">Sin probar</span>
                    )}
                    {testStatus === 'testing' && (
                      <span className="text-amber-400 animate-pulse">Enviando ping GET /sedes...</span>
                    )}
                    {testStatus === 'online' && (
                      <span className="text-emerald-400 flex items-center gap-1 font-bold">
                        <CheckCircle className="w-3.5 h-3.5" /> Servidor Detectado (Online)
                      </span>
                    )}
                    {testStatus === 'offline' && (
                      <span className="text-red-400 flex items-center gap-1 font-bold">
                        <AlertTriangle className="w-3.5 h-3.5" /> Error de conexión (Offline en {config.apiBaseUrl})
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-[10px] text-neutral-500 space-y-1">
                  <span className="font-bold block text-neutral-400">Endpoints que utiliza esta Applet:</span>
                  <div className="bg-neutral-900 px-2 py-1.5 rounded divide-y divide-neutral-800 text-neutral-400 max-h-24 overflow-y-auto">
                    <div className="py-0.5">🟢 <span className="text-emerald-400 font-bold">POST</span> /auth/register</div>
                    <div className="py-0.5">🟢 <span className="text-emerald-400 font-bold">POST</span> /auth/login</div>
                    <div className="py-0.5">🔵 <span className="text-sky-400 font-bold">GET</span> /sedes</div>
                    <div className="py-0.5">🔵 <span className="text-sky-400 font-bold">GET</span> /grupos?sedeId=...</div>
                    <div className="py-0.5">🔵 <span className="text-sky-400 font-bold">GET</span> /jugadores?grupoId=...</div>
                    <div className="py-0.5">🔵 <span className="text-sky-400 font-bold">GET</span> /asistencia?grupoId=&amp;fecha=</div>
                    <div className="py-0.5">🟢 <span className="text-emerald-400 font-bold">POST</span> /asistencia (con lock check)</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// Log view item with collapsible details
function LogItem({ log }: { log: ApiLog; key?: any }) {
  const [expanded, setExpanded] = useState(false);

  const getMethodColor = (met: string) => {
    switch (met) {
      case 'GET': return 'bg-sky-500/10 text-sky-400 border-sky-500/20';
      case 'POST': return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
      default: return 'bg-neutral-500/10 text-neutral-300 border-neutral-500/20';
    }
  };

  return (
    <div className="border border-neutral-900 bg-neutral-950/40 rounded-lg overflow-hidden">
      {/* Logger Summary Header */}
      <div 
        onClick={() => setExpanded(!expanded)}
        className="flex items-center justify-between p-2 cursor-pointer hover:bg-neutral-900/40 transition select-none"
      >
        <div className="flex items-center gap-1.5 overflow-hidden">
          <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${getMethodColor(log.metodo)}`}>
            {log.metodo}
          </span>
          <span className="text-neutral-300 truncate font-mono text-[11px]" title={log.endpoint}>
            {log.endpoint}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="text-neutral-600 text-[10px]">{log.timestamp}</span>
          {log.exitoso ? (
            <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />
          ) : (
            <XCircle className="w-3.5 h-3.5 text-red-500" />
          )}
          {expanded ? <ChevronUp className="w-3 h-3 text-neutral-500" /> : <ChevronDown className="w-3 h-3 text-neutral-500" />}
        </div>
      </div>

      {/* Accordion Expansion */}
      {expanded && (
        <div className="p-2 border-t border-neutral-900 bg-neutral-950/80 text-[10px] space-y-2 divider-y divide-neutral-900">
          <div>
            <span className="text-neutral-500">URL Completa:</span>
            <div className="text-neutral-300 break-all select-all font-mono py-0.5 bg-neutral-900 px-1 rounded mt-0.5">
              {log.modoMock ? 'Simulado en Navegador (Mock)' : `${getApiConfig().apiBaseUrl}${log.endpoint}`}
            </div>
          </div>

          {log.payload && (
            <div>
              <span className="text-neutral-500">Request Body:</span>
              <pre className="text-orange-400 bg-neutral-900 p-1 rounded mt-0.5 max-h-24 overflow-y-auto select-all whitespace-pre-wrap">
                {JSON.stringify(log.payload, null, 2)}
              </pre>
            </div>
          )}

          <div>
            <span className="text-neutral-500">Response Object:</span>
            <pre className={`p-1 rounded mt-0.5 max-h-36 overflow-y-auto select-all whitespace-pre-wrap font-mono ${log.exitoso ? 'text-emerald-400 bg-emerald-950/10' : 'text-red-400 bg-red-950/10'}`}>
              {JSON.stringify(log.respuesta, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
