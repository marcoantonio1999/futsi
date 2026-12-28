/**
 * Historial de la deuda registrada al dar de baja.
 * El administrador o coordinador puede justificar esos meses o dejarlos pendientes.
 */

import { useEffect, useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { ApiService } from '../../api';
import { formatMonto } from '../../constants/pagos';
import type { HistorialDeudaBaja } from '../../types';
import CamposDescuentoJustificacion, {
  resolverDescuentoJustificacion,
  type ModoDescuentoJustificacion,
} from '../CamposDescuentoJustificacion';

interface HistorialDeudaBajaPanelProps {
  alumnoId: string;
  puedeJustificar: boolean;
  showMsg: (text: string, type: 'success' | 'error') => void;
}

function etiquetaEstado(estado: string | undefined) {
  if (estado === 'justificado') return 'Justificado';
  if (estado === 'pagado') return 'Pagado';
  if (estado === 'parcial') return 'Parcial';
  return 'Pendiente';
}

export default function HistorialDeudaBajaPanel({
  alumnoId,
  puedeJustificar,
  showMsg,
}: HistorialDeudaBajaPanelProps) {
  const [filas, setFilas] = useState<HistorialDeudaBaja[]>([]);
  const [loading, setLoading] = useState(true);
  const [mesJustificar, setMesJustificar] = useState<string | null>(null);
  const [tipo, setTipo] = useState<'PERMISO' | 'LESION' | 'INGRESO_TARDIO'>('PERMISO');
  const [modoDescuento, setModoDescuento] = useState<ModoDescuentoJustificacion>('PORCENTAJE');
  const [porcentajeTexto, setPorcentajeTexto] = useState('100');
  const [montoTexto, setMontoTexto] = useState('');
  const [comentarios, setComentarios] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cargar = async () => {
    setLoading(true);
    try {
      const data = await ApiService.getHistorialDeudaBaja(alumnoId);
      setFilas(Array.isArray(data) ? data : []);
    } catch (err: unknown) {
      setFilas([]);
      showMsg(err instanceof Error ? err.message : 'No se pudo cargar la deuda de baja.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void cargar();
  }, [alumnoId]);

  const montoBase = filas
    .flatMap((fila) => fila.meses)
    .filter((mes) => mes.mes === mesJustificar)
    .reduce((max, mes) => Math.max(max, mes.montoExigibleActual ?? mes.montoExigible), 0);
  const descuento = resolverDescuentoJustificacion({
    modo: modoDescuento,
    porcentajeTexto,
    montoTexto,
    montoBase,
  });

  const abrirJustificar = (mes: string) => {
    setMesJustificar(mes);
    setComentarios('');
    setModoDescuento('PORCENTAJE');
    setPorcentajeTexto('100');
    setMontoTexto('');
  };

  const justificar = async () => {
    if (!mesJustificar) return;
    if (comentarios.trim().length < 3) {
      showMsg('Escribe el motivo de la justificación.', 'error');
      return;
    }
    if (!descuento.ok) {
      showMsg(descuento.error, 'error');
      return;
    }
    setGuardando(true);
    try {
      await ApiService.justificarAdeudoAlumno(alumnoId, {
        mes: mesJustificar,
        tipo,
        modo: descuento.modo,
        ...(descuento.modo === 'PORCENTAJE'
          ? { porcentajeDescuento: descuento.porcentaje }
          : { montoDescuento: descuento.monto }),
        comentarios: comentarios.trim(),
      });
      showMsg('Justificación aplicada. La deuda que no se justificó sigue pendiente.', 'success');
      setMesJustificar(null);
      setComentarios('');
      await cargar();
    } catch (err: unknown) {
      showMsg(err instanceof Error ? err.message : 'No se pudo justificar.', 'error');
    } finally {
      setGuardando(false);
    }
  };

  if (loading) {
    return (
      <p className="text-xs text-gray-500 flex items-center gap-2 py-2">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Cargando deuda de baja…
      </p>
    );
  }
  if (filas.length === 0) return null;

  return (
    <div className="mt-4 space-y-3 border-t border-amber-100 pt-3">
      <p className="text-[11px] font-black uppercase tracking-wide text-amber-900">
        Deuda registrada en la baja
      </p>
      <p className="text-[11px] text-gray-600">
        Al reactivar al alumno esta deuda continúa. Puedes justificar un mes o dejarlo pendiente.
      </p>
      {filas.map((fila) => (
        <article key={fila.id} className="rounded-xl border border-amber-100 bg-amber-50/40 p-3 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-xs font-bold text-gray-800">
              {new Date(fila.createdAt).toLocaleString('es-MX', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
              {fila.reactivadoEn ? ' · reactivado' : ' · de baja'}
            </p>
            <p className="text-sm font-black text-red-700">{formatMonto(fila.totalAdeudo)}</p>
          </div>
          <p className="text-[11px] text-gray-600">{fila.motivo}</p>
          <ul className="space-y-1">
            {fila.meses.map((mes) => {
              const estado = mes.estadoActual ?? mes.estado;
              const pendiente = (mes.montoExigibleActual ?? mes.montoExigible) > 0.009;
              const puede = puedeJustificar && pendiente && estado !== 'justificado' && !mes.mes.startsWith('otro:');
              return (
                <li key={mes.mes} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-gray-800">{mes.mesLabel}</span>
                  <span className="text-gray-600">
                    {formatMonto(mes.montoExigible)} · {etiquetaEstado(estado)}
                  </span>
                  {puede ? (
                    <button
                      type="button"
                      onClick={() => abrirJustificar(mes.mes)}
                      className="text-[10px] font-bold text-sky-700 hover:underline cursor-pointer"
                    >
                      Justificar
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </article>
      ))}
      {mesJustificar ? (
        <div className="rounded-xl border border-sky-100 bg-sky-50 p-3 space-y-2">
          <p className="text-xs font-black text-sky-900 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" /> Justificar {mesJustificar}
          </p>
          <label className="text-[10px] font-bold text-sky-800 uppercase block">
            Tipo
            <select
              value={tipo}
              onChange={(e) => setTipo(e.target.value as typeof tipo)}
              className="mt-1 w-full rounded-lg border border-sky-200 bg-white px-2 py-1.5 text-xs"
            >
              <option value="PERMISO">Permiso</option>
              <option value="LESION">Lesión</option>
              <option value="INGRESO_TARDIO">Ingreso tardío</option>
            </select>
          </label>
          <CamposDescuentoJustificacion
            modo={modoDescuento}
            onModo={setModoDescuento}
            porcentajeTexto={porcentajeTexto}
            onPorcentajeTexto={setPorcentajeTexto}
            montoTexto={montoTexto}
            onMontoTexto={setMontoTexto}
            montoBase={montoBase}
            compact
          />
          <textarea
            value={comentarios}
            onChange={(e) => setComentarios(e.target.value)}
            rows={2}
            placeholder="Motivo. Si no justificas, el adeudo sigue."
            className="w-full rounded-lg border border-sky-200 px-2 py-1.5 text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMesJustificar(null)}
              className="text-xs font-bold text-gray-600 cursor-pointer"
            >
              No justificar
            </button>
            <button
              type="button"
              disabled={guardando || comentarios.trim().length < 3 || !descuento.ok}
              onClick={() => void justificar()}
              className="px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-black disabled:opacity-50 cursor-pointer"
            >
              {guardando ? 'Guardando…' : 'Justificar pago'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
