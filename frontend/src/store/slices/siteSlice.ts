import {
  areAllSitesValid,
  hasValidSiteCoords,
  SiteConfig,
  ValidatedSiteConfig,
} from '../../types';
import {
  computeCanopyProfile,
  computeChainProfile,
  computeChainRFBudget,
} from '../../services/api';
import {
  SiteSlice,
  StoreGet,
  StoreSet,
} from '../types/linkStoreTypes';
import {
  cpeToSiteConfig,
  createBlankCpeNode,
  createBlankSite,
  getRadioRxSensitivity,
  pushMapHistorySnapshot,
  recalculateProfileHeights,
  resolveHopEquipment,
} from '../helpers/linkStoreHelpers';
import { resolveAntennaGainDbi } from '../../utils/rfUtils';

// Crea el slice de administración de sitios PTP y enlaces multi-salto.
export const createSiteSlice = (set: StoreSet, get: StoreGet): SiteSlice => ({
  siteA: createBlankSite(24.0),
  siteB: createBlankSite(30.0),
  sites: [createBlankSite(24.0), createBlankSite(30.0)],
  activeHopIndex: 0,
  chainProfile: null,
  chainBudget: null,
  loadingChain: false,
  chainError: null,
  history: [],

  // Configura parámetros del Sitio A y actualiza el salto multi-salto activo.
  setSiteA: (updates) => {
    if (get().topologyMode === 'PMP') {
      get().setPmpAp(updates);
      return;
    }

    set((state) => {
      const isCoordChange = updates.lat !== undefined || updates.lon !== undefined;
      const nextHistory = isCoordChange
        ? pushMapHistorySnapshot(state.history, state)
        : state.history;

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
        history: nextHistory,
      };
    });
    if (updates.height_m !== undefined) {
      get().recalculateBudget();
    }
  },

  // Configura parámetros del Sitio B y actualiza el salto multi-salto activo.
  setSiteB: (updates) => {
    if (get().topologyMode === 'PMP') {
      get().updatePmpCpe(get().activeCpeId, updates);
      return;
    }

    set((state) => {
      const isCoordChange = updates.lat !== undefined || updates.lon !== undefined;
      const nextHistory = isCoordChange
        ? pushMapHistorySnapshot(state.history, state)
        : state.history;

      const nextSiteB = { ...state.siteB, ...updates };
      const nextSites = [...state.sites];
      const targetHopSiteIdx = state.activeHopIndex + 1;
      if (nextSites[targetHopSiteIdx]) {
        nextSites[targetHopSiteIdx] = nextSiteB;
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
        history: nextHistory,
      };
    });
    if (updates.height_m !== undefined) {
      get().recalculateBudget();
    }
  },

  // Aplica alturas óptimas calculadas por despeje a ambos extremos del enlace.
  applyOptimalHeights: (heightA, heightB) => {
    const mode = get().topologyMode;
    if (mode === 'PMP') {
      set((s) => {
        const nextAp = { ...s.pmpAp, height_m: heightA };
        const nextCpes = s.pmpCpes.map((c) =>
          c.id === s.activeCpeId ? { ...c, height_m: heightB } : c
        );
        const activeCpe = nextCpes.find((c) => c.id === s.activeCpeId);
        let nextProfile = s.profile;
        if (nextProfile && nextProfile.puntos && nextProfile.puntos.length > 0) {
          nextProfile = recalculateProfileHeights(
            nextProfile,
            heightA,
            heightB,
            s.factorK,
            s.freqGhz,
            s.obstacles
          );
        }
        return {
          pmpAp: nextAp,
          pmpCpes: nextCpes,
          siteA: nextAp,
          siteB: activeCpe
            ? { name: activeCpe.name, lat: activeCpe.lat, lon: activeCpe.lon, height_m: heightB }
            : s.siteB,
          profile: nextProfile,
        };
      });
      get().recalculateBudget();
    } else {
      set((s) => {
        const nextSiteA = { ...s.siteA, height_m: heightA };
        const nextSiteB = { ...s.siteB, height_m: heightB };
        const nextSites = [...s.sites];
        if (nextSites[s.activeHopIndex]) {
          nextSites[s.activeHopIndex] = nextSiteA;
        }
        if (nextSites[s.activeHopIndex + 1]) {
          nextSites[s.activeHopIndex + 1] = nextSiteB;
        }
        let nextProfile = s.profile;
        if (nextProfile && nextProfile.puntos && nextProfile.puntos.length > 0) {
          nextProfile = recalculateProfileHeights(
            nextProfile,
            heightA,
            heightB,
            s.factorK,
            s.freqGhz,
            s.obstacles
          );
        }
        return {
          siteA: nextSiteA,
          siteB: nextSiteB,
          sites: nextSites,
          profile: nextProfile,
        };
      });
      get().recalculateBudget();
      if (get().topologyMode === 'PTP_MULTIHOP') {
        get().recalculateChain();
      }
    }
  },

  // Limpia las coordenadas y reinicia los sitios a su estado en blanco.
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
      hopEquipmentByIndex: {},
    });
  },

  // Añade un nuevo salto a la cadena de sitios y selecciona el nuevo tramo.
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

  // Elimina un sitio de la cadena preservando un mínimo de dos sitios activos.
  removeSite: (index) => {
    const state = get();
    if (state.sites.length <= 2) return;

    const nextHistory = pushMapHistorySnapshot(state.history, state);
    const nextSites = state.sites.filter((_, idx) => idx !== index);
    const nextHopIdx = Math.min(state.activeHopIndex, nextSites.length - 2);
    const nextHopEq = resolveHopEquipment(state, nextHopIdx);

    set({
      sites: nextSites,
      activeHopIndex: nextHopIdx,
      siteA: nextSites[nextHopIdx],
      siteB: nextSites[nextHopIdx + 1],
      selectedRadioAId: nextHopEq.radioAId,
      selectedRadioBId: nextHopEq.radioBId,
      selectedAntennaAId: nextHopEq.antennaAId,
      selectedAntennaBId: nextHopEq.antennaBId,
      symmetricEquipment: nextHopEq.symmetric,
      profile: null,
      budget: null,
      chainProfile: nextSites.length > 2 ? state.chainProfile : null,
      chainBudget: nextSites.length > 2 ? state.chainBudget : null,
      history: nextHistory,
    });

    if (hasValidSiteCoords(nextSites[nextHopIdx]) && hasValidSiteCoords(nextSites[nextHopIdx + 1])) {
      get().recalculateProfile();
    }
    if (nextSites.length > 2 && areAllSitesValid(nextSites)) {
      get().recalculateChain();
    }
  },

  // Actualiza los datos de un sitio específico en la cadena por su índice.
  updateSite: (index, updates) => {
    set((state) => {
      const nextSites = [...state.sites];
      if (!nextSites[index]) return state;

      const isCoordChange = updates.lat !== undefined || updates.lon !== undefined;
      const nextHistory = isCoordChange
        ? pushMapHistorySnapshot(state.history, state)
        : state.history;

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
        history: nextHistory,
      };
    });
  },

  // Deshace la última acción del mapa restaurando el estado previo de los nodos.
  undoMapAction: () => {
    const state = get();
    if (!state.history || state.history.length === 0) {
      return false;
    }
    const nextHistory = [...state.history];
    const previous = nextHistory.pop()!;

    set((s) => ({
      ...s,
      sites: previous.sites,
      siteA: previous.siteA,
      siteB: previous.siteB,
      pmpAp: previous.pmpAp,
      pmpCpes: previous.pmpCpes,
      activeHopIndex: previous.activeHopIndex ?? s.activeHopIndex,
      activeCpeId: previous.activeCpeId ?? s.activeCpeId,
      history: nextHistory,
    }));

    if (get().topologyMode === 'PMP') {
      get().recalculatePmp();
    } else {
      get().recalculateProfile();
      if (get().sites.length > 2) {
        get().recalculateChain();
      }
    }
    return true;
  },

  // Selecciona el salto activo a visualizar y analizar en la cadena multi-salto.
  setActiveHopIndex: (index) => {
    const state = get();
    if (index < 0 || index >= state.sites.length - 1) return;
    if (index === state.activeHopIndex) return;

    const nextSiteA = state.sites[index];
    const nextSiteB = state.sites[index + 1];
    const hopEq = resolveHopEquipment(state, index);

    const radioAObj = state.radios.find((r) => r.id === hopEq.radioAId);
    const radioBObj = state.radios.find(
      (r) => r.id === (hopEq.symmetric ? hopEq.radioAId : hopEq.radioBId)
    );
    const sensA = getRadioRxSensitivity(radioAObj, state.channelMhz);
    const sensB = radioBObj ? getRadioRxSensitivity(radioBObj, state.channelMhz) : sensA;

    set({
      activeHopIndex: index,
      siteA: nextSiteA,
      siteB: nextSiteB,
      selectedRadioAId: hopEq.radioAId,
      selectedRadioBId: hopEq.symmetric ? hopEq.radioAId : hopEq.radioBId,
      selectedAntennaAId: hopEq.antennaAId,
      selectedAntennaBId: hopEq.symmetric ? hopEq.antennaAId : hopEq.antennaBId,
      symmetricEquipment: hopEq.symmetric,
      rxSensitivityDbm: Math.max(sensA, sensB),
      profile: null,
      budget: null,
      profileError: null,
    });

    if (hasValidSiteCoords(nextSiteA) && hasValidSiteCoords(nextSiteB)) {
      get().recalculateProfile();
    }
  },

  // Recalcula el perfil y balance de potencia acumulado en toda la cadena.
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

      const enrichedHops = await Promise.all(
        chainProf.hops.map(async (h) => {
          const pts = h.profile?.puntos || [];
          if (pts.length === 0) return h;
          try {
            const canopyRes = await computeCanopyProfile({
              puntos: pts,
              exclusiones: [],
              sobreescrituras_puntuales: [],
              sobreescrituras_edificios_puntuales: [],
              obstaculos_manuales: [],
              ee_project: state.eeProject,
            });
            return {
              ...h,
              profile: {
                ...h.profile,
                puntos: canopyRes.puntos,
                resumen_despeje: {
                  ...h.profile.resumen_despeje,
                  puntos_con_obstruccion: canopyRes.total_obstrucciones_los,
                  estado_linea_vista: canopyRes.estado_general,
                },
              },
            };
          } catch {
            return h;
          }
        })
      );
      chainProf.hops = enrichedHops;

      const hopInputs = chainProf.hops.map((h) => {
        const hopEq = resolveHopEquipment(state, h.hop_index);
        const aA = state.antennas.find((a) => a.id === hopEq.antennaAId);
        const effAntBId = hopEq.symmetric ? hopEq.antennaAId : hopEq.antennaBId;
        const aB = state.antennas.find((a) => a.id === effAntBId) || aA;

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
          ganancia_antena_a_dbi: resolveAntennaGainDbi(aA, state.freqGhz, 30.0),
          ganancia_antena_b_dbi: resolveAntennaGainDbi(aB, state.freqGhz, 30.0),
          perdidas_adicionales_db: state.additionalLossesDb,
          altitud_a_m: elevFrom + Number(h.site_from.height_m || 25),
          altitud_b_m: elevTo + Number(h.site_to.height_m || 25),
          sensibilidad_rx_dbm: state.rxSensitivityDbm,
          margen_disponibilidad_min_db: state.minFadeMarginDb,
          ancho_canal_mhz: state.channelMhz,
          factor_k: state.factorK,
          radio_id: hopEq.radioAId,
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
});

