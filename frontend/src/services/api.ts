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

export async function createRadio(data: Omit<Radio, 'id'>): Promise<Radio> {
  const res = await api.post<Radio>('/radios/', data);
  return res.data;
}

export async function updateRadio(id: number, data: Partial<Radio>): Promise<Radio> {
  const res = await api.put<Radio>(`/radios/${id}`, data);
  return res.data;
}

export async function deleteRadio(id: number): Promise<any> {
  const res = await api.delete(`/radios/${id}`);
  return res.data;
}

export async function fetchAntennas(): Promise<Antenna[]> {
  const res = await api.get<Antenna[]>('/antennas/');
  return res.data;
}

export async function createAntenna(data: Omit<Antenna, 'id'>): Promise<Antenna> {
  const res = await api.post<Antenna>('/antennas/', data);
  return res.data;
}

export async function updateAntenna(id: number, data: Partial<Antenna>): Promise<Antenna> {
  const res = await api.put<Antenna>(`/antennas/${id}`, data);
  return res.data;
}

export async function deleteAntenna(id: number): Promise<any> {
  const res = await api.delete(`/antennas/${id}`);
  return res.data;
}

export async function parseDatasheetPdf(
  file: File,
  kind: 'radios' | 'antennas',
  autoSave: boolean = false
): Promise<{
  status: string;
  kind: string;
  filename: string;
  items: any[];
  saved_count: number;
  updated_count: number;
  text_preview: string;
}> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await api.post(`/catalog/parse-pdf?kind=${kind}&auto_save=${autoSave}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

export async function importBulkCatalog(
  file: File,
  kind: 'radios' | 'antennas'
): Promise<{
  status: string;
  kind: string;
  filename: string;
  total_procesados: number;
  agregados: number;
  actualizados: number;
}> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await api.post(`/catalog/import-bulk/${kind}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

export function getCatalogTemplateUrl(kind: 'radios' | 'antennas', fmt: 'xlsx' | 'csv' = 'xlsx'): string {
  return `/api/v1/catalog/template/${kind}?fmt=${fmt}`;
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
  sobreescrituras_puntuales?: Record<number, number>;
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
  ancho_canal_mhz?: number;
  factor_k?: number;
  k_geo?: number;
  radio_id?: number | null;
  sensibilidad_rx_map?: Record<string, any> | null;
  throughput_radio_gbps?: number | null;
}): Promise<RFBudgetResponse> {
  const res = await api.post<RFBudgetResponse>('/rf/budget', params);
  return res.data;
}

export async function seedCatalog(): Promise<any> {
  const res = await api.post('/catalog/seed');
  return res.data;
}
