export interface Radio {
  id: number;
  fabricante: string;
  modelo: string;
  frec_min_ghz?: number | null;
  frec_max_ghz?: number | null;
  tx_power_dbm?: number | null;
  ganancia_integrada_dbi?: number | null;
  throughput_gbps?: number | null;
  anchos_banda_mhz?: number[] | null;
  mimo?: string | null;
  modulacion?: string | null;
  sensibilidad_rx_dbm?: Record<string, any> | null;
  archivo_origen?: string | null;
  notas?: string | null;
}

export interface Antenna {
  id: number;
  fabricante: string;
  modelo: string;
  ganancia_dbi: number;
  ganancia_low_dbi?: number | null;
  ganancia_mid_dbi?: number | null;
  ganancia_high_dbi?: number | null;
  beamwidth_deg?: number | null;
  diametro_m?: number | null;
  frec_min_ghz?: number | null;
  frec_max_ghz?: number | null;
  polarizacion?: string | null;
  relacion_frente_espalda_db?: number | null;
  aislamiento_puertos_db?: number | null;
  vswr?: string | null;
  tipo_conector?: string | null;
  blindaje_radomo?: string | null;
  peso_kg?: number | null;
  viento_operacional_kmh?: number | null;
  viento_supervivencia_kmh?: number | null;
  archivo_origen?: string | null;
  notas?: string | null;
}

export type TopologyMode = 'PTP_MULTIHOP' | 'PMP';

export interface SiteConfig {
  name: string;
  lat: number | null;
  lon: number | null;
  height_m: number;
}

export interface PtpSiteNode extends SiteConfig {
  id: string;
}

export interface PtpHopEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  fromHeightM?: number;
  toHeightM?: number;
}

export interface ValidatedSiteConfig extends SiteConfig {
  lat: number;
  lon: number;
}

export function hasValidSiteCoords(
  site?: SiteConfig | null
): site is ValidatedSiteConfig {
  if (!site) return false;
  return (
    typeof site.lat === 'number' &&
    Number.isFinite(site.lat) &&
    site.lat >= -90 &&
    site.lat <= 90 &&
    typeof site.lon === 'number' &&
    Number.isFinite(site.lon) &&
    site.lon >= -180 &&
    site.lon <= 180
  );
}

export function areAllSitesValid(
  sites: SiteConfig[]
): sites is ValidatedSiteConfig[] {
  return Array.isArray(sites) && sites.length >= 2 && sites.every(hasValidSiteCoords);
}

export function areAllHopsValid(
  nodes: PtpSiteNode[],
  hops: PtpHopEdge[]
): boolean {
  if (!Array.isArray(nodes) || !Array.isArray(hops) || hops.length === 0) return false;
  return hops.every((h) => {
    const fromN = nodes.find((n) => n.id === h.fromNodeId);
    const toN = nodes.find((n) => n.id === h.toNodeId);
    return hasValidSiteCoords(fromN) && hasValidSiteCoords(toN);
  });
}

export interface AuthUser {
  id: number | string;
  email: string;
  nombre: string;
  foto_url?: string | null;
  cargo?: string | null;
  telefono?: string | null;
  phone?: string | null;
  has_password: boolean;
  auth_method: 'google' | 'password' | string;
  ultimo_acceso?: string | null;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  auth_method: string;
  requires_password_setup: boolean;
  user: AuthUser;
}

export interface AuthConfig {
  google_enabled: boolean;
  allowed_domains: string[];
}

export interface ProfilePoint {
  sample_index: number;
  distancia_km: number;
  lat: number;
  lon: number;
  elevacion_terreno_m: number;
  cota_los_m: number;
  cota_los_worst_m?: number | null;
  fresnel_superior_m: number;
  fresnel_inferior_m: number;
  altura_arbol_auto_m?: number;
  altura_arbol_m: number;
  altura_edificio_auto_m?: number;
  altura_edificio_m?: number;
  presencia_edificio?: number;
  tipo_estructura?: string | null;
  cota_obstruccion_m?: number | null;
  margen_los_m?: number | null;
  margen_fresnel_m?: number | null;
  margen_despeje_m?: number | null;
  status: 'CLEAR' | 'OBSTRUCTED' | 'FRESNEL_WARNING' | string;
}

