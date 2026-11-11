import React from 'react';
import { Database, Radio as RadioIcon, Disc } from 'lucide-react';
import { Button } from '../../../components/ui';

export interface CatalogHeaderProps {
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
        {/* Switch Radios vs Antenas con componente atómico Button */}
        <div className="flex bg-slate-200/90 dark:bg-slate-950 p-1 rounded-xl border border-slate-300 dark:border-slate-800 gap-1">
          <Button
            variant={activeTab === 'radios' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => onSwitchTab('radios')}
            leftIcon={<RadioIcon className="w-3.5 h-3.5" />}
            className={
              activeTab === 'radios'
                ? 'font-bold'
                : 'bg-transparent dark:bg-transparent border-transparent dark:border-transparent shadow-none'
            }
          >
            <span>Radios ({radiosCount})</span>
          </Button>
          <Button
            variant={activeTab === 'antennas' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => onSwitchTab('antennas')}
            leftIcon={<Disc className="w-3.5 h-3.5" />}
            className={
              activeTab === 'antennas'
                ? 'font-bold'
                : 'bg-transparent dark:bg-transparent border-transparent dark:border-transparent shadow-none'
            }
          >
            <span>Antenas ({antennasCount})</span>
          </Button>
        </div>

        <Button
          variant="secondary"
          size="sm"
          isLoading={busy}
          onClick={onRestoreBase}
          className="rounded-xl"
        >
          Restaurar Base
        </Button>
      </div>
    </div>
  );
};
