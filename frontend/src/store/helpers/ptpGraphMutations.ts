import {
  areAllHopsValid,
  hasValidSiteCoords,
  HopEquipmentConfig,
  PtpHopEdge,
  PtpSiteNode,
  SiteConfig,
} from '../../types';
import { LinkStoreState } from '../types/linkStoreTypes';
import {
  getRadioRxSensitivity,
  pushMapHistorySnapshot,
  recalculateProfileHeights,
  resolveHopEquipment,
} from './linkStoreHelpers';
import {
  createPtpHopEdge,
  createPtpSiteNode,
  getHopEndpoints,
  nodesToSites,
} from './ptpGraphHelpers';

// Resuelve el parche de estado activo (siteA, siteB y equipamiento) para un salto del grafo.
export function buildHopSelectionPatch(
  state: LinkStoreState,
  nodes: PtpSiteNode[],
  hops: PtpHopEdge[],
  hopIndex: number,
  hopEquipmentOverride?: Record<number, HopEquipmentConfig>
): Partial<LinkStoreState> & { fromNode: PtpSiteNode; toNode: PtpSiteNode } {
  const { fromNode, toNode } = getHopEndpoints(nodes, hops, hopIndex);
  const hopEq = resolveHopEquipment(
    hopEquipmentOverride ? { ...state, hopEquipmentByIndex: hopEquipmentOverride } : state,
    hopIndex
  );

  const radioAObj = state.radios.find((r) => r.id === hopEq.radioAId);
  const radioBObj = state.radios.find(
    (r) => r.id === (hopEq.symmetric ? hopEq.radioAId : hopEq.radioBId)
  );
  const sensA = getRadioRxSensitivity(radioAObj, state.channelMhz);
  const sensB = radioBObj ? getRadioRxSensitivity(radioBObj, state.channelMhz) : sensA;

  return {
    fromNode,
    toNode,
    activeHopIndex: hopIndex,
    siteA: { name: fromNode.name, lat: fromNode.lat, lon: fromNode.lon, height_m: fromNode.height_m },
    siteB: { name: toNode.name, lat: toNode.lat, lon: toNode.lon, height_m: toNode.height_m },
    selectedRadioAId: hopEq.radioAId,
    selectedRadioBId: hopEq.symmetric ? hopEq.radioAId : hopEq.radioBId,
    selectedAntennaAId: hopEq.antennaAId,
    selectedAntennaBId: hopEq.symmetric ? hopEq.antennaAId : hopEq.antennaBId,
    symmetricEquipment: hopEq.symmetric,
    rxSensitivityDbm: Math.max(sensA, sensB),
  };
}

// Aplica actualizaciones sobre el extremo Origen ('A') o Destino ('B') del salto activo.
export function mutateActiveEndpointInGraph(
  state: LinkStoreState,
  side: 'A' | 'B',
  updates: Partial<SiteConfig>
): Partial<LinkStoreState> {
  const isCoordChange = updates.lat !== undefined || updates.lon !== undefined;
  const nextHistory = isCoordChange
    ? pushMapHistorySnapshot(state.history, state)
    : state.history;

  const { fromIdx, toIdx } = getHopEndpoints(state.nodes, state.hops, state.activeHopIndex);
  const targetIdx = side === 'A' ? fromIdx : toIdx;
  const currentSide = side === 'A' ? state.siteA : state.siteB;
  const nextEndpoint = { ...currentSide, ...updates };

  const nextNodes = state.nodes.map((n, idx) =>
    idx === targetIdx ? { ...n, ...nextEndpoint } : n
  );

  const nextSiteA = side === 'A' ? nextEndpoint : state.siteA;
  const nextSiteB = side === 'B' ? nextEndpoint : state.siteB;

  let nextProfile = state.profile;
  let nextBudget = state.budget;

  if (!hasValidSiteCoords(nextSiteA) || !hasValidSiteCoords(nextSiteB)) {
    nextProfile = null;
    nextBudget = null;
  } else if (updates.height_m !== undefined && state.profile?.puntos?.length) {
    nextProfile = recalculateProfileHeights(
      state.profile,
      nextSiteA.height_m,
      nextSiteB.height_m,
      state.factorK,
      state.freqGhz,
      state.obstacles
    );
  }

  return {
    siteA: nextSiteA,
    siteB: nextSiteB,
    nodes: nextNodes,
    sites: nodesToSites(nextNodes),
    profile: nextProfile,
    budget: nextBudget,
    history: nextHistory,
  };
}

