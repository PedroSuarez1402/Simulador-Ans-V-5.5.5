import React from 'react';

interface ObstacleCriticalCardsProps {
  criticalMetrics: {
    critLosKm: number;
    minLosMargin: number;
    critFresnelKm: number;
    minFresnelMargin: number;
  };
}

export const ObstacleCriticalCards: React.FC<ObstacleCriticalCardsProps> = ({ criticalMetrics }) => {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
      <div className="bg-gray-50 dark:bg-slate-950 p-2 rounded-lg border border-gray-200 dark:border-slate-800 shadow-2xs">
        <span className="text-[10px] text-gray-600 dark:text-slate-400 block font-medium">Crítico LOS</span>
        <strong className="text-xs font-mono text-gray-900 dark:text-slate-100 font-bold">
          {criticalMetrics.critLosKm.toFixed(3)} km
        </strong>
      </div>
      <div className="bg-gray-50 dark:bg-slate-950 p-2 rounded-lg border border-gray-200 dark:border-slate-800 shadow-2xs">
        <span className="text-[10px] text-gray-600 dark:text-slate-400 block font-medium">Margen LOS</span>
        <strong
          className={`text-xs font-mono font-bold ${
            criticalMetrics.minLosMargin < 0
              ? 'text-rose-700 dark:text-rose-400'
              : 'text-emerald-700 dark:text-emerald-400'
          }`}
        >
          {criticalMetrics.minLosMargin.toFixed(2)} m
        </strong>
      </div>
      <div className="bg-gray-50 dark:bg-slate-950 p-2 rounded-lg border border-gray-200 dark:border-slate-800 shadow-2xs">
        <span className="text-[10px] text-gray-600 dark:text-slate-400 block font-medium">Crítico Fresnel</span>
        <strong className="text-xs font-mono text-gray-900 dark:text-slate-100 font-bold">
          {criticalMetrics.critFresnelKm.toFixed(3)} km
        </strong>
      </div>
      <div className="bg-gray-50 dark:bg-slate-950 p-2 rounded-lg border border-gray-200 dark:border-slate-800 shadow-2xs">
        <span className="text-[10px] text-gray-600 dark:text-slate-400 block font-medium">Margen Fresnel</span>
        <strong
          className={`text-xs font-mono font-bold ${
            criticalMetrics.minFresnelMargin < 0
              ? 'text-amber-700 dark:text-amber-400'
              : 'text-emerald-700 dark:text-emerald-400'
          }`}
        >
          {criticalMetrics.minFresnelMargin.toFixed(2)} m
        </strong>
      </div>
    </div>
  );
};