export interface ProfileSummary {
  distancia_km: number;
  despeje_minimo_terreno_m: number;
  puntos_con_obstruccion: number;
  estado_linea_vista: string;
}

export interface ProfileResponse {
  distancia_total_km: number;
  azimut_ab_deg: number;
  azimut_ba_deg: number;
  puntos: ProfilePoint[];
  resumen_despeje: ProfileSummary;
}

export interface TerrainExtensionPoint {
  distancia_km: number;
  distancia_desde_nodo_km: number;
  lat: number;
  lon: number;
  elevacion_m: number;
  bulge_m: number;
  y_curved_m: number;
}

export interface TerrainExtensionResponse {
  direction: 'backward' | 'forward';
  azimuth_deg: number;
  start_dist_km: number;
  end_dist_km: number;
  distancia_total_enlace: number;
  k_factor: number;
  puntos: TerrainExtensionPoint[];
}

export interface MCSModeResult {
  mcs_label?: string;
  modo: string;
  modulacion: string;
  code_rate: number;
  umbral_rx_dbm: number;
  fade_margin_db: number;
  disponibilidad_pct: number;
  receive_time_pct?: number;
  capacidad_neta_mbps: number;
  alcanzable: boolean;
}

export interface RFBudgetResponse {
  distancia_km: number;
  frecuencia_ghz: number;
  ancho_canal_mhz: number;
  fspl_db: number;
  eirp_a_dbm: number;
  eirp_b_dbm: number;
  nivel_rx_dbm: number;
  nivel_rx_target_dbm?: number;
  sensibilidad_rx_dbm: number;
  ruido_piso_dbm?: number;
  figura_ruido_db?: number;
  fade_margin_db: number;
  fade_margin_favorable_db?: number;
  fade_margin_desfavorable_db?: number;
  perdidas_adicionales_db?: number;
  margen_requerido_99_99_db: number;
  inclinacion_mrad?: number;
  altitud_min_m?: number;
  probabilidad_desvanecimiento_p0: number;
  disponibilidad_estimada_pct: number;
  tiempo_fuera_servicio_min_anual: number;
  cumple_99_99: boolean;
  modulacion_alcanzable: string;
  modo_mcs_alcanzable: string;
  capacidad_util_mbps: number;
  evaluacion_viabilidad: string;
  recomendaciones: string[];
  tabla_mcs: MCSModeResult[];
}

export interface ManualObstacle {
  id: string;
  distancia_km: number;
  altura_m: number;
  ancho_m: number;
  nombre: string;
  activo: boolean;
}

export interface ExclusionZone {
  id: string;
  inicio_km: number;
  fin_km: number;
}

export interface BOMItem {
  part_number: string;
  quantity: number;
  description: string;
  category?: string | null;
}

// =============================================================================
// MODELOS PARA ENLACES ENCADENADOS MULTI-SALTO (A -> B -> C ...)
// =============================================================================

export interface SiteNode {
  id: string;
  name: string;
  lat: number;
  lon: number;
  height_m: number;
}

export interface ChainHopProfile {
  hop_index: number;
  site_from: ValidatedSiteConfig;
  site_to: ValidatedSiteConfig;
  profile: ProfileResponse;
}

export interface ChainProfileResponse {
  total_sites: number;
  total_hops: number;
  distancia_total_cadena_km: number;
  hops: ChainHopProfile[];
  despeje_minimo_global_m: number;
  estado_global: string;
}

