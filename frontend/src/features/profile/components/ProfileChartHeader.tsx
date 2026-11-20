import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  ExternalLink,
  Maximize2,
  Minimize2,
  ShieldAlert,
  Sparkles,
  ZoomIn,
} from 'lucide-react';
import { SiteConfig, PmpCpeNode } from '../../../types';
import { useLinkStore } from '../../../store/useLinkStore';
import { calculateOptimalTowerHeights } from '../../../utils/towerOptimizer';
import {
  getDetachedWorkspaceMode,
  openDetachedWorkspace,
  reattachDetachedProfile,
} from '../../../utils/workspaceTabSync';
import { Badge, Button } from '../../../components/ui';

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
  isDetached?: boolean;
  focusFresnel?: boolean;
  onToggleFocusFresnel?: () => void;
}

export const ProfileChartHeader: React.FC<ProfileChartHeaderProps> = ({
  isDetached = Boolean(getDetachedWorkspaceMode()),
  focusFresnel = false,
  onToggleFocusFresnel,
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
}: ProfileChartHeaderProps) => {
  const hopsCount = useLinkStore((s) => s.hops?.length || Math.max(1, sites.length - 1));
  const [optimizationToast, setOptimizationToast] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );

  useEffect(() => {
    if (!isDetached) return;

    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      window.setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
      }, 80);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, [isDetached]);

  const handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignora si el navegador bloquea o no soporta el cambio a pantalla completa.
    }
  };

  const handleOptimizeHeights = () => {
    const state = useLinkStore.getState();
    const pts = state.profile?.puntos;
    if (!pts || pts.length < 2) return;

    const result = calculateOptimalTowerHeights({
      points: pts,
      distanceKm: state.profile?.distancia_total_km || 0,
      factorK: state.factorK,
      freqGhz: state.freqGhz,
      currentHeightA: state.siteA.height_m,
      currentHeightB: state.siteB.height_m,
      obstacles: state.obstacles,
    });

    if (!result) return;

    state.applyOptimalHeights(result.optA, result.optB);

    const changedA = result.optA !== result.previousA;
    const changedB = result.optB !== result.previousB;

    if (!changedA && !changedB) {
      setOptimizationToast(`Las alturas ya son óptimas (${result.optA}m / ${result.optB}m)`);
    } else {
      setOptimizationToast(`Alturas ajustadas: ${siteALabel} (${result.optA}m) • ${siteBLabel} (${result.optB}m)`);
    }

    setTimeout(() => setOptimizationToast(null), 4000);
  };

  return (
    <div className="flex flex-col gap-2.5 pb-2 border-b border-gray-200 dark:border-slate-800">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap min-w-0">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-blue-600 dark:text-sky-400" />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-semibold text-gray-800 dark:text-slate-100 text-xs tracking-wider uppercase">
                Perfil Topográfico{' '}
                {!isPmp && hopsCount > 1
                  ? `— Salto ${activeHopIndex + 1} de ${hopsCount}`
                  : ''}
              </h3>
              {(isPmp || hopsCount > 1) && (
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
        {!isPmp && hopsCount > 1 && (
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
              {activeHopIndex + 1}/{hopsCount}
            </span>
            <button
              type="button"
              disabled={activeHopIndex >= hopsCount - 1}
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

        {isDetached ? (
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              variant="secondary"
              size="xs"
              className="shrink-0"
              leftIcon={
                isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )
              }
              onClick={() => {
                void handleToggleFullscreen();
              }}
              title={
                isFullscreen
                  ? 'Salir de pantalla completa (Esc)'
                  : 'Ocultar barra superior y ver a pantalla completa'
              }
            >
              {isFullscreen ? 'Salir pantalla completa' : 'Pantalla completa'}
            </Button>

            <Button
              variant="primary"
              size="xs"
              className="shrink-0"
              leftIcon={<CornerDownLeft className="w-3.5 h-3.5" />}
              onClick={reattachDetachedProfile}
              title="Cerrar esta ventana y regresar el gráfico al simulador"
            >
              Reacoplar
            </Button>
          </div>
        ) : (
          <Button
            variant="secondary"
            size="xs"
            className="shrink-0"
            leftIcon={<ExternalLink className="w-3.5 h-3.5" />}
            onClick={() => openDetachedWorkspace('profile')}
            title="Abrir gráfico en ventana independiente"
          >
            
          </Button>
        )}
      </div>

      {stats && (
        <div className="flex items-center gap-2 text-xs flex-wrap">
          {stats.buildingCount > 0 && (
            <Badge variant="danger" className="text-[10px] px-2">
              🏢 {stats.buildingCount} pt(s) edificación (Rojo)
            </Badge>
          )}
          {stats.treeCount > 0 && (
            <Badge variant="success" className="text-[10px] px-2 font-medium">
              🌳 {stats.treeCount} pt(s) árboles (Verde)
            </Badge>
          )}

          {stats.isClear ? (
            <Badge variant="success" icon={<CheckCircle className="w-3.5 h-3.5" />}>
              100% Despejado
            </Badge>
          ) : stats.obstructedCount > 0 ? (
            <Badge
              variant="danger"
              icon={<ShieldAlert className="w-3.5 h-3.5" />}
              className="font-bold"
            >
              {stats.obstructedCount} punto(s) obstruido(s)
            </Badge>
          ) : (
            <Badge variant="warning" icon={<AlertTriangle className="w-3.5 h-3.5" />}>
              {stats.warningCount} punto(s) en 60% Fresnel
            </Badge>
          )}

          {/* Botón para Sugerir / Optimizar Altura de Torres (Ubicación en recuadro rojo) */}
          <Button
            variant="primary"
            size="xs"
            onClick={handleOptimizeHeights}
            leftIcon={<Sparkles className="w-3.5 h-3.5" />}
            className={`rounded-full ${
              !stats.isClear
                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white animate-pulse hover:animate-none'
                : 'bg-blue-50 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-slate-700 text-blue-700 dark:text-sky-400 border border-blue-200 dark:border-slate-700 shadow-none'
            }`}
            title="Sugerir y aplicar la altura óptima de torre para librar obstáculos y el 60% de Fresnel con el menor costo de estructura"
          >
            Sugerir Altura Óptima
          </Button>

          <Button
            variant={focusFresnel ? 'primary' : 'secondary'}
            size="xs"
            onClick={onToggleFocusFresnel}
            leftIcon={<ZoomIn className="w-3.5 h-3.5" />}
            className="rounded-full"
            title="Recortar el eje vertical alrededor del rayo LOS y la zona de Fresnel para inspeccionarla con mayor detalle"
          >
            {focusFresnel ? 'Vista Completa' : 'Enfocar Fresnel'}
          </Button>

          {optimizationToast && (
            <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 text-[10.5px] font-medium shadow-2xs">
              ✨ {optimizationToast}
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
