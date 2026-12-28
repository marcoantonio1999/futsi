/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { User, Sede, EstimacionVentasInforme, ColumnaEstimacionVentas } from '../types';
import { ApiService } from '../api';
import { resolveInitialSedeId, isSedeLocked } from '../utils/roles';
import { cargarSedesOperativas } from '../utils/cargarSedesOperativas';
import { formatMonto, getLocalTodayISO } from '../constants/pagos';
import {
  CLAVES_TORNEOS_COMPLETOS,
  CLAVES_TORNEOS_SEMANALES,
} from '../constants/estimacionVentas';
import {
  formatDiaCorte,
  formatMesEs,
  formatPorcentaje,
} from '../utils/estimacionVentas';
import EstadoResultadosOperativoPanel from './EstadoResultadosOperativoPanel';
import EstadoResultadosEsperadosPanel from './EstadoResultadosEsperadosPanel';
import ComparativoEsperadoReportadoPanel from './ComparativoEsperadoReportadoPanel';
import ConfigurablesVentasPanel from './ConfigurablesVentasPanel';
import {
  BarChart3,
  RefreshCw,
  TrendingUp,
  Wallet,
  Building2,
  Trophy,
  Receipt,
  CreditCard,
  PiggyBank,
  Table2,
  SlidersHorizontal,
  Banknote,
  Scale,
} from 'lucide-react';

interface EstimacionVentasPageProps {
  user: User;
}

type TabVentas =
  | 'proyeccion'
  | 'outputs'
  | 'esperados'
  | 'comparativo'
  | 'cuadre'
  | 'utilidad'
  | 'estado_resultados';

type FilaMatriz =
  | { tipo: 'seccion'; label: string; icon?: typeof BarChart3; tone?: 'green' | 'orange' | 'blue' | 'gray' }
  | {
      tipo: 'dato';
      label: string;
      indent?: boolean;
      get: (c: ColumnaEstimacionVentas) => number | string | null | undefined;
      formato?: 'monto' | 'numero' | 'pct' | 'texto' | 'ratio';
      destacado?: boolean;
      subtotal?: boolean;
      tone?: 'orange' | 'blue' | 'gray';
    };

const FILAS_PROYECCION: FilaMatriz[] = [
  { tipo: 'seccion', label: 'Operaciones', icon: BarChart3 },
  { tipo: 'dato', label: '% Mes transcurrido', get: () => undefined, formato: 'pct' },
  { tipo: 'seccion', label: 'Academia (ACA — Mensualidad)', icon: Building2 },
  { tipo: 'dato', label: 'Alumnos activos', indent: true, get: (c) => c.academica.alumnos, formato: 'numero' },
  { tipo: 'dato', label: 'Ticket promedio', indent: true, get: (c) => c.academica.ticketPromedio, formato: 'monto' },
  { tipo: 'dato', label: 'Venta esperada al corte', indent: true, get: (c) => c.academica.ventaEsperadaCorte, formato: 'monto' },
  { tipo: 'dato', label: 'Venta esperada (mes completo)', indent: true, get: (c) => c.academica.ventaEsperadaMes, formato: 'monto' },
  { tipo: 'seccion', label: 'Torneos — Pago completo (TIN, REG, CUV)', icon: Trophy },
  { tipo: 'dato', label: 'Equipos / grupos', indent: true, get: (c) => c.torneosCompletos.equipos, formato: 'numero' },
  { tipo: 'dato', label: 'Ticket promedio', indent: true, get: (c) => c.torneosCompletos.ticketPromedio, formato: 'monto' },
  { tipo: 'dato', label: 'Venta esperada al corte', indent: true, get: (c) => c.torneosCompletos.ventaEsperadaCorte, formato: 'monto' },
  { tipo: 'seccion', label: 'Torneos — Pago semanal (LIG, INT)', icon: Trophy },
  { tipo: 'dato', label: 'Equipos / grupos', indent: true, get: (c) => c.torneosSemanales.equipos, formato: 'numero' },
  { tipo: 'dato', label: 'Ticket promedio', indent: true, get: (c) => c.torneosSemanales.ticketPromedio, formato: 'monto' },
  { tipo: 'dato', label: 'Venta esperada al corte', indent: true, get: (c) => c.torneosSemanales.ventaEsperadaCorte, formato: 'monto' },
  { tipo: 'seccion', label: 'Otros ingresos (UNI, CUI, FIE…)', icon: Receipt },
  { tipo: 'dato', label: 'Venta esperada al corte', indent: true, get: (c) => c.otrosIngresos.ventaEsperadaCorte, formato: 'monto' },
  { tipo: 'seccion', label: 'Totales esperados', icon: TrendingUp },
  { tipo: 'dato', label: 'Total esperado al corte', get: (c) => c.totalEsperadoCorte, formato: 'monto', subtotal: true },
  { tipo: 'dato', label: 'Total esperado (mes)', get: (c) => c.totalEsperado, formato: 'monto', subtotal: true },
  { tipo: 'seccion', label: 'Ventas reportadas', icon: Wallet },
  { tipo: 'dato', label: 'Total ingresos reportados', get: (c) => c.totalIngresosReportado, formato: 'monto', subtotal: true },
  { tipo: 'dato', label: 'Diferencia (reportado − esperado corte)', get: (c) => c.diferenciaCorte, formato: 'monto', subtotal: true },
];

