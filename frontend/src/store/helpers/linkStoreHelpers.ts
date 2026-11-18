import {
  HopEquipmentConfig,
  PmpCpeNode,
  PtpHopEdge,
  PtpSiteNode,
  Radio,
  SiteConfig,
} from '../../types';
import { createBlankSite } from './ptpGraphHelpers';

export {
  createBlankSite,
  createPtpHopEdge,
  createPtpSiteNode,
  getHopEndpoints,
  nodesToSites,
  normalizePtpGraph,
} from './ptpGraphHelpers';
export { recalculateProfileHeights } from './profileGeometryHelpers';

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
  nodes?: PtpSiteNode[];
  hops?: PtpHopEdge[];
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
    nodes?: PtpSiteNode[];
    hops?: PtpHopEdge[];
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
    nodes: state.nodes ? JSON.parse(JSON.stringify(state.nodes)) : undefined,
    hops: state.hops ? JSON.parse(JSON.stringify(state.hops)) : undefined,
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
  if (custom) return custom;
  return {
    radioAId: state.selectedRadioAId,
    radioBId: state.selectedRadioBId,
    antennaAId: state.selectedAntennaAId,
    antennaBId: state.selectedAntennaBId,
    symmetric: state.symmetricEquipment,
  };
}
