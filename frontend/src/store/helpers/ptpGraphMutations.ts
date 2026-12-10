import {
  areAllHopsValid,
  hasValidSiteCoords,
  HopEquipmentConfig,
  HopObstacleConfig,
  ProfileResponse,
  PtpHopEdge,
  PtpSiteNode,
  RFBudgetResponse,
  SiteConfig,
} from '../../types';
import { LinkStoreState } from '../types/linkStoreTypes';
import {
  buildDefaultHopEquipment,
  createEmptyHopObstacles,
  extractCurrentHopEquipment,
  extractCurrentHopObstacles,
  invalidateHopCachesForNode,
  pushMapHistorySnapshot,
  recalculateProfileHeights,
  reindexHopMapsByHopIds,
  resolveHopEquipment,
  resolveHopObstacles,
  syncActiveHopProfileToChain,
} from './linkStoreHelpers';
import {
  createPtpHopEdge,
  createPtpSiteNode,
  getHopEndpoints,
  nodesToSites,
} from './ptpGraphHelpers';

export interface HopStateMapOverrides {
  hopEquipmentByIndex?: Record<number, HopEquipmentConfig>;
  hopObstaclesByIndex?: Record<number, HopObstacleConfig>;
  hopProfilesByIndex?: Record<number, ProfileResponse | null>;
  hopBudgetsByIndex?: Record<number, RFBudgetResponse | null>;
}

// Captura y congela el estado completo del salto activo actual en los diccionarios indexados por salto.
export function snapshotActiveHopState(state: LinkStoreState): Required<HopStateMapOverrides> {
  const idx = state.activeHopIndex;
  return {
    hopEquipmentByIndex: {
      ...(state.hopEquipmentByIndex || {}),
      [idx]: extractCurrentHopEquipment(state),
    },
    hopObstaclesByIndex: {
      ...(state.hopObstaclesByIndex || {}),
      [idx]: extractCurrentHopObstacles(state),
    },
    hopProfilesByIndex: {
      ...(state.hopProfilesByIndex || {}),
      [idx]: state.profile,
    },
    hopBudgetsByIndex: {
      ...(state.hopBudgetsByIndex || {}),
      [idx]: state.budget,
    },
  };
}

// Resuelve el parche de estado activo (siteA, siteB, alturas, equipos, obstáculos y cachés) para un salto del grafo.
export function buildHopSelectionPatch(
  state: LinkStoreState,
  nodes: PtpSiteNode[],
  hops: PtpHopEdge[],
  hopIndex: number,
  overrides?: HopStateMapOverrides
): Partial<LinkStoreState> & { fromNode: PtpSiteNode; toNode: PtpSiteNode } {
  const { fromNode, toNode } = getHopEndpoints(nodes, hops, hopIndex);

  const equipmentMap = overrides?.hopEquipmentByIndex ?? state.hopEquipmentByIndex ?? {};
  const obstaclesMap = overrides?.hopObstaclesByIndex ?? state.hopObstaclesByIndex ?? {};
  const profilesMap = overrides?.hopProfilesByIndex ?? state.hopProfilesByIndex ?? {};
  const budgetsMap = overrides?.hopBudgetsByIndex ?? state.hopBudgetsByIndex ?? {};

  const hopEq = resolveHopEquipment(
    { ...state, hopEquipmentByIndex: equipmentMap },
    hopIndex
  );
  const hopObs = resolveHopObstacles(
    { hopObstaclesByIndex: obstaclesMap },
    hopIndex
  );

  const cachedProfile = profilesMap[hopIndex] ?? null;
  const cachedBudget = budgetsMap[hopIndex] ?? null;

  return {
    fromNode,
    toNode,
    activeHopIndex: hopIndex,
    siteA: {
      name: fromNode.name,
      lat: fromNode.lat,
      lon: fromNode.lon,
      height_m: fromNode.height_m,
    },
    siteB: {
      name: toNode.name,
      lat: toNode.lat,
      lon: toNode.lon,
      height_m: toNode.height_m,
    },
    selectedRadioAId: hopEq.radioAId,
    selectedRadioBId: hopEq.symmetric ? hopEq.radioAId : hopEq.radioBId,
    selectedAntennaAId: hopEq.antennaAId,
    selectedAntennaBId: hopEq.symmetric ? hopEq.antennaAId : hopEq.antennaBId,
    symmetricEquipment: hopEq.symmetric,
    freqGhz: hopEq.freqGhz,
    factorK: hopEq.factorK,
    samples: hopEq.samples,
    smoothing: hopEq.smoothing,
    txPowerDbm: hopEq.txPowerDbm,
    channelMhz: hopEq.channelMhz,
    requiredCapacityMbps: hopEq.requiredCapacityMbps,
    additionalLossesDb: hopEq.additionalLossesDb,
    rxSensitivityDbm: hopEq.rxSensitivityDbm,
    minFadeMarginDb: hopEq.minFadeMarginDb,
    selectedMcsMode: hopEq.selectedMcsMode ?? null,
    obstacles: hopObs.obstacles,
    exclusionZones: hopObs.exclusionZones,
    pointTreeOverrides: hopObs.pointTreeOverrides,
    pointBuildingOverrides: hopObs.pointBuildingOverrides,
    selectedSampleIndex: null,
    hopEquipmentByIndex: {
      ...equipmentMap,
      [hopIndex]: hopEq,
    },
    hopObstaclesByIndex: {
      ...obstaclesMap,
      [hopIndex]: hopObs,
    },
    hopProfilesByIndex: profilesMap,
    hopBudgetsByIndex: budgetsMap,
    profile: cachedProfile,
    budget: cachedBudget,
  };
}