export interface HopRFBudgetInput {
  hop_index: number;
  site_from_name: string;
  site_to_name: string;
  distancia_km: number;
  frecuencia_ghz: number;
  potencia_tx_dbm: number;
  ganancia_antena_a_dbi: number;
  ganancia_antena_b_dbi: number;
  perdidas_adicionales_db: number;
  altitud_a_m?: number | null;
  altitud_b_m?: number | null;
  sensibilidad_rx_dbm: number;
  margen_disponibilidad_min_db: number;
  ancho_canal_mhz: number;
  factor_k: number;
  radio_id?: number | null;
  sensibilidad_rx_map?: Record<string, any> | null;
  throughput_radio_gbps?: number | null;
  modo_mcs_manual?: string | null;
}

export interface HopRFBudgetResult {
  hop_index: number;
  site_from_name: string;
  site_to_name: string;
  budget: RFBudgetResponse;
}

export interface ChainRFBudgetResponse {
  total_hops: number;
  distancia_total_km: number;
  disponibilidad_acumulada_pct: number;
  tiempo_fuera_servicio_total_min_anual: number;
  capacidad_cuello_botella_mbps: number;
  cumple_99_99_global: boolean;
  evaluacion_global: string;
  hops: HopRFBudgetResult[];
}

export interface ChainHopReportConfig {
  hop_index: number;
  site_from_name: string;
  lat_a: number;
  lon_a: number;
  height_a_m: number;
  site_to_name: string;
  lat_b: number;
  lon_b: number;
  height_b_m: number;
  radio_a_id?: number | null;
  radio_b_id?: number | null;
  antenna_a_id?: number | null;
  antenna_b_id?: number | null;
  symmetric: boolean;
  frecuencia_ghz: number;
  ancho_canal_mhz: number;
  potencia_tx_dbm: number;
  perdidas_adicionales_db: number;
  factor_k: number;
  capacidad_requerida_mbps: number;
  margen_disponibilidad_min_db: number;
  puntos: ProfilePoint[];
}

// =============================================================================
// MODELOS PARA IMPORTADOR KMZ, PROYECTO NATIVO (.ansp) Y MULTIPUNTO (PMP)
// =============================================================================

export interface KmzPlacemark {
  name: string;
  lat: number;
  lon: number;
}

export interface PmpCpeNode {
  id: string;
  name: string;
  lat: number | null;
  lon: number | null;
  height_m: number;
  radio_id?: number | null;
  antenna_id?: number | null;
}

export interface PmpApInput {
  name: string;
  lat: number;
  lon: number;
  height_m: number;
  radio_id?: number | null;
  antenna_id?: number | null;
  antenna_gain_dbi: number;
  potencia_tx_dbm: number;
  frecuencia_ghz: number;
  ancho_canal_mhz: number;
  perdidas_adicionales_db: number;
  factor_k: number;
  margen_disponibilidad_min_db: number;
  sensibilidad_rx_dbm: number;
}

export interface PmpCpeInput {
  cpe_id: string;
  name: string;
  lat: number;
  lon: number;
  height_m: number;
  radio_id?: number | null;
  antenna_id?: number | null;
  antenna_gain_dbi: number;
  sensibilidad_rx_dbm?: number | null;
}

export interface PmpCpeBudgetResult {
  cpe_id: string;
  cpe_name: string;
  ap_name: string;
  lat: number;
  lon: number;
  height_m: number;
  distancia_km: number;
  azimut_ap_cpe_deg: number;
  azimut_cpe_ap_deg: number;
  despeje_minimo_m: number;
  puntos_obstruidos: number;
  estado_los: 'DESPEJADO' | 'ADVERTENCIA_FRESNEL' | 'OBSTRUIDO' | string;
  fspl_db: number;
  eirp_ap_dbm: number;
  nivel_rx_dbm: number;
  sensibilidad_rx_dbm: number;
  ruido_piso_dbm?: number;
  fade_margin_db: number;
  fade_margin_favorable_db?: number;
  fade_margin_desfavorable_db?: number;
  perdidas_adicionales_db?: number;
  margen_requerido_99_99_db: number;
  disponibilidad_itu_pct: number;
  tiempo_fuera_servicio_min_anual: number;
  cumple_99_99: boolean;
  modulacion_alcanzable: string;
  modo_mcs_alcanzable: string;
  capacidad_util_mbps: number;
  profile: ProfileResponse;
  budget: RFBudgetResponse;
}

