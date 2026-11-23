import {
  Antenna,
  ChainProfileResponse,
  HopEquipmentConfig,
  HopObstacleConfig,
  hasValidSiteCoords,
  ProfileResponse,
  PtpHopEdge,
  Radio,
  ResolvedHopEquipmentConfig,
  RFBudgetResponse,
  SiteConfig,
} from '../../types';

// Retorna la frecuencia central en GHz según el rango de operación del radio.
export function getRadioDefaultFreq(radio?: Radio): number {
  const lo = radio?.frec_min_ghz;
  const hi = radio?.frec_max_ghz;
  if (lo !== undefined && lo !== null && hi !== undefined && hi !== null) {
    return Math.round(((Number(lo) + Number(hi)) / 2) * 100) / 100;
  }
  return 5.8;
}

// Devuelve los anchos de canal en MHz soportados por el equipo de radio.
export function getRadioChannelOptions(radio?: Radio): number[] {
  const raw = radio?.anchos_banda_mhz;
  if (Array.isArray(raw) && raw.length > 0) {
    const valid = Array.from(
      new Set(raw.map((x) => Math.round(Number(x))).filter((x) => Number.isFinite(x) && x > 0))
    ).sort((a, b) => a - b);
    if (valid.length > 0) return valid;
  }
  return [20, 40, 80, 160];
}

// Extrae el valor numérico de umbral de sensibilidad para una entrada de modulación.
export function extractRxThresholdValue(
  entry: any,
  field: 'mcs_min' | 'mcs_max' = 'mcs_min'
): number | null {
  if (entry === undefined || entry === null) return null;
  if (typeof entry === 'number' && Number.isFinite(entry)) {
    return field === 'mcs_min' ? entry : Math.round((entry + 39.0) * 10) / 10;
  }
  if (typeof entry === 'object') {
    const val = Number(entry[field] ?? (field === 'mcs_min' ? entry.mcs?.MCS0 : entry.mcs?.MCS13));
    if (Number.isFinite(val)) return val;
  }
  const num = Number(entry);
  return Number.isFinite(num) ? num : null;
}

// Determina la sensibilidad umbral en dBm para un radio y canal determinado.
export function getRadioRxSensitivity(radio?: Radio, channelMhz: number = 80): number {
  const sensMap = radio?.sensibilidad_rx_dbm;
  if (sensMap && typeof sensMap === 'object') {
    const direct = extractRxThresholdValue(sensMap[String(Math.round(channelMhz))], 'mcs_min');
    if (direct !== null) return direct;

    const keys = Object.keys(sensMap)
      .map((k) => Number(k))
      .filter((k) => Number.isFinite(k) && k > 0)
      .sort((a, b) => a - b);
    if (keys.length > 0) {
      let closestKey = keys[0];
      let minDiff = Math.abs(keys[0] - channelMhz);
      for (const k of keys) {
        const diff = Math.abs(k - channelMhz);
        if (diff < minDiff) {
          minDiff = diff;
          closestKey = k;
        }
      }
      const val = extractRxThresholdValue(sensMap[String(closestKey)], 'mcs_min');
      if (val !== null) return val;
    }
  }
  return channelMhz >= 160 ? -83.0 : -86.0;
}

// Construye la configuración RF y de equipos predeterminada e independiente para un salto nuevo o no editado.
export function buildDefaultHopEquipment(
  radios: Radio[] = [],
  antennas: Antenna[] = []
): ResolvedHopEquipmentConfig {
  const defaultRadio = radios.length > 0 ? radios[0] : undefined;
  const defaultAntenna = antennas.length > 0 ? antennas[0] : undefined;
  const radioId = defaultRadio ? defaultRadio.id : null;
  const antennaId = defaultAntenna ? defaultAntenna.id : null;
  const freqGhz = defaultRadio ? getRadioDefaultFreq(defaultRadio) : 6.14;
  const txPowerDbm = defaultRadio?.tx_power_dbm ?? 28.0;
  const chOpts = getRadioChannelOptions(defaultRadio);
  const channelMhz = chOpts.includes(80)
    ? 80
    : chOpts[Math.min(2, chOpts.length - 1)] || 80;
  const rxSensitivityDbm = getRadioRxSensitivity(defaultRadio, channelMhz);

  return {
    radioAId: radioId,
    radioBId: radioId,
    antennaAId: antennaId,
    antennaBId: antennaId,
    symmetric: true,
    freqGhz,
    factorK: 1.333,
    samples: 256,
    smoothing: true,
    txPowerDbm,
    channelMhz,
    requiredCapacityMbps: 500.0,
    additionalLossesDb: 2.0,
    rxSensitivityDbm,
    minFadeMarginDb: 28.0,
    selectedMcsMode: null,
  };
}

