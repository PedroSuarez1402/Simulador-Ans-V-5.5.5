import React from 'react';
import { Trees, Building2 } from 'lucide-react';

interface ObstacleSummaryBarProps {
  eeProject: string;
  setEeProject: (val: string) => void;
  analyzingCanopy: boolean;
  handleAnalyzeCanopy: () => void;
  totalVegPoints: number;
  totalBldgPoints: number;
  editedCount: number;
  onOpenVegetationModal: () => void;
  onOpenBuildingsModal: () => void;
}

export const ObstacleSummaryBar: React.FC<ObstacleSummaryBarProps> = ({
  eeProject,
  setEeProject,
  analyzingCanopy,
  handleAnalyzeCanopy,
  totalVegPoints,
  totalBldgPoints,
  editedCount,
  onOpenVegetationModal,
  onOpenBuildingsModal,
}) => {
  return (
    <div className="bg-gray-50 dark:bg-slate-950/80 border border-gray-200 dark:border-slate-800 rounded-xl p-3 flex flex-col gap-2.5 text-xs shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-gray-700 dark:text-emerald-300 text-[11px]">GEE Project:</span>
          <input
            type="text"
            value={eeProject}
            onChange={(e) => setEeProject(e.target.value)}
            placeholder="proyecto-radio-enlace"
            className="bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-lg px-2.5 py-1 text-gray-900 dark:text-slate-100 font-mono text-xs focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none w-44"
          />
        </div>

        <button
          type="button"
          onClick={handleAnalyzeCanopy}
          disabled={analyzingCanopy}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-sm cursor-pointer transition-all"
        >
          <Trees className={`w-3.5 h-3.5 ${analyzingCanopy ? 'animate-bounce' : ''}`} />
          <span>
            {analyzingCanopy
              ? 'Consultando GEE + OSM...'
              : '🛰️ Analizar Árboles (10m) y Edificios (2.5D)'}
          </span>
        </button>
      </div>

      {/* Botones Destacados para Abrir el Modal en modo Árboles (Verde) o Edificaciones (Rojo) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-200 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[11px] text-gray-600 dark:text-slate-300 font-medium">
            🌳 Árboles:{' '}
            <strong className="text-emerald-700 dark:text-emerald-400 font-mono font-bold">{totalVegPoints}</strong>
          </span>
          <span className="text-[11px] text-gray-600 dark:text-slate-300 font-medium">
            🏢 Edificaciones:{' '}
            <strong className="text-rose-700 dark:text-rose-400 font-mono font-bold">{totalBldgPoints}</strong>
          </span>
          {editedCount > 0 && (
            <span className="text-[10px] bg-amber-100 text-amber-800 border border-transparent dark:bg-amber-900/40 dark:text-amber-200 px-2 py-0.5 rounded-full font-mono font-semibold">
              ✏️ {editedCount} editado(s)
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenVegetationModal}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 rounded-lg text-[11px] font-semibold cursor-pointer transition-all border border-transparent"
          >
            <Trees className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Editar Árboles ({totalVegPoints})</span>
          </button>

          <button
            type="button"
            onClick={onOpenBuildingsModal}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 rounded-lg text-[11px] font-semibold cursor-pointer transition-all border border-transparent"
          >
            <Building2 className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            <span>Editar Edificios ({totalBldgPoints})</span>
          </button>
        </div>
      </div>
    </div>
  );
};

