/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Registro de gastos operativos del curso de verano.
 */

import { useState, useEffect, useCallback, useMemo, type FormEvent } from 'react';
import { User, MetodoPago } from '../types';
import { ApiService } from '../api';
import type { CursoVerano } from '../api/cursosVeranoMappers';
import { filaHistorialMovimientoCurso } from '../api/cursosVeranoMappers';
import HistorialPagosTabla from './HistorialPagosTabla';
import BuscarNotaPagoPorFolio from './BuscarNotaPagoPorFolio';
import NotasPagoInscritoPanel from './NotasPagoInscritoPanel';
import CobroMultipleLineas, { type SugerenciaLineaCobro } from './CobroMultipleLineas';
import type { NotaPago } from '../api/notasPagoMappers';
import {
  IDS_EGRESO_CURSO_VERANO,
  camposDesdePreset,
  formatMonto,
  getLocalTodayISO,
  esEgresoNominaCoaches,
  esEgresoNominaAdmin,
  CONCEPTO_NOMINA_COACH,
  conceptoNominaCoach,
  conceptoNominaAdmin,
  entrenadorIdDesdePresetNomina,
  adminIdDesdePresetNomina,
  type ConceptoPreset,
} from '../constants/pagos';
import { useConceptosEgresoModulo } from '../hooks/useConceptosEgresoModulo';
import { fusionarConceptosConNominaCatalogo } from '../utils/conceptosNominaCatalogo';
import type { NominaCoachMonto } from '../api/nominaCoachesMontosMappers';
import type { NominaAdminMonto } from '../api/nominaAdminMontosMappers';
import {
  Save,
  RotateCcw,
  Calendar,
  DollarSign,
  ChevronDown,
  ChevronUp,
  Loader2,
  Receipt,
  UserRound,
  Tag,
  Sun,
  ArrowDownCircle,
  Users,
  Sparkles,
} from 'lucide-react';
import {
  leerHabitoEgresoSede,
  habitoEgresoConfiable,
  guardarHabitoEgresoSede,
} from '../utils/habitoEgresoSede';
import { labelMetodoPago } from '../utils/historialPagosDisplay';
import type { UsuarioCoach } from '../api/usuariosCoachesMappers';
import {
  totalLineasCobro,
  analizarLineasCobroMultiple,
  resumenEstadosCobroMultiple,
  type LineaCobroMultiple,
} from '../utils/cobroMultiple';
import { consolidarFilasPorNotaUnificada } from '../utils/historialPagosDisplay';
import {
  detalleSemanaNomina,
  etiquetaSemana,
  opcionesSemanasCercanas,
  semanaActualISO,
} from '../utils/semanaISO';

interface RegistroGastoCursoVeranoPanelProps {
  user: User;
  sedeId: string;
  cursoIdInicial?: string | null;
  onCursoChange?: (cursoId: string) => void;
  showMsg?: (text: string, type: 'success' | 'error') => void;
  onRegistrado?: (cursoId?: string) => void;
  refreshKey?: number;
  /** Cajero: notas colapsables + hábito de gasto. */
  modoEgresoRapido?: boolean;
}

interface GastoForm {
  fecha: string;
  clave: string;
  concepto: string;
  conceptoPresetId: string;
  nombre: string;
  monto: number;
  recibo: string;
  responsable: string;
  metodoPago: MetodoPago;
}

function emptyForm(responsableDefault: string, primerPreset?: ConceptoPreset): GastoForm {
  return {
    fecha: getLocalTodayISO(),
    clave: primerPreset?.clave ?? '',
    concepto: primerPreset?.label ?? '',
    conceptoPresetId: primerPreset?.id ?? '',
    nombre: '',
    monto: primerPreset?.montoSugerido ?? 0,
    recibo: '',
    responsable: responsableDefault,
    metodoPago: 'EFECTIVO',
  };
}

