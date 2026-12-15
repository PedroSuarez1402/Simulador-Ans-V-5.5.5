import {
  Antenna,
  HopEquipmentConfig,
  HopObstacleConfig,
  PmpCpeNode,
  Radio,
  SiteConfig,
  TopologyMode,
} from '../../../types';
import { getHopEndpoints, normalizePtpGraph } from '../../../store/helpers/ptpGraphHelpers';
import { buildSanitizedDerivedState } from './derivedStateSanitizer';
import {
  createDefaultPmpCpes,
  DEFAULT_RF_PARAMS,
  DEFAULT_SITE_HEIGHTS,
} from './designDefaults';
import {
  resolveEquipmentId,
  toClampedNumber,
  toNullableCoord,
  toNumericOverrides,
} from './designSanitizers';

export interface HydrateCatalogContext {
  radios: Radio[];
  antennas: Antenna[];
  fallbackRadioId: number | null;
  fallbackAntennaId: number | null;
}

type RawDesignRecord = Record<string, any>;

interface BaseRfDefaults {
  rAId: number | null;
  rBId: number | null;
  aAId: number | null;
  aBId: number | null;
  symmetric: boolean;
  freqGhz: number;
  factorK: number;
  samples: number;
  smoothing: boolean;
  txPowerDbm: number;
  channelMhz: number;
  requiredCapacityMbps: number;
  additionalLossesDb: number;
  rxSensitivityDbm: number;
  minFadeMarginDb: number;
  selectedMcsMode: string | null;
}

function extractBaseRfDefaults(incoming: RawDesignRecord, ctx: HydrateCatalogContext): BaseRfDefaults {
  const snaps = incoming.equipmentSnapshots || {};
  const rAId = resolveEquipmentId(ctx.radios, incoming.selectedRadioAId, snaps.radioA, ctx.fallbackRadioId);
  const rBId = resolveEquipmentId(ctx.radios, incoming.selectedRadioBId, snaps.radioB, rAId);
  const aAId = resolveEquipmentId(ctx.antennas, incoming.selectedAntennaAId, snaps.antennaA, ctx.fallbackAntennaId);
  const aBId = resolveEquipmentId(ctx.antennas, incoming.selectedAntennaBId, snaps.antennaB, aAId);
  const symmetric = incoming.symmetricEquipment !== undefined ? Boolean(incoming.symmetricEquipment) : true;

  return {
    rAId,
    rBId,
    aAId,
    aBId,
    symmetric,
    freqGhz: Number(incoming.freqGhz) || DEFAULT_RF_PARAMS.freqGhz,
    factorK: Number(incoming.factorK) || DEFAULT_RF_PARAMS.factorK,
    samples: Number(incoming.samples) || DEFAULT_RF_PARAMS.samples,
    smoothing: incoming.smoothing !== undefined ? Boolean(incoming.smoothing) : DEFAULT_RF_PARAMS.smoothing,
    txPowerDbm: Number.isFinite(Number(incoming.txPowerDbm))
      ? Number(incoming.txPowerDbm)
      : DEFAULT_RF_PARAMS.txPowerDbm,
    channelMhz: Number(incoming.channelMhz) || DEFAULT_RF_PARAMS.channelMhz,
    requiredCapacityMbps: Number(incoming.requiredCapacityMbps) || DEFAULT_RF_PARAMS.requiredCapacityMbps,
    additionalLossesDb: Number.isFinite(Number(incoming.additionalLossesDb))
      ? Number(incoming.additionalLossesDb)
      : DEFAULT_RF_PARAMS.additionalLossesDb,
    rxSensitivityDbm: Number.isFinite(Number(incoming.rxSensitivityDbm))
      ? Number(incoming.rxSensitivityDbm)
      : DEFAULT_RF_PARAMS.rxSensitivityDbm,
    minFadeMarginDb: Number.isFinite(Number(incoming.minFadeMarginDb))
      ? Number(incoming.minFadeMarginDb)
      : DEFAULT_RF_PARAMS.minFadeMarginDb,
    selectedMcsMode: typeof incoming.selectedMcsMode === 'string' ? incoming.selectedMcsMode : null,
  };
}