// Aplica actualizaciones sobre el extremo Origen ('A') o Destino ('B') del salto activo manteniendo alturas independientes por salto.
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
  const targetNode = state.nodes[targetIdx];
  const currentSide = side === 'A' ? state.siteA : state.siteB;
  const nextEndpoint = { ...currentSide, ...updates };

  // Nombre, coordenadas y última altura del nodo se sincronizan en el grafo; cada salto conserva su montaje independiente en hops[].
  const nextNodes = state.nodes.map((n, idx) =>
    idx === targetIdx
      ? {
          ...n,
          name: nextEndpoint.name,
          lat: nextEndpoint.lat,
          lon: nextEndpoint.lon,
          height_m: nextEndpoint.height_m,
        }
      : n
  );

  const nextSiteA = side === 'A' ? nextEndpoint : state.siteA;
  const nextSiteB = side === 'B' ? nextEndpoint : state.siteB;

  const nextHops = state.hops.map((h, idx) =>
    idx === state.activeHopIndex
      ? {
          ...h,
          fromHeightM: nextSiteA.height_m,
          toHeightM: nextSiteB.height_m,
        }
      : h
  );

  let nextProfile = state.profile;
  let nextBudget = state.budget;
  let nextHopProfiles = { ...(state.hopProfilesByIndex || {}) };
  let nextHopBudgets = { ...(state.hopBudgetsByIndex || {}) };
  let nextChainProfile = state.chainProfile;

  if (isCoordChange && targetNode) {
    const invalidated = invalidateHopCachesForNode(
      nextHops,
      targetNode.id,
      nextHopProfiles,
      nextHopBudgets
    );
    nextHopProfiles = invalidated.hopProfilesByIndex;
    nextHopBudgets = invalidated.hopBudgetsByIndex;
  }

  if (!hasValidSiteCoords(nextSiteA) || !hasValidSiteCoords(nextSiteB)) {
    nextProfile = null;
    nextBudget = null;
    delete nextHopProfiles[state.activeHopIndex];
    delete nextHopBudgets[state.activeHopIndex];
  } else if (updates.height_m !== undefined && state.profile?.puntos?.length) {
    nextProfile = recalculateProfileHeights(
      state.profile,
      nextSiteA.height_m,
      nextSiteB.height_m,
      state.factorK,
      state.freqGhz,
      state.obstacles
    );
    nextHopProfiles[state.activeHopIndex] = nextProfile;
    nextChainProfile = syncActiveHopProfileToChain(
      state.chainProfile,
      state.activeHopIndex,
      nextProfile,
      nextSiteA,
      nextSiteB
    );
  }

  return {
    siteA: nextSiteA,
    siteB: nextSiteB,
    nodes: nextNodes,
    hops: nextHops,
    sites: nodesToSites(nextNodes),
    profile: nextProfile,
    budget: nextBudget,
    hopProfilesByIndex: nextHopProfiles,
    hopBudgetsByIndex: nextHopBudgets,
    chainProfile: nextChainProfile,
    history: nextHistory,
  };
}

