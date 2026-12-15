import React, { useCallback, useEffect, useRef } from 'react';
import createPlotlyComponent from 'react-plotly.js/factory';
import Plotly from 'plotly.js-basic-dist-min';
import { Activity, RefreshCw, ShieldAlert } from 'lucide-react';
import { Button, ResizableContainer } from '../../../components/ui';
import { useLinkStore } from '../../../store/useLinkStore';
import { getDetachedWorkspaceMode } from '../../../utils/workspaceTabSync';
import { useProfileChart } from '../hooks/useProfileChart';
import { ProfileChartHeader } from './ProfileChartHeader';

const Plot = createPlotlyComponent(Plotly);

export interface ProfileChartProps {
  onPointClick?: (pointIndex: number, km: number, elevation: number) => void;
  isDetached?: boolean;
}

export const ProfileChart: React.FC<ProfileChartProps> = ({
  onPointClick,
  isDetached = Boolean(getDetachedWorkspaceMode()),
}) => {
  const detachedContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isDetached) return;
    const node = detachedContainerRef.current;
    let timer: number | undefined;

    const triggerPlotlyResize = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
      }, 60);
    };

    triggerPlotlyResize();

    if (typeof ResizeObserver === 'undefined' || !node) {
      return () => {
        if (timer !== undefined) window.clearTimeout(timer);
      };
    }

    const observer = new ResizeObserver(triggerPlotlyResize);
    observer.observe(node);

    return () => {
      observer.disconnect();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [isDetached]);
  const {
    isPmp,
    points,
    sites,
    activeHopIndex,
    setActiveHopIndex,
    pmpCpes,
    activeCpeIndex,
    setActiveCpeId,
    siteALabel,
    siteBLabel,
    isBusy,
    effectiveError,
    isFetchingExtension,
    stats,
    handleRelayout,
    handleClick,
    handleLegendClick,
    chartConfig,
    focusFresnel,
    setFocusFresnel,
  } = useProfileChart(onPointClick);

  useEffect(() => {
    if (!isDetached || points.length === 0) return;
    const timer = window.setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isDetached, points.length]);

  return (
    <div
      ref={detachedContainerRef}
      className={`w-full bg-white dark:bg-slate-900 flex flex-col transition-colors duration-150 ${
        isDetached
          ? 'h-full p-2.5 gap-2 border-0 rounded-none'
          : 'border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-2xs gap-2'
      }`}
    >
      <ProfileChartHeader
        isPmp={isPmp}
        sites={sites}
        activeHopIndex={activeHopIndex}
        setActiveHopIndex={setActiveHopIndex}
        siteALabel={siteALabel}
        siteBLabel={siteBLabel}
        isFetchingExtension={isFetchingExtension}
        pmpCpes={pmpCpes}
        activeCpeIndex={activeCpeIndex}
        setActiveCpeId={setActiveCpeId}
        stats={stats}
        isDetached={isDetached}
        focusFresnel={focusFresnel}
        onToggleFocusFresnel={() => setFocusFresnel((prev) => !prev)}
      />

      {/* Gráfico Plotly con Contenedor Redimensionable */}
      <ResizableContainer
        defaultHeight={422}
        minHeight={280}
        maxHeight={950}
        fillParent={isDetached}
        className={`w-full overflow-hidden ${
          isDetached
            ? 'flex-1 min-h-0 rounded-md border border-gray-200/60 dark:border-slate-800/60'
            : 'rounded-lg border border-gray-200/80 dark:border-slate-800/80'
        }`}
        onResizeEnd={() => {
          setTimeout(() => {
            window.dispatchEvent(new Event('resize'));
          }, 60);
        }}
      >
        <div className="relative w-full h-full">
          {isBusy && (
            <div className="absolute inset-0 z-10 bg-white/80 dark:bg-slate-950/75 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-slate-700 dark:text-slate-300">
              <div className="w-8 h-8 border-3 border-blue-600 dark:border-sky-500 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs font-medium">
                {isPmp
                  ? 'Calculando simultáneamente perfiles y presupuesto RF del sector Multipunto...'
                  : 'Calculando elevación, canopia ETH 10m y edificaciones Google 2.5D...'}
              </span>
            </div>
          )}

          {effectiveError && (
            <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-rose-600 dark:text-rose-400 text-xs p-4 text-center">
              <ShieldAlert className="w-8 h-8" />
              <span className="max-w-lg">{effectiveError}</span>
              <Button
                variant="outline"
                size="xs"
                leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                onClick={() => {
                  const st = useLinkStore.getState();
                  if (st.topologyMode === 'PMP') {
                    void st.recalculatePmp();
                  } else if (st.hops.length > 1) {
                    void st.recalculateChain();
                  } else {
                    void st.recalculateProfile();
                  }
                }}
              >
                Reintentar consulta topográfica
              </Button>
            </div>
          )}

          {!effectiveError && points.length > 0 && (
            <Plot
              data={chartConfig.data}
              layout={chartConfig.layout}
              config={chartConfig.config}
              onClick={handleClick}
              onRelayout={handleRelayout}
              onLegendClick={handleLegendClick}
              useResizeHandler={true}
              style={{ width: '100%', height: '100%' }}
            />
          )}

          {!effectiveError && points.length === 0 && !isBusy && (
            <div className="w-full h-full flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 text-xs gap-2 p-6 text-center bg-slate-50 dark:bg-slate-950/40 rounded-lg border border-dashed border-slate-300 dark:border-slate-800">
              <Activity className="w-7 h-7 text-slate-400 dark:text-slate-600" />
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Lienzo de Perfil Topográfico en Blanco
              </span>
              <span className="text-[11px] text-slate-500 max-w-md">
                {isPmp
                  ? 'Configura las coordenadas de la Estación Base (AP) y tus suscriptores CPE en el panel superior o impórtalos desde un archivo KMZ.'
                  : 'Ingresa las coordenadas de los nodos en el panel superior o haz clic sobre el mapa interactivo para trazar el radioenlace y calcular su despeje.'}
              </span>
            </div>
          )}
        </div>
      </ResizableContainer>
    </div>
  );
};
