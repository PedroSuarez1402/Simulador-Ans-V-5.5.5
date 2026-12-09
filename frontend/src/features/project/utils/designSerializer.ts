import {
  AnsProjectFile,
  Antenna,
  ExclusionZone,
  HopEquipmentConfig,
  HopObstacleConfig,
  ManualObstacle,
  PmpCpeNode,
  PtpHopEdge,
  PtpSiteNode,
  Radio,
  SiteConfig,
  TopologyMode,
} from '../../../types';
import { getHopEndpoints, normalizePtpGraph } from '../../../store/helpers/ptpGraphHelpers';
import {
  CloudDesignEquipmentSnapshots,
  CloudDesignExclusionZone,
  CloudDesignHopEquipment,
  CloudDesignHopObstacles,
  CloudDesignManualObstacle,
  CloudDesignPayload,
  CloudDesignPmpCpe,
  CloudDesignSite,
  CloudEquipmentIdentitySnapshot,
} from '../types/cloudProjectTypes';

export const DEFAULT_PROJECT_SCHEMA_VERSION = '2.1';

/** Claves derivadas o pesadas prohibidas en MySQL (`DesignPayloadSchema`). */
export const FORBIDDEN_DERIVED_DESIGN_KEYS = [
  'profile',
  'budget',
  'chainProfile',
  'chainBudget',
  'pmpResults',
  'hopProfilesByIndex',
  'hopBudgetsByIndex',
  'puntos',
  'elevation_profile',
  'rendered_images',
  'images',
  'map_image',
  'chart_image',
] as const;

export interface DesignStateSource {
  topologyMode: TopologyMode;
  siteA: SiteConfig;
  siteB: SiteConfig;
  sites: SiteConfig[];
  nodes: PtpSiteNode[];
  hops: PtpHopEdge[];
  activeHopIndex: number;
  pmpAp: SiteConfig;
  pmpCpes: PmpCpeNode[];
  activeCpeId: string;
  freqGhz: number;
  factorK: number;
  samples: number;
  smoothing: boolean;
  selectedRadioAId: number | null;
  selectedRadioBId: number | null;
  selectedAntennaAId: number | null;
  selectedAntennaBId: number | null;
  symmetricEquipment: boolean;
  hopEquipmentByIndex: Record<number, HopEquipmentConfig>;
  hopObstaclesByIndex: Record<number, HopObstacleConfig>;
  txPowerDbm: number;
  channelMhz: number;
  requiredCapacityMbps: number;
  additionalLossesDb: number;
  rxSensitivityDbm: number;
  minFadeMarginDb: number;
  selectedMcsMode: string | null;
  obstacles: ManualObstacle[];
  exclusionZones: ExclusionZone[];
  pointTreeOverrides: Record<number, number>;
  pointBuildingOverrides: Record<number, number>;
  eeProject: string;
  radios: Radio[];
  antennas: Antenna[];
}

const toNullableCoord = (val: unknown, min: number, max: number): number | null => {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  if (val < min || val > max) return null;
  return val;
};

const toClampedNumber = (val: unknown, fallback: number, min: number, max: number): number => {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
};

const sanitizeSite = (raw: Partial<SiteConfig> | null | undefined, fallbackName: string, fallbackH: number): CloudDesignSite => ({
  name: (typeof raw?.name === 'string' ? raw.name : '').slice(0, 120) || fallbackName,
  lat: toNullableCoord(raw?.lat, -90, 90),
  lon: toNullableCoord(raw?.lon, -180, 180),
  height_m: toClampedNumber(raw?.height_m, fallbackH, 0, 2000),
});

const buildEquipmentSnapshot = (
  item: { fabricante?: string | null; modelo?: string | null } | undefined
): CloudEquipmentIdentitySnapshot | null => {
  if (!item) return null;
  const fabricante = (item.fabricante || '').trim().slice(0, 120);
  const modelo = (item.modelo || '').trim().slice(0, 150);
  if (!fabricante || !modelo) return null;
  return { fabricante, modelo };
};

