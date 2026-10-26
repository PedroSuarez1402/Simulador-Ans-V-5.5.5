import { create } from 'zustand';
import {
  Antenna,
  ChainProfileResponse,
  ChainRFBudgetResponse,
  ExclusionZone,
  ManualObstacle,
  ProfileResponse,
  Radio,
  RFBudgetResponse,
  SiteConfig,
} from '../types';
import {
  computeCanopyProfile,
  computeChainProfile,
  computeChainRFBudget,
  computeElevationProfile,
  computeRFBudget,
  fetchAntennas,
  fetchRadios,
  seedCatalog,
} from '../services/api';

interface LinkState {
  // Sitios A y B (compatibilidad directa con salto activo)
  siteA: SiteConfig;
  siteB: SiteConfig;

  // Cadena de Sitios Consecutivos (Multi-Salto A -> B -> C ...)
  sites: SiteConfig[];
  activeHopIndex: number;
  chainProfile: ChainProfileResponse | null;
  chainBudget: ChainRFBudgetResponse | null;
  loadingChain: boolean;
  chainError: string | null;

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

  // Resultados de Cálculos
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

  // Acciones
  setSiteA: (updates: Partial<SiteConfig>) => void;
  setSiteB: (updates: Partial<SiteConfig>) => void;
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
  setPointBuildingHeight: (sampleIndex: number, heightM: number) => void;
  restorePointBuildingHeight: (sampleIndex: number) => void;
  restoreAllPointBuildingHeights: () => void;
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

export function getRadioRxSensitivity(radio?: Radio, channelMhz: number = 80): number {
  const sensMap = radio?.sensibilidad_rx_dbm;
  if (sensMap && typeof sensMap === 'object') {
    const direct = sensMap[String(Math.round(channelMhz))];
    if (direct !== undefined && direct !== null && !Number.isNaN(Number(direct))) {
      return Number(direct);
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
      const val = Number(sensMap[String(closestKey)]);
      if (Number.isFinite(val)) return val;
    }
  }
  return -96.0;
}

/**
 * Recalcula instantáneamente la geometría del perfil (LOS, curvatura, Fresnel, árboles, edificios y despejes)
 * en el frontend (0 ms de latencia) ante cambios de altura de antenas, factor K o edición de árboles/edificios,
 * sin necesidad de re-consultar las cotas de terreno ni esperar al backend.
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

    // Línea de vista recta geométrica
    const losStraight = endpointA + (endpointB - endpointA) * (d1 / totalDist);

    // Abombamiento terrestre en metros
    const bulgeK = ((d1 * d2) / (2.0 * earthRadiusKm * kEff)) * 1000.0;
    const bulgeWorst = ((d1 * d2) / (2.0 * earthRadiusKm * kWorst)) * 1000.0;

    const losEffective = losStraight - bulgeK;
    const losWorst = losStraight - bulgeWorst;

    // Radio de la primera zona de Fresnel (60%)
    const f1 = 17.32 * Math.sqrt((d1 * d2) / (Math.max(freqGhz, 0.1) * totalDist));
    const fresnel60 = 0.60 * f1;

    const fresnelUpper = losEffective + fresnel60;
    const fresnelLower = losEffective - fresnel60;

    // Cota del obstáculo (terreno + máx(árbol, edificio, obstáculo manual activo))
    const treeH = Math.max(0, p.altura_arbol_m || 0);
    let bldgH = Math.max(0, p.altura_edificio_m || 0);

    for (const obs of activeObstacles) {
      const halfW = Math.max(0.005, (obs.ancho_m || 15) / 1000.0) / 2.0;
      if (d1 >= obs.distancia_km - halfW && d1 <= obs.distancia_km + halfW) {
        bldgH = Math.max(bldgH, Math.max(0, obs.altura_m || 0));
      }
    }

    const obsTop = p.elevacion_terreno_m + Math.max(treeH, bldgH);

    // Holguras respecto a peor caso LOS y 60% Fresnel
    const margenLos = Math.round((losWorst - obsTop) * 100) / 100;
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
      cota_los_m: Math.round(losEffective * 100) / 100,
      cota_los_worst_m: Math.round(losWorst * 100) / 100,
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

export const useLinkStore = create<LinkState>((set, get) => ({
  // Valores iniciales por defecto (enlace real Boyacá: Tunja a Paipa)
  siteA: {
    name: 'ALPINA',
    lat: 4.91714,
    lon: -73.94213,
    height_m: 24.0,
  },
  siteB: {
    name: 'NODO ZIPAQUIRÁ',
    lat: 5.03668,
    lon: -73.98858,
    height_m: 30.0,
  },

  // Cadena de Sitios Consecutivos (Multi-Salto A -> B -> C ...)
  sites: [
    { name: 'ALPINA', lat: 4.91714, lon: -73.94213, height_m: 24.0 },
    { name: 'NODO ZIPAQUIRÁ', lat: 5.03668, lon: -73.98858, height_m: 30.0 },
  ],
  activeHopIndex: 0,
  chainProfile: null,
  chainBudget: null,
  loadingChain: false,
  chainError: null,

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

  // Actualizar Sitio A (con recálculo automático reactivo si cambia la altura)
  setSiteA: (updates) => {
    set((state) => {
      const nextSiteA = { ...state.siteA, ...updates };
      const nextSites = [...state.sites];
      if (nextSites[state.activeHopIndex]) {
        nextSites[state.activeHopIndex] = nextSiteA;
      }
      let nextProfile = state.profile;
      if (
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
      return { siteA: nextSiteA, sites: nextSites, profile: nextProfile };
    });
    if (updates.height_m !== undefined) {
      get().recalculateBudget();
    }
  },

  // Actualizar Sitio B (con recálculo automático reactivo si cambia la altura)
  setSiteB: (updates) => {
    set((state) => {
      const nextSiteB = { ...state.siteB, ...updates };
      const nextSites = [...state.sites];
      if (nextSites[state.activeHopIndex + 1]) {
        nextSites[state.activeHopIndex + 1] = nextSiteB;
      }
      let nextProfile = state.profile;
      if (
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
      return { siteB: nextSiteB, sites: nextSites, profile: nextProfile };
    });
    if (updates.height_m !== undefined) {
      get().recalculateBudget();
    }
  },

  // Añadir un nuevo sitio consecutivo a la cadena (e.g. Sitio C, Sitio D...)
  addSite: (customSite) => {
    const state = get();
    const count = state.sites.length;
    const charCode = 65 + count; // 'C' for 2, 'D' for 3, etc.
    const defaultLetter = charCode <= 90 ? String.fromCharCode(charCode) : `${count + 1}`;
    const lastSite = state.sites[state.sites.length - 1];

    const newSite: SiteConfig = {
      name: customSite?.name || `SITIO ${defaultLetter}`,
      lat: customSite?.lat ?? Number((lastSite.lat + 0.05).toFixed(6)),
      lon: customSite?.lon ?? Number((lastSite.lon - 0.04).toFixed(6)),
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
    });

    get().recalculateProfile();
    get().recalculateChain();
  },

  // Eliminar un sitio de la cadena
  removeSite: (index) => {
    const state = get();
    if (state.sites.length <= 2) return; // Mínimo 2 sitios

    const nextSites = state.sites.filter((_, idx) => idx !== index);
    const nextHopIdx = Math.min(state.activeHopIndex, nextSites.length - 2);

    set({
      sites: nextSites,
      activeHopIndex: nextHopIdx,
      siteA: nextSites[nextHopIdx],
      siteB: nextSites[nextHopIdx + 1],
      profile: null,
      budget: null,
    });

    get().recalculateProfile();
    get().recalculateChain();
  },

  // Actualizar cualquier sitio específico por índice
  updateSite: (index, updates) => {
    set((state) => {
      const nextSites = [...state.sites];
      if (!nextSites[index]) return state;
      nextSites[index] = { ...nextSites[index], ...updates };

      let nextSiteA = state.siteA;
      let nextSiteB = state.siteB;
      if (index === state.activeHopIndex) {
        nextSiteA = nextSites[index];
      }
      if (index === state.activeHopIndex + 1) {
        nextSiteB = nextSites[index];
      }

      return {
        sites: nextSites,
        siteA: nextSiteA,
        siteB: nextSiteB,
      };
    });
  },

  // Cambiar de salto activo en inspección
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

    get().recalculateProfile();
  },

  // Recalcular métricas consolidadas de la cadena completa (DEM + ITU-R P0)
  recalculateChain: async () => {
    const state = get();
    if (state.sites.length < 2) return;

    set({ loadingChain: true, chainError: null });
    try {
      const chainProf = await computeChainProfile({
        sites: state.sites,
        frecuencia_ghz: state.freqGhz,
        factor_k: state.factorK,
        samples_per_hop: 100,
      });

      const hopInputs = chainProf.hops.map((h) => ({
        hop_index: h.hop_index,
        site_from_name: h.site_from.name,
        site_to_name: h.site_to.name,
        distancia_km: h.profile.distancia_total_km,
        frecuencia_ghz: state.freqGhz,
        potencia_tx_dbm: state.txPowerDbm,
        ganancia_antena_a_dbi: 30.0,
        ganancia_antena_b_dbi: 30.0,
        perdidas_adicionales_db: state.additionalLossesDb,
        sensibilidad_rx_dbm: state.rxSensitivityDbm,
        margen_disponibilidad_min_db: state.minFadeMarginDb,
        ancho_canal_mhz: state.channelMhz,
        factor_k: state.factorK,
        radio_id: state.selectedRadioAId,
      }));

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

  // Edición instantánea (0ms) de la altura de un árbol puntual en la tabla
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

  // Aplicación masiva de cambios de alturas desde la tabla de vegetación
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

  // Restaurar un punto específico a su altura automática satelital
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

  // Restaurar todos los puntos a las alturas automáticas satelitales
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

  // Edición instantánea (0ms) de la altura de una edificación/estructura puntual (en rojo)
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

  // Restaurar un edificio puntual a su altura automática satelital (Google Open Buildings 2.5D + OSM)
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

  // Restaurar todas las edificaciones a las alturas automáticas satelitales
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

  // Actualizar parámetros de enlace (con recálculo instantáneo de factor K / frecuencia)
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
      get().recalculateBudget();
    }
  },

  // Actualizar configuración de equipos (calcula automáticamente Sensibilidad RX, Frecuencia y Potencia TX del radio)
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

      // Si el usuario cambió de Radio A, cargamos los valores predeterminados de ese radio (igual que en Streamlit)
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

      // Sensibilidad RX calculada AUTOMÁTICAMENTE del radio y ancho de canal (peor caso entre A y B)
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
    // Inmediatamente recalcular presupuesto RF
    get().recalculateBudget();
  },

  // Cargar catálogo desde la API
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

      const currentRadioAId = get().selectedRadioAId;
      const currentAntennaAId = get().selectedAntennaAId;

      const selectedRadio = rads.find((r) => r.id === currentRadioAId) || (rads.length > 0 ? rads[0] : undefined);
      const selectedAntenna = ants.find((a) => a.id === currentAntennaAId) || (ants.length > 0 ? ants[0] : undefined);

      const initialRadioId = selectedRadio ? selectedRadio.id : null;
      const initialAntennaId = selectedAntenna ? selectedAntenna.id : null;
      const defaultFreq = getRadioDefaultFreq(selectedRadio);
      const defaultTx = selectedRadio?.tx_power_dbm ?? 24.0;
      const chOpts = getRadioChannelOptions(selectedRadio);
      const defaultChannel = chOpts.includes(80) ? 80 : chOpts[Math.min(2, chOpts.length - 1)] || 80;
      const defaultSens = getRadioRxSensitivity(selectedRadio, defaultChannel);

      set({
        radios: rads,
        antennas: ants,
        selectedRadioAId: initialRadioId,
        selectedRadioBId: initialRadioId,
        selectedAntennaAId: initialAntennaId,
        selectedAntennaBId: initialAntennaId,
        freqGhz: defaultFreq,
        txPowerDbm: defaultTx,
        channelMhz: defaultChannel,
        rxSensitivityDbm: defaultSens,
        loadingCatalog: false,
      });

      // Recalcular presupuesto RF con los equipos seleccionados
      get().recalculateBudget();
    } catch (err: any) {
      console.error('Error cargando catálogo:', err);
      set({ loadingCatalog: false });
    }
  },

  // Recalcular elevación topográfica desde la API (con soporte de caché)
  recalculateProfile: async () => {
    const { siteA, siteB, freqGhz, factorK, samples, smoothing, exclusionZones, obstacles, pointTreeOverrides, pointBuildingOverrides, eeProject } = get();

    set({ loadingProfile: true, profileError: null });
    try {
      // 1. Obtener perfil DEM (el backend ya maneja caché, reintentos y fallback a Open-Elevation)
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

      // 2. Aplicar Canopia y Edificaciones sobre los puntos de elevación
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

      // Recalcular balance RF
      get().recalculateBudget();
    } catch (err: any) {
      console.error('Error calculando perfil:', err);
      set({
        loadingProfile: false,
        profileError: err?.response?.data?.detail || 'Error consultando perfil de elevación. Reintentando...',
      });
    }
  },

  // Recalcular ÚNICAMENTE Canopia y Obstáculos sin tocar la API de elevación
  reapplyCanopyAndObstacles: async () => {
    const { profile, exclusionZones, obstacles, pointTreeOverrides, pointBuildingOverrides, eeProject } = get();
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

  // Recalcular presupuesto de potencia RF (incluyendo modelo ITU-R P0 y MCS automático en backend)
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

    const distance = profile?.distancia_total_km ?? 1.0;
    if (distance <= 0) return;

    const rA = radios.find((r) => r.id === selectedRadioAId);
    const rB = radios.find((r) => r.id === selectedRadioBId);
    const aA = antennas.find((a) => a.id === selectedAntennaAId);
    const aB = antennas.find((a) => a.id === selectedAntennaBId);

    const gainA = aA ? aA.ganancia_dbi : (rA?.ganancia_integrada_dbi ?? 0);
    const gainB = aB ? aB.ganancia_dbi : (rB?.ganancia_integrada_dbi ?? 0);

    // Sensibilidad RX proveniente estrictamente del radio / programa según el ancho de canal
    const sensA = getRadioRxSensitivity(rA, channelMhz);
    const sensB = rB ? getRadioRxSensitivity(rB, channelMhz) : sensA;
    const autoRxSens = Math.max(sensA, sensB);

    const tpA = rA?.throughput_gbps ?? null;
    const tpB = rB?.throughput_gbps ?? tpA;
    const effectiveTpGbps =
      tpA && tpB ? Math.min(tpA, tpB) : tpA || tpB || null;

    set({ loadingBudget: true, budgetError: null, rxSensitivityDbm: autoRxSens });
    try {
      const budgetRes = await computeRFBudget({
        distancia_km: distance,
        frecuencia_ghz: freqGhz,
        potencia_tx_dbm: txPowerDbm,
        ganancia_antena_a_dbi: gainA,
        ganancia_antena_b_dbi: gainB,
        perdidas_adicionales_db: additionalLossesDb,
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

  // Gestión de obstáculos (ahora usa reapplyCanopyAndObstacles para CERO llamadas a Open-Meteo)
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

  // Gestión de zonas de exclusión (CERO llamadas a Open-Meteo)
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
}));