export default function RegistroGastoCursoVeranoPanel({
  user,
  sedeId,
  cursoIdInicial,
  onCursoChange,
  showMsg,
  onRegistrado,
  refreshKey = 0,
  modoEgresoRapido = false,
}: RegistroGastoCursoVeranoPanelProps) {
  const conceptosBase = useConceptosEgresoModulo(IDS_EGRESO_CURSO_VERANO) ?? [];
  const [catalogoNominaCoaches, setCatalogoNominaCoaches] = useState<NominaCoachMonto[]>([]);
  const [catalogoNominaAdmin, setCatalogoNominaAdmin] = useState<NominaAdminMonto[]>([]);
  const conceptosVisibles = useMemo(
    () =>
      fusionarConceptosConNominaCatalogo(
        conceptosBase,
        catalogoNominaCoaches,
        catalogoNominaAdmin
      ),
    [conceptosBase, catalogoNominaCoaches, catalogoNominaAdmin]
  );
  const [cursos, setCursos] = useState<CursoVerano[]>([]);
  const [cursoId, setCursoId] = useState('');
  const [loadingCursos, setLoadingCursos] = useState(true);

  const curso = useMemo(
    () => cursos.find((c) => c.id === cursoId) ?? null,
    [cursos, cursoId]
  );

  const [form, setForm] = useState<GastoForm>(() =>
    emptyForm(user.nombre, conceptosVisibles[0])
  );
  const [submitting, setSubmitting] = useState(false);
  const [loadingHist, setLoadingHist] = useState(false);
  const [mesFiltro, setMesFiltro] = useState(() => getLocalTodayISO().slice(0, 7));
  const [historialAbierto, setHistorialAbierto] = useState(false);
  const [opcionesAbierto, setOpcionesAbierto] = useState(false);
  const [notasAbiertas, setNotasAbiertas] = useState(!modoEgresoRapido);
  const [detalleAbierto, setDetalleAbierto] = useState(!modoEgresoRapido);
  const [historial, setHistorial] = useState<
    Awaited<ReturnType<typeof ApiService.getGastosCurso>>['gastos']
  >([]);
  const [coaches, setCoaches] = useState<UsuarioCoach[]>([]);
  const [coachId, setCoachId] = useState('');
  const [adminCatalogoId, setAdminCatalogoId] = useState('');
  const [semanaNomina, setSemanaNomina] = useState(semanaActualISO);
  const [loadingCoaches, setLoadingCoaches] = useState(false);
  const [montosNominaPorCoach, setMontosNominaPorCoach] = useState<Record<string, number>>({});
  const [egresoMultiple, setEgresoMultiple] = useState(false);
  const [lineasEgreso, setLineasEgreso] = useState<LineaCobroMultiple[]>([]);
  const [notasRefreshKey, setNotasRefreshKey] = useState(0);

  const esNominaCoaches =
    !egresoMultiple && esEgresoNominaCoaches(form.clave, form.conceptoPresetId);
  const esNominaAdmin =
    !egresoMultiple && esEgresoNominaAdmin(form.clave, form.conceptoPresetId);
  const coachPersonalId = entrenadorIdDesdePresetNomina(form.conceptoPresetId);
  const adminPersonalId = adminIdDesdePresetNomina(form.conceptoPresetId);
  const tieneLineasNominaCoaches =
    egresoMultiple &&
    lineasEgreso.some(
      (l) =>
        Boolean(l.meta?.requiereCoach) ||
        esEgresoNominaCoaches(l.meta?.clave, l.meta?.presetId)
    );
  const mostrarSemanaNomina = esNominaCoaches || tieneLineasNominaCoaches;
  const opcionesSemanaNomina = useMemo(() => opcionesSemanasCercanas(semanaActualISO()), []);
  const totalLineasEgreso = totalLineasCobro(lineasEgreso);

  const sugerenciasEgresoMultiple = useMemo((): SugerenciaLineaCobro[] => {
    return conceptosVisibles.map((p) => {
      const esCoa = esEgresoNominaCoaches(p.clave, p.id);
      const monto = p.montoSugerido ?? 0;
      return {
        id: p.id,
        label: p.clave ? `${p.clave} ${p.label}` : p.label,
        monto,
        meta: {
          clave: p.clave || undefined,
          presetId: p.id,
          requiereCoach: esCoa || undefined,
          montoEsperado: monto > 0 ? monto : undefined,
        },
      };
    });
  }, [conceptosVisibles]);

  const clavesPermitidas = useMemo(
    () => new Set(conceptosVisibles.map((c) => c.clave).filter(Boolean)),
    [conceptosVisibles]
  );

  const filasHistorial = useMemo(
    () => consolidarFilasPorNotaUnificada(historial.map(filaHistorialMovimientoCurso)),
    [historial]
  );

  const inputCls =
    'w-full border-2 border-gray-200 rounded-xl px-4 py-3 text-base focus:outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100';

  useEffect(() => {
    setLoadingCursos(true);
    void ApiService.listCursosVerano({ sedeId })
      .then((lista) => {
        const activos = lista.filter((c) => c.activo);
        setCursos(activos);
        if (activos.length === 0) {
          setCursoId('');
          return;
        }
        const preferido =
          (cursoIdInicial && activos.find((c) => c.id === cursoIdInicial)?.id) ||
          (cursoId && activos.find((c) => c.id === cursoId)?.id) ||
          activos[0].id;
        setCursoId(preferido);
      })
      .catch(() => {
        setCursos([]);
        setCursoId('');
      })
      .finally(() => setLoadingCursos(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sedeId, refreshKey]);

  useEffect(() => {
    if (cursoIdInicial && cursos.some((c) => c.id === cursoIdInicial)) {
      setCursoId(cursoIdInicial);
    }
  }, [cursoIdInicial, cursos]);

  useEffect(() => {
    if (!modoEgresoRapido || !sedeId || conceptosVisibles.length === 0) return;
    const habito = leerHabitoEgresoSede(sedeId, 'CURSO_VERANO');
    if (!habitoEgresoConfiable(habito) || !habito) return;
    const match =
      conceptosVisibles.find((c) => c.id === habito.conceptoPresetId) ||
      conceptosVisibles.find((c) => c.clave === habito.clave) ||
      conceptosVisibles.find((c) => c.label === habito.concepto);
    setForm((prev) => ({
      ...prev,
      concepto: habito.concepto,
      conceptoPresetId: match?.id || habito.conceptoPresetId || prev.conceptoPresetId,
      clave: match?.clave || habito.clave || prev.clave,
      monto: habito.monto,
      metodoPago: habito.metodoPago,
    }));
  }, [modoEgresoRapido, sedeId, conceptosVisibles]);

  const handleCursoChange = (id: string) => {
    setCursoId(id);
    onCursoChange?.(id);
  };

  const cargarHistorial = useCallback(async () => {
    if (!curso) {
      setHistorial([]);
      return;
    }
    setLoadingHist(true);
    try {
      const [y, m] = mesFiltro.split('-').map(Number);
      const ultimoDia = new Date(y, m, 0).getDate();
      const res = await ApiService.getGastosCurso(curso.id, {
        desde: `${mesFiltro}-01`,
        hasta: `${mesFiltro}-${String(ultimoDia).padStart(2, '0')}`,
      });
      setHistorial(
        res.gastos.filter((g) => (g.clave ? clavesPermitidas.has(g.clave) : true))
      );
    } catch {
      setHistorial([]);
    } finally {
      setLoadingHist(false);
    }
  }, [curso, mesFiltro, clavesPermitidas]);

  useEffect(() => {
    if (historialAbierto) void cargarHistorial();
  }, [cargarHistorial, refreshKey, historialAbierto]);

  useEffect(() => {
    if (!sedeId) {
      setCatalogoNominaCoaches([]);
      setCatalogoNominaAdmin([]);
      return;
    }
    let cancelled = false;
    void Promise.all([
      ApiService.getNominaCoachesMontos(sedeId).catch(() => null),
      ApiService.getNominaAdminMontos(sedeId).catch(() => null),
    ]).then(([nomina, admin]) => {
      if (cancelled) return;
      const catalogo = nomina?.catalogo ?? [];
      setCatalogoNominaCoaches(catalogo);
      const map: Record<string, number> = {};
      for (const m of catalogo) {
        if (m.monto != null && m.monto > 0) map[m.entrenadorId] = m.monto;
      }
      setMontosNominaPorCoach(map);
      setCatalogoNominaAdmin(admin?.catalogo ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, [sedeId]);

  useEffect(() => {
    const necesitaCoaches = esNominaCoaches || egresoMultiple;
    if (!necesitaCoaches || !sedeId) {
      if (!necesitaCoaches) setCoachId('');
      return;
    }
    let cancelled = false;
    setLoadingCoaches(true);
    void ApiService.getUsuariosCoaches({ sedeId, activo: true })
      .then((lista) => {
        if (!cancelled) setCoaches(lista);
      })
      .catch(() => {
        if (!cancelled) setCoaches([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCoaches(false);
      });
    return () => {
      cancelled = true;
    };
  }, [esNominaCoaches, egresoMultiple, sedeId]);

  const aplicarPreset = (preset: ConceptoPreset) => {
    const campos = camposDesdePreset(preset, form.monto);
    const coachIdPersonal = entrenadorIdDesdePresetNomina(preset.id);
    const adminIdPersonal = adminIdDesdePresetNomina(preset.id);
    const esCoa = esEgresoNominaCoaches(campos.clave || preset.clave, preset.id);
    const esAdm = esEgresoNominaAdmin(campos.clave || preset.clave, preset.id);

    if (coachIdPersonal) {
      const coach =
        catalogoNominaCoaches.find((c) => c.entrenadorId === coachIdPersonal) ||
        coaches.find((c) => c.id === coachIdPersonal);
      const nombre = coach?.nombre || '';
      const monto = Number(campos.monto ?? montosNominaPorCoach[coachIdPersonal]) || 0;
      setCoachId(coachIdPersonal);
      setAdminCatalogoId('');
      setForm((prev) => ({
        ...prev,
        conceptoPresetId: preset.id,
        clave: campos.clave ?? preset.clave ?? prev.clave,
        concepto: conceptoNominaCoach(nombre),
        nombre,
        monto: monto > 0 ? monto : prev.monto,
      }));
      return;
    }

    if (adminIdPersonal) {
      const persona = catalogoNominaAdmin.find((c) => c.id === adminIdPersonal);
      const nombre = persona?.nombre || '';
      const monto = Number(campos.monto ?? persona?.monto) || 0;
      setCoachId('');
      setAdminCatalogoId(adminIdPersonal);
      setForm((prev) => ({
        ...prev,
        conceptoPresetId: preset.id,
        clave: campos.clave ?? preset.clave ?? prev.clave,
        concepto: conceptoNominaAdmin(nombre),
        nombre,
        monto: monto > 0 ? monto : prev.monto,
      }));
      return;
    }

    setCoachId('');
    setAdminCatalogoId('');
    setForm((prev) => ({
      ...prev,
      conceptoPresetId: preset.id,
      clave: campos.clave ?? preset.clave ?? prev.clave,
      concepto: esCoa
        ? CONCEPTO_NOMINA_COACH
        : esAdm
          ? conceptoNominaAdmin()
          : (campos.label ?? preset.label),
      nombre: esCoa || esAdm ? '' : prev.nombre,
      monto: campos.monto ?? preset.montoSugerido ?? prev.monto,
    }));
  };

  const seleccionarAdminCatalogo = (id: string) => {
    setAdminCatalogoId(id);
    const persona = catalogoNominaAdmin.find((c) => c.id === id);
    if (!persona) {
      setForm((prev) => ({
        ...prev,
        nombre: '',
        concepto: conceptoNominaAdmin(),
      }));
      return;
    }
    const montoConfig = Number(persona.monto) || 0;
    setForm((prev) => ({
      ...prev,
      nombre: persona.nombre,
      concepto: conceptoNominaAdmin(persona.nombre),
      ...(montoConfig > 0 ? { monto: montoConfig } : {}),
    }));
  };

  const seleccionarCoach = (id: string) => {
    setCoachId(id);
    const coach = coaches.find((c) => c.id === id);
    const montoConfig = id ? Number(montosNominaPorCoach[id]) || 0 : 0;
    setForm((prev) => ({
      ...prev,
      nombre: coach?.nombre ?? '',
      concepto: conceptoNominaCoach(coach?.nombre),
      ...(montoConfig > 0 ? { monto: montoConfig } : {}),
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!curso) {
      showMsg?.('Selecciona el curso al que pertenece este gasto.', 'error');
      return;
    }

    const lineasEfectivas: LineaCobroMultiple[] = egresoMultiple
      ? lineasEgreso
          .filter((l) => l.monto > 0 && l.concepto.trim())
          .map((l) => {
            const esCoa =
              Boolean(l.meta?.requiereCoach) ||
              esEgresoNominaCoaches(l.meta?.clave, l.meta?.presetId);
            const coach = l.meta?.nombre?.trim();
            return esCoa && coach
              ? { ...l, concepto: conceptoNominaCoach(coach) }
              : l;
          })
      : [
          {
            id: 'unica',
            concepto:
              esEgresoNominaCoaches(form.clave, form.conceptoPresetId) && form.nombre.trim()
                ? conceptoNominaCoach(form.nombre)
                : esEgresoNominaAdmin(form.clave, form.conceptoPresetId) && form.nombre.trim()
                  ? conceptoNominaAdmin(form.nombre)
                  : form.concepto,
            monto: form.monto,
            meta: {
              clave: form.clave || undefined,
              presetId: form.conceptoPresetId || undefined,
              nombre: form.nombre.trim() || undefined,
            },
          },
        ];

    if (egresoMultiple && lineasEfectivas.length === 0) {
      showMsg?.('Agrega al menos un concepto con monto en el egreso múltiple.', 'error');
      return;
    }

    for (const linea of lineasEfectivas) {
      const clave = (linea.meta?.clave ?? form.clave).trim();
      if (!clave) {
        showMsg?.('Cada línea del egreso necesita una clave (elige un tipo de gasto).', 'error');
        return;
      }
      if (
        (linea.meta?.requiereCoach || esEgresoNominaCoaches(clave, linea.meta?.presetId)) &&
        !(linea.meta?.nombre ?? form.nombre).trim()
      ) {
        showMsg?.('En nómina de coaches selecciona el coach de cada línea.', 'error');
        return;
      }
      if (
        esEgresoNominaAdmin(clave, linea.meta?.presetId) &&
        !(linea.meta?.nombre ?? form.nombre).trim()
      ) {
        showMsg?.('En nómina administrativa selecciona el personal de cada línea.', 'error');
        return;
      }
    }

    if (!egresoMultiple && esNominaAdmin && !form.nombre.trim()) {
      showMsg?.(
        'Selecciona el personal administrativo correspondiente a la nómina.',
        'error'
      );
      return;
    }

    if (!egresoMultiple && (!form.monto || form.monto <= 0)) {
      showMsg?.('Indica un monto válido.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const notasEmitidas: NotaPago[] = [];
      const detalleSemana =
        mostrarSemanaNomina ||
        lineasEfectivas.some(
          (l) =>
            Boolean(l.meta?.requiereCoach) ||
            esEgresoNominaCoaches(l.meta?.clave, l.meta?.presetId)
        )
          ? detalleSemanaNomina(semanaNomina)
          : undefined;

      for (const linea of lineasEfectivas) {
        const clave = (linea.meta?.clave ?? form.clave).trim();
        const esCoaLinea =
          Boolean(linea.meta?.requiereCoach) ||
          esEgresoNominaCoaches(clave, linea.meta?.presetId);
        const { notaPago } = await ApiService.registrarGastoCurso(curso.id, {
          monto: linea.monto,
          fecha: form.fecha,
          clave,
          concepto: linea.concepto.trim() || undefined,
          nombre:
            (linea.meta?.nombre ?? form.nombre).trim() ||
            form.responsable.trim() ||
            undefined,
          responsable: form.responsable.trim() || undefined,
          recibo: form.recibo.trim() || undefined,
          metodoPago: form.metodoPago,
          ...(esCoaLinea && detalleSemana ? { conceptoDetalle: detalleSemana } : {}),
        });
        if (notaPago) notasEmitidas.push(notaPago);
      }

      const notaUnificada = await ApiService.unificarNotasDesdeEmitidas(notasEmitidas, {
        lineas: lineasEfectivas,
        sedeId,
        origen: 'CURSO_VERANO',
        metodoPago: form.metodoPago,
        fechaPago: form.fecha,
        tipoComprobante: 'EGRESO',
      });

      const total = totalLineasCobro(lineasEfectivas);
      if (!egresoMultiple && lineasEfectivas.length === 1) {
        guardarHabitoEgresoSede({
          sedeId,
          origen: 'CURSO_VERANO',
          concepto: lineasEfectivas[0]!.concepto.trim(),
          conceptoPresetId: lineasEfectivas[0]!.meta?.presetId,
          clave: lineasEfectivas[0]!.meta?.clave,
          monto: lineasEfectivas[0]!.monto,
          metodoPago: form.metodoPago,
        });
      }
      showMsg?.(
        egresoMultiple && lineasEfectivas.length > 1
          ? `Egreso múltiple · ${lineasEfectivas.length} conceptos · ${formatMonto(total)} registrado en «${curso.nombre}».`
          : `Gasto registrado en «${curso.nombre}».`,
        'success'
      );
      setCoachId('');
      setSemanaNomina(semanaActualISO());
      setEgresoMultiple(false);
      setLineasEgreso([]);
      setForm(emptyForm(user.nombre, conceptosVisibles[0]));
      setHistorialAbierto(!modoEgresoRapido);
      setNotasAbiertas(true);
      setNotasRefreshKey((n) => n + 1);
      await cargarHistorial();
      // Si el listado aún no trae el enlace, lo aplicamos a las notas recién emitidas.
      const esUni =
        Boolean(notaUnificada.unificada) ||
        /^NPU-|^NEU-/i.test(notaUnificada.folio || '');
      if (esUni && notasEmitidas.length > 0) {
        const idsNotas = new Set(notasEmitidas.map((n) => n.id));
        setHistorial((prev) =>
          prev.map((g) => {
            if (!g.notaPago?.id || !idsNotas.has(g.notaPago.id)) return g;
            return {
              ...g,
              notaPago: {
                ...g.notaPago,
                notaUnificada: {
                  id: notaUnificada.id,
                  folio: notaUnificada.folio,
                  tipoComprobante: 'EGRESO',
                },
              },
            };
          })
        );
      }
      onRegistrado?.(curso.id);
    } catch (err) {
      showMsg?.(err instanceof Error ? err.message : 'No se pudo registrar.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const presetActivo = conceptosVisibles.find((p) => p.id === form.conceptoPresetId);

  if (loadingCursos) {
    return (
      <p className="text-sm text-gray-400 py-8 flex items-center justify-center gap-2">
        <Loader2 className="w-5 h-5 animate-spin" /> Cargando cursos…
      </p>
    );
  }

  if (cursos.length === 0) {
    return (
      <p className="text-sm text-red-800 bg-red-50 border border-red-100 rounded-xl px-4 py-6 text-center">
        No hay cursos activos en esta sede. Crea un curso desde Gerencia → Catálogos → Cursos de
        verano antes de registrar gastos.
      </p>
    );
  }

  return (
    <div className="flex flex-col">
      <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-5 bg-white rounded-2xl border border-gray-100" noValidate>
        <div className="flex items-start gap-3">
          <ArrowDownCircle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-base font-bold text-gray-900">Registrar gasto</h3>
            <p className="text-sm text-gray-500 mt-0.5">
              Indica a qué curso pertenece el egreso antes de completar el formulario.
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-red-50 border border-red-100 p-4 space-y-2">
          <label className="text-sm font-bold text-red-900 flex items-center gap-2">
            <Sun className="w-4 h-4" />
            ¿A qué curso pertenece este gasto? *
          </label>
          <select
            value={cursoId}
            onChange={(e) => handleCursoChange(e.target.value)}
            className={`${inputCls} font-medium`}
            required
          >
            {cursos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
          <p className="text-xs text-red-800/80">
            El movimiento quedará registrado en el curso elegido y aparecerá en su historial.
          </p>
        </div>

        {curso && (
          <>
        {modoEgresoRapido && !egresoMultiple ? (
          <div className="rounded-xl border-2 border-rose-300 bg-rose-50/70 p-3 space-y-2.5">
            <p className="text-[10px] font-black uppercase tracking-wider text-rose-900">
              Registrar ahora
            </p>
            {habitoEgresoConfiable(leerHabitoEgresoSede(sedeId, 'CURSO_VERANO')) ? (
              <p className="text-[10px] text-rose-800 font-semibold">
                <Sparkles className="w-3 h-3 inline mr-1 text-rose-600" />
                Autocompletado: {form.concepto} · {formatMonto(form.monto)} ·{' '}
                {labelMetodoPago(form.metodoPago)}
              </p>
            ) : (
              <p className="text-[10px] text-rose-800/90 font-semibold">
                {form.concepto || 'Concepto'} · {labelMetodoPago(form.metodoPago)}
              </p>
            )}
            <label className="block">
              <span className="text-[9px] font-bold text-rose-800 uppercase">Monto</span>
              <input
                type="number"
                min={0}
                step="0.01"
                disabled={submitting}
                value={form.monto || ''}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    monto: e.target.value === '' ? 0 : Number(e.target.value),
                  }))
                }
                className="mt-1 w-full py-2.5 px-3 border border-rose-200 rounded-lg text-base font-black bg-white"
              />
            </label>
            <div className="flex gap-1.5">
              {(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'] as MetodoPago[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, metodoPago: m }))}
                  className={`flex-1 py-2 rounded-lg text-[10px] font-bold cursor-pointer ${
                    form.metodoPago === m
                      ? 'bg-rose-700 text-white'
                      : 'bg-white text-gray-600 border border-gray-200'
                  }`}
                >
                  {labelMetodoPago(m)}
                </button>
              ))}
            </div>
            <button
              type="submit"
              disabled={submitting || !curso || !(form.monto > 0)}
              className="w-full py-3 bg-rose-700 hover:bg-rose-800 text-white rounded-xl font-black text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {submitting
                ? 'Guardando…'
                : form.monto > 0
                  ? `Registrar gasto · ${formatMonto(form.monto)}`
                  : 'Registrar gasto'}
            </button>
            <button
              type="button"
              onClick={() => setDetalleAbierto((v) => !v)}
              className="w-full text-[11px] font-bold text-rose-900/80 cursor-pointer inline-flex items-center justify-center gap-1"
            >
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${detalleAbierto ? 'rotate-180' : ''}`}
              />
              {detalleAbierto ? 'Ocultar detalle del gasto' : 'Abrir detalle / más opciones'}
            </button>
          </div>
        ) : null}

        <div
          className={
            modoEgresoRapido && !detalleAbierto && !egresoMultiple ? 'hidden' : 'contents'
          }
        >
        <label className="flex items-center gap-2 text-xs text-red-900 cursor-pointer font-medium">
          <input
            type="checkbox"
            checked={egresoMultiple}
            onChange={(e) => {
              const on = e.target.checked;
              setEgresoMultiple(on);
              if (on && lineasEgreso.length === 0 && form.concepto && form.monto > 0) {
                setLineasEgreso([
                  {
                    id: `linea-${Date.now()}`,
                    concepto: form.concepto,
                    monto: form.monto,
                    meta: {
                      clave: form.clave || undefined,
                      presetId: form.conceptoPresetId || undefined,
                      nombre: form.nombre.trim() || undefined,
                      montoEsperado: form.monto > 0 ? form.monto : undefined,
                    },
                  },
                ]);
              }
              if (!on) setLineasEgreso([]);
            }}
            className="rounded border-red-300 text-red-600 focus:ring-red-500"
          />
          Egreso múltiple (varios conceptos en una sola operación)
        </label>

        {egresoMultiple ? (
          <div className="space-y-2">
            <p className="text-[10px] font-black uppercase text-gray-400 tracking-wider">
              1 · Conceptos del egreso
            </p>
            <CobroMultipleLineas
              lineas={lineasEgreso}
              onChange={setLineasEgreso}
              sugerencias={sugerenciasEgresoMultiple}
              disabled={submitting}
              tone="rose"
              titulo="Conceptos del egreso"
              coaches={coaches}
              loadingCoaches={loadingCoaches}
              montosNominaPorCoach={montosNominaPorCoach}
            />
            {(() => {
              const r = resumenEstadosCobroMultiple(
                analizarLineasCobroMultiple(lineasEgreso, 0)
              );
              if (r.parciales === 0 && r.completos === 0) return null;
              return (
                <p className="text-[10px] text-gray-600">
                  {r.completos > 0 ? `${r.completos} completo(s)` : null}
                  {r.completos > 0 && r.parciales > 0 ? ' · ' : null}
                  {r.parciales > 0 ? `${r.parciales} parcial(es)` : null}
                  {' '}vs monto sugerido del concepto.
                </p>
              );
            })()}
            <p className="text-[10px] text-gray-500">
              En «Nomina Coaches» puedes agregar varias líneas y elegir un coach en cada una.
            </p>
          </div>
        ) : (
        <div className="space-y-2">
          <p className="text-[10px] font-black uppercase text-gray-400 tracking-wider">
            1 · Tipo de gasto
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {conceptosVisibles.map((preset) => {
              const activo = form.conceptoPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => aplicarPreset(preset)}
                  className={`text-left rounded-xl border px-3 py-2.5 transition cursor-pointer ${
                    activo
                      ? 'border-red-300 bg-red-50 ring-1 ring-red-200'
                      : 'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  {preset.clave ? (
                    <span className="text-[10px] font-mono font-bold text-red-600/80 block">
                      {preset.clave}
                    </span>
                  ) : null}
                  <span className="text-xs font-bold text-gray-800 leading-tight block mt-0.5">
                    {preset.label}
                  </span>
                  {preset.montoSugerido ? (
                    <span className="text-[10px] text-gray-400 mt-1 block">
                      ref. {formatMonto(preset.montoSugerido)}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
        )}

        <div className="space-y-3 rounded-xl border border-gray-100 bg-gray-50/60 p-4">
          <p className="text-[10px] font-black uppercase text-gray-400 tracking-wider">
            2 · {egresoMultiple ? 'Fecha y método de pago' : 'Concepto, importe y pago'}
          </p>
          {!egresoMultiple && esNominaCoaches && !coachPersonalId && (
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-gray-500 uppercase flex items-center gap-1">
                <Users className="w-3 h-3" /> Coach *
              </label>
              <select
                value={coachId}
                onChange={(e) => seleccionarCoach(e.target.value)}
                disabled={loadingCoaches}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm font-medium bg-white disabled:opacity-60"
              >
                <option value="">
                  {loadingCoaches ? 'Cargando coaches…' : '— Selecciona el coach —'}
                </option>
                {coaches.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
              {!loadingCoaches && coaches.length === 0 ? (
                <p className="text-[10px] text-amber-700">
                  No hay coaches activos en esta sede.
                </p>
              ) : (
                <p className="text-[10px] text-gray-400">
                  Al elegir el coach se rellenan concepto «Nomina» y el nombre.
                </p>
              )}
            </div>
          )}
          {!egresoMultiple && esNominaAdmin && (
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-gray-500 uppercase flex items-center gap-1">
                <UserRound className="w-3 h-3" /> Nombre del personal *
              </label>
              <select
                value={adminCatalogoId}
                onChange={(e) => seleccionarAdminCatalogo(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm font-medium bg-white"
              >
                <option value="">— Selecciona nombre —</option>
                {catalogoNominaAdmin.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                    {p.monto > 0 ? ` · $${p.monto.toLocaleString('es-MX')}` : ''}
                  </option>
                ))}
              </select>
              {catalogoNominaAdmin.length === 0 ? (
                <p className="text-[10px] text-amber-700">
                  No hay personal en el catálogo de esta sede. Agrégalo en Nómina por sede.
                </p>
              ) : (
                <p className="text-[10px] text-gray-400">
                  Al elegir el nombre se rellenan concepto y sueldo predefinido.
                </p>
              )}
            </div>
          )}
          {mostrarSemanaNomina && (
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-gray-500 uppercase flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Semana pagada
              </label>
              <select
                value={semanaNomina}
                onChange={(e) => setSemanaNomina(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm font-medium bg-white"
              >
                {opcionesSemanaNomina.map((sem) => (
                  <option key={sem} value={sem}>
                    {etiquetaSemana(sem)}
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-gray-400">
                Se imprime en el ticket de nómina del coach.
              </p>
            </div>
          )}
          {!egresoMultiple && (
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-gray-500 uppercase flex items-center gap-1">
              <Tag className="w-3 h-3" /> Concepto
            </label>
            <input
              type="text"
              value={form.concepto}
              onChange={(e) =>
                setForm((p) => ({ ...p, concepto: e.target.value, conceptoPresetId: '' }))
              }
              placeholder="Descripción del gasto"
              className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm font-medium bg-white"
            />
            <p className="text-[10px] text-gray-400">
              Por defecto usa el tipo de egreso elegido; puedes editarlo si hace falta.
            </p>
          </div>
          )}
          {!egresoMultiple && esNominaCoaches && (
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-gray-500 uppercase flex items-center gap-1">
                <UserRound className="w-3 h-3" /> Nombre del coach
              </label>
              <input
                type="text"
                value={form.nombre}
                readOnly={Boolean(coachPersonalId) || !!coachId}
                onChange={(e) => setForm((p) => ({ ...p, nombre: e.target.value }))}
                placeholder="Se completa al elegir el coach"
                className={`w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm font-medium ${
                  coachPersonalId || coachId ? 'bg-gray-50 text-gray-700' : 'bg-white'
                }`}
              />
            </div>
          )}
          <div className={`grid gap-3 ${egresoMultiple ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-3'}`}>
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-gray-500 uppercase">Fecha</label>
              <div className="relative">
                <Calendar className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-400" />
                <input
                  type="date"
                  value={form.fecha}
                  max={getLocalTodayISO()}
                  onChange={(e) => setForm((p) => ({ ...p, fecha: e.target.value }))}
                  className="w-full pl-8 pr-2 py-2 border border-gray-200 rounded-lg text-sm font-semibold bg-white"
                />
              </div>
            </div>
            {!egresoMultiple && (
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-gray-500 uppercase">Monto</label>
              <div className="relative">
                <DollarSign className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-400" />
                <input
                  type="number"
                  min={1}
                  value={form.monto || ''}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      monto: e.target.value === '' ? 0 : Number(e.target.value),
                    }))
                  }
                  className="w-full pl-8 pr-2 py-2 border border-gray-200 rounded-lg text-sm font-black bg-white"
                  placeholder="0.00"
                />
              </div>
            </div>
            )}
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-gray-500 uppercase">Método</label>
              <div className="flex gap-2 h-[38px]">
                {(
                  [
                    { id: 'EFECTIVO' as const, label: 'Efectivo' },
                    { id: 'TRANSFERENCIA' as const, label: 'Transfer.' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, metodoPago: m.id }))}
                    className={`flex-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                      form.metodoPago === m.id
                        ? 'bg-red-600 text-white'
                        : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {!egresoMultiple && presetActivo?.clave ? (
            <p className="text-[11px] text-gray-500">
              Clave: <span className="font-mono font-bold">{presetActivo.clave}</span>
            </p>
          ) : null}
        </div>

        <div className="rounded-xl border border-gray-100 overflow-hidden">
          <button
            type="button"
            onClick={() => setOpcionesAbierto((v) => !v)}
            className="w-full flex items-center justify-between px-4 py-2.5 bg-gray-50 hover:bg-gray-100 text-left cursor-pointer"
          >
            <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
              3 · Recibo y responsable (opcional)
            </span>
            {opcionesAbierto ? (
              <ChevronUp className="w-4 h-4 text-gray-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-gray-400" />
            )}
          </button>
          {opcionesAbierto && (
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-gray-100">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-gray-500 uppercase flex items-center gap-1">
                  <Receipt className="w-3 h-3" /> No. recibo
                </label>
                <input
                  type="text"
                  value={form.recibo}
                  onChange={(e) => setForm((p) => ({ ...p, recibo: e.target.value }))}
                  placeholder="Opcional"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-gray-500 uppercase flex items-center gap-1">
                  <UserRound className="w-3 h-3" /> Responsable
                </label>
                <input
                  type="text"
                  value={form.responsable}
                  onChange={(e) => setForm((p) => ({ ...p, responsable: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white"
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setEgresoMultiple(false);
              setLineasEgreso([]);
              setForm(emptyForm(user.nombre, conceptosVisibles[0]));
            }}
            className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Limpiar
          </button>
          <button
            type="submit"
            disabled={submitting || !curso || (egresoMultiple && totalLineasEgreso <= 0)}
            className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-xl text-sm font-black flex items-center justify-center gap-2 cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            {submitting
              ? 'Guardando…'
              : egresoMultiple && totalLineasEgreso > 0
                ? `Registrar egreso múltiple · ${formatMonto(totalLineasEgreso)}`
                : 'Registrar gasto'}
          </button>
        </div>
        </div>
          </>
        )}
      </form>

      {sedeId ? (
        <div className="w-full mt-4 space-y-2">
          {modoEgresoRapido ? (
            <button
              type="button"
              onClick={() => setNotasAbiertas((v) => !v)}
              className="w-full flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-700 cursor-pointer"
            >
              <span>Comprobantes / notas</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${notasAbiertas ? 'rotate-180' : ''}`}
              />
            </button>
          ) : (
            <h3 className="text-sm font-bold text-gray-800 mb-2">Notas de pago</h3>
          )}
          {(!modoEgresoRapido || notasAbiertas) && (
            <NotasPagoInscritoPanel
              sedeId={sedeId}
              cursoVeranoId={curso?.id}
              origen="CURSO_VERANO"
              tipoComprobante="EGRESO"
              titulo="Notas de pago"
              refreshKey={notasRefreshKey + refreshKey}
              emptyMessage={
                curso
                  ? 'Aún no hay notas de egreso generadas para este curso.'
                  : 'Aún no hay notas de egreso generadas en esta sede.'
              }
            />
          )}
        </div>
      ) : null}

      {curso && (
      <div className="border-t border-gray-100 bg-white mt-4 rounded-2xl border border-gray-100 overflow-hidden">
        <button
          type="button"
          onClick={() => setHistorialAbierto((v) => !v)}
          className="w-full flex items-center justify-between px-4 sm:px-5 py-3 hover:bg-gray-50 cursor-pointer"
        >
          <span className="text-xs font-bold text-gray-700">
            Gastos del mes — {curso.nombre}
            {filasHistorial.length > 0 && !loadingHist ? ` (${filasHistorial.length})` : ''}
          </span>
          <div className="flex items-center gap-2">
            {historialAbierto && (
              <input
                type="month"
                value={mesFiltro}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setMesFiltro(e.target.value)}
                className="px-2 py-1 border border-gray-200 rounded-lg text-xs font-bold"
              />
            )}
            {historialAbierto ? (
              <ChevronUp className="w-4 h-4 text-gray-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-gray-400" />
            )}
          </div>
        </button>
        {historialAbierto && (
          <div className="px-4 sm:px-5 pb-4 space-y-3">
            <BuscarNotaPagoPorFolio sedeId={sedeId} origen="CURSO_VERANO" />
            <HistorialPagosTabla
              titulo=""
              compacto
              mostrarAccionesNota
              mostrarRealizadoPor
              mensajeVacio={`Sin gastos en ${mesFiltro}`}
              loading={loadingHist}
              filas={filasHistorial}
            />
          </div>
        )}
      </div>
      )}
    </div>
  );
}
