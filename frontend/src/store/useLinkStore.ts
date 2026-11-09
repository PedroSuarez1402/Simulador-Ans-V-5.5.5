import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  AnsProjectFile,
  Antenna,
  areAllSitesValid,
  ChainProfileResponse,
  ChainRFBudgetResponse,
  ExclusionZone,
  hasValidSiteCoords,
  ManualObstacle,
  PmpBudgetResponse,
  PmpCpeInput,
  PmpCpeNode,
  ProfileResponse,
  Radio,
  RFBudgetResponse,
  SiteConfig,
  TopologyMode,
  ValidatedSiteConfig,
} from '../types';
import {
  computeCanopyProfile,
  computeChainProfile,
  computeChainRFBudget,
  computeElevationProfile,
  computePmpBudget,
  computeRFBudget,
  fetchAntennas,
  fetchRadios,
  seedCatalog,
} from '../services/api';

export const LINK_WORKSPACE_STORAGE_KEY = 'anslinks_workspace_v2';

export function createBlankSite(heightM: number = 24.0): SiteConfig {
  return {
    name: '',
    lat: null,
    lon: null,
    height_m: heightM,
  };
}

export function createBlankCpeNode(
  index: number,
  custom?: Partial<PmpCpeNode>
): PmpCpeNode {
  const letter = String.fromCharCode(66 + Math.max(0, index)); // 0 -> B, 1 -> C, 2 -> D...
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

function cpeToSiteConfig(cpe?: PmpCpeNode | null): SiteConfig {
  if (!cpe) return createBlankSite(15.0);
  return {
    name: cpe.name,
    lat: cpe.lat,
    lon: cpe.lon,
    height_m: cpe.height_m,
  };
}

interface LinkState {
  // Modo de Topología Activo (Coexistencia estricta PTP_MULTIHOP | PMP)
  topologyMode: TopologyMode;

  // Sitios A y B (compatibilidad directa con salto activo o enlace AP->CPE activo)
  siteA: SiteConfig;
  siteB: SiteConfig;

  // Cadena de Sitios Consecutivos (Multi-Salto A -> B -> C ...)
  sites: SiteConfig[];
  activeHopIndex: number;
  chainProfile: ChainProfileResponse | null;
  chainBudget: ChainRFBudgetResponse | null;
  loadingChain: boolean;
  chainError: string | null;

  // Estado Multipunto Radial (PMP: Estación Base AP -> Múltiples CPEs)
  pmpAp: SiteConfig;
  pmpCpes: PmpCpeNode[];
  activeCpeId: string;
  pmpResults: PmpBudgetResponse | null;
  loadingPmp: boolean;
  pmpError: string | null;

  // Parámetros de Propagación
  freqGhz: number;
  factorK: number;
  samples: number;
  smoothing: boolean;

  // Catálogo de Equipos
  radios: Radio[];
  antennas: Antenna[];
  loadingCatalog: boolean;

  // Selección de Equipamiento RF
  selectedRadioAId: number | null;
  selectedRadioBId: number | null;
  selectedAntennaAId: number | null;
  selectedAntennaBId: number | null;
  symmetricEquipment: boolean;
  txPowerDbm: number;
  channelMhz: number;
  requiredCapacityMbps: number;
  additionalLossesDb: number;
  rxSensitivityDbm: number;
  minFadeMarginDb: number;

  // Resultados de Cálculos del enlace en inspección activa
  profile: ProfileResponse | null;
  loadingProfile: boolean;
  profileError: string | null;

  budget: RFBudgetResponse | null;
  loadingBudget: boolean;
  budgetError: string | null;

  // Vegetación, Edificaciones y Obstáculos
  obstacles: ManualObstacle[];
  exclusionZones: ExclusionZone[];
  pointTreeOverrides: Record<number, number>;
  pointBuildingOverrides: Record<number, number>;
  selectedSampleIndex: number | null;
  eeProject: string;

  // Acciones de Topología, Proyectos Nativos (.ansp) e Importación KMZ
  setTopologyMode: (mode: TopologyMode) => void;
  setPmpAp: (updates: Partial<SiteConfig>) => void;
  addPmpCpe: (custom?: Partial<PmpCpeNode>) => string;
  updatePmpCpe: (cpeId: string, updates: Partial<PmpCpeNode>) => void;
  removePmpCpe: (cpeId: string) => void;
  setActiveCpeId: (cpeId: string) => void;
  recalculatePmp: () => Promise<void>;

  exportProjectAnsp: (customProjectName?: string) => AnsProjectFile;
  loadProjectAnsp: (rawPayload: any) => { ok: boolean; projectName: string; error?: string };
  applyKmzToPtpSites: (assignedSites: SiteConfig[]) => void;
  applyKmzToPmp: (
    apSite: SiteConfig | null,
    newCpes: PmpCpeNode[],
    replaceExistingCpes?: boolean
  ) => void;

  // Acciones PTP & Generales
  setSiteA: (updates: Partial<SiteConfig>) => void;
  setSiteB: (updates: Partial<SiteConfig>) => void;
  clearSites: () => void;
  addSite: (customSite?: Partial<SiteConfig>) => void;
  removeSite: (index: number) => void;
  updateSite: (index: number, updates: Partial<SiteConfig>) => void;
  setActiveHopIndex: (index: number) => void;
  recalculateChain: () => Promise<void>;
  setEeProject: (project: string) => void;
  setSelectedSampleIndex: (idx: number | null) => void;
  setPointTreeHeight: (sampleIndex: number, heightM: number) => void;
  applyBulkPointTreeHeights: (edits: Record<number, number>) => void;
  restorePointTreeHeight: (sampleIndex: number) => void;
  restoreAllPointTreeHeights: () => void;
  setAllTreesHeight: (heightM: number) => void;
  clearAllTrees: () => void;
  setRangeTreeHeight: (startKm: number, endKm: number, heightM: number) => void;

  setPointBuildingHeight: (sampleIndex: number, heightM: number) => void;
  applyBulkPointBuildingHeights: (edits: Record<number, number>) => void;
  restorePointBuildingHeight: (sampleIndex: number) => void;
  restoreAllPointBuildingHeights: () => void;
  setAllBuildingsHeight: (heightM: number) => void;
  clearAllBuildings: () => void;
  setRangeBuildingHeight: (startKm: number, endKm: number, heightM: number) => void;
  setLinkParams: (params: {
    freqGhz?: number;
    factorK?: number;
    samples?: number;
    smoothing?: boolean;
  }) => void;
  setEquipment: (data: {
    radioAId?: number | null;
    radioBId?: number | null;
    antennaAId?: number | null;
    antennaBId?: number | null;
    symmetric?: boolean;
    txPower?: number;
    channelMhz?: number;
    requiredCapacityMbps?: number;
    losses?: number;
    minMargin?: number;
  }) => void;

  initCatalog: () => Promise<void>;
  recalculateProfile: () => Promise<void>;
  reapplyCanopyAndObstacles: () => Promise<void>;
  recalculateBudget: () => Promise<void>;

  addObstacle: (obs: Omit<ManualObstacle, 'id'>) => void;
  removeObstacle: (id: string) => void;
  toggleObstacle: (id: string) => void;
  updateObstacle: (id: string, updates: Partial<ManualObstacle>) => void;

  addExclusionZone: (zone: Omit<ExclusionZone, 'id'>) => void;
  removeExclusionZone: (id: string) => void;
}

export function getRadioDefaultFreq(radio?: Radio): number {
  const lo = radio?.frec_min_ghz;
  const hi = radio?.frec_max_ghz;
  if (lo !== undefined && lo !== null && hi !== undefined && hi !== null) {
    return Math.round(((Number(lo) + Number(hi)) / 2) * 100) / 100;
  }
  return 5.8;
}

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

function extractRxThresholdValue(entry: any, field: 'mcs_min' | 'mcs_max' = 'mcs_min'): number | null {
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

/**
 * Recalcula instantáneamente la geometría del perfil (LOS, curvatura, Fresnel, árboles, edificios y despejes)
 * en el frontend (0 ms de latencia) ante cambios de altura de antenas, factor K o edición de árboles/edificios.
 */
function recalculateProfileHeights(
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

const initialCpe1 = createBlankCpeNode(0, { id: 'cpe_init_b', name: 'Nodo B' });
const initialCpe2 = createBlankCpeNode(1, { id: 'cpe_init_c', name: 'Nodo C' });

export const useLinkStore = create<LinkState>()(
  persist(
    (set, get) => ({
      topologyMode: 'PTP_MULTIHOP',

      // Nodos inicialmente en blanco (sin coordenadas quemadas); se persisten en localStorage conforme el usuario trabaja
      siteA: createBlankSite(24.0),
      siteB: createBlankSite(30.0),

      // Cadena de Sitios Consecutivos (Multi-Salto A -> B -> C ...)
      sites: [createBlankSite(24.0), createBlankSite(30.0)],
      activeHopIndex: 0,
      chainProfile: null,
      chainBudget: null,
      loadingChain: false,
      chainError: null,

      // Estado Multipunto Radial (PMP: AP -> Múltiples CPEs)
      pmpAp: { name: 'Estación Base (AP)', lat: null, lon: null, height_m: 30.0 },
      pmpCpes: [initialCpe1, initialCpe2],
      activeCpeId: initialCpe1.id,
      pmpResults: null,
      loadingPmp: false,
      pmpError: null,

      freqGhz: 6.14,
      factorK: 1.333,
      samples: 256,
      smoothing: true,

      radios: [],
      antennas: [],
      loadingCatalog: false,

      selectedRadioAId: null,
      selectedRadioBId: null,
      selectedAntennaAId: null,
      selectedAntennaBId: null,
      symmetricEquipment: true,
      txPowerDbm: 24.0,
      channelMhz: 80,
      requiredCapacityMbps: 500.0,
      additionalLossesDb: 2.0,
      rxSensitivityDbm: -90.0,
      minFadeMarginDb: 28.0,

      profile: null,
      loadingProfile: false,
      profileError: null,

      budget: null,
      loadingBudget: false,
      budgetError: null,

      obstacles: [],
      exclusionZones: [],
      pointTreeOverrides: {},
      pointBuildingOverrides: {},
      selectedSampleIndex: null,
      eeProject: 'proyecto-radio-enlace',

      // =======================================================================
      // CAMBIO DE TOPOLOGÍA: PTP_MULTIHOP <-> PMP (COEXISTENCIA ESTRICTA)
      // =======================================================================
      setTopologyMode: (mode) => {
        const state = get();
        if (mode === state.topologyMode) return;

        if (mode === 'PMP') {
          let nextAp = state.pmpAp;
          let nextCpes = state.pmpCpes.length > 0 ? [...state.pmpCpes] : [createBlankCpeNode(0)];

          // Si el usuario aún no ha ingresado datos en PMP pero ya ubicó sitios en PTP, inicializar PMP suavemente sin alterar sites[]
          const pmpIsBlank =
            !hasValidSiteCoords(state.pmpAp) && state.pmpCpes.every((c) => !hasValidCpeCoords(c));
          if (pmpIsBlank && state.sites.some((s) => hasValidSiteCoords(s))) {
            const firstSite = state.sites[0];
            nextAp = {
              name: firstSite.name.trim() || 'Estación Base (AP)',
              lat: firstSite.lat,
              lon: firstSite.lon,
              height_m: firstSite.height_m || 30.0,
            };
            const otherSites = state.sites.slice(1);
            if (otherSites.length > 0) {
              nextCpes = otherSites.map((s, idx) =>
                createBlankCpeNode(idx, {
                  id: state.pmpCpes[idx]?.id || `cpe_sync_${idx}`,
                  name: s.name.trim() || `Nodo ${String.fromCharCode(66 + idx)}`,
                  lat: s.lat,
                  lon: s.lon,
                  height_m: s.height_m || 15.0,
                })
              );
            }
          }

          const targetCpe =
            nextCpes.find((c) => c.id === state.activeCpeId) || nextCpes[0];
          const cachedRes = state.pmpResults?.results.find((r) => r.cpe_id === targetCpe.id);

          set({
            topologyMode: 'PMP',
            pmpAp: nextAp,
            pmpCpes: nextCpes,
            activeCpeId: targetCpe.id,
            siteA: nextAp,
            siteB: cpeToSiteConfig(targetCpe),
            profile: cachedRes ? cachedRes.profile : null,
            budget: cachedRes ? cachedRes.budget : null,
            profileError: null,
            budgetError: null,
          });

          if (hasValidSiteCoords(nextAp) && nextCpes.some((c) => hasValidCpeCoords(c))) {
            get().recalculatePmp();
          }
        } else {
          // Retornar a PTP_MULTIHOP preservando intacta toda la cadena A -> B -> C
          const hopIdx = Math.min(
            Math.max(0, state.activeHopIndex),
            Math.max(0, state.sites.length - 2)
          );
          const restoredA = state.sites[hopIdx] || createBlankSite(24.0);
          const restoredB = state.sites[hopIdx + 1] || createBlankSite(30.0);

          set({
            topologyMode: 'PTP_MULTIHOP',
            activeHopIndex: hopIdx,
            siteA: restoredA,
            siteB: restoredB,
            profile: null,
            budget: null,
            profileError: null,
            budgetError: null,
          });

          if (hasValidSiteCoords(restoredA) && hasValidSiteCoords(restoredB)) {
            get().recalculateProfile();
          }
          if (state.sites.length > 2 && areAllSitesValid(state.sites)) {
            get().recalculateChain();
          }
        }
      },

      // =======================================================================
      // ACCIONES MULTIPUNTO RADIAL (PMP: AP -> MÚLTIPLES CPEs)
      // =======================================================================
      setPmpAp: (updates) => {
        set((state) => {
          const nextAp = { ...state.pmpAp, ...updates };
          const isPmp = state.topologyMode === 'PMP';
          let nextProfile = state.profile;
          let nextBudget = state.budget;

          if (isPmp) {
            const activeCpe = state.pmpCpes.find((c) => c.id === state.activeCpeId);
            if (!hasValidSiteCoords(nextAp) || !hasValidCpeCoords(activeCpe)) {
              nextProfile = null;
              nextBudget = null;
            } else if (
              updates.height_m !== undefined &&
              state.profile &&
              state.profile.puntos &&
              state.profile.puntos.length > 0
            ) {
              nextProfile = recalculateProfileHeights(
                state.profile,
                nextAp.height_m,
                activeCpe.height_m,
                state.factorK,
                state.freqGhz,
                state.obstacles
              );
            }
          }

          return {
            pmpAp: nextAp,
            siteA: isPmp ? nextAp : state.siteA,
            profile: isPmp ? nextProfile : state.profile,
            budget: isPmp ? nextBudget : state.budget,
          };
        });

        if (updates.height_m !== undefined && get().topologyMode === 'PMP') {
          get().recalculatePmp();
        }
      },

      addPmpCpe: (custom) => {
        const state = get();
        const newCpe = createBlankCpeNode(state.pmpCpes.length, custom);
        const nextCpes = [...state.pmpCpes, newCpe];
        const isPmp = state.topologyMode === 'PMP';

        set({
          pmpCpes: nextCpes,
          activeCpeId: newCpe.id,
          siteB: isPmp ? cpeToSiteConfig(newCpe) : state.siteB,
          profile: isPmp ? null : state.profile,
          budget: isPmp ? null : state.budget,
        });

        if (hasValidSiteCoords(state.pmpAp) && hasValidCpeCoords(newCpe)) {
          get().recalculatePmp();
        }
        return newCpe.id;
      },

      updatePmpCpe: (cpeId, updates) => {
        set((state) => {
          const nextCpes = state.pmpCpes.map((c) =>
            c.id === cpeId ? { ...c, ...updates } : c
          );
          const updatedCpe = nextCpes.find((c) => c.id === cpeId);
          const isPmpActive = state.topologyMode === 'PMP' && state.activeCpeId === cpeId;

          let nextProfile = state.profile;
          let nextBudget = state.budget;

          if (isPmpActive && updatedCpe) {
            if (!hasValidSiteCoords(state.pmpAp) || !hasValidCpeCoords(updatedCpe)) {
              nextProfile = null;
              nextBudget = null;
            } else if (
              updates.height_m !== undefined &&
              state.profile &&
              state.profile.puntos &&
              state.profile.puntos.length > 0
            ) {
              nextProfile = recalculateProfileHeights(
                state.profile,
                state.pmpAp.height_m,
                updatedCpe.height_m,
                state.factorK,
                state.freqGhz,
                state.obstacles
              );
            }
          }

          return {
            pmpCpes: nextCpes,
            siteB: isPmpActive && updatedCpe ? cpeToSiteConfig(updatedCpe) : state.siteB,
            profile: isPmpActive ? nextProfile : state.profile,
            budget: isPmpActive ? nextBudget : state.budget,
          };
        });

        if (updates.height_m !== undefined) {
          get().recalculatePmp();
        }
      },

      removePmpCpe: (cpeId) => {
        const state = get();
        if (state.pmpCpes.length <= 1) return;

        const nextCpes = state.pmpCpes.filter((c) => c.id !== cpeId);
        const nextActive =
          state.activeCpeId === cpeId ? nextCpes[0] : nextCpes.find((c) => c.id === state.activeCpeId) || nextCpes[0];
        const nextResults = state.pmpResults
          ? {
              ...state.pmpResults,
              total_cpes: state.pmpResults.results.filter((r) => r.cpe_id !== cpeId).length,
              results: state.pmpResults.results.filter((r) => r.cpe_id !== cpeId),
            }
          : null;
        const cachedActive = nextResults?.results.find((r) => r.cpe_id === nextActive.id);
        const isPmp = state.topologyMode === 'PMP';

        set({
          pmpCpes: nextCpes,
          activeCpeId: nextActive.id,
          pmpResults: nextResults && nextResults.results.length > 0 ? nextResults : null,
          siteB: isPmp ? cpeToSiteConfig(nextActive) : state.siteB,
          profile: isPmp ? (cachedActive ? cachedActive.profile : null) : state.profile,
          budget: isPmp ? (cachedActive ? cachedActive.budget : null) : state.budget,
        });

        if (hasValidSiteCoords(state.pmpAp) && nextCpes.some((c) => hasValidCpeCoords(c))) {
          get().recalculatePmp();
        }
      },

      setActiveCpeId: (cpeId) => {
        const state = get();
        const target = state.pmpCpes.find((c) => c.id === cpeId);
        if (!target) return;

        const cached = state.pmpResults?.results.find((r) => r.cpe_id === cpeId);
        const isPmp = state.topologyMode === 'PMP';

        let syncedProfile: ProfileResponse | null = null;
        if (cached && cached.profile) {
          syncedProfile = recalculateProfileHeights(
            cached.profile,
            state.pmpAp.height_m,
            target.height_m,
            state.factorK,
            state.freqGhz,
            state.obstacles
          );
        }

        set({
          activeCpeId: cpeId,
          siteA: isPmp ? state.pmpAp : state.siteA,
          siteB: isPmp ? cpeToSiteConfig(target) : state.siteB,
          profile: isPmp ? syncedProfile : state.profile,
          budget: isPmp ? (cached ? cached.budget : null) : state.budget,
          profileError: null,
          budgetError: null,
        });

        if (isPmp && !cached && hasValidSiteCoords(state.pmpAp) && hasValidCpeCoords(target)) {
          get().recalculatePmp();
        }
      },

      recalculatePmp: async () => {
        const state = get();
        const {
          pmpAp,
          pmpCpes,
          activeCpeId,
          radios,
          antennas,
          selectedRadioAId,
          selectedRadioBId,
          selectedAntennaAId,
          selectedAntennaBId,
          symmetricEquipment,
          freqGhz,
          channelMhz,
          txPowerDbm,
          additionalLossesDb,
          factorK,
          minFadeMarginDb,
          samples,
          smoothing,
          exclusionZones,
          obstacles,
          pointTreeOverrides,
          pointBuildingOverrides,
          eeProject,
        } = state;

        const validCpes = pmpCpes.filter((c): c is PmpCpeNode & { lat: number; lon: number } =>
          hasValidCpeCoords(c)
        );

        if (!hasValidSiteCoords(pmpAp) || validCpes.length === 0) {
          set((curr) => ({
            pmpResults: null,
            loadingPmp: false,
            pmpError: null,
            profile: curr.topologyMode === 'PMP' ? null : curr.profile,
            budget: curr.topologyMode === 'PMP' ? null : curr.budget,
            loadingProfile: curr.topologyMode === 'PMP' ? false : curr.loadingProfile,
          }));
          return;
        }

        const rA = radios.find((r) => r.id === selectedRadioAId);
        const effRadioBId = symmetricEquipment ? selectedRadioAId : selectedRadioBId;
        const rB = radios.find((r) => r.id === effRadioBId) || rA;

        const aA = antennas.find((a) => a.id === selectedAntennaAId);
        const effAntBId = symmetricEquipment ? selectedAntennaAId : selectedAntennaBId;
        const aB = antennas.find((a) => a.id === effAntBId) || aA;

        const gainAp = aA ? aA.ganancia_dbi : (rA?.ganancia_integrada_dbi ?? 17.0);
        const gainCpeDefault = aB ? aB.ganancia_dbi : (rB?.ganancia_integrada_dbi ?? 25.0);

        const sensAp = getRadioRxSensitivity(rA, channelMhz);
        const sensCpe = getRadioRxSensitivity(rB, channelMhz);

        const cpeInputs: PmpCpeInput[] = validCpes.map((c, idx) => {
          const customAnt = c.antenna_id ? antennas.find((a) => a.id === c.antenna_id) : undefined;
          const customRad = c.radio_id ? radios.find((r) => r.id === c.radio_id) : undefined;
          return {
            cpe_id: c.id,
            name: c.name.trim() || `Nodo ${String.fromCharCode(66 + idx)}`,
            lat: c.lat,
            lon: c.lon,
            height_m: c.height_m || 15.0,
            radio_id: c.radio_id ?? effRadioBId,
            antenna_id: c.antenna_id ?? effAntBId,
            antenna_gain_dbi: customAnt ? customAnt.ganancia_dbi : gainCpeDefault,
            sensibilidad_rx_dbm: customRad
              ? getRadioRxSensitivity(customRad, channelMhz)
              : Math.max(sensAp, sensCpe),
          };
        });

        set((curr) => ({
          loadingPmp: true,
          pmpError: null,
          loadingProfile: curr.topologyMode === 'PMP' ? true : curr.loadingProfile,
          profileError: curr.topologyMode === 'PMP' ? null : curr.profileError,
        }));

        try {
          const pmpResp = await computePmpBudget({
            ap: {
              name: pmpAp.name.trim() || 'Estación Base (AP)',
              lat: pmpAp.lat,
              lon: pmpAp.lon,
              height_m: pmpAp.height_m || 30.0,
              radio_id: selectedRadioAId,
              antenna_id: selectedAntennaAId,
              antenna_gain_dbi: gainAp,
              potencia_tx_dbm: txPowerDbm,
              frecuencia_ghz: freqGhz,
              ancho_canal_mhz: channelMhz,
              perdidas_adicionales_db: additionalLossesDb,
              factor_k: factorK,
              margen_disponibilidad_min_db: minFadeMarginDb,
              sensibilidad_rx_dbm: sensAp,
            },
            cpes: cpeInputs,
            samples_per_cpe: Math.min(256, Math.max(64, samples)),
            suavizado: smoothing,
          });

          const latestState = get();
          const activeResult =
            pmpResp.results.find((r) => r.cpe_id === latestState.activeCpeId) ||
            pmpResp.results[0] ||
            null;

          let activeProfile = activeResult ? activeResult.profile : null;

          // Enriquecer con dosel arbóreo y edificaciones 2.5D el CPE activo si estamos en modo PMP
          if (
            latestState.topologyMode === 'PMP' &&
            activeProfile &&
            activeProfile.puntos &&
            activeProfile.puntos.length > 0
          ) {
            try {
              const canopyRes = await computeCanopyProfile({
                puntos: activeProfile.puntos,
                exclusiones: exclusionZones.map((z) => ({
                  inicio_km: z.inicio_km,
                  fin_km: z.fin_km,
                })),
                sobreescrituras_puntuales: pointTreeOverrides,
                sobreescrituras_edificios_puntuales: pointBuildingOverrides,
                obstaculos_manuales: obstacles
                  .filter((o) => o.activo)
                  .map((o) => ({
                    distancia_km: o.distancia_km,
                    altura_m: o.altura_m,
                    ancho_m: o.ancho_m,
                    nombre: o.nombre,
                  })),
                ee_project: eeProject,
              });
              activeProfile = {
                ...activeProfile,
                puntos: canopyRes.puntos,
                resumen_despeje: {
                  ...activeProfile.resumen_despeje,
                  puntos_con_obstruccion: canopyRes.total_obstrucciones_los,
                  estado_linea_vista: canopyRes.estado_general,
                },
              };
              if (activeResult) {
                activeResult.profile = activeProfile;
                activeResult.puntos_obstruidos = canopyRes.total_obstrucciones_los;
                if (canopyRes.total_obstrucciones_los > 0) {
                  activeResult.estado_los = 'OBSTRUIDO';
                } else if (canopyRes.total_intrusiones_fresnel > 0) {
                  activeResult.estado_los = 'ADVERTENCIA_FRESNEL';
                }
              }
            } catch {
              // Conservar perfil topográfico limpio si GEE no está configurado localmente
            }
          }

          set((curr) => ({
            pmpResults: pmpResp,
            loadingPmp: false,
            loadingProfile: false,
            activeCpeId: activeResult ? activeResult.cpe_id : activeCpeId,
            profile: curr.topologyMode === 'PMP' ? activeProfile : curr.profile,
            budget: curr.topologyMode === 'PMP' ? (activeResult?.budget ?? null) : curr.budget,
          }));
        } catch (err: any) {
          console.error('Error calculando sector PMP:', err);
          const msg =
            err?.response?.data?.detail ||
            'Error calculando presupuesto Multipunto (PMP). Verifica las coordenadas e intenta nuevamente.';
          set((curr) => ({
            loadingPmp: false,
            pmpError: msg,
            loadingProfile: curr.topologyMode === 'PMP' ? false : curr.loadingProfile,
            profileError: curr.topologyMode === 'PMP' ? msg : curr.profileError,
          }));
        }
      },

      // =======================================================================
      // GUARDAR Y CARGAR PROYECTO NATIVO (.ansp) + ASIGNACIÓN DE KMZ
      // =======================================================================
      exportProjectAnsp: (customProjectName) => {
        const st = get();
        const rA = st.radios.find((r) => r.id === st.selectedRadioAId);
        const rB = st.radios.find((r) => r.id === st.selectedRadioBId);
        const aA = st.antennas.find((a) => a.id === st.selectedAntennaAId);
        const aB = st.antennas.find((a) => a.id === st.selectedAntennaBId);

        let defaultName = 'Proyecto_ANSLINKS';
        if (st.topologyMode === 'PMP') {
          const apLabel = (st.pmpAp.name || 'AP').trim();
          defaultName = `Sector_PMP_${apLabel}`;
        } else if (st.sites.length > 2) {
          const first = (st.sites[0]?.name || 'Sitio_A').trim();
          const last = (st.sites[st.sites.length - 1]?.name || 'Destino').trim();
          defaultName = `Red_MultiSalto_${first}_a_${last}`;
        } else {
          const sA = (st.siteA.name || 'Nodo_A').trim();
          const sB = (st.siteB.name || 'Nodo_B').trim();
          defaultName = `Enlace_${sA}_a_${sB}`;
        }

        return {
          format: 'ANSLINKS_PROJECT',
          version: '2.0',
          saved_at: new Date().toISOString(),
          project_name: (customProjectName || defaultName).trim(),
          state: {
            topologyMode: st.topologyMode,
            siteA: st.siteA,
            siteB: st.siteB,
            sites: st.sites,
            activeHopIndex: st.activeHopIndex,
            pmpAp: st.pmpAp,
            pmpCpes: st.pmpCpes,
            activeCpeId: st.activeCpeId,
            freqGhz: st.freqGhz,
            factorK: st.factorK,
            samples: st.samples,
            smoothing: st.smoothing,
            selectedRadioAId: st.selectedRadioAId,
            selectedRadioBId: st.selectedRadioBId,
            selectedAntennaAId: st.selectedAntennaAId,
            selectedAntennaBId: st.selectedAntennaBId,
            equipmentSnapshots: {
              radioA: rA ? { fabricante: rA.fabricante, modelo: rA.modelo } : null,
              radioB: rB ? { fabricante: rB.fabricante, modelo: rB.modelo } : null,
              antennaA: aA ? { fabricante: aA.fabricante, modelo: aA.modelo } : null,
              antennaB: aB ? { fabricante: aB.fabricante, modelo: aB.modelo } : null,
            },
            symmetricEquipment: st.symmetricEquipment,
            txPowerDbm: st.txPowerDbm,
            channelMhz: st.channelMhz,
            requiredCapacityMbps: st.requiredCapacityMbps,
            additionalLossesDb: st.additionalLossesDb,
            rxSensitivityDbm: st.rxSensitivityDbm,
            minFadeMarginDb: st.minFadeMarginDb,
            obstacles: st.obstacles,
            exclusionZones: st.exclusionZones,
            pointTreeOverrides: st.pointTreeOverrides,
            pointBuildingOverrides: st.pointBuildingOverrides,
            eeProject: st.eeProject,
            profile: st.profile,
            budget: st.budget,
            chainProfile: st.chainProfile,
            chainBudget: st.chainBudget,
            pmpResults: st.pmpResults,
          },
        };
      },

      loadProjectAnsp: (rawPayload) => {
        if (!rawPayload || typeof rawPayload !== 'object') {
          return { ok: false, projectName: '', error: 'El archivo .ansp no contiene un JSON válido.' };
        }

        const incoming =
          rawPayload.format === 'ANSLINKS_PROJECT' && rawPayload.state
            ? rawPayload.state
            : rawPayload;

        if (
          typeof incoming !== 'object' ||
          (!Array.isArray(incoming.sites) && !incoming.siteA && !incoming.pmpAp)
        ) {
          return {
            ok: false,
            projectName: '',
            error: 'Estructura de proyecto .ansp no reconocida o incompleta.',
          };
        }

        const current = get();
        const resolveRadioId = (
          savedId: number | null | undefined,
          snap?: { fabricante: string; modelo: string } | null
        ): number | null => {
          if (savedId !== null && savedId !== undefined && current.radios.some((r) => r.id === savedId)) {
            return savedId;
          }
          if (snap) {
            const match = current.radios.find(
              (r) =>
                r.fabricante.toLowerCase() === snap.fabricante.toLowerCase() &&
                r.modelo.toLowerCase() === snap.modelo.toLowerCase()
            );
            if (match) return match.id;
          }
          return savedId ?? current.selectedRadioAId;
        };

        const resolveAntennaId = (
          savedId: number | null | undefined,
          snap?: { fabricante: string; modelo: string } | null
        ): number | null => {
          if (savedId !== null && savedId !== undefined && current.antennas.some((a) => a.id === savedId)) {
            return savedId;
          }
          if (snap) {
            const match = current.antennas.find(
              (a) =>
                a.fabricante.toLowerCase() === snap.fabricante.toLowerCase() &&
                a.modelo.toLowerCase() === snap.modelo.toLowerCase()
            );
            if (match) return match.id;
          }
          return savedId ?? current.selectedAntennaAId;
        };

        const mode: TopologyMode =
          incoming.topologyMode === 'PMP' ? 'PMP' : 'PTP_MULTIHOP';

        const restoredSites: SiteConfig[] =
          Array.isArray(incoming.sites) && incoming.sites.length >= 2
            ? incoming.sites
            : [
                incoming.siteA || createBlankSite(24.0),
                incoming.siteB || createBlankSite(30.0),
              ];

        const hopIdx = Math.min(
          Math.max(0, Number(incoming.activeHopIndex) || 0),
          restoredSites.length - 2
        );

        const restoredPmpAp: SiteConfig = incoming.pmpAp || {
          name: 'Estación Base (AP)',
          lat: null,
          lon: null,
          height_m: 30.0,
        };
        const restoredPmpCpes: PmpCpeNode[] =
          Array.isArray(incoming.pmpCpes) && incoming.pmpCpes.length > 0
            ? incoming.pmpCpes
            : [createBlankCpeNode(0), createBlankCpeNode(1)];
        const restoredActiveCpe =
          restoredPmpCpes.find((c) => c.id === incoming.activeCpeId) || restoredPmpCpes[0];

        const activeSiteA = mode === 'PMP' ? restoredPmpAp : restoredSites[hopIdx];
        const activeSiteB =
          mode === 'PMP' ? cpeToSiteConfig(restoredActiveCpe) : restoredSites[hopIdx + 1];

        const snaps = incoming.equipmentSnapshots || {};
        const rAId = resolveRadioId(incoming.selectedRadioAId, snaps.radioA);
        const rBId = resolveRadioId(incoming.selectedRadioBId, snaps.radioB);
        const aAId = resolveAntennaId(incoming.selectedAntennaAId, snaps.antennaA);
        const aBId = resolveAntennaId(incoming.selectedAntennaBId, snaps.antennaB);

        set({
          topologyMode: mode,
          sites: restoredSites,
          activeHopIndex: hopIdx,
          siteA: activeSiteA,
          siteB: activeSiteB,
          pmpAp: restoredPmpAp,
          pmpCpes: restoredPmpCpes,
          activeCpeId: restoredActiveCpe.id,
          freqGhz: Number(incoming.freqGhz) || 6.14,
          factorK: Number(incoming.factorK) || 1.333,
          samples: Number(incoming.samples) || 256,
          smoothing: incoming.smoothing !== undefined ? Boolean(incoming.smoothing) : true,
          selectedRadioAId: rAId,
          selectedRadioBId: rBId,
          selectedAntennaAId: aAId,
          selectedAntennaBId: aBId,
          symmetricEquipment:
            incoming.symmetricEquipment !== undefined ? Boolean(incoming.symmetricEquipment) : true,
          txPowerDbm: Number.isFinite(Number(incoming.txPowerDbm))
            ? Number(incoming.txPowerDbm)
            : 24.0,
          channelMhz: Number(incoming.channelMhz) || 80,
          requiredCapacityMbps: Number(incoming.requiredCapacityMbps) || 500.0,
          additionalLossesDb: Number.isFinite(Number(incoming.additionalLossesDb))
            ? Number(incoming.additionalLossesDb)
            : 2.0,
          rxSensitivityDbm: Number(incoming.rxSensitivityDbm) || -86.0,
          minFadeMarginDb: Number(incoming.minFadeMarginDb) || 28.0,
          obstacles: Array.isArray(incoming.obstacles) ? incoming.obstacles : [],
          exclusionZones: Array.isArray(incoming.exclusionZones) ? incoming.exclusionZones : [],
          pointTreeOverrides:
            incoming.pointTreeOverrides && typeof incoming.pointTreeOverrides === 'object'
              ? incoming.pointTreeOverrides
              : {},
          pointBuildingOverrides:
            incoming.pointBuildingOverrides && typeof incoming.pointBuildingOverrides === 'object'
              ? incoming.pointBuildingOverrides
              : {},
          eeProject: incoming.eeProject || 'proyecto-radio-enlace',
          profile: incoming.profile || null,
          budget: incoming.budget || null,
          chainProfile: incoming.chainProfile || null,
          chainBudget: incoming.chainBudget || null,
          pmpResults: incoming.pmpResults || null,
          profileError: null,
          budgetError: null,
          chainError: null,
          pmpError: null,
        });

        // Si el archivo no traía los resultados precalculados, disparar recálculo inmediato
        if (mode === 'PMP') {
          if (
            !incoming.pmpResults &&
            hasValidSiteCoords(restoredPmpAp) &&
            restoredPmpCpes.some((c) => hasValidCpeCoords(c))
          ) {
            get().recalculatePmp();
          }
        } else {
          if (!incoming.profile && hasValidSiteCoords(activeSiteA) && hasValidSiteCoords(activeSiteB)) {
            get().recalculateProfile();
          }
          if (!incoming.chainProfile && restoredSites.length > 2 && areAllSitesValid(restoredSites)) {
            get().recalculateChain();
          }
        }

        return {
          ok: true,
          projectName: rawPayload.project_name || 'Proyecto Restaurado',
        };
      },

      applyKmzToPtpSites: (assignedSites) => {
        if (!assignedSites || assignedSites.length === 0) return;
        const state = get();
        let nextSites = [...assignedSites];
        if (nextSites.length === 1) {
          nextSites.push(state.sites[1] || createBlankSite(30.0));
        }

        set({
          topologyMode: 'PTP_MULTIHOP',
          sites: nextSites,
          activeHopIndex: 0,
          siteA: nextSites[0],
          siteB: nextSites[1],
          profile: null,
          budget: null,
          chainProfile: null,
          chainBudget: null,
          profileError: null,
          budgetError: null,
        });

        if (hasValidSiteCoords(nextSites[0]) && hasValidSiteCoords(nextSites[1])) {
          get().recalculateProfile();
        }
        if (nextSites.length > 2 && areAllSitesValid(nextSites)) {
          get().recalculateChain();
        }
      },

      applyKmzToPmp: (apSite, newCpes, replaceExistingCpes = true) => {
        const state = get();
        const nextAp = apSite || state.pmpAp;
        const baseCpes = replaceExistingCpes
          ? []
          : state.pmpCpes.filter((c) => hasValidCpeCoords(c));
        const mergedCpes = [...baseCpes, ...newCpes];
        const finalCpes =
          mergedCpes.length > 0 ? mergedCpes : [createBlankCpeNode(0)];
        const firstActive = finalCpes[0];

        set({
          topologyMode: 'PMP',
          pmpAp: nextAp,
          pmpCpes: finalCpes,
          activeCpeId: firstActive.id,
          siteA: nextAp,
          siteB: cpeToSiteConfig(firstActive),
          pmpResults: null,
          profile: null,
          budget: null,
          pmpError: null,
          profileError: null,
        });

        if (hasValidSiteCoords(nextAp) && finalCpes.some((c) => hasValidCpeCoords(c))) {
          get().recalculatePmp();
        }
      },

      // =======================================================================
      // ACCIONES PTP MULTI-SALTO Y PARÁMETROS GENERALES
      // =======================================================================
      setSiteA: (updates) => {
        if (get().topologyMode === 'PMP') {
          get().setPmpAp(updates);
          return;
        }

        set((state) => {
          const nextSiteA = { ...state.siteA, ...updates };
          const nextSites = [...state.sites];
          if (nextSites[state.activeHopIndex]) {
            nextSites[state.activeHopIndex] = nextSiteA;
          }

          let nextProfile = state.profile;
          let nextBudget = state.budget;

          if (!hasValidSiteCoords(nextSiteA) || !hasValidSiteCoords(state.siteB)) {
            nextProfile = null;
            nextBudget = null;
          } else if (
            updates.height_m !== undefined &&
            state.profile &&
            state.profile.puntos &&
            state.profile.puntos.length > 0
          ) {
            nextProfile = recalculateProfileHeights(
              state.profile,
              nextSiteA.height_m,
              state.siteB.height_m,
              state.factorK,
              state.freqGhz,
              state.obstacles
            );
          }

          return {
            siteA: nextSiteA,
            sites: nextSites,
            profile: nextProfile,
            budget: nextBudget,
          };
        });
        if (updates.height_m !== undefined) {
          get().recalculateBudget();
        }
      },

      setSiteB: (updates) => {
        if (get().topologyMode === 'PMP') {
          get().updatePmpCpe(get().activeCpeId, updates);
          return;
        }

        set((state) => {
          const nextSiteB = { ...state.siteB, ...updates };
          const nextSites = [...state.sites];
          if (nextSites[state.activeHopIndex + 1]) {
            nextSites[state.activeHopIndex + 1] = nextSiteB;
          }

          let nextProfile = state.profile;
          let nextBudget = state.budget;

          if (!hasValidSiteCoords(state.siteA) || !hasValidSiteCoords(nextSiteB)) {
            nextProfile = null;
            nextBudget = null;
          } else if (
            updates.height_m !== undefined &&
            state.profile &&
            state.profile.puntos &&
            state.profile.puntos.length > 0
          ) {
            nextProfile = recalculateProfileHeights(
              state.profile,
              state.siteA.height_m,
              nextSiteB.height_m,
              state.factorK,
              state.freqGhz,
              state.obstacles
            );
          }

          return {
            siteB: nextSiteB,
            sites: nextSites,
            profile: nextProfile,
            budget: nextBudget,
          };
        });
        if (updates.height_m !== undefined) {
          get().recalculateBudget();
        }
      },

      clearSites: () => {
        const mode = get().topologyMode;
        if (mode === 'PMP') {
          const blankAp: SiteConfig = {
            name: 'Estación Base (AP)',
            lat: null,
            lon: null,
            height_m: 30.0,
          };
          const c1 = createBlankCpeNode(0, { name: 'Nodo B' });
          const c2 = createBlankCpeNode(1, { name: 'Nodo C' });
          set({
            pmpAp: blankAp,
            pmpCpes: [c1, c2],
            activeCpeId: c1.id,
            pmpResults: null,
            pmpError: null,
            siteA: blankAp,
            siteB: cpeToSiteConfig(c1),
            profile: null,
            profileError: null,
            budget: null,
            budgetError: null,
            obstacles: [],
            exclusionZones: [],
            pointTreeOverrides: {},
            pointBuildingOverrides: {},
            selectedSampleIndex: null,
          });
          return;
        }

        const blankA = createBlankSite(24.0);
        const blankB = createBlankSite(30.0);
        set({
          siteA: blankA,
          siteB: blankB,
          sites: [blankA, blankB],
          activeHopIndex: 0,
          profile: null,
          profileError: null,
          budget: null,
          budgetError: null,
          chainProfile: null,
          chainBudget: null,
          chainError: null,
          obstacles: [],
          exclusionZones: [],
          pointTreeOverrides: {},
          pointBuildingOverrides: {},
          selectedSampleIndex: null,
        });
      },

      addSite: (customSite) => {
        const state = get();
        const newSite: SiteConfig = {
          name: customSite?.name ?? '',
          lat: customSite?.lat ?? null,
          lon: customSite?.lon ?? null,
          height_m: customSite?.height_m ?? 25.0,
        };

        const nextSites = [...state.sites, newSite];
        const newHopIdx = nextSites.length - 2;

        set({
          sites: nextSites,
          activeHopIndex: newHopIdx,
          siteA: nextSites[newHopIdx],
          siteB: nextSites[newHopIdx + 1],
          profile: null,
          budget: null,
          profileError: null,
        });

        if (hasValidSiteCoords(nextSites[newHopIdx]) && hasValidSiteCoords(nextSites[newHopIdx + 1])) {
          get().recalculateProfile();
        }
        if (areAllSitesValid(nextSites)) {
          get().recalculateChain();
        }
      },

      removeSite: (index) => {
        const state = get();
        if (state.sites.length <= 2) return;

        const nextSites = state.sites.filter((_, idx) => idx !== index);
        const nextHopIdx = Math.min(state.activeHopIndex, nextSites.length - 2);

        set({
          sites: nextSites,
          activeHopIndex: nextHopIdx,
          siteA: nextSites[nextHopIdx],
          siteB: nextSites[nextHopIdx + 1],
          profile: null,
          budget: null,
          chainProfile: nextSites.length > 2 ? state.chainProfile : null,
          chainBudget: nextSites.length > 2 ? state.chainBudget : null,
        });

        if (hasValidSiteCoords(nextSites[nextHopIdx]) && hasValidSiteCoords(nextSites[nextHopIdx + 1])) {
          get().recalculateProfile();
        }
        if (nextSites.length > 2 && areAllSitesValid(nextSites)) {
          get().recalculateChain();
        }
      },

      updateSite: (index, updates) => {
        set((state) => {
          const nextSites = [...state.sites];
          if (!nextSites[index]) return state;
          nextSites[index] = { ...nextSites[index], ...updates };

          let nextSiteA = state.siteA;
          let nextSiteB = state.siteB;
          if (state.topologyMode === 'PTP_MULTIHOP') {
            if (index === state.activeHopIndex) {
              nextSiteA = nextSites[index];
            }
            if (index === state.activeHopIndex + 1) {
              nextSiteB = nextSites[index];
            }
          }

          return {
            sites: nextSites,
            siteA: nextSiteA,
            siteB: nextSiteB,
          };
        });
      },

      setActiveHopIndex: (index) => {
        const state = get();
        if (index < 0 || index >= state.sites.length - 1) return;
        if (index === state.activeHopIndex) return;

        const nextSiteA = state.sites[index];
        const nextSiteB = state.sites[index + 1];

        set({
          activeHopIndex: index,
          siteA: nextSiteA,
          siteB: nextSiteB,
          profile: null,
          budget: null,
          profileError: null,
        });

        if (hasValidSiteCoords(nextSiteA) && hasValidSiteCoords(nextSiteB)) {
          get().recalculateProfile();
        }
      },

      recalculateChain: async () => {
        const state = get();
        if (state.sites.length < 2 || !areAllSitesValid(state.sites)) {
          set({
            chainProfile: null,
            chainBudget: null,
            loadingChain: false,
            chainError: null,
          });
          return;
        }

        const normalizedSites: ValidatedSiteConfig[] = state.sites.map((s, idx) => ({
          ...s,
          name: s.name.trim() || `Sitio ${String.fromCharCode(65 + idx)}`,
        }));

        set({ loadingChain: true, chainError: null });
        try {
          const chainProf = await computeChainProfile({
            sites: normalizedSites,
            frecuencia_ghz: state.freqGhz,
            factor_k: state.factorK,
            samples_per_hop: 100,
          });

          const aA = state.antennas.find((a) => a.id === state.selectedAntennaAId);
          const aB = state.antennas.find((a) => a.id === state.selectedAntennaBId) || aA;

          const hopInputs = chainProf.hops.map((h) => {
            const pts = h.profile.puntos || [];
            const elevFrom = pts.length > 0 ? Number(pts[0].elevacion_terreno_m || 0) : 0;
            const elevTo = pts.length > 0 ? Number(pts[pts.length - 1].elevacion_terreno_m || 0) : 0;
            return {
              hop_index: h.hop_index,
              site_from_name: h.site_from.name,
              site_to_name: h.site_to.name,
              distancia_km: h.profile.distancia_total_km,
              frecuencia_ghz: state.freqGhz,
              potencia_tx_dbm: state.txPowerDbm,
              ganancia_antena_a_dbi: aA?.ganancia_dbi ?? 30.0,
              ganancia_antena_b_dbi: aB?.ganancia_dbi ?? 30.0,
              perdidas_adicionales_db: state.additionalLossesDb,
              altitud_a_m: elevFrom + Number(h.site_from.height_m || 25),
              altitud_b_m: elevTo + Number(h.site_to.height_m || 25),
              sensibilidad_rx_dbm: state.rxSensitivityDbm,
              margen_disponibilidad_min_db: state.minFadeMarginDb,
              ancho_canal_mhz: state.channelMhz,
              factor_k: state.factorK,
              radio_id: state.selectedRadioAId,
            };
          });

          const chainBudg = await computeChainRFBudget({ hops: hopInputs });

          set({
            chainProfile: chainProf,
            chainBudget: chainBudg,
            loadingChain: false,
          });
        } catch (err: any) {
          console.error('Error calculando cadena multi-salto:', err);
          set({
            loadingChain: false,
            chainError: err?.response?.data?.detail || 'Error calculando cadena multi-salto.',
          });
        }
      },

      setEeProject: (project) => {
        set({ eeProject: project });
      },

      setSelectedSampleIndex: (idx) => {
        set({ selectedSampleIndex: idx });
      },

      setPointTreeHeight: (sampleIndex, heightM) => {
        const cleanHeight = Math.max(0, Number.isFinite(heightM) ? heightM : 0);
        set((state) => {
          const nextOverrides = { ...state.pointTreeOverrides, [sampleIndex]: cleanHeight };
          if (!state.profile || !state.profile.puntos) {
            return { pointTreeOverrides: nextOverrides };
          }

          const modifiedPoints = state.profile.puntos.map((p) =>
            p.sample_index === sampleIndex ? { ...p, altura_arbol_m: cleanHeight } : p
          );

          const nextProfile = recalculateProfileHeights(
            { ...state.profile, puntos: modifiedPoints },
            state.siteA.height_m,
            state.siteB.height_m,
            state.factorK,
            state.freqGhz,
            state.obstacles
          );

          return {
            pointTreeOverrides: nextOverrides,
            profile: nextProfile,
          };
        });
      },

      applyBulkPointTreeHeights: (edits) => {
        set((state) => {
          const nextOverrides = { ...state.pointTreeOverrides, ...edits };
          if (!state.profile || !state.profile.puntos) {
            return { pointTreeOverrides: nextOverrides };
          }

          const modifiedPoints = state.profile.puntos.map((p) => {
            if (edits[p.sample_index] !== undefined) {
              const h = Math.max(0, Number.isFinite(edits[p.sample_index]) ? edits[p.sample_index] : 0);
              return { ...p, altura_arbol_m: h };
            }
            return p;
          });

          const nextProfile = recalculateProfileHeights(
            { ...state.profile, puntos: modifiedPoints },
            state.siteA.height_m,
            state.siteB.height_m,
            state.factorK,
            state.freqGhz,
            state.obstacles
          );

          return {
            pointTreeOverrides: nextOverrides,
            profile: nextProfile,
          };
        });
      },

      restorePointTreeHeight: (sampleIndex) => {
        set((state) => {
          const nextOverrides = { ...state.pointTreeOverrides };
          delete nextOverrides[sampleIndex];

          if (!state.profile || !state.profile.puntos) {
            return { pointTreeOverrides: nextOverrides };
          }

          const modifiedPoints = state.profile.puntos.map((p) =>
            p.sample_index === sampleIndex
              ? { ...p, altura_arbol_m: p.altura_arbol_auto_m ?? 0 }
              : p
          );

          const nextProfile = recalculateProfileHeights(
            { ...state.profile, puntos: modifiedPoints },
            state.siteA.height_m,
            state.siteB.height_m,
            state.factorK,
            state.freqGhz,
            state.obstacles
          );

          return {
            pointTreeOverrides: nextOverrides,
            profile: nextProfile,
          };
        });
      },

      restoreAllPointTreeHeights: () => {
        set((state) => {
          if (!state.profile || !state.profile.puntos) {
            return { pointTreeOverrides: {} };
          }

          const modifiedPoints = state.profile.puntos.map((p) => ({
            ...p,
            altura_arbol_m: p.altura_arbol_auto_m ?? 0,
          }));

          const nextProfile = recalculateProfileHeights(
            { ...state.profile, puntos: modifiedPoints },
            state.siteA.height_m,
            state.siteB.height_m,
            state.factorK,
            state.freqGhz,
            state.obstacles
          );

          return {
            pointTreeOverrides: {},
            profile: nextProfile,
          };
        });
      },

      setAllTreesHeight: (heightM) => {
        const state = get();
        if (!state.profile || !state.profile.puntos || state.profile.puntos.length === 0) return;
        const cleanH = Math.max(0, Number.isFinite(heightM) ? heightM : 0);
        const edits: Record<number, number> = {};
        state.profile.puntos.forEach((p) => {
          edits[p.sample_index] = cleanH;
        });
        get().applyBulkPointTreeHeights(edits);
      },

      clearAllTrees: () => {
        get().setAllTreesHeight(0);
      },

      setRangeTreeHeight: (startKm, endKm, heightM) => {
        const state = get();
        if (!state.profile || !state.profile.puntos || state.profile.puntos.length === 0) return;
        const cleanH = Math.max(0, Number.isFinite(heightM) ? heightM : 0);
        const minK = Math.min(startKm, endKm);
        const maxK = Math.max(startKm, endKm);
        const edits: Record<number, number> = {};
        state.profile.puntos.forEach((p) => {
          if (p.distancia_km >= minK && p.distancia_km <= maxK) {
            edits[p.sample_index] = cleanH;
          }
        });
        get().applyBulkPointTreeHeights(edits);
      },

      setPointBuildingHeight: (sampleIndex, heightM) => {
        const cleanHeight = Math.max(0, Number.isFinite(heightM) ? heightM : 0);
        set((state) => {
          const nextOverrides = { ...state.pointBuildingOverrides, [sampleIndex]: cleanHeight };
          if (!state.profile || !state.profile.puntos) {
            return { pointBuildingOverrides: nextOverrides };
          }

          const modifiedPoints = state.profile.puntos.map((p) =>
            p.sample_index === sampleIndex
              ? {
                  ...p,
                  altura_edificio_m: cleanHeight,
                  tipo_estructura: p.tipo_estructura || (cleanHeight > 0 ? 'edificio_manual' : null),
                }
              : p
          );

          const nextProfile = recalculateProfileHeights(
            { ...state.profile, puntos: modifiedPoints },
            state.siteA.height_m,
            state.siteB.height_m,
            state.factorK,
            state.freqGhz,
            state.obstacles
          );

          return {
            pointBuildingOverrides: nextOverrides,
            profile: nextProfile,
          };
        });
      },

      restorePointBuildingHeight: (sampleIndex) => {
        set((state) => {
          const nextOverrides = { ...state.pointBuildingOverrides };
          delete nextOverrides[sampleIndex];

          if (!state.profile || !state.profile.puntos) {
            return { pointBuildingOverrides: nextOverrides };
          }

          const modifiedPoints = state.profile.puntos.map((p) =>
            p.sample_index === sampleIndex
              ? { ...p, altura_edificio_m: p.altura_edificio_auto_m ?? 0 }
              : p
          );

          const nextProfile = recalculateProfileHeights(
            { ...state.profile, puntos: modifiedPoints },
            state.siteA.height_m,
            state.siteB.height_m,
            state.factorK,
            state.freqGhz,
            state.obstacles
          );

          return {
            pointBuildingOverrides: nextOverrides,
            profile: nextProfile,
          };
        });
      },

      restoreAllPointBuildingHeights: () => {
        set((state) => {
          if (!state.profile || !state.profile.puntos) {
            return { pointBuildingOverrides: {} };
          }

          const modifiedPoints = state.profile.puntos.map((p) => ({
            ...p,
            altura_edificio_m: p.altura_edificio_auto_m ?? 0,
          }));

          const nextProfile = recalculateProfileHeights(
            { ...state.profile, puntos: modifiedPoints },
            state.siteA.height_m,
            state.siteB.height_m,
            state.factorK,
            state.freqGhz,
            state.obstacles
          );

          return {
            pointBuildingOverrides: {},
            profile: nextProfile,
          };
        });
      },

      applyBulkPointBuildingHeights: (edits) => {
        set((state) => {
          const nextOverrides = { ...state.pointBuildingOverrides, ...edits };
          if (!state.profile || !state.profile.puntos) {
            return { pointBuildingOverrides: nextOverrides };
          }

          const modifiedPoints = state.profile.puntos.map((p) => {
            if (edits[p.sample_index] !== undefined) {
              const h = Math.max(0, Number.isFinite(edits[p.sample_index]) ? edits[p.sample_index] : 0);
              return {
                ...p,
                altura_edificio_m: h,
                tipo_estructura: p.tipo_estructura || (h > 0 ? 'edificio_manual' : null),
              };
            }
            return p;
          });

          const nextProfile = recalculateProfileHeights(
            { ...state.profile, puntos: modifiedPoints },
            state.siteA.height_m,
            state.siteB.height_m,
            state.factorK,
            state.freqGhz,
            state.obstacles
          );

          return {
            pointBuildingOverrides: nextOverrides,
            profile: nextProfile,
          };
        });
      },

      setAllBuildingsHeight: (heightM) => {
        const state = get();
        if (!state.profile || !state.profile.puntos || state.profile.puntos.length === 0) return;
        const cleanH = Math.max(0, Number.isFinite(heightM) ? heightM : 0);
        const edits: Record<number, number> = {};
        state.profile.puntos.forEach((p) => {
          edits[p.sample_index] = cleanH;
        });
        get().applyBulkPointBuildingHeights(edits);
      },

      clearAllBuildings: () => {
        get().setAllBuildingsHeight(0);
      },

      setRangeBuildingHeight: (startKm, endKm, heightM) => {
        const state = get();
        if (!state.profile || !state.profile.puntos || state.profile.puntos.length === 0) return;
        const cleanH = Math.max(0, Number.isFinite(heightM) ? heightM : 0);
        const minK = Math.min(startKm, endKm);
        const maxK = Math.max(startKm, endKm);
        const edits: Record<number, number> = {};
        state.profile.puntos.forEach((p) => {
          if (p.distancia_km >= minK && p.distancia_km <= maxK) {
            edits[p.sample_index] = cleanH;
          }
        });
        get().applyBulkPointBuildingHeights(edits);
      },

      setLinkParams: (params) => {
        set((state) => {
          const newFreq = params.freqGhz !== undefined ? params.freqGhz : state.freqGhz;
          const newK = params.factorK !== undefined ? params.factorK : state.factorK;
          const newSamples = params.samples !== undefined ? params.samples : state.samples;
          const newSmoothing = params.smoothing !== undefined ? params.smoothing : state.smoothing;

          let nextProfile = state.profile;
          if (
            (params.factorK !== undefined || params.freqGhz !== undefined) &&
            state.profile &&
            state.profile.puntos &&
            state.profile.puntos.length > 0
          ) {
            nextProfile = recalculateProfileHeights(
              state.profile,
              state.siteA.height_m,
              state.siteB.height_m,
              newK,
              newFreq,
              state.obstacles
            );
          }

          return {
            freqGhz: newFreq,
            factorK: newK,
            samples: newSamples,
            smoothing: newSmoothing,
            profile: nextProfile,
          };
        });
        if (params.freqGhz !== undefined || params.factorK !== undefined) {
          if (get().topologyMode === 'PMP') {
            get().recalculatePmp();
          } else {
            get().recalculateBudget();
          }
        }
      },

      setEquipment: (data) => {
        set((state) => {
          const isSymmetric = data.symmetric !== undefined ? data.symmetric : state.symmetricEquipment;
          const rAId = data.radioAId !== undefined ? data.radioAId : state.selectedRadioAId;
          const rBId = isSymmetric ? rAId : (data.radioBId !== undefined ? data.radioBId : state.selectedRadioBId);
          const aAId = data.antennaAId !== undefined ? data.antennaAId : state.selectedAntennaAId;
          const aBId = isSymmetric ? aAId : (data.antennaBId !== undefined ? data.antennaBId : state.selectedAntennaBId);

          const radioAObj = state.radios.find((r) => r.id === rAId);
          const radioBObj = state.radios.find((r) => r.id === rBId);

          let nextFreq = state.freqGhz;
          let nextTxPower = data.txPower !== undefined ? data.txPower : state.txPowerDbm;
          let nextChannel = data.channelMhz !== undefined ? data.channelMhz : state.channelMhz;

          if (data.radioAId !== undefined && radioAObj) {
            nextFreq = getRadioDefaultFreq(radioAObj);
            if (data.txPower === undefined) {
              nextTxPower = radioAObj.tx_power_dbm ?? 24.0;
            }
            const chOpts = getRadioChannelOptions(radioAObj);
            if (!chOpts.includes(nextChannel)) {
              nextChannel = chOpts[Math.min(2, chOpts.length - 1)] || 80;
            }
          }

          const sensA = getRadioRxSensitivity(radioAObj, nextChannel);
          const sensB = radioBObj ? getRadioRxSensitivity(radioBObj, nextChannel) : sensA;
          const autoSensitivity = Math.max(sensA, sensB);

          let nextProfile = state.profile;
          if (
            nextFreq !== state.freqGhz &&
            state.profile &&
            state.profile.puntos &&
            state.profile.puntos.length > 0
          ) {
            nextProfile = recalculateProfileHeights(
              state.profile,
              state.siteA.height_m,
              state.siteB.height_m,
              state.factorK,
              nextFreq,
              state.obstacles
            );
          }

          return {
            selectedRadioAId: rAId,
            selectedRadioBId: rBId,
            selectedAntennaAId: aAId,
            selectedAntennaBId: aBId,
            symmetricEquipment: isSymmetric,
            freqGhz: nextFreq,
            txPowerDbm: nextTxPower,
            channelMhz: nextChannel,
            requiredCapacityMbps:
              data.requiredCapacityMbps !== undefined
                ? data.requiredCapacityMbps
                : state.requiredCapacityMbps,
            additionalLossesDb: data.losses !== undefined ? data.losses : state.additionalLossesDb,
            rxSensitivityDbm: autoSensitivity,
            minFadeMarginDb: data.minMargin !== undefined ? data.minMargin : state.minFadeMarginDb,
            profile: nextProfile,
          };
        });

        if (get().topologyMode === 'PMP') {
          get().recalculatePmp();
        } else {
          get().recalculateBudget();
        }
      },

      initCatalog: async () => {
        set({ loadingCatalog: true });
        try {
          let rads = await fetchRadios();
          let ants = await fetchAntennas();

          if (rads.length === 0 && ants.length === 0) {
            await seedCatalog();
            rads = await fetchRadios();
            ants = await fetchAntennas();
          }

          const state = get();
          const currentRadioAId = state.selectedRadioAId;
          const currentAntennaAId = state.selectedAntennaAId;

          const selectedRadio =
            rads.find((r) => r.id === currentRadioAId) || (rads.length > 0 ? rads[0] : undefined);
          const selectedAntenna =
            ants.find((a) => a.id === currentAntennaAId) || (ants.length > 0 ? ants[0] : undefined);

          const initialRadioId = selectedRadio ? selectedRadio.id : null;
          const initialAntennaId = selectedAntenna ? selectedAntenna.id : null;

          const hadSavedRadio =
            currentRadioAId !== null && rads.some((r) => r.id === currentRadioAId);
          const defaultFreq = hadSavedRadio ? state.freqGhz : getRadioDefaultFreq(selectedRadio);
          const defaultTx =
            hadSavedRadio && typeof state.txPowerDbm === 'number'
              ? state.txPowerDbm
              : (selectedRadio?.tx_power_dbm ?? 28.0);
          const chOpts = getRadioChannelOptions(selectedRadio);
          const defaultChannel =
            hadSavedRadio && chOpts.includes(state.channelMhz)
              ? state.channelMhz
              : chOpts.includes(80)
              ? 80
              : chOpts[Math.min(2, chOpts.length - 1)] || 80;
          const defaultSens = getRadioRxSensitivity(selectedRadio, defaultChannel);

          set({
            radios: rads,
            antennas: ants,
            selectedRadioAId: initialRadioId,
            selectedRadioBId: state.symmetricEquipment
              ? initialRadioId
              : state.selectedRadioBId ?? initialRadioId,
            selectedAntennaAId: initialAntennaId,
            selectedAntennaBId: state.symmetricEquipment
              ? initialAntennaId
              : state.selectedAntennaBId ?? initialAntennaId,
            freqGhz: defaultFreq,
            txPowerDbm: defaultTx,
            channelMhz: defaultChannel,
            rxSensitivityDbm: defaultSens,
            loadingCatalog: false,
          });

          const latest = get();
          if (latest.topologyMode === 'PMP') {
            if (hasValidSiteCoords(latest.pmpAp) && latest.pmpCpes.some((c) => hasValidCpeCoords(c))) {
              latest.recalculatePmp();
            }
          } else if (latest.profile) {
            latest.recalculateBudget();
          }
        } catch (err: any) {
          console.error('Error cargando catálogo:', err);
          set({ loadingCatalog: false });
        }
      },

      recalculateProfile: async () => {
        if (get().topologyMode === 'PMP') {
          return get().recalculatePmp();
        }

        const {
          siteA,
          siteB,
          freqGhz,
          factorK,
          samples,
          smoothing,
          exclusionZones,
          obstacles,
          pointTreeOverrides,
          pointBuildingOverrides,
          eeProject,
        } = get();

        if (!hasValidSiteCoords(siteA) || !hasValidSiteCoords(siteB)) {
          set({
            profile: null,
            budget: null,
            loadingProfile: false,
            profileError: null,
          });
          return;
        }

        set({ loadingProfile: true, profileError: null });
        try {
          const baseProfile = await computeElevationProfile({
            lat_a: siteA.lat,
            lon_a: siteA.lon,
            altura_a_m: siteA.height_m,
            lat_b: siteB.lat,
            lon_b: siteB.lon,
            altura_b_m: siteB.height_m,
            frecuencia_ghz: freqGhz,
            factor_k: factorK,
            samples: samples,
            suavizado: smoothing,
          });

          const canopyResult = await computeCanopyProfile({
            puntos: baseProfile.puntos,
            exclusiones: exclusionZones.map((z) => ({ inicio_km: z.inicio_km, fin_km: z.fin_km })),
            sobreescrituras_puntuales: pointTreeOverrides,
            sobreescrituras_edificios_puntuales: pointBuildingOverrides,
            obstaculos_manuales: obstacles
              .filter((o) => o.activo)
              .map((o) => ({
                distancia_km: o.distancia_km,
                altura_m: o.altura_m,
                ancho_m: o.ancho_m,
                nombre: o.nombre,
              })),
            ee_project: eeProject,
          });

          const fullProfile: ProfileResponse = {
            ...baseProfile,
            puntos: canopyResult.puntos,
            resumen_despeje: {
              ...baseProfile.resumen_despeje,
              puntos_con_obstruccion: canopyResult.total_obstrucciones_los,
              estado_linea_vista: canopyResult.estado_general,
            },
          };

          set({
            profile: fullProfile,
            loadingProfile: false,
          });

          get().recalculateBudget();
        } catch (err: any) {
          console.error('Error calculando perfil:', err);
          set({
            loadingProfile: false,
            profileError:
              err?.response?.data?.detail ||
              'Error consultando perfil de elevación. Verifica las coordenadas e intenta nuevamente.',
          });
        }
      },

      reapplyCanopyAndObstacles: async () => {
        const {
          profile,
          exclusionZones,
          obstacles,
          pointTreeOverrides,
          pointBuildingOverrides,
          eeProject,
        } = get();
        if (!profile || !profile.puntos || profile.puntos.length === 0) {
          return get().recalculateProfile();
        }

        try {
          const canopyResult = await computeCanopyProfile({
            puntos: profile.puntos,
            exclusiones: exclusionZones.map((z) => ({ inicio_km: z.inicio_km, fin_km: z.fin_km })),
            sobreescrituras_puntuales: pointTreeOverrides,
            sobreescrituras_edificios_puntuales: pointBuildingOverrides,
            obstaculos_manuales: obstacles
              .filter((o) => o.activo)
              .map((o) => ({
                distancia_km: o.distancia_km,
                altura_m: o.altura_m,
                ancho_m: o.ancho_m,
                nombre: o.nombre,
              })),
            ee_project: eeProject,
          });

          set({
            profile: {
              ...profile,
              puntos: canopyResult.puntos,
              resumen_despeje: {
                ...profile.resumen_despeje,
                puntos_con_obstruccion: canopyResult.total_obstrucciones_los,
                estado_linea_vista: canopyResult.estado_general,
              },
            },
          });
          get().recalculateBudget();
        } catch (err) {
          console.error('Error actualizando canopia:', err);
        }
      },

      recalculateBudget: async () => {
        const {
          profile,
          freqGhz,
          factorK,
          txPowerDbm,
          channelMhz,
          additionalLossesDb,
          minFadeMarginDb,
          radios,
          antennas,
          selectedRadioAId,
          selectedRadioBId,
          selectedAntennaAId,
          selectedAntennaBId,
        } = get();

        if (!profile || !profile.distancia_total_km || profile.distancia_total_km <= 0) {
          set({ budget: null, loadingBudget: false });
          return;
        }

        const distance = profile.distancia_total_km;

        const rA = radios.find((r) => r.id === selectedRadioAId);
        const rB = radios.find((r) => r.id === selectedRadioBId);
        const aA = antennas.find((a) => a.id === selectedAntennaAId);
        const aB = antennas.find((a) => a.id === selectedAntennaBId);

        const gainA = aA ? aA.ganancia_dbi : (rA?.ganancia_integrada_dbi ?? 0);
        const gainB = aB ? aB.ganancia_dbi : (rB?.ganancia_integrada_dbi ?? 0);

        const sensA = getRadioRxSensitivity(rA, channelMhz);
        const sensB = rB ? getRadioRxSensitivity(radioBObjFallback(rB, rA), channelMhz) : sensA;
        const autoRxSens = Math.max(sensA, sensB);

        const tpA = rA?.throughput_gbps ?? null;
        const tpB = rB?.throughput_gbps ?? tpA;
        const effectiveTpGbps = tpA && tpB ? Math.min(tpA, tpB) : tpA || tpB || null;

        const pts = profile.puntos || [];
        const elevA = pts.length > 0 ? Number(pts[0].elevacion_terreno_m || 0) : 632.0;
        const elevB = pts.length > 0 ? Number(pts[pts.length - 1].elevacion_terreno_m || 0) : 265.0;
        const altA = elevA + Number(get().siteA.height_m || 25.0);
        const altB = elevB + Number(get().siteB.height_m || 30.0);

        set({ loadingBudget: true, budgetError: null, rxSensitivityDbm: autoRxSens });
        try {
          const budgetRes = await computeRFBudget({
            distancia_km: distance,
            frecuencia_ghz: freqGhz,
            potencia_tx_dbm: txPowerDbm,
            ganancia_antena_a_dbi: gainA,
            ganancia_antena_b_dbi: gainB,
            perdidas_adicionales_db: additionalLossesDb,
            altitud_a_m: altA,
            altitud_b_m: altB,
            sensibilidad_rx_dbm: autoRxSens,
            margen_disponibilidad_min_db: minFadeMarginDb,
            ancho_canal_mhz: channelMhz,
            factor_k: factorK,
            radio_id: selectedRadioAId,
            sensibilidad_rx_map: rA?.sensibilidad_rx_dbm ?? null,
            throughput_radio_gbps: effectiveTpGbps,
          });

          set({
            budget: budgetRes,
            loadingBudget: false,
          });
        } catch (err: any) {
          console.error('Error calculando presupuesto RF:', err);
          set({
            loadingBudget: false,
            budgetError: err?.response?.data?.detail || 'Error en cálculo de balance RF.',
          });
        }
      },

      addObstacle: (obs) => {
        const newObs: ManualObstacle = {
          ...obs,
          id: `obs_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        };
        set((state) => ({ obstacles: [...state.obstacles, newObs] }));
        get().reapplyCanopyAndObstacles();
      },

      removeObstacle: (id) => {
        set((state) => ({ obstacles: state.obstacles.filter((o) => o.id !== id) }));
        get().reapplyCanopyAndObstacles();
      },

      toggleObstacle: (id) => {
        set((state) => ({
          obstacles: state.obstacles.map((o) => (o.id === id ? { ...o, activo: !o.activo } : o)),
        }));
        get().reapplyCanopyAndObstacles();
      },

      updateObstacle: (id, updates) => {
        set((state) => ({
          obstacles: state.obstacles.map((o) => (o.id === id ? { ...o, ...updates } : o)),
        }));
        get().reapplyCanopyAndObstacles();
      },

      addExclusionZone: (zone) => {
        const newZone: ExclusionZone = {
          ...zone,
          id: `ex_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        };
        set((state) => ({ exclusionZones: [...state.exclusionZones, newZone] }));
        get().reapplyCanopyAndObstacles();
      },

      removeExclusionZone: (id) => {
        set((state) => ({ exclusionZones: state.exclusionZones.filter((z) => z.id !== id) }));
        get().reapplyCanopyAndObstacles();
      },
    }),
    {
      name: LINK_WORKSPACE_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        topologyMode: state.topologyMode,
        siteA: state.siteA,
        siteB: state.siteB,
        sites: state.sites,
        activeHopIndex: state.activeHopIndex,
        pmpAp: state.pmpAp,
        pmpCpes: state.pmpCpes,
        activeCpeId: state.activeCpeId,
        freqGhz: state.freqGhz,
        factorK: state.factorK,
        samples: state.samples,
        smoothing: state.smoothing,
        selectedRadioAId: state.selectedRadioAId,
        selectedRadioBId: state.selectedRadioBId,
        selectedAntennaAId: state.selectedAntennaAId,
        selectedAntennaBId: state.selectedAntennaBId,
        symmetricEquipment: state.symmetricEquipment,
        txPowerDbm: state.txPowerDbm,
        channelMhz: state.channelMhz,
        requiredCapacityMbps: state.requiredCapacityMbps,
        additionalLossesDb: state.additionalLossesDb,
        minFadeMarginDb: state.minFadeMarginDb,
        obstacles: state.obstacles,
        exclusionZones: state.exclusionZones,
        pointTreeOverrides: state.pointTreeOverrides,
        pointBuildingOverrides: state.pointBuildingOverrides,
        eeProject: state.eeProject,
      }),
      merge: (persistedState: any, currentState: LinkState) => {
        if (!persistedState || typeof persistedState !== 'object') {
          return currentState;
        }
        const merged: LinkState = { ...currentState, ...persistedState };
        merged.topologyMode =
          merged.topologyMode === 'PMP' ? 'PMP' : 'PTP_MULTIHOP';

        if (!Array.isArray(merged.pmpCpes) || merged.pmpCpes.length === 0) {
          merged.pmpCpes = [initialCpe1, initialCpe2];
        }
        if (!merged.pmpAp || typeof merged.pmpAp !== 'object') {
          merged.pmpAp = { name: 'Estación Base (AP)', lat: null, lon: null, height_m: 30.0 };
        }

        if (Array.isArray(merged.sites) && merged.sites.length >= 2) {
          const hopIdx = Math.min(
            Math.max(0, Number(merged.activeHopIndex) || 0),
            merged.sites.length - 2
          );
          merged.activeHopIndex = hopIdx;
          if (merged.topologyMode === 'PTP_MULTIHOP') {
            merged.siteA = merged.sites[hopIdx];
            merged.siteB = merged.sites[hopIdx + 1];
          }
        }

        if (merged.topologyMode === 'PMP') {
          const targetCpe =
            merged.pmpCpes.find((c) => c.id === merged.activeCpeId) || merged.pmpCpes[0];
          merged.activeCpeId = targetCpe.id;
          merged.siteA = merged.pmpAp;
          merged.siteB = cpeToSiteConfig(targetCpe);
        }

        return merged;
      },
    }
  )
);

function radioBObjFallback(rB?: Radio, rA?: Radio): Radio | undefined {
  return rB || rA;
}
