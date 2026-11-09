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

