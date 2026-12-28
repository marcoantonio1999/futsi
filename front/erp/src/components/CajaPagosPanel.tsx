/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { User } from '../types';
import RegistroContablePanel from './RegistroContablePanel';
import CajaFinalPanel from './CajaFinalPanel';
import CorteDiarioPanel from './CorteDiarioPanel';
import { Banknote, ArrowLeftRight, GitCompareArrows, Receipt } from 'lucide-react';

interface CajaPagosPanelProps {
  user: User;
  sedeId: string;
  sedeNombre?: string;
  tarifaReferencia: number;
}

type SubVistaCaja = 'movimientos' | 'historial' | 'caja-final' | 'corte-diario';

export default function CajaPagosPanel({
  user,
  sedeId,
  sedeNombre,
  tarifaReferencia,
}: CajaPagosPanelProps) {
  const [subVista, setSubVista] = useState<SubVistaCaja>('movimientos');
  const [refreshKey, setRefreshKey] = useState(0);

  const tabClass = (id: SubVistaCaja) =>
    `flex items-center gap-1.5 px-4 py-2.5 text-[11px] font-black uppercase tracking-wider cursor-pointer border-b-2 whitespace-nowrap ${
      subVista === id
        ? 'border-amber-500 text-amber-700 bg-white'
        : 'border-transparent text-gray-400'
    }`;

  return (
    <div className="flex flex-col">
      <div className="flex border-b border-gray-200 bg-gray-50/80 overflow-x-auto">
        <button type="button" onClick={() => setSubVista('movimientos')} className={tabClass('movimientos')}>
          <ArrowLeftRight className="w-3.5 h-3.5" />
          Aportaciones y retiros
        </button>
        <button type="button" onClick={() => setSubVista('historial')} className={tabClass('historial')}>
          <GitCompareArrows className="w-3.5 h-3.5" />
          Historial comparativo
        </button>
        <button type="button" onClick={() => setSubVista('corte-diario')} className={tabClass('corte-diario')}>
          <Receipt className="w-3.5 h-3.5" />
          Corte diario
        </button>
        <button type="button" onClick={() => setSubVista('caja-final')} className={tabClass('caja-final')}>
          <Banknote className="w-3.5 h-3.5" />
          Caja final
        </button>
      </div>

      {subVista === 'movimientos' && (
        <RegistroContablePanel
          user={user}
          sedeId={sedeId}
          secciones={['aportacion', 'retiro_efectivo']}
          tarifaReferencia={tarifaReferencia}
          mostrarTablasSeccion={false}
          mostrarBarraSuperior={false}
          historialColapsable
          refreshKey={refreshKey}
          onRegistroGuardado={() => setRefreshKey((n) => n + 1)}
        />
      )}

      {subVista === 'historial' && (
        <RegistroContablePanel
          user={user}
          sedeId={sedeId}
          secciones={['aportacion', 'retiro_efectivo']}
          tarifaReferencia={tarifaReferencia}
          mostrarFormulario={false}
          mostrarTablasSeccion
          mostrarBarraSuperior
          refreshKey={refreshKey}
        />
      )}

      {subVista === 'corte-diario' && (
        <CorteDiarioPanel
          sedeId={sedeId}
          sedeNombre={sedeNombre}
          origen="ACADEMIA"
          refreshKey={refreshKey}
        />
      )}

      {subVista === 'caja-final' && (
        <CajaFinalPanel sedeId={sedeId} sedeNombre={sedeNombre} refreshKey={refreshKey} />
      )}
    </div>
  );
}