function hydrateHopEquipmentMap(
  incoming: RawDesignRecord,
  ctx: HydrateCatalogContext,
  hopIdx: number,
  base: BaseRfDefaults
): Record<number, HopEquipmentConfig> {
  const result: Record<number, HopEquipmentConfig> = {};

  if (incoming.hopEquipmentByIndex && typeof incoming.hopEquipmentByIndex === 'object') {
    Object.entries(incoming.hopEquipmentByIndex).forEach(([k, val]: [string, any]) => {
      if (!val || typeof val !== 'object') return;
      const idx = Number(k);
      if (!Number.isFinite(idx)) return;
      const eqSnaps = val.equipmentSnapshots || {};
      const eqSym = val.symmetric !== undefined ? Boolean(val.symmetric) : base.symmetric;
      const eqRA = resolveEquipmentId(ctx.radios, val.radioAId, eqSnaps.radioA, base.rAId);
      const eqRB = eqSym ? eqRA : resolveEquipmentId(ctx.radios, val.radioBId, eqSnaps.radioB, base.rBId);
      const eqAA = resolveEquipmentId(ctx.antennas, val.antennaAId, eqSnaps.antennaA, base.aAId);
      const eqAB = eqSym ? eqAA : resolveEquipmentId(ctx.antennas, val.antennaBId, eqSnaps.antennaB, base.aBId);

      result[idx] = {
        radioAId: eqRA,
        radioBId: eqRB,
        antennaAId: eqAA,
        antennaBId: eqAB,
        symmetric: eqSym,
        freqGhz: Number(val.freqGhz) || base.freqGhz,
        factorK: Number(val.factorK) || base.factorK,
        samples: Number(val.samples) || base.samples,
        smoothing: val.smoothing !== undefined ? Boolean(val.smoothing) : base.smoothing,
        txPowerDbm: Number.isFinite(Number(val.txPowerDbm)) ? Number(val.txPowerDbm) : base.txPowerDbm,
        channelMhz: Number(val.channelMhz) || base.channelMhz,
        requiredCapacityMbps: Number(val.requiredCapacityMbps) || base.requiredCapacityMbps,
        additionalLossesDb: Number.isFinite(Number(val.additionalLossesDb))
          ? Number(val.additionalLossesDb)
          : base.additionalLossesDb,
        rxSensitivityDbm: Number.isFinite(Number(val.rxSensitivityDbm))
          ? Number(val.rxSensitivityDbm)
          : base.rxSensitivityDbm,
        minFadeMarginDb: Number.isFinite(Number(val.minFadeMarginDb))
          ? Number(val.minFadeMarginDb)
          : base.minFadeMarginDb,
        selectedMcsMode: typeof val.selectedMcsMode === 'string' ? val.selectedMcsMode : base.selectedMcsMode,
      };
    });
  }

  if (!result[hopIdx]) {
    result[hopIdx] = {
      radioAId: base.rAId,
      radioBId: base.symmetric ? base.rAId : base.rBId,
      antennaAId: base.aAId,
      antennaBId: base.symmetric ? base.aAId : base.aBId,
      symmetric: base.symmetric,
      freqGhz: base.freqGhz,
      factorK: base.factorK,
      samples: base.samples,
      smoothing: base.smoothing,
      txPowerDbm: base.txPowerDbm,
      channelMhz: base.channelMhz,
      requiredCapacityMbps: base.requiredCapacityMbps,
      additionalLossesDb: base.additionalLossesDb,
      rxSensitivityDbm: base.rxSensitivityDbm,
      minFadeMarginDb: base.minFadeMarginDb,
      selectedMcsMode: base.selectedMcsMode,
    };
  }

  return result;
}

function hydrateHopObstaclesMap(
  incoming: RawDesignRecord,
  hopIdx: number
): Record<number, HopObstacleConfig> {
  const result: Record<number, HopObstacleConfig> = {};
  if (incoming.hopObstaclesByIndex && typeof incoming.hopObstaclesByIndex === 'object') {
    Object.entries(incoming.hopObstaclesByIndex).forEach(([k, val]: [string, any]) => {
      const idx = Number(k);
      if (!Number.isFinite(idx) || !val || typeof val !== 'object') return;
      result[idx] = {
        obstacles: Array.isArray(val.obstacles) ? val.obstacles : [],
        exclusionZones: Array.isArray(val.exclusionZones) ? val.exclusionZones : [],
        pointTreeOverrides: toNumericOverrides(val.pointTreeOverrides),
        pointBuildingOverrides: toNumericOverrides(val.pointBuildingOverrides),
      };
    });
  } else {
    result[hopIdx] = {
      obstacles: Array.isArray(incoming.obstacles) ? incoming.obstacles : [],
      exclusionZones: Array.isArray(incoming.exclusionZones) ? incoming.exclusionZones : [],
      pointTreeOverrides: toNumericOverrides(incoming.pointTreeOverrides),
      pointBuildingOverrides: toNumericOverrides(incoming.pointBuildingOverrides),
    };
  }
  return result;
}