// Extrae una instantánea completa de los parámetros RF y de equipos activos del salto en pantalla.
export function extractCurrentHopEquipment(state: {
  selectedRadioAId: number | null;
  selectedRadioBId: number | null;
  selectedAntennaAId: number | null;
  selectedAntennaBId: number | null;
  symmetricEquipment: boolean;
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
  selectedMcsMode?: string | null;
}): ResolvedHopEquipmentConfig {
  return {
    radioAId: state.selectedRadioAId,
    radioBId: state.symmetricEquipment ? state.selectedRadioAId : state.selectedRadioBId,
    antennaAId: state.selectedAntennaAId,
    antennaBId: state.symmetricEquipment ? state.selectedAntennaAId : state.selectedAntennaBId,
    symmetric: state.symmetricEquipment,
    freqGhz: state.freqGhz,
    factorK: state.factorK,
    samples: state.samples,
    smoothing: state.smoothing,
    txPowerDbm: state.txPowerDbm,
    channelMhz: state.channelMhz,
    requiredCapacityMbps: state.requiredCapacityMbps,
    additionalLossesDb: state.additionalLossesDb,
    rxSensitivityDbm: state.rxSensitivityDbm,
    minFadeMarginDb: state.minFadeMarginDb,
    selectedMcsMode: state.selectedMcsMode ?? null,
  };
}

// Resuelve la configuración completa e independiente de equipos y parámetros RF para un salto específico.
export function resolveHopEquipment(
  state: {
    hopEquipmentByIndex?: Record<number, HopEquipmentConfig>;
    radios?: Radio[];
    antennas?: Antenna[];
    selectedRadioAId?: number | null;
    selectedRadioBId?: number | null;
    selectedAntennaAId?: number | null;
    selectedAntennaBId?: number | null;
    symmetricEquipment?: boolean;
    freqGhz?: number;
    factorK?: number;
    samples?: number;
    smoothing?: boolean;
    txPowerDbm?: number;
    channelMhz?: number;
    requiredCapacityMbps?: number;
    additionalLossesDb?: number;
    rxSensitivityDbm?: number;
    minFadeMarginDb?: number;
  },
  hopIndex: number
): ResolvedHopEquipmentConfig {
  const radios = state.radios || [];
  const antennas = state.antennas || [];
  const defaults = buildDefaultHopEquipment(radios, antennas);
  const custom = state.hopEquipmentByIndex?.[hopIndex];

  if (!custom) {
    return defaults;
  }

  const symmetric = custom.symmetric !== undefined ? custom.symmetric : defaults.symmetric;
  const radioAId =
    custom.radioAId !== undefined && custom.radioAId !== null
      ? custom.radioAId
      : defaults.radioAId;
  const radioBId = symmetric
    ? radioAId
    : custom.radioBId !== undefined && custom.radioBId !== null
    ? custom.radioBId
    : radioAId;
  const antennaAId =
    custom.antennaAId !== undefined && custom.antennaAId !== null
      ? custom.antennaAId
      : defaults.antennaAId;
  const antennaBId = symmetric
    ? antennaAId
    : custom.antennaBId !== undefined && custom.antennaBId !== null
    ? custom.antennaBId
    : antennaAId;

  const radioAObj = radios.find((r) => r.id === radioAId);
  const radioBObj = radios.find((r) => r.id === radioBId) || radioAObj;

  const freqGhz =
    typeof custom.freqGhz === 'number' && Number.isFinite(custom.freqGhz)
      ? custom.freqGhz
      : radioAObj
      ? getRadioDefaultFreq(radioAObj)
      : defaults.freqGhz;

  const txPowerDbm =
    typeof custom.txPowerDbm === 'number' && Number.isFinite(custom.txPowerDbm)
      ? custom.txPowerDbm
      : (radioAObj?.tx_power_dbm ?? defaults.txPowerDbm);

  const chOpts = getRadioChannelOptions(radioAObj);
  const defaultCh = chOpts.includes(80) ? 80 : chOpts[Math.min(2, chOpts.length - 1)] || 80;
  const channelMhz =
    typeof custom.channelMhz === 'number' && Number.isFinite(custom.channelMhz)
      ? custom.channelMhz
      : defaultCh;

  const factorK =
    typeof custom.factorK === 'number' && Number.isFinite(custom.factorK)
      ? custom.factorK
      : defaults.factorK;
  const samples =
    typeof custom.samples === 'number' && Number.isFinite(custom.samples)
      ? custom.samples
      : defaults.samples;
  const smoothing =
    typeof custom.smoothing === 'boolean' ? custom.smoothing : defaults.smoothing;
  const requiredCapacityMbps =
    typeof custom.requiredCapacityMbps === 'number' && Number.isFinite(custom.requiredCapacityMbps)
      ? custom.requiredCapacityMbps
      : defaults.requiredCapacityMbps;
  const additionalLossesDb =
    typeof custom.additionalLossesDb === 'number' && Number.isFinite(custom.additionalLossesDb)
      ? custom.additionalLossesDb
      : defaults.additionalLossesDb;
  const minFadeMarginDb =
    typeof custom.minFadeMarginDb === 'number' && Number.isFinite(custom.minFadeMarginDb)
      ? custom.minFadeMarginDb
      : defaults.minFadeMarginDb;

  const sensA = getRadioRxSensitivity(radioAObj, channelMhz);
  const sensB = radioBObj ? getRadioRxSensitivity(radioBObj, channelMhz) : sensA;
  const rxSensitivityDbm = Math.max(sensA, sensB);

  return {
    radioAId,
    radioBId,
    antennaAId,
    antennaBId,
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
    selectedMcsMode: typeof custom.selectedMcsMode === 'string' ? custom.selectedMcsMode : null,
  };
}

