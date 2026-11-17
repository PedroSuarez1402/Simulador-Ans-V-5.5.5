import {
  HopEquipmentConfig,
  ManualObstacle,
  PmpCpeNode,
  ProfileResponse,
  Radio,
  SiteConfig,
} from '../../types';

// Crea una configuración de sitio en blanco con altura de torre personalizable.
export function createBlankSite(heightM: number = 24.0): SiteConfig {
  return {
    name: '',
    lat: null,
    lon: null,
    height_m: heightM,
  };
}

// Crea un nodo CPE para sectores multipunto con identificador único y nombre alfabético.
export function createBlankCpeNode(
  index: number,
  custom?: Partial<PmpCpeNode>
): PmpCpeNode {
  const letter = String.fromCharCode(66 + Math.max(0, index));
  return {
    id: custom?.id || `cpe_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
    name: custom?.name ?? `Nodo ${letter}`,
    lat: custom?.lat ?? null,
    lon: custom?.lon ?? null,
    height_m: custom?.height_m ?? 15.0,
    radio_id: custom?.radio_id ?? null,
    antenna_id: custom?.antenna_id ?? null,
  };
}

// Valida si un nodo CPE posee coordenadas geográficas finitas y en rango válido.
export function hasValidCpeCoords(
  cpe?: PmpCpeNode | null
): cpe is PmpCpeNode & { lat: number; lon: number } {
  if (!cpe) return false;
  return (
    typeof cpe.lat === 'number' &&
    Number.isFinite(cpe.lat) &&
    cpe.lat >= -90 &&
    cpe.lat <= 90 &&
    typeof cpe.lon === 'number' &&
    Number.isFinite(cpe.lon) &&
    cpe.lon >= -180 &&
    cpe.lon <= 180
  );
}

// Transforma la información de un nodo CPE al formato estándar SiteConfig.
export function cpeToSiteConfig(cpe?: PmpCpeNode | null): SiteConfig {
  if (!cpe) return createBlankSite(15.0);
  return {
    name: cpe.name,
    lat: cpe.lat,
    lon: cpe.lon,
    height_m: cpe.height_m,
  };
}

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
    if (direct !== null) {
      return direct;
    }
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
    const fresnel60 = 0.60 * f1;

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

    if (clearance < minClearance) {
      minClearance = clearance;
    }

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

// Provee objeto de radio secundario con fallback automático al primario.
export function radioBObjFallback(rB?: Radio, rA?: Radio): Radio | undefined {
  return rB || rA;
}

// Nodos CPE predeterminados de inicialización del sector multipunto.
export const initialCpe1 = createBlankCpeNode(0, { id: 'cpe_init_b', name: 'Nodo B' });
export const initialCpe2 = createBlankCpeNode(1, { id: 'cpe_init_c', name: 'Nodo C' });

// Snapshot y límite del historial de acciones del mapa
export interface MapHistorySnapshot {
  sites: SiteConfig[];
  siteA: SiteConfig;
  siteB: SiteConfig;
  pmpAp: SiteConfig;
  pmpCpes: PmpCpeNode[];
  activeHopIndex?: number;
  activeCpeId?: string;
}

export function pushMapHistorySnapshot(
  currentHistory: MapHistorySnapshot[] = [],
  state: {
    sites: SiteConfig[];
    siteA: SiteConfig;
    siteB: SiteConfig;
    pmpAp: SiteConfig;
    pmpCpes: PmpCpeNode[];
    activeHopIndex?: number;
    activeCpeId?: string;
  }
): MapHistorySnapshot[] {
  const snapshot: MapHistorySnapshot = {
    sites: JSON.parse(JSON.stringify(state.sites)),
    siteA: JSON.parse(JSON.stringify(state.siteA)),
    siteB: JSON.parse(JSON.stringify(state.siteB)),
    pmpAp: JSON.parse(JSON.stringify(state.pmpAp)),
    pmpCpes: JSON.parse(JSON.stringify(state.pmpCpes)),
    activeHopIndex: state.activeHopIndex,
    activeCpeId: state.activeCpeId,
  };
  return [...currentHistory.slice(-9), snapshot];
}

// Resuelve la configuración de radio, antenas y simetría vigente para un salto específico.
export function resolveHopEquipment(
  state: {
    hopEquipmentByIndex?: Record<number, HopEquipmentConfig>;
    selectedRadioAId: number | null;
    selectedRadioBId: number | null;
    selectedAntennaAId: number | null;
    selectedAntennaBId: number | null;
    symmetricEquipment: boolean;
  },
  hopIndex: number
): HopEquipmentConfig {
  const custom = state.hopEquipmentByIndex?.[hopIndex];
  if (custom) {
    return custom;
  }
  return {
    radioAId: state.selectedRadioAId,
    radioBId: state.selectedRadioBId,
    antennaAId: state.selectedAntennaAId,
    antennaBId: state.selectedAntennaBId,
    symmetric: state.symmetricEquipment,
  };
}

