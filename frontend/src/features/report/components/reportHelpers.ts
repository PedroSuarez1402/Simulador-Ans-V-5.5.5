export function toDMS(deg: number | null | undefined, isLat: boolean): string {
  if (deg === null || deg === undefined || !Number.isFinite(deg)) {
    return '—';
  }
  const hemi = isLat ? (deg >= 0 ? 'N' : 'S') : deg >= 0 ? 'E' : 'W';
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const mFull = (abs - d) * 60;
  const m = Math.floor(mFull);
  const s = (mFull - m) * 60;
  const padD = String(d).padStart(isLat ? 2 : 3, '0');
  const padM = String(m).padStart(2, '0');
  const padS = s.toFixed(2).padStart(5, '0');
  return `${padD}:${padM}:${padS}${hemi}`;
}

export function computeTiltDeg(
  elevFrom: number,
  hFrom: number,
  elevTo: number,
  hTo: number,
  distKm: number,
  kFactor: number
): string {
  const dM = Math.max(50, distKm * 1000);
  const deltaH = elevTo + hTo - (elevFrom + hFrom);
  const rEffM = 6371000 * Math.max(0.5, kFactor);
  const rad = Math.atan2(deltaH - (dM * dM) / (2 * rEffM), dM);
  const deg = (rad * 180) / Math.PI;
  if (Math.abs(deg) < 0.05) return '0.0° (horizontal)';
  return deg > 0 ? `+${deg.toFixed(1)}° (uptilt)` : `${deg.toFixed(1)}° (downtilt)`;
}

export function computeBearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);
  const theta = Math.atan2(y, x);
  return (theta * 180 / Math.PI + 360) % 360;
}

export function computeDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

