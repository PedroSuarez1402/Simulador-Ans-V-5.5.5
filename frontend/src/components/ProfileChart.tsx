import React, { useMemo, useCallback } from 'react';
import createPlotlyComponent from 'react-plotly.js/factory';
import Plotly from 'plotly.js-dist-min';
import { Activity, ShieldAlert } from 'lucide-react';
import { useProfileChart } from '../hooks/useProfileChart';
import { ProfileChartHeader } from './profile/ProfileChartHeader';
import {
  buildProfilePlotData,
  buildProfileLayout,
  PROFILE_PLOTLY_CONFIG,
} from './profile/profilePlotlyConfig';

const Plot = createPlotlyComponent(Plotly);

interface ProfileChartProps {
  onPointClick?: (pointIndex: number, km: number, elevation: number) => void;
}

export const ProfileChart: React.FC<ProfileChartProps> = ({ onPointClick }) => {
  const {
    isDark,
    isPmp,
    points,
    distanceKm,
    siteA,
    siteB,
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
    obstacles,
    factorK,
    backwardPoints,
    forwardPoints,
    xRange,
    isFetchingExtension,
    stats,
    getTerrainElevationAtKm,
    handleRelayout,
    handleClick,
    showSiteLabels,
    setShowSiteLabels,
    labelOffsets,
    resetLabelOffsets,
    hasCustomLabelOffsets,
    dragmode,
    setDragmode,
  } = useProfileChart(onPointClick);

  const { plotData, ymin, ymax } = useMemo(() => {
    return buildProfilePlotData({
      points,
      distanceKm,
      factorK,
      obstacles,
      backwardPoints,
      forwardPoints,
      getTerrainElevationAtKm,
      siteMarkers: {
        aLabel: siteALabel,
        bLabel: siteBLabel,
        aHeightM: siteA.height_m,
        bHeightM: siteB.height_m,
      },
      showSiteLabels,
    });
  }, [
    points,
    distanceKm,
    factorK,
    obstacles,
    backwardPoints,
    forwardPoints,
    getTerrainElevationAtKm,
    siteALabel,
    siteBLabel,
    siteA.height_m,
    siteB.height_m,
    showSiteLabels,
  ]);

  const layout = useMemo(() => {
    return buildProfileLayout({
      points,
      siteA,
      siteB,
      siteALabel,
      siteBLabel,
      distanceKm,
      ymin,
      ymax,
      isDark,
      isPmp,
      xRange,
      showSiteLabels,
      labelOffsets,
      dragmode,
    });
  }, [points, siteA, siteB, siteALabel, siteBLabel, distanceKm, ymin, ymax, isDark, isPmp, xRange, showSiteLabels, labelOffsets, dragmode]);

  // Manejo de clic en los botones de la leyenda de Plotly:
  // Al hacer clic en "Nombres de sitios", se alterna su visibilidad y se actualiza el estado de React y localStorage
  const handleLegendClick = useCallback(
    (e: any) => {
      const trace = e.data?.[e.curveNumber];
      if (trace && trace.name === 'Nombres de sitios') {
        setShowSiteLabels(!showSiteLabels);
        return false;
      }
      return true;
    },
    [showSiteLabels, setShowSiteLabels]
  );

  return (
    <div className="w-full bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-4 shadow-md flex flex-col gap-3 transition-colors duration-150">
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
      />

      {/* Gráfico Plotly */}
      <div className="relative w-full h-[520px]">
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
          <div className="w-full h-full flex flex-col items-center justify-center text-rose-600 dark:text-rose-400 text-xs p-4 text-center">
            <ShieldAlert className="w-8 h-8 mb-2" />
            <span>{effectiveError}</span>
          </div>
        )}

        {!effectiveError && points.length > 0 && (
          <Plot
            data={plotData}
            layout={layout}
            onClick={handleClick}
            onRelayout={handleRelayout}
            onLegendClick={handleLegendClick}
            useResizeHandler={true}
            style={{ width: '100%', height: '100%' }}
            config={PROFILE_PLOTLY_CONFIG}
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
    </div>
  );
};
