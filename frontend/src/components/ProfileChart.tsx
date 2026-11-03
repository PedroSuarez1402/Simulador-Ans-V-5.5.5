import React, { useMemo } from 'react';
import createPlotlyComponent from 'react-plotly.js/factory';
import Plotly from 'plotly.js-dist-min';
import { useLinkStore } from '../store/useLinkStore';
import { useThemeStore } from '../store/useThemeStore';
import { Activity, AlertTriangle, CheckCircle, ChevronLeft, ChevronRight, ShieldAlert } from 'lucide-react';

const Plot = createPlotlyComponent(Plotly);

interface ProfileChartProps {
  onPointClick?: (pointIndex: number, km: number, elevation: number) => void;
}

export const ProfileChart: React.FC<ProfileChartProps> = ({ onPointClick }) => {
  const theme = useThemeStore((s) => s.theme);
  const isDark = theme === 'dark';

  const {
    topologyMode,
    profile,
    siteA,
    siteB,
    sites,
    activeHopIndex,
    setActiveHopIndex,
    pmpCpes,
    activeCpeId,
    setActiveCpeId,
    loadingProfile,
    loadingPmp,
    profileError,
    pmpError,
    obstacles,
    factorK,
    setSelectedSampleIndex,
  } = useLinkStore();

  const isPmp = topologyMode === 'PMP';
  const activeCpeIndex = Math.max(
    0,
    pmpCpes.findIndex((c) => c.id === activeCpeId)
  );

  const points = profile?.puntos || [];
  const distanceKm = profile?.distancia_total_km || 0;
  const siteALabel =
    (siteA.name || '').trim() ||
    (isPmp ? 'Estación Base (AP)' : sites.length > 2 ? `Sitio ${activeHopIndex + 1}` : 'Nodo A');
  const siteBLabel =
    (siteB.name || '').trim() ||
    (isPmp
      ? `CPE ${String.fromCharCode(66 + activeCpeIndex)}`
      : sites.length > 2
      ? `Sitio ${activeHopIndex + 2}`
      : 'Nodo B');

  const isBusy = loadingProfile || (isPmp && loadingPmp);
  const effectiveError = profileError || (isPmp ? pmpError : null);

  // Estadísticas del despeje
  const stats = useMemo(() => {
    if (!points || points.length === 0) return null;

    let minClearance = Infinity;
    let criticalKm = 0;
    let obstructedCount = 0;
    let warningCount = 0;
    let buildingCount = 0;
    let treeCount = 0;

    points.forEach((p) => {
      const clearance = p.margen_despeje_m ?? 0;
      if (clearance < minClearance) {
        minClearance = clearance;
        criticalKm = p.distancia_km;
      }
      if ((p.altura_edificio_m || 0) > 0.5) buildingCount++;
      if ((p.altura_arbol_m || 0) > 0.5) treeCount++;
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
      buildingCount,
      treeCount,
      isClear,
    };
  }, [points]);

  // Interpolación de elevación de terreno (con abombamiento) para cualquier distancia km dada
  const getTerrainElevationAtKm = useMemo(() => {
    return (km: number): number => {
      if (!points || points.length === 0) return 0;
      const totalDist = Math.max(distanceKm || (points.length > 1 ? points[points.length - 1].distancia_km : 1), 0.001);
      const earthRadiusKm = 6371.0;
      const kEff = Math.max(factorK ?? 1.333, 0.1);
      const bulge = ((km * Math.max(totalDist - km, 0)) / (2.0 * earthRadiusKm * kEff)) * 1000.0;

      if (km <= points[0].distancia_km) return points[0].elevacion_terreno_m + bulge;
      if (km >= points[points.length - 1].distancia_km) return points[points.length - 1].elevacion_terreno_m + bulge;

      for (let i = 0; i < points.length - 1; i++) {
        const p1 = points[i];
        const p2 = points[i + 1];
        if (km >= p1.distancia_km && km <= p2.distancia_km) {
          const ratio = (km - p1.distancia_km) / (p2.distancia_km - p1.distancia_km || 1);
          return p1.elevacion_terreno_m + ratio * (p2.elevacion_terreno_m - p1.elevacion_terreno_m) + bulge;
        }
      }
      return points[0].elevacion_terreno_m + bulge;
    };
  }, [points, distanceKm, factorK]);

  // Construcción de curvas del perfil con alta fidelidad (estilo ANSLINKS / LinkPlanner)
  const { plotData, ymin, ymax } = useMemo(() => {
    if (!points || points.length === 0) {
      return { plotData: [], ymin: 0, ymax: 100 };
    }

    const totalDist = Math.max(distanceKm || (points.length > 1 ? points[points.length - 1].distancia_km : 1), 0.001);
    const earthRadiusKm = 6371.0;
    const kEff = Math.max(factorK ?? 1.333, 0.1);
    const kWorst = Math.min(kEff, 0.667);

    const xDist = points.map((p) => p.distancia_km);

    // Abombamiento terrestre WGS-84 / ITU-R P.530-17 aplicado sobre el terreno y obstáculos
    const bulges = points.map((p) => {
      const d = p.distancia_km;
      const d2 = Math.max(totalDist - d, 0);
      return ((d * d2) / (2.0 * earthRadiusKm * kEff)) * 1000.0;
    });

    const bulgesWorst = points.map((p) => {
      const d = p.distancia_km;
      const d2 = Math.max(totalDist - d, 0);
      return ((d * d2) / (2.0 * earthRadiusKm * kWorst)) * 1000.0;
    });

    // Terreno abombado (DEM + h_bulge) y peor caso K (K crítico = 2/3)
    const yTerrain = points.map((p, i) => p.elevacion_terreno_m + bulges[i]);
    const yTerrainWorst = points.map((p, i) => p.elevacion_terreno_m + bulgesWorst[i]);

    // Línea de vista recta geométrica (haz electromagnético recto idéntico a LinkPlanner)
    const yLos = points.map((p) => p.cota_los_m);

    // Cota de copa de árboles / vegetación sobre el terreno abombado (VERDE)
    const yCanopy = points.map((p, i) => yTerrain[i] + (p.altura_arbol_m || 0));

    // Paso medio entre muestras para dar espesor visual realista a edificaciones o árboles aislados
    const avgStepKm =
      points.length > 1
        ? (points[points.length - 1].distancia_km - points[0].distancia_km) / (points.length - 1)
        : 0.05;
    const halfStepKm = Math.max(0.008, avgStepKm * 0.45);

    // Cálculo dinámico de escala Y (idéntico al legacy Streamlit y LinkPlanner)
    const minElev = Math.min(...yTerrain);
    const maxFresnel = Math.max(...points.map((p) => p.fresnel_superior_m || p.cota_los_m));
    const maxObstruction = Math.max(
      ...points.map(
        (p) =>
          p.cota_obstruccion_m ??
          p.elevacion_terreno_m + Math.max(p.altura_arbol_m || 0, p.altura_edificio_m || 0)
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

    // 2. ARBORIZACIÓN EN PARCHES CONTIGUOS (VERDE - POLÍGONOS toself)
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
      let xs = xDist.slice(seg.start, seg.end);
      let ysTop = yCanopy.slice(seg.start, seg.end);
      let ysGround = yTerrain.slice(seg.start, seg.end);

      if (xs.length === 1) {
        const x0 = xs[0];
        xs = [Math.max(0, x0 - halfStepKm), x0 + halfStepKm];
        ysTop = [ysTop[0], ysTop[0]];
        ysGround = [ysGround[0], ysGround[0]];
      }

      const polyX = [...xs, ...xs.slice().reverse()];
      const polyY = [...ysTop, ...ysGround.slice().reverse()];

      traces.push({
        x: polyX,
        y: polyY,
        type: 'scatter',
        mode: 'lines',
        name: 'Arborización (Verde)',
        showlegend: sIdx === 0,
        line: { color: '#38c83a', width: 1 },
        fill: 'toself',
        fillcolor: 'rgba(65, 205, 60, 0.78)',
        hoverinfo: 'skip',
      });

      traces.push({
        x: xs,
        y: ysTop,
        type: 'scatter',
        mode: 'lines',
        name: 'Copa árbol',
        showlegend: false,
        line: { color: '#25a62a', width: 1.2 },
        hovertemplate: '🌳 Árbol<br>Distancia: %{x:.3f} km<br>Cota copa: %{y:.1f} m<extra></extra>',
      });
    });

    // 2B. EDIFICACIONES Y ESTRUCTURAS EN ROJO (Google Open Buildings 2.5D + OSM)
    const bldgSegments: Array<{ start: number; end: number }> = [];
    let inBldg = false;
    let bldgStart = 0;

    points.forEach((p, idx) => {
      const hasBldg = (p.altura_edificio_m || 0) > 0.5;
      if (hasBldg && !inBldg) {
        inBldg = true;
        bldgStart = idx;
      } else if (!hasBldg && inBldg) {
        inBldg = false;
        bldgSegments.push({ start: bldgStart, end: idx });
      }
    });
    if (inBldg) {
      bldgSegments.push({ start: bldgStart, end: points.length });
    }

    bldgSegments.forEach((seg, bIdx) => {
      const polyXLeftToRight: number[] = [];
      const polyYTop: number[] = [];
      const polyXRightToLeft: number[] = [];
      const polyYBottom: number[] = [];
      const hoverTexts: string[] = [];

      for (let i = seg.start; i < seg.end; i++) {
        const pt = points[i];
        const xCenter = pt.distancia_km;
        const xL = i === seg.start ? Math.max(0, xCenter - halfStepKm) : (points[i - 1].distancia_km + xCenter) / 2;
        const xR =
          i === seg.end - 1
            ? xCenter + halfStepKm
            : (xCenter + points[i + 1].distancia_km) / 2;
        const ground = yTerrain[i];
        const roof = ground + (pt.altura_edificio_m || 0);
        const labelTipo = pt.tipo_estructura
          ? pt.tipo_estructura.replace(/_/g, ' ').toUpperCase()
          : 'EDIFICACIÓN 2.5D';

        polyXLeftToRight.push(xL, xR);
        polyYTop.push(roof, roof);

        polyXRightToLeft.unshift(xL, xR);
        polyYBottom.unshift(ground, ground);

        const hText = `🏢 ${labelTipo}<br>Distancia: ${xCenter.toFixed(3)} km<br>Altura estructura: ${(pt.altura_edificio_m || 0).toFixed(1)} m<br>Cota techo: ${roof.toFixed(1)} m`;
        hoverTexts.push(hText, hText);
      }

      const polyX = [...polyXLeftToRight, ...polyXRightToLeft];
      const polyY = [...polyYTop, ...polyYBottom];

      traces.push({
        x: polyX,
        y: polyY,
        type: 'scatter',
        mode: 'lines',
        name: 'Edificaciones (Rojo)',
        showlegend: bIdx === 0,
        line: { color: '#dc2626', width: 1.5 },
        fill: 'toself',
        fillcolor: 'rgba(220, 38, 38, 0.85)',
        hoverinfo: 'skip',
      });

      traces.push({
        x: polyXLeftToRight,
        y: polyYTop,
        type: 'scatter',
        mode: 'lines',
        name: 'Techo estructura',
        showlegend: false,
        line: { color: '#fca5a5', width: 2 },
        text: hoverTexts,
        hovertemplate: '%{text}<extra></extra>',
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

    // 4. LÍNEA PEOR CASO K (K CRÍTICO = 2/3 SOBRE EL TERRENO)
    traces.push({
      x: xDist,
      y: yTerrainWorst,
      type: 'scatter',
      mode: 'lines',
      name: 'Peor caso K (2/3)',
      line: { color: '#777777', width: 1.5, dash: 'dot' },
      hovertemplate: 'Peor caso K (2/3): %{y:.1f} m<extra></extra>',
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
        y: warningPoints.map((p) => p.cota_obstruccion_m ?? (yTerrain[p.sample_index] + (p.altura_arbol_m || 0))),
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
        y: obstructedPoints.map((p) => p.cota_obstruccion_m ?? (yTerrain[p.sample_index] + (p.altura_arbol_m || 0))),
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
      paper_bgcolor: isDark ? '#0f172a' : '#ffffff',
      plot_bgcolor: isDark ? '#0b0f14' : '#f8fafc',
      font: {
        family: 'Inter, system-ui, sans-serif',
        color: isDark ? '#e8edf2' : '#1e293b',
        size: 11,
      },
      showlegend: true,
      legend: {
        orientation: 'h',
        x: 0,
        y: 1.03,
        xanchor: 'left',
        yanchor: 'bottom',
        font: { size: 11, color: isDark ? '#cbd5e1' : '#334155' },
        bgcolor: isDark ? 'rgba(15, 23, 42, 0.9)' : 'rgba(255, 255, 255, 0.95)',
        bordercolor: isDark ? '#334155' : '#cbd5e1',
        borderwidth: 1,
      },
      hovermode: 'closest',
      xaxis: {
        title: { text: isPmp ? 'Distancia desde AP (km)' : 'Distancia desde A (km)', font: { size: 12, color: isDark ? '#cbd5e1' : '#475569' } },
        gridcolor: isDark ? 'rgba(255, 255, 255, 0.12)' : '#e2e8f0',
        zeroline: false,
        showline: true,
        linecolor: isDark ? '#334155' : '#cbd5e1',
        tickfont: { size: 11, color: isDark ? '#94a3b8' : '#64748b' },
      },
      yaxis: {
        title: { text: 'Elevación / cota (m)', font: { size: 12, color: isDark ? '#cbd5e1' : '#475569' } },
        range: [ymin, ymax],
        autorange: false,
        gridcolor: isDark ? 'rgba(255, 255, 255, 0.12)' : '#e2e8f0',
        zeroline: false,
        showline: true,
        linecolor: isDark ? '#334155' : '#cbd5e1',
        tickfont: { size: 11, color: isDark ? '#94a3b8' : '#64748b' },
      },
      annotations: [
        {
          x: 0,
          y: points[0]?.cota_los_m ?? ymin + 15,
          xref: 'x',
          yref: 'y',
          text: `<b>${siteALabel}</b><br>${siteA.height_m.toFixed(1)} m`,
          showarrow: false,
          xanchor: 'left',
          yanchor: 'bottom',
          font: { size: 11, color: isDark ? '#ffffff' : '#0f172a' },
          bgcolor: isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.92)',
          bordercolor: '#0284c7',
          borderwidth: 1,
        },
        {
          x: distanceKm,
          y: points[points.length - 1]?.cota_los_m ?? ymin + 15,
          xref: 'x',
          yref: 'y',
          text: `<b>${siteBLabel}</b><br>${siteB.height_m.toFixed(1)} m`,
          showarrow: false,
          xanchor: 'right',
          yanchor: 'bottom',
          font: { size: 11, color: isDark ? '#ffffff' : '#0f172a' },
          bgcolor: isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.92)',
          bordercolor: '#dc2626',
          borderwidth: 1,
        },
      ],
      shapes: [
        {
          type: 'line',
          x0: 0,
          y0: points[0]?.elevacion_terreno_m ?? ymin,
          x1: 0,
          y1: points[0]?.cota_los_m ?? ymin,
          line: { color: '#0284c7', width: 3 },
        },
        {
          type: 'line',
          x0: distanceKm,
          y0: points[points.length - 1]?.elevacion_terreno_m ?? ymin,
          x1: distanceKm,
          y1: points[points.length - 1]?.cota_los_m ?? ymin,
          line: { color: '#dc2626', width: 3 },
        },
      ],
    };
  }, [points, siteA.height_m, siteB.height_m, siteALabel, siteBLabel, distanceKm, ymin, ymax, isDark, isPmp]);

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
    <div className="w-full bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-4 shadow-md flex flex-col gap-3 transition-colors duration-150">
      {/* Header con indicadores de despeje y navegación de saltos / CPEs */}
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
                    {isPmp ? `Sector PMP: ${siteALabel} ➔ ${siteBLabel}` : `${siteALabel} ➔ ${siteBLabel}`}
                  </span>
                )}
              </div>
              <span className="text-[10px] text-gray-500 dark:text-slate-400 block">
                Terreno + Arborización ETH 10m (Verde) + Edificaciones Google 2.5D / OSM (Rojo) + LOS + Fresnel 60%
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
