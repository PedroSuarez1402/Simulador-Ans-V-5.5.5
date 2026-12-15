import React, { useEffect, useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  ExternalLink,
  Maximize2,
  Minimize2,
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
import { ProfileChartStatsBar, ProfileStatsSummary } from './ProfileChartStatsBar';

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
  stats: ProfileStatsSummary | null;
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
}) => {
  const hopsCount = useLinkStore((s) => s.hops?.length || Math.max(1, sites.length - 1));
  const pendingHopsProgress = useLinkStore((s) => s.pendingHopsProgress);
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
      setOptimizationToast(`Alturas óptimas (${result.optA}m / ${result.optB}m)`);
    } else {
      setOptimizationToast(`Ajuste: ${siteALabel} (${result.optA}m) • ${siteBLabel} (${result.optB}m)`);
    }

    setTimeout(() => setOptimizationToast(null), 4000);
  };

  return (
    <div className="flex flex-col gap-1.5 pb-1.5 border-b border-slate-200 dark:border-slate-800">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <Activity className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
          <h3 className="font-semibold text-slate-800 dark:text-slate-100 text-xs tracking-wider uppercase shrink-0">
            Perfil Topográfico{' '}
            {!isPmp && hopsCount > 1 ? `· Salto ${activeHopIndex + 1}/${hopsCount}` : ''}
          </h3>

          {(isPmp || hopsCount > 1) && (
            <Badge variant="neutral" size="xs" className="font-mono max-w-[260px] truncate">
              {isPmp ? `PMP: ${siteALabel} → ${siteBLabel}` : `${siteALabel} → ${siteBLabel}`}
            </Badge>
          )}

          {isFetchingExtension && (
            <span className="text-[10px] text-sky-600 dark:text-sky-400 font-medium animate-pulse">
              Cargando topografía periférica...
            </span>
          )}

          {!isPmp && pendingHopsProgress && (
            <span
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/70 border border-sky-200 dark:border-sky-800/70 text-[10px] font-medium text-sky-700 dark:text-sky-300"
            >
              <span className="w-2.5 h-2.5 border-2 border-sky-600 dark:border-sky-400 border-t-transparent rounded-full animate-spin shrink-0" />
              <span>
                Calculando saltos pendientes ({pendingHopsProgress.current}/{pendingHopsProgress.total})...
              </span>
            </span>
          )}

          {!isPmp && hopsCount > 1 && (
            <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-950 p-0.5 rounded-md border border-slate-200 dark:border-slate-800">
              <Button
                variant="ghost"
                size="xs"
                disabled={activeHopIndex === 0}
                onClick={() => setActiveHopIndex(activeHopIndex - 1)}
                className="h-6 w-6 !p-0 px-0 py-0 text-slate-700 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-800"
                title="Salto Anterior"
                aria-label="Salto Anterior"
              >
                <ChevronLeft className="w-4 h-4 shrink-0" />
              </Button>
              <span className="text-[10px] font-bold text-slate-700 dark:text-slate-200 px-1 font-mono">
                {activeHopIndex + 1}/{hopsCount}
              </span>
              <Button
                variant="ghost"
                size="xs"
                disabled={activeHopIndex >= hopsCount - 1}
                onClick={() => setActiveHopIndex(activeHopIndex + 1)}
                className="h-6 w-6 !p-0 px-0 py-0 text-slate-700 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-800"
                title="Salto Siguiente"
                aria-label="Salto Siguiente"
              >
                <ChevronRight className="w-4 h-4 shrink-0" />
              </Button>
            </div>
          )}

          {isPmp && pmpCpes.length > 1 && (
            <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-950 p-0.5 rounded-md border border-slate-200 dark:border-slate-800">
              <Button
                variant="ghost"
                size="xs"
                disabled={activeCpeIndex <= 0}
                onClick={() => {
                  const prev = pmpCpes[activeCpeIndex - 1];
                  if (prev) setActiveCpeId(prev.id);
                }}
                className="h-6 w-6 !p-0 px-0 py-0 text-slate-700 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-800"
                title="CPE Anterior"
                aria-label="CPE Anterior"
              >
                <ChevronLeft className="w-4 h-4 shrink-0" />
              </Button>
              <span className="text-[10px] font-bold text-slate-700 dark:text-slate-200 px-1 font-mono">
                CPE {activeCpeIndex + 1}/{pmpCpes.length}
              </span>
              <Button
                variant="ghost"
                size="xs"
                disabled={activeCpeIndex >= pmpCpes.length - 1}
                onClick={() => {
                  const next = pmpCpes[activeCpeIndex + 1];
                  if (next) setActiveCpeId(next.id);
                }}
                className="h-6 w-6 !p-0 px-0 py-0 text-slate-700 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-800"
                title="CPE Siguiente"
                aria-label="CPE Siguiente"
              >
                <ChevronRight className="w-4 h-4 shrink-0" />
              </Button>
            </div>
          )}
        </div>

        {isDetached ? (
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              variant="outline"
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
            variant="ghost"
            size="xs"
            className="h-6 w-6 p-0 shrink-0"
            onClick={() => openDetachedWorkspace('profile')}
            title="Abrir gráfico en ventana independiente"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </Button>
        )}
      </div>

      {stats && (
        <ProfileChartStatsBar
          stats={stats}
          focusFresnel={focusFresnel}
          onToggleFocusFresnel={onToggleFocusFresnel}
          onOptimizeHeights={handleOptimizeHeights}
          optimizationToast={optimizationToast}
        />
      )}
    </div>
  );
};
