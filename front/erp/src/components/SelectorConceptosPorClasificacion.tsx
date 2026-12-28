/**
 * Un desplegable por clasificación para elegir el concepto de cobro.
 */

import { ordenClasificacion } from '../constants/clasificacionesConcepto';

export type OpcionConceptoClasificado = {
  id: string;
  label: string;
  clasificacion?: string;
  detalle?: string;
};

type SelectorConceptosPorClasificacionProps = {
  opciones: OpcionConceptoClasificado[];
  /** En modo elegir, el valor queda marcado en su clasificación. */
  valorId?: string;
  onElegir: (id: string) => void;
  disabled?: boolean;
  /**
   * elegir: un concepto activo (cobro simple).
   * agregar: cada selección suma el concepto y el desplegable vuelve al placeholder.
   */
  modo?: 'elegir' | 'agregar';
};

export default function SelectorConceptosPorClasificacion({
  opciones,
  valorId,
  onElegir,
  disabled,
  modo = 'elegir',
}: SelectorConceptosPorClasificacionProps) {
  const grupos = new Map<string, OpcionConceptoClasificado[]>();
  for (const opcion of opciones) {
    const nombre = opcion.clasificacion?.trim() || 'Otros ingresos';
    const lista = grupos.get(nombre) ?? [];
    lista.push(opcion);
    grupos.set(nombre, lista);
  }

  const nombres = [...grupos.keys()].sort(
    (a, b) => ordenClasificacion(a) - ordenClasificacion(b) || a.localeCompare(b, 'es')
  );

  if (nombres.length === 0) return null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {nombres.map((nombre) => {
        const items = grupos.get(nombre) ?? [];
        const seleccionado =
          modo === 'elegir' && valorId && items.some((item) => item.id === valorId)
            ? valorId
            : '';
        return (
          <label key={nombre} className="block text-[9px] font-black uppercase tracking-wider text-gray-500">
            {nombre}
            <select
              value={seleccionado}
              disabled={disabled}
              onChange={(e) => {
                const id = e.target.value;
                if (!id) return;
                onElegir(id);
              }}
              className="mt-1 w-full px-2 py-2 border border-gray-200 rounded-lg text-[11px] font-bold normal-case tracking-normal text-gray-800 bg-white cursor-pointer disabled:opacity-50"
            >
              <option value="">Elegir concepto</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                  {item.detalle ? ` · ${item.detalle}` : ''}
                </option>
              ))}
            </select>
          </label>
        );
      })}
    </div>
  );
}