// Inserta un salto explícito en el grafo conectando nodos existentes o nuevos con configuración RF y obstáculos limpios.
export function computeBranchedHopTransition(
  state: LinkStoreState,
  fromNodeId: string | 'NEW',
  toNodeId: string | 'NEW',
  customNewSite?: Partial<SiteConfig>
): {
  existingHopIdx?: number;
  patch?: Partial<LinkStoreState>;
  shouldRecalcProfile?: boolean;
  shouldRecalcChain?: boolean;
} {
  const nextNodes = [...state.nodes];
  let resolvedFromId = fromNodeId;
  const defaultNewHeight = customNewSite?.height_m ?? 25.0;

  if (fromNodeId === 'NEW' || !nextNodes.some((n) => n.id === fromNodeId)) {
    const createdFrom = createPtpSiteNode(nextNodes.length, {
      name: customNewSite?.name ?? '',
      lat: customNewSite?.lat ?? null,
      lon: customNewSite?.lon ?? null,
      height_m: defaultNewHeight,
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
      height_m: defaultNewHeight,
    });
    nextNodes.push(createdTo);
    resolvedToId = createdTo.id;
  }

  if (resolvedFromId === resolvedToId) return {};

  const existingHopIdx = state.hops.findIndex(
    (h) => h.fromNodeId === resolvedFromId && h.toNodeId === resolvedToId
  );
  if (existingHopIdx >= 0) return { existingHopIdx };

  const snapped = snapshotActiveHopState(state);
  const resolvedFromHeight =
    nextNodes.find((n) => n.id === resolvedFromId)?.height_m ?? defaultNewHeight;
  const resolvedToHeight =
    toNodeId !== 'NEW'
      ? (nextNodes.find((n) => n.id === resolvedToId)?.height_m ?? defaultNewHeight)
      : defaultNewHeight;
  const newHopEdge = createPtpHopEdge(
    state.hops.length,
    resolvedFromId,
    resolvedToId,
    undefined,
    resolvedFromHeight,
    resolvedToHeight
  );
  const nextHops = [...state.hops, newHopEdge];
  const newHopIdx = nextHops.length - 1;

  const nextOverrides: HopStateMapOverrides = {
    hopEquipmentByIndex: {
      ...snapped.hopEquipmentByIndex,
      [newHopIdx]: buildDefaultHopEquipment(state.radios, state.antennas),
    },
    hopObstaclesByIndex: {
      ...snapped.hopObstaclesByIndex,
      [newHopIdx]: createEmptyHopObstacles(),
    },
    hopProfilesByIndex: {
      ...snapped.hopProfilesByIndex,
      [newHopIdx]: null,
    },
    hopBudgetsByIndex: {
      ...snapped.hopBudgetsByIndex,
      [newHopIdx]: null,
    },
  };

  const { fromNode, toNode, ...selectionPatch } = buildHopSelectionPatch(
    state,
    nextNodes,
    nextHops,
    newHopIdx,
    nextOverrides
  );

  return {
    patch: {
      nodes: nextNodes,
      hops: nextHops,
      sites: nodesToSites(nextNodes),
      ...selectionPatch,
      profileError: null,
      history: pushMapHistorySnapshot(state.history, state),
    },
    shouldRecalcProfile: hasValidSiteCoords(fromNode) && hasValidSiteCoords(toNode),
    shouldRecalcChain: nextHops.length > 1 && areAllHopsValid(nextNodes, nextHops),
  };
}

