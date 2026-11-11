import React from 'react';
import { Trees, Building2 } from 'lucide-react';
import { Button, Input } from '../../../components/ui';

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
          <Input
            value={eeProject}
            onChange={(e) => setEeProject(e.target.value)}
            placeholder="proyecto-radio-enlace"
            mono
            className="w-44"
          />
        </div>

        <Button
          variant="primary"
          size="sm"
          onClick={handleAnalyzeCanopy}
          disabled={analyzingCanopy}
          isLoading={analyzingCanopy}
          loadingText="Consultando GEE + OSM..."
          leftIcon={<Trees className="w-3.5 h-3.5" />}
        >
          🛰️ Analizar Árboles (10m) y Edificios (2.5D)
        </Button>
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
          <Button
            variant="secondary"
            size="xs"
            onClick={onOpenVegetationModal}
            leftIcon={<Trees className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
          >
            Editar Árboles ({totalVegPoints})
          </Button>

          <Button
            variant="secondary"
            size="xs"
            onClick={onOpenBuildingsModal}
            leftIcon={<Building2 className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />}
          >
            Editar Edificios ({totalBldgPoints})
          </Button>
        </div>
      </div>
    </div>
  );
};

