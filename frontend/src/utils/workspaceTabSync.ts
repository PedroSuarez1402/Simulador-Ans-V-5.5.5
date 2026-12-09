import { useSyncExternalStore } from 'react';
import { useLinkStore } from '../store/useLinkStore';
import { LinkStoreState } from '../store/types/linkStoreTypes';
import { getActiveWorkspaceUserScope } from '../store/persistence/workspaceStorageAdapter';

export type DetachedWorkspaceMode = 'profile' | 'map';

const CHANNEL_NAME = 'anslinks_workspace_sync';
const STORAGE_SYNC_KEY = 'anslinks_workspace_sync_msg';
const DEFAULT_SYNC_TIMEOUT_MS = 450;
const MAX_SEEN_IDS = 60;

const buildScopedChannelName = (userScope: string): string => `${CHANNEL_NAME}::${userScope}`;
const buildScopedStorageSyncKey = (userScope: string): string =>
  `${STORAGE_SYNC_KEY}::${userScope}`;

// Claves críticas del estado sincronizadas entre pestañas sin disparar recálculos HTTP redundantes.
const SYNCED_STATE_KEYS = [
  'topologyMode',
  'profile',
  'budget',
  'siteA',
  'siteB',
  'sites',
  'nodes',
  'hops',
  'activeHopIndex',
  'hopEquipmentByIndex',
  'hopObstaclesByIndex',
  'hopProfilesByIndex',
  'hopBudgetsByIndex',
  'selectedRadioAId',
  'selectedRadioBId',
  'selectedAntennaAId',
  'selectedAntennaBId',
  'symmetricEquipment',
  'txPowerDbm',
  'channelMhz',
  'additionalLossesDb',
  'minFadeMarginDb',
  'chainProfile',
  'chainBudget',
  'pmpAp',
  'pmpCpes',
  'activeCpeId',
  'pmpResults',
  'obstacles',
  'exclusionZones',
  'pointTreeOverrides',
  'pointBuildingOverrides',
  'selectedSampleIndex',
  'factorK',
  'freqGhz',
] as const satisfies readonly (keyof LinkStoreState)[];

type SyncedStateKey = (typeof SYNCED_STATE_KEYS)[number];
type SyncedStatePayload = Pick<LinkStoreState, SyncedStateKey>;

interface WorkspaceSyncMessage {
  id: string;
  senderId: string;
  userScope: string;
  type: 'REQUEST_SYNC' | 'STATE_SYNC' | 'DETACHED_OPENED' | 'DETACHED_CLOSED';
  mode?: DetachedWorkspaceMode;
  payload?: SyncedStatePayload;
}

export interface InitWorkspaceTabSyncOptions {
  isDetached: boolean;
  userScope: string;
  onInitialSyncTimeout?: () => void;
  timeoutMs?: number;
}

const createUniqueId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
};

const TAB_ID = createUniqueId();

/**
 * Lee el parámetro `?detached=profile|map` de la URL actual.
 */
export function getDetachedWorkspaceMode(): DetachedWorkspaceMode | null {
  if (typeof window === 'undefined') return null;
  const rawMode = new URLSearchParams(window.location.search).get('detached');
  if (rawMode === 'profile' || rawMode === 'map') {
    return rawMode;
  }
  return null;
}

interface ExtendedScreen extends Screen {
  availLeft?: number;
  availTop?: number;
}

let detachedProfileOpen = false;
let activePopupWindow: Window | null = null;
let popupMonitorTimer: number | null = null;
const detachedProfileListeners = new Set<() => void>();

const setDetachedProfileOpen = (nextOpen: boolean) => {
  if (detachedProfileOpen === nextOpen) return;
  detachedProfileOpen = nextOpen;
  detachedProfileListeners.forEach((listener) => listener());
};

const clearPopupMonitor = () => {
  if (popupMonitorTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(popupMonitorTimer);
    popupMonitorTimer = null;
  }
};

const subscribeDetachedProfile = (listener: () => void): (() => void) => {
  detachedProfileListeners.add(listener);
  return () => {
    detachedProfileListeners.delete(listener);
  };
};

const getDetachedProfileSnapshot = (): boolean => detachedProfileOpen;

/**
 * Hook reactivo para saber si el Perfil Topográfico está abierto en ventana independiente.
 */
export function useDetachedProfileState(): boolean {
  return useSyncExternalStore(
    subscribeDetachedProfile,
    getDetachedProfileSnapshot,
    () => false
  );
}

/**
 * Trae al frente la ventana emergente del perfil si sigue abierta.
 */
export function focusDetachedProfile(): void {
  if (activePopupWindow && !activePopupWindow.closed) {
    activePopupWindow.focus();
  }
}

