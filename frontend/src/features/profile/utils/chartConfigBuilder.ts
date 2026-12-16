import type * as Plotly from 'plotly.js';
import { ProfilePoint, ManualObstacle, TerrainExtensionPoint, SiteConfig } from '../../../types';

/** Desplazamiento en píxeles (respecto a la punta de la antena) de una etiqueta de sitio arrastrable. */
export interface SiteLabelOffset {
  ax?: number;
  ay?: number;
}

export interface SiteLabelOffsets {
  a: SiteLabelOffset | null;
  b: SiteLabelOffset | null;
}

/** Datos de los sitios extremos para el marcador con tooltip (hover) en la punta de cada antena. */
export interface SiteMarkerInfo {
  aLabel: string;
  bLabel: string;
  aHeightM: number;
  bHeightM: number;
}

export interface BuildPlotDataParams {
  points: ProfilePoint[];
  distanceKm: number;
  factorK?: number;
  obstacles?: ManualObstacle[];
  backwardPoints: TerrainExtensionPoint[];
  forwardPoints: TerrainExtensionPoint[];
  getTerrainElevationAtKm: (km: number) => number;
  siteMarkers?: SiteMarkerInfo;
  showSiteLabels?: boolean;
  focusFresnel?: boolean;
}

export interface BuildPlotDataResult {
  plotData: Plotly.Data[];
  ymin: number;
  ymax: number;
}