// Elimina un salto del grafo preservando otras ramas, limpiando nodos huérfanos y reindexando configuraciones por salto.
export function computeRemoveHopTransition(
  state: LinkStoreState,
  hopIdOrIndex: string | number
): {
  patch?: Partial<LinkStoreState>;
  shouldRecalcProfile?: boolean;
  shouldRecalcChain?: boolean;
} {
  if (state.hops.length <= 1) return {};
  const targetHopIdx =
    typeof hopIdOrIndex === 'number'
      ? hopIdOrIndex
      : state.hops.findIndex((h) => h.id === hopIdOrIndex);
  if (targetHopIdx < 0 || targetHopIdx >= state.hops.length) return {};

  const snapped = snapshotActiveHopState(state);
  const remainingHops = state.hops.filter((_, idx) => idx !== targetHopIdx);
  const usedNodeIds = new Set<string>();
  remainingHops.forEach((h) => {
    usedNodeIds.add(h.fromNodeId);
    usedNodeIds.add(h.toNodeId);
  });

  let nextNodes = state.nodes.filter((n) => usedNodeIds.has(n.id));
  if (nextNodes.length < 2) nextNodes = state.nodes.slice(0, 2);

  const reindexed = reindexHopMapsByHopIds(
    state.hops,
    remainingHops,
    snapped.hopEquipmentByIndex,
    snapped.hopObstaclesByIndex,
    snapped.hopProfilesByIndex,
    snapped.hopBudgetsByIndex
  );

  const nextHopIdx = Math.min(state.activeHopIndex, remainingHops.length - 1);
  const { fromNode, toNode, ...selectionPatch } = buildHopSelectionPatch(
    state,
    nextNodes,
    remainingHops,
    nextHopIdx,
    reindexed
  );

  return {
    patch: {
      nodes: nextNodes,
      hops: remainingHops,
      sites: nodesToSites(nextNodes),
      ...selectionPatch,
      chainProfile: remainingHops.length > 1 ? state.chainProfile : null,
      chainBudget: remainingHops.length > 1 ? state.chainBudget : null,
      history: pushMapHistorySnapshot(state.history, state),
    },
    shouldRecalcProfile:
      !selectionPatch.profile && hasValidSiteCoords(fromNode) && hasValidSiteCoords(toNode),
    shouldRecalcChain: remainingHops.length > 1 && areAllHopsValid(nextNodes, remainingHops),
  };
}

// Elimina un nodo del grafo (reconectando si es repetidor lineal) garantizando >= 2 nodos y reindexando saltos.
export function computeRemoveSiteTransition(
  state: LinkStoreState,
  index: number
): {
  delegateHopId?: string;
  patch?: Partial<LinkStoreState>;
  shouldRecalcProfile?: boolean;
  shouldRecalcChain?: boolean;
} {
  if (state.nodes.length <= 2 || !state.nodes[index]) return {};
  const targetNode = state.nodes[index];

  const incidentHops = state.hops.filter(
    (h) => h.fromNodeId === targetNode.id || h.toNodeId === targetNode.id
  );
  if (incidentHops.length === 1 && state.hops.length > 1) {
    return { delegateHopId: incidentHops[0].id };
  }

  const snapped = snapshotActiveHopState(state);
  const incoming = state.hops.filter((h) => h.toNodeId === targetNode.id);
  const outgoing = state.hops.filter((h) => h.fromNodeId === targetNode.id);
  let nextHops = state.hops.filter(
    (h) => h.fromNodeId !== targetNode.id && h.toNodeId !== targetNode.id
  );

  if (incoming.length === 1 && outgoing.length === 1) {
    const u = incoming[0].fromNodeId;
    const v = outgoing[0].toNodeId;
    if (u !== v && !nextHops.some((h) => h.fromNodeId === u && h.toNodeId === v)) {
      nextHops.push(
        createPtpHopEdge(
          nextHops.length,
          u,
          v,
          undefined,
          incoming[0].fromHeightM ?? 25.0,
          outgoing[0].toHeightM ?? 25.0
        )
      );
    }
  }

  const nextNodes = state.nodes.filter((_, idx) => idx !== index);
  if (nextHops.length === 0 && nextNodes.length >= 2) {
    nextHops = [
      createPtpHopEdge(
        0,
        nextNodes[0].id,
        nextNodes[1].id,
        undefined,
        nextNodes[0].height_m ?? 24.0,
        nextNodes[1].height_m ?? 30.0
      ),
    ];
  }

  const reindexed = reindexHopMapsByHopIds(
    state.hops,
    nextHops,
    snapped.hopEquipmentByIndex,
    snapped.hopObstaclesByIndex,
    snapped.hopProfilesByIndex,
    snapped.hopBudgetsByIndex
  );

  const nextHopIdx = Math.min(state.activeHopIndex, nextHops.length - 1);
  const { fromNode, toNode, ...selectionPatch } = buildHopSelectionPatch(
    state,
    nextNodes,
    nextHops,
    nextHopIdx,
    reindexed
  );

  return {
    patch: {
      nodes: nextNodes,
      hops: nextHops,
      sites: nodesToSites(nextNodes),
      ...selectionPatch,
      chainProfile: nextHops.length > 1 ? state.chainProfile : null,
      chainBudget: nextHops.length > 1 ? state.chainBudget : null,
      history: pushMapHistorySnapshot(state.history, state),
    },
    shouldRecalcProfile:
      !selectionPatch.profile && hasValidSiteCoords(fromNode) && hasValidSiteCoords(toNode),
    shouldRecalcChain: nextHops.length > 1 && areAllHopsValid(nextNodes, nextHops),
  };
}
