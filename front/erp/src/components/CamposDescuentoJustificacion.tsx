/**
 * Descuento al justificar un pago: porcentaje (con captura manual) o valor en pesos.
 */

const PORCENTAJES = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;

function formatPesos(monto: number) {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(monto);
}

export type ModoDescuentoJustificacion = 'PORCENTAJE' | 'MONTO';

export type DescuentoJustificacionResuelto =
  | {
      ok: true;
      modo: ModoDescuentoJustificacion;
      porcentaje?: number;
      monto?: number;
      montoAplicado: number;
      restante: number;
    }
  | { ok: false; error: string };

function numeroCapturado(raw: string): number | null {
  const texto = raw.trim().replace(/\s/g, '').replace(',', '.');
  if (!texto) return null;
  const n = Number(texto);
  return Number.isFinite(n) ? n : null;
}

export function resolverDescuentoJustificacion(input: {
  modo: ModoDescuentoJustificacion;
  porcentajeTexto: string;
  montoTexto: string;
  montoBase: number;
}): DescuentoJustificacionResuelto {
  const base = Math.round(Math.max(0, input.montoBase) * 100) / 100;
  if (!(base > 0)) {
    return { ok: false, error: 'Este mes no tiene adeudo para justificar.' };
  }

  if (input.modo === 'MONTO') {
    const monto = numeroCapturado(input.montoTexto);
    if (monto == null || monto <= 0) {
      return { ok: false, error: 'Indica el valor a descontar.' };
    }
    const aplicado = Math.round(monto * 100) / 100;
    if (aplicado > base + 0.009) {
      return {
        ok: false,
        error: 'El valor a descontar no puede superar el adeudo del mes.',
      };
    }
    const montoAplicado = Math.min(aplicado, base);
    return {
      ok: true,
      modo: 'MONTO',
      monto: montoAplicado,
      montoAplicado,
      restante: Math.max(0, Math.round((base - montoAplicado) * 100) / 100),
    };
  }

  const porcentaje = numeroCapturado(input.porcentajeTexto);
  if (porcentaje == null || !Number.isInteger(porcentaje) || porcentaje < 1 || porcentaje > 100) {
    return { ok: false, error: 'El porcentaje debe ser un entero entre 1 y 100.' };
  }
  const montoAplicado =
    porcentaje >= 100 ? base : Math.round(((base * porcentaje) / 100) * 100) / 100;
  return {
    ok: true,
    modo: 'PORCENTAJE',
    porcentaje,
    montoAplicado,
    restante: Math.max(0, Math.round((base - montoAplicado) * 100) / 100),
  };
}

interface CamposDescuentoJustificacionProps {
  modo: ModoDescuentoJustificacion;
  onModo: (modo: ModoDescuentoJustificacion) => void;
  porcentajeTexto: string;
  onPorcentajeTexto: (value: string) => void;
  montoTexto: string;
  onMontoTexto: (value: string) => void;
  montoBase: number;
  compact?: boolean;
}

export default function CamposDescuentoJustificacion({
  modo,
  onModo,
  porcentajeTexto,
  onPorcentajeTexto,
  montoTexto,
  onMontoTexto,
  montoBase,
  compact = false,
}: CamposDescuentoJustificacionProps) {
  const vista = resolverDescuentoJustificacion({
    modo,
    porcentajeTexto,
    montoTexto,
    montoBase,
  });
  const etiqueta = compact ? 'text-[10px]' : 'text-[9px]';
  const control = compact
    ? 'mt-1 w-full rounded-lg border border-sky-200 bg-white px-2 py-1.5 text-xs font-bold'
    : 'w-full mt-1 px-3 py-2 border border-sky-200 rounded-lg text-xs bg-white font-bold';

  return (
    <div className="space-y-2">
      <div className={compact ? 'space-y-2' : 'grid grid-cols-1 sm:grid-cols-2 gap-3'}>
        <div>
          <p className={`${etiqueta} font-bold text-sky-800 uppercase`}>Descuento</p>
          <div className="mt-1 flex rounded-lg border border-sky-200 overflow-hidden bg-white">
            <button
              type="button"
              onClick={() => onModo('PORCENTAJE')}
              className={`flex-1 px-2 py-1.5 text-[11px] font-black cursor-pointer ${
                modo === 'PORCENTAJE' ? 'bg-sky-600 text-white' : 'text-sky-800'
              }`}
            >
              Porcentaje
            </button>
            <button
              type="button"
              onClick={() => onModo('MONTO')}
              className={`flex-1 px-2 py-1.5 text-[11px] font-black cursor-pointer ${
                modo === 'MONTO' ? 'bg-sky-600 text-white' : 'text-sky-800'
              }`}
            >
              Valor
            </button>
          </div>
        </div>
        {modo === 'PORCENTAJE' ? (
          <label className={`${etiqueta} font-bold text-sky-800 uppercase`}>
            Porcentaje
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              step={1}
              value={porcentajeTexto}
              onChange={(e) => onPorcentajeTexto(e.target.value)}
              className={control}
              aria-label="Porcentaje de descuento"
            />
          </label>
        ) : (
          <label className={`${etiqueta} font-bold text-sky-800 uppercase`}>
            Valor a descontar
            <input
              type="number"
              inputMode="decimal"
              min={0.01}
              max={montoBase > 0 ? montoBase : undefined}
              step={0.01}
              value={montoTexto}
              onChange={(e) => onMontoTexto(e.target.value)}
              placeholder="0.00"
              className={control}
              aria-label="Valor a descontar"
            />
          </label>
        )}
      </div>
      {modo === 'PORCENTAJE' ? (
        <div className="flex flex-wrap gap-1">
          {PORCENTAJES.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onPorcentajeTexto(String(p))}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer border ${
                porcentajeTexto === String(p)
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-white text-sky-800 border-sky-200'
              }`}
            >
              {p}%
            </button>
          ))}
        </div>
      ) : null}
      <div className="text-[10px] text-sky-900 flex flex-col gap-0.5">
        {vista.ok ? (
          <>
            <p>
              Descuento: <strong>{formatPesos(vista.montoAplicado)}</strong>
            </p>
            <p>
              Queda por pagar: <strong>{formatPesos(vista.restante)}</strong>
            </p>
          </>
        ) : (
          <p className="text-red-700 font-semibold">{vista.error}</p>
        )}
      </div>
    </div>
  );
}
