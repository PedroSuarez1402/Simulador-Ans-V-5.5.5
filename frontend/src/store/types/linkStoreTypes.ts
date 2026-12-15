import { StoreApi } from 'zustand';
import {
  CloudDesignPayload,
  CloudProjectDetail,
  CloudProjectSummary,
  CloudProjectSyncMeta,
} from '../../features/project/types/cloudProjectTypes';
import {
  AnsProjectFile,
  Antenna,
  ChainProfileResponse,
  ChainRFBudgetResponse,
  ExclusionZone,
  HopEquipmentConfig,
  HopObstacleConfig,
  ManualObstacle,
  PmpBudgetResponse,
  PmpCpeNode,
  ProfileResponse,
  PtpHopEdge,
  PtpSiteNode,
  Radio,
  RFBudgetResponse,
  SiteConfig,
  TopologyMode,
} from '../../types';

// Clave única para almacenamiento en localStorage del espacio de trabajo.
export const LINK_WORKSPACE_STORAGE_KEY = 'anslinks_workspace_v2';

// Definición de estado y acciones para topología PTP y multipunto PMP.
export interface TopologySlice {
  topologyMode: TopologyMode;
  pmpAp: SiteConfig;
  pmpCpes: PmpCpeNode[];
  activeCpeId: string;
  pmpResults: PmpBudgetResponse | null;
  loadingPmp: boolean;
  pmpError: string | null;
  setTopologyMode: (mode: TopologyMode) => void;
  setPmpAp: (updates: Partial<SiteConfig>) => void;
  addPmpCpe: (custom?: Partial<PmpCpeNode>) => string;
  updatePmpCpe: (cpeId: string, updates: Partial<PmpCpeNode>) => void;
  removePmpCpe: (cpeId: string) => void;
  setActiveCpeId: (cpeId: string) => void;
  recalculatePmp: () => Promise<void>;
}

// Definición de estado y acciones para sitios A/B y enlaces multi-salto (lineales y ramificados).
export interface SiteSlice {
  siteA: SiteConfig;
  siteB: SiteConfig;
  sites: SiteConfig[];
  nodes: PtpSiteNode[];
  hops: PtpHopEdge[];
  activeHopIndex: number;
  chainProfile: ChainProfileResponse | null;
  chainBudget: ChainRFBudgetResponse | null;
  loadingChain: boolean;
  chainError: string | null;
  pendingHopsProgress: { current: number; total: number } | null;
  history: any[];
  setSiteA: (updates: Partial<SiteConfig>) => void;
  setSiteB: (updates: Partial<SiteConfig>) => void;
  applyOptimalHeights: (heightA: number, heightB: number) => void;
  clearSites: () => void;
  addSite: (customSite?: Partial<SiteConfig>) => void;
  addBranchedHop: (
    fromNodeId: string | 'NEW',
    toNodeId: string | 'NEW',
    customNewSite?: Partial<SiteConfig>
  ) => void;
  removeHop: (hopIdOrIndex: string | number) => void;
  removeSite: (index: number) => void;
  updateSite: (index: number, updates: Partial<SiteConfig>) => void;
  setActiveHopIndex: (index: number) => void;
  recalculateChain: () => Promise<void>;
  undoMapAction: () => boolean;
}

// Definición de estado y acciones para catálogo de radios, antenas y parámetros RF.
export interface EquipmentSlice {
  freqGhz: number;
  factorK: number;
  samples: number;
  smoothing: boolean;
  radios: Radio[];
  antennas: Antenna[];
  loadingCatalog: boolean;
  selectedRadioAId: number | null;
  selectedRadioBId: number | null;
  selectedAntennaAId: number | null;
  selectedAntennaBId: number | null;
  symmetricEquipment: boolean;
  hopEquipmentByIndex: Record<number, HopEquipmentConfig>;
  txPowerDbm: number;
  channelMhz: number;
  requiredCapacityMbps: number;
  additionalLossesDb: number;
  rxSensitivityDbm: number;
  minFadeMarginDb: number;
  selectedMcsMode: string | null;
  setLinkParams: (params: {
    freqGhz?: number;
    factorK?: number;
    samples?: number;
    smoothing?: boolean;
  }) => void;
  setEquipment: (data: {
    radioAId?: number | null;
    radioBId?: number | null;
    antennaAId?: number | null;
    antennaBId?: number | null;
    symmetric?: boolean;
    txPower?: number;
    channelMhz?: number;
    requiredCapacityMbps?: number;
    losses?: number;
    minMargin?: number;
    selectedMcsMode?: string | null;
  }) => void;
  initCatalog: () => Promise<void>;
}

