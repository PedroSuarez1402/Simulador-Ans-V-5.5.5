import React from 'react';
import { Database, Radio as RadioIcon, Disc } from 'lucide-react';

interface CatalogHeaderProps {
  activeTab: 'radios' | 'antennas';
  radiosCount: number;
  antennasCount: number;
  onSwitchTab: (tab: 'radios' | 'antennas') => void;
  onRestoreBase: () => void;
  busy: boolean;
}

export const CatalogHeader: React.FC<CatalogHeaderProps> = ({
  activeTab,
  radiosCount,
  antennasCount,
  onSwitchTab,
  onRestoreBase,
  busy,
}) => {
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
      <div>
        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Database className="w-5 h-5 text-blue-600 dark:text-sky-400" />
          <span>Biblioteca RF e Ingesta Multiformato de Datasheets</span>
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
          Analizador estructurado de tablas PDF (
          <code className="text-blue-700 dark:text-sky-300 bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded font-mono font-semibold">
            pdfplumber
          </code>
          ), carga masiva por lotes Excel/CSV (
          <code className="text-emerald-700 dark:text-emerald-300 bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded font-mono font-semibold">
            pandas/openpyxl
          </code>
          ) y gestión manual de radios y antenas.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* Switch Radios vs Antenas */}
        <div className="flex bg-slate-200/90 dark:bg-slate-950 p-1 rounded-xl border border-slate-300 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onSwitchTab('radios')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              activeTab === 'radios'
                ? 'bg-blue-600 dark:bg-sky-600 text-white shadow-sm'
                : 'text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <RadioIcon className="w-3.5 h-3.5" />
            <span>Radios ({radiosCount})</span>
          </button>
          <button
            type="button"
            onClick={() => onSwitchTab('antennas')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              activeTab === 'antennas'
                ? 'bg-blue-600 dark:bg-sky-600 text-white shadow-sm'
                : 'text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Disc className="w-3.5 h-3.5" />
            <span>Antenas ({antennasCount})</span>
          </button>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={onRestoreBase}
          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-medium cursor-pointer transition-colors"
        >
          Restaurar Base
        </button>
      </div>
    </div>
  );
};

