import { TopologyMode } from '../../../types';

export type CloudTopologyMode = 'PTP' | 'MULTIHOP' | 'PMP';
export type CloudTopologyFilter = 'ALL' | CloudTopologyMode;

export interface CloudDesignSite {
  name: string;
  lat: number | null;
  lon: number | null;
  height_m: number;
}

export interface CloudDesignPtpNode extends CloudDesignSite {
  id: string;
}

export interface CloudDesignPtpHop {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  fromHeightM?: number | null;
  toHeightM?: number | null;
}

export interface CloudEquipmentIdentitySnapshot {
  fabricante: string;
  modelo: string;
}

export interface CloudDesignEquipmentSnapshots {
  radioA?: CloudEquipmentIdentitySnapshot | null;
  radioB?: CloudEquipmentIdentitySnapshot | null;
  antennaA?: CloudEquipmentIdentitySnapshot | null;
  antennaB?: CloudEquipmentIdentitySnapshot | null;
}

export interface CloudDesignPmpCpe {
  id: string;
  name: string;
  lat: number | null;
  lon: number | null;
  height_m: number;
  radio_id?: number | null;
  antenna_id?: number | null;
  radioSnapshot?: CloudEquipmentIdentitySnapshot | null;
  antennaSnapshot?: CloudEquipmentIdentitySnapshot | null;
}

export interface CloudDesignHopEquipment {
  radioAId?: number | null;
  radioBId?: number | null;
  antennaAId?: number | null;
  antennaBId?: number | null;
  symmetric: boolean;
  freqGhz?: number | null;
  factorK?: number | null;
  samples?: number | null;
  smoothing?: boolean | null;
  txPowerDbm?: number | null;
  channelMhz?: number | null;
  requiredCapacityMbps?: number | null;
  additionalLossesDb?: number | null;
  rxSensitivityDbm?: number | null;
  minFadeMarginDb?: number | null;
  selectedMcsMode?: string | null;
  equipmentSnapshots?: CloudDesignEquipmentSnapshots | null;
}

export interface CloudDesignManualObstacle {
  id: string;
  distancia_km: number;
  altura_m: number;
  ancho_m: number;
  nombre: string;
  activo: boolean;
}

export interface CloudDesignExclusionZone {
  id: string;
  inicio_km: number;
  fin_km: number;
}

export interface CloudDesignHopObstacles {
  obstacles: CloudDesignManualObstacle[];
  exclusionZones: CloudDesignExclusionZone[];
  pointTreeOverrides: Record<string, number>;
  pointBuildingOverrides: Record<string, number>;
}

export interface CloudDesignPayload {
  topologyMode: TopologyMode | 'PTP' | 'MULTIHOP';
  siteA?: CloudDesignSite | null;
  siteB?: CloudDesignSite | null;
  sites: CloudDesignSite[];
  nodes: CloudDesignPtpNode[];
  hops: CloudDesignPtpHop[];
  activeHopIndex: number;
  pmpAp?: CloudDesignSite | null;
  pmpCpes: CloudDesignPmpCpe[];
  activeCpeId?: string | null;
  freqGhz: number;
  factorK: number;
  samples: number;
  smoothing: boolean;
  selectedRadioAId?: number | null;
  selectedRadioBId?: number | null;
  selectedAntennaAId?: number | null;
  selectedAntennaBId?: number | null;
  equipmentSnapshots?: CloudDesignEquipmentSnapshots | null;
  symmetricEquipment: boolean;
  hopEquipmentByIndex: Record<string, CloudDesignHopEquipment>;
  hopObstaclesByIndex: Record<string, CloudDesignHopObstacles>;
  txPowerDbm?: number | null;
  channelMhz?: number | null;
  requiredCapacityMbps: number;
  additionalLossesDb: number;
  rxSensitivityDbm?: number | null;
  minFadeMarginDb?: number | null;
  selectedMcsMode?: string | null;
  obstacles: CloudDesignManualObstacle[];
  exclusionZones: CloudDesignExclusionZone[];
  pointTreeOverrides: Record<string, number>;
  pointBuildingOverrides: Record<string, number>;
  eeProject?: string | null;
}

export interface CloudProjectSummary {
  uuid: string;
  organization_id?: string | null;
  nombre: string;
  descripcion?: string | null;
  topology_mode: CloudTopologyMode | string;
  site_count: number;
  link_count: number;
  frecuencia_ghz?: number | null;
  distancia_total_km?: number | null;
  schema_version: string;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface CloudProjectDetail extends CloudProjectSummary {
  design_payload: CloudDesignPayload;
  sitio_a_nombre?: string | null;
  sitio_b_nombre?: string | null;
  distancia_km?: number | null;
  azimut_ab_deg?: number | null;
  azimut_ba_deg?: number | null;
}

export interface CloudProjectCreateRequest {
  nombre: string;
  descripcion?: string | null;
  schema_version?: string;
  design_payload: CloudDesignPayload;
}

export interface CloudProjectReplaceRequest extends CloudProjectCreateRequest {
  expected_version: number;
}

export interface CloudProjectPatchRequest {
  expected_version: number;
  nombre?: string;
  descripcion?: string | null;
  schema_version?: string;
  design_payload?: CloudDesignPayload;
}

export interface CloudProjectDuplicateRequest {
  nombre?: string | null;
}

export interface CloudProjectSyncMeta {
  uuid: string | null;
  nombre: string;
  descripcion: string;
  version: number | null;
  schemaVersion: string;
  lastSavedAt: string | null;
  lastSyncedFingerprint: string | null;
}

export interface VersionConflictInfo {
  code: 'VERSION_CONFLICT';
  message: string;
  currentVersion: number;
  expectedVersion: number;
}
