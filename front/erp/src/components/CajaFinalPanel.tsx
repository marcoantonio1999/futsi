/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback } from 'react';
import { ApiService } from '../api';
import { CajaFinalInforme } from '../api/cajaMappers';
import { formatMonto, getLocalTodayISO } from '../constants/pagos';
import { formatFechaPago } from '../utils/historialPagosDisplay';
import {
  Banknote,
  RefreshCw,
  TrendingUp,
  TrendingDown,
  PiggyBank,
  Wallet,
  AlertCircle,
  Calendar,
} from 'lucide-react';

interface CajaFinalPanelProps {
  sedeId: string;
  sedeNombre?: string;
  refreshKey?: number;
}

function ResumenCelda({
  label,
  valor,
  positivo,
  destacado,
  icon: Icon,
}: {
  label: string;
  valor: number;
  positivo?: boolean;
  destacado?: boolean;
  icon?: typeof Banknote;
}) {
  return (
    <div
      className={`rounded-xl p-3 sm:p-4 ${
        destacado
          ? 'bg-betis-green/10 border-2 border-emerald-300 col-span-2 sm:col-span-1'
          : 'bg-white border border-gray-100'
      }`}
    >
      <div className="flex items-center gap-1.5 mb-1">
        {Icon && <Icon className="w-3.5 h-3.5 text-gray-400" />}
        <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">{label}</p>
      </div>
      <p
        className={`text-lg sm:text-xl font-black ${
          positivo === false ? 'text-red-500' : destacado ? 'text-betis-green' : 'text-gray-900'
        }`}
      >
        {formatMonto(valor)}
      </p>
    </div>
  );
}

export default function CajaFinalPanel({ sedeId, sedeNombre, refreshKey = 0 }: CajaFinalPanelProps) {
  const [fecha, setFecha] = useState(() => getLocalTodayISO());
  const [informe, setInforme] = useState<CajaFinalInforme | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!sedeId) {
      setInforme(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await ApiService.getCajaFinal({ sedeId, fecha });
      setInforme(data);
    } catch (err: unknown) {
      setInforme(null);
      setError(err instanceof Error ? err.message : 'No se pudo cargar la caja final.');
    } finally {
      setLoading(false);
    }
  }, [sedeId, fecha]);

  useEffect(() => {
    void cargar();
  }, [cargar, refreshKey]);

  const totales = informe?.totales;
  const nombreSede = informe?.sede?.sedeNombre || sedeNombre || 'Sede';

  return (
    <div className="border-t-4 border-amber-400">
      <div className="bg-neutral-800 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-xs font-black uppercase tracking-wider">
          <Banknote className="w-4 h-4 text-amber-300" />
          Caja final al día
        </span>
        <div className="flex items-center gap-2 flex-wrap">
          <label className="flex items-center gap-1.5 text-[10px] font-bold text-neutral-300">
            <Calendar className="w-3.5 h-3.5" />
            Fecha corte
            <input
              type="date"
              value={fecha}
              max={getLocalTodayISO()}
              onChange={(e) => setFecha(e.target.value)}
              className="bg-neutral-700 border border-neutral-600 rounded px-2 py-1 text-[10px] font-bold text-white"
            />
          </label>
          <button
            type="button"
            onClick={() => void cargar()}
            disabled={loading}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-700 hover:bg-neutral-600 text-[10px] font-bold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>
      </div>

      <div className="p-4 sm:p-5 space-y-4 bg-gray-50/50">
        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <p>{error}</p>
          </div>
        )}

        {loading && !informe ? (
          <p className="text-sm text-gray-400 text-center py-12">Calculando caja final…</p>
        ) : informe && totales ? (
          <>
            <div className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-xs text-gray-600 space-y-1">
              <p>
                <strong className="text-gray-800">{nombreSede}</strong>
                {' · '}
                Consulta al {formatFechaPago(informe.fechaConsulta)}
              </p>
              <p>
                Periodo {informe.mesActual}: {formatFechaPago(informe.periodoMesActual.desde)} —{' '}
                {formatFechaPago(informe.periodoMesActual.hasta)}
              </p>
              <p className="text-[10px] text-gray-400">
                Saldo base al cierre de {informe.mesAnterior} incluido en «Caja mes pasado».
              </p>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              <ResumenCelda
                label="Caja mes pasado"
                valor={totales.cajaMesPasado}
                icon={PiggyBank}
              />
              <ResumenCelda
                label="Ventas mes actual"
                valor={totales.ventasMesActual}
                positivo
                icon={TrendingUp}
              />
              <ResumenCelda
                label="Aportaciones mes actual"
                valor={totales.aportacionesMesActual}
                positivo
                icon={Wallet}
              />
              <ResumenCelda
                label="Egresos mes actual"
                valor={totales.gastosMesActual}
                positivo={false}
                icon={TrendingDown}
              />
              <ResumenCelda
                label="Caja final"
                valor={totales.cajaFinal}
                positivo={totales.cajaFinal >= 0}
                destacado
                icon={Banknote}
              />
            </div>

            <p className="text-[10px] text-gray-500 text-center font-medium px-2">
              Caja final = caja mes pasado + ventas + aportaciones − egresos
            </p>
          </>
        ) : !error ? (
          <p className="text-sm text-gray-400 text-center py-12">Sin datos de caja para esta sede.</p>
        ) : null}
      </div>
    </div>
  );
}
