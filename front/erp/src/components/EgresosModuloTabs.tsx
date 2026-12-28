/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { EgresosTab } from '../types';
import { PenLine, List, Ban, LucideIcon } from 'lucide-react';

const EGRESOS_TABS: { id: EgresosTab; label: string; icon: LucideIcon }[] = [
  { id: 'registrar', label: 'Registrar egreso', icon: PenLine },
  { id: 'lista', label: 'Historial de egresos', icon: List },
  { id: 'cancelaciones', label: 'Cancelaciones', icon: Ban },
];

interface EgresosModuloTabsProps {
  activeTab: EgresosTab;
  onChange: (tab: EgresosTab) => void;
  accentClass?: string;
  mostrarRegistrar?: boolean;
  mostrarLista?: boolean;
  mostrarCancelaciones?: boolean;
  labels?: Partial<Record<EgresosTab, string>>;
}

export default function EgresosModuloTabs({
  activeTab,
  onChange,
  accentClass = 'border-red-600 text-red-700',
  mostrarRegistrar = true,
  mostrarLista = true,
  mostrarCancelaciones = true,
  labels,
}: EgresosModuloTabsProps) {
  const tabs = EGRESOS_TABS.filter((t) => {
    if (t.id === 'registrar') return mostrarRegistrar;
    if (t.id === 'lista') return mostrarLista;
    if (t.id === 'cancelaciones') return mostrarCancelaciones;
    return true;
  });

  return (
    <div className="flex border-b border-gray-100 bg-gray-50/60 overflow-x-auto">
      {tabs.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          id={`tab-egresos-${id}`}
          type="button"
          onClick={() => onChange(id)}
          className={`flex items-center gap-1.5 px-4 sm:px-5 py-3 text-[10px] sm:text-[11px] font-black uppercase tracking-wider transition cursor-pointer border-b-2 whitespace-nowrap ${
            activeTab === id
              ? `${accentClass} bg-white`
              : 'border-transparent text-gray-400 hover:text-gray-600 hover:bg-gray-50'
          }`}
        >
          <Icon className="w-3.5 h-3.5 shrink-0" />
          {labels?.[id] ?? label}
        </button>
      ))}
    </div>
  );
}