const FILAS_CUADRE: FilaMatriz[] = [
  { tipo: 'seccion', label: 'Resumen resultados', icon: BarChart3, tone: 'orange' },
  {
    tipo: 'dato',
    label: 'Total venta acumulada esperada',
    get: (c) => c.totalEsperadoCorte,
    formato: 'monto',
    subtotal: true,
    tone: 'orange',
  },
  { tipo: 'seccion', label: 'Ventas estimadas × tipo de pago', icon: CreditCard, tone: 'orange' },
  { tipo: 'dato', label: 'Efectivo', indent: true, get: (c) => c.ventasPorMetodo.estimado.efectivo, formato: 'monto', tone: 'orange' },
  { tipo: 'dato', label: 'Transferencias', indent: true, get: (c) => c.ventasPorMetodo.estimado.transferencia, formato: 'monto', tone: 'orange' },
  { tipo: 'dato', label: 'Tarjetas', indent: true, get: (c) => c.ventasPorMetodo.estimado.tarjeta, formato: 'monto', tone: 'orange' },
  { tipo: 'dato', label: 'Total ventas estimadas', get: (c) => c.ventasPorMetodo.estimado.total, formato: 'monto', subtotal: true, tone: 'orange' },
  { tipo: 'seccion', label: 'Ventas reportadas', icon: Wallet, tone: 'orange' },
  { tipo: 'dato', label: 'Efectivo', indent: true, get: (c) => c.ventasPorMetodo.reportado.efectivo, formato: 'monto', tone: 'orange' },
  { tipo: 'dato', label: 'Transferencias', indent: true, get: (c) => c.ventasPorMetodo.reportado.transferencia, formato: 'monto', tone: 'orange' },
  { tipo: 'dato', label: 'Tarjetas', indent: true, get: (c) => c.ventasPorMetodo.reportado.tarjeta, formato: 'monto', tone: 'orange' },
  { tipo: 'dato', label: 'Total ventas reportadas', get: (c) => c.ventasPorMetodo.reportado.total, formato: 'monto', subtotal: true, tone: 'orange' },
  { tipo: 'seccion', label: 'Diferencia ventas estimadas vs reales', icon: TrendingUp, tone: 'orange' },
  { tipo: 'dato', label: 'Efectivo', indent: true, get: (c) => c.ventasPorMetodo.diferencia.efectivo, formato: 'monto', tone: 'orange' },
  { tipo: 'dato', label: 'Transferencias', indent: true, get: (c) => c.ventasPorMetodo.diferencia.transferencia, formato: 'monto', tone: 'orange' },
  { tipo: 'dato', label: 'Tarjetas', indent: true, get: (c) => c.ventasPorMetodo.diferencia.tarjeta, formato: 'monto', tone: 'orange' },
  { tipo: 'dato', label: 'Total diferencia', get: (c) => c.ventasPorMetodo.diferencia.total, formato: 'monto', subtotal: true, tone: 'orange' },
  { tipo: 'seccion', label: 'Ventas reportadas / estimadas', icon: BarChart3, tone: 'orange' },
  { tipo: 'dato', label: '% Cumplimiento acumulado', get: (c) => c.ventasPorMetodo.cumplimiento, formato: 'ratio', subtotal: true, tone: 'orange' },
];

const gd = (c: ColumnaEstimacionVentas) => c.utilidad.gastosDetalle;