const buildEquipmentSnapshots = (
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

const sanitizeObstacles = (list: ManualObstacle[] | undefined): CloudDesignManualObstacle[] =>
  (Array.isArray(list) ? list : []).slice(0, 200).map((o, idx) => ({
    id: String(o?.id || `obs_${idx}`).slice(0, 80),
    distancia_km: Math.max(0, Number(o?.distancia_km) || 0),
    altura_m: toClampedNumber(o?.altura_m, 0, 0, 5000),
    ancho_m: toClampedNumber(o?.ancho_m, 0, 0, 5000),
    nombre: String(o?.nombre || 'Obstáculo').slice(0, 120),
    activo: o?.activo !== false,
  }));

const sanitizeExclusions = (list: ExclusionZone[] | undefined): CloudDesignExclusionZone[] =>
  (Array.isArray(list) ? list : []).slice(0, 100).map((z, idx) => ({
    id: String(z?.id || `ez_${idx}`).slice(0, 80),
    inicio_km: Math.max(0, Number(z?.inicio_km) || 0),
    fin_km: Math.max(0, Number(z?.fin_km) || 0),
  }));

const sanitizeNumericOverrides = (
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

/** Genera un nombre sugerido legible a partir de la topología actual. */
export function buildDefaultProjectName(state: Pick<
  DesignStateSource,
  'topologyMode' | 'pmpAp' | 'hops' | 'nodes' | 'siteA' | 'siteB'
>): string {
  if (state.topologyMode === 'PMP') {
    const apLabel = (state.pmpAp?.name || 'AP').trim() || 'AP';
    return `Sector_PMP_${apLabel}`.slice(0, 150);
  }
  if (state.hops.length > 1) {
    const first = (state.nodes[0]?.name || 'Sitio_A').trim() || 'Sitio_A';
    const last = (state.nodes[state.nodes.length - 1]?.name || 'Destino').trim() || 'Destino';
    return `Red_MultiSalto_${first}_a_${last}`.slice(0, 150);
  }
  const sA = (state.siteA?.name || 'Nodo_A').trim() || 'Nodo_A';
  const sB = (state.siteB?.name || 'Nodo_B').trim() || 'Nodo_B';
  return `Enlace_${sA}_a_${sB}`.slice(0, 150);
}

/**
 * Traduce el estado en memoria de Zustand hacia `design_payload` puro para MySQL.
 * Garantiza exclusión total de perfiles DEM, resultados RF e imágenes embebidas.
 */
export function extractPureDesignPayload(state: DesignStateSource): CloudDesignPayload {
  const activeIdx = Math.max(0, Number(state.activeHopIndex) || 0);
  const effectiveSym = Boolean(state.symmetricEquipment);
  const currentHopEq: HopEquipmentConfig = {
    radioAId: state.selectedRadioAId ?? null,
    radioBId: effectiveSym ? (state.selectedRadioAId ?? null) : (state.selectedRadioBId ?? null),
    antennaAId: state.selectedAntennaAId ?? null,
    antennaBId: effectiveSym ? (state.selectedAntennaAId ?? null) : (state.selectedAntennaBId ?? null),
    symmetric: effectiveSym,
    freqGhz: toClampedNumber(state.freqGhz, 5.8, 0.01, 200),
    factorK: toClampedNumber(state.factorK, 1.333, 0.1, 10),
    samples: Math.round(toClampedNumber(state.samples, 256, 10, 5000)),
    smoothing: Boolean(state.smoothing),
    txPowerDbm: Number.isFinite(Number(state.txPowerDbm)) ? Number(state.txPowerDbm) : 24.0,
    channelMhz: Math.max(1, Math.round(Number(state.channelMhz) || 80)),
    requiredCapacityMbps: Math.max(0.1, Number(state.requiredCapacityMbps) || 500.0),
    additionalLossesDb: Math.max(0, Number.isFinite(Number(state.additionalLossesDb)) ? Number(state.additionalLossesDb) : 2.0),
    rxSensitivityDbm: Number.isFinite(Number(state.rxSensitivityDbm)) ? Number(state.rxSensitivityDbm) : -86.0,
    minFadeMarginDb: Number.isFinite(Number(state.minFadeMarginDb)) ? Number(state.minFadeMarginDb) : 28.0,
    selectedMcsMode: state.selectedMcsMode ? String(state.selectedMcsMode).slice(0, 60) : null,
  };

  const mergedHopEqRaw: Record<number, HopEquipmentConfig> = {
    ...(state.hopEquipmentByIndex || {}),
    ...(state.topologyMode !== 'PMP' ? { [activeIdx]: currentHopEq } : {}),
  };
  const hopEquipmentByIndex: Record<string, CloudDesignHopEquipment> = {};
  Object.entries(mergedHopEqRaw).forEach(([idxKey, eq]) => {
    if (!eq || typeof eq !== 'object') return;
    const rB = eq.symmetric ? eq.radioAId : eq.radioBId;
    const aB = eq.symmetric ? eq.antennaAId : eq.antennaBId;
    hopEquipmentByIndex[String(idxKey)] = {
      radioAId: eq.radioAId ?? null,
      radioBId: rB ?? null,
      antennaAId: eq.antennaAId ?? null,
      antennaBId: aB ?? null,
      symmetric: Boolean(eq.symmetric),
      freqGhz: eq.freqGhz !== undefined ? toClampedNumber(eq.freqGhz, 5.8, 0.01, 200) : null,
      factorK: eq.factorK !== undefined ? toClampedNumber(eq.factorK, 1.333, 0.1, 10) : null,
      samples: eq.samples !== undefined ? Math.round(toClampedNumber(eq.samples, 256, 10, 5000)) : null,
      smoothing: eq.smoothing ?? null,
      txPowerDbm: eq.txPowerDbm ?? null,
      channelMhz: eq.channelMhz !== undefined ? Math.max(1, Math.round(Number(eq.channelMhz) || 80)) : null,
      requiredCapacityMbps: eq.requiredCapacityMbps !== undefined ? Math.max(0.1, Number(eq.requiredCapacityMbps) || 500.0) : null,
      additionalLossesDb: eq.additionalLossesDb !== undefined ? Math.max(0, Number(eq.additionalLossesDb) || 0) : null,
      rxSensitivityDbm: eq.rxSensitivityDbm ?? null,
      minFadeMarginDb: eq.minFadeMarginDb ?? null,
      selectedMcsMode: eq.selectedMcsMode ? String(eq.selectedMcsMode).slice(0, 60) : null,
      equipmentSnapshots: buildEquipmentSnapshots(state.radios, state.antennas, eq.radioAId, rB, eq.antennaAId, aB),
    };
  });

  const mergedHopObsRaw: Record<number, HopObstacleConfig> = {
    ...(state.hopObstaclesByIndex || {}),
    ...(state.topologyMode !== 'PMP'
      ? {
          [activeIdx]: {
            obstacles: state.obstacles || [],
            exclusionZones: state.exclusionZones || [],
            pointTreeOverrides: state.pointTreeOverrides || {},
            pointBuildingOverrides: state.pointBuildingOverrides || {},
          },
        }
      : {}),
  };
  const hopObstaclesByIndex: Record<string, CloudDesignHopObstacles> = {};
  Object.entries(mergedHopObsRaw).forEach(([idxKey, obs]) => {
    if (!obs || typeof obs !== 'object') return;
    hopObstaclesByIndex[String(idxKey)] = {
      obstacles: sanitizeObstacles(obs.obstacles),
      exclusionZones: sanitizeExclusions(obs.exclusionZones),
      pointTreeOverrides: sanitizeNumericOverrides(obs.pointTreeOverrides),
      pointBuildingOverrides: sanitizeNumericOverrides(obs.pointBuildingOverrides),
    };
  });

  const pmpCpes: CloudDesignPmpCpe[] = (Array.isArray(state.pmpCpes) ? state.pmpCpes : [])
    .slice(0, 250)
    .map((cpe, idx) => ({
      id: String(cpe?.id || `cpe_${idx}`).slice(0, 80),
      name: (typeof cpe?.name === 'string' ? cpe.name : '').slice(0, 120) || `CPE ${idx + 1}`,
      lat: toNullableCoord(cpe?.lat, -90, 90),
      lon: toNullableCoord(cpe?.lon, -180, 180),
      height_m: toClampedNumber(cpe?.height_m, 15.0, 0, 2000),
      radio_id: cpe?.radio_id ?? null,
      antenna_id: cpe?.antenna_id ?? null,
      radioSnapshot: buildEquipmentSnapshot(state.radios.find((r) => r.id === cpe?.radio_id)),
      antennaSnapshot: buildEquipmentSnapshot(state.antennas.find((a) => a.id === cpe?.antenna_id)),
    }));

  const rawEe = typeof state.eeProject === 'string' ? state.eeProject.trim() : '';
  const safeEe = rawEe && !rawEe.toLowerCase().startsWith('data:image/') ? rawEe.slice(0, 120) : null;

  return {
    topologyMode: state.topologyMode === 'PMP' ? 'PMP' : 'PTP_MULTIHOP',
    siteA: sanitizeSite(state.siteA, 'Sitio A', 24.0),
    siteB: sanitizeSite(state.siteB, 'Sitio B', 30.0),
    sites: (Array.isArray(state.sites) ? state.sites : []).slice(0, 100).map((s, i) => sanitizeSite(s, `Sitio ${i + 1}`, 25.0)),
    nodes: (Array.isArray(state.nodes) ? state.nodes : []).slice(0, 100).map((n, i) => ({
      id: String(n?.id || `node_${i}`).slice(0, 80),
      ...sanitizeSite(n, `Nodo ${i + 1}`, 25.0),
    })),
    hops: (Array.isArray(state.hops) ? state.hops : []).slice(0, 150).map((h, i) => ({
      id: String(h?.id || `hop_${i}`).slice(0, 80),
      fromNodeId: String(h?.fromNodeId || '').slice(0, 80),
      toNodeId: String(h?.toNodeId || '').slice(0, 80),
      fromHeightM: h?.fromHeightM !== undefined && h?.fromHeightM !== null ? toClampedNumber(h.fromHeightM, 25.0, 0, 2000) : null,
      toHeightM: h?.toHeightM !== undefined && h?.toHeightM !== null ? toClampedNumber(h.toHeightM, 25.0, 0, 2000) : null,
    })),
    activeHopIndex: activeIdx,
    pmpAp: sanitizeSite(state.pmpAp, 'Estación Base (AP)', 30.0),
    pmpCpes,
    activeCpeId: state.activeCpeId ? String(state.activeCpeId).slice(0, 80) : null,
    freqGhz: currentHopEq.freqGhz as number,
    factorK: currentHopEq.factorK as number,
    samples: currentHopEq.samples as number,
    smoothing: Boolean(currentHopEq.smoothing),
    selectedRadioAId: currentHopEq.radioAId ?? null,
    selectedRadioBId: currentHopEq.radioBId ?? null,
    selectedAntennaAId: currentHopEq.antennaAId ?? null,
    selectedAntennaBId: currentHopEq.antennaBId ?? null,
    equipmentSnapshots: buildEquipmentSnapshots(
      state.radios,
      state.antennas,
      currentHopEq.radioAId,
      currentHopEq.radioBId,
      currentHopEq.antennaAId,
      currentHopEq.antennaBId
    ),
    symmetricEquipment: effectiveSym,
    hopEquipmentByIndex,
    hopObstaclesByIndex,
    txPowerDbm: currentHopEq.txPowerDbm ?? null,
    channelMhz: currentHopEq.channelMhz ?? null,
    requiredCapacityMbps: currentHopEq.requiredCapacityMbps as number,
    additionalLossesDb: currentHopEq.additionalLossesDb as number,
    rxSensitivityDbm: currentHopEq.rxSensitivityDbm ?? null,
    minFadeMarginDb: currentHopEq.minFadeMarginDb ?? null,
    selectedMcsMode: currentHopEq.selectedMcsMode ?? null,
    obstacles: sanitizeObstacles(state.obstacles),
    exclusionZones: sanitizeExclusions(state.exclusionZones),
    pointTreeOverrides: sanitizeNumericOverrides(state.pointTreeOverrides),
    pointBuildingOverrides: sanitizeNumericOverrides(state.pointBuildingOverrides),
    eeProject: safeEe,
  };
}

function stableSortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableSortValue);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    Object.keys(value as Record<string, unknown>)
      .sort()
      .forEach((k) => {
        const v = (value as Record<string, unknown>)[k];
        if (v !== undefined) out[k] = stableSortValue(v);
      });
    return out;
  }
  return value;
}

