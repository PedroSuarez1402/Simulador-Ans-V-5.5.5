import axios from 'axios';
import { Antenna, AuthConfig, AuthTokenResponse, AuthUser, BOMItem, ChainHopReportConfig, ChainProfileResponse, ChainRFBudgetResponse, HopRFBudgetInput, KmzPlacemark, PmpApInput, PmpBudgetResponse, PmpCpeInput, ProfilePoint, ProfileResponse, Radio, TerrainExtensionPoint, TerrainExtensionResponse, RFBudgetResponse, ValidatedSiteConfig,
} from '../types';
import { getCoreApiUrl, getRadioApiBaseUrl } from '../config/suiteConfig';

export const AUTH_TOKEN_STORAGE_KEY = 'anslinks_auth_token_v2';

export function isAbortError(error: unknown): boolean {
  if (axios.isCancel(error)) return true;
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { name?: string; code?: string };
  return (
    errObj.name === 'AbortError' ||
    errObj.name === 'CanceledError' ||
    errObj.code === 'ERR_CANCELED'
  );
}

const api = axios.create({
  baseURL: getRadioApiBaseUrl(),
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 45000,
});

export { api };

// Adjuntar opcionalmente el token residual si existe (la cookie HttpOnly ans_access_token viaja vía withCredentials)
api.interceptors.request.use((config) => {
  const token = localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Detectar expiración o revocación de sesión (HTTP 401)
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const reqUrl: string = error?.config?.url || '';
    if (
      error?.response?.status === 401 &&
      !reqUrl.includes('/auth/login') &&
      !reqUrl.includes('/auth/config')
    ) {
      window.dispatchEvent(new CustomEvent('anslinks:unauthorized'));
    }
    return Promise.reject(error);
  }
);

// =============================================================================
// SERVICIOS DE SESIÓN SSO CENTRAL (ans-core)
// =============================================================================

interface CoreMePayload {
  user?: {
    id?: string;
    email?: string;
    fullName?: string;
    avatarUrl?: string | null;
    status?: boolean;
    hasPassword?: boolean;
    updatedAt?: string;
    role?: {
      id?: number;
      name?: string;
      description?: string | null;
      status?: boolean;
    };
  };
  permissions?: unknown;
  authMethod?: string;
  error?: string;
  message?: string;
  detail?: string;
}

export interface CoreSsoSession {
  user: AuthUser;
  permissions: string[];
  authMethod: string;
}

function mapCoreMeResponse(data: CoreMePayload): CoreSsoSession {
  if (!data.user || !data.user.email) {
    throw new Error(data.error || data.message || data.detail || 'Sesión SSO inválida o expirada.');
  }

  const authMethod = data.authMethod === 'google' ? 'google' : 'password';
  const userStatus = data.user.status !== false;
  const permissions =
    userStatus && Array.isArray(data.permissions)
      ? data.permissions.filter((item): item is string => typeof item === 'string')
      : [];

  return {
    user: {
      id: data.user.id || data.user.email,
      email: data.user.email,
      nombre: data.user.fullName || data.user.email.split('@')[0],
      foto_url: data.user.avatarUrl ?? null,
      cargo: data.user.role?.description || data.user.role?.name || null,
      has_password: Boolean(data.user.hasPassword),
      auth_method: authMethod,
      ultimo_acceso: data.user.updatedAt || null,
    },
    permissions,
    authMethod,
  };
}

export async function fetchCoreSsoSession(): Promise<CoreSsoSession> {
  const res = await fetch(`${getCoreApiUrl()}/auth/me`, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });

  const data = (await res.json().catch(() => ({}))) as CoreMePayload;
  if (!res.ok) {
    throw new Error(data.error || data.message || data.detail || 'Sesión SSO no autenticada.');
  }
  return mapCoreMeResponse(data);
}

export async function logoutCoreSsoSession(): Promise<void> {
  await fetch(`${getCoreApiUrl()}/auth/logout`, {
    method: 'POST',
    credentials: 'include',
  });
}