export interface PmpBudgetResponse {
  ap_name: string;
  total_cpes: number;
  cpes_despejados_los: number;
  cpes_cumplen_99_99: number;
  disponibilidad_minima_pct: number;
  capacidad_promedio_mbps: number;
  evaluacion_sector: string;
  results: PmpCpeBudgetResult[];
}

export interface EquipmentIdentitySnapshot {
  fabricante: string;
  modelo: string;
}

export interface HopEquipmentConfig {
  radioAId: number | null;
  radioBId: number | null;
  antennaAId: number | null;
  antennaBId: number | null;
  symmetric: boolean;
  freqGhz?: number;
  factorK?: number;
  samples?: number;
  smoothing?: boolean;
  txPowerDbm?: number;
  channelMhz?: number;
  requiredCapacityMbps?: number;
  additionalLossesDb?: number;
  rxSensitivityDbm?: number;
  minFadeMarginDb?: number;
  selectedMcsMode?: string | null;
}

export interface ResolvedHopEquipmentConfig {
  radioAId: number | null;
  radioBId: number | null;
  antennaAId: number | null;
  antennaBId: number | null;
  symmetric: boolean;
  freqGhz: number;
  factorK: number;
  samples: number;
  smoothing: boolean;
  txPowerDbm: number;
  channelMhz: number;
  requiredCapacityMbps: number;
  additionalLossesDb: number;
  rxSensitivityDbm: number;
  minFadeMarginDb: number;
  selectedMcsMode: string | null;
}

export interface HopObstacleConfig {
  obstacles: ManualObstacle[];
  exclusionZones: ExclusionZone[];
  pointTreeOverrides: Record<number, number>;
  pointBuildingOverrides: Record<number, number>;
}

export interface AnsProjectFile {
  format: 'ANSLINKS_PROJECT';
  version: string;
  saved_at: string;
  project_name: string;
  state: {
    topologyMode: TopologyMode;
    siteA: SiteConfig;
    siteB: SiteConfig;
    sites: SiteConfig[];
    nodes?: PtpSiteNode[];
    hops?: PtpHopEdge[];
    activeHopIndex: number;
    pmpAp: SiteConfig;
    pmpCpes: PmpCpeNode[];
    activeCpeId: string;
    freqGhz: number;
    factorK: number;
    samples: number;
    smoothing: boolean;
    selectedRadioAId: number | null;
    selectedRadioBId: number | null;
    selectedAntennaAId: number | null;
    selectedAntennaBId: number | null;
    hopEquipmentByIndex?: Record<number, HopEquipmentConfig>;
    hopObstaclesByIndex?: Record<number, HopObstacleConfig>;
    hopProfilesByIndex?: Record<number, ProfileResponse | null>;
    hopBudgetsByIndex?: Record<number, RFBudgetResponse | null>;
    equipmentSnapshots?: {
      radioA?: EquipmentIdentitySnapshot | null;
      radioB?: EquipmentIdentitySnapshot | null;
      antennaA?: EquipmentIdentitySnapshot | null;
      antennaB?: EquipmentIdentitySnapshot | null;
    };
    symmetricEquipment: boolean;
    txPowerDbm: number;
    channelMhz: number;
    requiredCapacityMbps: number;
    additionalLossesDb: number;
    rxSensitivityDbm: number;
    minFadeMarginDb: number;
    obstacles: ManualObstacle[];
    exclusionZones: ExclusionZone[];
    pointTreeOverrides: Record<number, number>;
    pointBuildingOverrides: Record<number, number>;
    eeProject: string;
    profile?: ProfileResponse | null;
    budget?: RFBudgetResponse | null;
    chainProfile?: ChainProfileResponse | null;
    chainBudget?: ChainRFBudgetResponse | null;
    pmpResults?: PmpBudgetResponse | null;
  };
}