function hydratePmpCpes(incoming: RawDesignRecord, ctx: HydrateCatalogContext): PmpCpeNode[] {
  if (!Array.isArray(incoming.pmpCpes) || incoming.pmpCpes.length === 0) {
    return createDefaultPmpCpes();
  }
  return incoming.pmpCpes.map((c: any, idx: number) => ({
    id: String(c?.id || `cpe_${idx}`),
    name: typeof c?.name === 'string' ? c.name : `Nodo ${idx + 1}`,
    lat: toNullableCoord(c?.lat, -90, 90),
    lon: toNullableCoord(c?.lon, -180, 180),
    height_m: toClampedNumber(c?.height_m, DEFAULT_SITE_HEIGHTS.pmpCpe, 0, 2000),
    radio_id: resolveEquipmentId(ctx.radios, c?.radio_id, c?.radioSnapshot, null),
    antenna_id: resolveEquipmentId(ctx.antennas, c?.antenna_id, c?.antennaSnapshot, null),
  }));
}

/**
 * Hidrata el store desde un `design_payload` de MySQL o desde un archivo `.ansp`.
 */
export function hydrateDesignPayloadToStatePatch(
  rawDesign: unknown,
  ctx: HydrateCatalogContext,
  options?: { clearDerived?: boolean }
) {
  const clearDerived = options?.clearDerived !== false;
  const incoming: RawDesignRecord = rawDesign && typeof rawDesign === 'object' ? (rawDesign as RawDesignRecord) : {};
  const mode: TopologyMode =
    String(incoming.topologyMode || '').toUpperCase() === 'PMP' ? 'PMP' : 'PTP_MULTIHOP';

  const rawSites: SiteConfig[] =
    Array.isArray(incoming.sites) && incoming.sites.length >= 2
      ? incoming.sites
      : [
          incoming.siteA || { name: '', lat: null, lon: null, height_m: DEFAULT_SITE_HEIGHTS.siteA },
          incoming.siteB || { name: '', lat: null, lon: null, height_m: DEFAULT_SITE_HEIGHTS.siteB },
        ];
  const graph = normalizePtpGraph(rawSites, incoming.nodes, incoming.hops);
  const hopIdx = Math.min(Math.max(0, Number(incoming.activeHopIndex) || 0), Math.max(0, graph.hops.length - 1));

  const baseRf = extractBaseRfDefaults(incoming, ctx);
  const hopEquipmentByIndex = hydrateHopEquipmentMap(incoming, ctx, hopIdx, baseRf);
  const hopObstaclesByIndex = hydrateHopObstaclesMap(incoming, hopIdx);

  const pmpAp: SiteConfig = incoming.pmpAp || {
    name: 'Estación Base (AP)',
    lat: null,
    lon: null,
    height_m: DEFAULT_SITE_HEIGHTS.pmpAp,
  };
  const pmpCpes = hydratePmpCpes(incoming, ctx);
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
    freqGhz: activeEq.freqGhz ?? baseRf.freqGhz,
    factorK: activeEq.factorK ?? baseRf.factorK,
    samples: activeEq.samples ?? baseRf.samples,
    smoothing: activeEq.smoothing ?? baseRf.smoothing,
    selectedRadioAId: activeEq.radioAId,
    selectedRadioBId: activeEq.radioBId,
    selectedAntennaAId: activeEq.antennaAId,
    selectedAntennaBId: activeEq.antennaBId,
    symmetricEquipment: activeEq.symmetric,
    hopEquipmentByIndex,
    hopObstaclesByIndex,
    txPowerDbm: activeEq.txPowerDbm ?? baseRf.txPowerDbm,
    channelMhz: activeEq.channelMhz ?? baseRf.channelMhz,
    requiredCapacityMbps: activeEq.requiredCapacityMbps ?? baseRf.requiredCapacityMbps,
    additionalLossesDb: activeEq.additionalLossesDb ?? baseRf.additionalLossesDb,
    rxSensitivityDbm: activeEq.rxSensitivityDbm ?? baseRf.rxSensitivityDbm,
    minFadeMarginDb: activeEq.minFadeMarginDb ?? baseRf.minFadeMarginDb,
    selectedMcsMode: activeEq.selectedMcsMode ?? baseRf.selectedMcsMode,
    obstacles: activeObs.obstacles,
    exclusionZones: activeObs.exclusionZones,
    pointTreeOverrides: activeObs.pointTreeOverrides,
    pointBuildingOverrides: activeObs.pointBuildingOverrides,
    eeProject:
      typeof incoming.eeProject === 'string' && incoming.eeProject.trim()
        ? incoming.eeProject.trim()
        : 'proyecto-radio-enlace',
    history: [],
    selectedSampleIndex: null,
    ...buildSanitizedDerivedState(incoming, mode, graph.hops.length, hopIdx, clearDerived),
    profileError: null,
    budgetError: null,
    chainError: null,
    pmpError: null,
    pendingHopsProgress: null,
  };
}
