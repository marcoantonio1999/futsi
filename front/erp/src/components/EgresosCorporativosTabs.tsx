/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CorporativoTab } from '../types';
import { PenLine, ListOrdered, LucideIcon } from 'lucide-react';

const CORPORATIVO_TABS: { id: CorporativoTab; label: string; icon: LucideIcon }[] = [
  { id: 'registrar', label: 'Registrar egreso', icon: PenLine },
  { id: 'listado', label: 'Listado de egresos corporativos', icon: ListOrdered },
];

interface EgresosCorporativosTabsProps {
  activeTab: CorporativoTab;
  onChange: (tab: CorporativoTab) => void;
}

export default function EgresosCorporativosTabs({
  activeTab,
  onChange,
}: EgresosCorporativosTabsProps) {
  return (
    <div className="flex border-b border-gray-100 bg-gray-50/60 overflow-x-auto">
      {CORPORATIVO_TABS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          id={`tab-corporativo-${id}`}
          type="button"
          onClick={() => onChange(id)}
          className={`flex items-center gap-1.5 px-4 sm:px-5 py-3 text-[10px] sm:text-[11px] font-black uppercase tracking-wider transition cursor-pointer border-b-2 whitespace-nowrap ${
            activeTab === id
              ? 'border-indigo-600 text-indigo-700 bg-white'
              : 'border-transparent text-gray-400 hover:text-gray-600 hover:bg-gray-50'
          }`}
        >
          <Icon className="w-3.5 h-3.5 shrink-0" />
          {label}
        </button>
      ))}
    </div>
  );
}
