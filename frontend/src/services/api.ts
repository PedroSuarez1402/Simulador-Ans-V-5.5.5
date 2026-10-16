import axios from 'axios';
import { Antenna, ProfilePoint, ProfileResponse, Radio, RFBudgetResponse } from '../types';

const api = axios.create({
  baseURL: '/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 45000,
});

export async function fetchRadios(): Promise<Radio[]> {
  const res = await api.get<Radio[]>('/radios/');
  return res.data;
}

export async function fetchAntennas(): Promise<Antenna[]> {
  const res = await api.get<Antenna[]>('/antennas/');
  return res.data;
}

export async function computeElevationProfile(params: {
  lat_a: number;
  lon_a: number;
  altura_a_m: number;
  lat_b: number;
  lon_b: number;
  altura_b_m: number;
  frecuencia_ghz: number;
  factor_k: number;
  samples: number;
  provider?: string;
  suavizado?: boolean;
}): Promise<ProfileResponse> {
  const res = await api.post<ProfileResponse>('/elevation/profile', params);
  return res.data;
}

export async function computeCanopyProfile(params: {
  puntos: ProfilePoint[];
  exclusiones?: Array<{ inicio_km: number; fin_km: number }>;
  sobreescrituras?: Array<{ inicio_km: number; fin_km: number; altura_m: number; activo: boolean }>;
  obstaculos_manuales?: Array<{ distancia_km: number; altura_m: number; ancho_m: number; nombre: string; activo?: boolean }>;
  ee_project?: string;
}): Promise<{
  puntos: ProfilePoint[];
  total_obstrucciones_los: number;
  total_intrusiones_fresnel: number;
  estado_general: string;
}> {
  const res = await api.post('/canopy/profile', params);
  return res.data;
}

export async function computeRFBudget(params: {
  distancia_km: number;
  frecuencia_ghz: number;
  potencia_tx_dbm: number;
  ganancia_antena_a_dbi: number;
  ganancia_antena_b_dbi: number;
  perdidas_adicionales_db: number;
  sensibilidad_rx_dbm: number;
  margen_disponibilidad_min_db?: number;
}): Promise<RFBudgetResponse> {
  const res = await api.post<RFBudgetResponse>('/rf/budget', params);
  return res.data;
}

export async function seedCatalog(): Promise<any> {
  const res = await api.post('/catalog/seed');
  return res.data;
}
