import { create } from 'zustand';
import { AuthUser } from '../types';
import {
  AUTH_TOKEN_STORAGE_KEY,
  fetchAuthConfig,
  fetchCurrentUser,
  loginWithPassword,
  setAccountPassword,
} from '../services/api';

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  isAuthenticated: boolean;
  initializing: boolean;
  submitting: boolean;
  authError: string | null;
  googleEnabled: boolean;
  allowedDomains: string[];

  // Control del modal de creación/actualización de contraseña
  isPasswordModalOpen: boolean;
  mandatoryPasswordSetup: boolean;

  initializeAuth: () => Promise<void>;
  login: (email: string, password: string) => Promise<boolean>;
  savePassword: (
    password: string,
    confirmPassword: string,
    currentPassword?: string
  ) => Promise<void>;
  openChangePasswordModal: () => void;
  closePasswordModal: () => void;
  clearAuthError: () => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: localStorage.getItem(AUTH_TOKEN_STORAGE_KEY),
  user: null,
  isAuthenticated: false,
  initializing: true,
  submitting: false,
  authError: null,
  googleEnabled: false,
  allowedDomains: ['anscomunicaciones.com.co', 'ansenergia.com.co'],

  isPasswordModalOpen: false,
  mandatoryPasswordSetup: false,

  initializeAuth: async () => {
    set({ initializing: true });

    let incomingError: string | null = null;
    let urlModified = false;

    // 1. Revisar si Google OAuth redirigió un mensaje de error en query (?auth_error=...)
    const searchParams = new URLSearchParams(window.location.search);
    const errParam = searchParams.get('auth_error');
    if (errParam) {
      incomingError = errParam;
      urlModified = true;
    }

    // 2. Revisar si Google OAuth entregó un JWT en el fragmento hash (#auth_token=...)
    let activeToken = localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    if (window.location.hash && window.location.hash.includes('auth_token=')) {
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const hashToken = hashParams.get('auth_token');
      if (hashToken) {
        activeToken = hashToken;
        localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, hashToken);
        urlModified = true;
      }
    }

    if (urlModified) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    // 3. Consultar configuración pública de dominios corporativos y estado de Google OAuth
    try {
      const cfg = await fetchAuthConfig();
      set({
        googleEnabled: cfg.google_enabled,
        allowedDomains:
          cfg.allowed_domains && cfg.allowed_domains.length > 0
            ? cfg.allowed_domains
            : ['anscomunicaciones.com.co', 'ansenergia.com.co'],
      });
    } catch {
      // Continuar con valores por defecto si el backend tarda en responder
    }

    // 4. Validar sesión si existe token almacenado
    if (activeToken) {
      try {
        const currentUser = await fetchCurrentUser();
        const needsPassword = !currentUser.has_password;
        set({
          token: activeToken,
          user: currentUser,
          isAuthenticated: true,
          initializing: false,
          authError: null,
          isPasswordModalOpen: needsPassword,
          mandatoryPasswordSetup: needsPassword,
        });
        return;
      } catch {
        localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
        activeToken = null;
      }
    }

    set({
      token: null,
      user: null,
      isAuthenticated: false,
      initializing: false,
      authError: incomingError,
      isPasswordModalOpen: false,
      mandatoryPasswordSetup: false,
    });
  },

  login: async (email, password) => {
    set({ submitting: true, authError: null });
    try {
      const res = await loginWithPassword(email, password);
      localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, res.access_token);
      const needsPassword = res.requires_password_setup || !res.user.has_password;
      set({
        token: res.access_token,
        user: res.user,
        isAuthenticated: true,
        submitting: false,
        authError: null,
        isPasswordModalOpen: needsPassword,
        mandatoryPasswordSetup: needsPassword,
      });
      return true;
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        'No fue posible iniciar sesión. Verifica tu correo corporativo y contraseña.';
      set({ submitting: false, authError: msg });
      return false;
    }
  },

  savePassword: async (password, confirmPassword, currentPassword) => {
    set({ submitting: true });
    try {
      const res = await setAccountPassword({
        password,
        confirm_password: confirmPassword,
        current_password: currentPassword,
      });
      localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, res.access_token);
      set({
        token: res.access_token,
        user: res.user,
        submitting: false,
        isPasswordModalOpen: false,
        mandatoryPasswordSetup: false,
      });
    } catch (err: any) {
      set({ submitting: false });
      const msg =
        err?.response?.data?.detail || 'No fue posible guardar la contraseña.';
      throw new Error(msg);
    }
  },

  openChangePasswordModal: () => {
    const currentUser = get().user;
    set({
      isPasswordModalOpen: true,
      mandatoryPasswordSetup: currentUser ? !currentUser.has_password : false,
    });
  },

  closePasswordModal: () => {
    // Si es la primera vez y aún no tiene contraseña, mantenemos la solicitud o permitimos posponer si lo desea
    set({ isPasswordModalOpen: false, mandatoryPasswordSetup: false });
  },

  clearAuthError: () => set({ authError: null }),

  logout: () => {
    localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    set({
      token: null,
      user: null,
      isAuthenticated: false,
      authError: null,
      isPasswordModalOpen: false,
      mandatoryPasswordSetup: false,
    });
  },
}));
