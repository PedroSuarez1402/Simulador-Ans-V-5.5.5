import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  LinkStoreState,
  LINK_WORKSPACE_STORAGE_KEY,
} from './types/linkStoreTypes';
import {
  cpeToSiteConfig,
  createBlankCpeNode,
  createBlankSite,
  getHopEndpoints,
  getRadioChannelOptions,
  getRadioDefaultFreq,
  getRadioRxSensitivity,
  hasValidCpeCoords,
  initialCpe1,
  initialCpe2,
  normalizePtpGraph,
  recalculateProfileHeights,
} from './helpers/linkStoreHelpers';
import {
  buildBlankCloudProjectMeta,
  buildBlankWorkspacePatch,
} from './helpers/workspaceResetHelper';
import { abortAllPendingCalculations } from './helpers/abortCalculations';
import {
  getActiveWorkspaceUserScope,
  pauseWorkspaceWrites,
  setActiveWorkspaceUserScope,
  workspaceStorageAdapter,
} from './persistence/workspaceStorageAdapter';
import { createTopologySlice } from './slices/topologySlice';
import { createSiteSlice } from './slices/siteSlice';
import { createEquipmentSlice } from './slices/equipmentSlice';
import { createCalculationSlice } from './slices/calculationSlice';
import { createObstacleSlice } from './slices/obstacleSlice';
import { createProjectSlice } from './slices/projectSlice';