const emitOneShotSyncSignal = (
  type: 'DETACHED_OPENED' | 'DETACHED_CLOSED',
  mode: DetachedWorkspaceMode
) => {
  if (typeof window === 'undefined') return;
  const userScope = getActiveWorkspaceUserScope();
  if (!userScope) return;
  const message: WorkspaceSyncMessage = {
    id: createUniqueId(),
    senderId: TAB_ID,
    userScope,
    type,
    mode,
  };
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(buildScopedChannelName(userScope));
      channel.postMessage(message);
      channel.close();
      return;
    } catch {
      // Respaldo vía storage si BroadcastChannel falla.
    }
  }
  try {
    window.localStorage.setItem(buildScopedStorageSyncKey(userScope), JSON.stringify(message));
  } catch {
    // Ignora restricciones de storage.
  }
};

/**
 * Cierra la ventana desacoplada y restaura el gráfico dentro del simulador principal.
 */
export function reattachDetachedProfile(): void {
  if (typeof window === 'undefined') return;
  if (getDetachedWorkspaceMode() === 'profile') {
    emitOneShotSyncSignal('DETACHED_CLOSED', 'profile');
    try {
      window.opener?.focus?.();
    } catch {
      // Ignora si no hay acceso a opener.
    }
    window.close();
    return;
  }

  clearPopupMonitor();
  if (activePopupWindow && !activePopupWindow.closed) {
    activePopupWindow.close();
  }
  activePopupWindow = null;
  setDetachedProfileOpen(false);
}

/**
 * Abre una ventana emergente limpia (`popup=yes`, sin pestañas ni barra de marcadores)
 * ocupando el área útil completa de la pantalla y sin bloquear otras aplicaciones en primer plano.
 */
export function openDetachedWorkspace(mode: DetachedWorkspaceMode): void {
  if (typeof window === 'undefined') return;
  const rawBase = import.meta.env.BASE_URL || '/';
  const leadingBase = rawBase.startsWith('/') ? rawBase : `/${rawBase}`;
  const basePath = leadingBase.endsWith('/') ? leadingBase : `${leadingBase}/`;
  const targetUrl = `${window.location.origin}${basePath}?detached=${mode}`;
  const screenRef = window.screen as ExtendedScreen | undefined;

  const availWidth = screenRef?.availWidth || 1280;
  const availHeight = screenRef?.availHeight || 800;
  const left = typeof screenRef?.availLeft === 'number' ? screenRef.availLeft : 0;
  const top = typeof screenRef?.availTop === 'number' ? screenRef.availTop : 0;

  const features = [
    'popup=yes',
    `width=${availWidth}`,
    `height=${availHeight}`,
    `left=${left}`,
    `top=${top}`,
    'menubar=no',
    'toolbar=no',
    'location=no',
    'status=no',
    'resizable=yes',
    'scrollbars=no',
  ].join(',');

  const popup = window.open(targetUrl, `anslinks_detached_${mode}`, features);
  if (!popup) return;

  popup.focus();

  if (mode === 'profile') {
    activePopupWindow = popup;
    setDetachedProfileOpen(true);
    clearPopupMonitor();
    popupMonitorTimer = window.setInterval(() => {
      if (!activePopupWindow || activePopupWindow.closed) {
        clearPopupMonitor();
        activePopupWindow = null;
        setDetachedProfileOpen(false);
      }
    }, 800);
  }
}

const extractSyncedPayload = (state: LinkStoreState): SyncedStatePayload => {
  const payload = {} as Record<SyncedStateKey, LinkStoreState[SyncedStateKey]>;
  for (const key of SYNCED_STATE_KEYS) {
    payload[key] = state[key];
  }
  return payload as SyncedStatePayload;
};

const hasSyncedKeyChanged = (prev: LinkStoreState, next: LinkStoreState): boolean =>
  SYNCED_STATE_KEYS.some((key) => !Object.is(prev[key], next[key]));

const parseStorageMessage = (rawValue: string | null): WorkspaceSyncMessage | null => {
  if (!rawValue) return null;
  try {
    const parsed = JSON.parse(rawValue) as Partial<WorkspaceSyncMessage>;
    if (
      !parsed ||
      typeof parsed.id !== 'string' ||
      typeof parsed.senderId !== 'string' ||
      typeof parsed.userScope !== 'string' ||
      !parsed.userScope
    ) {
      return null;
    }
    if (
      parsed.type !== 'REQUEST_SYNC' &&
      parsed.type !== 'STATE_SYNC' &&
      parsed.type !== 'DETACHED_OPENED' &&
      parsed.type !== 'DETACHED_CLOSED'
    ) {
      return null;
    }
    return parsed as WorkspaceSyncMessage;
  } catch {
    return null;
  }
};

/**
 * Inicializa la sincronización en tiempo real entre la pestaña principal y vistas desacopladas
 * usando BroadcastChannel y localStorage (`storage` event) como respaldo.
 */
