/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Alta de torneo o equipo desde Ingresos → Torneos (flujos separados).
 */

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiService } from '../api';
import type { User, TipoPagoTorneo } from '../types';
import type { TorneoCatalogo } from '../api/catalogoMappers';
import { canCrearEditarTorneoCatalogo } from '../utils/permisosCatalogo';
import { Loader2, Plus, Trophy, Users } from 'lucide-react';

const inputCls =
  'w-full mt-1 py-2.5 px-3 border border-gray-200 rounded-xl text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-amber-200 focus:border-amber-400';

export type AltaTorneoEquipoModo = 'torneo' | 'equipo';

interface AltaTorneoEquipoPanelProps {
  user: User;
  modo: AltaTorneoEquipoModo;
  showMsg: (text: string, type: 'success' | 'error') => void;
  /** Sede operativa seleccionada (solo sedes activas). */
  sedeId?: string;
  onEquipoCreado?: (opts: {
    equipoId: string;
    nombreEquipo: string;
    nombreTorneo: string;
  }) => void;
  onTorneoCreado?: (torneo: TorneoCatalogo) => void;
  /** Si no hay torneos, permite ir al flujo de alta de torneo. */
  onSolicitarCrearTorneo?: () => void;
}

function CamposTorneo(props: {
  torneoNombre: string;
  setTorneoNombre: (v: string) => void;
  torneoTipoPago: TipoPagoTorneo;
  setTorneoTipoPago: (v: TipoPagoTorneo) => void;
  torneoMontoInsc: number;
  setTorneoMontoInsc: (v: number) => void;
  torneoMontoPartido: number;
  setTorneoMontoPartido: (v: number) => void;
  torneoFechaInicio: string;
  setTorneoFechaInicio: (v: string) => void;
  torneoFechaFin: string;
  setTorneoFechaFin: (v: string) => void;
}) {
  const {
    torneoNombre,
    setTorneoNombre,
    torneoTipoPago,
    setTorneoTipoPago,
    torneoMontoInsc,
    setTorneoMontoInsc,
    torneoMontoPartido,
    setTorneoMontoPartido,
    torneoFechaInicio,
    setTorneoFechaInicio,
    torneoFechaFin,
    setTorneoFechaFin,
  } = props;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <label className="text-[10px] font-bold text-gray-400 uppercase sm:col-span-2">
        Nombre del torneo *
        <input
          required
          value={torneoNombre}
          onChange={(e) => setTorneoNombre(e.target.value)}
          placeholder="Ej. Liga municipal"
          className={inputCls}
        />
      </label>
      <label className="text-[10px] font-bold text-gray-400 uppercase">
        Modalidad *
        <select
          value={torneoTipoPago}
          onChange={(e) => setTorneoTipoPago(e.target.value as TipoPagoTorneo)}
          className={`${inputCls} cursor-pointer`}
        >
          <option value="TORNEO_COMPLETO">Inscripción completa</option>
          <option value="SEMANAL">Por partido</option>
        </select>
      </label>
      <label className="text-[10px] font-bold text-gray-400 uppercase">
        {torneoTipoPago === 'SEMANAL' ? 'Monto inscripción ($) *' : 'Monto ($) *'}
        <input
          required
          type="number"
          min={0}
          step="0.01"
          value={Number.isFinite(torneoMontoInsc) ? torneoMontoInsc : ''}
          onChange={(e) => setTorneoMontoInsc(Number(e.target.value))}
          className={inputCls}
        />
      </label>
      {torneoTipoPago === 'SEMANAL' ? (
        <label className="text-[10px] font-bold text-gray-400 uppercase sm:col-span-2">
          Monto por partido ($) *
          <input
            required
            type="number"
            min={1}
            value={torneoMontoPartido || ''}
            onChange={(e) => setTorneoMontoPartido(Number(e.target.value))}
            className={inputCls}
          />
        </label>
      ) : null}
      <label className="text-[10px] font-bold text-gray-400 uppercase">
        Fecha inicio
        <input
          type="date"
          value={torneoFechaInicio}
          onChange={(e) => setTorneoFechaInicio(e.target.value)}
          className={inputCls}
        />
      </label>
      <label className="text-[10px] font-bold text-gray-400 uppercase">
        Fecha fin
        <input
          type="date"
          value={torneoFechaFin}
          onChange={(e) => setTorneoFechaFin(e.target.value)}
          className={inputCls}
        />
      </label>
    </div>
  );
}

