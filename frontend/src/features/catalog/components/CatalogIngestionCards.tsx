import React from 'react';
import { FileText, Upload, FileSpreadsheet, Download, Sparkles, Plus } from 'lucide-react';
import { Button } from '../../../components/ui';

interface CatalogIngestionCardsProps {
  activeTab: 'radios' | 'antennas';
  busy: boolean;
  canManageCatalog?: boolean;
  onPdfUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onDownloadTemplate: (format: 'xlsx' | 'csv') => void;
  onBulkSpreadsheetUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onOpenNewManual: () => void;
}

export const CatalogIngestionCards: React.FC<CatalogIngestionCardsProps> = ({
  activeTab,
  busy,
  canManageCatalog = true,
  onPdfUpload,
  onDownloadTemplate,
  onBulkSpreadsheetUpload,
  onOpenNewManual,
}) => {
  if (!canManageCatalog) {
    return null;
  }
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {/* 1. IMPORTADOR PDF (pdfplumber) */}
      <div className="bg-slate-50/80 dark:bg-slate-950/90 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3 shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all">
        <div>
          <div className="flex items-center gap-2 text-blue-700 dark:text-sky-400 font-bold text-xs uppercase tracking-wider mb-1">
            <FileText className="w-4 h-4" />
            <span>1. Importador PDF (pdfplumber)</span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
            Analizador estructurado de tablas multicolumna para leer datasheets originales de fabricantes (Mimosa, Cambium, Ubiquiti, SAF, ALGcom).
          </p>
        </div>
        <label className="w-full py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm">
          <Upload className="w-3.5 h-3.5" />
          <span>
            Subir Datasheet PDF ({activeTab === 'radios' ? 'Radio' : 'Antena'})
          </span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            onChange={onPdfUpload}
            disabled={busy}
            className="hidden"
          />
        </label>
      </div>

      {/* 2. IMPORTADOR EXCEL / CSV (50+ referencias de golpe) */}
      <div className="bg-slate-50/80 dark:bg-slate-950/90 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3 shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all">
        <div>
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold text-xs uppercase tracking-wider mb-1">
            <FileSpreadsheet className="w-4 h-4" />
            <span>2. Lote Masivo Excel / CSV</span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
            Descarga la plantilla oficial, ingresa 50+ referencias de golpe en Excel o CSV y súbelas directamente a la base de datos.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              size="xs"
              disabled={busy}
              onClick={() => onDownloadTemplate('xlsx')}
              leftIcon={<Download className="w-3 h-3" />}
            >
              Plantilla .XLSX
            </Button>
            <Button
              variant="secondary"
              size="xs"
              disabled={busy}
              onClick={() => onDownloadTemplate('csv')}
              leftIcon={<Download className="w-3 h-3" />}
            >
              Plantilla .CSV
            </Button>
          </div>
          <label className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm">
            <Upload className="w-3.5 h-3.5" />
            <span>Subir Lote Excel / CSV</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={onBulkSpreadsheetUpload}
              disabled={busy}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* 3. FORMULARIO MANUAL (Modal CRUD) */}
      <div className="bg-slate-50/80 dark:bg-slate-950/90 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3 shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all">
        <div>
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-bold text-xs uppercase tracking-wider mb-1">
            <Sparkles className="w-4 h-4" />
            <span>3. Formulario Técnico Manual</span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
            Agrega o edita manualmente cualquier parámetro técnico de radios (curva MCS, sensibilidad RX) o antenas (ganancia, blindaje, CPE).
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={onOpenNewManual}
          leftIcon={<Plus className="w-4 h-4" />}
          className="w-full bg-amber-600 hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-500"
        >
          {activeTab === 'radios' ? 'Agregar Radio Manualmente' : 'Agregar Antena Manualmente'}
        </Button>
      </div>
    </div>
  );
};