// Crea una configuración vacía de arborización, edificaciones, obstáculos y exclusiones para un salto.
export function createEmptyHopObstacles(): HopObstacleConfig {
  return {
    obstacles: [],
    exclusionZones: [],
    pointTreeOverrides: {},
    pointBuildingOverrides: {},
  };
}

// Extrae la configuración actual de árboles, edificios, obstáculos y exclusiones del salto activo.
export function extractCurrentHopObstacles(state: {
  obstacles: HopObstacleConfig['obstacles'];
  exclusionZones: HopObstacleConfig['exclusionZones'];
  pointTreeOverrides: HopObstacleConfig['pointTreeOverrides'];
  pointBuildingOverrides: HopObstacleConfig['pointBuildingOverrides'];
}): HopObstacleConfig {
  return {
    obstacles: [...(state.obstacles || [])],
    exclusionZones: [...(state.exclusionZones || [])],
    pointTreeOverrides: { ...(state.pointTreeOverrides || {}) },
    pointBuildingOverrides: { ...(state.pointBuildingOverrides || {}) },
  };
}

// Resuelve la configuración independiente de árboles, edificios, obstáculos y exclusiones de un salto.
export function resolveHopObstacles(
  state: {
    hopObstaclesByIndex?: Record<number, HopObstacleConfig>;
  },
  hopIndex: number
): HopObstacleConfig {
  const custom = state.hopObstaclesByIndex?.[hopIndex];
  if (!custom) return createEmptyHopObstacles();
  return {
    obstacles: Array.isArray(custom.obstacles) ? [...custom.obstacles] : [],
    exclusionZones: Array.isArray(custom.exclusionZones) ? [...custom.exclusionZones] : [],
    pointTreeOverrides:
      custom.pointTreeOverrides && typeof custom.pointTreeOverrides === 'object'
        ? { ...custom.pointTreeOverrides }
        : {},
    pointBuildingOverrides:
      custom.pointBuildingOverrides && typeof custom.pointBuildingOverrides === 'object'
        ? { ...custom.pointBuildingOverrides }
        : {},
  };
}

