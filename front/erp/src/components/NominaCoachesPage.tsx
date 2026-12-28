/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Catálogo de nómina por sede: coaches y personal administrativo
 * con sueldo predefinido (sin duplicados).
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { User, Sede } from '../types';
import { ApiService } from '../api';
import type { NominaCoachMonto, NominaCoachDisponible } from '../api/nominaCoachesMontosMappers';
import { totalRubrosNominaCoach } from '../api/nominaCoachesMontosMappers';
import type { NominaAdminMonto, NominaAdminDisponible } from '../api/nominaAdminMontosMappers';
import { formatMonto } from '../constants/pagos';

type CoachDraft = {
  nombre: string;
  sueldo: number;
  sueldoExtra: number;
  viaticos: number;
  notas: string;
};

function draftDesdeCoach(c: NominaCoachMonto): CoachDraft {
  const rubros = totalRubrosNominaCoach({
    sueldo: c.sueldo,
    sueldoExtra: c.sueldoExtra,
    viaticos: c.viaticos,
    monto: c.monto,
  });
  return {
    nombre: c.nombre,
    sueldo: rubros.sueldo,
    sueldoExtra: rubros.sueldoExtra,
    viaticos: rubros.viaticos,
    notas: c.notas || '',
  };
}

function totalDraftCoach(d: CoachDraft): number {
  return totalRubrosNominaCoach(d).monto;
}
import { isSedeLocked, resolveInitialSedeId } from '../utils/roles';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import { motion, AnimatePresence } from 'motion/react';
import {
  DollarSign,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Wallet,
  MapPin,
  UserRound,
  Plus,
  Trash2,
  Users,
  UserPlus,
  Mail,
} from 'lucide-react';

interface NominaCoachesPageProps {
  user: User;
}

type TabNomina = 'coaches' | 'admin';
type ModoAltaCoach = 'existente' | 'nuevo';

