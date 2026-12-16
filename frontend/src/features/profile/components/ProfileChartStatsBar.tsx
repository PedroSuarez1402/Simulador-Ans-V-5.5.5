import React from 'react';
import {
  AlertTriangle,
  CheckCircle,
  ShieldAlert,
  Sparkles,
  ZoomIn,
} from 'lucide-react';
import { Badge, Button } from '../../../components/ui';

export interface ProfileStatsSummary {
  minClearance: number;
  criticalKm: number;
  obstructedCount: number;
  warningCount: number;
  buildingCount: number;
  treeCount: number;
  isClear: boolean;
}

interface ProfileChartStatsBarProps {
  stats: ProfileStatsSummary;
  focusFresnel: boolean;
  onToggleFocusFresnel?: () => void;
  onOptimizeHeights: () => void;
  optimizationToast: string | null;
}

// Franja compacta de criticidad LOS/Fresnel, optimización de torres y despeje mínimo
export const ProfileChartStatsBar: React.FC<ProfileChartStatsBarProps> = ({
  stats,
  focusFresnel,
  onToggleFocusFresnel,
  onOptimizeHeights,
  optimizationToast,
}) => {
  return (
    <div className="flex items-center gap-1.5 text-xs flex-wrap">
      {stats.buildingCount > 0 && (
        <Badge variant="danger" size="xs">
          {stats.buildingCount} edif. (Rojo)
        </Badge>
      )}
      {stats.treeCount > 0 && (
        <Badge variant="success" size="xs">
          {stats.treeCount} arb. (Verde)
        </Badge>
      )}

      {stats.isClear ? (
        <Badge variant="success" size="xs" icon={<CheckCircle className="w-3 h-3" />}>
          100% Despejado
        </Badge>
      ) : stats.obstructedCount > 0 ? (
        <Badge variant="danger" size="xs" icon={<ShieldAlert className="w-3 h-3" />}>
          {stats.obstructedCount} obstruido(s)
        </Badge>
      ) : (
        <Badge variant="warning" size="xs" icon={<AlertTriangle className="w-3 h-3" />}>
          {stats.warningCount} en 60% Fresnel
        </Badge>
      )}

      <Button
        variant="outline"
        size="xs"
        onClick={onOptimizeHeights}
        leftIcon={<Sparkles className="w-3 h-3" />}
        className={`h-6 ${
          !stats.isClear
            ? 'border-amber-300 dark:border-amber-700/70 bg-amber-50/80 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/50'
            : ''
        }`}
        title="Sugerir y aplicar la altura óptima de torre para librar obstáculos y el 60% de Fresnel con el menor costo de estructura"
      >
        Sugerir Altura Óptima
      </Button>

      <Button
        variant={focusFresnel ? 'secondary' : 'outline'}
        size="xs"
        onClick={onToggleFocusFresnel}
        leftIcon={<ZoomIn className="w-3 h-3" />}
        className={`h-6 ${
          focusFresnel ? 'border-blue-400 dark:border-sky-600 text-blue-700 dark:text-sky-300' : ''
        }`}
        title="Nivelar la línea de vista (LOS = 0 m) y enfocar la zona de Fresnel en todo el enlace, incluso con grandes desniveles"
      >
        {focusFresnel ? 'Vista Completa' : 'Enfocar Fresnel'}
      </Button>

      {optimizationToast && (
        <Badge variant="success" size="xs">
          {optimizationToast}
        </Badge>
      )}

      <div className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[11px] font-mono ml-auto">
        Despeje mín:{' '}
        <strong
          className={
            stats.minClearance < 0
              ? 'text-rose-700 dark:text-rose-400'
              : stats.minClearance < 5
              ? 'text-amber-700 dark:text-amber-400'
              : 'text-emerald-700 dark:text-emerald-400'
          }
        >
          {stats.minClearance.toFixed(1)} m
        </strong>{' '}
        (@ {stats.criticalKm.toFixed(2)} km)
      </div>
    </div>
  );
};
