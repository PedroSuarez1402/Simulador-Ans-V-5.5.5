import { Antenna, Radio, SiteConfig } from '../../types';
import { CloudProjectSyncMeta } from '../../features/project/types/cloudProjectTypes';
import { DEFAULT_PROJECT_SCHEMA_VERSION } from '../../features/project/utils/designSerializer';
import { LinkStoreState } from '../types/linkStoreTypes';
import {
  buildDefaultHopEquipment,
  createBlankCpeNode,
  createBlankSite,
  normalizePtpGraph,
} from './linkStoreHelpers';

export const buildBlankCloudProjectMeta = (): CloudProjectSyncMeta => ({
  uuid: null,
  nombre: '',
  descripcion: '',
  version: null,
  schemaVersion: DEFAULT_PROJECT_SCHEMA_VERSION,
  lastSavedAt: null,
  lastSyncedFingerprint: null,
});

export type BlankWorkspacePatch = Omit<
  LinkStoreState,
  | 'radios'
  | 'antennas'
  | 'loadingCatalog'
  | 'activeWorkspaceScope'
  | 'activateWorkspaceForUser'
  | 'deactivateWorkspaceSession'
  | 'setTopologyMode'
  | 'setPmpAp'
  | 'addPmpCpe'
  | 'updatePmpCpe'
  | 'removePmpCpe'
  | 'setActiveCpeId'
  | 'recalculatePmp'
  | 'setSiteA'
  | 'setSiteB'
  | 'applyOptimalHeights'
  | 'clearSites'
  | 'addSite'
  | 'addBranchedHop'
  | 'removeHop'
  | 'removeSite'
  | 'updateSite'
  | 'setActiveHopIndex'
  | 'recalculateChain'
  | 'undoMapAction'
  | 'setLinkParams'
  | 'setEquipment'
  | 'initCatalog'
  | 'recalculateProfile'
  | 'reapplyCanopyAndObstacles'
  | 'recalculateBudget'
  | 'setEeProject'
  | 'setSelectedSampleIndex'
  | 'setPointTreeHeight'
  | 'applyBulkPointTreeHeights'
  | 'restorePointTreeHeight'
  | 'restoreAllPointTreeHeights'
  | 'setAllTreesHeight'
  | 'clearAllTrees'
  | 'setRangeTreeHeight'
  | 'setPointBuildingHeight'
  | 'applyBulkPointBuildingHeights'
  | 'restorePointBuildingHeight'
  | 'restoreAllPointBuildingHeights'
  | 'setAllBuildingsHeight'
  | 'clearAllBuildings'
  | 'setRangeBuildingHeight'
  | 'addObstacle'
  | 'removeObstacle'
  | 'toggleObstacle'
  | 'updateObstacle'
  | 'addExclusionZone'
  | 'removeExclusionZone'
  | 'exportProjectAnsp'
  | 'loadProjectAnsp'
  | 'loadCloudProject'
  | 'markCloudProjectSaved'
  | 'updateCloudProjectMetadata'
  | 'unlinkCloudProject'
  | 'startNewProject'
  | 'syncCleanDraftBaseline'
  | 'applyKmzToPtpSites'
  | 'applyKmzToPmp'
>;

/**
 * Construye un lienzo completamente limpio para inicializar o cambiar de cuenta SSO
 * sin arrastrar coordenadas, obstáculos ni resultados del usuario anterior.
 */
export function buildBlankWorkspacePatch(
  radios: Radio[],
  antennas: Antenna[]
): BlankWorkspacePatch {
  const blankGraph = normalizePtpGraph([createBlankSite(24.0), createBlankSite(30.0)]);
  const defaultEq = buildDefaultHopEquipment(radios, antennas);
  const blankAp: SiteConfig = {
    name: 'Estación Base (AP)',
    lat: null,
    lon: null,
    height_m: 30.0,
  };
  const c1 = createBlankCpeNode(0, { id: 'cpe_init_b', name: 'Nodo B' });
  const c2 = createBlankCpeNode(1, { id: 'cpe_init_c', name: 'Nodo C' });

  return {
    topologyMode: 'PTP_MULTIHOP',
    pmpAp: blankAp,
    pmpCpes: [c1, c2],
    activeCpeId: c1.id,
    pmpResults: null,
    loadingPmp: false,
    pmpError: null,
    siteA: blankGraph.sites[0],
    siteB: blankGraph.sites[1],
    sites: blankGraph.sites,
    nodes: blankGraph.nodes,
    hops: blankGraph.hops,
    activeHopIndex: 0,
    chainProfile: null,
    chainBudget: null,
    loadingChain: false,
    chainError: null,
    pendingHopsProgress: null,
    history: [],
    freqGhz: defaultEq.freqGhz,
    factorK: defaultEq.factorK,
    samples: defaultEq.samples,
    smoothing: defaultEq.smoothing,
    selectedRadioAId: defaultEq.radioAId,
    selectedRadioBId: defaultEq.radioBId,
    selectedAntennaAId: defaultEq.antennaAId,
    selectedAntennaBId: defaultEq.antennaBId,
    symmetricEquipment: defaultEq.symmetric,
    hopEquipmentByIndex: { 0: defaultEq },
    txPowerDbm: defaultEq.txPowerDbm,
    channelMhz: defaultEq.channelMhz,
    requiredCapacityMbps: defaultEq.requiredCapacityMbps,
    additionalLossesDb: defaultEq.additionalLossesDb,
    rxSensitivityDbm: defaultEq.rxSensitivityDbm,
    minFadeMarginDb: defaultEq.minFadeMarginDb,
    selectedMcsMode: defaultEq.selectedMcsMode,
    profile: null,
    loadingProfile: false,
    profileError: null,
    budget: null,
    loadingBudget: false,
    budgetError: null,
    hopProfilesByIndex: {},
    hopBudgetsByIndex: {},
    obstacles: [],
    exclusionZones: [],
    pointTreeOverrides: {},
    pointBuildingOverrides: {},
    hopObstaclesByIndex: {},
    selectedSampleIndex: null,
    eeProject: 'proyecto-radio-enlace',
    cloudProject: buildBlankCloudProjectMeta(),
  };
}
