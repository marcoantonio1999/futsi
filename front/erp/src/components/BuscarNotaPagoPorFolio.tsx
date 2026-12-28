/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, type FormEvent } from 'react';
import { Search, Printer, Loader2 } from 'lucide-react';
import type { NotaPago, OrigenNotaPago } from '../api/notasPagoMappers';
import { esFolioNotaUnificada } from '../api/notasPagoMappers';
import { formatMonto } from '../constants/pagos';
import { abrirNotaPagoPdf } from '../utils/notaPagoPdf';
import { formatFechaPago } from '../utils/historialPagosDisplay';
import { resolverNotaPorFolio } from '../utils/buscarNotaPorFolio';

interface BuscarNotaPagoPorFolioProps {
  sedeId?: string;
  /** Si se indica, solo acepta notas de ese módulo. */
  origen?: OrigenNotaPago;
  className?: string;
  /** Título corto encima del campo (hubs de cobro/egreso). */
  titulo?: string;
}

const ORIGEN_LABEL: Record<OrigenNotaPago, string> = {
  ACADEMIA: 'academia',
  TORNEO: 'torneos',
  CURSO_VERANO: 'curso de verano',
  RENTA_CANCHA: 'renta de canchas',
};

export default function BuscarNotaPagoPorFolio({
  sedeId,
  origen,
  className = '',
  titulo = 'Consultar nota',
}: BuscarNotaPagoPorFolioProps) {
  const [folio, setFolio] = useState('');
  const [nota, setNota] = useState<NotaPago | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [imprimiendo, setImprimiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const buscar = async (e: FormEvent) => {
    e.preventDefault();
    const term = folio.trim().toUpperCase();
    if (!term) return;
    setBuscando(true);
    setError(null);
    setNota(null);
    try {
      const encontrada = await resolverNotaPorFolio(term);
      if (sedeId && encontrada.sedeId && encontrada.sedeId !== sedeId) {
        setError('La nota no pertenece a esta sede.');
        return;
      }
      if (origen && encontrada.origen && encontrada.origen !== origen) {
        setError(
          `La nota pertenece a ${ORIGEN_LABEL[encontrada.origen]}, no a ${ORIGEN_LABEL[origen]}.`
        );
        return;
      }
      setNota(encontrada);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nota no encontrada.');
    } finally {
      setBuscando(false);
    }
  };

  const imprimir = async () => {
    if (!nota) return;
    setImprimiendo(true);
    setError(null);
    try {
      const unificada = Boolean(nota.unificada) || esFolioNotaUnificada(nota.folio);
      await abrirNotaPagoPdf({
        id: unificada ? undefined : nota.id,
        folio: nota.folio,
        notaUnificadaId: unificada ? nota.id : undefined,
        notaUnificadaFolio: unificada ? nota.folio : undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo abrir el PDF.');
    } finally {
      setImprimiendo(false);
    }
  };

  return (
    <div className={`space-y-2 ${className}`}>
      <form onSubmit={(e) => void buscar(e)} className="flex flex-wrap items-center gap-2">
        <label className="text-[10px] font-black uppercase text-gray-400 tracking-wider shrink-0">
          {titulo}
        </label>
        <input
          type="text"
          value={folio}
          onChange={(e) => setFolio(e.target.value)}
          placeholder="NP-, NE-, NPU- o NEU-"
          className="flex-1 min-w-[10rem] px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-mono"
        />
        <button
          type="submit"
          disabled={buscando || !folio.trim()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          {buscando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
          Buscar
        </button>
      </form>
      {nota ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs">
          <div className="min-w-0">
            <span className="font-mono font-bold text-gray-800">{nota.folio}</span>
            <span className="text-gray-500 mx-1">·</span>
            <span className="text-gray-700">{nota.concepto}</span>
            <span className="text-gray-500 mx-1">·</span>
            <span className="font-bold text-gray-900">{formatMonto(nota.montoNeto)}</span>
            <span className="text-gray-400 mx-1">·</span>
            <span className="text-gray-500">{formatFechaPago(nota.fechaPago.slice(0, 10))}</span>
            {nota.origen ? (
              <>
                <span className="text-gray-400 mx-1">·</span>
                <span className="text-gray-500 capitalize">
                  {ORIGEN_LABEL[nota.origen] ?? nota.origen}
                </span>
              </>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => void imprimir()}
            disabled={imprimiendo}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-gray-700 font-bold hover:bg-gray-100 cursor-pointer disabled:opacity-50"
          >
            {imprimiendo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5" />}
            PDF
          </button>
        </div>
      ) : null}
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </div>
  );
}