// Reindexa los mapas por salto (equipos, obstáculos, perfiles y presupuestos) emparejando por ID de salto.
export function reindexHopMapsByHopIds(
  oldHops: PtpHopEdge[],
  nextHops: PtpHopEdge[],
  oldEquipmentMap: Record<number, HopEquipmentConfig> = {},
  oldObstaclesMap: Record<number, HopObstacleConfig> = {},
  oldProfilesMap: Record<number, ProfileResponse | null> = {},
  oldBudgetsMap: Record<number, RFBudgetResponse | null> = {}
): {
  hopEquipmentByIndex: Record<number, HopEquipmentConfig>;
  hopObstaclesByIndex: Record<number, HopObstacleConfig>;
  hopProfilesByIndex: Record<number, ProfileResponse | null>;
  hopBudgetsByIndex: Record<number, RFBudgetResponse | null>;
} {
  const hopEquipmentByIndex: Record<number, HopEquipmentConfig> = {};
  const hopObstaclesByIndex: Record<number, HopObstacleConfig> = {};
  const hopProfilesByIndex: Record<number, ProfileResponse | null> = {};
  const hopBudgetsByIndex: Record<number, RFBudgetResponse | null> = {};

  nextHops.forEach((nextHop, newIdx) => {
    const oldIdx = oldHops.findIndex((h) => h.id === nextHop.id);
    if (oldIdx >= 0) {
      if (oldEquipmentMap[oldIdx]) hopEquipmentByIndex[newIdx] = oldEquipmentMap[oldIdx];
      if (oldObstaclesMap[oldIdx]) hopObstaclesByIndex[newIdx] = oldObstaclesMap[oldIdx];
      if (oldProfilesMap[oldIdx] !== undefined) hopProfilesByIndex[newIdx] = oldProfilesMap[oldIdx];
      if (oldBudgetsMap[oldIdx] !== undefined) hopBudgetsByIndex[newIdx] = oldBudgetsMap[oldIdx];
    }
  });

  return {
    hopEquipmentByIndex,
    hopObstaclesByIndex,
    hopProfilesByIndex,
    hopBudgetsByIndex,
  };
}

// Invalida los perfiles y presupuestos en caché únicamente para los saltos conectados a un nodo cuyas coordenadas cambiaron.
export function invalidateHopCachesForNode(
  hops: PtpHopEdge[],
  nodeId: string,
  profilesMap: Record<number, ProfileResponse | null> = {},
  budgetsMap: Record<number, RFBudgetResponse | null> = {}
): {
  hopProfilesByIndex: Record<number, ProfileResponse | null>;
  hopBudgetsByIndex: Record<number, RFBudgetResponse | null>;
} {
  const hopProfilesByIndex = { ...profilesMap };
  const hopBudgetsByIndex = { ...budgetsMap };

  hops.forEach((h, idx) => {
    if (h.fromNodeId === nodeId || h.toNodeId === nodeId) {
      delete hopProfilesByIndex[idx];
      delete hopBudgetsByIndex[idx];
    }
  });

  return { hopProfilesByIndex, hopBudgetsByIndex };
}

// Sincroniza el perfil actualizado de un salto dentro del resumen chainProfile en memoria.
export function syncActiveHopProfileToChain(
  chainProfile: ChainProfileResponse | null,
  hopIndex: number,
  nextProfile: ProfileResponse | null,
  siteA?: SiteConfig,
  siteB?: SiteConfig
): ChainProfileResponse | null {
  if (!chainProfile || !nextProfile || !Array.isArray(chainProfile.hops)) {
    return chainProfile;
  }
  const hasHop = chainProfile.hops.some((h) => h.hop_index === hopIndex);
  if (!hasHop) return chainProfile;

  const updatedHops = chainProfile.hops.map((h) => {
    if (h.hop_index !== hopIndex) return h;
    return {
      ...h,
      site_from:
        siteA && hasValidSiteCoords(siteA)
          ? { ...h.site_from, name: siteA.name || h.site_from.name, height_m: siteA.height_m }
          : h.site_from,
      site_to:
        siteB && hasValidSiteCoords(siteB)
          ? { ...h.site_to, name: siteB.name || h.site_to.name, height_m: siteB.height_m }
          : h.site_to,
      profile: nextProfile,
    };
  });

  let minClearance = Infinity;
  let anyObstructed = false;
  let anyFresnelWarn = false;

  for (const h of updatedHops) {
    const clr = h.profile?.resumen_despeje?.despeje_minimo_terreno_m ?? 0;
    if (clr < minClearance) minClearance = clr;
    const obsCount = h.profile?.resumen_despeje?.puntos_con_obstruccion ?? 0;
    if (obsCount > 0) anyObstructed = true;
    else if (h.profile?.puntos?.some((p) => typeof p.status === 'string' && p.status.includes('Fresnel'))) {
      anyFresnelWarn = true;
    }
  }

  const estadoGlobal = anyObstructed
    ? 'OBSTRUIDO POR TERRENO / OBSTÁCULOS'
    : anyFresnelWarn
    ? 'INTRUSIÓN EN PRIMERA ZONA DE FRESNEL'
    : 'DESPEJADO EN TODA LA CADENA';

  return {
    ...chainProfile,
    hops: updatedHops,
    despeje_minimo_global_m: Number.isFinite(minClearance) ? Math.round(minClearance * 100) / 100 : 0,
    estado_global: estadoGlobal,
  };
}
