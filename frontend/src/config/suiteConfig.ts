/**
 * Configuración central de rutas Suite ANS y permisos RBAC del módulo Radio Enlaces.
 */
export const RADIO_PERMISSIONS = {
  MODULE_ACCESS: 'radio.module.access',
  CATALOG_MANAGE: 'radio.catalog.manage',
  REPORTS_EXPORT: 'radio.reports.export',
} as const;

export type RadioPermission =
  (typeof RADIO_PERMISSIONS)[keyof typeof RADIO_PERMISSIONS];

export function getRadioApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim();
  return (configured || '/api/v1').replace(/\/+$/, '');
}

export function getCoreApiUrl(): string {
  const configured = (import.meta.env.VITE_CORE_API_URL || '').trim();
  return (configured || 'http://localhost:4100/api/core').replace(/\/+$/, '');
}

export function getSuitePortalUrl(): string {
  const configured = (import.meta.env.VITE_SUITE_PORTAL_URL || '').trim();
  return (configured || 'http://localhost:3100').replace(/\/+$/, '');
}

export function buildPortalLoginRedirectUrl(currentHref?: string): string {
  const portalUrl = getSuitePortalUrl();
  if (!currentHref) {
    return `${portalUrl}/login`;
  }
  return `${portalUrl}/login?redirect=${encodeURIComponent(currentHref)}`;
}
