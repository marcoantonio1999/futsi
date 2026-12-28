/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback } from 'react';
import { ApiService } from '../api';
import type { NotaPago, OrigenNotaPago } from '../api/notasPagoMappers';
import { consolidarNotasPagoVisibles } from '../api/notasPagoMappers';
import { formatMonto, getLocalTodayISO } from '../constants/pagos';
import { formatFechaPago } from '../utils/historialPagosDisplay';
import { abrirComprobanteNotaPago } from '../utils/notaPagoPdf';
import { FileText, Loader2, Printer } from 'lucide-react';

interface NotasPagoInscritoPanelProps {
  /** Curso de verano: lista por inscripción. */
  inscripcionId?: string;
  /** Academia: lista por alumno. */
  alumnoId?: string;
  /** Egresos (u otros listados): por sede, sin alumno/inscrito. */
  sedeId?: string;
  /** Opcional: filtrar notas de un curso de verano. */
  cursoVeranoId?: string;
  origen?: OrigenNotaPago;
  /** Por defecto PAGO (cobros). Usar EGRESO en paneles de gastos. */
  tipoComprobante?: 'PAGO' | 'EGRESO';
  refreshKey?: number;
  emptyMessage?: string;
  /** Título de sección; por defecto «Notas de pago» / «Notas de egreso». */
  titulo?: string;
  /** Filtro adicional sobre las notas ya consolidadas. */
  filtrarNotas?: (nota: NotaPago) => boolean;
}

