import { hasValidSiteCoords, SiteConfig } from '../../types';
import { SiteSlice, StoreGet, StoreSet } from '../types/linkStoreTypes';
import {
  cpeToSiteConfig,
  createBlankCpeNode,
  createBlankSite,
  normalizePtpGraph,
  pushMapHistorySnapshot,
  recalculateProfileHeights,
} from '../helpers/linkStoreHelpers';
import { executeChainRecalculation } from '../helpers/chainCalculationRunner';
import { getHopEndpoints, nodesToSites } from '../helpers/ptpGraphHelpers';
import {
  buildHopSelectionPatch,
  computeBranchedHopTransition,
  computeRemoveHopTransition,
  computeRemoveSiteTransition,
  mutateActiveEndpointInGraph,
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
  history: [],

  // Configura parámetros del Sitio Origen del salto activo y sincroniza el nodo en el grafo.
  setSiteA: (updates) => {
    if (get().topologyMode === 'PMP') {
      get().setPmpAp(updates);
      return;
    }
    set((state) => mutateActiveEndpointInGraph(state, 'A', updates));
    if (updates.height_m !== undefined) get().recalculateBudget();
  },

  // Configura parámetros del Sitio Destino del salto activo y sincroniza el nodo en el grafo.
  setSiteB: (updates) => {
    if (get().topologyMode === 'PMP') {
      get().updatePmpCpe(get().activeCpeId, updates);
      return;
    }
    set((state) => mutateActiveEndpointInGraph(state, 'B', updates));
    if (updates.height_m !== undefined) get().recalculateBudget();
  },

  // Aplica alturas óptimas calculadas por despeje a ambos extremos del salto activo.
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
        idx === fromIdx ? { ...n, height_m: heightA } : idx === toIdx ? { ...n, height_m: heightB } : n
      );
      const nextProfile = s.profile?.puntos?.length
        ? recalculateProfileHeights(s.profile, heightA, heightB, s.factorK, s.freqGhz, s.obstacles)
        : s.profile;
      return { siteA: nextSiteA, siteB: nextSiteB, nodes: nextNodes, sites: nodesToSites(nextNodes), profile: nextProfile };
    });
    get().recalculateBudget();
    if (get().topologyMode === 'PTP_MULTIHOP' && get().hops.length > 1) get().recalculateChain();
  },

  // Limpia las coordenadas y reinicia los sitios a su estado en blanco.
  clearSites: () => {
    if (get().topologyMode === 'PMP') {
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
    set({
      siteA: blankGraph.sites[0],
      siteB: blankGraph.sites[1],
      sites: blankGraph.sites,
      nodes: blankGraph.nodes,
      hops: blankGraph.hops,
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

  // Actualiza los datos de un nodo específico en el grafo por su índice.
  updateSite: (index, updates) => {
    set((state) => {
      if (!state.nodes[index]) return state;
      const isCoordChange = updates.lat !== undefined || updates.lon !== undefined;
      const nextHistory = isCoordChange ? pushMapHistorySnapshot(state.history, state) : state.history;
      const nextNodes = state.nodes.map((n, idx) => (idx === index ? { ...n, ...updates } : n));
      const nextSites = nodesToSites(nextNodes);

      let nextSiteA = state.siteA;
      let nextSiteB = state.siteB;
      if (state.topologyMode === 'PTP_MULTIHOP') {
        const { fromIdx, toIdx } = getHopEndpoints(nextNodes, state.hops, state.activeHopIndex);
        if (index === fromIdx) nextSiteA = nextSites[index];
        if (index === toIdx) nextSiteB = nextSites[index];
      }
      return { nodes: nextNodes, sites: nextSites, siteA: nextSiteA, siteB: nextSiteB, history: nextHistory };
    });
  },

  // Deshace la última acción del mapa restaurando el estado previo de los nodos y saltos.
  undoMapAction: () => {
    const state = get();
    if (!state.history?.length) return false;
    const nextHistory = [...state.history];
    const previous = nextHistory.pop()!;
    const restoredGraph = normalizePtpGraph(previous.sites, previous.nodes, previous.hops);

    set((s) => ({
      ...s,
      sites: restoredGraph.sites,
      nodes: restoredGraph.nodes,
      hops: restoredGraph.hops,
      siteA: previous.siteA,
      siteB: previous.siteB,
      pmpAp: previous.pmpAp,
      pmpCpes: previous.pmpCpes,
      activeHopIndex: previous.activeHopIndex ?? s.activeHopIndex,
      activeCpeId: previous.activeCpeId ?? s.activeCpeId,
      history: nextHistory,
    }));

    if (get().topologyMode === 'PMP') get().recalculatePmp();
    else {
      get().recalculateProfile();
      if (get().hops.length > 1) get().recalculateChain();
    }
    return true;
  },

  // Selecciona el salto activo a visualizar y carga exactamente su par (fromNode, toNode) y equipos.
  setActiveHopIndex: (index) => {
    const state = get();
    if (index < 0 || index >= state.hops.length || index === state.activeHopIndex) return;
    const { fromNode, toNode, ...selectionPatch } = buildHopSelectionPatch(state, state.nodes, state.hops, index);
    set({ ...selectionPatch, profile: null, budget: null, profileError: null });
    if (hasValidSiteCoords(fromNode) && hasValidSiteCoords(toNode)) get().recalculateProfile();
  },

  // Recalcula el perfil y balance de potencia de todos los saltos explícitos del grafo.
  recalculateChain: () => executeChainRecalculation(set, get),
});