export function buildProfilePlotData({
  points,
  distanceKm,
  factorK,
  obstacles,
  backwardPoints,
  forwardPoints,
  getTerrainElevationAtKm,
  siteMarkers,
  showSiteLabels,
  focusFresnel = false,
}: BuildPlotDataParams): BuildPlotDataResult {
  if (!points || points.length === 0) {
    return { plotData: [], ymin: 0, ymax: 100 };
  }

  const totalDist = Math.max(
    distanceKm || (points.length > 1 ? points[points.length - 1].distancia_km : 1),
    0.001
  );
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

  // Línea de vista recta geométrica
  const yLos = points.map((p) => p.cota_los_m);
  const yLosStart = yLos[0];
  const yLosEnd = yLos[yLos.length - 1];
  const getLosAtKm = (km: number): number => {
    if (totalDist <= 0) return yLosStart;
    return yLosStart + (km / totalDist) * (yLosEnd - yLosStart);
  };
  const toPlotY = (absY: number, km: number): number =>
    focusFresnel ? absY - getLosAtKm(km) : absY;

  // Cota de copa de árboles / vegetación sobre el terreno abombado (VERDE)
  const yCanopy = points.map((p, i) => yTerrain[i] + (p.altura_arbol_m || 0));

  // Concatenación de arreglos para el terreno continuo extendido periféricamente
  const allTerrainX = [
    ...backwardPoints.map((p) => p.distancia_km),
    ...xDist,
    ...forwardPoints.map((p) => p.distancia_km),
  ];
  const allTerrainY = [
    ...backwardPoints.map((p) => p.y_curved_m),
    ...yTerrain,
    ...forwardPoints.map((p) => p.y_curved_m),
  ];

  // Paso medio entre muestras para dar espesor visual realista
  const avgStepKm =
    points.length > 1
      ? (points[points.length - 1].distancia_km - points[0].distancia_km) / (points.length - 1)
      : 0.05;
  const halfStepKm = Math.min(Math.max(0.0005, avgStepKm * 0.45), Math.max(0.001, totalDist * 0.03));

  // Envolventes del 60% y 100% de la 1.ª Zona de Fresnel (F1 = F60 / 0.60)
  const yFresnel60Upper = points.map((p) => p.fresnel_superior_m ?? p.cota_los_m);
  const yFresnel60Lower = points.map((p) => p.fresnel_inferior_m ?? p.cota_los_m);
  const yFresnel100Upper = points.map((p, i) => {
    const los = yLos[i];
    const f60 = Math.max(0, yFresnel60Upper[i] - los);
    return los + f60 / 0.6;
  });
  const yFresnel100Lower = points.map((p, i) => {
    const los = yLos[i];
    const f60 = Math.max(0, los - yFresnel60Lower[i]);
    return los - f60 / 0.6;
  });

  // Coordenadas Y proyectadas (cota absoluta o despeje relativo a LOS = 0 m)
  const plotTerrain = yTerrain.map((y, i) => (focusFresnel ? y - yLos[i] : y));
  const plotTerrainWorst = yTerrainWorst.map((y, i) => (focusFresnel ? y - yLos[i] : y));
  const plotLos = yLos.map((y, i) => (focusFresnel ? 0 : y));
  const plotCanopy = yCanopy.map((y, i) => (focusFresnel ? y - yLos[i] : y));
  const plotAllTerrainY = allTerrainY.map((y, i) => toPlotY(y, allTerrainX[i]));
  const plotFresnel60Upper = yFresnel60Upper.map((y, i) => (focusFresnel ? y - yLos[i] : y));
  const plotFresnel60Lower = yFresnel60Lower.map((y, i) => (focusFresnel ? y - yLos[i] : y));
  const plotFresnel100Upper = yFresnel100Upper.map((y, i) => (focusFresnel ? y - yLos[i] : y));
  const plotFresnel100Lower = yFresnel100Lower.map((y, i) => (focusFresnel ? y - yLos[i] : y));

  // Escala Y estricta sobre el trayecto útil [0, totalDist] (sin deformar por terreno periférico)
  const minElev = Math.min(...yTerrain);
  const maxElev = Math.max(...yTerrain);
  const maxFresnel = Math.max(...yFresnel100Upper);
  const maxObstruction = Math.max(
    ...points.map(
      (p, i) =>
        p.cota_obstruccion_m ??
        yTerrain[i] + Math.max(p.altura_arbol_m || 0, p.altura_edificio_m || 0)
    )
  );
  const fullYmin = Math.floor(minElev - 15);
  const fullYmax = Math.ceil(Math.max(maxFresnel, maxObstruction, maxElev) + 18);

  let computedYmin = fullYmin;
  let computedYmax = fullYmax;

  if (focusFresnel) {
    // Modo Enfocar Fresnel (LOS nivelado en 0 m): escala proporcional al radio F1 para que
    // la zona de Fresnel sea siempre legible incluso en enlaces muy cortos o con gran pendiente.
    const maxF1Radius = Math.max(
      ...points.map((_, i) => Math.max(0, yFresnel100Upper[i] - yLos[i])),
      1
    );
    const maxRelObstruction = Math.max(
      ...points.map(
        (p, i) =>
          (p.cota_obstruccion_m ??
            yTerrain[i] + Math.max(p.altura_arbol_m || 0, p.altura_edificio_m || 0)) - yLos[i]
      )
    );
    const padUpper = Math.max(2, maxF1Radius * 0.45);
    const padLower = Math.max(4, maxF1Radius * 1.2);
    const obstructionTop = Math.min(
      Math.max(maxRelObstruction + padUpper * 0.5, 0),
      maxF1Radius * 2.5
    );
    computedYmax = Number(Math.max(maxF1Radius + padUpper, obstructionTop).toFixed(1));
    computedYmin = Number((-(maxF1Radius + padLower)).toFixed(1));
  }

  const traces: Plotly.Data[] = [];

  // 1. TERRENO EN MARRÓN (DEM)
  if (focusFresnel) {
    // En modo relativo a LOS (y <= 0), rellenar hacia un piso inferior en lugar de 'tozeroy'
    // para evitar que el relleno marrón suba hacia LOS = 0 m tapando la zona de Fresnel.
    const terrainFloorY = Math.min(computedYmin, ...plotAllTerrainY) - 100;
    traces.push({
      x: allTerrainX,
      y: allTerrainX.map(() => terrainFloorY),
      type: 'scatter',
      mode: 'lines',
      name: 'Base terreno',
      showlegend: false,
      line: { color: 'rgba(0,0,0,0)', width: 0 },
      hoverinfo: 'skip',
    });
  }

  traces.push({
    x: allTerrainX,
    y: plotAllTerrainY,
    type: 'scatter',
    mode: 'lines',
    name: 'Terreno',
    line: { color: '#7a4b21', width: 2 },
    fill: focusFresnel ? 'tonexty' : 'tozeroy',
    fillcolor: 'rgba(122, 75, 33, 0.72)',
    hovertemplate: focusFresnel
      ? 'Distancia: %{x:.3f} km<br>Terreno vs LOS: %{y:+.1f} m<extra></extra>'
      : 'Distancia: %{x:.3f} km<br>Terreno: %{y:.1f} m<extra></extra>',
  });

  // 2. ARBORIZACIÓN EN PARCHES CONTIGUOS (VERDE)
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
    let ysTop = plotCanopy.slice(seg.start, seg.end);
    let ysGround = plotTerrain.slice(seg.start, seg.end);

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
      hovertemplate: focusFresnel
        ? '🌳 Árbol<br>Distancia: %{x:.3f} km<br>Copa vs LOS: %{y:+.1f} m<extra></extra>'
        : '🌳 Árbol<br>Distancia: %{x:.3f} km<br>Cota copa: %{y:.1f} m<extra></extra>',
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
    const roofPoints: Array<{ x: number; y: number; text: string }> = [];
    const groundPoints: Array<{ x: number; y: number }> = [];

    for (let i = seg.start; i < seg.end; i++) {
      const pt = points[i];
      const xCenter = pt.distancia_km;
      const xL =
        i === seg.start
          ? Math.max(0, xCenter - halfStepKm)
          : (points[i - 1].distancia_km + xCenter) / 2;
      const xR =
        i === seg.end - 1
          ? Math.min(totalDist, xCenter + halfStepKm)
          : (xCenter + points[i + 1].distancia_km) / 2;
      const groundAbs = yTerrain[i];
      const roofAbs = groundAbs + (pt.altura_edificio_m || 0);
      const ground = plotTerrain[i];
      const roof = focusFresnel ? roofAbs - yLos[i] : roofAbs;
      const labelTipo = pt.tipo_estructura
        ? pt.tipo_estructura.replace(/_/g, ' ').toUpperCase()
        : 'EDIFICACIÓN 2.5D';

      const hText = focusFresnel
        ? `🏢 ${labelTipo}<br>Distancia: ${xCenter.toFixed(3)} km<br>Altura estructura: ${(pt.altura_edificio_m || 0).toFixed(1)} m<br>Techo vs LOS: ${roof >= 0 ? '+' : ''}${roof.toFixed(1)} m<br>Cota techo: ${roofAbs.toFixed(1)} m`
        : `🏢 ${labelTipo}<br>Distancia: ${xCenter.toFixed(3)} km<br>Altura estructura: ${(pt.altura_edificio_m || 0).toFixed(1)} m<br>Cota techo: ${roofAbs.toFixed(1)} m`;

      roofPoints.push({ x: xL, y: roof, text: hText });
      roofPoints.push({ x: xR, y: roof, text: hText });

      groundPoints.push({ x: xL, y: ground });
      groundPoints.push({ x: xR, y: ground });
    }

    const reversedGround = [...groundPoints].reverse();
    const polyX = [...roofPoints.map((p) => p.x), ...reversedGround.map((p) => p.x)];
    const polyY = [...roofPoints.map((p) => p.y), ...reversedGround.map((p) => p.y)];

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
      x: roofPoints.map((p) => p.x),
      y: roofPoints.map((p) => p.y),
      type: 'scatter',
      mode: 'lines',
      name: 'Techo estructura',
      showlegend: false,
      line: { color: '#fca5a5', width: 2 },
      text: roofPoints.map((p) => p.text),
      hovertemplate: '%{text}<extra></extra>',
    });
  });

  // 3A. ENVOLVENTE EXTERIOR 100% DE LA 1.ª ZONA DE FRESNEL (CIAN / AZUL SUAVE)
  const xFresnel = [...xDist, ...xDist.slice().reverse()];
  const yFresnel100 = [...plotFresnel100Upper, ...plotFresnel100Lower.slice().reverse()];

  traces.push({
    x: xFresnel,
    y: yFresnel100,
    type: 'scatter',
    mode: 'lines',
    name: 'Fresnel 100% (F1)',
    line: { color: 'rgba(56, 189, 248, 0.72)', width: 1.2, dash: 'dash' },
    fill: 'toself',
    fillcolor: 'rgba(56, 189, 248, 0.11)',
    hoverinfo: 'skip',
  });

  // 3B. ENVOLVENTE ELIPSOIDAL DEL 60% DE FRESNEL (AZUL CONTRASTADO)
  const yFresnel60 = [...plotFresnel60Upper, ...plotFresnel60Lower.slice().reverse()];

  traces.push({
    x: xFresnel,
    y: yFresnel60,
    type: 'scatter',
    mode: 'lines',
    name: 'Fresnel 60%',
    line: { color: 'rgba(37, 99, 235, 0.90)', width: 1.4 },
    fill: 'toself',
    fillcolor: 'rgba(37, 99, 235, 0.24)',
    hoverinfo: 'skip',
  });

  // 4. LÍNEA PEOR CASO K (K CRÍTICO = 2/3 SOBRE EL TERRENO)
  traces.push({
    x: xDist,
    y: plotTerrainWorst,
    type: 'scatter',
    mode: 'lines',
    name: 'Peor caso K (2/3)',
    line: { color: '#777777', width: 1.5, dash: 'dot' },
    hovertemplate: focusFresnel
      ? 'Peor caso K (2/3) vs LOS: %{y:+.1f} m<extra></extra>'
      : 'Peor caso K (2/3): %{y:.1f} m<extra></extra>',
  });

  // 5. LÍNEA DE VISTA DIRECTA (LOS EN ROJO #e31a1c, trazo fino para no tapar Fresnel)
  traces.push({
    x: xDist,
    y: plotLos,
    type: 'scatter',
    mode: 'lines',
    name: 'LOS',
    line: { color: '#e31a1c', width: 1.6 },
    hovertemplate: focusFresnel
      ? 'LOS (referencia): 0.0 m<extra></extra>'
      : 'LOS: %{y:.1f} m<extra></extra>',
  });

  // 6. OBSTÁCULOS MANUALES (MARCADORES DIAMANTE AMARILLOS)
  const activeObstacles = (obstacles || []).filter((o) => o.activo);
  if (activeObstacles.length > 0) {
    traces.push({
      x: activeObstacles.map((o) => o.distancia_km),
      y: activeObstacles.map((o) =>
        toPlotY(getTerrainElevationAtKm(o.distancia_km) + o.altura_m, o.distancia_km)
      ),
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
      hovertemplate: focusFresnel
        ? '%{text}<br>Distancia: %{x:.3f} km<br>Vs LOS: %{y:+.1f} m<extra></extra>'
        : '%{text}<br>Distancia: %{x:.3f} km<br>Cota: %{y:.1f} m<extra></extra>',
    });
  }

  // 7. PUNTOS DE ADVERTENCIA DE FRESNEL E INVASIÓN DIRECTA
  const indexedPoints = points.map((p, idx) => ({ p, idx }));
  const warningPoints = indexedPoints.filter(
    ({ p }) =>
      (typeof p.status === 'string' && p.status.includes('Fresnel')) ||
      p.status === 'FRESNEL_WARNING'
  );
  const obstructedPoints = indexedPoints.filter(
    ({ p }) =>
      (typeof p.status === 'string' && p.status.includes('Obstru')) ||
      p.status === 'OBSTRUCTED'
  );

  if (warningPoints.length > 0) {
    traces.push({
      x: warningPoints.map(({ p }) => p.distancia_km),
      y: warningPoints.map(({ p, idx }) => {
        const absY = p.cota_obstruccion_m ?? yTerrain[idx] + (p.altura_arbol_m || 0);
        return focusFresnel ? absY - yLos[idx] : absY;
      }),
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
      x: obstructedPoints.map(({ p }) => p.distancia_km),
      y: obstructedPoints.map(({ p, idx }) => {
        const absY = p.cota_obstruccion_m ?? yTerrain[idx] + (p.altura_arbol_m || 0);
        return focusFresnel ? absY - yLos[idx] : absY;
      }),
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

  // 8. SITIOS A / B: BOTÓN EN LEYENDA (NOMBRES DE SITIOS) Y TOOLTIP INTERACTIVO
  if (siteMarkers) {
    const first = points[0];
    const last = points[points.length - 1];
    traces.push({
      x: [0, totalDist],
      y: focusFresnel ? [0, 0] : [first.cota_los_m, last.cota_los_m],
      type: 'scatter',
      mode: 'markers',
      name: 'Nombres de sitios',
      showlegend: true,
      visible: showSiteLabels ? true : 'legendonly',
      marker: {
        color: ['#0284c7', '#dc2626'],
        size: 9,
        symbol: 'circle',
        line: { color: '#ffffff', width: 1.5 },
      },
      customdata: [
        [siteMarkers.aLabel, siteMarkers.aHeightM, first.elevacion_terreno_m, first.cota_los_m],
        [siteMarkers.bLabel, siteMarkers.bHeightM, last.elevacion_terreno_m, last.cota_los_m],
      ] as any,
      hoverlabel: {
        bgcolor: ['#0369a1', '#b91c1c'] as any,
        bordercolor: '#ffffff',
        font: { color: '#ffffff', size: 12 },
      },
      hovertemplate:
        '<b>%{customdata[0]}</b><br>' +
        'Altura antena: %{customdata[1]:.1f} m<br>' +
        'Cota terreno: %{customdata[2]:.1f} m<br>' +
        'Cota antena: %{customdata[3]:.1f} m<extra></extra>',
    });
  }

  return { plotData: traces, ymin: computedYmin, ymax: computedYmax };
}

export interface BuildProfileLayoutParams {
  points: ProfilePoint[];
  siteA: SiteConfig;
  siteB: SiteConfig;
  siteALabel: string;
  siteBLabel: string;
  distanceKm: number;
  ymin: number;
  ymax: number;
  isDark: boolean;
  isPmp: boolean;
  xRange: [number, number] | null;
  yRange?: [number, number] | null;
  showSiteLabels: boolean;
  labelOffsets: SiteLabelOffsets;
  dragmode?: 'pan' | 'zoom';
  focusFresnel?: boolean;
}

/**
 * Desplazamiento por defecto (px) de la etiqueta respecto a la punta de la antena.
 * Se ubica por encima de la antena y hacia el interior del enlace; si la antena está
 * muy cerca del borde superior del gráfico, la etiqueta se ubica por debajo.
 */
export function getDefaultSiteLabelOffset(
  side: 'a' | 'b',
  antennaY: number,
  ymin: number,
  ymax: number
): Required<SiteLabelOffset> {
  const span = Math.max(ymax - ymin, 1);
  const frac = (antennaY - ymin) / span;
  const ay = frac > 0.8 ? 60 : -60;
  const ax = side === 'a' ? 55 : -55;
  return { ax, ay };
}

export function buildProfileLayout({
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
  yRange,
  showSiteLabels,
  labelOffsets,
  dragmode,
  focusFresnel = false,
}: BuildProfileLayoutParams): Partial<Plotly.Layout> {
  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];
  const yA = focusFresnel ? 0 : (firstPoint?.cota_los_m ?? ymin + 15);
  const yB = focusFresnel ? 0 : (lastPoint?.cota_los_m ?? ymin + 15);
  const towerABase = focusFresnel
    ? (firstPoint ? firstPoint.elevacion_terreno_m - firstPoint.cota_los_m : ymin)
    : (firstPoint?.elevacion_terreno_m ?? ymin);
  const towerBBase = focusFresnel
    ? (lastPoint ? lastPoint.elevacion_terreno_m - lastPoint.cota_los_m : ymin)
    : (lastPoint?.elevacion_terreno_m ?? ymin);
  const defA = getDefaultSiteLabelOffset('a', yA, ymin, ymax);
  const defB = getDefaultSiteLabelOffset('b', yB, ymin, ymax);
  const labelBg = isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.92)';
  const labelFont = { size: 11, color: isDark ? '#ffffff' : '#0f172a' };

  // Etiquetas de sitio con flecha hacia la punta de la antena. La caja de texto es
  // arrastrable (config.edits.annotationTail) y su posición se conserva en el estado.
  const siteAnnotations: Partial<Plotly.Annotation>[] = showSiteLabels
    ? [
        {
          x: 0,
          y: yA,
          xref: 'x',
          yref: 'y',
          text: `<b>${siteALabel}</b><br>${siteA.height_m.toFixed(1)} m`,
          showarrow: true,
          arrowhead: 0,
          arrowwidth: 1.2,
          arrowcolor: '#0284c7',
          ax: labelOffsets.a?.ax ?? defA.ax,
          ay: labelOffsets.a?.ay ?? defA.ay,
          font: labelFont,
          bgcolor: labelBg,
          bordercolor: '#0284c7',
          borderwidth: 1,
          borderpad: 3,
        },
        {
          x: distanceKm,
          y: yB,
          xref: 'x',
          yref: 'y',
          text: `<b>${siteBLabel}</b><br>${siteB.height_m.toFixed(1)} m`,
          showarrow: true,
          arrowhead: 0,
          arrowwidth: 1.2,
          arrowcolor: '#dc2626',
          ax: labelOffsets.b?.ax ?? defB.ax,
          ay: labelOffsets.b?.ay ?? defB.ay,
          font: labelFont,
          bgcolor: labelBg,
          bordercolor: '#dc2626',
          borderwidth: 1,
          borderpad: 3,
        },
      ]
    : [];

  return {
    autosize: true,
    dragmode: dragmode ?? 'pan',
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
      title: {
        text: isPmp ? 'Distancia desde AP (km)' : 'Distancia desde A (km)',
        font: { size: 12, color: isDark ? '#cbd5e1' : '#475569' },
      },
      range: xRange ?? [
        0,
        Math.max(
          distanceKm || (points.length > 1 ? points[points.length - 1].distancia_km : 0.001),
          0.001
        ),
      ],
      autorange: false,
      gridcolor: isDark ? 'rgba(255, 255, 255, 0.12)' : '#e2e8f0',
      zeroline: false,
      showline: true,
      linecolor: isDark ? '#334155' : '#cbd5e1',
      tickfont: { size: 11, color: isDark ? '#94a3b8' : '#64748b' },
    },
    yaxis: {
      title: {
        text: focusFresnel ? 'Despeje relativo a LOS (m)' : 'Elevación / cota (m)',
        font: { size: 12, color: isDark ? '#cbd5e1' : '#475569' },
      },
      range: yRange ?? [ymin, ymax],
      autorange: false,
      gridcolor: isDark ? 'rgba(255, 255, 255, 0.12)' : '#e2e8f0',
      zeroline: focusFresnel,
      zerolinecolor: isDark ? 'rgba(239, 68, 68, 0.35)' : 'rgba(220, 38, 38, 0.3)',
      showline: true,
      linecolor: isDark ? '#334155' : '#cbd5e1',
      tickfont: { size: 11, color: isDark ? '#94a3b8' : '#64748b' },
    },
    annotations: siteAnnotations,
    shapes: [
      {
        type: 'line',
        x0: 0,
        y0: towerABase,
        x1: 0,
        y1: yA,
        line: { color: '#0284c7', width: 3 },
      },
      {
        type: 'line',
        x0: distanceKm,
        y0: towerBBase,
        x1: distanceKm,
        y1: yB,
        line: { color: '#dc2626', width: 3 },
      },
    ],
  };
}

