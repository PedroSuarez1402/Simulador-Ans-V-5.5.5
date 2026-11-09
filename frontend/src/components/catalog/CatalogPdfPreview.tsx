import React from 'react';
import { formatRxSensitivityEntry } from './catalogHelpers';

interface CatalogPdfPreviewProps {
  pdfPreviewItems: any[];
  selectedPdfIndices: number[];
  pdfFilename: string;
  pdfTextPreview: string;
  activeTab: 'radios' | 'antennas';
  busy: boolean;
  onToggleSelect: (idx: number) => void;
  onToggleSelectAll: () => void;
  onDiscard: () => void;
  onConfirmPdfItems: (onlySelected: boolean) => void;
  onLoadPreviewItemIntoModal: (item: any) => void;
  onUpdateField: (idx: number, field: string, value: any) => void;
}

export const CatalogPdfPreview: React.FC<CatalogPdfPreviewProps> = ({
  pdfPreviewItems,
  selectedPdfIndices,
  pdfFilename,
  pdfTextPreview,
  activeTab,
  busy,
  onToggleSelect,
  onToggleSelectAll,
  onDiscard,
  onConfirmPdfItems,
  onLoadPreviewItemIntoModal,
  onUpdateField,
}) => {
  if (pdfPreviewItems.length === 0) return null;

  return (
    <div className="bg-blue-50/60 dark:bg-sky-950/30 border border-blue-200 dark:border-sky-700/70 rounded-xl p-4 flex flex-col gap-3 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-blue-800 dark:text-sky-300 uppercase">
            🔍 Previsualización de Extracción PDF ({pdfFilename}) — {pdfPreviewItems.length} variante(s) detectada(s)
          </h4>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            Selecciona qué variante(s) de la tabla deseas registrar con sus valores específicos (diámetro, ganancia, apertura) o regístralas todas como equipos independientes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pdfPreviewItems.length > 1 && (
            <button
              type="button"
              onClick={onToggleSelectAll}
              className="px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 rounded-lg text-xs font-medium cursor-pointer transition-colors border border-transparent shadow-sm"
            >
              {selectedPdfIndices.length === pdfPreviewItems.length
                ? 'Deseleccionar Todas'
                : 'Seleccionar Todas'}
            </button>
          )}
          <button
            type="button"
            onClick={onDiscard}
            className="px-3 py-1.5 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-medium cursor-pointer transition-colors"
          >
            Descartar
          </button>
          {selectedPdfIndices.length > 0 && selectedPdfIndices.length < pdfPreviewItems.length && (
            <button
              type="button"
              onClick={() => onConfirmPdfItems(true)}
              disabled={busy}
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold cursor-pointer shadow-sm transition-colors"
            >
              Guardar Seleccionadas ({selectedPdfIndices.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => onConfirmPdfItems(false)}
            disabled={busy}
            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer shadow-sm transition-colors"
          >
            Guardar Todas en BD ({pdfPreviewItems.length})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {pdfPreviewItems.map((item, idx) => {
          const isSelected = selectedPdfIndices.includes(idx);
          return (
            <div
              key={idx}
              className={`bg-white dark:bg-slate-950 border rounded-xl p-3 flex flex-col gap-2 text-xs transition-all shadow-sm ${
                isSelected
                  ? 'border-blue-500 dark:border-sky-500/80 ring-1 ring-blue-500/30 dark:ring-sky-500/30 shadow-md'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-blue-800 dark:text-sky-300">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleSelect(idx)}
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-600 dark:text-sky-500 focus:ring-blue-500"
                  />
                  <span className="font-mono">{item.modelo || `Variante ${idx + 1}`}</span>
                </label>
                <button
                  type="button"
                  onClick={() => onLoadPreviewItemIntoModal(item)}
                  className="px-2 py-0.5 bg-slate-50 dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-sky-900/70 text-blue-700 dark:text-sky-300 border border-slate-200 dark:border-sky-800/60 rounded text-[10px] font-semibold cursor-pointer transition-colors"
                >
                  Editar / Usar Variante
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">Fabricante</label>
                  <input
                    type="text"
                    value={item.fabricante || ''}
                    onChange={(e) => onUpdateField(idx, 'fabricante', e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">Modelo</label>
                  <input
                    type="text"
                    value={item.modelo || ''}
                    onChange={(e) => onUpdateField(idx, 'modelo', e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-900 dark:text-slate-100 font-bold"
                  />
                </div>
                {activeTab === 'radios' ? (
                  <>
                    <div>
                      <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">Potencia TX (dBm)</label>
                      <input
                        type="number"
                        step="0.5"
                        value={item.tx_power_dbm ?? 28}
                        onChange={(e) => onUpdateField(idx, 'tx_power_dbm', parseFloat(e.target.value))}
                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-amber-700 dark:text-amber-300 font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">Throughput (Gbps)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={item.throughput_gbps ?? 2.0}
                        onChange={(e) => onUpdateField(idx, 'throughput_gbps', parseFloat(e.target.value))}
                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-900 dark:text-slate-100 font-mono"
                      />
                    </div>
                    <div className="col-span-2 text-[10px] font-mono text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-slate-900/90 px-2 py-1 rounded border border-emerald-200 dark:border-slate-800">
                      RX MCS:{' '}
                      {item.sensibilidad_rx_dbm
                        ? Object.entries(item.sensibilidad_rx_dbm)
                            .map(([bw, s]) => formatRxSensitivityEntry(bw, s))
                            .join(' | ')
                        : 'Estándar'}
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">Ganancia Alta/Nom. (dBi)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={item.ganancia_dbi ?? 30}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          onUpdateField(idx, 'ganancia_dbi', val);
                          onUpdateField(idx, 'ganancia_high_dbi', val);
                        }}
                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-amber-700 dark:text-amber-300 font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">Diámetro (m)</label>
                      <input
                        type="number"
                        step="0.05"
                        value={item.diametro_m ?? 0.6}
                        onChange={(e) => onUpdateField(idx, 'diametro_m', parseFloat(e.target.value))}
                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-900 dark:text-slate-100 font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">Beamwidth -3dB (°)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={item.beamwidth_deg ?? 5.5}
                        onChange={(e) => onUpdateField(idx, 'beamwidth_deg', parseFloat(e.target.value))}
                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-900 dark:text-slate-100 font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">Frente/Espalda (dB)</label>
                      <input
                        type="number"
                        step="1"
                        value={item.relacion_frente_espalda_db ?? 50}
                        onChange={(e) =>
                          onUpdateField(idx, 'relacion_frente_espalda_db', parseFloat(e.target.value))
                        }
                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-900 dark:text-slate-100 font-mono"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {pdfTextPreview && (
        <details className="text-[11px] text-slate-600 dark:text-slate-400">
          <summary className="cursor-pointer hover:text-slate-900 dark:hover:text-slate-200">
            Ver texto crudo extraído por pdfplumber
          </summary>
          <pre className="mt-2 p-2.5 bg-white dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800 max-h-36 overflow-y-auto whitespace-pre-wrap font-mono text-[10px] text-slate-600 dark:text-slate-400">
            {pdfTextPreview}
          </pre>
        </details>
      )}
    </div>
  );
};