const FILAS_UTILIDAD: FilaMatriz[] = [
  { tipo: 'seccion', label: 'Utilidad — ingresos', icon: PiggyBank, tone: 'blue' },
  { tipo: 'dato', label: 'Ventas esperadas al corte', get: (c) => c.utilidad.ventasEsperadas, formato: 'monto', tone: 'blue' },
  { tipo: 'dato', label: 'Ventas reportadas', get: (c) => c.utilidad.ventasReportadas, formato: 'monto', destacado: true, tone: 'blue' },
  { tipo: 'seccion', label: 'Parámetros nómina coaches', icon: Receipt, tone: 'blue' },
  {
    tipo: 'dato',
    label: 'Coaches esperados (niños ÷ 20)',
    indent: true,
    get: (c) => gd(c)?.coachesEsperados,
    formato: 'numero',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Horas estimadas × pago/hora',
    indent: true,
    get: (c) =>
      gd(c) ? `${gd(c)!.horasEstimadasCoach} h × $${gd(c)!.pagoHoraCoach}` : undefined,
    formato: 'texto',
    tone: 'blue',
  },
  { tipo: 'seccion', label: 'Gastos esperados vs reportados', icon: Receipt, tone: 'blue' },
  {
    tipo: 'dato',
    label: 'Nómina coaches — Esperado',
    indent: true,
    get: (c) => gd(c)?.nominaCoaches.esperado,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Nómina coaches — Reportado (COA)',
    indent: true,
    get: (c) => gd(c)?.nominaCoaches.reportado,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Nómina coaches — Diferencia',
    indent: true,
    get: (c) => gd(c)?.nominaCoaches.diferencia,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Administrativos por sede',
    indent: true,
    get: (c) => gd(c)?.administrativosEsperados,
    formato: 'numero',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Nómina admin. — Esperado',
    indent: true,
    get: (c) => gd(c)?.nominaAdmin.esperado,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Nómina admin. — Reportado (ADM, BON)',
    indent: true,
    get: (c) => gd(c)?.nominaAdmin.reportado,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Nómina admin. — Diferencia',
    indent: true,
    get: (c) => gd(c)?.nominaAdmin.diferencia,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Mantenimiento — Esperado',
    indent: true,
    get: (c) => gd(c)?.mantenimiento.esperado,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Mantenimiento — Reportado (MAN)',
    indent: true,
    get: (c) => gd(c)?.mantenimiento.reportado,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Mantenimiento — Diferencia',
    indent: true,
    get: (c) => gd(c)?.mantenimiento.diferencia,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Publicidad — Esperado',
    indent: true,
    get: (c) => gd(c)?.publicidad.esperado,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Publicidad — Reportado (PUB)',
    indent: true,
    get: (c) => gd(c)?.publicidad.reportado,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Publicidad — Diferencia',
    indent: true,
    get: (c) => gd(c)?.publicidad.diferencia,
    formato: 'monto',
    tone: 'blue',
  },
  { tipo: 'seccion', label: 'Corporativo (central)', icon: Building2, tone: 'blue' },
  {
    tipo: 'dato',
    label: 'Nómina corporativo — Esperado',
    indent: true,
    get: (c) => gd(c)?.nominaCorporativo.esperado,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Nómina corporativo — Reportado',
    indent: true,
    get: (c) => gd(c)?.nominaCorporativo.reportado,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Gastos corporativos — Esperado (sin PRE/PUB)',
    indent: true,
    get: (c) => gd(c)?.gastosCorporativos.esperado,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Gastos corporativos — Reportado',
    indent: true,
    get: (c) => gd(c)?.gastosCorporativos.reportado,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Gastos corporativos — Diferencia',
    indent: true,
    get: (c) => gd(c)?.gastosCorporativos.diferencia,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Árbitros — Reportado (ARB)',
    indent: true,
    get: (c) => gd(c)?.arbitros.reportado,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Rentas — Reportado (CAN, INS)',
    indent: true,
    get: (c) => gd(c)?.rentas.reportado,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Total gastos — Esperado',
    get: (c) => gd(c)?.total.esperado,
    formato: 'monto',
    subtotal: true,
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Total gastos — Reportado',
    get: (c) => gd(c)?.total.reportado,
    formato: 'monto',
    subtotal: true,
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Total gastos — Diferencia',
    get: (c) => gd(c)?.total.diferencia,
    formato: 'monto',
    subtotal: true,
    tone: 'blue',
  },
  { tipo: 'seccion', label: 'Resultado', icon: TrendingUp, tone: 'blue' },
  {
    tipo: 'dato',
    label: 'Utilidad con venta esperada',
    get: (c) => c.utilidad.utilidadEsperada,
    formato: 'monto',
    tone: 'blue',
  },
  {
    tipo: 'dato',
    label: 'Utilidad con venta reportada',
    get: (c) => c.utilidad.utilidadReportada,
    formato: 'monto',
    subtotal: true,
    destacado: true,
    tone: 'blue',
  },
];

