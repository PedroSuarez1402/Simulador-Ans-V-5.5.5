import {
  areAllHopsValid,
  hasValidSiteCoords,
  PmpCpeInput,
  PmpCpeNode,
  ProfileResponse,
} from '../../types';
import {
  computeCanopyProfile,
  computePmpBudget,
  isAbortError,
} from '../../services/api';
import {
  StoreGet,
  StoreSet,
  TopologySlice,
} from '../types/linkStoreTypes';
import { resolveAntennaGainDbi } from '../../utils/rfUtils';
import {
  cpeToSiteConfig,
  createBlankCpeNode,
  getRadioRxSensitivity,
  hasValidCpeCoords,
  initialCpe1,
  initialCpe2,
  pushMapHistorySnapshot,
  recalculateProfileHeights,
} from '../helpers/linkStoreHelpers';
import {
  buildHopSelectionPatch,
  snapshotActiveHopState,
} from '../helpers/ptpGraphMutations';

let activePmpController: AbortController | null = null;

export function abortActivePmpRequest(): void {
  if (activePmpController) {
    activePmpController.abort();
    activePmpController = null;
  }
}

// Crea el slice de topología y multipunto PMP con aislamiento de estado.
export const createTopologySlice = (set: StoreSet, get: StoreGet): TopologySlice => ({
  topologyMode: 'PTP_MULTIHOP',
  pmpAp: { name: 'Estación Base (AP)', lat: null, lon: null, height_m: 30.0 },
  pmpCpes: [initialCpe1, initialCpe2],
  activeCpeId: initialCpe1.id,
  pmpResults: null,
  loadingPmp: false,
  pmpError: null,

  // Alterna entre modo PTP Multi-Salto y Multipunto Radial PMP sin perder configuraciones.
  setTopologyMode: (mode) => {
    const state = get();
    if (mode === state.topologyMode) return;

    if (mode === 'PMP') {
      let nextAp = state.pmpAp;
      let nextCpes = state.pmpCpes.length > 0 ? [...state.pmpCpes] : [createBlankCpeNode(0)];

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

      const snapped = snapshotActiveHopState(state);
      const targetCpe =
        nextCpes.find((c) => c.id === state.activeCpeId) || nextCpes[0];
      const cachedRes = state.pmpResults?.results.find((r) => r.cpe_id === targetCpe.id);

      set({
        ...snapped,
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
      const hopIdx = Math.min(
        Math.max(0, state.activeHopIndex),
        Math.max(0, state.hops.length - 1)
      );
      const { fromNode, toNode, ...selectionPatch } = buildHopSelectionPatch(
        state,
        state.nodes,
        state.hops,
        hopIdx
      );

      set({
        topologyMode: 'PTP_MULTIHOP',
        ...selectionPatch,
        profileError: null,
        budgetError: null,
      });

      if (!selectionPatch.profile && hasValidSiteCoords(fromNode) && hasValidSiteCoords(toNode)) {
        get().recalculateProfile();
      }
      if (state.hops.length > 1 && areAllHopsValid(state.nodes, state.hops)) {
        get().recalculateChain();
      }
    }
  },

  // Modifica los parámetros y coordenadas de la estación base (AP) en PMP.
  setPmpAp: (updates) => {
    set((state) => {
      const isCoordChange = updates.lat !== undefined || updates.lon !== undefined;
      const nextHistory = isCoordChange
        ? pushMapHistorySnapshot(state.history, state)
        : state.history;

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
        history: nextHistory,
      };
    });

    if (updates.height_m !== undefined && get().topologyMode === 'PMP') {
      get().recalculatePmp();
    }
  },

  // Añade un nuevo suscriptor (CPE) al sector y lo marca como activo.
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

  // Actualiza datos técnicos o coordenadas de un nodo CPE por identificador.
  updatePmpCpe: (cpeId, updates) => {
    set((state) => {
      const isCoordChange = updates.lat !== undefined || updates.lon !== undefined;
      const nextHistory = isCoordChange
        ? pushMapHistorySnapshot(state.history, state)
        : state.history;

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
        history: nextHistory,
      };
    });

    if (updates.height_m !== undefined) {
      get().recalculatePmp();
    }
  },

  // Elimina un nodo CPE del sector y reasigna el CPE activo.
  removePmpCpe: (cpeId) => {
    const state = get();
    if (state.pmpCpes.length <= 1) return;

    const nextHistory = pushMapHistorySnapshot(state.history, state);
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
      history: nextHistory,
    });

    if (hasValidSiteCoords(state.pmpAp) && nextCpes.some((c) => hasValidCpeCoords(c))) {
      get().recalculatePmp();
    }
  },

  // Establece el CPE seleccionado para inspección de perfil y presupuesto.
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

  // Ejecuta el cálculo masivo multipunto (PMP) de perfiles y presupuestos RF.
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

    const gainAp = aA
      ? resolveAntennaGainDbi(aA, freqGhz, rA?.ganancia_integrada_dbi ?? 17.0)
      : (rA?.ganancia_integrada_dbi ?? 17.0);
    const gainCpeDefault = aB
      ? resolveAntennaGainDbi(aB, freqGhz, rB?.ganancia_integrada_dbi ?? 25.0)
      : (rB?.ganancia_integrada_dbi ?? 25.0);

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
        antenna_gain_dbi: customAnt
          ? resolveAntennaGainDbi(customAnt, freqGhz, gainCpeDefault)
          : gainCpeDefault,
        sensibilidad_rx_dbm: customRad
          ? getRadioRxSensitivity(customRad, channelMhz)
          : Math.max(sensAp, sensCpe),
      };
    });

    if (activePmpController) {
      activePmpController.abort();
    }
    const controller = new AbortController();
    activePmpController = controller;

    set((curr) => ({
      loadingPmp: true,
      pmpError: null,
      loadingProfile: curr.topologyMode === 'PMP' ? true : curr.loadingProfile,
      profileError: curr.topologyMode === 'PMP' ? null : curr.profileError,
    }));

    try {
      const pmpResp = await computePmpBudget(
        {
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
        },
        controller.signal
      );

      if (controller.signal.aborted) return;

      const latestState = get();
      const activeResult =
        pmpResp.results.find((r) => r.cpe_id === latestState.activeCpeId) ||
        pmpResp.results[0] ||
        null;

      let activeProfile = activeResult ? activeResult.profile : null;

      if (
        latestState.topologyMode === 'PMP' &&
        activeProfile &&
        activeProfile.puntos &&
        activeProfile.puntos.length > 0
      ) {
        try {
          const canopyRes = await computeCanopyProfile(
            {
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
            },
            controller.signal
          );
          if (controller.signal.aborted) return;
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
          // Si GEE no responde, se conserva el perfil limpio sin fallar.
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
      if (isAbortError(err) || controller.signal.aborted) return;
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
    } finally {
      if (activePmpController === controller) {
        activePmpController = null;
      }
    }
  },
});

