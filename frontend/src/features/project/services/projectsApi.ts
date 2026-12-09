import { api } from '../../../services/api';
import {
  CloudProjectCreateRequest,
  CloudProjectDetail,
  CloudProjectDuplicateRequest,
  CloudProjectPatchRequest,
  CloudProjectReplaceRequest,
  CloudProjectSummary,
  CloudTopologyMode,
  VersionConflictInfo,
} from '../types/cloudProjectTypes';

export interface ListCloudProjectsParams {
  search?: string;
  topology_mode?: CloudTopologyMode;
  sort_by?: 'updated_at' | 'created_at' | 'nombre';
  sort_order?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}

/**
 * Consulta ligera de cabeceras de proyectos propios (sin `design_payload`).
 */
export async function listCloudProjects(
  params?: ListCloudProjectsParams
): Promise<CloudProjectSummary[]> {
  const cleanParams: Record<string, string | number> = {};
  if (params?.search && params.search.trim()) {
    cleanParams.search = params.search.trim();
  }
  if (params?.topology_mode) {
    cleanParams.topology_mode = params.topology_mode;
  }
  if (params?.sort_by) cleanParams.sort_by = params.sort_by;
  if (params?.sort_order) cleanParams.sort_order = params.sort_order;
  if (typeof params?.limit === 'number') cleanParams.limit = params.limit;
  if (typeof params?.offset === 'number') cleanParams.offset = params.offset;

  const res = await api.get<CloudProjectSummary[]>('/projects/', { params: cleanParams });
  return res.data;
}

export async function getCloudProject(projectUuid: string): Promise<CloudProjectDetail> {
  const res = await api.get<CloudProjectDetail>(`/projects/${encodeURIComponent(projectUuid)}`);
  return res.data;
}

export async function createCloudProject(
  payload: CloudProjectCreateRequest
): Promise<CloudProjectDetail> {
  const res = await api.post<CloudProjectDetail>('/projects/', payload);
  return res.data;
}

export async function replaceCloudProject(
  projectUuid: string,
  payload: CloudProjectReplaceRequest
): Promise<CloudProjectDetail> {
  const res = await api.put<CloudProjectDetail>(
    `/projects/${encodeURIComponent(projectUuid)}`,
    payload
  );
  return res.data;
}

export async function patchCloudProject(
  projectUuid: string,
  payload: CloudProjectPatchRequest
): Promise<CloudProjectDetail> {
  const res = await api.patch<CloudProjectDetail>(
    `/projects/${encodeURIComponent(projectUuid)}`,
    payload
  );
  return res.data;
}

export async function duplicateCloudProject(
  projectUuid: string,
  payload?: CloudProjectDuplicateRequest
): Promise<CloudProjectDetail> {
  const body = payload && payload.nombre ? { nombre: payload.nombre } : undefined;
  const res = await api.post<CloudProjectDetail>(
    `/projects/${encodeURIComponent(projectUuid)}/duplicate`,
    body
  );
  return res.data;
}

export async function deleteCloudProject(projectUuid: string): Promise<void> {
  await api.delete(`/projects/${encodeURIComponent(projectUuid)}`);
}

/**
 * Detecta un conflicto de concurrencia optimista (HTTP 409 VERSION_CONFLICT).
 */
export function extractVersionConflict(error: unknown): VersionConflictInfo | null {
  const err = error as { response?: { status?: number; data?: { detail?: unknown } } };
  if (err?.response?.status !== 409) return null;
  const detail = err.response?.data?.detail;
  if (!detail || typeof detail !== 'object') return null;

  const d = detail as Record<string, unknown>;
  if (d.code !== 'VERSION_CONFLICT') return null;

  const currentVersion = Number(d.current_version);
  const expectedVersion = Number(d.expected_version);
  return {
    code: 'VERSION_CONFLICT',
    message:
      typeof d.message === 'string' && d.message.trim()
        ? d.message
        : 'Existe una versión más reciente de este proyecto en la nube.',
    currentVersion: Number.isFinite(currentVersion) ? currentVersion : 1,
    expectedVersion: Number.isFinite(expectedVersion) ? expectedVersion : 1,
  };
}

/**
 * Extrae mensajes legibles desde errores HTTP 400/404/409/422 de FastAPI/Pydantic.
 */
export function extractProjectApiError(error: unknown, fallback: string): string {
  const err = error as {
    response?: { data?: { detail?: unknown } };
    message?: string;
  };
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    const msg = (detail as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const messages = detail
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const msg = (item as { msg?: unknown }).msg;
          return typeof msg === 'string' ? msg : '';
        }
        return '';
      })
      .filter(Boolean);
    if (messages.length > 0) return messages.join(' · ');
  }
  if (typeof err?.message === 'string' && err.message.trim()) {
    return err.message;
  }
  return fallback;
}