// Inserta un salto explícito en el grafo conectando nodos existentes o creando nodos nuevos.
export function computeBranchedHopTransition(
  state: LinkStoreState,
  fromNodeId: string | 'NEW',
  toNodeId: string | 'NEW',
  customNewSite?: Partial<SiteConfig>
): { existingHopIdx?: number; patch?: Partial<LinkStoreState>; shouldRecalcProfile?: boolean; shouldRecalcChain?: boolean } {
  const nextNodes = [...state.nodes];
  let resolvedFromId = fromNodeId;

  if (fromNodeId === 'NEW' || !nextNodes.some((n) => n.id === fromNodeId)) {
    const createdFrom = createPtpSiteNode(nextNodes.length, {
      name: customNewSite?.name ?? '',
      lat: customNewSite?.lat ?? null,
      lon: customNewSite?.lon ?? null,
      height_m: customNewSite?.height_m ?? 25.0,
    });
    nextNodes.push(createdFrom);
    resolvedFromId = createdFrom.id;
  }

  let resolvedToId = toNodeId;
  if (toNodeId === 'NEW' || !nextNodes.some((n) => n.id === toNodeId)) {
    const createdTo = createPtpSiteNode(nextNodes.length, {
      name: fromNodeId === 'NEW' ? '' : (customNewSite?.name ?? ''),
      lat: fromNodeId === 'NEW' ? null : (customNewSite?.lat ?? null),
      lon: fromNodeId === 'NEW' ? null : (customNewSite?.lon ?? null),
      height_m: customNewSite?.height_m ?? 25.0,
    });
    nextNodes.push(createdTo);
    resolvedToId = createdTo.id;
  }

  if (resolvedFromId === resolvedToId) return {};

  const existingHopIdx = state.hops.findIndex(
    (h) => h.fromNodeId === resolvedFromId && h.toNodeId === resolvedToId
  );
  if (existingHopIdx >= 0) return { existingHopIdx };

  const nextHops = [...state.hops, createPtpHopEdge(state.hops.length, resolvedFromId, resolvedToId)];
  const newHopIdx = nextHops.length - 1;
  const { fromNode, toNode, ...selectionPatch } = buildHopSelectionPatch(state, nextNodes, nextHops, newHopIdx);

  return {
    patch: {
      nodes: nextNodes,
      hops: nextHops,
      sites: nodesToSites(nextNodes),
      ...selectionPatch,
      profile: null,
      budget: null,
      profileError: null,
      history: pushMapHistorySnapshot(state.history, state),
    },
    shouldRecalcProfile: hasValidSiteCoords(fromNode) && hasValidSiteCoords(toNode),
    shouldRecalcChain: nextHops.length > 1 && areAllHopsValid(nextNodes, nextHops),
  };
}

