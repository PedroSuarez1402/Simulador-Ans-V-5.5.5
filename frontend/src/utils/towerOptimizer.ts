import { ProfilePoint, ManualObstacle } from '../types';

export interface OptimizeTowerHeightsParams {
  points: ProfilePoint[];
  distanceKm: number;
  factorK?: number;
  freqGhz?: number;
  currentHeightA: number;
  currentHeightB: number;
  obstacles?: ManualObstacle[];
  minHeightM?: number;
  maxHeightM?: number;
}

export interface OptimizeTowerHeightsResult {
  optA: number;
  optB: number;
  previousA: number;
  previousB: number;
  deltaA: number;
  deltaB: number;
  minClearanceBefore: number;
  isFullyCleared: boolean;
}

/**
 * Calcula las alturas óptimas de torre para los dos extremos del radioenlace (Sitio A y Sitio B).
 * Resuelve la cota mínima requerida para librar tanto la Línea de Vista directa (LOS en peor caso K)
 * como la 1.ª Zona de Fresnel al 60% (K efectivo), minimizando la altura total construida y el costo.
 */
export function calculateOptimalTowerHeights({
  points,
  distanceKm,
  factorK = 1.333,
  freqGhz = 5.8,
  currentHeightA,
  currentHeightB,
  obstacles = [],
  minHeightM = 12.0,
  maxHeightM = 90.0,
}: OptimizeTowerHeightsParams): OptimizeTowerHeightsResult | null {
  if (!points || points.length < 2) return null;

  const totalDist = Math.max(distanceKm || points[points.length - 1].distancia_km, 0.001);
  const elevA = points[0].elevacion_terreno_m;
  const elevB = points[points.length - 1].elevacion_terreno_m;

  const earthRadiusKm = 6371.0;
  const kEff = Math.max(factorK, 0.1);
  const kWorst = Math.min(kEff, 0.667);
  const fGhz = Math.max(freqGhz, 0.1);
  const activeObs = obstacles.filter((o) => o.activo);

  // 1. Requisitos de cota LOS por cada punto de muestreo (con 1.0 m de margen de seguridad)
  const constraints: { alpha: number; neededTowerContrib: number }[] = [];

  points.forEach((p) => {
    const d1 = p.distancia_km;
    const d2 = Math.max(totalDist - d1, 0);
    const alpha = Math.min(Math.max(d1 / totalDist, 0), 1);

    const bulgeK = ((d1 * d2) / (2.0 * earthRadiusKm * kEff)) * 1000.0;
    const bulgeWorst = ((d1 * d2) / (2.0 * earthRadiusKm * kWorst)) * 1000.0;

    const treeH = Math.max(0, p.altura_arbol_m || 0);
    let bldgH = Math.max(0, p.altura_edificio_m || 0);
    for (const obs of activeObs) {
      const halfW = Math.max(0.005, (obs.ancho_m || 15) / 1000.0) / 2.0;
      if (d1 >= obs.distancia_km - halfW && d1 <= obs.distancia_km + halfW) {
        bldgH = Math.max(bldgH, Math.max(0, obs.altura_m || 0));
      }
    }
    const obsH = Math.max(treeH, bldgH);

    const f1 = 17.32 * Math.sqrt((d1 * d2) / (fGhz * totalDist));
    const fresnel60 = 0.6 * f1;

    // Obstáculo sobre terreno abombado
    const obsTopWorst = p.elevacion_terreno_m + bulgeWorst + obsH;
    const obsTopFresnel = p.elevacion_terreno_m + bulgeK + obsH + fresnel60;

    const safetyMarginM = 1.0;
    const reqLOS = Math.max(obsTopWorst + safetyMarginM, obsTopFresnel + safetyMarginM);

    // Cota base del suelo a lo largo de la cuerda entre terreno A y terreno B
    const baseGround = (1 - alpha) * elevA + alpha * elevB;
    const neededTowerContrib = reqLOS - baseGround;

    constraints.push({ alpha, neededTowerContrib });
  });

  // 2. Búsqueda de la solución óptima (hA, hB) que minimiza la suma y balance de alturas
  let bestA = Math.round(currentHeightA);
  let bestB = Math.round(currentHeightB);
  let minCost = Infinity;
  let bestFeasibleFound = false;

  const minH = Math.max(6, Math.round(minHeightM));
  const maxH = Math.max(minH + 10, Math.round(maxHeightM));

  // Barrido de enteros en metros para hA
  for (let candidateA = minH; candidateA <= maxH; candidateA++) {
    let requiredBforA = minH;
    let impossibleForCandidateA = false;

    for (const item of constraints) {
      if (item.alpha < 0.0001) {
        if (candidateA < item.neededTowerContrib) {
          impossibleForCandidateA = true;
          break;
        }
      } else {
        const needed = (item.neededTowerContrib - (1 - item.alpha) * candidateA) / item.alpha;
        if (needed > requiredBforA) {
          requiredBforA = Math.ceil(needed);
        }
      }
    }

    if (impossibleForCandidateA) continue;

    const candidateB = Math.max(minH, requiredBforA);

    if (candidateB <= maxH) {
      bestFeasibleFound = true;
      // Función de costo: altura total de torres + factor de balance suave
      const cost = candidateA + candidateB + 0.12 * Math.abs(candidateA - candidateB);
      if (cost < minCost) {
        minCost = cost;
        bestA = candidateA;
        bestB = candidateB;
      }
    }
  }

  // Si hay un obstáculo geográfico gigante insalvable dentro de maxH, acotar al límite
  if (!bestFeasibleFound) {
    bestA = Math.min(maxH, Math.max(minH, Math.round(currentHeightA + 10)));
    bestB = Math.min(maxH, Math.max(minH, Math.round(currentHeightB + 10)));
  }

  let minClearanceBefore = Infinity;
  points.forEach((p) => {
    const cl = p.margen_despeje_m ?? 0;
    if (cl < minClearanceBefore) minClearanceBefore = cl;
  });

  return {
    optA: bestA,
    optB: bestB,
    previousA: Math.round(currentHeightA),
    previousB: Math.round(currentHeightB),
    deltaA: bestA - Math.round(currentHeightA),
    deltaB: bestB - Math.round(currentHeightB),
    minClearanceBefore: Number.isFinite(minClearanceBefore) ? minClearanceBefore : 0,
    isFullyCleared: bestFeasibleFound,
  };
}
