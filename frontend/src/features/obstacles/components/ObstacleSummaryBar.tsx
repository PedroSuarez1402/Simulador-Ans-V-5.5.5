import React from 'react';
import { Building2, Trees } from 'lucide-react';
import { Badge, Button, Input } from '../../../components/ui';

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
    <div className="bg-slate-50/80 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 flex flex-col gap-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-700 dark:text-slate-300 text-[11px]">
            GEE Project:
          </span>
          <Input
            value={eeProject}
            onChange={(e) => setEeProject(e.target.value)}
            placeholder="proyecto-radio-enlace"
            mono
            className="w-44 py-1 text-[11px]"
          />
        </div>

        <Button
          variant="outline"
          size="xs"
          onClick={handleAnalyzeCanopy}
          disabled={analyzingCanopy}
          isLoading={analyzingCanopy}
          loadingText="Consultando GEE + OSM..."
          leftIcon={<Trees className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
          className="h-7 px-2.5"
        >
          Analizar Árboles (10m) y Edificios (2.5D)
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[11px] text-slate-600 dark:text-slate-300 font-medium">
            Árboles:{' '}
            <strong className="text-emerald-700 dark:text-emerald-400 font-mono font-bold">
              {totalVegPoints}
            </strong>
          </span>
          <span className="text-[11px] text-slate-600 dark:text-slate-300 font-medium">
            Edificaciones:{' '}
            <strong className="text-rose-700 dark:text-rose-400 font-mono font-bold">
              {totalBldgPoints}
            </strong>
          </span>
          {editedCount > 0 && (
            <Badge variant="warning" size="xs" className="font-mono">
              {editedCount} editado(s)
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="xs"
            onClick={onOpenVegetationModal}
            leftIcon={<Trees className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />}
          >
            Editar Árboles ({totalVegPoints})
          </Button>

          <Button
            variant="outline"
            size="xs"
            onClick={onOpenBuildingsModal}
            leftIcon={<Building2 className="w-3 h-3 text-rose-600 dark:text-rose-400" />}
          >
            Editar Edificios ({totalBldgPoints})
          </Button>
        </div>
      </div>
    </div>
  );
};
