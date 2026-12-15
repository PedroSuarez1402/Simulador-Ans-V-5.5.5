import {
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
import {
  CloudDesignHopEquipment,
  CloudDesignHopObstacles,
  CloudDesignPayload,
  CloudDesignPmpCpe,
} from '../types/cloudProjectTypes';
import { DEFAULT_RF_PARAMS, DEFAULT_SITE_HEIGHTS } from './designDefaults';
import {
  buildEquipmentSnapshot,
  buildEquipmentSnapshots,
  sanitizeExclusions,
  sanitizeNumericOverrides,
  sanitizeObstacles,
  sanitizeSite,
  toClampedNumber,
  toNullableCoord,
} from './designSanitizers';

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

/** Genera un nombre sugerido legible a partir de la topología actual. */
export function buildDefaultProjectName(
  state: Pick<DesignStateSource, 'topologyMode' | 'pmpAp' | 'hops' | 'nodes' | 'siteA' | 'siteB'>
): string {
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

function buildActiveHopEquipment(state: DesignStateSource): HopEquipmentConfig {
  const effectiveSym = Boolean(state.symmetricEquipment);
  return {
    radioAId: state.selectedRadioAId ?? null,
    radioBId: effectiveSym ? (state.selectedRadioAId ?? null) : (state.selectedRadioBId ?? null),
    antennaAId: state.selectedAntennaAId ?? null,
    antennaBId: effectiveSym ? (state.selectedAntennaAId ?? null) : (state.selectedAntennaBId ?? null),
    symmetric: effectiveSym,
    freqGhz: toClampedNumber(state.freqGhz, DEFAULT_RF_PARAMS.freqGhz, 0.01, 200),
    factorK: toClampedNumber(state.factorK, DEFAULT_RF_PARAMS.factorK, 0.1, 10),
    samples: Math.round(toClampedNumber(state.samples, DEFAULT_RF_PARAMS.samples, 10, 5000)),
    smoothing: Boolean(state.smoothing),
    txPowerDbm: Number.isFinite(Number(state.txPowerDbm))
      ? Number(state.txPowerDbm)
      : DEFAULT_RF_PARAMS.txPowerDbm,
    channelMhz: Math.max(1, Math.round(Number(state.channelMhz) || DEFAULT_RF_PARAMS.channelMhz)),
    requiredCapacityMbps: Math.max(
      0.1,
      Number(state.requiredCapacityMbps) || DEFAULT_RF_PARAMS.requiredCapacityMbps
    ),
    additionalLossesDb: Math.max(
      0,
      Number.isFinite(Number(state.additionalLossesDb))
        ? Number(state.additionalLossesDb)
        : DEFAULT_RF_PARAMS.additionalLossesDb
    ),
    rxSensitivityDbm: Number.isFinite(Number(state.rxSensitivityDbm))
      ? Number(state.rxSensitivityDbm)
      : DEFAULT_RF_PARAMS.rxSensitivityDbm,
    minFadeMarginDb: Number.isFinite(Number(state.minFadeMarginDb))
      ? Number(state.minFadeMarginDb)
      : DEFAULT_RF_PARAMS.minFadeMarginDb,
    selectedMcsMode: state.selectedMcsMode ? String(state.selectedMcsMode).slice(0, 60) : null,
  };
}

function serializeHopEquipmentMap(
  state: DesignStateSource,
  activeIdx: number,
  currentHopEq: HopEquipmentConfig
): Record<string, CloudDesignHopEquipment> {
  const mergedHopEqRaw: Record<number, HopEquipmentConfig> = {
    ...(state.hopEquipmentByIndex || {}),
    ...(state.topologyMode !== 'PMP' ? { [activeIdx]: currentHopEq } : {}),
  };

  const result: Record<string, CloudDesignHopEquipment> = {};
  Object.entries(mergedHopEqRaw).forEach(([idxKey, eq]) => {
    if (!eq || typeof eq !== 'object') return;
    const rB = eq.symmetric ? eq.radioAId : eq.radioBId;
    const aB = eq.symmetric ? eq.antennaAId : eq.antennaBId;
    result[String(idxKey)] = {
      radioAId: eq.radioAId ?? null,
      radioBId: rB ?? null,
      antennaAId: eq.antennaAId ?? null,
      antennaBId: aB ?? null,
      symmetric: Boolean(eq.symmetric),
      freqGhz:
        eq.freqGhz !== undefined
          ? toClampedNumber(eq.freqGhz, DEFAULT_RF_PARAMS.freqGhz, 0.01, 200)
          : null,
      factorK:
        eq.factorK !== undefined
          ? toClampedNumber(eq.factorK, DEFAULT_RF_PARAMS.factorK, 0.1, 10)
          : null,
      samples:
        eq.samples !== undefined
          ? Math.round(toClampedNumber(eq.samples, DEFAULT_RF_PARAMS.samples, 10, 5000))
          : null,
      smoothing: eq.smoothing ?? null,
      txPowerDbm: eq.txPowerDbm ?? null,
      channelMhz:
        eq.channelMhz !== undefined
          ? Math.max(1, Math.round(Number(eq.channelMhz) || DEFAULT_RF_PARAMS.channelMhz))
          : null,
      requiredCapacityMbps:
        eq.requiredCapacityMbps !== undefined
          ? Math.max(0.1, Number(eq.requiredCapacityMbps) || DEFAULT_RF_PARAMS.requiredCapacityMbps)
          : null,
      additionalLossesDb:
        eq.additionalLossesDb !== undefined
          ? Math.max(0, Number(eq.additionalLossesDb) || 0)
          : null,
      rxSensitivityDbm: eq.rxSensitivityDbm ?? null,
      minFadeMarginDb: eq.minFadeMarginDb ?? null,
      selectedMcsMode: eq.selectedMcsMode ? String(eq.selectedMcsMode).slice(0, 60) : null,
      equipmentSnapshots: buildEquipmentSnapshots(
        state.radios,
        state.antennas,
        eq.radioAId,
        rB,
        eq.antennaAId,
        aB
      ),
    };
  });
  return result;
}

function serializeHopObstaclesMap(
  state: DesignStateSource,
  activeIdx: number
): Record<string, CloudDesignHopObstacles> {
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

  const result: Record<string, CloudDesignHopObstacles> = {};
  Object.entries(mergedHopObsRaw).forEach(([idxKey, obs]) => {
    if (!obs || typeof obs !== 'object') return;
    result[String(idxKey)] = {
      obstacles: sanitizeObstacles(obs.obstacles),
      exclusionZones: sanitizeExclusions(obs.exclusionZones),
      pointTreeOverrides: sanitizeNumericOverrides(obs.pointTreeOverrides),
      pointBuildingOverrides: sanitizeNumericOverrides(obs.pointBuildingOverrides),
    };
  });
  return result;
}

function serializePmpCpes(state: DesignStateSource): CloudDesignPmpCpe[] {
  return (Array.isArray(state.pmpCpes) ? state.pmpCpes : []).slice(0, 250).map((cpe, idx) => ({
    id: String(cpe?.id || `cpe_${idx}`).slice(0, 80),
    name: (typeof cpe?.name === 'string' ? cpe.name : '').slice(0, 120) || `CPE ${idx + 1}`,
    lat: toNullableCoord(cpe?.lat, -90, 90),
    lon: toNullableCoord(cpe?.lon, -180, 180),
    height_m: toClampedNumber(cpe?.height_m, DEFAULT_SITE_HEIGHTS.pmpCpe, 0, 2000),
    radio_id: cpe?.radio_id ?? null,
    antenna_id: cpe?.antenna_id ?? null,
    radioSnapshot: buildEquipmentSnapshot(state.radios.find((r) => r.id === cpe?.radio_id)),
    antennaSnapshot: buildEquipmentSnapshot(state.antennas.find((a) => a.id === cpe?.antenna_id)),
  }));
}

/**
 * Traduce el estado en memoria de Zustand hacia `design_payload` puro para MySQL.
 * Garantiza exclusión total de perfiles DEM, resultados RF e imágenes embebidas.
 */
export function extractPureDesignPayload(state: DesignStateSource): CloudDesignPayload {
  const activeIdx = Math.max(0, Number(state.activeHopIndex) || 0);
  const effectiveSym = Boolean(state.symmetricEquipment);
  const currentHopEq = buildActiveHopEquipment(state);
  const hopEquipmentByIndex = serializeHopEquipmentMap(state, activeIdx, currentHopEq);
  const hopObstaclesByIndex = serializeHopObstaclesMap(state, activeIdx);
  const pmpCpes = serializePmpCpes(state);

  const rawEe = typeof state.eeProject === 'string' ? state.eeProject.trim() : '';
  const safeEe = rawEe && !rawEe.toLowerCase().startsWith('data:image/') ? rawEe.slice(0, 120) : null;

  return {
    topologyMode: state.topologyMode === 'PMP' ? 'PMP' : 'PTP_MULTIHOP',
    siteA: sanitizeSite(state.siteA, 'Sitio A', DEFAULT_SITE_HEIGHTS.siteA),
    siteB: sanitizeSite(state.siteB, 'Sitio B', DEFAULT_SITE_HEIGHTS.siteB),
    sites: (Array.isArray(state.sites) ? state.sites : [])
      .slice(0, 100)
      .map((s, i) => sanitizeSite(s, `Sitio ${i + 1}`, DEFAULT_SITE_HEIGHTS.site)),
    nodes: (Array.isArray(state.nodes) ? state.nodes : []).slice(0, 100).map((n, i) => ({
      id: String(n?.id || `node_${i}`).slice(0, 80),
      ...sanitizeSite(n, `Nodo ${i + 1}`, DEFAULT_SITE_HEIGHTS.site),
    })),
    hops: (Array.isArray(state.hops) ? state.hops : []).slice(0, 150).map((h, i) => ({
      id: String(h?.id || `hop_${i}`).slice(0, 80),
      fromNodeId: String(h?.fromNodeId || '').slice(0, 80),
      toNodeId: String(h?.toNodeId || '').slice(0, 80),
      fromHeightM:
        h?.fromHeightM !== undefined && h?.fromHeightM !== null
          ? toClampedNumber(h.fromHeightM, DEFAULT_SITE_HEIGHTS.site, 0, 2000)
          : null,
      toHeightM:
        h?.toHeightM !== undefined && h?.toHeightM !== null
          ? toClampedNumber(h.toHeightM, DEFAULT_SITE_HEIGHTS.site, 0, 2000)
          : null,
    })),
    activeHopIndex: activeIdx,
    pmpAp: sanitizeSite(state.pmpAp, 'Estación Base (AP)', DEFAULT_SITE_HEIGHTS.pmpAp),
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
