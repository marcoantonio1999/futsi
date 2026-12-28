/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Vista reducida para usuarios con permiso usuarios.agregar (sin usuarios.gestionar).
 * POST /admin/usuarios — Swagger Filial PostgreSQL API
 */

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { User, Sede } from '../types';
import { ApiService } from '../api';
import { ApiRolUsuario, labelRolApi } from '../api/adminUsuariosMappers';
import { motion, AnimatePresence } from 'motion/react';
import {
  UserPlus,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Mail,
  User as UserIcon,
  Lock,
  MapPin,
} from 'lucide-react';

interface AgregarUsuariosPageProps {
  user: User;
}

const ROLES_ALTA: ApiRolUsuario[] = [
  'COORDINADOR',
  'ENTRENADOR',
  'CAJERO',
  'CONTADOR',
  'GERENTE_ZONA',
];

const ROLES_CON_SEDE: ApiRolUsuario[] = ['COORDINADOR', 'ENTRENADOR', 'CAJERO'];

export default function AgregarUsuariosPage({ user }: AgregarUsuariosPageProps) {
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [loadingSedes, setLoadingSedes] = useState(true);
  const [saving, setSaving] = useState(false);
  const [email, setEmail] = useState('');
  const [nombre, setNombre] = useState('');
  const [password, setPassword] = useState('');
  const [rol, setRol] = useState<ApiRolUsuario>('COORDINADOR');
  const [sedeId, setSedeId] = useState(user.sedeId ?? '');
  const [actionMessage, setActionMessage] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);

  const showMsg = useCallback((text: string, type: 'success' | 'error') => {
    setActionMessage({ text, type });
    setTimeout(() => setActionMessage(null), 6000);
  }, []);

  useEffect(() => {
    const load = async () => {
      setLoadingSedes(true);
      try {
        const list = await ApiService.getSedes();
        setSedes(list);
        if (!sedeId && user.sedeId) setSedeId(user.sedeId);
        else if (!sedeId && list.length === 1) setSedeId(list[0].id);
      } catch {
        showMsg('No se pudieron cargar las sedes.', 'error');
      } finally {
        setLoadingSedes(false);
      }
    };
    void load();
  }, [user.sedeId, showMsg]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const creado = await ApiService.createAdminUsuario({
        email: email.trim(),
        nombre: nombre.trim(),
        password,
        rol,
        sedeId: sedeId || undefined,
      });
      setEmail('');
      setNombre('');
      setPassword('');
      setRol('COORDINADOR');
      showMsg(`Cuenta creada: ${creado.email}`, 'success');
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo crear el usuario.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div id="agregar-usuarios-view" className="w-full mx-auto p-1.5 sm:p-4">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden border border-gray-100 max-w-lg mx-auto text-neutral-800">
        <div className="bg-gradient-to-r from-violet-900 via-indigo-800 to-violet-800 text-white p-5 sm:p-6 space-y-2">
          <div className="flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-violet-200" />
            <span className="font-extrabold text-sm uppercase tracking-wider">
              Agregar usuario
            </span>
          </div>
          <p className="text-xs text-violet-100/90">
            Alta de cuentas con tu permiso <strong className="font-mono">usuarios.agregar</strong>.
            Operador: {user.nombre}
          </p>
        </div>

        <AnimatePresence>
          {actionMessage && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className={`px-6 py-3 text-xs border-b flex items-center gap-2 ${
                actionMessage.type === 'error'
                  ? 'bg-red-50 text-red-800 border-red-100'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-100'
              }`}
            >
              {actionMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{actionMessage.text}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 sm:p-6 space-y-4">
          <label className="block text-[9px] font-bold text-gray-400 uppercase">
            Correo electrónico
            <div className="relative mt-1">
              <Mail className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-400" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-violet-500"
                placeholder="nuevo@filial.com"
              />
            </div>
          </label>

          <label className="block text-[9px] font-bold text-gray-400 uppercase">
            Nombre completo
            <div className="relative mt-1">
              <UserIcon className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-400" />
              <input
                type="text"
                required
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-violet-500"
                placeholder="Nombre del usuario"
              />
            </div>
          </label>

          <label className="block text-[9px] font-bold text-gray-400 uppercase">
            Contraseña temporal
            <div className="relative mt-1">
              <Lock className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-400" />
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-violet-500"
                placeholder="Mínimo 8 caracteres"
              />
            </div>
          </label>

          <label className="block text-[9px] font-bold text-gray-400 uppercase">
            Rol
            <select
              value={rol}
              onChange={(e) => setRol(e.target.value as ApiRolUsuario)}
              className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-xl text-sm font-bold focus:outline-none focus:ring-1 focus:ring-violet-500"
            >
              {ROLES_ALTA.map((r) => (
                <option key={r} value={r}>
                  {labelRolApi(r)}
                </option>
              ))}
            </select>
          </label>

          {ROLES_CON_SEDE.includes(rol) && (
            <label className="block text-[9px] font-bold text-gray-400 uppercase">
              Sede
              <div className="relative mt-1">
                <MapPin className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-400" />
                <select
                  required
                  value={sedeId}
                  onChange={(e) => setSedeId(e.target.value)}
                  disabled={loadingSedes}
                  className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-violet-500 disabled:opacity-60"
                >
                  <option value="">Selecciona sede…</option>
                  {sedes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre}
                    </option>
                  ))}
                </select>
              </div>
            </label>
          )}

          <button
            type="submit"
            disabled={saving || loadingSedes}
            className="w-full py-3 bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white rounded-xl font-black text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <UserPlus className="w-4 h-4" />
            )}
            Crear usuario
          </button>

          <p className="text-[10px] text-gray-400 text-center leading-relaxed">
            No tienes permiso para listar ni editar usuarios existentes. Solo puedes dar de alta
            nuevas cuentas.
          </p>
        </form>
      </div>
    </div>
  );
}