export default function NotasPagoInscritoPanel({
  inscripcionId,
  alumnoId,
  sedeId,
  cursoVeranoId,
  origen,
  tipoComprobante = 'PAGO',
  refreshKey = 0,
  emptyMessage,
  titulo,
  filtrarNotas,
}: NotasPagoInscritoPanelProps) {
  const [notas, setNotas] = useState<NotaPago[]>([]);
  const [loading, setLoading] = useState(false);
  const [imprimiendo, setImprimiendo] = useState<string | null>(null);

  const origenEfectivo: OrigenNotaPago =
    origen ?? (inscripcionId || cursoVeranoId ? 'CURSO_VERANO' : 'ACADEMIA');

  const tieneFiltro = Boolean(inscripcionId || alumnoId || sedeId);

  const cargar = useCallback(async () => {
    if (!tieneFiltro) {
      setNotas([]);
      return;
    }
    setLoading(true);
    try {
      const filtrosBase = {
        ...(inscripcionId
          ? { inscripcionCursoVeranoId: inscripcionId }
          : alumnoId
            ? { alumnoId }
            : { sedeId: sedeId! }),
        ...(cursoVeranoId ? { cursoVeranoId } : {}),
        origen: origenEfectivo,
        tipoComprobante,
      };
      const [listaRaw, unificadasRaw] = await Promise.all([
        ApiService.listNotasPago(filtrosBase),
        ApiService.listNotasUnificadas({
          ...(sedeId ? { sedeId } : {}),
          origen: origenEfectivo,
          tipoComprobante,
          ...(inscripcionId ? { inscripcionCursoVeranoId: inscripcionId } : {}),
          ...(alumnoId ? { alumnoId } : {}),
        }).catch(() => [] as NotaPago[]),
      ]);
      const coincideTipo = (n: NotaPago) => {
        const tipo = n.tipoComprobante;
        const folio = (n.folio || '').toUpperCase();
        if (tipoComprobante === 'EGRESO') {
          return (
            tipo === 'EGRESO' ||
            folio.startsWith('NE-') ||
            folio.startsWith('NEU-')
          );
        }
        return (
          tipo !== 'EGRESO' &&
          !folio.startsWith('NE-') &&
          !folio.startsWith('NEU-')
        );
      };
      setNotas(
        consolidarNotasPagoVisibles(
          listaRaw.filter(coincideTipo),
          unificadasRaw.filter(coincideTipo)
        ).filter((n) => (filtrarNotas ? filtrarNotas(n) : true))
      );
    } catch {
      setNotas([]);
    } finally {
      setLoading(false);
    }
  }, [
    tieneFiltro,
    inscripcionId,
    alumnoId,
    sedeId,
    cursoVeranoId,
    origenEfectivo,
    tipoComprobante,
    filtrarNotas,
  ]);

  useEffect(() => {
    void cargar();
  }, [cargar, refreshKey]);

  if (!tieneFiltro) return null;

  const tituloLista =
    titulo ??
    (tipoComprobante === 'EGRESO' ? 'Notas de egreso' : 'Notas de pago');

  if (loading) {
    return (
      <p className="text-sm text-gray-400 py-4 flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> Cargando {tituloLista.toLowerCase()}…
      </p>
    );
  }

  if (notas.length === 0) {
    return (
      <p className="text-sm text-gray-400 py-3 text-center bg-gray-50 rounded-xl border border-dashed border-gray-200">
        {emptyMessage ??
          (tipoComprobante === 'EGRESO'
            ? 'Aún no hay notas de egreso generadas.'
            : alumnoId
              ? 'Este alumno aún no tiene notas de pago generadas.'
              : inscripcionId
                ? 'Este participante aún no tiene notas de pago generadas.'
                : 'Aún no hay notas de pago generadas.')}
      </p>
    );
  }

  const estilos =
    tipoComprobante === 'EGRESO'
      ? {
          wrap: 'border-red-100 bg-red-50/30',
          head: 'border-red-100/80 bg-red-50/50',
          title: 'text-red-900',
          divide: 'divide-red-100/60',
          btn: 'bg-red-600 hover:bg-red-700',
        }
      : {
          wrap: 'border-emerald-100 bg-emerald-50/30',
          head: 'border-emerald-100/80 bg-emerald-50/50',
          title: 'text-emerald-900',
          divide: 'divide-emerald-100/60',
          btn: 'bg-emerald-600 hover:bg-emerald-700',
        };

  return (
    <div className={`rounded-xl border ${estilos.wrap} overflow-hidden`}>
      <div className={`px-4 py-2.5 border-b ${estilos.head}`}>
        <p className={`text-xs font-black flex items-center gap-2 ${estilos.title}`}>
          <FileText className="w-4 h-4" />
          {tituloLista} ({notas.length})
        </p>
      </div>
      <ul
        className={`divide-y ${estilos.divide} bg-white ${
          notas.length > 8 ? 'max-h-[32rem] overflow-y-auto' : ''
        }`}
      >
        {notas.map((nota) => (
          <li
            key={nota.id}
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
          >
            <div className="min-w-0">
              <p className="font-mono text-sm font-bold text-gray-800">{nota.folio}</p>
              <p className="text-xs text-gray-600 mt-0.5">
                {nota.concepto}
                {nota.grupoCobroFolio
                  ? ` · ${nota.grupoCobroFolio}${nota.numeroAbono ? ` · abono ${nota.numeroAbono}` : ''}`
                  : ''}
                {' · '}
                {formatMonto(nota.esteAbono ?? nota.montoNeto)} ·{' '}
                {formatFechaPago(nota.fechaPago.slice(0, 10) || getLocalTodayISO())}
              </p>
              {nota.tipoComprobante !== 'EGRESO' && nota.pagadorNombre?.trim() ? (
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Pagador:{' '}
                  <span className="font-semibold text-gray-700">
                    {nota.pagadorNombre.trim()}
                  </span>
                </p>
              ) : null}
            </div>
            <button
              type="button"
              disabled={imprimiendo === nota.id}
              onClick={() => {
                setImprimiendo(nota.id);
                void abrirComprobanteNotaPago(nota)
                  .catch(() => undefined)
                  .finally(() => setImprimiendo(null));
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ${estilos.btn} text-white text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0`}
            >
              {imprimiendo === nota.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              Ver / imprimir
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
