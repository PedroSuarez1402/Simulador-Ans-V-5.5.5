import React from 'react';
import { Database, Disc, Radio as RadioIcon } from 'lucide-react';
import { Badge, Button, SegmentedControl } from '../../../components/ui';

export interface CatalogHeaderProps {
  activeTab: 'radios' | 'antennas';
  radiosCount: number;
  antennasCount: number;
  onSwitchTab: (tab: 'radios' | 'antennas') => void;
  onRestoreBase: () => void;
  busy: boolean;
  canManageCatalog?: boolean;
}

export const CatalogHeader: React.FC<CatalogHeaderProps> = ({
  activeTab,
  radiosCount,
  antennasCount,
  onSwitchTab,
  onRestoreBase,
  busy,
  canManageCatalog = true,
}) => {
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
      <div>
        <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Database className="w-4 h-4 text-blue-600 dark:text-sky-400" />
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
        <SegmentedControl<'radios' | 'antennas'>
          size="sm"
          ariaLabel="Categoría de biblioteca RF"
          value={activeTab}
          onChange={onSwitchTab}
          options={[
            {
              value: 'radios',
              label: `Radios (${radiosCount})`,
              icon: <RadioIcon className="w-3.5 h-3.5" />,
            },
            {
              value: 'antennas',
              label: `Antenas (${antennasCount})`,
              icon: <Disc className="w-3.5 h-3.5" />,
            },
          ]}
        />

        {canManageCatalog ? (
          <Button variant="outline" size="sm" isLoading={busy} onClick={onRestoreBase}>
            Restaurar Base
          </Button>
        ) : (
          <Badge variant="neutral" size="sm">
            Solo lectura
          </Badge>
        )}
      </div>
    </div>
  );
};