const TABS: { id: TabVentas; label: string; icon: typeof BarChart3 }[] = [
  { id: 'proyeccion', label: 'Inputs · Estados esperados', icon: SlidersHorizontal },
  { id: 'outputs', label: 'Outputs · Estados esperados', icon: Banknote },
  { id: 'esperados', label: 'Estado de resultados esperados', icon: Wallet },
  { id: 'comparativo', label: 'Esperado vs reportado', icon: Scale },
  { id: 'cuadre', label: 'Cuadre efectivo', icon: CreditCard },
  { id: 'utilidad', label: 'Utilidad estimada', icon: PiggyBank },
  { id: 'estado_resultados', label: 'Estado de resultados', icon: Table2 },
];

function formatCelda(
  valor: number | string | null | undefined,
  formato: 'monto' | 'numero' | 'pct' | 'texto' | 'ratio',
  pctMes?: number
): string {
  if (formato === 'pct' && pctMes !== undefined) return formatPorcentaje(pctMes);
  if (valor === null || valor === undefined || valor === '') return '—';
  if (formato === 'ratio' && typeof valor === 'number') return formatPorcentaje(valor);
  if (formato === 'monto' && typeof valor === 'number') return formatMonto(valor);
  if (formato === 'numero' && typeof valor === 'number') return valor.toLocaleString('es-MX');
  return String(valor);
}

function abreviarSede(nombre: string): string {
  return nombre
    .replace(/^Sede\s+/i, '')
    .replace(/^Real Betis\s+/i, '')
    .split(' - ')[0]
    .slice(0, 14);
}

function headerTone(tone: TabVentas): string {
  if (tone === 'cuadre') return 'bg-amber-600';
  if (tone === 'utilidad') return 'bg-slate-700';
  if (tone === 'estado_resultados') return 'bg-violet-800';
  return 'bg-emerald-700';
}

