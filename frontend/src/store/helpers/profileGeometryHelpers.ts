import { ManualObstacle, ProfileResponse } from '../../types';

// Recalcula la geometría del perfil (LOS, curvatura, Fresnel y despejes) en cliente.
export function recalculateProfileHeights(
  profile: ProfileResponse,
  heightA: number,
  heightB: number,
  factorK: number = 1.333,
  freqGhz: number = 5.8,
  obstacles: ManualObstacle[] = []
): ProfileResponse {
  const points = profile.puntos;
  if (!points || points.length === 0) return profile;

  const totalDist = Math.max(profile.distancia_total_km || 1, 0.001);
  const elevA = points[0].elevacion_terreno_m;
  const elevB = points[points.length - 1].elevacion_terreno_m;

  const endpointA = elevA + heightA;
  const endpointB = elevB + heightB;

  const earthRadiusKm = 6371.0;
  const kEff = Math.max(factorK, 0.1);
  const kWorst = Math.min(kEff, 0.667);

  let minClearance = Infinity;
  let obstructedCount = 0;
  let warningCount = 0;

  const activeObstacles = obstacles.filter((o) => o.activo);

  const newPoints = points.map((p) => {
    const d1 = p.distancia_km;
    const d2 = Math.max(totalDist - d1, 0);

    const losStraight = endpointA + (endpointB - endpointA) * (d1 / totalDist);
    const bulgeK = ((d1 * d2) / (2.0 * earthRadiusKm * kEff)) * 1000.0;
    const bulgeWorst = ((d1 * d2) / (2.0 * earthRadiusKm * kWorst)) * 1000.0;

    const f1 = 17.32 * Math.sqrt((d1 * d2) / (Math.max(freqGhz, 0.1) * totalDist));
    const fresnel60 = 0.6 * f1;
    const fresnelUpper = losStraight + fresnel60;
    const fresnelLower = losStraight - fresnel60;

    const treeH = Math.max(0, p.altura_arbol_m || 0);
    let bldgH = Math.max(0, p.altura_edificio_m || 0);

    for (const obs of activeObstacles) {
      const halfW = Math.max(0.005, (obs.ancho_m || 15) / 1000.0) / 2.0;
      if (d1 >= obs.distancia_km - halfW && d1 <= obs.distancia_km + halfW) {
        bldgH = Math.max(bldgH, Math.max(0, obs.altura_m || 0));
      }
    }

    const obsTop = p.elevacion_terreno_m + bulgeK + Math.max(treeH, bldgH);
    const obsTopWorst = p.elevacion_terreno_m + bulgeWorst + Math.max(treeH, bldgH);

    const margenLos = Math.round((losStraight - obsTopWorst) * 100) / 100;
    const margenFresnel = Math.round((fresnelLower - obsTop) * 100) / 100;
    const clearance = Math.min(margenLos, margenFresnel);

    if (clearance < minClearance) minClearance = clearance;

    let status = '🟢 Despejado';
    if (margenLos < 0) {
      status = '🔴 Obstruye LOS';
      obstructedCount++;
    } else if (margenFresnel < 0) {
      status = '🟠 Invade Fresnel 60%';
      warningCount++;
    }

    return {
      ...p,
      altura_arbol_auto_m: p.altura_arbol_auto_m ?? treeH,
      altura_arbol_m: Math.round(treeH * 100) / 100,
      altura_edificio_auto_m: p.altura_edificio_auto_m ?? (p.altura_edificio_m || 0),
      altura_edificio_m: Math.round(bldgH * 100) / 100,
      cota_obstruccion_m: Math.round(obsTop * 100) / 100,
      cota_los_m: Math.round(losStraight * 100) / 100,
      cota_los_worst_m: Math.round(obsTopWorst * 100) / 100,
      fresnel_superior_m: Math.round(fresnelUpper * 100) / 100,
      fresnel_inferior_m: Math.round(fresnelLower * 100) / 100,
      margen_los_m: margenLos,
      margen_fresnel_m: margenFresnel,
      margen_despeje_m: Math.round(clearance * 100) / 100,
      status,
    };
  });

  let estadoGeneral = 'VIABLE (DESPEJADO)';
  if (obstructedCount > 0) {
    estadoGeneral = `NO VIABLE: ${obstructedCount} obstrucción(es) en Línea de Vista (LOS)`;
  } else if (warningCount > 0) {
    estadoGeneral = `PRECAUCIÓN: ${warningCount} invasión(es) a la 1.ª zona de Fresnel (60%)`;
  }

  return {
    ...profile,
    puntos: newPoints,
    resumen_despeje: {
      ...profile.resumen_despeje,
      despeje_minimo_terreno_m: Math.round(minClearance * 100) / 100,
      puntos_con_obstruccion: obstructedCount,
      estado_linea_vista: estadoGeneral,
    },
  };
}
