/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Gestión de usuarios y permisos — GET/PATCH /admin/usuarios, PUT /admin/usuarios/:id/permisos
 */

import { useState, useEffect, useCallback, useMemo, type FormEvent } from 'react';
import { User, Sede } from '../types';
import { ApiService } from '../api';
import {
  ApiRolUsuario,
  labelRolApi,
  PermisoCatalogoItem,
  UsuarioAdmin,
} from '../api/adminUsuariosMappers';
import { canAgregarUsuarios } from '../utils/permisos';
import { motion, AnimatePresence } from 'motion/react';
import {
  Users,
  Shield,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Save,
  RotateCcw,
  Search,
  UserCog,
  UserPlus,
  KeyRound,
  Copy,
  Eye,
  X,
} from 'lucide-react';

interface AdminUsuariosPageProps {
  user: User;
}

const ROLES_API: ApiRolUsuario[] = [
  'ADMIN',
  'CONTADOR',
  'COORDINADOR',
  'ENTRENADOR',
  'CAJERO',
  'GERENTE_ZONA',
];

const ROLES_CON_SEDE: ApiRolUsuario[] = ['COORDINADOR', 'ENTRENADOR', 'CAJERO'];

export default function AdminUsuariosPage({ user }: AdminUsuariosPageProps) {
  const puedeCrear = canAgregarUsuarios(user);
  const esSuperUsuario = user.esSuperUsuario === true;
  const [usuarios, setUsuarios] = useState<UsuarioAdmin[]>([]);
  const [catalogo, setCatalogo] = useState<PermisoCatalogoItem[]>([]);
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [seleccionId, setSeleccionId] = useState<string | null>(null);
  const [filtroRol, setFiltroRol] = useState<ApiRolUsuario | ''>('');
  const [filtroActivo, setFiltroActivo] = useState<'todos' | 'activos' | 'inactivos'>('activos');
  const [busqueda, setBusqueda] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingDatos, setSavingDatos] = useState(false);
  const [savingPermisos, setSavingPermisos] = useState(false);
  const [mostrarAlta, setMostrarAlta] = useState(false);
  const [savingAlta, setSavingAlta] = useState(false);
  const [nuevoEmail, setNuevoEmail] = useState('');
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoPassword, setNuevoPassword] = useState('');
  const [nuevoRol, setNuevoRol] = useState<ApiRolUsuario>('COORDINADOR');
  const [nuevoSedeId, setNuevoSedeId] = useState('');

  const [editNombre, setEditNombre] = useState('');
  const [editRol, setEditRol] = useState<ApiRolUsuario>('COORDINADOR');
  const [editSedeId, setEditSedeId] = useState<string>('');
  const [editActivo, setEditActivo] = useState(true);
  const [usarPermisosRol, setUsarPermisosRol] = useState(true);
  const [permisosSeleccionados, setPermisosSeleccionados] = useState<string[]>([]);

  const [actionMessage, setActionMessage] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);
  const [passwordTemporal, setPasswordTemporal] = useState<{
    email: string;
    password: string;
  } | null>(null);
  const [claveAuthTemporal, setClaveAuthTemporal] = useState<{
    email: string;
    clave: string;
  } | null>(null);
  const [resettingPassword, setResettingPassword] = useState(false);

  const showMsg = useCallback((text: string, type: 'success' | 'error') => {
    setActionMessage({ text, type });
    setTimeout(() => setActionMessage(null), 5000);
  }, []);

  const cargarListado = useCallback(async () => {
    setLoading(true);
    try {
      const params: { activo?: boolean; rol?: ApiRolUsuario } = {};
      if (filtroActivo === 'activos') params.activo = true;
      if (filtroActivo === 'inactivos') params.activo = false;
      if (filtroRol) params.rol = filtroRol;

      const [lista, cat, listSedes] = await Promise.all([
        ApiService.getAdminUsuarios(params),
        ApiService.getAdminPermisosCatalogo(),
        ApiService.getSedes().catch(() => [] as Sede[]),
      ]);
      setUsuarios(lista);
      setCatalogo(cat);
      setSedes(listSedes);
      setSeleccionId((prev) => {
        if (prev && lista.some((u) => u.id === prev)) return prev;
        return lista[0]?.id ?? null;
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al cargar usuarios.';
      showMsg(message, 'error');
      setUsuarios([]);
    } finally {
      setLoading(false);
    }
  }, [filtroActivo, filtroRol, showMsg]);

  useEffect(() => {
    void cargarListado();
  }, [cargarListado]);

  const usuarioSeleccionado = useMemo(
    () => usuarios.find((u) => u.id === seleccionId) ?? null,
    [usuarios, seleccionId]
  );

  useEffect(() => {
    if (!usuarioSeleccionado) return;
    setPasswordTemporal(null);
    setEditNombre(usuarioSeleccionado.nombre);
    setEditRol(usuarioSeleccionado.rol);
    setEditSedeId(usuarioSeleccionado.sedeId ?? '');
    setEditActivo(usuarioSeleccionado.activo);
    setUsarPermisosRol(!usuarioSeleccionado.permisosPersonalizados);
    setPermisosSeleccionados([...usuarioSeleccionado.permisos]);
    if (
      claveAuthTemporal &&
      usuarioSeleccionado.email !== claveAuthTemporal.email
    ) {
      setClaveAuthTemporal(null);
    }
  }, [usuarioSeleccionado?.id]);

  const usuariosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return usuarios;
    return usuarios.filter(
      (u) =>
        u.nombre.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.rol.toLowerCase().includes(q)
    );
  }, [usuarios, busqueda]);

  const permisosPorModulo = useMemo(() => {
    const map = new Map<string, PermisoCatalogoItem[]>();
    for (const p of catalogo) {
      const list = map.get(p.modulo) ?? [];
      list.push(p);
      map.set(p.modulo, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [catalogo]);

  const hayCambiosDatos = useMemo(() => {
    if (!usuarioSeleccionado) return false;
    return (
      editNombre !== usuarioSeleccionado.nombre ||
      editRol !== usuarioSeleccionado.rol ||
      (editSedeId || null) !== (usuarioSeleccionado.sedeId ?? null) ||
      editActivo !== usuarioSeleccionado.activo
    );
  }, [usuarioSeleccionado, editNombre, editRol, editSedeId, editActivo]);

  const hayCambiosPermisos = useMemo(() => {
    if (!usuarioSeleccionado) return false;
    const personalizadoActual = usuarioSeleccionado.permisosPersonalizados;
    const usarRolActual = !personalizadoActual;
    if (usarPermisosRol !== usarRolActual) return true;
    if (usarPermisosRol) return false;
    const a = [...permisosSeleccionados].sort().join(',');
    const b = [...usuarioSeleccionado.permisos].sort().join(',');
    return a !== b;
  }, [usuarioSeleccionado, usarPermisosRol, permisosSeleccionados]);

  const togglePermiso = (codigo: string) => {
    setPermisosSeleccionados((prev) =>
      prev.includes(codigo) ? prev.filter((c) => c !== codigo) : [...prev, codigo]
    );
  };

  const aplicarPermisosRol = () => {
    if (!usuarioSeleccionado) return;
    setPermisosSeleccionados([...usuarioSeleccionado.permisosPorDefectoRol]);
  };

  const handleGuardarDatos = async () => {
    if (!usuarioSeleccionado) return;
    setSavingDatos(true);
    try {
      const actualizado = await ApiService.updateAdminUsuario(usuarioSeleccionado.id, {
        nombre: editNombre.trim(),
        rol: editRol,
        sedeId: editSedeId || null,
        activo: editActivo,
      });
      setUsuarios((prev) => prev.map((u) => (u.id === actualizado.id ? actualizado : u)));
      if (actualizado.claveAutorizacionTemporal) {
        setClaveAuthTemporal({
          email: actualizado.email,
          clave: actualizado.claveAutorizacionTemporal,
        });
        showMsg(
          'Datos actualizados. Se generó una clave de autorización única; cópiala ahora.',
          'success'
        );
      } else {
        showMsg('Datos del usuario actualizados.', 'success');
      }
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'Error al guardar.', 'error');
    } finally {
      setSavingDatos(false);
    }
  };

  const handleResetearPassword = async () => {
    if (!usuarioSeleccionado || !esSuperUsuario) return;
    const ok = window.confirm(
      `¿Generar una contraseña temporal nueva para ${usuarioSeleccionado.email}?\n\n` +
        'La contraseña actual se reemplaza y solo podrás ver la nueva una vez.'
    );
    if (!ok) return;
    setResettingPassword(true);
    setPasswordTemporal(null);
    try {
      const res = await ApiService.resetearPasswordAdminUsuario(usuarioSeleccionado.id);
      setPasswordTemporal({ email: res.email, password: res.passwordTemporal });
      showMsg('Contraseña temporal generada. Cópiala ahora.', 'success');
    } catch (err: unknown) {
      showMsg(
        err instanceof Error ? err.message : 'No se pudo resetear la contraseña.',
        'error'
      );
    } finally {
      setResettingPassword(false);
    }
  };

  const resetFormAlta = () => {
    setNuevoEmail('');
    setNuevoNombre('');
    setNuevoPassword('');
    setNuevoRol('COORDINADOR');
    setNuevoSedeId('');
  };

  const handleCrearUsuario = async (e: FormEvent) => {
    e.preventDefault();
    if (!puedeCrear) return;
    setSavingAlta(true);
    try {
      const creado = await ApiService.createAdminUsuario({
        email: nuevoEmail.trim(),
        nombre: nuevoNombre.trim(),
        password: nuevoPassword,
        rol: nuevoRol,
        sedeId: nuevoSedeId || undefined,
      });
      await cargarListado();
      setSeleccionId(creado.id);
      setMostrarAlta(false);
      resetFormAlta();
      if (creado.claveAutorizacionTemporal) {
        setClaveAuthTemporal({
          email: creado.email,
          clave: creado.claveAutorizacionTemporal,
        });
        showMsg(
          `Usuario ${creado.email} creado. Copia su clave de autorización única ahora.`,
          'success'
        );
      } else {
        showMsg(`Usuario ${creado.email} creado correctamente.`, 'success');
      }
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo crear el usuario.', 'error');
    } finally {
      setSavingAlta(false);
    }
  };

  const handleGuardarPermisos = async () => {
    if (!usuarioSeleccionado) return;
    setSavingPermisos(true);
    try {
      const actualizado = await ApiService.updateAdminUsuarioPermisos(usuarioSeleccionado.id, {
        usarPermisosRol,
        permisos: usarPermisosRol ? undefined : permisosSeleccionados,
      });
      setUsuarios((prev) => prev.map((u) => (u.id === actualizado.id ? actualizado : u)));
      showMsg('Permisos actualizados correctamente.', 'success');
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'Error al guardar permisos.', 'error');
    } finally {
      setSavingPermisos(false);
    }
  };

  const sedeNombre = (id?: string | null) =>
    sedes.find((s) => s.id === id)?.nombre || (id ? id : '—');

  return (
    <div id="admin-usuarios-view" className="w-full mx-auto p-1.5 sm:p-4">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden flex flex-col border border-gray-100 min-h-[700px] text-neutral-800">
        <div className="bg-gradient-to-r from-slate-900 via-indigo-900 to-violet-900 text-white p-5 sm:p-6 space-y-2 shadow-md">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-violet-200" />
            <span className="font-extrabold text-sm uppercase tracking-wider">
              Usuarios y permisos
            </span>
          </div>
          <p className="text-xs text-indigo-100/90 max-w-2xl">
            Administra cuentas, roles y permisos efectivos. Operador: {user.nombre}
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
                  : 'bg-indigo-50 text-indigo-900 border-indigo-100'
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

        <div className="flex flex-col lg:flex-row flex-1 min-h-0">
          {/* Listado */}
          <div className="lg:w-[320px] xl:w-[360px] border-b lg:border-b-0 lg:border-r border-gray-100 flex flex-col">
            <div className="p-4 space-y-3 border-b border-gray-100 bg-gray-50/60">
              {puedeCrear && (
                <div className="space-y-2">
                  {!mostrarAlta ? (
                    <button
                      type="button"
                      id="btn-admin-usuarios-agregar"
                      onClick={() => setMostrarAlta(true)}
                      className="w-full flex items-center justify-center gap-1.5 px-3 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-[10px] font-black cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Agregar usuario
                    </button>
                  ) : (
                    <form
                      onSubmit={(e) => void handleCrearUsuario(e)}
                      className="rounded-xl border border-violet-200 bg-violet-50/60 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] font-black uppercase text-violet-900 tracking-wider">
                          Nuevo usuario
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setMostrarAlta(false);
                            resetFormAlta();
                          }}
                          className="p-1 text-violet-700 hover:bg-violet-100 rounded cursor-pointer"
                          aria-label="Cerrar"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="email"
                        required
                        value={nuevoEmail}
                        onChange={(e) => setNuevoEmail(e.target.value)}
                        placeholder="Correo electrónico"
                        className="w-full px-2 py-1.5 border border-violet-200 rounded-lg text-xs"
                      />
                      <input
                        type="text"
                        required
                        value={nuevoNombre}
                        onChange={(e) => setNuevoNombre(e.target.value)}
                        placeholder="Nombre completo"
                        className="w-full px-2 py-1.5 border border-violet-200 rounded-lg text-xs"
                      />
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={nuevoPassword}
                        onChange={(e) => setNuevoPassword(e.target.value)}
                        placeholder="Contraseña (mín. 8 caracteres)"
                        className="w-full px-2 py-1.5 border border-violet-200 rounded-lg text-xs"
                      />
                      <select
                        value={nuevoRol}
                        onChange={(e) => setNuevoRol(e.target.value as ApiRolUsuario)}
                        className="w-full px-2 py-1.5 border border-violet-200 rounded-lg text-xs font-bold"
                      >
                        {ROLES_API.map((r) => (
                          <option key={r} value={r}>
                            {labelRolApi(r)}
                          </option>
                        ))}
                      </select>
                      {ROLES_CON_SEDE.includes(nuevoRol) && (
                        <select
                          required
                          value={nuevoSedeId}
                          onChange={(e) => setNuevoSedeId(e.target.value)}
                          className="w-full px-2 py-1.5 border border-violet-200 rounded-lg text-xs"
                        >
                          <option value="">Selecciona sede…</option>
                          {sedes.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.nombre}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="submit"
                        disabled={savingAlta}
                        className="w-full py-2 bg-violet-700 hover:bg-violet-800 disabled:opacity-50 text-white rounded-lg text-[10px] font-black flex items-center justify-center gap-1 cursor-pointer"
                      >
                        {savingAlta ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <UserPlus className="w-3.5 h-3.5" />
                        )}
                        Crear cuenta
                      </button>
                    </form>
                  )}
                </div>
              )}
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-400" />
                <input
                  type="search"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar nombre o email…"
                  className="w-full pl-8 pr-2 py-2 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={filtroActivo}
                  onChange={(e) =>
                    setFiltroActivo(e.target.value as typeof filtroActivo)
                  }
                  className="px-2 py-1.5 border border-gray-200 rounded-lg text-[10px] font-bold"
                >
                  <option value="activos">Activos</option>
                  <option value="inactivos">Inactivos</option>
                  <option value="todos">Todos</option>
                </select>
                <select
                  value={filtroRol}
                  onChange={(e) => setFiltroRol(e.target.value as ApiRolUsuario | '')}
                  className="px-2 py-1.5 border border-gray-200 rounded-lg text-[10px] font-bold"
                >
                  <option value="">Todos los roles</option>
                  {ROLES_API.map((r) => (
                    <option key={r} value={r}>
                      {labelRolApi(r)}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-[10px] text-gray-400 font-bold">
                {usuariosFiltrados.length} usuario(s)
              </p>
            </div>

            <div className="flex-1 overflow-y-auto max-h-[28rem] lg:max-h-none">
              {loading ? (
                <p className="text-xs text-gray-400 flex items-center justify-center gap-2 py-12">
                  <Loader2 className="w-4 h-4 animate-spin" /> Cargando…
                </p>
              ) : usuariosFiltrados.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-12">Sin usuarios</p>
              ) : (
                usuariosFiltrados.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSeleccionId(u.id)}
                    className={`w-full text-left px-4 py-3 border-b border-gray-50 transition cursor-pointer ${
                      seleccionId === u.id
                        ? 'bg-indigo-50 border-l-4 border-l-indigo-600'
                        : 'hover:bg-gray-50 border-l-4 border-l-transparent'
                    }`}
                  >
                    <p className="text-xs font-black text-gray-800 truncate">{u.nombre}</p>
                    <p className="text-[10px] text-gray-500 truncate">{u.email}</p>
                    <div className="flex flex-wrap gap-1 mt-1">
                      <span className="text-[9px] font-bold bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded">
                        {labelRolApi(u.rol)}
                      </span>
                      {!u.activo && (
                        <span className="text-[9px] font-bold bg-red-100 text-red-700 px-1.5 py-0.5 rounded">
                          Inactivo
                        </span>
                      )}
                      {u.permisosPersonalizados && (
                        <span className="text-[9px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
                          Permisos custom
                        </span>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Detalle */}
          <div className="flex-1 p-5 sm:p-6 overflow-y-auto space-y-6">
            {!usuarioSeleccionado ? (
              <p className="text-sm text-gray-400 text-center py-16">
                Selecciona un usuario de la lista.
              </p>
            ) : (
              <>
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                    <UserCog className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-gray-800">
                      {usuarioSeleccionado.nombre}
                    </h3>
                    <p className="text-xs text-gray-500">{usuarioSeleccionado.email}</p>
                    <p className="text-[10px] text-gray-400 mt-1">
                      Sede: {sedeNombre(usuarioSeleccionado.sedeId)} ·{' '}
                      {usuarioSeleccionado.permisos.length} permisos efectivos
                    </p>
                  </div>
                </div>

                {/* Datos del usuario */}
                <section className="rounded-xl border border-gray-100 p-4 space-y-3">
                  <h4 className="text-xs font-black uppercase text-gray-500 tracking-wider">
                    Datos del usuario
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="sm:col-span-2 text-[9px] font-bold text-gray-400 uppercase">
                      Nombre
                      <input
                        value={editNombre}
                        onChange={(e) => setEditNombre(e.target.value)}
                        className="mt-1 w-full px-2 py-1.5 border rounded-lg text-xs block"
                      />
                    </label>
                    <label className="text-[9px] font-bold text-gray-400 uppercase">
                      Rol
                      <select
                        value={editRol}
                        onChange={(e) => setEditRol(e.target.value as ApiRolUsuario)}
                        className="mt-1 w-full px-2 py-1.5 border rounded-lg text-xs font-bold block"
                      >
                        {ROLES_API.map((r) => (
                          <option key={r} value={r}>
                            {labelRolApi(r)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[9px] font-bold text-gray-400 uppercase">
                      Sede
                      <select
                        value={editSedeId}
                        onChange={(e) => setEditSedeId(e.target.value)}
                        className="mt-1 w-full px-2 py-1.5 border rounded-lg text-xs block"
                      >
                        <option value="">Sin sede</option>
                        {sedes.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.nombre}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="sm:col-span-2 flex items-center gap-2 cursor-pointer text-xs font-bold text-gray-600">
                      <input
                        type="checkbox"
                        checked={editActivo}
                        onChange={(e) => setEditActivo(e.target.checked)}
                        className="rounded border-gray-300 text-indigo-600"
                      />
                      Usuario activo
                    </label>
                  </div>
                  {esSuperUsuario ? (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/80 p-3 space-y-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5" />
                        Superusuario · contraseña temporal
                      </p>
                      <p className="text-[11px] text-amber-900/80">
                        Las contraseñas actuales no se pueden leer (están cifradas). Puedes generar
                        una nueva y verla una sola vez.
                      </p>
                      <button
                        type="button"
                        disabled={resettingPassword || usuarioSeleccionado.id === user.id}
                        onClick={() => void handleResetearPassword()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer"
                      >
                        {resettingPassword ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                        Generar y mostrar contraseña temporal
                      </button>
                      {passwordTemporal ? (
                        <div className="mt-2 rounded-md bg-white border border-amber-200 px-3 py-2 space-y-1">
                          <p className="text-[10px] text-gray-500">
                            {passwordTemporal.email}
                          </p>
                          <div className="flex items-center gap-2">
                            <code className="text-sm font-bold text-gray-900 tracking-wide break-all">
                              {passwordTemporal.password}
                            </code>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(passwordTemporal.password);
                                showMsg('Contraseña copiada.', 'success');
                              }}
                              className="shrink-0 p-1.5 rounded-md bg-gray-100 hover:bg-gray-200 cursor-pointer"
                              title="Copiar"
                            >
                              <Copy className="w-3.5 h-3.5 text-gray-700" />
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  {claveAuthTemporal &&
                  claveAuthTemporal.email === usuarioSeleccionado.email ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 space-y-2">
                      <p className="text-[10px] font-black uppercase tracking-wider text-emerald-900">
                        Clave de autorización por defecto (única)
                      </p>
                      <p className="text-[10px] text-emerald-800/90">
                        Cada admin/coordinador recibe una clave distinta. Cópiala ahora; no se
                        vuelve a mostrar.
                      </p>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 text-sm font-bold font-mono text-emerald-950 break-all bg-white/80 rounded-lg px-2 py-1.5 border border-emerald-100">
                          {claveAuthTemporal.clave}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(claveAuthTemporal.clave);
                            showMsg('Clave de autorización copiada.', 'success');
                          }}
                          className="shrink-0 p-1.5 rounded-md bg-emerald-100 hover:bg-emerald-200 cursor-pointer"
                          title="Copiar"
                        >
                          <Copy className="w-3.5 h-3.5 text-emerald-800" />
                        </button>
                      </div>
                    </div>
                  ) : null}
                  <div className="flex gap-2 justify-end">
                    <button
                      type="button"
                      disabled={!hayCambiosDatos || savingDatos}
                      onClick={() => void handleGuardarDatos()}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer"
                    >
                      {savingDatos ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      Guardar datos
                    </button>
                  </div>
                </section>

                {/* Permisos */}
                <section className="rounded-xl border border-gray-100 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-black uppercase text-gray-500 tracking-wider flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5" /> Permisos
                    </h4>
                    <label className="flex items-center gap-2 text-[10px] font-bold text-gray-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={usarPermisosRol}
                        onChange={(e) => {
                          setUsarPermisosRol(e.target.checked);
                          if (e.target.checked && usuarioSeleccionado) {
                            setPermisosSeleccionados([
                              ...usuarioSeleccionado.permisosPorDefectoRol,
                            ]);
                          }
                        }}
                        className="rounded border-gray-300 text-indigo-600"
                      />
                      Usar permisos por defecto del rol
                    </label>
                  </div>

                  {!usarPermisosRol && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={aplicarPermisosRol}
                        className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" /> Copiar permisos del rol
                      </button>
                    </div>
                  )}

                  <div
                    className={`space-y-4 max-h-80 overflow-y-auto pr-1 ${
                      usarPermisosRol ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    {permisosPorModulo.length === 0 ? (
                      <p className="text-xs text-gray-400">Catálogo de permisos vacío.</p>
                    ) : (
                      permisosPorModulo.map(([modulo, items]) => (
                        <div key={modulo}>
                          <p className="text-[10px] font-black uppercase text-indigo-700 mb-2">
                            {modulo}
                          </p>
                          <div className="space-y-1.5">
                            {items.map((p) => (
                              <label
                                key={p.codigo}
                                className="flex items-start gap-2 p-2 rounded-lg border border-gray-100 bg-gray-50/50 cursor-pointer hover:bg-white"
                              >
                                <input
                                  type="checkbox"
                                  checked={permisosSeleccionados.includes(p.codigo)}
                                  onChange={() => togglePermiso(p.codigo)}
                                  className="mt-0.5 rounded border-gray-300 text-indigo-600"
                                />
                                <span className="min-w-0">
                                  <span className="text-[10px] font-mono font-bold text-gray-800 block">
                                    {p.codigo}
                                  </span>
                                  <span className="text-[10px] text-gray-500">{p.descripcion}</span>
                                </span>
                              </label>
                            ))}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {usarPermisosRol && usuarioSeleccionado && (
                    <p className="text-[10px] text-gray-500 bg-indigo-50 rounded-lg px-3 py-2">
                      Se aplicarán los {usuarioSeleccionado.permisosPorDefectoRol.length}{' '}
                      permisos por defecto de{' '}
                      <strong>{labelRolApi(usuarioSeleccionado.rol)}</strong>.
                    </p>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!hayCambiosPermisos || savingPermisos}
                      onClick={() => void handleGuardarPermisos()}
                      className="px-4 py-2 bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer"
                    >
                      {savingPermisos ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Shield className="w-3.5 h-3.5" />
                      )}
                      Guardar permisos
                    </button>
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