// Elimina un salto del grafo preservando otras ramas, limpiando nodos huérfanos y reindexando equipos.
export function computeRemoveHopTransition(
  state: LinkStoreState,
  hopIdOrIndex: string | number
): { patch?: Partial<LinkStoreState>; shouldRecalcProfile?: boolean; shouldRecalcChain?: boolean } {
  if (state.hops.length <= 1) return {};
  const targetHopIdx =
    typeof hopIdOrIndex === 'number'
      ? hopIdOrIndex
      : state.hops.findIndex((h) => h.id === hopIdOrIndex);
  if (targetHopIdx < 0 || targetHopIdx >= state.hops.length) return {};

  const remainingHops = state.hops.filter((_, idx) => idx !== targetHopIdx);
  const usedNodeIds = new Set<string>();
  remainingHops.forEach((h) => {
    usedNodeIds.add(h.fromNodeId);
    usedNodeIds.add(h.toNodeId);
  });

  let nextNodes = state.nodes.filter((n) => usedNodeIds.has(n.id));
  if (nextNodes.length < 2) nextNodes = state.nodes.slice(0, 2);

  const nextHopEquipment: Record<number, HopEquipmentConfig> = {};
  Object.entries(state.hopEquipmentByIndex || {}).forEach(([k, val]) => {
    const idx = Number(k);
    if (idx < targetHopIdx) nextHopEquipment[idx] = val;
    else if (idx > targetHopIdx) nextHopEquipment[idx - 1] = val;
  });

  const nextHopIdx = Math.min(state.activeHopIndex, remainingHops.length - 1);
  const { fromNode, toNode, ...selectionPatch } = buildHopSelectionPatch(
    state,
    nextNodes,
    remainingHops,
    nextHopIdx,
    nextHopEquipment
  );

  return {
    patch: {
      nodes: nextNodes,
      hops: remainingHops,
      sites: nodesToSites(nextNodes),
      hopEquipmentByIndex: nextHopEquipment,
      ...selectionPatch,
      profile: null,
      budget: null,
      chainProfile: remainingHops.length > 1 ? state.chainProfile : null,
      chainBudget: remainingHops.length > 1 ? state.chainBudget : null,
      history: pushMapHistorySnapshot(state.history, state),
    },
    shouldRecalcProfile: hasValidSiteCoords(fromNode) && hasValidSiteCoords(toNode),
    shouldRecalcChain: remainingHops.length > 1 && areAllHopsValid(nextNodes, remainingHops),
  };
}

// Elimina un nodo del grafo (reconectando si es repetidor lineal) garantizando >= 2 nodos.
export function computeRemoveSiteTransition(
  state: LinkStoreState,
  index: number
): { delegateHopId?: string; patch?: Partial<LinkStoreState>; shouldRecalcProfile?: boolean; shouldRecalcChain?: boolean } {
  if (state.nodes.length <= 2 || !state.nodes[index]) return {};
  const targetNode = state.nodes[index];

  const incidentHops = state.hops.filter(
    (h) => h.fromNodeId === targetNode.id || h.toNodeId === targetNode.id
  );
  if (incidentHops.length === 1 && state.hops.length > 1) {
    return { delegateHopId: incidentHops[0].id };
  }

  const incoming = state.hops.filter((h) => h.toNodeId === targetNode.id);
  const outgoing = state.hops.filter((h) => h.fromNodeId === targetNode.id);
  let nextHops = state.hops.filter(
    (h) => h.fromNodeId !== targetNode.id && h.toNodeId !== targetNode.id
  );

  if (incoming.length === 1 && outgoing.length === 1) {
    const u = incoming[0].fromNodeId;
    const v = outgoing[0].toNodeId;
    if (u !== v && !nextHops.some((h) => h.fromNodeId === u && h.toNodeId === v)) {
      nextHops.push(createPtpHopEdge(nextHops.length, u, v));
    }
  }

  const nextNodes = state.nodes.filter((_, idx) => idx !== index);
  if (nextHops.length === 0 && nextNodes.length >= 2) {
    nextHops = [createPtpHopEdge(0, nextNodes[0].id, nextNodes[1].id)];
  }

  const nextHopIdx = Math.min(state.activeHopIndex, nextHops.length - 1);
  const { fromNode, toNode, ...selectionPatch } = buildHopSelectionPatch(state, nextNodes, nextHops, nextHopIdx);

  return {
    patch: {
      nodes: nextNodes,
      hops: nextHops,
      sites: nodesToSites(nextNodes),
      ...selectionPatch,
      profile: null,
      budget: null,
      chainProfile: nextHops.length > 1 ? state.chainProfile : null,
      chainBudget: nextHops.length > 1 ? state.chainBudget : null,
      history: pushMapHistorySnapshot(state.history, state),
    },
    shouldRecalcProfile: hasValidSiteCoords(fromNode) && hasValidSiteCoords(toNode),
    shouldRecalcChain: nextHops.length > 1 && areAllHopsValid(nextNodes, nextHops),
  };
}