// Definición de estado y acciones para perfiles de elevación y presupuestos RF.
export interface CalculationSlice {
  profile: ProfileResponse | null;
  loadingProfile: boolean;
  profileError: string | null;
  budget: RFBudgetResponse | null;
  loadingBudget: boolean;
  budgetError: string | null;
  hopProfilesByIndex: Record<number, ProfileResponse | null>;
  hopBudgetsByIndex: Record<number, RFBudgetResponse | null>;
  recalculateProfile: () => Promise<void>;
  reapplyCanopyAndObstacles: () => Promise<void>;
  recalculateBudget: () => Promise<void>;
}

// Definición de estado y acciones para obstáculos, vegetación y zonas de exclusión.
export interface ObstacleSlice {
  obstacles: ManualObstacle[];
  exclusionZones: ExclusionZone[];
  pointTreeOverrides: Record<number, number>;
  pointBuildingOverrides: Record<number, number>;
  hopObstaclesByIndex: Record<number, HopObstacleConfig>;
  selectedSampleIndex: number | null;
  eeProject: string;
  setEeProject: (project: string) => void;
  setSelectedSampleIndex: (idx: number | null) => void;
  setPointTreeHeight: (sampleIndex: number, heightM: number) => void;
  applyBulkPointTreeHeights: (edits: Record<number, number>) => void;
  restorePointTreeHeight: (sampleIndex: number) => void;
  restoreAllPointTreeHeights: () => void;
  setAllTreesHeight: (heightM: number) => void;
  clearAllTrees: () => void;
  setRangeTreeHeight: (startKm: number, endKm: number, heightM: number) => void;
  setPointBuildingHeight: (sampleIndex: number, heightM: number) => void;
  applyBulkPointBuildingHeights: (edits: Record<number, number>) => void;
  restorePointBuildingHeight: (sampleIndex: number) => void;
  restoreAllPointBuildingHeights: () => void;
  setAllBuildingsHeight: (heightM: number) => void;
  clearAllBuildings: () => void;
  setRangeBuildingHeight: (startKm: number, endKm: number, heightM: number) => void;
  addObstacle: (obs: Omit<ManualObstacle, 'id'>) => void;
  removeObstacle: (id: string) => void;
  toggleObstacle: (id: string) => void;
  updateObstacle: (id: string, updates: Partial<ManualObstacle>) => void;
  addExclusionZone: (zone: Omit<ExclusionZone, 'id'>) => void;
  removeExclusionZone: (id: string) => void;
}

// Definición de acciones para persistencia Cloud-First, archivos .ansp y datos KMZ.
export interface ProjectSlice {
  cloudProject: CloudProjectSyncMeta;
  exportProjectAnsp: (customProjectName?: string) => AnsProjectFile;
  loadProjectAnsp: (rawPayload: any) => { ok: boolean; projectName: string; error?: string };
  loadCloudProject: (project: CloudProjectDetail) => void;
  markCloudProjectSaved: (
    project: CloudProjectSummary | CloudProjectDetail,
    savedPayload?: CloudDesignPayload
  ) => void;
  updateCloudProjectMetadata: (updates: {
    nombre?: string;
    descripcion?: string;
    version?: number;
    lastSavedAt?: string | null;
  }) => void;
  unlinkCloudProject: (nextName?: string) => void;
  startNewProject: () => void;
  syncCleanDraftBaseline: () => void;
  applyKmzToPtpSites: (assignedSites: SiteConfig[]) => void;
  applyKmzToPmp: (
    apSite: SiteConfig | null,
    newCpes: PmpCpeNode[],
    replaceExistingCpes?: boolean
  ) => void;
}

// Definición del ciclo de vida aislado por usuario del espacio de trabajo.
export interface WorkspaceSessionSlice {
  activeWorkspaceScope: string | null;
  activateWorkspaceForUser: (
    userScope: string,
    legacyFallbackScope?: string | null
  ) => Promise<void>;
  deactivateWorkspaceSession: () => void;
}

// Estado global integrado que unifica todas las rebanadas (slices) del store.
export type LinkStoreState = TopologySlice &
  SiteSlice &
  EquipmentSlice &
  CalculationSlice &
  ObstacleSlice &
  ProjectSlice &
  WorkspaceSessionSlice;

// Función de mutación de estado compatible con Zustand para los slices.
export type StoreSet = StoreApi<LinkStoreState>['setState'];

// Función selectora para obtener el estado actual consolidado del store.
export type StoreGet = StoreApi<LinkStoreState>['getState'];

