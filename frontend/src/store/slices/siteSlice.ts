import { hasValidSiteCoords, SiteConfig } from '../../types';
import { LinkStoreState, SiteSlice, StoreGet, StoreSet } from '../types/linkStoreTypes';
import {
  buildDefaultHopEquipment,
  cpeToSiteConfig,
  createBlankCpeNode,
  createBlankSite,
  invalidateHopCachesForNode,
  normalizePtpGraph,
  pushMapHistorySnapshot,
  recalculateProfileHeights,
  syncActiveHopProfileToChain,
} from '../helpers/linkStoreHelpers';
import { executeChainRecalculation } from '../helpers/chainCalculationRunner';
import { abortAllPendingCalculations } from '../helpers/abortCalculations';
import { getHopEndpoints, nodesToSites } from '../helpers/ptpGraphHelpers';
import {
  buildHopSelectionPatch,
  computeBranchedHopTransition,
  computeRemoveHopTransition,
  computeRemoveSiteTransition,
  mutateActiveEndpointInGraph,
  snapshotActiveHopState,
} from '../helpers/ptpGraphMutations';

const initialGraph = normalizePtpGraph([createBlankSite(24.0), createBlankSite(30.0)]);

// Crea el slice de administración de sitios PTP y enlaces multi-salto (lineales y ramificados).
export const createSiteSlice = (set: StoreSet, get: StoreGet): SiteSlice => ({
  siteA: initialGraph.sites[0],
  siteB: initialGraph.sites[1],
  sites: initialGraph.sites,
  nodes: initialGraph.nodes,
  hops: initialGraph.hops,
  activeHopIndex: 0,
  chainProfile: null,
  chainBudget: null,
  loadingChain: false,
  chainError: null,
  pendingHopsProgress: null,
  history: [],

  // Configura parámetros del Sitio Origen del salto activo y sincroniza el nodo/salto en el grafo.
  setSiteA: (updates) => {
    if (get().topologyMode === 'PMP') {
      get().setPmpAp(updates);
      return;
    }
    set((state) => mutateActiveEndpointInGraph(state, 'A', updates));
    if (updates.height_m !== undefined) {
      get().recalculateBudget();
      if (get().hops.length > 1) get().recalculateChain();
    }
  },

  // Configura parámetros del Sitio Destino del salto activo y sincroniza el nodo/salto en el grafo.
  setSiteB: (updates) => {
    if (get().topologyMode === 'PMP') {
      get().updatePmpCpe(get().activeCpeId, updates);
      return;
    }
    set((state) => mutateActiveEndpointInGraph(state, 'B', updates));
    if (updates.height_m !== undefined) {
      get().recalculateBudget();
      if (get().hops.length > 1) get().recalculateChain();
    }
  },

  // Aplica alturas óptimas calculadas por despeje exclusivamente a ambos extremos del salto activo.
  applyOptimalHeights: (heightA, heightB) => {
    const mode = get().topologyMode;
    if (mode === 'PMP') {
      set((s) => {
        const nextAp = { ...s.pmpAp, height_m: heightA };
        const nextCpes = s.pmpCpes.map((c) =>
          c.id === s.activeCpeId ? { ...c, height_m: heightB } : c
        );
        const activeCpe = nextCpes.find((c) => c.id === s.activeCpeId);
        const nextProfile = s.profile?.puntos?.length
          ? recalculateProfileHeights(s.profile, heightA, heightB, s.factorK, s.freqGhz, s.obstacles)
          : s.profile;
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
      return;
    }

    set((s) => {
      const { fromIdx, toIdx } = getHopEndpoints(s.nodes, s.hops, s.activeHopIndex);
      const nextSiteA = { ...s.siteA, height_m: heightA };
      const nextSiteB = { ...s.siteB, height_m: heightB };
      const nextNodes = s.nodes.map((n, idx) =>
        idx === fromIdx
          ? { ...n, height_m: heightA }
          : idx === toIdx
          ? { ...n, height_m: heightB }
          : n
      );
      const nextHops = s.hops.map((h, idx) =>
        idx === s.activeHopIndex
          ? { ...h, fromHeightM: heightA, toHeightM: heightB }
          : h
      );
      const nextProfile = s.profile?.puntos?.length
        ? recalculateProfileHeights(s.profile, heightA, heightB, s.factorK, s.freqGhz, s.obstacles)
        : s.profile;
      const nextHopProfiles = {
        ...(s.hopProfilesByIndex || {}),
        [s.activeHopIndex]: nextProfile,
      };
      const nextChainProfile = syncActiveHopProfileToChain(
        s.chainProfile,
        s.activeHopIndex,
        nextProfile,
        nextSiteA,
        nextSiteB
      );
      return {
        siteA: nextSiteA,
        siteB: nextSiteB,
        nodes: nextNodes,
        sites: nodesToSites(nextNodes),
        hops: nextHops,
        profile: nextProfile,
        hopProfilesByIndex: nextHopProfiles,
        chainProfile: nextChainProfile,
      };
    });
    get().recalculateBudget();
    if (get().topologyMode === 'PTP_MULTIHOP' && get().hops.length > 1) get().recalculateChain();
  },

  // Limpia las coordenadas y reinicia los sitios y configuraciones por salto a su estado predeterminado.
  clearSites: () => {
    abortAllPendingCalculations();
    const state = get();
    if (state.topologyMode === 'PMP') {
      const blankAp: SiteConfig = { name: 'Estación Base (AP)', lat: null, lon: null, height_m: 30.0 };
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

    const blankGraph = normalizePtpGraph([createBlankSite(24.0), createBlankSite(30.0)]);
    const defaultEq = buildDefaultHopEquipment(state.radios, state.antennas);
    set({
      siteA: blankGraph.sites[0],
      siteB: blankGraph.sites[1],
      sites: blankGraph.sites,
      nodes: blankGraph.nodes,
      hops: blankGraph.hops,
      activeHopIndex: 0,
      selectedRadioAId: defaultEq.radioAId,
      selectedRadioBId: defaultEq.radioBId,
      selectedAntennaAId: defaultEq.antennaAId,
      selectedAntennaBId: defaultEq.antennaBId,
      symmetricEquipment: defaultEq.symmetric,
      freqGhz: defaultEq.freqGhz,
      factorK: defaultEq.factorK,
      samples: defaultEq.samples,
      smoothing: defaultEq.smoothing,
      txPowerDbm: defaultEq.txPowerDbm,
      channelMhz: defaultEq.channelMhz,
      requiredCapacityMbps: defaultEq.requiredCapacityMbps,
      additionalLossesDb: defaultEq.additionalLossesDb,
      rxSensitivityDbm: defaultEq.rxSensitivityDbm,
      minFadeMarginDb: defaultEq.minFadeMarginDb,
      selectedMcsMode: defaultEq.selectedMcsMode,
      profile: null,
      profileError: null,
      budget: null,
      budgetError: null,
      chainProfile: null,
      chainBudget: null,
      loadingChain: false,
      chainError: null,
      pendingHopsProgress: null,
      obstacles: [],
      exclusionZones: [],
      pointTreeOverrides: {},
      pointBuildingOverrides: {},
      selectedSampleIndex: null,
      hopEquipmentByIndex: { 0: defaultEq },
      hopObstaclesByIndex: {},
      hopProfilesByIndex: {},
      hopBudgetsByIndex: {},
    });
  },

  // Añade un nuevo salto consecutivo desde el destino del último salto.
  addSite: (customSite) => {
    const state = get();
    const { toNode } = getHopEndpoints(state.nodes, state.hops, state.hops.length - 1);
    get().addBranchedHop(toNode.id, 'NEW', customSite);
  },

  // Añade un salto explícito conectando cualquier par de nodos (existentes o nuevos) sin enlaces fantasma.
  addBranchedHop: (fromNodeId, toNodeId, customNewSite) => {
    const res = computeBranchedHopTransition(get(), fromNodeId, toNodeId, customNewSite);
    if (res.existingHopIdx !== undefined) {
      get().setActiveHopIndex(res.existingHopIdx);
      return;
    }
    if (!res.patch) return;
    set(res.patch);
    if (res.shouldRecalcProfile) get().recalculateProfile();
    if (res.shouldRecalcChain) get().recalculateChain();
  },

  // Elimina un salto explícito por su ID o índice, limpiando nodos huérfanos y preservando equipos.
  removeHop: (hopIdOrIndex) => {
    const res = computeRemoveHopTransition(get(), hopIdOrIndex);
    if (!res.patch) return;
    set(res.patch);
    if (res.shouldRecalcProfile) get().recalculateProfile();
    if (res.shouldRecalcChain) get().recalculateChain();
  },

  // Elimina un nodo del grafo por su índice preservando al menos dos nodos y un salto.
  removeSite: (index) => {
    const res = computeRemoveSiteTransition(get(), index);
    if (res.delegateHopId) {
      get().removeHop(res.delegateHopId);
      return;
    }
    if (!res.patch) return;
    set(res.patch);
    if (res.shouldRecalcProfile) get().recalculateProfile();
    if (res.shouldRecalcChain) get().recalculateChain();
  },

  // Actualiza los datos geográficos de un nodo específico en el grafo por su índice.
  updateSite: (index, updates) => {
    set((state) => {
      if (!state.nodes[index]) return state;
      const targetNode = state.nodes[index];
      const isCoordChange = updates.lat !== undefined || updates.lon !== undefined;
      const nextHistory = isCoordChange ? pushMapHistorySnapshot(state.history, state) : state.history;
      const nextNodes = state.nodes.map((n, idx) => (idx === index ? { ...n, ...updates } : n));
      const nextSites = nodesToSites(nextNodes);

      let nextSiteA = state.siteA;
      let nextSiteB = state.siteB;
      let nextHops = state.hops;
      let nextHopProfiles = state.hopProfilesByIndex || {};
      let nextHopBudgets = state.hopBudgetsByIndex || {};

      if (isCoordChange) {
        const invalidated = invalidateHopCachesForNode(
          state.hops,
          targetNode.id,
          nextHopProfiles,
          nextHopBudgets
        );
        nextHopProfiles = invalidated.hopProfilesByIndex;
        nextHopBudgets = invalidated.hopBudgetsByIndex;
      }

      if (state.topologyMode === 'PTP_MULTIHOP') {
        const { fromIdx, toIdx } = getHopEndpoints(nextNodes, state.hops, state.activeHopIndex);
        if (index === fromIdx) {
          nextSiteA = {
            ...state.siteA,
            name: nextNodes[index].name,
            lat: nextNodes[index].lat,
            lon: nextNodes[index].lon,
            ...(updates.height_m !== undefined ? { height_m: updates.height_m } : {}),
          };
        }
        if (index === toIdx) {
          nextSiteB = {
            ...state.siteB,
            name: nextNodes[index].name,
            lat: nextNodes[index].lat,
            lon: nextNodes[index].lon,
            ...(updates.height_m !== undefined ? { height_m: updates.height_m } : {}),
          };
        }
        if (updates.height_m !== undefined && (index === fromIdx || index === toIdx)) {
          nextHops = state.hops.map((h, hIdx) =>
            hIdx === state.activeHopIndex
              ? {
                  ...h,
                  fromHeightM: index === fromIdx ? updates.height_m : h.fromHeightM,
                  toHeightM: index === toIdx ? updates.height_m : h.toHeightM,
                }
              : h
          );
        }
      }

      return {
        nodes: nextNodes,
        hops: nextHops,
        sites: nextSites,
        siteA: nextSiteA,
        siteB: nextSiteB,
        hopProfilesByIndex: nextHopProfiles,
        hopBudgetsByIndex: nextHopBudgets,
        history: nextHistory,
      };
    });
  },

  // Deshace la última acción del mapa restaurando el estado previo de los nodos y saltos.
  undoMapAction: () => {
    const state = get();
    if (!state.history?.length) return false;
    const nextHistory = [...state.history];
    const previous = nextHistory.pop()!;
    const restoredGraph = normalizePtpGraph(previous.sites, previous.nodes, previous.hops);
    const targetHopIdx = Math.min(
      Math.max(0, previous.activeHopIndex ?? state.activeHopIndex),
      Math.max(0, restoredGraph.hops.length - 1)
    );

    set((s) => {
      const snapped = snapshotActiveHopState(s);
      const selectionPatch: Partial<LinkStoreState> =
        s.topologyMode === 'PTP_MULTIHOP'
          ? buildHopSelectionPatch(s, restoredGraph.nodes, restoredGraph.hops, targetHopIdx, {
              ...snapped,
              hopProfilesByIndex: {},
              hopBudgetsByIndex: {},
            })
          : {};
      return {
        ...s,
        sites: restoredGraph.sites,
        nodes: restoredGraph.nodes,
        hops: restoredGraph.hops,
        ...selectionPatch,
        siteA: s.topologyMode === 'PMP' ? previous.siteA : (selectionPatch.siteA ?? previous.siteA),
        siteB: s.topologyMode === 'PMP' ? previous.siteB : (selectionPatch.siteB ?? previous.siteB),
        pmpAp: previous.pmpAp,
        pmpCpes: previous.pmpCpes,
        activeHopIndex: targetHopIdx,
        activeCpeId: previous.activeCpeId ?? s.activeCpeId,
        history: nextHistory,
      };
    });

    if (get().topologyMode === 'PMP') get().recalculatePmp();
    else {
      get().recalculateProfile();
      if (get().hops.length > 1) get().recalculateChain();
    }
    return true;
  },

  // Selecciona el salto activo y carga de forma aislada sus sitios, alturas, equipos, obstáculos y perfil.
  setActiveHopIndex: (index) => {
    const state = get();
    if (index < 0 || index >= state.hops.length || index === state.activeHopIndex) return;
    const snapped = snapshotActiveHopState(state);
    const { fromNode, toNode, ...selectionPatch } = buildHopSelectionPatch(
      state,
      state.nodes,
      state.hops,
      index,
      snapped
    );
    set({ ...selectionPatch, profileError: null, budgetError: null });
    if (hasValidSiteCoords(fromNode) && hasValidSiteCoords(toNode)) {
      if (!selectionPatch.profile) {
        get().recalculateProfile();
      } else if (!selectionPatch.budget) {
        get().recalculateBudget();
      }
    }
  },

  // Recalcula el perfil y balance de potencia de todos los saltos explícitos del grafo.
  recalculateChain: () => executeChainRecalculation(set, get),
});
