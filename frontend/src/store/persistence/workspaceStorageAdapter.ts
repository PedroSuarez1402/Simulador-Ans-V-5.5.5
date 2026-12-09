import { StateStorage } from 'zustand/middleware';

export interface WorkspaceUserIdentity {
  id?: string | number | null;
  email?: string | null;
}

let activeUserScope: string | null = null;
let writesPaused = false;

function getBackingStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return (globalThis as { localStorage?: Storage }).localStorage ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Resuelve un identificador canónico estable y aislado por usuario para claves locales.
 */
export function resolveWorkspaceUserScope(
  user: WorkspaceUserIdentity | null | undefined
): string | null {
  if (!user || typeof user !== 'object') return null;

  const normalizedEmail = typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
  if (normalizedEmail) {
    return normalizedEmail;
  }

  if (user.id !== undefined && user.id !== null) {
    const normalizedId = String(user.id).trim();
    if (normalizedId) {
      return `id:${normalizedId}`;
    }
  }

  return null;
}

/**
 * Construye una clave aislada (`base::usuario`) para evitar colisiones entre cuentas.
 */
export function buildScopedWorkspaceKey(baseName: string, userScope: string): string {
  return `${baseName}::${userScope}`;
}

export function getActiveWorkspaceUserScope(): string | null {
  return activeUserScope;
}

export function setActiveWorkspaceUserScope(userScope: string | null): void {
  activeUserScope = userScope && userScope.trim() ? userScope.trim().toLowerCase() : null;
}

export function pauseWorkspaceWrites(paused: boolean): void {
  writesPaused = paused;
}

/**
 * Adaptador Zustand persistido en `localStorage` estrictamente aislado por usuario autenticado.
 * - Sin sesión activa (`activeUserScope === null`), nunca lee ni escribe ni borra.
 * - Durante transición de cuentas (`writesPaused === true`), nunca sobrescribe borradores en disco.
 * - Nunca lee la clave global legada para impedir filtraciones de borradores previos.
 */
export const workspaceStorageAdapter: StateStorage = {
  getItem: (name: string): string | null => {
    if (!activeUserScope) return null;
    const storage = getBackingStorage();
    if (!storage) return null;
    try {
      return storage.getItem(buildScopedWorkspaceKey(name, activeUserScope));
    } catch {
      return null;
    }
  },
  setItem: (name: string, value: string): void => {
    if (!activeUserScope || writesPaused) return;
    const storage = getBackingStorage();
    if (!storage) return;
    try {
      storage.setItem(buildScopedWorkspaceKey(name, activeUserScope), value);
    } catch {
      // Ignorar silenciosamente errores de cuota o modo privado
    }
  },
  removeItem: (name: string): void => {
    if (!activeUserScope || writesPaused) return;
    const storage = getBackingStorage();
    if (!storage) return;
    try {
      storage.removeItem(buildScopedWorkspaceKey(name, activeUserScope));
    } catch {
      // Ignorar silenciosamente restricciones de storage
    }
  },
};
