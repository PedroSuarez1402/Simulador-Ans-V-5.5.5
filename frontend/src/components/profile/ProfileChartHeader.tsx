import React from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
} from 'lucide-react';
import { SiteConfig, PmpCpeNode } from '../../types';

interface ProfileChartHeaderProps {
  isPmp: boolean;
  sites: SiteConfig[];
  activeHopIndex: number;
  setActiveHopIndex: (index: number) => void;
  siteALabel: string;
  siteBLabel: string;
  isFetchingExtension: boolean;
  pmpCpes: PmpCpeNode[];
  activeCpeIndex: number;
  setActiveCpeId: (id: string) => void;
  stats: {
    minClearance: number;
    criticalKm: number;
    obstructedCount: number;
    warningCount: number;
    buildingCount: number;
    treeCount: number;
    isClear: boolean;
  } | null;
}

export const ProfileChartHeader: React.FC<ProfileChartHeaderProps> = ({
  isPmp,
  sites,
  activeHopIndex,
  setActiveHopIndex,
  siteALabel,
  siteBLabel,
  isFetchingExtension,
  pmpCpes,
  activeCpeIndex,
  setActiveCpeId,
  stats,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-gray-200 dark:border-slate-800">
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-blue-600 dark:text-sky-400" />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-semibold text-gray-800 dark:text-slate-100 text-xs tracking-wider uppercase">
                Perfil Topográfico{' '}
                {!isPmp && sites.length > 2
                  ? `— Salto ${activeHopIndex + 1} de ${sites.length - 1}`
                  : ''}
              </h3>
              {(isPmp || sites.length > 2) && (
                <span className="text-[11px] font-mono text-slate-700 dark:text-slate-100 bg-slate-200 dark:bg-slate-700 px-2 py-0.5 rounded border border-transparent font-medium">
                  {isPmp
                    ? `Sector PMP: ${siteALabel} ➔ ${siteBLabel}`
                    : `${siteALabel} ➔ ${siteBLabel}`}
                </span>
              )}
            </div>
            <span className="text-[10px] text-gray-500 dark:text-slate-400 block">
              Terreno + Arborización ETH 10m (Verde) + Edificaciones Google 2.5D / OSM (Rojo) + LOS + Fresnel 60%
              {isFetchingExtension && (
                <span className="ml-2 inline-flex items-center text-sky-600 dark:text-sky-400 font-semibold animate-pulse">
                  • Cargando topografía periférica...
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Botones de navegación rápida entre saltos PTP */}
        {!isPmp && sites.length > 2 && (
          <div className="flex items-center gap-1 bg-gray-100 dark:bg-slate-950 p-0.5 rounded border border-gray-300 dark:border-slate-800">
            <button
              type="button"
              disabled={activeHopIndex === 0}
              onClick={() => setActiveHopIndex(activeHopIndex - 1)}
              className="p-1 rounded text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-200 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="Salto Anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-[10px] font-bold text-gray-700 dark:text-slate-400 px-1 font-mono">
              {activeHopIndex + 1}/{sites.length - 1}
            </span>
            <button
              type="button"
              disabled={activeHopIndex >= sites.length - 2}
              onClick={() => setActiveHopIndex(activeHopIndex + 1)}
              className="p-1 rounded text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-200 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="Salto Siguiente"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Botones de navegación rápida entre CPEs en modo PMP */}
        {isPmp && pmpCpes.length > 1 && (
          <div className="flex items-center gap-1 bg-gray-100 dark:bg-slate-950 p-0.5 rounded border border-gray-300 dark:border-slate-800">
            <button
              type="button"
              disabled={activeCpeIndex <= 0}
              onClick={() => {
                const prev = pmpCpes[activeCpeIndex - 1];
                if (prev) setActiveCpeId(prev.id);
              }}
              className="p-1 rounded text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-200 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="CPE Anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-[10px] font-bold text-gray-700 dark:text-slate-400 px-1 font-mono">
              CPE {activeCpeIndex + 1}/{pmpCpes.length}
            </span>
            <button
              type="button"
              disabled={activeCpeIndex >= pmpCpes.length - 1}
              onClick={() => {
                const next = pmpCpes[activeCpeIndex + 1];
                if (next) setActiveCpeId(next.id);
              }}
              className="p-1 rounded text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-200 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="CPE Siguiente"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {stats && (
        <div className="flex items-center gap-2 text-xs flex-wrap">
          {stats.buildingCount > 0 && (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-200 border border-transparent text-[10px] font-semibold">
              🏢 {stats.buildingCount} pt(s) edificación (Rojo)
            </span>
          )}
          {stats.treeCount > 0 && (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 border border-transparent text-[10px] font-medium">
              🌳 {stats.treeCount} pt(s) árboles (Verde)
            </span>
          )}

          {stats.isClear ? (
            <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 border border-transparent text-[11px] font-semibold">
              <CheckCircle className="w-3.5 h-3.5" /> 100% Despejado
            </span>
          ) : stats.obstructedCount > 0 ? (
            <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-200 border border-transparent text-[11px] font-bold">
              <ShieldAlert className="w-3.5 h-3.5" /> {stats.obstructedCount} punto(s) obstruido(s)
            </span>
          ) : (
            <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 border border-transparent text-[11px] font-semibold">
              <AlertTriangle className="w-3.5 h-3.5" /> {stats.warningCount} punto(s) en 60% Fresnel
            </span>
          )}

          <div className="px-2.5 py-0.5 rounded bg-gray-100 dark:bg-slate-800 text-gray-800 dark:text-slate-300 border border-gray-300 dark:border-slate-700 text-[11px] font-mono shadow-2xs">
            Despeje mín:{' '}
            <strong
              className={
                stats.minClearance < 0
                  ? 'text-rose-700 dark:text-rose-400 font-bold'
                  : stats.minClearance < 5
                  ? 'text-amber-700 dark:text-amber-400 font-bold'
                  : 'text-emerald-700 dark:text-emerald-400 font-bold'
              }
            >
              {stats.minClearance.toFixed(1)} m
            </strong>{' '}
            (@ {stats.criticalKm.toFixed(2)} km)
          </div>
        </div>
      )}
    </div>
  );
};