export function initWorkspaceTabSync(options: InitWorkspaceTabSyncOptions): () => void {
  if (typeof window === 'undefined' || !options.userScope) {
    return () => undefined;
  }

  const scopedUser = options.userScope.trim().toLowerCase();
  const scopedChannelName = buildScopedChannelName(scopedUser);
  const scopedStorageKey = buildScopedStorageSyncKey(scopedUser);

  let isSyncingFromRemote = false;
  let hasReceivedInitialSync = false;
  let initialSyncTimer: number | null = null;
  const seenMessageIds = new Set<string>();

  const markMessageSeen = (id: string): boolean => {
    if (seenMessageIds.has(id)) return false;
    seenMessageIds.add(id);
    if (seenMessageIds.size > MAX_SEEN_IDS) {
      const oldest = seenMessageIds.values().next().value;
      if (oldest) seenMessageIds.delete(oldest);
    }
    return true;
  };

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(scopedChannelName);
    } catch {
      channel = null;
    }
  }

  const postSyncMessage = (
    type: WorkspaceSyncMessage['type'],
    payload?: SyncedStatePayload,
    mode?: DetachedWorkspaceMode
  ) => {
    const message: WorkspaceSyncMessage = {
      id: createUniqueId(),
      senderId: TAB_ID,
      userScope: scopedUser,
      type,
      mode,
      payload,
    };

    if (channel) {
      try {
        channel.postMessage(message);
        return;
      } catch {
        // Continúa hacia respaldo por localStorage si BroadcastChannel falla.
      }
    }

    try {
      window.localStorage.setItem(scopedStorageKey, JSON.stringify(message));
    } catch {
      // Ignora silenciosamente errores de cuota o acceso restringido a storage.
    }
  };

  const clearPendingTimeout = () => {
    if (initialSyncTimer !== null) {
      window.clearTimeout(initialSyncTimer);
      initialSyncTimer = null;
    }
  };

  const handleIncomingMessage = (msg: WorkspaceSyncMessage | null) => {
    if (
      !msg ||
      msg.senderId === TAB_ID ||
      msg.userScope !== scopedUser ||
      !markMessageSeen(msg.id)
    ) {
      return;
    }

    if (msg.type === 'REQUEST_SYNC') {
      if (!options.isDetached) {
        postSyncMessage('STATE_SYNC', extractSyncedPayload(useLinkStore.getState()));
      }
      return;
    }

    if (msg.type === 'DETACHED_OPENED' && msg.mode === 'profile' && !options.isDetached) {
      setDetachedProfileOpen(true);
      return;
    }

    if (msg.type === 'DETACHED_CLOSED' && msg.mode === 'profile' && !options.isDetached) {
      clearPopupMonitor();
      activePopupWindow = null;
      setDetachedProfileOpen(false);
      return;
    }

    if (msg.type === 'STATE_SYNC' && msg.payload) {
      hasReceivedInitialSync = true;
      clearPendingTimeout();

      isSyncingFromRemote = true;
      try {
        useLinkStore.setState(msg.payload);
      } finally {
        isSyncingFromRemote = false;
      }
    }
  };

  const onChannelMessage = (event: MessageEvent<WorkspaceSyncMessage>) => {
    handleIncomingMessage(event.data);
  };

  const onStorageEvent = (event: StorageEvent) => {
    if (event.key !== scopedStorageKey || !event.newValue) return;
    handleIncomingMessage(parseStorageMessage(event.newValue));
  };

  if (channel) {
    channel.addEventListener('message', onChannelMessage);
  }
  window.addEventListener('storage', onStorageEvent);

  const unsubscribeStore = useLinkStore.subscribe((state, prevState) => {
    if (isSyncingFromRemote) return;
    if (!hasSyncedKeyChanged(prevState, state)) return;
    postSyncMessage('STATE_SYNC', extractSyncedPayload(state));
  });

  const notifyDetachedClosed = () => {
    postSyncMessage('DETACHED_CLOSED', undefined, 'profile');
  };

  if (options.isDetached) {
    initialSyncTimer = window.setTimeout(() => {
      initialSyncTimer = null;
      if (!hasReceivedInitialSync) {
        options.onInitialSyncTimeout?.();
      }
    }, options.timeoutMs ?? DEFAULT_SYNC_TIMEOUT_MS);

    postSyncMessage('DETACHED_OPENED', undefined, 'profile');
    postSyncMessage('REQUEST_SYNC');
    window.addEventListener('pagehide', notifyDetachedClosed);
    window.addEventListener('beforeunload', notifyDetachedClosed);
  }

  return () => {
    clearPendingTimeout();
    clearPopupMonitor();
    if (options.isDetached) {
      window.removeEventListener('pagehide', notifyDetachedClosed);
      window.removeEventListener('beforeunload', notifyDetachedClosed);
      notifyDetachedClosed();
    }
    unsubscribeStore();
    window.removeEventListener('storage', onStorageEvent);
    if (channel) {
      channel.removeEventListener('message', onChannelMessage);
      channel.close();
    }
  };
}