export const PROFILE_PLOTLY_CONFIG: Partial<Plotly.Config> = {
  responsive: true,
  displayModeBar: true,
  displaylogo: false,
  modeBarButtonsToRemove: ['lasso2d', 'select2d'],
  // Permite arrastrar la caja de texto de las etiquetas de sitio (la flecha sigue anclada a la antena)
  edits: { annotationTail: true },
};

export interface BuildProfileChartConfigParams {
  points: ProfilePoint[];
  distanceKm: number;
  factorK?: number;
  obstacles?: ManualObstacle[];
  backwardPoints: TerrainExtensionPoint[];
  forwardPoints: TerrainExtensionPoint[];
  getTerrainElevationAtKm: (km: number) => number;
  siteA: SiteConfig;
  siteB: SiteConfig;
  siteALabel: string;
  siteBLabel: string;
  isDark: boolean;
  isPmp: boolean;
  xRange: [number, number] | null;
  yRange?: [number, number] | null;
  showSiteLabels: boolean;
  labelOffsets: SiteLabelOffsets;
  dragmode?: 'pan' | 'zoom';
  focusFresnel?: boolean;
}

export interface ProfileChartConfigResult {
  data: Plotly.Data[];
  layout: Partial<Plotly.Layout>;
  config: Partial<Plotly.Config>;
  ymin: number;
  ymax: number;
}

