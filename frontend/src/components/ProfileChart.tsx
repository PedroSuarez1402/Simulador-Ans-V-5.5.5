import React, { useMemo } from 'react';
import createPlotlyComponent from 'react-plotly.js/factory';
import Plotly from 'plotly.js-dist-min';
import { useLinkStore } from '../store/useLinkStore';
import { Activity, AlertTriangle, CheckCircle, ShieldAlert } from 'lucide-react';

const Plot = createPlotlyComponent(Plotly);

interface ProfileChartProps {
  onPointClick?: (pointIndex: number, km: number, elevation: number) => void;
}

export const ProfileChart: React.FC<ProfileChartProps> = ({ onPointClick }) => {
  const { profile, siteA, siteB, loadingProfile, profileError, obstacles, setSelectedSampleIndex } = useLinkStore();

  const points = profile?.puntos || [];
  const distanceKm = profile?.distancia_total_km || 0;

  // Estadísticas del despeje
  const stats = useMemo(() => {
    if (!points || points.length === 0) return null;

    let minClearance = Infinity;
    let criticalKm = 0;
    let obstructedCount = 0;
    let warningCount = 0;

    points.forEach((p) => {
      const clearance = p.margen_despeje_m ?? 0;
      if (clearance < minClearance) {
        minClearance = clearance;
        criticalKm = p.distancia_km;
      }
      if (typeof p.status === 'string') {
        if (p.status.includes('Obstru') || p.status === 'OBSTRUCTED') obstructedCount++;
        else if (p.status.includes('Fresnel') || p.status === 'FRESNEL_WARNING') warningCount++;
      }
    });

    const isClear = obstructedCount === 0 && warningCount === 0;

    return {
      minClearance,
      criticalKm,
      obstructedCount,
      warningCount,
      isClear,
    };
  }, [points]);

  // Interpolación de elevación de terreno para cualquier distancia km dada
  const getTerrainElevationAtKm = useMemo(() => {
    return (km: number): number => {
      if (!points || points.length === 0) return 0;
      if (km <= points[0].distancia_km) return points[0].elevacion_terreno_m;
      if (km >= points[points.length - 1].distancia_km) return points[points.length - 1].elevacion_terreno_m;

      for (let i = 0; i < points.length - 1; i++) {
        const p1 = points[i];
        const p2 = points[i + 1];
        if (km >= p1.distancia_km && km <= p2.distancia_km) {
          const ratio = (km - p1.distancia_km) / (p2.distancia_km - p1.distancia_km || 1);
          return p1.elevacion_terreno_m + ratio * (p2.elevacion_terreno_m - p1.elevacion_terreno_m);
        }
      }
      return points[0].elevacion_terreno_m;
    };
  }, [points]);

  // Construcción de curvas del perfil con alta fidelidad (estilo ANSLINKS / LinkPlanner)
  const { plotData, ymin, ymax } = useMemo(() => {
    if (!points || points.length === 0) {
      return { plotData: [], ymin: 0, ymax: 100 };
    }

    const xDist = points.map((p) => p.distancia_km);
    const yTerrain = points.map((p) => p.elevacion_terreno_m);
    const yLos = points.map((p) => p.cota_los_m);
    const yLosWorst = points.map((p) => p.cota_los_worst_m ?? p.cota_los_m);

    // Cota de copa de árboles / vegetación
    const yCanopy = points.map((p) => p.elevacion_terreno_m + (p.altura_arbol_m || 0));

    // Cálculo dinámico de escala Y (idéntico al legacy Streamlit y LinkPlanner)
    // Permite que las variaciones de relieve ocupen el gráfico en vez de verse aplanadas
    const minElev = Math.min(...yTerrain);
    const maxFresnel = Math.max(...points.map((p) => p.fresnel_superior_m || p.cota_los_m));
    const maxObstruction = Math.max(
      ...points.map(
        (p) => p.cota_obstruccion_m ?? (p.elevacion_terreno_m + (p.altura_arbol_m || 0))
      )
    );
    const computedYmin = Math.floor(minElev - 10);
    const computedYmax = Math.ceil(Math.max(maxFresnel, maxObstruction) + 15);

    const traces: Plotly.Data[] = [];

    // 1. TERRENO EN MARRÓN (DEM) - Relleno hasta la base
    traces.push({
      x: xDist,
      y: yTerrain,
      type: 'scatter',
      mode: 'lines',
      name: 'Terreno',
      line: { color: '#7a4b21', width: 2 },
      fill: 'tozeroy',
      fillcolor: 'rgba(122, 75, 33, 0.72)',
      hovertemplate: 'Distancia: %{x:.3f} km<br>Terreno: %{y:.1f} m<extra></extra>',
    });

    // 2. ARBORIZACIÓN EN PARCHES CONTIGUOS (POLÍGONOS toself)
    // Evita el artefacto triangular dibujando cada bloque de vegetación por separado
    const segments: Array<{ start: number; end: number }> = [];
    let inSeg = false;
    let segStart = 0;

    points.forEach((p, idx) => {
      const hasTree = (p.altura_arbol_m || 0) > 0.5;
      if (hasTree && !inSeg) {
        inSeg = true;
        segStart = idx;
      } else if (!hasTree && inSeg) {
        inSeg = false;
        segments.push({ start: segStart, end: idx });
      }
    });
    if (inSeg) {
      segments.push({ start: segStart, end: points.length });
    }

    segments.forEach((seg, sIdx) => {
      const xs = xDist.slice(seg.start, seg.end);
      const ysTop = yCanopy.slice(seg.start, seg.end);
      const ysGround = yTerrain.slice(seg.start, seg.end);
      const polyX = [...xs, ...xs.slice().reverse()];
      const polyY = [...ysTop, ...ysGround.slice().reverse()];

      // Relleno verde del follaje
      traces.push({
        x: polyX,
        y: polyY,
        type: 'scatter',
        mode: 'lines',
        name: 'Arborización',
        showlegend: sIdx === 0,
        line: { color: '#38c83a', width: 1 },
        fill: 'toself',
        fillcolor: 'rgba(65, 205, 60, 0.78)',
        hoverinfo: 'skip',
      });

      // Línea de la copa / cota superior
      traces.push({
        x: xs,
        y: ysTop,
        type: 'scatter',
        mode: 'lines',
        name: 'Copa / obstáculo',
        showlegend: sIdx === 0,
        line: { color: '#25a62a', width: 1.2 },
        hovertemplate: 'Distancia: %{x:.3f} km<br>Cota copa: %{y:.1f} m<extra></extra>',
      });
    });

    // 3. ENVOLVENTE ELIPSOIDAL DEL 60% DE FRESNEL (AZUL SEMITRANSPARENTE toself)
    const xFresnel = [...xDist, ...xDist.slice().reverse()];
    const yFresnel = [
      ...points.map((p) => p.fresnel_superior_m),
      ...points.map((p) => p.fresnel_inferior_m).reverse(),
    ];

    traces.push({
      x: xFresnel,
      y: yFresnel,
      type: 'scatter',
      mode: 'lines',
      name: 'Fresnel 60%',
      line: { color: 'rgba(0, 120, 255, 0.55)', width: 1 },
      fill: 'toself',
      fillcolor: 'rgba(0, 120, 255, 0.12)',
      hoverinfo: 'skip',
    });

    // 4. LÍNEA PEOR CASO / K (CURVATURA TERRESTRE REFRACTADA EN GRIS PUNTEADO)
    traces.push({
      x: xDist,
      y: yLosWorst,
      type: 'scatter',
      mode: 'lines',
      name: 'Peor caso / K',
      line: { color: '#777777', width: 1.5, dash: 'dot' },
      hovertemplate: 'Peor caso / K: %{y:.1f} m<extra></extra>',
    });

    // 5. LÍNEA DE VISTA DIRECTA (LOS EN ROJO #e31a1c)
    traces.push({
      x: xDist,
      y: yLos,
      type: 'scatter',
      mode: 'lines',
      name: 'LOS',
      line: { color: '#e31a1c', width: 2.6 },
      hovertemplate: 'LOS: %{y:.1f} m<extra></extra>',
    });

    // 6. OBSTÁCULOS MANUALES (MARCADORES DIAMANTE AMARILLOS)
    const activeObstacles = (obstacles || []).filter((o) => o.activo);
    if (activeObstacles.length > 0) {
      traces.push({
        x: activeObstacles.map((o) => o.distancia_km),
        y: activeObstacles.map((o) => getTerrainElevationAtKm(o.distancia_km) + o.altura_m),
        type: 'scatter',
        mode: 'markers+text',
        name: 'Obstáculos manuales',
        marker: {
          color: '#f59e0b',
          size: 10,
          symbol: 'diamond',
          line: { color: '#ffffff', width: 1 },
        },
        text: activeObstacles.map((o) => `🌳 ${o.nombre}`),
        textposition: 'top center',
        textfont: { size: 10, color: '#fde68a' },
        hovertemplate: '%{text}<br>Distancia: %{x:.3f} km<br>Cota: %{y:.1f} m<extra></extra>',
      });
    }

    // 7. PUNTOS DE ADVERTENCIA DE FRESNEL E INVASIÓN DIRECTA
    const warningPoints = points.filter(
      (p) =>
        (typeof p.status === 'string' && p.status.includes('Fresnel')) ||
        p.status === 'FRESNEL_WARNING'
    );
    const obstructedPoints = points.filter(
      (p) =>
        (typeof p.status === 'string' && p.status.includes('Obstru')) ||
        p.status === 'OBSTRUCTED'
    );

    if (warningPoints.length > 0) {
      traces.push({
        x: warningPoints.map((p) => p.distancia_km),
        y: warningPoints.map((p) => p.cota_obstruccion_m ?? p.elevacion_terreno_m + p.altura_arbol_m),
        type: 'scatter',
        mode: 'markers',
        name: 'Intrusión 60%',
        marker: {
          color: '#eab308',
          size: 7,
          symbol: 'diamond',
        },
        hoverinfo: 'none',
      });
    }

    if (obstructedPoints.length > 0) {
      traces.push({
        x: obstructedPoints.map((p) => p.distancia_km),
        y: obstructedPoints.map((p) => p.cota_obstruccion_m ?? p.elevacion_terreno_m + p.altura_arbol_m),
        type: 'scatter',
        mode: 'markers',
        name: 'Obstrucción LOS',
        marker: {
          color: '#ef4444',
          size: 9,
          symbol: 'x',
          line: { width: 2, color: '#fecaca' },
        },
        hoverinfo: 'none',
      });
    }

    return { plotData: traces, ymin: computedYmin, ymax: computedYmax };
  }, [points, obstacles, getTerrainElevationAtKm]);

  const layout = useMemo((): Partial<Plotly.Layout> => {
    return {
      autosize: true,
      height: 520,
      margin: { l: 65, r: 25, t: 48, b: 50 },
      paper_bgcolor: '#0b0f14',
      plot_bgcolor: '#0b0f14',
      font: {
        family: 'Inter, system-ui, sans-serif',
        color: '#e8edf2',
        size: 11,
      },
      showlegend: true,
      legend: {
        orientation: 'h',
        x: 0,
        y: 1.03,
        xanchor: 'left',
        yanchor: 'bottom',
        font: { size: 11, color: '#cbd5e1' },
        bgcolor: 'rgba(11, 15, 20, 0.9)',
        bordercolor: '#334155',
        borderwidth: 1,
      },
      hovermode: 'closest',
      xaxis: {
        title: { text: 'Distancia desde A (km)', font: { size: 12, color: '#cbd5e1' } },
        gridcolor: 'rgba(255, 255, 255, 0.12)',
        zeroline: false,
        showline: true,
        linecolor: '#334155',
        tickfont: { size: 11, color: '#94a3b8' },
      },
      yaxis: {
        title: { text: 'Elevación / cota (m)', font: { size: 12, color: '#cbd5e1' } },
        range: [ymin, ymax],
        autorange: false,
        gridcolor: 'rgba(255, 255, 255, 0.12)',
        zeroline: false,
        showline: true,
        linecolor: '#334155',
        tickfont: { size: 11, color: '#94a3b8' },
      },
      annotations: [
        {
          x: 0,
          y: points[0]?.cota_los_m ?? ymin + 15,
          xref: 'x',
          yref: 'y',
          text: `<b>${siteA.name}</b><br>${siteA.height_m.toFixed(1)} m`,
          showarrow: false,
          xanchor: 'left',
          yanchor: 'bottom',
          font: { size: 11, color: '#ffffff' },
          bgcolor: 'rgba(15, 23, 42, 0.85)',
          bordercolor: '#0284c7',
          borderwidth: 1,
        },
        {
          x: distanceKm,
          y: points[points.length - 1]?.cota_los_m ?? ymin + 15,
          xref: 'x',
          yref: 'y',
          text: `<b>${siteB.name}</b><br>${siteB.height_m.toFixed(1)} m`,
          showarrow: false,
          xanchor: 'right',
          yanchor: 'bottom',
          font: { size: 11, color: '#ffffff' },
          bgcolor: 'rgba(15, 23, 42, 0.85)',
          bordercolor: '#dc2626',
          borderwidth: 1,
        },
      ],
    };
  }, [points, siteA, siteB, distanceKm, ymin, ymax]);

  // Manejador de clics en puntos: selecciona el árbol/punto en la tabla inferior
  const handleClick = (e: any) => {
    if (e.points && e.points.length > 0) {
      const pt = e.points[0];
      const clickedKm = Number(pt.x);
      if (!Number.isNaN(clickedKm) && points.length > 0) {
        let closest = points[0];
        let minDiff = Math.abs(points[0].distancia_km - clickedKm);
        for (const p of points) {
          const diff = Math.abs(p.distancia_km - clickedKm);
          if (diff < minDiff) {
            minDiff = diff;
            closest = p;
          }
        }
        setSelectedSampleIndex(closest.sample_index);
      }
      if (onPointClick) {
        onPointClick(pt.pointIndex, pt.x, pt.y);
      }
    }
  };

  return (
    <div className="w-full bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-xl flex flex-col gap-3">
      {/* Header con indicadores de despeje */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-sky-400" />
          <div>
            <h3 className="font-bold text-slate-100 text-xs tracking-wider uppercase">
              Perfil Topográfico y Despeje de Fresnel
            </h3>
            <span className="text-[10px] text-slate-400 block">
              Terreno + arborización real/modelada + LOS + Fresnel 60%
            </span>
          </div>
        </div>

        {stats && (
          <div className="flex items-center gap-2 text-xs flex-wrap">
            {stats.isClear ? (
              <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-950/80 text-emerald-400 border border-emerald-800 text-[11px] font-medium">
                <CheckCircle className="w-3.5 h-3.5" /> 100% Despejado
              </span>
            ) : stats.obstructedCount > 0 ? (
              <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-950/80 text-rose-300 border border-rose-800 text-[11px] font-bold">
                <ShieldAlert className="w-3.5 h-3.5" /> {stats.obstructedCount} punto(s) obstruido(s)
              </span>
            ) : (
              <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-950/80 text-amber-300 border border-amber-800 text-[11px] font-medium">
                <AlertTriangle className="w-3.5 h-3.5" /> {stats.warningCount} punto(s) en 60% Fresnel
              </span>
            )}

            <div className="px-2.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 text-[11px] font-mono">
              Despeje mín:{' '}
              <strong
                className={
                  stats.minClearance < 0
                    ? 'text-rose-400'
                    : stats.minClearance < 5
                    ? 'text-amber-400'
                    : 'text-emerald-400'
                }
              >
                {stats.minClearance.toFixed(1)} m
              </strong>{' '}
              (@ {stats.criticalKm.toFixed(2)} km)
            </div>
          </div>
        )}
      </div>

      {/* Gráfico Plotly */}
      <div className="relative w-full h-[520px]">
        {loadingProfile && (
          <div className="absolute inset-0 z-10 bg-slate-950/75 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-slate-300">
            <div className="w-8 h-8 border-3 border-sky-500 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs font-medium">Calculando elevación y canopia...</span>
          </div>
        )}

        {profileError && (
          <div className="w-full h-full flex flex-col items-center justify-center text-rose-400 text-xs p-4 text-center">
            <ShieldAlert className="w-8 h-8 mb-2" />
            <span>{profileError}</span>
          </div>
        )}

        {!profileError && points.length > 0 && (
          <Plot
            data={plotData}
            layout={layout}
            onClick={handleClick}
            useResizeHandler={true}
            style={{ width: '100%', height: '100%' }}
            config={{
              responsive: true,
              displayModeBar: true,
              displaylogo: false,
              modeBarButtonsToRemove: ['lasso2d', 'select2d'],
            }}
          />
        )}

        {!profileError && points.length === 0 && !loadingProfile && (
          <div className="w-full h-full flex flex-col items-center justify-center text-slate-500 text-xs">
            <span>Configura las coordenadas y pulsa "Recalcular" para trazar el perfil.</span>
          </div>
        )}
      </div>
    </div>
  );
};