/** Genera una huella determinista de la configuración pura para detectar cambios sin guardar. */
export function computeDesignFingerprint(payload: CloudDesignPayload): string {
  return JSON.stringify(stableSortValue(payload));
}

export interface HydrateCatalogContext {
  radios: Radio[];
  antennas: Antenna[];
  fallbackRadioId: number | null;
  fallbackAntennaId: number | null;
}

const resolveEquipmentId = <T extends { id: number; fabricante: string; modelo: string }>(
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

const toNumericOverrides = (raw: unknown): Record<number, number> => {
  const out: Record<number, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.entries(raw as Record<string, unknown>).forEach(([k, v]) => {
    const idx = Number(k);
    const val = Number(v);
    if (Number.isFinite(idx) && Number.isFinite(val)) out[idx] = val;
  });
  return out;
};

/**
 * Hidrata el store desde un `design_payload` de MySQL o desde un archivo `.ansp`.
 */
export function hydrateDesignPayloadToStatePatch(
  rawDesign: any,
  ctx: HydrateCatalogContext,
  options?: { clearDerived?: boolean }
) {
  const clearDerived = options?.clearDerived !== false;
  const incoming = rawDesign && typeof rawDesign === 'object' ? rawDesign : {};
  const mode: TopologyMode =
    String(incoming.topologyMode || '').toUpperCase() === 'PMP' ? 'PMP' : 'PTP_MULTIHOP';

  const rawSites: SiteConfig[] =
    Array.isArray(incoming.sites) && incoming.sites.length >= 2
      ? incoming.sites
      : [
          incoming.siteA || { name: '', lat: null, lon: null, height_m: 24.0 },
          incoming.siteB || { name: '', lat: null, lon: null, height_m: 30.0 },
        ];
  const graph = normalizePtpGraph(rawSites, incoming.nodes, incoming.hops);
  const hopIdx = Math.min(Math.max(0, Number(incoming.activeHopIndex) || 0), Math.max(0, graph.hops.length - 1));

  const snaps = incoming.equipmentSnapshots || {};
  const rAId = resolveEquipmentId(ctx.radios, incoming.selectedRadioAId, snaps.radioA, ctx.fallbackRadioId);
  const rBId = resolveEquipmentId(ctx.radios, incoming.selectedRadioBId, snaps.radioB, rAId);
  const aAId = resolveEquipmentId(ctx.antennas, incoming.selectedAntennaAId, snaps.antennaA, ctx.fallbackAntennaId);
  const aBId = resolveEquipmentId(ctx.antennas, incoming.selectedAntennaBId, snaps.antennaB, aAId);
  const symmetric = incoming.symmetricEquipment !== undefined ? Boolean(incoming.symmetricEquipment) : true;

  const freqGhz = Number(incoming.freqGhz) || 5.8;
  const factorK = Number(incoming.factorK) || 1.333;
  const samples = Number(incoming.samples) || 256;
  const smoothing = incoming.smoothing !== undefined ? Boolean(incoming.smoothing) : true;
  const txPowerDbm = Number.isFinite(Number(incoming.txPowerDbm)) ? Number(incoming.txPowerDbm) : 24.0;
  const channelMhz = Number(incoming.channelMhz) || 80;
  const requiredCapacityMbps = Number(incoming.requiredCapacityMbps) || 500.0;
  const additionalLossesDb = Number.isFinite(Number(incoming.additionalLossesDb))
    ? Number(incoming.additionalLossesDb)
    : 2.0;
  const rxSensitivityDbm = Number.isFinite(Number(incoming.rxSensitivityDbm))
    ? Number(incoming.rxSensitivityDbm)
    : -86.0;
  const minFadeMarginDb = Number.isFinite(Number(incoming.minFadeMarginDb))
    ? Number(incoming.minFadeMarginDb)
    : 28.0;
  const selectedMcsMode = typeof incoming.selectedMcsMode === 'string' ? incoming.selectedMcsMode : null;

  const hopEquipmentByIndex: Record<number, HopEquipmentConfig> = {};
  if (incoming.hopEquipmentByIndex && typeof incoming.hopEquipmentByIndex === 'object') {
    Object.entries(incoming.hopEquipmentByIndex).forEach(([k, val]: [string, any]) => {
      if (!val || typeof val !== 'object') return;
      const idx = Number(k);
      if (!Number.isFinite(idx)) return;
      const eqSnaps = val.equipmentSnapshots || {};
      const eqSym = val.symmetric !== undefined ? Boolean(val.symmetric) : symmetric;
      const eqRA = resolveEquipmentId(ctx.radios, val.radioAId, eqSnaps.radioA, rAId);
      const eqRB = eqSym ? eqRA : resolveEquipmentId(ctx.radios, val.radioBId, eqSnaps.radioB, rBId);
      const eqAA = resolveEquipmentId(ctx.antennas, val.antennaAId, eqSnaps.antennaA, aAId);
      const eqAB = eqSym ? eqAA : resolveEquipmentId(ctx.antennas, val.antennaBId, eqSnaps.antennaB, aBId);
      hopEquipmentByIndex[idx] = {
        radioAId: eqRA,
        radioBId: eqRB,
        antennaAId: eqAA,
        antennaBId: eqAB,
        symmetric: eqSym,
        freqGhz: Number(val.freqGhz) || freqGhz,
        factorK: Number(val.factorK) || factorK,
        samples: Number(val.samples) || samples,
        smoothing: val.smoothing !== undefined ? Boolean(val.smoothing) : smoothing,
        txPowerDbm: Number.isFinite(Number(val.txPowerDbm)) ? Number(val.txPowerDbm) : txPowerDbm,
        channelMhz: Number(val.channelMhz) || channelMhz,
        requiredCapacityMbps: Number(val.requiredCapacityMbps) || requiredCapacityMbps,
        additionalLossesDb: Number.isFinite(Number(val.additionalLossesDb)) ? Number(val.additionalLossesDb) : additionalLossesDb,
        rxSensitivityDbm: Number.isFinite(Number(val.rxSensitivityDbm)) ? Number(val.rxSensitivityDbm) : rxSensitivityDbm,
        minFadeMarginDb: Number.isFinite(Number(val.minFadeMarginDb)) ? Number(val.minFadeMarginDb) : minFadeMarginDb,
        selectedMcsMode: typeof val.selectedMcsMode === 'string' ? val.selectedMcsMode : selectedMcsMode,
      };
    });
  }
  if (!hopEquipmentByIndex[hopIdx]) {
    hopEquipmentByIndex[hopIdx] = {
      radioAId: rAId,
      radioBId: symmetric ? rAId : rBId,
      antennaAId: aAId,
      antennaBId: symmetric ? aAId : aBId,
      symmetric,
      freqGhz,
      factorK,
      samples,
      smoothing,
      txPowerDbm,
      channelMhz,
      requiredCapacityMbps,
      additionalLossesDb,
      rxSensitivityDbm,
      minFadeMarginDb,
      selectedMcsMode,
    };
  }

  const hopObstaclesByIndex: Record<number, HopObstacleConfig> = {};
  if (incoming.hopObstaclesByIndex && typeof incoming.hopObstaclesByIndex === 'object') {
    Object.entries(incoming.hopObstaclesByIndex).forEach(([k, val]: [string, any]) => {
      const idx = Number(k);
      if (!Number.isFinite(idx) || !val || typeof val !== 'object') return;
      hopObstaclesByIndex[idx] = {
        obstacles: Array.isArray(val.obstacles) ? val.obstacles : [],
        exclusionZones: Array.isArray(val.exclusionZones) ? val.exclusionZones : [],
        pointTreeOverrides: toNumericOverrides(val.pointTreeOverrides),
        pointBuildingOverrides: toNumericOverrides(val.pointBuildingOverrides),
      };
    });
  } else {
    hopObstaclesByIndex[hopIdx] = {
      obstacles: Array.isArray(incoming.obstacles) ? incoming.obstacles : [],
      exclusionZones: Array.isArray(incoming.exclusionZones) ? incoming.exclusionZones : [],
      pointTreeOverrides: toNumericOverrides(incoming.pointTreeOverrides),
      pointBuildingOverrides: toNumericOverrides(incoming.pointBuildingOverrides),
    };
  }

  const pmpAp: SiteConfig = incoming.pmpAp || {
    name: 'Estación Base (AP)',
    lat: null,
    lon: null,
    height_m: 30.0,
  };
  const pmpCpes: PmpCpeNode[] =
    Array.isArray(incoming.pmpCpes) && incoming.pmpCpes.length > 0
      ? incoming.pmpCpes.map((c: any, idx: number) => ({
          id: String(c?.id || `cpe_${idx}`),
          name: typeof c?.name === 'string' ? c.name : `Nodo ${idx + 1}`,
          lat: toNullableCoord(c?.lat, -90, 90),
          lon: toNullableCoord(c?.lon, -180, 180),
          height_m: toClampedNumber(c?.height_m, 15.0, 0, 2000),
          radio_id: resolveEquipmentId(ctx.radios, c?.radio_id, c?.radioSnapshot, null),
          antenna_id: resolveEquipmentId(ctx.antennas, c?.antenna_id, c?.antennaSnapshot, null),
        }))
      : [
          { id: 'cpe_init_b', name: 'Nodo B', lat: null, lon: null, height_m: 15.0, radio_id: null, antenna_id: null },
          { id: 'cpe_init_c', name: 'Nodo C', lat: null, lon: null, height_m: 15.0, radio_id: null, antenna_id: null },
        ];
  const activeCpe = pmpCpes.find((c) => c.id === incoming.activeCpeId) || pmpCpes[0];
  const activeEq = hopEquipmentByIndex[hopIdx];
  const activeObs = hopObstaclesByIndex[hopIdx] || {
    obstacles: Array.isArray(incoming.obstacles) ? incoming.obstacles : [],
    exclusionZones: Array.isArray(incoming.exclusionZones) ? incoming.exclusionZones : [],
    pointTreeOverrides: toNumericOverrides(incoming.pointTreeOverrides),
    pointBuildingOverrides: toNumericOverrides(incoming.pointBuildingOverrides),
  };

  const hopEndpoints = getHopEndpoints(graph.nodes, graph.hops, hopIdx);
  const siteA: SiteConfig =
    mode === 'PMP'
      ? pmpAp
      : {
          name: hopEndpoints.fromNode.name,
          lat: hopEndpoints.fromNode.lat,
          lon: hopEndpoints.fromNode.lon,
          height_m: hopEndpoints.fromNode.height_m,
        };
  const siteB: SiteConfig =
    mode === 'PMP'
      ? {
          name: activeCpe.name,
          lat: activeCpe.lat,
          lon: activeCpe.lon,
          height_m: activeCpe.height_m,
        }
      : {
          name: hopEndpoints.toNode.name,
          lat: hopEndpoints.toNode.lat,
          lon: hopEndpoints.toNode.lon,
          height_m: hopEndpoints.toNode.height_m,
        };

  return {
    topologyMode: mode,
    sites: graph.sites,
    nodes: graph.nodes,
    hops: graph.hops,
    activeHopIndex: hopIdx,
    siteA,
    siteB,
    pmpAp,
    pmpCpes,
    activeCpeId: activeCpe.id,
    freqGhz: activeEq.freqGhz ?? freqGhz,
    factorK: activeEq.factorK ?? factorK,
    samples: activeEq.samples ?? samples,
    smoothing: activeEq.smoothing ?? smoothing,
    selectedRadioAId: activeEq.radioAId,
    selectedRadioBId: activeEq.radioBId,
    selectedAntennaAId: activeEq.antennaAId,
    selectedAntennaBId: activeEq.antennaBId,
    symmetricEquipment: activeEq.symmetric,
    hopEquipmentByIndex,
    hopObstaclesByIndex,
    txPowerDbm: activeEq.txPowerDbm ?? txPowerDbm,
    channelMhz: activeEq.channelMhz ?? channelMhz,
    requiredCapacityMbps: activeEq.requiredCapacityMbps ?? requiredCapacityMbps,
    additionalLossesDb: activeEq.additionalLossesDb ?? additionalLossesDb,
    rxSensitivityDbm: activeEq.rxSensitivityDbm ?? rxSensitivityDbm,
    minFadeMarginDb: activeEq.minFadeMarginDb ?? minFadeMarginDb,
    selectedMcsMode: activeEq.selectedMcsMode ?? selectedMcsMode,
    obstacles: activeObs.obstacles,
    exclusionZones: activeObs.exclusionZones,
    pointTreeOverrides: activeObs.pointTreeOverrides,
    pointBuildingOverrides: activeObs.pointBuildingOverrides,
    eeProject: typeof incoming.eeProject === 'string' && incoming.eeProject.trim()
      ? incoming.eeProject.trim()
      : 'proyecto-radio-enlace',
    history: [],
    selectedSampleIndex: null,
    profile: clearDerived ? null : (incoming.profile || null),
    budget: clearDerived ? null : (incoming.budget || null),
    hopProfilesByIndex: clearDerived ? {} : (incoming.hopProfilesByIndex || {}),
    hopBudgetsByIndex: clearDerived ? {} : (incoming.hopBudgetsByIndex || {}),
    chainProfile: clearDerived ? null : (incoming.chainProfile || null),
    chainBudget: clearDerived ? null : (incoming.chainBudget || null),
    pmpResults: clearDerived ? null : (incoming.pmpResults || null),
    profileError: null,
    budgetError: null,
    chainError: null,
    pmpError: null,
  };
}

/** Construye un archivo `.ansp` portátil reutilizando el traductor único. */
export function buildAnspProjectFile(
  state: DesignStateSource & {
    profile?: any;
    budget?: any;
    chainProfile?: any;
    chainBudget?: any;
    pmpResults?: any;
    hopProfilesByIndex?: any;
    hopBudgetsByIndex?: any;
  },
  customProjectName?: string
): AnsProjectFile {
  const pureDesign = extractPureDesignPayload(state);
  const projectName = (customProjectName || buildDefaultProjectName(state)).trim();
  return {
    format: 'ANSLINKS_PROJECT',
    version: DEFAULT_PROJECT_SCHEMA_VERSION,
    saved_at: new Date().toISOString(),
    project_name: projectName,
    state: {
      ...(pureDesign as any),
      profile: state.profile ?? null,
      budget: state.budget ?? null,
      chainProfile: state.chainProfile ?? null,
      chainBudget: state.chainBudget ?? null,
      pmpResults: state.pmpResults ?? null,
      hopProfilesByIndex: state.hopProfilesByIndex ?? {},
      hopBudgetsByIndex: state.hopBudgetsByIndex ?? {},
    },
  };
}
