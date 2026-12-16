import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useLinkStore } from '../../../store/useLinkStore';
import { getHopEndpoints } from '../../../store/helpers/linkStoreHelpers';
import { useThemeStore } from '../../../store/useThemeStore';
import { fetchTerrainExtension } from '../../../services/api';
import { TerrainExtensionPoint } from '../../../types';
import {
  buildProfileChartConfig,
  type SiteLabelOffsets,
} from '../utils/chartConfigBuilder';

const SHOW_SITE_LABELS_STORAGE_KEY = 'anslinks_profile_show_site_labels';
const EMPTY_LABEL_OFFSETS: SiteLabelOffsets = { a: null, b: null };

function readShowSiteLabels(): boolean {
  try {
    // Por defecto las etiquetas quedan ocultas (el nombre se ve con el tooltip del marcador)
    return localStorage.getItem(SHOW_SITE_LABELS_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function useProfileChart(onPointClick?: (pointIndex: number, km: number, elevation: number) => void) {
  const theme = useThemeStore((s) => s.theme);
  const isDark = theme === 'dark';

  const {
    topologyMode,
    profile,
    siteA,
    siteB,
    sites,
    nodes,
    hops,
    activeHopIndex,
    setActiveHopIndex,
    pmpCpes,
    activeCpeId,
    setActiveCpeId,
    loadingProfile,
    loadingPmp,
    pendingHopsProgress,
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
  const activeEndpoints = getHopEndpoints(nodes, hops, activeHopIndex);
  const siteALabel =
    (siteA.name || '').trim() ||
    (isPmp ? 'Estación Base (AP)' : `Sitio ${activeEndpoints.fromLetter}`);
  const siteBLabel =
    (siteB.name || '').trim() ||
    (isPmp
      ? `CPE ${String.fromCharCode(66 + activeCpeIndex)}`
      : `Sitio ${activeEndpoints.toLetter}`);

  const isBusy = loadingProfile || (isPmp && loadingPmp);
  const effectiveError = profileError || (isPmp ? pmpError : null);

  // Estado local para extensiones periféricas de terreno (detrás de A y más allá de B)
  const [backwardPoints, setBackwardPoints] = useState<TerrainExtensionPoint[]>([]);
  const [forwardPoints, setForwardPoints] = useState<TerrainExtensionPoint[]>([]);
  const [loadedBackwardKm, setLoadedBackwardKm] = useState<number>(0);
  const [loadedForwardKm, setLoadedForwardKm] = useState<number>(0);
  const [xRange, setXRange] = useState<[number, number] | null>(null);
  const [yRange, setYRange] = useState<[number, number] | null>(null);
  const [isFetchingExtension, setIsFetchingExtension] = useState<boolean>(false);

  // Etiquetas de nombre de los sitios A/B: visibilidad (persistente) y posición arrastrada por el usuario
  const [showSiteLabels, setShowSiteLabelsState] = useState<boolean>(readShowSiteLabels);
  const [labelOffsets, setLabelOffsets] = useState<SiteLabelOffsets>(EMPTY_LABEL_OFFSETS);

  // Herramienta activa de navegación en la gráfica: 'pan' (mover) o 'zoom' (ampliar recuadro).
  // Se inicializa en 'pan' para permitir desplazamiento intuitivo del perfil.
  const [dragmode, setDragmode] = useState<'pan' | 'zoom'>('pan');
  const [focusFresnel, setFocusFresnel] = useState<boolean>(false);

  const setShowSiteLabels = useCallback((value: boolean) => {
    setShowSiteLabelsState(value);
    try {
      localStorage.setItem(SHOW_SITE_LABELS_STORAGE_KEY, String(value));
    } catch {
      /* localStorage no disponible */
    }
  }, []);

  const resetLabelOffsets = useCallback(() => setLabelOffsets(EMPTY_LABEL_OFFSETS), []);
  const hasCustomLabelOffsets = labelOffsets.a !== null || labelOffsets.b !== null;

  const fetchingBackwardRef = useRef<boolean>(false);
  const fetchingForwardRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<any>(null);
  const loadedBackwardRef = useRef<number>(0);
  const loadedForwardRef = useRef<number>(0);

  useEffect(() => {
    loadedBackwardRef.current = loadedBackwardKm;
  }, [loadedBackwardKm]);

  useEffect(() => {
    loadedForwardRef.current = loadedForwardKm;
  }, [loadedForwardKm]);

  // Reiniciar estado de extensión cuando cambia el enlace o el salto activo
  useEffect(() => {
    setBackwardPoints([]);
    setForwardPoints([]);
    setLoadedBackwardKm(0);
    setLoadedForwardKm(0);
    loadedBackwardRef.current = 0;
    loadedForwardRef.current = 0;
    fetchingBackwardRef.current = false;
    fetchingForwardRef.current = false;
    setXRange(null);
    setYRange(null);
    setLabelOffsets(EMPTY_LABEL_OFFSETS);
  }, [profile?.distancia_total_km, profile?.azimut_ab_deg, activeHopIndex, activeCpeId]);

  // Al alternar entre vista completa (cota absoluta) y Enfocar Fresnel (relativo a LOS = 0 m),
  // limpiar el zoom manual para aterrizar exactamente en la nueva escala vertical.
  useEffect(() => {
    setXRange(null);
    setYRange(null);
  }, [focusFresnel]);

  // Pre-carga diferida de terreno periférico solo cuando no hay cola de saltos pendientes activa
  useEffect(() => {
    if (!profile || !points || points.length === 0 || isBusy || pendingHopsProgress) return;

    const totalDist = Math.max(distanceKm || points[points.length - 1].distancia_km, 0.001);
    const nodeALat = points[0].lat;
    const nodeALon = points[0].lon;
    const nodeBLat = points[points.length - 1].lat;
    const nodeBLon = points[points.length - 1].lon;
    const azAB = profile.azimut_ab_deg;
    const azBA = profile.azimut_ba_deg;
    const k = factorK ?? 1.333;

    const initialBuffer = Math.min(5.0, Math.max(2.5, totalDist * 0.25));

    if (loadedBackwardRef.current >= initialBuffer && loadedForwardRef.current >= initialBuffer) {
      return;
    }

    if (loadedBackwardRef.current < initialBuffer && !fetchingBackwardRef.current) {
      fetchingBackwardRef.current = true;
      fetchTerrainExtension({
        lat_base: nodeALat,
        lon_base: nodeALon,
        azimuth: azBA,
        start_dist_km: 0.0,
        end_dist_km: initialBuffer,
        distancia_total_enlace: totalDist,
        direction: 'backward',
        k_factor: k,
        samples: 30,
      })
        .then((resp) => {
          if (resp && resp.puntos && resp.puntos.length > 0) {
            const validPts = resp.puntos.filter((p) => p.distancia_km < -0.0005);
            setBackwardPoints((prev) => {
              const map = new Map<number, TerrainExtensionPoint>();
              for (const p of prev) map.set(Math.round(p.distancia_km * 1000), p);
              for (const p of validPts) map.set(Math.round(p.distancia_km * 1000), p);
              return Array.from(map.values()).sort((a, b) => a.distancia_km - b.distancia_km);
            });
            loadedBackwardRef.current = initialBuffer;
            setLoadedBackwardKm(initialBuffer);
          }
        })
        .catch((err) => {
          console.warn('Pre-carga de terreno backward:', err);
        })
        .finally(() => {
          fetchingBackwardRef.current = false;
        });
    }

    if (loadedForwardRef.current < initialBuffer && !fetchingForwardRef.current) {
      fetchingForwardRef.current = true;
      fetchTerrainExtension({
        lat_base: nodeBLat,
        lon_base: nodeBLon,
        azimuth: azAB,
        start_dist_km: 0.0,
        end_dist_km: initialBuffer,
        distancia_total_enlace: totalDist,
        direction: 'forward',
        k_factor: k,
        samples: 30,
      })
        .then((resp) => {
          if (resp && resp.puntos && resp.puntos.length > 0) {
            const validPts = resp.puntos.filter((p) => p.distancia_km > totalDist + 0.0005);
            setForwardPoints((prev) => {
              const map = new Map<number, TerrainExtensionPoint>();
              for (const p of prev) map.set(Math.round(p.distancia_km * 1000), p);
              for (const p of validPts) map.set(Math.round(p.distancia_km * 1000), p);
              return Array.from(map.values()).sort((a, b) => a.distancia_km - b.distancia_km);
            });
            loadedForwardRef.current = initialBuffer;
            setLoadedForwardKm(initialBuffer);
          }
        })
        .catch((err) => {
          console.warn('Pre-carga de terreno forward:', err);
        })
        .finally(() => {
          fetchingForwardRef.current = false;
        });
    }
  }, [profile, points, distanceKm, factorK, isBusy, pendingHopsProgress]);

  const checkAndFetchExtension = useCallback(
    async (minX: number, maxX: number) => {
      if (!profile || !points || points.length === 0) return;

      const totalDist = Math.max(distanceKm || points[points.length - 1].distancia_km, 0.001);
      const nodeALat = points[0].lat;
      const nodeALon = points[0].lon;
      const nodeBLat = points[points.length - 1].lat;
      const nodeBLon = points[points.length - 1].lon;
      const azAB = profile.azimut_ab_deg;
      const azBA = profile.azimut_ba_deg;
      const k = factorK ?? 1.333;

      const tasks: Promise<any>[] = [];

      // Detección hacia atrás del Nodo A (x < 0)
      if (minX < -loadedBackwardRef.current) {
        const maxAllowedBehindA = 20.0;
        const currentLoaded = loadedBackwardRef.current;
        const targetBackward = Math.min(maxAllowedBehindA, Math.abs(minX));

        if (targetBackward > currentLoaded + 0.001 && !fetchingBackwardRef.current && currentLoaded < maxAllowedBehindA) {
          const endDist = Math.min(maxAllowedBehindA, Math.max(targetBackward, currentLoaded + 3.0));
          fetchingBackwardRef.current = true;

          const fetchTask = fetchTerrainExtension({
            lat_base: nodeALat,
            lon_base: nodeALon,
            azimuth: azBA,
            start_dist_km: currentLoaded,
            end_dist_km: endDist,
            distancia_total_enlace: totalDist,
            direction: 'backward',
            k_factor: k,
            samples: Math.max(20, Math.min(100, Math.round((endDist - currentLoaded) * 15))),
          })
            .then((resp) => {
              if (resp && resp.puntos && resp.puntos.length > 0) {
                const validPts = resp.puntos.filter((p) => p.distancia_km < -0.0005);
                setBackwardPoints((prev) => {
                  const map = new Map<number, TerrainExtensionPoint>();
                  for (const p of prev) map.set(Math.round(p.distancia_km * 1000), p);
                  for (const p of validPts) map.set(Math.round(p.distancia_km * 1000), p);
                  return Array.from(map.values()).sort((a, b) => a.distancia_km - b.distancia_km);
                });
                loadedBackwardRef.current = endDist;
                setLoadedBackwardKm(endDist);
              }
            })
            .catch((err) => {
              console.error('Error fetching backward terrain extension:', err);
            })
            .finally(() => {
              fetchingBackwardRef.current = false;
            });

          tasks.push(fetchTask);
        }
      }

      // Detección hacia adelante del Nodo B (x > totalDist)
      if (maxX > totalDist + loadedForwardRef.current) {
        const maxAllowedPastB = 20.0;
        const currentLoaded = loadedForwardRef.current;
        const targetForward = Math.min(maxAllowedPastB, maxX - totalDist);

        if (targetForward > currentLoaded + 0.001 && !fetchingForwardRef.current && currentLoaded < maxAllowedPastB) {
          const endDist = Math.min(maxAllowedPastB, Math.max(targetForward, currentLoaded + 3.0));
          fetchingForwardRef.current = true;

          const fetchTask = fetchTerrainExtension({
            lat_base: nodeBLat,
            lon_base: nodeBLon,
            azimuth: azAB,
            start_dist_km: currentLoaded,
            end_dist_km: endDist,
            distancia_total_enlace: totalDist,
            direction: 'forward',
            k_factor: k,
            samples: Math.max(20, Math.min(100, Math.round((endDist - currentLoaded) * 15))),
          })
            .then((resp) => {
              if (resp && resp.puntos && resp.puntos.length > 0) {
                const validPts = resp.puntos.filter((p) => p.distancia_km > totalDist + 0.0005);
                setForwardPoints((prev) => {
                  const map = new Map<number, TerrainExtensionPoint>();
                  for (const p of prev) map.set(Math.round(p.distancia_km * 1000), p);
                  for (const p of validPts) map.set(Math.round(p.distancia_km * 1000), p);
                  return Array.from(map.values()).sort((a, b) => a.distancia_km - b.distancia_km);
                });
                loadedForwardRef.current = endDist;
                setLoadedForwardKm(endDist);
              }
            })
            .catch((err) => {
              console.error('Error fetching forward terrain extension:', err);
            })
            .finally(() => {
              fetchingForwardRef.current = false;
            });

          tasks.push(fetchTask);
        }
      }

      if (tasks.length > 0) {
        setIsFetchingExtension(true);
        await Promise.allSettled(tasks);
        setIsFetchingExtension(false);
      }
    },
    [profile, points, distanceKm, factorK]
  );

  const handleRelayout = useCallback(
    (eventData: any) => {
      if (!eventData) return;

      // Sincronizar dragmode si el usuario cambia de herramienta en los controles de Plotly
      if (eventData.dragmode === 'pan' || eventData.dragmode === 'zoom') {
        setDragmode(eventData.dragmode);
      }

      // Arrastre de una etiqueta de sitio: Plotly emite 'annotations[i].ax' / 'annotations[i].ay'
      const annotationKeys = Object.keys(eventData || {}).filter((k) =>
        /^annotations\[[01]\]\.a[xy]$/.test(k)
      );
      if (annotationKeys.length > 0) {
        setLabelOffsets((prev) => {
          const next: SiteLabelOffsets = {
            a: prev.a ? { ...prev.a } : null,
            b: prev.b ? { ...prev.b } : null,
          };
          for (const key of annotationKeys) {
            const side = key.startsWith('annotations[0]') ? 'a' : 'b';
            const prop = key.endsWith('.ax') ? 'ax' : 'ay';
            const value = Number(eventData[key]);
            if (Number.isNaN(value)) continue;
            next[side] = { ...(next[side] || {}), [prop]: value };
          }
          return next;
        });
        return;
      }

      let xMin: number | undefined;
      let xMax: number | undefined;
      let yMin: number | undefined;
      let yMax: number | undefined;

      if (eventData['xaxis.range[0]'] !== undefined && eventData['xaxis.range[1]'] !== undefined) {
        xMin = Number(eventData['xaxis.range[0]']);
        xMax = Number(eventData['xaxis.range[1]']);
      } else if (Array.isArray(eventData['xaxis.range'])) {
        xMin = Number(eventData['xaxis.range'][0]);
        xMax = Number(eventData['xaxis.range'][1]);
      }

      if (eventData['yaxis.range[0]'] !== undefined && eventData['yaxis.range[1]'] !== undefined) {
        yMin = Number(eventData['yaxis.range[0]']);
        yMax = Number(eventData['yaxis.range[1]']);
      } else if (Array.isArray(eventData['yaxis.range'])) {
        yMin = Number(eventData['yaxis.range'][0]);
        yMax = Number(eventData['yaxis.range'][1]);
      }

      if (eventData['xaxis.autorange'] || eventData['autosize']) {
        setXRange(null);
      }
      if (eventData['yaxis.autorange'] || eventData['autosize']) {
        setYRange(null);
      }
      if (
        (eventData['xaxis.autorange'] || eventData['yaxis.autorange'] || eventData['autosize']) &&
        xMin === undefined &&
        yMin === undefined
      ) {
        return;
      }

      if (yMin !== undefined && yMax !== undefined && !Number.isNaN(yMin) && !Number.isNaN(yMax)) {
        setYRange([yMin, yMax]);
      }

      if (xMin !== undefined && xMax !== undefined && !Number.isNaN(xMin) && !Number.isNaN(xMax)) {
        setXRange([xMin, xMax]);

        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
        }
        debounceTimerRef.current = setTimeout(() => {
          checkAndFetchExtension(xMin!, xMax!);
        }, 200);
      }
    },
    [checkAndFetchExtension]
  );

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

  const getTerrainElevationAtKm = useMemo(() => {
    return (km: number): number => {
      if (!points || points.length === 0) return 0;
      const totalDist = Math.max(distanceKm || (points.length > 1 ? points[points.length - 1].distancia_km : 1), 0.001);
      const earthRadiusKm = 6371.0;
      const kEff = Math.max(factorK ?? 1.333, 0.1);
      const bulge = ((km * Math.max(totalDist - km, 0)) / (2.0 * earthRadiusKm * kEff)) * 1000.0;

      if (km <= points[0].distancia_km) return points[0].elevacion_terreno_m + bulge;
      const lastIdx = points.length - 1;
      if (km >= points[lastIdx].distancia_km) return points[lastIdx].elevacion_terreno_m + bulge;

      let lo = 0;
      let hi = lastIdx - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (points[mid].distancia_km <= km) {
          if (km <= points[mid + 1].distancia_km) {
            const p1 = points[mid];
            const p2 = points[mid + 1];
            const ratio = (km - p1.distancia_km) / (p2.distancia_km - p1.distancia_km || 1);
            return p1.elevacion_terreno_m + ratio * (p2.elevacion_terreno_m - p1.elevacion_terreno_m) + bulge;
          }
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      return points[0].elevacion_terreno_m + bulge;
    };
  }, [points, distanceKm, factorK]);

  const handleClick = useCallback(
    (e: any) => {
      if (e.points && e.points.length > 0) {
        const pt = e.points[0];
        const clickedKm = Number(pt.x);
        if (!Number.isNaN(clickedKm) && points.length > 0) {
          let lo = 0;
          let hi = points.length - 1;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (points[mid].distancia_km < clickedKm) {
              lo = mid + 1;
            } else {
              hi = mid;
            }
          }
          let closest = points[lo];
          if (lo > 0) {
            const prev = points[lo - 1];
            if (Math.abs(prev.distancia_km - clickedKm) < Math.abs(closest.distancia_km - clickedKm)) {
              closest = prev;
            }
          }
          setSelectedSampleIndex(closest.sample_index);
        }
        if (onPointClick) {
          onPointClick(pt.pointIndex, pt.x, pt.y);
        }
      }
    },
    [points, setSelectedSampleIndex, onPointClick]
  );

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

  const chartConfig = useMemo(
    () =>
      buildProfileChartConfig({
        points,
        distanceKm,
        factorK,
        obstacles,
        backwardPoints,
        forwardPoints,
        getTerrainElevationAtKm,
        siteA,
        siteB,
        siteALabel,
        siteBLabel,
        isDark,
        isPmp,
        xRange,
        yRange,
        showSiteLabels,
        labelOffsets,
        dragmode,
        focusFresnel,
      }),
    [
      points,
      distanceKm,
      factorK,
      obstacles,
      backwardPoints,
      forwardPoints,
      getTerrainElevationAtKm,
      siteA,
      siteB,
      siteALabel,
      siteBLabel,
      isDark,
      isPmp,
      xRange,
      yRange,
      showSiteLabels,
      labelOffsets,
      dragmode,
      focusFresnel,
    ]
  );

  return {
    theme,
    isDark,
    isPmp,
    points,
    distanceKm,
    siteA,
    siteB,
    sites,
    nodes,
    hops,
    activeHopIndex,
    setActiveHopIndex,
    pmpCpes,
    activeCpeId,
    setActiveCpeId,
    activeCpeIndex,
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
    handleLegendClick,
    chartConfig,
    showSiteLabels,
    setShowSiteLabels,
    labelOffsets,
    resetLabelOffsets,
    hasCustomLabelOffsets,
    dragmode,
    setDragmode,
    focusFresnel,
    setFocusFresnel,
  };
}