function MatrizTabla({
  filas,
  columnas,
  informe,
  headerClass,
}: {
  filas: FilaMatriz[];
  columnas: ColumnaEstimacionVentas[];
  informe: EstimacionVentasInforme;
  headerClass: string;
}) {
  return (
    <table className="w-full min-w-[900px] text-[11px] border-collapse">
      <thead>
        <tr className={`${headerClass} text-white`}>
          <th className={`sticky left-0 z-20 ${headerClass} text-left px-4 py-2.5 font-black uppercase tracking-wider min-w-[220px] border-r border-white/20`}>
            Concepto
          </th>
          {columnas.map((col) => (
            <th
              key={col.sedeId}
              className={`px-3 py-2.5 font-black text-center min-w-[100px] border-r border-white/20 ${
                col.sedeId === 'total' ? 'bg-amber-500 text-amber-950' : ''
              }`}
              title={col.sedeNombre}
            >
              {col.sedeId === 'total' ? 'Totales' : abreviarSede(col.sedeNombre)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {filas.map((fila, idx) => {
          if (fila.tipo === 'seccion') {
            const Icon = fila.icon || BarChart3;
            const secBg =
              fila.tone === 'orange'
                ? 'bg-amber-100 text-amber-950 border-amber-200'
                : fila.tone === 'blue'
                ? 'bg-slate-200 text-slate-900 border-slate-300'
                : fila.tone === 'gray'
                ? 'bg-gray-200 text-gray-800 border-gray-300'
                : 'bg-emerald-100/80 text-emerald-900 border-emerald-200';
            return (
              <tr key={`sec-${idx}`}>
                <td colSpan={columnas.length + 1} className={`px-4 py-1.5 font-black uppercase tracking-wider text-[10px] border-y ${secBg}`}>
                  <span className="flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5" />
                    {fila.label}
                  </span>
                </td>
              </tr>
            );
          }

          const fmt = fila.formato || 'texto';
          const rowBg =
            fila.tone === 'orange'
              ? fila.subtotal
                ? 'bg-amber-50 font-bold'
                : 'bg-amber-50/40'
              : fila.tone === 'blue'
              ? fila.subtotal || fila.destacado
                ? 'bg-slate-100 font-bold'
                : 'bg-slate-50/60'
              : fila.tone === 'gray'
              ? 'bg-gray-100'
              : fila.destacado
              ? 'bg-amber-50/60'
              : fila.subtotal
              ? 'bg-gray-50 font-bold'
              : '';

          return (
            <tr key={`row-${idx}`} className={`border-b border-gray-100 hover:bg-white/80 ${rowBg}`}>
              <td
                className={`sticky left-0 z-10 bg-inherit px-4 py-1.5 text-gray-700 border-r border-gray-100 ${
                  fila.indent ? 'pl-8' : ''
                } ${fila.subtotal ? 'font-black' : 'font-semibold'}`}
              >
                {fila.label}
              </td>
              {columnas.map((col) => {
                const raw =
                  fila.label === '% Mes transcurrido' ? informe.porcentajeMes : fila.get(col);
                const texto = formatCelda(raw, fmt, informe.porcentajeMes);
                const num = typeof raw === 'number' ? raw : 0;
                const esDiff = fila.label.toLowerCase().includes('diferencia') || fila.label.includes('Utilidad');
                return (
                  <td
                    key={`${col.sedeId}-${idx}`}
                    className={`px-3 py-1.5 text-right font-mono tabular-nums border-r border-gray-50 ${
                      col.sedeId === 'total' ? 'bg-amber-50/50 font-black' : ''
                    } ${
                      esDiff && typeof raw === 'number'
                        ? num >= 0
                          ? 'text-emerald-700'
                          : 'text-red-600'
                        : fila.destacado
                        ? 'text-amber-900 font-bold'
                        : 'text-gray-800'
                    }`}
                  >
                    {texto}
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default function EstimacionVentasPage({ user }: EstimacionVentasPageProps) {
  const [mes, setMes] = useState(() => getLocalTodayISO().slice(0, 7));
  const [fechaCorte, setFechaCorte] = useState(() => getLocalTodayISO());
  const [informe, setInforme] = useState<EstimacionVentasInforme | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<TabVentas>('proyeccion');
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [sedeId, setSedeId] = useState('');
  const [sedesCargadas, setSedesCargadas] = useState(false);

  useEffect(() => {
    const loadSedes = async () => {
      try {
        const list = await cargarSedesOperativas(user);
        setSedes(list);
        setSedeId(resolveInitialSedeId(user, list));
      } catch {
        setSedes([]);
      } finally {
        setSedesCargadas(true);
      }
    };
    void loadSedes();
  }, [user]);

  const sedesVisibles = useMemo(() => sedes, [sedes]);
  const sedeBloqueada = isSedeLocked(user);
  // No disparar peticiones /inputs y /outputs hasta tener la sede resuelta
  // (de lo contrario el backend responde "Debes indicar la sede").
  const cargaSedeLista = sedesCargadas && (sedeId !== '' || sedes.length === 0);
  // El selector compartido se usa en inputs/outputs; "esperados" tiene su propio
  // selector (incluye "Todas las sedes").
  const tabUsaSede = tab === 'proyeccion' || tab === 'outputs';

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const data = await ApiService.getEstimacionVentas(mes, fechaCorte);
      setInforme(data);
    } catch {
      setInforme(null);
    } finally {
      setLoading(false);
    }
  }, [mes, fechaCorte]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const columnas = informe ? [...informe.columnas, informe.totales] : [];

  const clavesReportadas = informe
    ? [...new Set(informe.columnas.flatMap((c) => c.ingresosPorClave.map((r) => r.clave)))].map(
        (clave) => ({
          clave,
          label:
            informe.totales.ingresosPorClave.find((r) => r.clave === clave)?.label ||
            informe.columnas[0]?.ingresosPorClave.find((r) => r.clave === clave)?.label ||
            clave,
        })
      )
    : [];

  const filasActivas =
    tab === 'cuadre' ? FILAS_CUADRE : tab === 'utilidad' ? FILAS_UTILIDAD : FILAS_PROYECCION;

  return (
    <div id="estimacion-ventas" className="w-full mx-auto p-1.5 sm:p-4">
      <div className="bg-white shadow-2xl rounded-3xl overflow-hidden border border-gray-100 text-neutral-800 min-h-[700px]">
        <div className="bg-gradient-to-r from-emerald-800 via-emerald-700 to-emerald-800 text-white">
          <div className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-emerald-600/50">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-400/20 border border-amber-300/40 flex items-center justify-center">
                <BarChart3 className="w-5 h-5 text-amber-200" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-black tracking-tight uppercase">
                  Cuadrar Efectivo y Ventas Esperadas
                </h2>
                <p className="text-[10px] text-emerald-100/80 font-bold uppercase tracking-widest">
                  Proyección · Cuadre · Utilidad · Estado de resultados
                </p>
              </div>
            </div>
            <button
              id="btn-ventas-refresh"
              onClick={cargar}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-950/40 hover:bg-emerald-950/60 border border-emerald-500/30 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>

          <div className="px-5 sm:px-6 py-3 flex flex-wrap items-end gap-4 bg-emerald-900/40">
            <div>
              <label className="text-[9px] uppercase font-bold text-emerald-200 tracking-wider block mb-1">
                Periodo
              </label>
              <input
                type="month"
                value={mes}
                onChange={(e) => setMes(e.target.value)}
                className="bg-emerald-950/60 border border-emerald-500/30 rounded-lg px-3 py-1.5 text-xs font-bold text-white"
              />
            </div>
            <div>
              <label className="text-[9px] uppercase font-bold text-emerald-200 tracking-wider block mb-1">
                Corte al día
              </label>
              <input
                type="date"
                value={fechaCorte}
                min={`${mes}-01`}
                max={`${mes}-31`}
                onChange={(e) => setFechaCorte(e.target.value)}
                className="bg-emerald-950/60 border border-emerald-500/30 rounded-lg px-3 py-1.5 text-xs font-bold text-white"
              />
            </div>
            {informe && (
              <div className="ml-auto text-right">
                <p className="text-[9px] text-emerald-200 uppercase font-bold tracking-widest">
                  {formatMesEs(informe.mes).toUpperCase()}
                </p>
                <p className="text-xl font-black text-amber-300">{formatDiaCorte(informe.fechaCorte)}</p>
                <p className="text-[10px] text-emerald-100/70">{formatPorcentaje(informe.porcentajeMes)} del mes</p>
              </div>
            )}
          </div>
        </div>

        <div className="flex border-b border-gray-200 bg-gray-50 overflow-x-auto">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              id={`tab-ventas-${id}`}
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 px-5 py-3 text-[11px] font-black uppercase tracking-wider transition cursor-pointer border-b-2 whitespace-nowrap ${
                tab === id
                  ? id === 'cuadre'
                    ? 'border-amber-500 text-amber-700 bg-amber-50'
                    : id === 'utilidad'
                    ? 'border-slate-600 text-slate-800 bg-slate-100'
                    : id === 'estado_resultados'
                    ? 'border-violet-600 text-violet-800 bg-violet-50'
                    : id === 'comparativo'
                    ? 'border-indigo-600 text-indigo-800 bg-indigo-50'
                    : 'border-emerald-600 text-emerald-700 bg-white'
                  : 'border-transparent text-gray-400 hover:text-gray-600'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        {tabUsaSede && !sedeBloqueada && sedesVisibles.length > 0 && (
          <div className="px-5 sm:px-6 py-3 flex flex-wrap items-end gap-3 bg-emerald-50 border-b border-emerald-100">
            <div>
              <label className="text-[9px] uppercase font-bold text-emerald-700 tracking-wider block mb-1">
                Sede
              </label>
              <select
                value={sedeId}
                onChange={(e) => setSedeId(e.target.value)}
                className="bg-white border border-emerald-200 rounded-lg px-3 py-1.5 text-xs font-bold text-gray-800 cursor-pointer max-w-[260px]"
              >
                {sedesVisibles.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-[10px] text-emerald-600 font-semibold pb-1">
              Los inputs y outputs se administran por sede.
            </p>
          </div>
        )}

        {tab === 'proyeccion' ? (
          <ConfigurablesVentasPanel
            titulo="Inputs configurables"
            subtitulo="Valores que alimentan la sección de resultados de estados esperados."
            etiquetaSingular="Input"
            totalLabel="Total inputs activos"
            placeholderDescripcion="Descripción del input"
            acento="emerald"
            sedeId={sedeId}
            cargarHabilitado={cargaSedeLista}
            sedes={sedesVisibles}
            permiteSoloManuales
            replicar={(p) => ApiService.replicarInputs(p)}
            listar={(inc) => ApiService.getInputs(sedeId || undefined, inc)}
            crear={(p) => ApiService.createInput({ ...p, sedeId: sedeId || undefined })}
            actualizar={(id, p) => ApiService.updateInput(id, p)}
            eliminar={(id) => ApiService.deleteInput(id)}
          />
        ) : tab === 'outputs' ? (
          <ConfigurablesVentasPanel
            titulo="Outputs configurables"
            subtitulo="Valores de egresos/salidas que alimentan los estados esperados."
            etiquetaSingular="Output"
            totalLabel="Total outputs activos"
            placeholderDescripcion="Descripción del output"
            acento="rose"
            sedeId={sedeId}
            cargarHabilitado={cargaSedeLista}
            sedes={sedesVisibles}
            replicar={(p) => ApiService.replicarOutputs(p)}
            listar={(inc) => ApiService.getOutputs(sedeId || undefined, inc)}
            crear={(p) => ApiService.createOutput({ ...p, sedeId: sedeId || undefined })}
            actualizar={(id, p) => ApiService.updateOutput(id, p)}
            eliminar={(id) => ApiService.deleteOutput(id)}
          />
        ) : tab === 'esperados' ? (
          <EstadoResultadosEsperadosPanel
            sedeId={sedeId || undefined}
            sedes={sedesVisibles}
            sedeBloqueada={sedeBloqueada}
            cargarHabilitado={cargaSedeLista}
          />
        ) : tab === 'comparativo' ? (
          <ComparativoEsperadoReportadoPanel />
        ) : tab === 'estado_resultados' ? (
          <EstadoResultadosOperativoPanel />
        ) : loading && !informe ? (
          <div className="flex flex-col items-center justify-center py-24 text-gray-400">
            <div className="w-10 h-10 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-bold mt-4">Calculando estimaciones…</p>
          </div>
        ) : !informe ? (
          <div className="p-12 text-center text-sm text-gray-500">No se pudo cargar la estimación.</div>
        ) : (
          <div className="overflow-x-auto">
            <MatrizTabla
              filas={filasActivas}
              columnas={columnas}
              informe={informe}
              headerClass={headerTone(tab)}
            />

            {clavesReportadas.length > 0 && (
              <table className="w-full min-w-[900px] text-[11px] border-collapse border-t-4 border-emerald-600">
                <tbody>
                  <tr className="bg-emerald-100/80">
                    <td
                      colSpan={columnas.length + 1}
                      className="px-4 py-1.5 font-black text-emerald-900 uppercase tracking-wider text-[10px] border-y border-emerald-200"
                    >
                      Detalle ingresos reportados por clave
                    </td>
                  </tr>
                  {clavesReportadas.map((claveRow) => (
                    <tr key={claveRow.clave} className="border-b border-gray-50">
                      <td className="sticky left-0 z-10 bg-white px-4 pl-8 py-1 text-gray-600 font-semibold border-r border-gray-100 min-w-[220px]">
                        <span className="font-mono text-emerald-700 mr-1">{claveRow.clave}</span>
                        {claveRow.label}
                      </td>
                      {columnas.map((col) => {
                        const val =
                          col.ingresosPorClave.find((r) => r.clave === claveRow.clave)?.reportado || 0;
                        return (
                          <td
                            key={`${col.sedeId}-${claveRow.clave}`}
                            className={`px-3 py-1 text-right font-mono text-[10px] min-w-[100px] ${
                              col.sedeId === 'total' ? 'bg-amber-50/40 font-bold' : ''
                            } ${val > 0 ? 'text-gray-800' : 'text-gray-300'}`}
                          >
                            {val > 0 ? formatMonto(val) : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        <div className="px-5 py-3 bg-gray-50 border-t border-gray-100 text-[10px] text-gray-500 flex flex-wrap justify-between gap-2">
          <span>
            Cuadre: EFECTIVO / TRANSFERENCIA / TARJETA · Utilidad: gastos esperados vs reportados por sede
          </span>
          <span className="font-mono text-gray-400">{user.nombre}</span>
        </div>
      </div>
    </div>
  );
}
