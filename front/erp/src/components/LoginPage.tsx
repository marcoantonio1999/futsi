/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { ApiService } from '../api';
import { consumeLogoutReason } from '../auth/sessionExpiry';
import { User } from '../types';
import { APP_DESCRIPTION, APP_NAME } from '../constants/brand';
import BrandLogo from './BrandLogo';
import { motion } from 'motion/react';
import { Mail, Lock, LogIn, AlertCircle, Eye, EyeOff } from 'lucide-react';

interface LoginPageProps {
  onLoginSuccess: (user: User, token: string) => void;
}

export default function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [contrasenia, setContrasenia] = useState('');
  const [mostrarContrasenia, setMostrarContrasenia] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const reason = consumeLogoutReason();
    if (reason) setError(reason);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !contrasenia) {
      setError('Por favor completa todos los campos.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await ApiService.login(email, contrasenia);
      localStorage.setItem('betis_mexico_token', response.token);
      onLoginSuccess(response.user, response.token);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error al iniciar sesión. Verifica tus credenciales o el estado del servidor.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <motion.div
      id="login-view-wrapper"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.3 }}
      className="w-full max-w-md mx-auto px-4 py-6"
    >
      <div id="login-card" className="shell-card overflow-hidden">
        <div className="px-6 pt-8 pb-6 border-b border-slate-100 bg-gradient-to-b from-slate-50 to-white">
          <BrandLogo className="justify-center flex-col items-center text-center [&>div:last-child]:text-center" />
          <p className="text-center text-sm text-slate-500 mt-4 leading-relaxed">{APP_DESCRIPTION}</p>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-1">
            <h2 className="text-lg font-semibold text-slate-900">Iniciar sesión</h2>
            <p className="text-xs text-slate-500">
              Accede al ERP o al portal de padres en {APP_NAME}
            </p>
          </div>

          <form id="form-login" onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div
                id="login-error-alert"
                className="flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-100 text-red-700 rounded-xl text-xs leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="login-email" className="block text-xs font-medium text-slate-600">
                Correo electrónico
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                  <Mail className="w-4 h-4" />
                </span>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-slate-800 transition placeholder-slate-400"
                  placeholder="tu@empresa.com"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="block text-xs font-medium text-slate-600">
                Contraseña
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                  <Lock className="w-4 h-4" />
                </span>
                <input
                  id="login-password"
                  type={mostrarContrasenia ? 'text' : 'password'}
                  value={contrasenia}
                  onChange={(e) => setContrasenia(e.target.value)}
                  className="w-full pl-10 pr-11 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-slate-800 transition placeholder-slate-400"
                  placeholder="••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setMostrarContrasenia((v) => !v)}
                  className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label={mostrarContrasenia ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  tabIndex={-1}
                >
                  {mostrarContrasenia ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              id="btn-login-submit"
              type="submit"
              disabled={isLoading}
              className="w-full flex items-center justify-center gap-2 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white font-semibold rounded-xl text-sm transition cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {isLoading ? 'Conectando…' : 'Entrar'}
            </button>
          </form>

          <p className="text-center text-[10px] text-slate-400">
            Las cuentas nuevas las crea un administrador desde Gerencia → Usuarios.
          </p>
        </div>
      </div>
    </motion.div>
  );
}