export async function setCoreAccountPassword(params: {
  password: string;
  confirm_password: string;
  current_password?: string;
}): Promise<CoreSsoSession> {
  const res = await fetch(`${getCoreApiUrl()}/auth/set-password`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      newPassword: params.password,
      confirmPassword: params.confirm_password,
      currentPassword: params.current_password,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as CoreMePayload;
  if (!res.ok) {
    throw new Error(data.error || data.message || data.detail || 'No fue posible guardar la contraseña.');
  }
  return mapCoreMeResponse(data);
}

// =============================================================================
// SERVICIOS DE AUTENTICACIÓN HÍBRIDA CORPORATIVA (GOOGLE OIDC + CONTRASEÑA)
// =============================================================================

export async function fetchAuthConfig(): Promise<AuthConfig> {
  const res = await api.get<AuthConfig>('/auth/config');
  return res.data;
}

export function getGoogleLoginRedirectUrl(): string {
  const origin = encodeURIComponent(window.location.origin);
  return `/api/v1/auth/google/login?origin=${origin}`;
}

export async function loginWithPassword(
  email: string,
  password: string
): Promise<AuthTokenResponse> {
  const res = await api.post<AuthTokenResponse>('/auth/login', {
    email,
    password,
  });
  return res.data;
}

export async function fetchCurrentUser(): Promise<AuthUser> {
  const res = await api.get<AuthUser>('/auth/me');
  return res.data;
}

export async function setAccountPassword(params: {
  password: string;
  confirm_password: string;
  current_password?: string;
}): Promise<AuthTokenResponse> {
  const res = await api.post<AuthTokenResponse>('/auth/set-password', params);
  return res.data;
}

// =============================================================================
// SERVICIOS DE CATÁLOGO Y BIBLIOTECA RF
// =============================================================================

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

export function getCatalogTemplateUrl(
  kind: 'radios' | 'antennas',
  fmt: 'xlsx' | 'csv' = 'xlsx'
): string {
  return `/api/v1/catalog/template/${kind}?fmt=${fmt}`;
}

export async function downloadCatalogTemplate(
  kind: 'radios' | 'antennas',
  fmt: 'xlsx' | 'csv' = 'xlsx'
): Promise<Blob> {
  const res = await api.get(`/catalog/template/${kind}?fmt=${fmt}`, {
    responseType: 'blob',
  });
  return res.data;
}

// =============================================================================
// SERVICIOS DE SIMULACIÓN TOPOGRÁFICA, VEGETACIÓN Y PRESUPUESTO RF
// =============================================================================

export async function computeElevationProfile(
  params: {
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
  },
  signal?: AbortSignal
): Promise<ProfileResponse> {
  const res = await api.post<ProfileResponse>('/elevation/profile', params, { signal });
  return res.data;
}

export async function computeCanopyProfile(
  params: {
    puntos: ProfilePoint[];
    exclusiones?: Array<{ inicio_km: number; fin_km: number }>;
    sobreescrituras?: Array<{ inicio_km: number; fin_km: number; altura_m: number; activo: boolean }>;
    sobreescrituras_puntuales?: Record<number, number>;
    sobreescrituras_edificios_puntuales?: Record<number, number>;
    obstaculos_manuales?: Array<{
      distancia_km: number;
      altura_m: number;
      ancho_m: number;
      nombre: string;
      activo?: boolean;
    }>;
    ee_project?: string;
  },
  signal?: AbortSignal
): Promise<{
  puntos: ProfilePoint[];
  total_obstrucciones_los: number;
  total_intrusiones_fresnel: number;
  estado_general: string;
}> {
  const res = await api.post('/canopy/profile', params, {
    signal,
    timeout: 90000,
  });
  return res.data;
}

export async function computeRFBudget(
  params: {
    distancia_km: number;
    frecuencia_ghz: number;
    potencia_tx_dbm: number;
    ganancia_antena_a_dbi: number;
    ganancia_antena_b_dbi: number;
    perdidas_adicionales_db: number;
    perdida_cable_a_db?: number | null;
    perdida_cable_b_db?: number | null;
    perdida_exceso_db?: number;
    altitud_a_m?: number | null;
    altitud_b_m?: number | null;
    sensibilidad_rx_dbm: number;
    margen_disponibilidad_min_db?: number;
    ancho_canal_mhz?: number;
    factor_k?: number;
    k_geo?: number;
    radio_id?: number | null;
    sensibilidad_rx_map?: Record<string, any> | null;
    throughput_radio_gbps?: number | null;
    modo_mcs_manual?: string | null;
  },
  signal?: AbortSignal
): Promise<RFBudgetResponse> {
  const res = await api.post<RFBudgetResponse>('/rf/budget', params, { signal });
  return res.data;
}

export async function seedCatalog(): Promise<any> {
  const res = await api.post('/catalog/seed');
  return res.data;
}

export async function fetchDefaultBOM(params: {
  radio_a_id?: number | null;
  radio_b_id?: number | null;
  antenna_a_id?: number | null;
  antenna_b_id?: number | null;
  symmetric?: boolean;
  height_a_m?: number;
  height_b_m?: number;
}): Promise<BOMItem[]> {
  const res = await api.post<BOMItem[]>('/report/default-bom', params);
  return res.data;
}

export async function downloadInstallationReportPdf(params: {
  project_name: string;
  client_name: string;
  engineer_name: string;
  organization: string;
  phone: string;
  email: string;
  report_date?: string;
  site_a_name: string;
  lat_a: number;
  lon_a: number;
  height_a_m: number;
  site_b_name: string;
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
  bom_items?: BOMItem[];
  include_fresnel_focus_chart?: boolean;
  include_geographic_map?: boolean;
}): Promise<Blob> {
  const res = await api.post('/report/installation-pdf', params, {
    responseType: 'blob',
    timeout: 180000,
  });
  return res.data;
}

export async function downloadLinkKmz3D(params: {
  project_name: string;
  client_name: string;
  engineer_name: string;
  organization: string;
  phone: string;
  email: string;
  report_date?: string;
  site_a_name: string;
  lat_a: number;
  lon_a: number;
  height_a_m: number;
  site_b_name: string;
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
}): Promise<Blob> {
  const res = await api.post('/report/kmz', params, {
    responseType: 'blob',
    timeout: 180000,
  });
  return res.data;
}

// =============================================================================
// SERVICIOS PARA ENLACES ENCADENADOS MULTI-SALTO (A -> B -> C ...)
// =============================================================================

export async function computeChainProfile(
  params: {
    sites: ValidatedSiteConfig[];
    hops?: {
      hop_index: number;
      site_from: ValidatedSiteConfig;
      site_to: ValidatedSiteConfig;
      frecuencia_ghz?: number;
      factor_k?: number;
    }[];
    frecuencia_ghz: number;
    factor_k: number;
    samples_per_hop: number;
    provider?: string;
    suavizado?: boolean;
  },
  signal?: AbortSignal
): Promise<ChainProfileResponse> {
  const res = await api.post<ChainProfileResponse>('/elevation/chain-profile', params, { signal });
  return res.data;
}

export async function computeChainRFBudget(
  params: {
    hops: HopRFBudgetInput[];
  },
  signal?: AbortSignal
): Promise<ChainRFBudgetResponse> {
  const res = await api.post<ChainRFBudgetResponse>('/rf/chain-budget', params, { signal });
  return res.data;
}

export async function fetchChainBOM(params: {
  hops: ChainHopReportConfig[];
}): Promise<BOMItem[]> {
  const res = await api.post<BOMItem[]>('/report/chain-bom', params);
  return res.data;
}

export async function downloadChainInstallationReportPdf(params: {
  project_name: string;
  client_name: string;
  engineer_name: string;
  organization: string;
  phone: string;
  email: string;
  report_date?: string;
  hops: ChainHopReportConfig[];
  bom_items?: BOMItem[];
  include_fresnel_focus_chart?: boolean;
  include_geographic_map?: boolean;
}): Promise<Blob> {
  const res = await api.post('/report/chain-pdf', params, {
    responseType: 'blob',
    timeout: 180000,
  });
  return res.data;
}

export async function downloadChainKmz3D(params: {
  project_name: string;
  client_name: string;
  engineer_name: string;
  organization: string;
  phone: string;
  email: string;
  report_date?: string;
  hops: ChainHopReportConfig[];
}): Promise<Blob> {
  const res = await api.post('/report/chain-kmz', params, {
    responseType: 'blob',
    timeout: 180000,
  });
  return res.data;
}

// =============================================================================
// SERVICIOS DE INTEROPERABILIDAD KMZ Y TOPOLOGÍA MULTIPUNTO RADIAL (PMP)
// =============================================================================

export async function importKmzPlacemarks(file: File): Promise<KmzPlacemark[]> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await api.post<KmzPlacemark[]>('/import/kmz', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

export async function computePmpBudget(
  params: {
    ap: PmpApInput;
    cpes: PmpCpeInput[];
    samples_per_cpe?: number;
    provider?: string;
    suavizado?: boolean;
  },
  signal?: AbortSignal
): Promise<PmpBudgetResponse> {
  const res = await api.post<PmpBudgetResponse>('/rf/pmp-budget', params, { signal });
  return res.data;
}


export async function fetchTerrainExtension(
  params: {
    lat_base: number;
    lon_base: number;
    azimuth: number;
    start_dist_km: number;
    end_dist_km: number;
    distancia_total_enlace: number;
    direction: 'backward' | 'forward';
    k_factor?: number;
    samples?: number;
    provider?: string;
  },
  signal?: AbortSignal
): Promise<TerrainExtensionResponse> {
  const res = await api.get<TerrainExtensionResponse>('/geo/terrain-extension', {
    params,
    signal,
  });
  return res.data;
}
