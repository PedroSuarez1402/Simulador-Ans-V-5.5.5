import { create } from 'zustand';
import {
  Antenna,
  ExclusionZone,
  ManualObstacle,
  ProfileResponse,
  Radio,
  RFBudgetResponse,
  SiteConfig,
} from '../types';
import {
  computeCanopyProfile,
  computeElevationProfile,
  computeRFBudget,
  fetchAntennas,
  fetchRadios,
  seedCatalog,
} from '../services/api';

interface LinkState {
  // Sitios A y B
  siteA: SiteConfig;
  siteB: SiteConfig;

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

  // Vegetación y Obstáculos
  obstacles: ManualObstacle[];
  exclusionZones: ExclusionZone[];
  eeProject: string;

  // Acciones
  setSiteA: (updates: Partial<SiteConfig>) => void;
  setSiteB: (updates: Partial<SiteConfig>) => void;
  setEeProject: (project: string) => void;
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
    losses?: number;
    sensitivity?: number;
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

  freqGhz: 5.8,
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
  txPowerDbm: 27,
  additionalLossesDb: 2.0,
  rxSensitivityDbm: -75,
  minFadeMarginDb: 15.0,

  profile: null,
  loadingProfile: false,
  profileError: null,

  budget: null,
  loadingBudget: false,
  budgetError: null,

  obstacles: [],
  exclusionZones: [],
  eeProject: 'saf-link-planner',

  // Actualizar Sitio A
  setSiteA: (updates) => {
    set((state) => ({ siteA: { ...state.siteA, ...updates } }));
  },

  // Actualizar Sitio B
  setSiteB: (updates) => {
    set((state) => ({ siteB: { ...state.siteB, ...updates } }));
  },

  setEeProject: (project) => {
    set({ eeProject: project });
  },

  // Actualizar parámetros de enlace
  setLinkParams: (params) => {
    set((state) => ({
      freqGhz: params.freqGhz !== undefined ? params.freqGhz : state.freqGhz,
      factorK: params.factorK !== undefined ? params.factorK : state.factorK,
      samples: params.samples !== undefined ? params.samples : state.samples,
      smoothing: params.smoothing !== undefined ? params.smoothing : state.smoothing,
    }));
  },

  // Actualizar configuración de equipos
  setEquipment: (data) => {
    set((state) => {
      const isSymmetric = data.symmetric !== undefined ? data.symmetric : state.symmetricEquipment;
      const rA = data.radioAId !== undefined ? data.radioAId : state.selectedRadioAId;
      const rB = isSymmetric ? rA : (data.radioBId !== undefined ? data.radioBId : state.selectedRadioBId);
      const aA = data.antennaAId !== undefined ? data.antennaAId : state.selectedAntennaAId;
      const aB = isSymmetric ? aA : (data.antennaBId !== undefined ? data.antennaBId : state.selectedAntennaBId);

      return {
        selectedRadioAId: rA,
        selectedRadioBId: rB,
        selectedAntennaAId: aA,
        selectedAntennaBId: aB,
        symmetricEquipment: isSymmetric,
        txPowerDbm: data.txPower !== undefined ? data.txPower : state.txPowerDbm,
        additionalLossesDb: data.losses !== undefined ? data.losses : state.additionalLossesDb,
        rxSensitivityDbm: data.sensitivity !== undefined ? data.sensitivity : state.rxSensitivityDbm,
        minFadeMarginDb: data.minMargin !== undefined ? data.minMargin : state.minFadeMarginDb,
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

      const initialRadioId = rads.length > 0 ? rads[0].id : null;
      const initialAntennaId = ants.length > 0 ? ants[0].id : null;
      const defaultTx = rads.length > 0 && rads[0].tx_power_dbm ? rads[0].tx_power_dbm : 27;

      set({
        radios: rads,
        antennas: ants,
        selectedRadioAId: initialRadioId,
        selectedRadioBId: initialRadioId,
        selectedAntennaAId: initialAntennaId,
        selectedAntennaBId: initialAntennaId,
        txPowerDbm: defaultTx,
        loadingCatalog: false,
      });

      // Recalcular presupuesto RF con los equipos por defecto
      get().recalculateBudget();
    } catch (err: any) {
      console.error('Error cargando catálogo:', err);
      set({ loadingCatalog: false });
    }
  },

  // Recalcular elevación topográfica desde la API (con soporte de caché)
  recalculateProfile: async () => {
    const { siteA, siteB, freqGhz, factorK, samples, smoothing, exclusionZones, obstacles, eeProject } = get();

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

      // 2. Aplicar Canopia sobre los puntos de elevación
      const canopyResult = await computeCanopyProfile({
        puntos: baseProfile.puntos,
        exclusiones: exclusionZones.map((z) => ({ inicio_km: z.inicio_km, fin_km: z.fin_km })),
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
    const { profile, exclusionZones, obstacles, eeProject } = get();
    if (!profile || !profile.puntos || profile.puntos.length === 0) {
      return get().recalculateProfile();
    }

    try {
      const canopyResult = await computeCanopyProfile({
        puntos: profile.puntos,
        exclusiones: exclusionZones.map((z) => ({ inicio_km: z.inicio_km, fin_km: z.fin_km })),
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

  // Recalcular presupuesto de potencia RF
  recalculateBudget: async () => {
    const {
      profile,
      freqGhz,
      txPowerDbm,
      additionalLossesDb,
      rxSensitivityDbm,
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

    const gainA = (aA?.ganancia_dbi ?? 0) + (rA?.ganancia_integrada_dbi ?? 0);
    const gainB = (aB?.ganancia_dbi ?? 0) + (rB?.ganancia_integrada_dbi ?? 0);

    set({ loadingBudget: true, budgetError: null });
    try {
      const budgetRes = await computeRFBudget({
        distancia_km: distance,
        frecuencia_ghz: freqGhz,
        potencia_tx_dbm: txPowerDbm,
        ganancia_antena_a_dbi: gainA,
        ganancia_antena_b_dbi: gainB,
        perdidas_adicionales_db: additionalLossesDb,
        sensibilidad_rx_dbm: rxSensitivityDbm,
        margen_disponibilidad_min_db: minFadeMarginDb,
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
