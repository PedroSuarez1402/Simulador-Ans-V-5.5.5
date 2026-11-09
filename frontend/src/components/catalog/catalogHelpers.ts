export function extractMcsPair(
  entry: any,
  fallbackMin: number,
  fallbackMax: number
): { mcs_min: number; mcs_max: number } {
  if (entry === undefined || entry === null) {
    return { mcs_min: fallbackMin, mcs_max: fallbackMax };
  }
  if (typeof entry === 'number' && Number.isFinite(entry)) {
    return { mcs_min: entry, mcs_max: Math.round((entry + 39.0) * 10) / 10 };
  }
  if (typeof entry === 'object') {
    const minRaw = Number(entry.mcs_min ?? entry.mcs?.MCS0 ?? fallbackMin);
    const maxRaw = Number(entry.mcs_max ?? entry.mcs?.MCS13 ?? fallbackMax);
    return {
      mcs_min: Number.isFinite(minRaw) ? minRaw : fallbackMin,
      mcs_max: Number.isFinite(maxRaw) ? maxRaw : fallbackMax,
    };
  }
  const parsed = Number(entry);
  if (Number.isFinite(parsed)) {
    return { mcs_min: parsed, mcs_max: Math.round((parsed + 39.0) * 10) / 10 };
  }
  return { mcs_min: fallbackMin, mcs_max: fallbackMax };
}

export function formatRxSensitivityEntry(bw: string, entry: any): string {
  if (entry === undefined || entry === null) return `${bw}MHz:—`;
  if (typeof entry === 'number') return `${bw}MHz:${entry}`;
  if (typeof entry === 'object') {
    const mn = entry.mcs_min ?? entry.mcs?.MCS0;
    const mx = entry.mcs_max ?? entry.mcs?.MCS13;
    if (mn !== undefined && mx !== undefined) {
      return `${bw}MHz:${mn}/${mx}`;
    }
    if (mn !== undefined) return `${bw}MHz:${mn}`;
  }
  return `${bw}MHz:${String(entry)}`;
}

