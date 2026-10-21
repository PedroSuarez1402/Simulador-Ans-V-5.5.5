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

export interface SiteConfig {
  name: string;
  lat: number;
  lon: number;
  height_m: number;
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

export interface MCSModeResult {
  modo: string;
  modulacion: string;
  code_rate: number;
  umbral_rx_dbm: number;
  fade_margin_db: number;
  disponibilidad_pct: number;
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
  sensibilidad_rx_dbm: number;
  fade_margin_db: number;
  margen_requerido_99_99_db: number;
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
