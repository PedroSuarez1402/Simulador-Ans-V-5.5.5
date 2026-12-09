import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useLinkStore } from '../../../store/useLinkStore';
import {
  computeDesignFingerprint,
  extractPureDesignPayload,
} from '../utils/designSerializer';

export type CloudStatusKind = 'local' | 'unsaved' | 'saved';

/**
 * Calcula en vivo el estado de sincronización entre el lienzo actual y la nube.
 */
export function useCloudProjectStatus() {
  const cloudProject = useLinkStore((s) => s.cloudProject);
  const designSource = useLinkStore(
    useShallow((s) => ({
      topologyMode: s.topologyMode,
      siteA: s.siteA,
      siteB: s.siteB,
      sites: s.sites,
      nodes: s.nodes,
      hops: s.hops,
      activeHopIndex: s.activeHopIndex,
      pmpAp: s.pmpAp,
      pmpCpes: s.pmpCpes,
      activeCpeId: s.activeCpeId,
      freqGhz: s.freqGhz,
      factorK: s.factorK,
      samples: s.samples,
      smoothing: s.smoothing,
      selectedRadioAId: s.selectedRadioAId,
      selectedRadioBId: s.selectedRadioBId,
      selectedAntennaAId: s.selectedAntennaAId,
      selectedAntennaBId: s.selectedAntennaBId,
      symmetricEquipment: s.symmetricEquipment,
      hopEquipmentByIndex: s.hopEquipmentByIndex,
      hopObstaclesByIndex: s.hopObstaclesByIndex,
      txPowerDbm: s.txPowerDbm,
      channelMhz: s.channelMhz,
      requiredCapacityMbps: s.requiredCapacityMbps,
      additionalLossesDb: s.additionalLossesDb,
      rxSensitivityDbm: s.rxSensitivityDbm,
      minFadeMarginDb: s.minFadeMarginDb,
      selectedMcsMode: s.selectedMcsMode,
      obstacles: s.obstacles,
      exclusionZones: s.exclusionZones,
      pointTreeOverrides: s.pointTreeOverrides,
      pointBuildingOverrides: s.pointBuildingOverrides,
      eeProject: s.eeProject,
      radios: s.radios,
      antennas: s.antennas,
    }))
  );

  const hasUnsavedChanges = useMemo(() => {
    const currentFingerprint = computeDesignFingerprint(
      extractPureDesignPayload(designSource)
    );
    if (cloudProject.lastSyncedFingerprint === null) {
      return true;
    }
    return cloudProject.lastSyncedFingerprint !== currentFingerprint;
  }, [designSource, cloudProject.lastSyncedFingerprint]);

  const statusKind: CloudStatusKind = useMemo(() => {
    if (hasUnsavedChanges) return 'unsaved';
    if (cloudProject.uuid) return 'saved';
    return 'local';
  }, [hasUnsavedChanges, cloudProject.uuid]);

  const statusLabel = useMemo(() => {
    if (statusKind === 'saved') {
      return `Guardado en la nube · v${cloudProject.version ?? 1}`;
    }
    if (statusKind === 'unsaved') {
      return cloudProject.uuid
        ? `Cambios sin guardar · v${cloudProject.version ?? 1}`
        : 'Cambios sin guardar';
    }
    return 'Borrador local';
  }, [statusKind, cloudProject.uuid, cloudProject.version]);

  return {
    cloudProject,
    hasUnsavedChanges,
    statusKind,
    statusLabel,
  };
}
