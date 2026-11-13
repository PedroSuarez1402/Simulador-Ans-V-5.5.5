import { useLinkStore } from '../store/useLinkStore';
import { LinkStoreState } from '../store/types/linkStoreTypes';

export type DetachedWorkspaceMode = 'profile' | 'map';

const CHANNEL_NAME = 'anslinks_workspace_sync';
const STORAGE_SYNC_KEY = 'anslinks_workspace_sync_msg';
const DEFAULT_SYNC_TIMEOUT_MS = 450;
const MAX_SEEN_IDS = 60;

// Claves críticas del estado sincronizadas entre pestañas sin disparar recálculos HTTP redundantes.
const SYNCED_STATE_KEYS = [
  'topologyMode',
  'profile',
  'budget',
  'siteA',
  'siteB',
  'sites',
  'activeHopIndex',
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
  type: 'REQUEST_SYNC' | 'STATE_SYNC';
  payload?: SyncedStatePayload;
}

export interface InitWorkspaceTabSyncOptions {
  isDetached: boolean;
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

/**
 * Abre una ventana emergente limpia (`popup=yes`, sin pestañas ni barra de marcadores)
 * ocupando el área útil completa de la pantalla y sin bloquear otras aplicaciones en primer plano.
 */
export function openDetachedWorkspace(mode: DetachedWorkspaceMode): void {
  if (typeof window === 'undefined') return;
  const targetUrl = `${window.location.origin}/?detached=${mode}`;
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
  popup?.focus();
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
    if (!parsed || typeof parsed.id !== 'string' || typeof parsed.senderId !== 'string') {
      return null;
    }
    if (parsed.type !== 'REQUEST_SYNC' && parsed.type !== 'STATE_SYNC') {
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
  if (typeof window === 'undefined') {
    return () => undefined;
  }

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
      channel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      channel = null;
    }
  }

  const postSyncMessage = (type: WorkspaceSyncMessage['type'], payload?: SyncedStatePayload) => {
    const message: WorkspaceSyncMessage = {
      id: createUniqueId(),
      senderId: TAB_ID,
      type,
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
      window.localStorage.setItem(STORAGE_SYNC_KEY, JSON.stringify(message));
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
    if (!msg || msg.senderId === TAB_ID || !markMessageSeen(msg.id)) {
      return;
    }

    if (msg.type === 'REQUEST_SYNC') {
      if (!options.isDetached) {
        postSyncMessage('STATE_SYNC', extractSyncedPayload(useLinkStore.getState()));
      }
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
    if (event.key !== STORAGE_SYNC_KEY || !event.newValue) return;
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

  if (options.isDetached) {
    initialSyncTimer = window.setTimeout(() => {
      initialSyncTimer = null;
      if (!hasReceivedInitialSync) {
        options.onInitialSyncTimeout?.();
      }
    }, options.timeoutMs ?? DEFAULT_SYNC_TIMEOUT_MS);

    postSyncMessage('REQUEST_SYNC');
  }

  return () => {
    clearPendingTimeout();
    unsubscribeStore();
    window.removeEventListener('storage', onStorageEvent);
    if (channel) {
      channel.removeEventListener('message', onChannelMessage);
      channel.close();
    }
  };
}
