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
  getRadioChannelOptions,
  getRadioDefaultFreq,
  getRadioRxSensitivity,
  hasValidCpeCoords,
  initialCpe1,
  initialCpe2,
  recalculateProfileHeights,
} from './helpers/linkStoreHelpers';
import { createTopologySlice } from './slices/topologySlice';
import { createSiteSlice } from './slices/siteSlice';
import { createEquipmentSlice } from './slices/equipmentSlice';
import { createCalculationSlice } from './slices/calculationSlice';
import { createObstacleSlice } from './slices/obstacleSlice';
import { createProjectSlice } from './slices/projectSlice';

// Store global consolidado con persistencia local y composición modular por slices.
export const useLinkStore = create<LinkStoreState>()(
  persist(
    (set, get) => ({
      ...createTopologySlice(set, get),
      ...createSiteSlice(set, get),
      ...createEquipmentSlice(set, get),
      ...createCalculationSlice(set, get),
      ...createObstacleSlice(set, get),
      ...createProjectSlice(set, get),
    }),
    {
      name: LINK_WORKSPACE_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      // Filtra las propiedades persistibles para evitar guardar estados temporales de carga.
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
        hopEquipmentByIndex: state.hopEquipmentByIndex,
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
      // Rehidrata el estado asegurando integridad de referencias entre modos PTP y PMP.
      merge: (persistedState: any, currentState: LinkStoreState) => {
        if (!persistedState || typeof persistedState !== 'object') {
          return currentState;
        }
        const merged: LinkStoreState = { ...currentState, ...persistedState };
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