export default function AltaTorneoEquipoPanel({
  user,
  modo,
  showMsg,
  sedeId: sedeIdProp,
  onEquipoCreado,
  onTorneoCreado,
  onSolicitarCrearTorneo,
}: AltaTorneoEquipoPanelProps) {
  const sedeId = sedeIdProp || user.sedeId || '';
  const puedeCrearTorneo = canCrearEditarTorneoCatalogo(user);
  const [torneos, setTorneos] = useState<TorneoCatalogo[]>([]);
  const [loadingTorneos, setLoadingTorneos] = useState(modo === 'equipo');
  const [saving, setSaving] = useState(false);

  const [torneoId, setTorneoId] = useState('');
  const [torneoNombre, setTorneoNombre] = useState('');
  const [torneoTipoPago, setTorneoTipoPago] = useState<TipoPagoTorneo>('TORNEO_COMPLETO');
  const [torneoMontoInsc, setTorneoMontoInsc] = useState(0);
  const [torneoMontoPartido, setTorneoMontoPartido] = useState(0);
  const [torneoFechaInicio, setTorneoFechaInicio] = useState('');
  const [torneoFechaFin, setTorneoFechaFin] = useState('');

  const [eqNombre, setEqNombre] = useState('');
  const [eqRep, setEqRep] = useState('');
  const [eqTel, setEqTel] = useState('');
  const [eqEmail, setEqEmail] = useState('');
  const [eqMonto, setEqMonto] = useState('');

  const cargarTorneos = useCallback(async () => {
    if (modo !== 'equipo') return;
    setLoadingTorneos(true);
    try {
      const list = await ApiService.listTorneos({
        ...(sedeId ? { sedeId } : {}),
        activo: true,
      });
      setTorneos(list);
      setTorneoId((prev) => {
        if (prev && list.some((t) => t.id === prev)) return prev;
        return list[0]?.id ?? '';
      });
    } catch (err) {
      setTorneos([]);
      showMsg(err instanceof Error ? err.message : 'No se pudieron cargar los torneos.', 'error');
    } finally {
      setLoadingTorneos(false);
    }
  }, [sedeId, showMsg, modo]);

  useEffect(() => {
    void cargarTorneos();
  }, [cargarTorneos]);

  const handleCrearTorneo = async (e: FormEvent) => {
    e.preventDefault();
    if (!puedeCrearTorneo) {
      showMsg('No tienes permiso para crear torneos.', 'error');
      return;
    }
    if (!torneoNombre.trim()) {
      showMsg('Indica el nombre del torneo.', 'error');
      return;
    }
    if (!(torneoMontoInsc >= 0) || Number.isNaN(torneoMontoInsc)) {
      showMsg('El monto de inscripción del torneo no puede ser negativo.', 'error');
      return;
    }
    if (torneoTipoPago === 'SEMANAL' && !(torneoMontoPartido > 0)) {
      showMsg('El monto por partido debe ser mayor a 0.', 'error');
      return;
    }
    if (torneoFechaInicio && torneoFechaFin && torneoFechaFin < torneoFechaInicio) {
      showMsg('La fecha de fin debe ser posterior o igual a la de inicio.', 'error');
      return;
    }

    setSaving(true);
    try {
      const creado = await ApiService.createTorneo({
        nombre: torneoNombre.trim(),
        tipoPago: torneoTipoPago,
        montoInscripcion: torneoMontoInsc,
        ...(torneoTipoPago === 'SEMANAL' ? { montoPartido: torneoMontoPartido } : {}),
        ...(sedeId ? { sedeId } : {}),
        ...(torneoFechaInicio ? { fechaInicio: torneoFechaInicio } : {}),
        ...(torneoFechaFin ? { fechaFin: torneoFechaFin } : {}),
      });
      showMsg(`Torneo «${creado.nombre}» creado. Ya puedes registrar equipos.`, 'success');
      setTorneoNombre('');
      setTorneoMontoInsc(0);
      setTorneoMontoPartido(0);
      setTorneoTipoPago('TORNEO_COMPLETO');
      setTorneoFechaInicio('');
      setTorneoFechaFin('');
      onTorneoCreado?.(creado);
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudo crear el torneo.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCrearEquipo = async (e: FormEvent) => {
    e.preventDefault();
    if (!eqNombre.trim() || !eqRep.trim()) {
      showMsg('Nombre del equipo y representante son obligatorios.', 'error');
      return;
    }
    if (!torneoId) {
      showMsg(
        puedeCrearTorneo
          ? 'Selecciona un torneo o créalo primero en «Torneo nuevo».'
          : 'Selecciona un torneo existente. Pide a un coordinador que cree el torneo si no aparece.',
        'error'
      );
      return;
    }

    const nombreTorneo = torneos.find((t) => t.id === torneoId)?.nombre ?? '';

    setSaving(true);
    try {
      const equipo = await ApiService.createEquipoTorneo(torneoId, {
        nombre: eqNombre.trim(),
        representanteNombre: eqRep.trim(),
        ...(eqTel.trim() ? { representanteTelefono: eqTel.trim() } : {}),
        ...(eqEmail.trim() ? { representanteEmail: eqEmail.trim() } : {}),
        ...(eqMonto && Number(eqMonto) > 0 ? { montoTotalPactado: Number(eqMonto) } : {}),
      });

      showMsg(`Equipo «${equipo.nombre}» registrado.`, 'success');
      onEquipoCreado?.({
        equipoId: equipo.id,
        nombreEquipo: equipo.nombre,
        nombreTorneo,
      });
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'No se pudo registrar el equipo.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (modo === 'torneo') {
    if (!puedeCrearTorneo) {
      return (
        <p className="text-sm text-amber-900/80 font-medium py-4">
          No tienes permiso para crear torneos. Un coordinador puede darlo de alta en catálogo o
          desde aquí.
        </p>
      );
    }

    return (
      <form
        onSubmit={(e) => void handleCrearTorneo(e)}
        className="rounded-2xl border-2 border-amber-200 bg-gradient-to-br from-amber-50/80 to-white p-4 sm:p-5 space-y-5"
      >
        <div className="space-y-1">
          <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-700" />
            Crear torneo
          </h3>
          <p className="text-xs text-gray-500">
            Solo se crea el torneo. Después registra equipos en «Equipo nuevo».
          </p>
        </div>

        <CamposTorneo
          torneoNombre={torneoNombre}
          setTorneoNombre={setTorneoNombre}
          torneoTipoPago={torneoTipoPago}
          setTorneoTipoPago={setTorneoTipoPago}
          torneoMontoInsc={torneoMontoInsc}
          setTorneoMontoInsc={setTorneoMontoInsc}
          torneoMontoPartido={torneoMontoPartido}
          setTorneoMontoPartido={setTorneoMontoPartido}
          torneoFechaInicio={torneoFechaInicio}
          setTorneoFechaInicio={setTorneoFechaInicio}
          torneoFechaFin={torneoFechaFin}
          setTorneoFechaFin={setTorneoFechaFin}
        />

        <button
          type="submit"
          disabled={saving}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-black cursor-pointer"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          Crear torneo
        </button>
      </form>
    );
  }

  if (loadingTorneos) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-gray-400">
        <Loader2 className="w-4 h-4 animate-spin" /> Cargando torneos…
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => void handleCrearEquipo(e)}
      className="rounded-2xl border-2 border-amber-200 bg-gradient-to-br from-amber-50/80 to-white p-4 sm:p-5 space-y-5"
    >
      <div className="space-y-1">
        <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
          <Users className="w-5 h-5 text-amber-700" />
          Registrar equipo
        </h3>
        <p className="text-xs text-gray-500">
          Elige un torneo existente y agrega el equipo para continuar al cobro.
        </p>
      </div>

      <div className="rounded-xl bg-amber-50 border border-amber-100 p-4 space-y-3">
        <label className="text-sm font-bold text-amber-900 flex items-center gap-2">
          <Trophy className="w-4 h-4" />
          Torneo *
        </label>

        {torneos.length === 0 ? (
          <div className="space-y-3">
            <p className="text-xs text-amber-900/80 font-medium">
              No hay torneos activos en tu sede.
              {puedeCrearTorneo
                ? ' Crea el torneo primero y luego vuelve a registrar el equipo.'
                : ' Un coordinador debe crear el torneo antes de registrar equipos.'}
            </p>
            {puedeCrearTorneo && onSolicitarCrearTorneo ? (
              <button
                type="button"
                onClick={onSolicitarCrearTorneo}
                className="text-xs font-black uppercase tracking-wide text-amber-800 hover:underline cursor-pointer"
              >
                Ir a crear torneo
              </button>
            ) : null}
          </div>
        ) : (
          <select
            value={torneoId}
            onChange={(e) => setTorneoId(e.target.value)}
            className={`${inputCls} cursor-pointer`}
            required
          >
            {torneos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre}
                {t.tipoPago === 'SEMANAL' ? ' · por partido' : ' · completo'}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="text-[10px] font-bold text-gray-400 uppercase">
          Nombre del equipo *
          <input
            required
            value={eqNombre}
            onChange={(e) => setEqNombre(e.target.value)}
            placeholder="Ej. Alemania"
            className={inputCls}
            disabled={torneos.length === 0}
          />
        </label>
        <label className="text-[10px] font-bold text-gray-400 uppercase">
          Representante *
          <input
            required
            value={eqRep}
            onChange={(e) => setEqRep(e.target.value)}
            placeholder="Nombre del contacto"
            className={inputCls}
            disabled={torneos.length === 0}
          />
        </label>
        <label className="text-[10px] font-bold text-gray-400 uppercase">
          Teléfono
          <input
            value={eqTel}
            onChange={(e) => setEqTel(e.target.value)}
            placeholder="Opcional"
            className={inputCls}
            disabled={torneos.length === 0}
          />
        </label>
        <label className="text-[10px] font-bold text-gray-400 uppercase">
          Email
          <input
            type="email"
            value={eqEmail}
            onChange={(e) => setEqEmail(e.target.value)}
            placeholder="Opcional"
            className={inputCls}
            disabled={torneos.length === 0}
          />
        </label>
        <label className="text-[10px] font-bold text-gray-400 uppercase sm:col-span-2">
          Monto pactado ($)
          <input
            type="number"
            min={0}
            value={eqMonto}
            onChange={(e) => setEqMonto(e.target.value)}
            placeholder="Opcional — si difiere del torneo"
            className={inputCls}
            disabled={torneos.length === 0}
          />
        </label>
      </div>

      <button
        type="submit"
        disabled={saving || torneos.length === 0}
        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-black cursor-pointer"
      >
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
        Registrar equipo
      </button>
    </form>
  );
}