export default function NominaCoachesPage({ user }: NominaCoachesPageProps) {
  const sedeLocked = isSedeLocked(user);

  const [sedes, setSedes] = useState<Sede[]>([]);
  const [sedeId, setSedeId] = useState('');
  const [tab, setTab] = useState<TabNomina>('coaches');
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filtro, setFiltro] = useState('');
  const [actionMessage, setActionMessage] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);

  const [coachCatalogo, setCoachCatalogo] = useState<NominaCoachMonto[]>([]);
  const [coachDisponibles, setCoachDisponibles] = useState<NominaCoachDisponible[]>([]);
  const [coachDrafts, setCoachDrafts] = useState<Record<string, CoachDraft>>({});
  const [modoAltaCoach, setModoAltaCoach] = useState<ModoAltaCoach>('nuevo');
  const [agregarCoachId, setAgregarCoachId] = useState('');
  const [agregarCoachSueldo, setAgregarCoachSueldo] = useState('');
  const [agregarCoachSueldoExtra, setAgregarCoachSueldoExtra] = useState('');
  const [agregarCoachViaticos, setAgregarCoachViaticos] = useState('');
  const [nuevoCoachNombre, setNuevoCoachNombre] = useState('');
  const [nuevoCoachEmail, setNuevoCoachEmail] = useState('');
  const [passwordTemporalMostrada, setPasswordTemporalMostrada] = useState<string | null>(null);

  const [adminCatalogo, setAdminCatalogo] = useState<NominaAdminMonto[]>([]);
  const [adminDisponibles, setAdminDisponibles] = useState<NominaAdminDisponible[]>([]);
  const [adminDrafts, setAdminDrafts] = useState<
    Record<string, { nombre: string; monto: number; notas: string }>
  >({});
  const [agregarAdminUsuarioId, setAgregarAdminUsuarioId] = useState('');
  const [agregarAdminNombre, setAgregarAdminNombre] = useState('');
  const [agregarAdminMonto, setAgregarAdminMonto] = useState('');

  const showMsg = useCallback((text: string, type: 'success' | 'error') => {
    setActionMessage({ text, type });
    setTimeout(() => setActionMessage(null), 5000);
  }, []);

  useEffect(() => {
    const loadSedes = async () => {
      setLoadingCatalog(true);
      try {
        const list = await cargarSedesOperativas(user);
        setSedes(list);
        setSedeId(resolveInitialSedeId(user, list));
      } catch {
        showMsg('Error al cargar sedes.', 'error');
      } finally {
        setLoadingCatalog(false);
      }
    };
    void loadSedes();
  }, [user, showMsg]);

  const cargar = useCallback(
    async (sid: string) => {
      if (!sid) return;
      setLoading(true);
      try {
        const [coaches, admin] = await Promise.all([
          ApiService.getNominaCoachesMontos(sid),
          ApiService.getNominaAdminMontos(sid),
        ]);
        setCoachCatalogo(coaches.catalogo);
        setCoachDisponibles(coaches.disponibles);
        setCoachDrafts(
          Object.fromEntries(coaches.catalogo.map((c) => [c.entrenadorId, draftDesdeCoach(c)]))
        );
        setAdminCatalogo(admin.catalogo);
        setAdminDisponibles(admin.disponibles);
        setAdminDrafts(
          Object.fromEntries(
            admin.catalogo.map((c) => [
              c.id,
              {
                nombre: c.nombre,
                monto: Number(c.monto) || 0,
                notas: c.notas || '',
              },
            ])
          )
        );
        setAgregarCoachId('');
        setAgregarCoachSueldo('');
        setAgregarCoachSueldoExtra('');
        setAgregarCoachViaticos('');
        setNuevoCoachNombre('');
        setNuevoCoachEmail('');
        setPasswordTemporalMostrada(null);
        setAgregarAdminUsuarioId('');
        setAgregarAdminNombre('');
        setAgregarAdminMonto('');
      } catch {
        showMsg('No se pudo cargar el catálogo de nómina.', 'error');
        setCoachCatalogo([]);
        setCoachDisponibles([]);
        setAdminCatalogo([]);
        setAdminDisponibles([]);
      } finally {
        setLoading(false);
      }
    },
    [showMsg]
  );

  useEffect(() => {
    if (sedeId) void cargar(sedeId);
  }, [sedeId, cargar]);

  const sedeNombre = sedes.find((s) => s.id === sedeId)?.nombre ?? '';

  const coachesFiltrados = useMemo(() => {
    const q = filtro.trim().toLowerCase();
    if (!q) return coachCatalogo;
    return coachCatalogo.filter(
      (f) =>
        f.nombre.toLowerCase().includes(q) ||
        f.email.toLowerCase().includes(q) ||
        (f.sedeAsignadaNombre || '').toLowerCase().includes(q)
    );
  }, [coachCatalogo, filtro]);

  const adminFiltrados = useMemo(() => {
    const q = filtro.trim().toLowerCase();
    if (!q) return adminCatalogo;
    return adminCatalogo.filter(
      (f) =>
        f.nombre.toLowerCase().includes(q) ||
        (f.email || '').toLowerCase().includes(q) ||
        (f.rol || '').toLowerCase().includes(q)
    );
  }, [adminCatalogo, filtro]);

  const cambiosCoach = useMemo(() => {
    return coachCatalogo.filter((c) => {
      const d = coachDrafts[c.entrenadorId];
      if (!d) return false;
      const base = draftDesdeCoach(c);
      return (
        d.nombre.trim() !== c.nombre ||
        d.sueldo !== base.sueldo ||
        d.sueldoExtra !== base.sueldoExtra ||
        d.viaticos !== base.viaticos ||
        (d.notas || '') !== (c.notas || '')
      );
    });
  }, [coachCatalogo, coachDrafts]);

  const cambiosAdmin = useMemo(() => {
    return adminCatalogo.filter((c) => {
      const d = adminDrafts[c.id];
      if (!d) return false;
      return (
        d.nombre.trim() !== c.nombre ||
        d.monto !== Number(c.monto || 0) ||
        (d.notas || '') !== (c.notas || '')
      );
    });
  }, [adminCatalogo, adminDrafts]);

  const aplicarCatalogoCoaches = (data: {
    catalogo: NominaCoachMonto[];
    disponibles: NominaCoachDisponible[];
  }) => {
    setCoachCatalogo(data.catalogo);
    setCoachDisponibles(data.disponibles);
    setCoachDrafts(
      Object.fromEntries(data.catalogo.map((c) => [c.entrenadorId, draftDesdeCoach(c)]))
    );
  };

  const rubrosAltaCoach = () =>
    totalRubrosNominaCoach({
      sueldo: Math.max(0, Number(agregarCoachSueldo) || 0),
      sueldoExtra: Math.max(0, Number(agregarCoachSueldoExtra) || 0),
      viaticos: Math.max(0, Number(agregarCoachViaticos) || 0),
    });

  const limpiarRubrosAltaCoach = () => {
    setAgregarCoachSueldo('');
    setAgregarCoachSueldoExtra('');
    setAgregarCoachViaticos('');
  };

  const aplicarCatalogoAdmin = (data: {
    catalogo: NominaAdminMonto[];
    disponibles: NominaAdminDisponible[];
  }) => {
    setAdminCatalogo(data.catalogo);
    setAdminDisponibles(data.disponibles);
    setAdminDrafts(
      Object.fromEntries(
        data.catalogo.map((c) => [
          c.id,
          {
            nombre: c.nombre,
            monto: Number(c.monto) || 0,
            notas: c.notas || '',
          },
        ])
      )
    );
  };

  const handleAgregarCoach = async () => {
    if (!sedeId || !agregarCoachId) return;
    const rubros = rubrosAltaCoach();
    if (!(rubros.monto > 0)) {
      showMsg('Indica al menos un rubro mayor a 0 (sueldo, extra o viáticos).', 'error');
      return;
    }
    if (coachCatalogo.some((c) => c.entrenadorId === agregarCoachId)) {
      showMsg('Ese coach ya está en el catálogo de esta sede.', 'error');
      return;
    }
    setSaving(true);
    try {
      const data = await ApiService.updateNominaCoachesMontos(
        [
          {
            entrenadorId: agregarCoachId,
            sueldo: rubros.sueldo,
            sueldoExtra: rubros.sueldoExtra,
            viaticos: rubros.viaticos,
            monto: rubros.monto,
            notas: null,
          },
        ],
        sedeId
      );
      aplicarCatalogoCoaches(data);
      setAgregarCoachId('');
      limpiarRubrosAltaCoach();
      showMsg('Coach agregado al catálogo.', 'success');
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudo agregar el coach.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRegistrarCoach = async () => {
    if (!sedeId) return;
    const nombre = nuevoCoachNombre.trim();
    const email = nuevoCoachEmail.trim().toLowerCase();
    const rubros = rubrosAltaCoach();
    if (!nombre) {
      showMsg('Indica el nombre del coach.', 'error');
      return;
    }
    if (!email || !email.includes('@')) {
      showMsg('Indica un correo válido.', 'error');
      return;
    }
    if (!(rubros.monto > 0)) {
      showMsg('Indica al menos un rubro mayor a 0 (sueldo, extra o viáticos).', 'error');
      return;
    }
    setSaving(true);
    setPasswordTemporalMostrada(null);
    try {
      const data = await ApiService.registrarCoachNomina({
        sedeId,
        nombre,
        email,
        sueldo: rubros.sueldo,
        sueldoExtra: rubros.sueldoExtra,
        viaticos: rubros.viaticos,
        monto: rubros.monto,
      });
      aplicarCatalogoCoaches(data);
      setNuevoCoachNombre('');
      setNuevoCoachEmail('');
      limpiarRubrosAltaCoach();
      if (data.passwordTemporal) {
        setPasswordTemporalMostrada(data.passwordTemporal);
        showMsg(
          `Coach registrado. Contraseña temporal: ${data.passwordTemporal}`,
          'success'
        );
      } else {
        showMsg('Coach registrado en el catálogo.', 'success');
      }
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudo registrar el coach.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleGuardarCoaches = async () => {
    if (!sedeId || cambiosCoach.length === 0) return;
    setSaving(true);
    try {
      const data = await ApiService.updateNominaCoachesMontos(
        cambiosCoach.map((c) => {
          const d = coachDrafts[c.entrenadorId] || draftDesdeCoach(c);
          const rubros = totalRubrosNominaCoach(d);
          return {
            entrenadorId: c.entrenadorId,
            nombre: d.nombre?.trim() || c.nombre,
            sueldo: rubros.sueldo,
            sueldoExtra: rubros.sueldoExtra,
            viaticos: rubros.viaticos,
            monto: rubros.monto,
            notas: d.notas?.trim() || null,
          };
        }),
        sedeId
      );
      aplicarCatalogoCoaches(data);
      showMsg(`Coaches actualizados (${cambiosCoach.length}).`, 'success');
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'Error al guardar.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleQuitarCoach = async (entrenadorId: string) => {
    if (!sedeId) return;
    setSaving(true);
    try {
      const data = await ApiService.deleteNominaCoachMonto(entrenadorId, sedeId);
      aplicarCatalogoCoaches(data);
      showMsg('Coach quitado del catálogo.', 'success');
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudo quitar el coach.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAgregarAdmin = async () => {
    if (!sedeId) return;
    const desdeUsuario = agregarAdminUsuarioId
      ? adminDisponibles.find((d) => d.usuarioId === agregarAdminUsuarioId)
      : null;
    const nombre = (desdeUsuario?.nombre || agregarAdminNombre).trim();
    const monto = Math.max(0, Number(agregarAdminMonto) || 0);
    if (!nombre) {
      showMsg('Indica el nombre del personal administrativo.', 'error');
      return;
    }
    if (!(monto > 0)) {
      showMsg('Indica un sueldo mayor a 0.', 'error');
      return;
    }
    setSaving(true);
    try {
      const data = await ApiService.updateNominaAdminMontos(
        [
          {
            usuarioId: desdeUsuario?.usuarioId ?? null,
            nombre,
            monto,
            notas: null,
          },
        ],
        sedeId
      );
      aplicarCatalogoAdmin(data);
      setAgregarAdminUsuarioId('');
      setAgregarAdminNombre('');
      setAgregarAdminMonto('');
      showMsg('Personal administrativo agregado al catálogo.', 'success');
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudo agregar.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleGuardarAdmin = async () => {
    if (!sedeId || cambiosAdmin.length === 0) return;
    setSaving(true);
    try {
      const data = await ApiService.updateNominaAdminMontos(
        cambiosAdmin.map((c) => ({
          id: c.id,
          usuarioId: c.usuarioId,
          nombre: adminDrafts[c.id]?.nombre?.trim() || c.nombre,
          monto: Math.max(0, Number(adminDrafts[c.id]?.monto) || 0),
          notas: adminDrafts[c.id]?.notas?.trim() || null,
        })),
        sedeId
      );
      aplicarCatalogoAdmin(data);
      showMsg(`Personal actualizado (${cambiosAdmin.length}).`, 'success');
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'Error al guardar.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleQuitarAdmin = async (id: string) => {
    if (!sedeId) return;
    setSaving(true);
    try {
      const data = await ApiService.deleteNominaAdminMonto(id, sedeId);
      aplicarCatalogoAdmin(data);
      showMsg('Personal administrativo quitado del catálogo.', 'success');
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudo quitar.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[10px] font-black uppercase tracking-widest text-emerald-700/80">
            Gerencia
          </p>
          <h1 className="text-2xl font-black text-gray-900 flex items-center gap-2">
            <Wallet className="w-6 h-6 text-emerald-700" />
            Nómina por sede
          </h1>
          <p className="text-sm text-gray-500 mt-1 max-w-xl">
            Registra coaches con sueldo, sueldo extra y viáticos (el total se usa al pagar la
            nómina). También personal administrativo. Sin duplicados; al registrar un egreso
            aparecen como conceptos.
          </p>
        </div>
      </div>

      <AnimatePresence>
        {actionMessage && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className={`rounded-xl px-4 py-3 text-sm font-medium flex items-center gap-2 ${
              actionMessage.type === 'success'
                ? 'bg-emerald-50 text-emerald-900 border border-emerald-100'
                : 'bg-red-50 text-red-800 border border-red-100'
            }`}
          >
            {actionMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            {actionMessage.text}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="text-[9px] font-bold text-gray-400 uppercase block">
            Sede
            <div className="relative mt-1">
              <MapPin className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-400" />
              <select
                value={sedeId}
                disabled={sedeLocked || loadingCatalog}
                onChange={(e) => setSedeId(e.target.value)}
                className="w-full pl-8 pr-3 py-2.5 border rounded-xl text-sm font-semibold bg-white disabled:bg-gray-50"
              >
                <option value="">— Selecciona sede —</option>
                {sedes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </div>
          </label>
          <label className="text-[9px] font-bold text-gray-400 uppercase block">
            Buscar
            <div className="relative mt-1">
              <UserRound className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-400" />
              <input
                type="search"
                value={filtro}
                onChange={(e) => setFiltro(e.target.value)}
                placeholder="Nombre o correo"
                className="w-full pl-8 pr-3 py-2.5 border rounded-xl text-sm"
              />
            </div>
          </label>
        </div>

        <div className="flex gap-2 border-b border-gray-100 pb-2">
          <button
            type="button"
            onClick={() => setTab('coaches')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'coaches'
                ? 'bg-emerald-700 text-white'
                : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Coaches ({coachCatalogo.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('admin')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'admin'
                ? 'bg-emerald-700 text-white'
                : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
            }`}
          >
            <DollarSign className="w-3.5 h-3.5" />
            Administrativo ({adminCatalogo.length})
          </button>
        </div>

        {sedeNombre ? (
          <p className="text-[11px] text-gray-500">
            Catálogo en <strong className="text-gray-800">{sedeNombre}</strong>
          </p>
        ) : null}

        {loading || loadingCatalog ? (
          <div className="py-12 flex justify-center text-gray-400">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : !sedeId ? (
          <p className="text-sm text-gray-500 py-8 text-center">Selecciona una sede para continuar.</p>
        ) : tab === 'coaches' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-gray-800">
                  Agregados en esta sede ({coachCatalogo.length})
                </h3>
                <p className="text-[11px] text-gray-500">
                  Edita nombre, rubros (sueldo, extra, viáticos) o notas y guarda.
                </p>
              </div>
              <button
                type="button"
                disabled={saving || cambiosCoach.length === 0}
                onClick={() => void handleGuardarCoaches()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black disabled:opacity-40 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Guardar cambios
                {cambiosCoach.length ? ` (${cambiosCoach.length})` : ''}
              </button>
            </div>

            {coachesFiltrados.length === 0 ? (
              <p className="text-sm text-gray-500 py-6 text-center rounded-xl border border-dashed border-gray-200">
                Aún no hay coaches en el catálogo de esta sede.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 text-[10px] uppercase tracking-wider text-gray-500">
                      <th className="text-left py-2.5 px-3 font-bold">Nombre</th>
                      <th className="text-left py-2.5 px-3 font-bold hidden lg:table-cell">Correo</th>
                      <th className="text-right py-2.5 px-2 font-bold w-28">Sueldo</th>
                      <th className="text-right py-2.5 px-2 font-bold w-28">Sueldo extra</th>
                      <th className="text-right py-2.5 px-2 font-bold w-28">Viáticos</th>
                      <th className="text-right py-2.5 px-3 font-bold w-28">Total</th>
                      <th className="text-left py-2.5 px-3 font-bold hidden xl:table-cell">Notas</th>
                      <th className="w-12" />
                    </tr>
                  </thead>
                  <tbody>
                    {coachesFiltrados.map((f) => {
                      const draft = coachDrafts[f.entrenadorId] || draftDesdeCoach(f);
                      const total = totalDraftCoach(draft);
                      const patchDraft = (patch: Partial<CoachDraft>) =>
                        setCoachDrafts((prev) => ({
                          ...prev,
                          [f.entrenadorId]: { ...draft, ...patch },
                        }));
                      return (
                        <tr key={f.entrenadorId} className="border-t border-gray-100">
                          <td className="py-2.5 px-3">
                            <input
                              type="text"
                              value={draft.nombre}
                              onChange={(e) => patchDraft({ nombre: e.target.value })}
                              className="w-full min-w-[9rem] px-2 py-1.5 border rounded-lg text-sm font-semibold"
                            />
                          </td>
                          <td className="py-2.5 px-3 hidden lg:table-cell">
                            <p className="text-[11px] text-gray-500">{f.email}</p>
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            <input
                              type="number"
                              min={0}
                              step={50}
                              value={draft.sueldo}
                              onChange={(e) =>
                                patchDraft({
                                  sueldo: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-24 ml-auto block px-2 py-1.5 border rounded-lg text-sm text-right font-semibold"
                            />
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            <input
                              type="number"
                              min={0}
                              step={50}
                              value={draft.sueldoExtra}
                              onChange={(e) =>
                                patchDraft({
                                  sueldoExtra: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-24 ml-auto block px-2 py-1.5 border rounded-lg text-sm text-right font-semibold"
                            />
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            <input
                              type="number"
                              min={0}
                              step={50}
                              value={draft.viaticos}
                              onChange={(e) =>
                                patchDraft({
                                  viaticos: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-24 ml-auto block px-2 py-1.5 border rounded-lg text-sm text-right font-semibold"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <p className="text-sm font-black text-emerald-800">
                              {formatMonto(total)}
                            </p>
                          </td>
                          <td className="py-2.5 px-3 hidden xl:table-cell">
                            <input
                              type="text"
                              value={draft.notas}
                              onChange={(e) => patchDraft({ notas: e.target.value })}
                              className="w-full px-2 py-1.5 border rounded-lg text-xs"
                              placeholder="Opcional"
                            />
                          </td>
                          <td className="py-2.5 px-2">
                            <button
                              type="button"
                              title="Quitar del catálogo"
                              disabled={saving}
                              onClick={() => void handleQuitarCoach(f.entrenadorId)}
                              className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer disabled:opacity-40"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3 space-y-3">
              <p className="text-[10px] font-black uppercase tracking-wider text-emerald-800">
                Alta de coaches
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setModoAltaCoach('nuevo')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    modoAltaCoach === 'nuevo'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-white text-gray-600 border border-gray-200'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Registrar nuevo
                </button>
                <button
                  type="button"
                  onClick={() => setModoAltaCoach('existente')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    modoAltaCoach === 'existente'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-white text-gray-600 border border-gray-200'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agregar existente
                </button>
              </div>

              {modoAltaCoach === 'nuevo' ? (
                <div className="space-y-2">
                  <div className="grid sm:grid-cols-2 gap-2">
                    <label className="text-[9px] font-bold text-gray-500 uppercase block">
                      Nombre
                      <div className="relative mt-1">
                        <UserRound className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-400" />
                        <input
                          type="text"
                          value={nuevoCoachNombre}
                          onChange={(e) => setNuevoCoachNombre(e.target.value)}
                          className="w-full pl-8 pr-3 py-2 border rounded-lg text-sm bg-white"
                          placeholder="Nombre completo"
                        />
                      </div>
                    </label>
                    <label className="text-[9px] font-bold text-gray-500 uppercase block">
                      Correo
                      <div className="relative mt-1">
                        <Mail className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-400" />
                        <input
                          type="email"
                          value={nuevoCoachEmail}
                          onChange={(e) => setNuevoCoachEmail(e.target.value)}
                          className="w-full pl-8 pr-3 py-2 border rounded-lg text-sm bg-white"
                          placeholder="coach@ejemplo.com"
                        />
                      </div>
                    </label>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                    <label className="text-[9px] font-bold text-gray-500 uppercase block">
                      Sueldo
                      <input
                        type="number"
                        min={0}
                        step={50}
                        value={agregarCoachSueldo}
                        onChange={(e) => setAgregarCoachSueldo(e.target.value)}
                        className="mt-1 w-full px-3 py-2 border rounded-lg text-sm bg-white"
                        placeholder="0"
                      />
                    </label>
                    <label className="text-[9px] font-bold text-gray-500 uppercase block">
                      Sueldo extra
                      <input
                        type="number"
                        min={0}
                        step={50}
                        value={agregarCoachSueldoExtra}
                        onChange={(e) => setAgregarCoachSueldoExtra(e.target.value)}
                        className="mt-1 w-full px-3 py-2 border rounded-lg text-sm bg-white"
                        placeholder="0"
                      />
                    </label>
                    <label className="text-[9px] font-bold text-gray-500 uppercase block">
                      Viáticos
                      <input
                        type="number"
                        min={0}
                        step={50}
                        value={agregarCoachViaticos}
                        onChange={(e) => setAgregarCoachViaticos(e.target.value)}
                        className="mt-1 w-full px-3 py-2 border rounded-lg text-sm bg-white"
                        placeholder="0"
                      />
                    </label>
                    <div className="flex flex-col gap-1">
                      <p className="text-[9px] font-bold text-gray-500 uppercase">
                        Total{' '}
                        <span className="text-emerald-800 font-black normal-case text-xs">
                          {formatMonto(rubrosAltaCoach().monto)}
                        </span>
                      </p>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleRegistrarCoach()}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-black disabled:opacity-40 cursor-pointer"
                      >
                        {saving ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <UserPlus className="w-3.5 h-3.5" />
                        )}
                        Registrar
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="text-[9px] font-bold text-gray-500 uppercase block">
                    Coach existente
                    <select
                      value={agregarCoachId}
                      onChange={(e) => setAgregarCoachId(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border rounded-lg text-sm bg-white"
                    >
                      <option value="">— Elegir coach —</option>
                      {coachDisponibles.map((c) => (
                        <option key={c.entrenadorId} value={c.entrenadorId}>
                          {c.nombre}
                          {c.sedeAsignadaNombre ? ` · ${c.sedeAsignadaNombre}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                    <label className="text-[9px] font-bold text-gray-500 uppercase block">
                      Sueldo
                      <input
                        type="number"
                        min={0}
                        step={50}
                        value={agregarCoachSueldo}
                        onChange={(e) => setAgregarCoachSueldo(e.target.value)}
                        className="mt-1 w-full px-3 py-2 border rounded-lg text-sm bg-white"
                        placeholder="0"
                      />
                    </label>
                    <label className="text-[9px] font-bold text-gray-500 uppercase block">
                      Sueldo extra
                      <input
                        type="number"
                        min={0}
                        step={50}
                        value={agregarCoachSueldoExtra}
                        onChange={(e) => setAgregarCoachSueldoExtra(e.target.value)}
                        className="mt-1 w-full px-3 py-2 border rounded-lg text-sm bg-white"
                        placeholder="0"
                      />
                    </label>
                    <label className="text-[9px] font-bold text-gray-500 uppercase block">
                      Viáticos
                      <input
                        type="number"
                        min={0}
                        step={50}
                        value={agregarCoachViaticos}
                        onChange={(e) => setAgregarCoachViaticos(e.target.value)}
                        className="mt-1 w-full px-3 py-2 border rounded-lg text-sm bg-white"
                        placeholder="0"
                      />
                    </label>
                    <div className="flex flex-col gap-1">
                      <p className="text-[9px] font-bold text-gray-500 uppercase">
                        Total{' '}
                        <span className="text-emerald-800 font-black normal-case text-xs">
                          {formatMonto(rubrosAltaCoach().monto)}
                        </span>
                      </p>
                      <button
                        type="button"
                        disabled={saving || !agregarCoachId}
                        onClick={() => void handleAgregarCoach()}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-black disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Agregar
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {passwordTemporalMostrada ? (
                <p className="text-xs text-emerald-900 bg-white/80 border border-emerald-200 rounded-lg px-3 py-2">
                  Contraseña temporal del coach:{' '}
                  <strong className="font-mono">{passwordTemporalMostrada}</strong>
                  . Compártela con el coach; no se vuelve a mostrar.
                </p>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-gray-800">
                  Agregados en esta sede ({adminCatalogo.length})
                </h3>
                <p className="text-[11px] text-gray-500">
                  Edita nombre, sueldo o notas y guarda los cambios.
                </p>
              </div>
              <button
                type="button"
                disabled={saving || cambiosAdmin.length === 0}
                onClick={() => void handleGuardarAdmin()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-black disabled:opacity-40 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Guardar cambios
                {cambiosAdmin.length ? ` (${cambiosAdmin.length})` : ''}
              </button>
            </div>

            {adminFiltrados.length === 0 ? (
              <p className="text-sm text-gray-500 py-6 text-center rounded-xl border border-dashed border-gray-200">
                Aún no hay personal administrativo en el catálogo de esta sede.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 text-[10px] uppercase tracking-wider text-gray-500">
                      <th className="text-left py-2.5 px-3 font-bold">Nombre</th>
                      <th className="text-left py-2.5 px-3 font-bold hidden sm:table-cell">Detalle</th>
                      <th className="text-right py-2.5 px-3 font-bold w-36">Sueldo</th>
                      <th className="text-left py-2.5 px-3 font-bold hidden md:table-cell">Notas</th>
                      <th className="w-12" />
                    </tr>
                  </thead>
                  <tbody>
                    {adminFiltrados.map((f) => {
                      const draft = adminDrafts[f.id] || {
                        nombre: f.nombre,
                        monto: Number(f.monto) || 0,
                        notas: f.notas || '',
                      };
                      return (
                        <tr key={f.id} className="border-t border-gray-100">
                          <td className="py-2.5 px-3">
                            <input
                              type="text"
                              value={draft.nombre}
                              onChange={(e) =>
                                setAdminDrafts((prev) => ({
                                  ...prev,
                                  [f.id]: { ...draft, nombre: e.target.value },
                                }))
                              }
                              className="w-full min-w-[10rem] px-2 py-1.5 border rounded-lg text-sm font-semibold"
                            />
                          </td>
                          <td className="py-2.5 px-3 hidden sm:table-cell">
                            <p className="text-[11px] text-gray-500">
                              {[f.rol, f.email].filter(Boolean).join(' · ') || 'Sin usuario'}
                            </p>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <input
                              type="number"
                              min={0}
                              step={50}
                              value={draft.monto}
                              onChange={(e) =>
                                setAdminDrafts((prev) => ({
                                  ...prev,
                                  [f.id]: {
                                    ...draft,
                                    monto: Math.max(0, Number(e.target.value) || 0),
                                  },
                                }))
                              }
                              className="w-28 ml-auto block px-2 py-1.5 border rounded-lg text-sm text-right font-semibold"
                            />
                            <p className="text-[10px] text-gray-400 mt-0.5">{formatMonto(draft.monto)}</p>
                          </td>
                          <td className="py-2.5 px-3 hidden md:table-cell">
                            <input
                              type="text"
                              value={draft.notas}
                              onChange={(e) =>
                                setAdminDrafts((prev) => ({
                                  ...prev,
                                  [f.id]: { ...draft, notas: e.target.value },
                                }))
                              }
                              className="w-full px-2 py-1.5 border rounded-lg text-xs"
                              placeholder="Opcional"
                            />
                          </td>
                          <td className="py-2.5 px-2">
                            <button
                              type="button"
                              title="Quitar del catálogo"
                              disabled={saving}
                              onClick={() => void handleQuitarAdmin(f.id)}
                              className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer disabled:opacity-40"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="rounded-xl border border-sky-100 bg-sky-50/40 p-3 grid sm:grid-cols-2 lg:grid-cols-[1fr_1fr_8rem_auto] gap-2 items-end">
              <label className="text-[9px] font-bold text-gray-500 uppercase block">
                Usuario (cajero / coordinador)
                <select
                  value={agregarAdminUsuarioId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setAgregarAdminUsuarioId(id);
                    const u = adminDisponibles.find((d) => d.usuarioId === id);
                    if (u) setAgregarAdminNombre(u.nombre);
                  }}
                  className="mt-1 w-full px-3 py-2 border rounded-lg text-sm bg-white"
                >
                  <option value="">— Opcional —</option>
                  {adminDisponibles.map((c) => (
                    <option key={c.usuarioId} value={c.usuarioId}>
                      {c.nombre} · {c.rol}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-[9px] font-bold text-gray-500 uppercase block">
                Nombre
                <input
                  type="text"
                  value={agregarAdminNombre}
                  onChange={(e) => setAgregarAdminNombre(e.target.value)}
                  disabled={Boolean(agregarAdminUsuarioId)}
                  className="mt-1 w-full px-3 py-2 border rounded-lg text-sm disabled:bg-gray-50"
                  placeholder="Nombre completo"
                />
              </label>
              <label className="text-[9px] font-bold text-gray-500 uppercase block">
                Sueldo
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={agregarAdminMonto}
                  onChange={(e) => setAgregarAdminMonto(e.target.value)}
                  className="mt-1 w-full px-3 py-2 border rounded-lg text-sm"
                  placeholder="0"
                />
              </label>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleAgregarAdmin()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-sky-700 text-white text-xs font-black disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