/**
 * Constructor puro de configuración integral de Plotly (trazas, layout, ejes y config).
 */
export function buildProfileChartConfig(
  params: BuildProfileChartConfigParams
): ProfileChartConfigResult {
  const { plotData, ymin, ymax } = buildProfilePlotData({
    points: params.points,
    distanceKm: params.distanceKm,
    factorK: params.factorK,
    obstacles: params.obstacles,
    backwardPoints: params.backwardPoints,
    forwardPoints: params.forwardPoints,
    getTerrainElevationAtKm: params.getTerrainElevationAtKm,
    siteMarkers: {
      aLabel: params.siteALabel,
      bLabel: params.siteBLabel,
      aHeightM: params.siteA.height_m,
      bHeightM: params.siteB.height_m,
    },
    showSiteLabels: params.showSiteLabels,
    focusFresnel: params.focusFresnel,
  });

  const layout = buildProfileLayout({
    points: params.points,
    siteA: params.siteA,
    siteB: params.siteB,
    siteALabel: params.siteALabel,
    siteBLabel: params.siteBLabel,
    distanceKm: params.distanceKm,
    ymin,
    ymax,
    isDark: params.isDark,
    isPmp: params.isPmp,
    xRange: params.xRange,
    yRange: params.yRange,
    showSiteLabels: params.showSiteLabels,
    labelOffsets: params.labelOffsets,
    dragmode: params.dragmode,
    focusFresnel: params.focusFresnel,
  });

  return {
    data: plotData,
    layout,
    config: PROFILE_PLOTLY_CONFIG,
    ymin,
    ymax,
  };
}
