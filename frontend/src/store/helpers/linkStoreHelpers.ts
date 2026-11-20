import {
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
export {
  buildDefaultHopEquipment,
  createEmptyHopObstacles,
  extractCurrentHopEquipment,
  extractCurrentHopObstacles,
  extractRxThresholdValue,
  getRadioChannelOptions,
  getRadioDefaultFreq,
  getRadioRxSensitivity,
  invalidateHopCachesForNode,
  reindexHopMapsByHopIds,
  resolveHopEquipment,
  resolveHopObstacles,
  syncActiveHopProfileToChain,
} from './hopStateHelpers';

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