// Store global consolidado con persistencia local aislada por usuario SSO y composición modular por slices.
export const useLinkStore = create<LinkStoreState>()(
  persist(
    (set, get) => ({
      ...createTopologySlice(set, get),
      ...createSiteSlice(set, get),
      ...createEquipmentSlice(set, get),
      ...createCalculationSlice(set, get),
      ...createObstacleSlice(set, get),
      ...createProjectSlice(set, get),

      activeWorkspaceScope: null,

      // Activa el ámbito local del usuario autenticado cargando exclusivamente su borrador.
      activateWorkspaceForUser: async (rawScope: string, legacyFallbackScope?: string | null) => {
        const userScope = rawScope.trim().toLowerCase();
        if (!userScope) return;
        if (
          get().activeWorkspaceScope === userScope &&
          getActiveWorkspaceUserScope() === userScope
        ) {
          return;
        }

        abortAllPendingCalculations();
        pauseWorkspaceWrites(true);
        setActiveWorkspaceUserScope(null);

        try {
          set({
            ...buildBlankWorkspacePatch(get().radios, get().antennas),
            activeWorkspaceScope: null,
          });
          setActiveWorkspaceUserScope(userScope, legacyFallbackScope);
          await useLinkStore.persist.rehydrate();
          set({ activeWorkspaceScope: userScope });
        } finally {
          pauseWorkspaceWrites(false);
        }
      },

      // Limpia el lienzo en memoria al cerrar sesión sin borrar los borradores guardados de otros usuarios.
      deactivateWorkspaceSession: () => {
        abortAllPendingCalculations();
        pauseWorkspaceWrites(true);
        setActiveWorkspaceUserScope(null);
        try {
          set({
            ...buildBlankWorkspacePatch(get().radios, get().antennas),
            activeWorkspaceScope: null,
          });
        } finally {
          pauseWorkspaceWrites(false);
        }
      },
    }),
    {
      name: LINK_WORKSPACE_STORAGE_KEY,
      skipHydration: true,
      storage: createJSONStorage(() => workspaceStorageAdapter),
      // Filtra las propiedades persistibles para evitar guardar estados temporales de carga.
      partialize: (state) => ({
        topologyMode: state.topologyMode,
        siteA: state.siteA,
        siteB: state.siteB,
        sites: state.sites,
        nodes: state.nodes,
        hops: state.hops,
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
        hopEquipmentByIndex: state.hopEquipmentByIndex,
        hopObstaclesByIndex: state.hopObstaclesByIndex,
        txPowerDbm: state.txPowerDbm,
        channelMhz: state.channelMhz,
        requiredCapacityMbps: state.requiredCapacityMbps,
        additionalLossesDb: state.additionalLossesDb,
        minFadeMarginDb: state.minFadeMarginDb,
        selectedMcsMode: state.selectedMcsMode,
        obstacles: state.obstacles,
        exclusionZones: state.exclusionZones,
        pointTreeOverrides: state.pointTreeOverrides,
        pointBuildingOverrides: state.pointBuildingOverrides,
        eeProject: state.eeProject,
        cloudProject: state.cloudProject,
      }),
      // Rehidrata el estado asegurando integridad de referencias entre modos PTP y PMP.
      merge: (persistedState: any, currentState: LinkStoreState) => {
        if (!persistedState || typeof persistedState !== 'object') {
          return currentState;
        }
        const merged: LinkStoreState = { ...currentState, ...persistedState };
        merged.cloudProject =
          persistedState.cloudProject && typeof persistedState.cloudProject === 'object'
            ? { ...buildBlankCloudProjectMeta(), ...persistedState.cloudProject }
            : buildBlankCloudProjectMeta();
        merged.topologyMode =
          merged.topologyMode === 'PMP' ? 'PMP' : 'PTP_MULTIHOP';

        if (!Array.isArray(merged.pmpCpes) || merged.pmpCpes.length === 0) {
          merged.pmpCpes = [initialCpe1, initialCpe2];
        }
        if (!merged.pmpAp || typeof merged.pmpAp !== 'object') {
          merged.pmpAp = { name: 'Estación Base (AP)', lat: null, lon: null, height_m: 30.0 };
        }

        const normalizedGraph = normalizePtpGraph(
          merged.sites,
          merged.nodes,
          merged.hops
        );
        merged.sites = normalizedGraph.sites;
        merged.nodes = normalizedGraph.nodes;
        merged.hops = normalizedGraph.hops;

        const hopIdx = Math.min(
          Math.max(0, Number(merged.activeHopIndex) || 0),
          Math.max(0, merged.hops.length - 1)
        );
        merged.activeHopIndex = hopIdx;

        if (!merged.hopEquipmentByIndex || typeof merged.hopEquipmentByIndex !== 'object') {
          merged.hopEquipmentByIndex = {};
        }
        if (!merged.hopObstaclesByIndex || typeof merged.hopObstaclesByIndex !== 'object') {
          merged.hopObstaclesByIndex = {
            [hopIdx]: {
              obstacles: Array.isArray(merged.obstacles) ? merged.obstacles : [],
              exclusionZones: Array.isArray(merged.exclusionZones) ? merged.exclusionZones : [],
              pointTreeOverrides:
                merged.pointTreeOverrides && typeof merged.pointTreeOverrides === 'object'
                  ? merged.pointTreeOverrides
                  : {},
              pointBuildingOverrides:
                merged.pointBuildingOverrides && typeof merged.pointBuildingOverrides === 'object'
                  ? merged.pointBuildingOverrides
                  : {},
            },
          };
        }

        if (merged.topologyMode === 'PTP_MULTIHOP') {
          const { fromNode, toNode } = getHopEndpoints(merged.nodes, merged.hops, hopIdx);
          merged.siteA = {
            name: fromNode.name,
            lat: fromNode.lat,
            lon: fromNode.lon,
            height_m: fromNode.height_m,
          };
          merged.siteB = {
            name: toNode.name,
            lat: toNode.lat,
            lon: toNode.lon,
            height_m: toNode.height_m,
          };
          const activeObs = merged.hopObstaclesByIndex[hopIdx];
          if (activeObs) {
            merged.obstacles = Array.isArray(activeObs.obstacles) ? activeObs.obstacles : [];
            merged.exclusionZones = Array.isArray(activeObs.exclusionZones)
              ? activeObs.exclusionZones
              : [];
            merged.pointTreeOverrides = activeObs.pointTreeOverrides || {};
            merged.pointBuildingOverrides = activeObs.pointBuildingOverrides || {};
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

// Re-exportación de funciones auxiliares y utilidades para compatibilidad de importaciones.
export {
  createBlankSite,
  createBlankCpeNode,
  hasValidCpeCoords,
  cpeToSiteConfig,
  getRadioDefaultFreq,
  getRadioChannelOptions,
  getRadioRxSensitivity,
  recalculateProfileHeights,
  LINK_WORKSPACE_STORAGE_KEY,
};
export type { LinkStoreState, LinkStoreState as LinkState };
