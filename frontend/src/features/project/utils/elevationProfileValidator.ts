import { ProfilePoint, ProfileResponse } from '../../../types';

function hasValidPointCoordinates(pts: ProfilePoint[]): boolean {
  for (let i = 0; i < pts.length; i++) {
    const elev = Number(pts[i]?.elevacion_terreno_m);
    const dist = Number(pts[i]?.distancia_km);
    if (!Number.isFinite(elev) || !Number.isFinite(dist)) {
      return false;
    }
  }
  return true;
}

function hasAbruptElevationJump(pts: ProfilePoint[]): boolean {
  for (let i = 0; i < pts.length - 1; i++) {
    const e1 = Number(pts[i].elevacion_terreno_m);
    const e2 = Number(pts[i + 1].elevacion_terreno_m);
    const dxKm = Math.abs(Number(pts[i + 1].distancia_km) - Number(pts[i].distancia_km));
    const dyM = Math.abs(e2 - e1);
    if (dyM > 1200 && dxKm <= 0.2) {
      return true;
    }
    if (dyM > 1200 && dxKm <= 0.5 && ((e1 >= 2480 && e1 <= 2720) || (e2 >= 2480 && e2 <= 2720))) {
      return true;
    }
  }
  return false;
}

function hasSynthetic2600Plateau(pts: ProfilePoint[]): boolean {
  const n = pts.length;
  const interiorCount = Math.max(0, n - 2);
  if (interiorCount === 0) return false;

  let near2600Count = 0;
  for (let i = 1; i < n - 1; i++) {
    const ei = Number(pts[i].elevacion_terreno_m);
    if (ei >= 2480 && ei <= 2720) near2600Count++;
  }
  const ratioNear2600 = near2600Count / interiorCount;
  const jumpStart = Math.abs(Number(pts[1].elevacion_terreno_m) - Number(pts[0].elevacion_terreno_m));
  const jumpEnd = Math.abs(Number(pts[n - 2].elevacion_terreno_m) - Number(pts[n - 1].elevacion_terreno_m));

  return (
    ratioNear2600 >= 0.6 &&
    ((jumpStart > 1200 && jumpEnd > 1200) || jumpStart > 1400 || jumpEnd > 1400)
  );
}

function hasSyntheticSineWave(pts: ProfilePoint[]): boolean {
  const n = pts.length;
  if (n < 10) return false;

  let sineMatches = 0;
  let checked = 0;
  for (let i = 2; i <= n - 3; i++) {
    const expected = 2600.0 + 40.0 * Math.sin((3.0 * Math.PI * i) / (n - 1));
    const actual = Number(pts[i].elevacion_terreno_m);
    checked++;
    if (Math.abs(actual - expected) <= 3.5) {
      sineMatches++;
    }
  }
  return checked >= 6 && sineMatches / checked >= 0.8;
}

/**
 * Detecta perfiles topográficos corruptos heredados (p. ej. muralla sintética de ~2600 m
 * `2600 ± 40 * sin(...)` mezclada con extremos reales o saltos >1200 m en <=200 m horizontales).
 */
export function isCorruptedElevationProfile(profile: ProfileResponse | null | undefined): boolean {
  if (!profile || typeof profile !== 'object' || !Array.isArray(profile.puntos)) {
    return true;
  }
  const pts = profile.puntos;
  if (pts.length < 2) return true;
  if (!hasValidPointCoordinates(pts)) return true;
  if (hasAbruptElevationJump(pts)) return true;
  if (hasSynthetic2600Plateau(pts)) return true;
  return hasSyntheticSineWave(pts);
}
