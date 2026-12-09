import { create } from 'zustand';
import { AuthUser } from '../types';
import {
  AUTH_TOKEN_STORAGE_KEY,
  fetchCoreSsoSession,
  logoutCoreSsoSession,
  setCoreAccountPassword,
} from '../services/api';
import { buildPortalLoginRedirectUrl } from '../config/suiteConfig';
import { useLinkStore } from './useLinkStore';
import {
  resolveLegacyEmailScope,
  resolveWorkspaceUserScope,
} from './persistence/workspaceStorageAdapter';
import { reattachDetachedProfile } from '../utils/workspaceTabSync';

interface AuthState {
  user: AuthUser | null;
  permissions: string[];
  hasPermission: (permission: string) => boolean;
  isAuthenticated: boolean;
  initializing: boolean;
  submitting: boolean;
  authError: string | null;

  // Control del modal de actualización de contraseña en Suite ANS
  isPasswordModalOpen: boolean;
  mandatoryPasswordSetup: boolean;

  initializeAuth: () => Promise<void>;
  reconcileSsoSession: () => Promise<void>;
  savePassword: (
    password: string,
    confirmPassword: string,
    currentPassword?: string
  ) => Promise<void>;
  openChangePasswordModal: () => void;
  closePasswordModal: () => void;
  clearAuthError: () => void;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  permissions: [],
  hasPermission: (permission: string) => get().permissions.includes(permission),
  isAuthenticated: false,
  initializing: true,
  submitting: false,
  authError: null,

  isPasswordModalOpen: false,
  mandatoryPasswordSetup: false,

  initializeAuth: async () => {
    set({ initializing: true, authError: null });
    localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);

    try {
      const session = await fetchCoreSsoSession();
      const userScope = resolveWorkspaceUserScope(session.user);
      if (!userScope) {
        throw new Error('Identidad SSO inválida sin identificador de usuario.');
      }
      const legacyScope = resolveLegacyEmailScope(session.user);
      await useLinkStore.getState().activateWorkspaceForUser(userScope, legacyScope);
      set({
        user: session.user,
        permissions: session.permissions,
        isAuthenticated: true,
        initializing: false,
        authError: null,
        isPasswordModalOpen: false,
        mandatoryPasswordSetup: false,
      });
    } catch {
      useLinkStore.getState().deactivateWorkspaceSession();
      set({
        user: null,
        permissions: [],
        isAuthenticated: false,
        initializing: false,
        authError: null,
        isPasswordModalOpen: false,
        mandatoryPasswordSetup: false,
      });
    }
  },

  // Detecta en vivo si el usuario cambió de cuenta o cerró sesión en otra pestaña del Portal SSO.
  reconcileSsoSession: async () => {
    if (get().initializing) return;

    try {
      const session = await fetchCoreSsoSession();
      const nextScope = resolveWorkspaceUserScope(session.user);
      if (!nextScope) {
        throw new Error('Identidad SSO inválida.');
      }

      const currentScope = resolveWorkspaceUserScope(get().user);
      if (currentScope !== nextScope) {
        reattachDetachedProfile();
        const legacyScope = resolveLegacyEmailScope(session.user);
        await useLinkStore.getState().activateWorkspaceForUser(nextScope, legacyScope);
      }

      set({
        user: session.user,
        permissions: session.permissions,
        isAuthenticated: true,
        authError: null,
      });
    } catch {
      reattachDetachedProfile();
      useLinkStore.getState().deactivateWorkspaceSession();
      set({
        user: null,
        permissions: [],
        isAuthenticated: false,
        authError: null,
        isPasswordModalOpen: false,
        mandatoryPasswordSetup: false,
      });
    }
  },

  savePassword: async (password, confirmPassword, currentPassword) => {
    set({ submitting: true });
    try {
      const session = await setCoreAccountPassword({
        password,
        confirm_password: confirmPassword,
        current_password: currentPassword,
      });
      set({
        user: session.user,
        permissions: session.permissions,
        submitting: false,
        isPasswordModalOpen: false,
        mandatoryPasswordSetup: false,
      });
    } catch (err: any) {
      set({ submitting: false });
      const msg = err?.message || 'No fue posible guardar la contraseña.';
      throw new Error(msg);
    }
  },

  openChangePasswordModal: () => {
    set({
      isPasswordModalOpen: true,
      mandatoryPasswordSetup: false,
    });
  },

  closePasswordModal: () => {
    set({ isPasswordModalOpen: false, mandatoryPasswordSetup: false });
  },

  clearAuthError: () => set({ authError: null }),

  logout: async () => {
    try {
      await logoutCoreSsoSession();
    } catch {
      // Continuar limpieza local y redirección aunque falle la red
    } finally {
      localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
      reattachDetachedProfile();
      useLinkStore.getState().deactivateWorkspaceSession();
      set({
        user: null,
        permissions: [],
        isAuthenticated: false,
        authError: null,
        isPasswordModalOpen: false,
        mandatoryPasswordSetup: false,
      });
      if (typeof window !== 'undefined') {
        window.location.replace(buildPortalLoginRedirectUrl());
      }
    }
  },
}));
