import {
  Antenna,
  ChainRFBudgetResponse,
  ExclusionZone,
  ManualObstacle,
  Radio,
  RFBudgetResponse,
  SiteConfig,
} from '../../../types';
import {
  CloudDesignEquipmentSnapshots,
  CloudDesignExclusionZone,
  CloudDesignManualObstacle,
  CloudDesignSite,
  CloudEquipmentIdentitySnapshot,
} from '../types/cloudProjectTypes';

export const toNullableCoord = (val: unknown, min: number, max: number): number | null => {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  if (val < min || val > max) return null;
  return val;
};

export const toClampedNumber = (val: unknown, fallback: number, min: number, max: number): number => {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
};

export const sanitizeSite = (
  raw: Partial<SiteConfig> | null | undefined,
  fallbackName: string,
  fallbackH: number
): CloudDesignSite => ({
  name: (typeof raw?.name === 'string' ? raw.name : '').slice(0, 120) || fallbackName,
  lat: toNullableCoord(raw?.lat, -90, 90),
  lon: toNullableCoord(raw?.lon, -180, 180),
  height_m: toClampedNumber(raw?.height_m, fallbackH, 0, 2000),
});

export const buildEquipmentSnapshot = (
  item: { fabricante?: string | null; modelo?: string | null } | undefined
): CloudEquipmentIdentitySnapshot | null => {
  if (!item) return null;
  const fabricante = (item.fabricante || '').trim().slice(0, 120);
  const modelo = (item.modelo || '').trim().slice(0, 150);
  if (!fabricante || !modelo) return null;
  return { fabricante, modelo };
};

export const buildEquipmentSnapshots = (
  radios: Radio[],
  antennas: Antenna[],
  rAId: number | null | undefined,
  rBId: number | null | undefined,
  aAId: number | null | undefined,
  aBId: number | null | undefined
): CloudDesignEquipmentSnapshots => ({
  radioA: buildEquipmentSnapshot(radios.find((r) => r.id === rAId)),
  radioB: buildEquipmentSnapshot(radios.find((r) => r.id === rBId)),
  antennaA: buildEquipmentSnapshot(antennas.find((a) => a.id === aAId)),
  antennaB: buildEquipmentSnapshot(antennas.find((a) => a.id === aBId)),
});

export const sanitizeObstacles = (list: ManualObstacle[] | undefined): CloudDesignManualObstacle[] =>
  (Array.isArray(list) ? list : []).slice(0, 200).map((o, idx) => ({
    id: String(o?.id || `obs_${idx}`).slice(0, 80),
    distancia_km: Math.max(0, Number(o?.distancia_km) || 0),
    altura_m: toClampedNumber(o?.altura_m, 0, 0, 5000),
    ancho_m: toClampedNumber(o?.ancho_m, 0, 0, 5000),
    nombre: String(o?.nombre || 'Obstáculo').slice(0, 120),
    activo: o?.activo !== false,
  }));

export const sanitizeExclusions = (list: ExclusionZone[] | undefined): CloudDesignExclusionZone[] =>
  (Array.isArray(list) ? list : []).slice(0, 100).map((z, idx) => ({
    id: String(z?.id || `ez_${idx}`).slice(0, 80),
    inicio_km: Math.max(0, Number(z?.inicio_km) || 0),
    fin_km: Math.max(0, Number(z?.fin_km) || 0),
  }));

export const sanitizeNumericOverrides = (
  raw: Record<string | number, number> | undefined
): Record<string, number> => {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.entries(raw).forEach(([k, v]) => {
    const num = Number(v);
    if (Number.isFinite(num)) out[String(k)] = num;
  });
  return out;
};

export const toNumericOverrides = (raw: unknown): Record<number, number> => {
  const out: Record<number, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.entries(raw as Record<string, unknown>).forEach(([k, v]) => {
    const idx = Number(k);
    const val = Number(v);
    if (Number.isFinite(idx) && Number.isFinite(val)) out[idx] = val;
  });
  return out;
};

export const resolveEquipmentId = <T extends { id: number; fabricante: string; modelo: string }>(
  catalog: T[],
  savedId: number | null | undefined,
  snap: CloudEquipmentIdentitySnapshot | null | undefined,
  fallbackId: number | null
): number | null => {
  if (savedId !== null && savedId !== undefined && catalog.some((item) => item.id === savedId)) {
    return savedId;
  }
  if (snap?.fabricante && snap?.modelo) {
    const fab = snap.fabricante.trim().toLowerCase();
    const mod = snap.modelo.trim().toLowerCase();
    const match = catalog.find(
      (item) => item.fabricante.toLowerCase() === fab && item.modelo.toLowerCase() === mod
    );
    if (match) return match.id;
  }
  return savedId ?? fallbackId;
};

export const getIndexedValue = <T>(
  record: Record<string | number, T | null | undefined>,
  index: number
): T | null => record[index] ?? record[String(index)] ?? null;

export const resolveHopBudgetCandidate = (
  hopIndex: number,
  activeHopIdx: number,
  activeBudget: RFBudgetResponse | null | undefined,
  rawBudgets: Record<string | number, RFBudgetResponse | null | undefined>,
  chainBudget: ChainRFBudgetResponse | null | undefined
): RFBudgetResponse | null => {
  const fromActive = hopIndex === activeHopIdx ? (activeBudget ?? null) : null;
  const fromMap = getIndexedValue(rawBudgets, hopIndex);
  const fromChain = chainBudget?.hops?.find((h) => Number(h?.hop_index) === hopIndex)?.budget ?? null;
  return fromActive ?? fromMap ?? fromChain;
};
