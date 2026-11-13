import React, { useEffect, useMemo } from 'react';
import { ProfileChart } from '../features/profile';
import { SiteMap } from '../features/map';
import { useLinkStore } from '../store/useLinkStore';
import { DetachedWorkspaceMode } from '../utils/workspaceTabSync';

export interface DetachedWorkspaceProps {
  mode: DetachedWorkspaceMode;
}

/**
 * Vista independiente a pantalla completa (Multi-Monitor) para el Perfil Topográfico o el Mapa 2D.
 * Sincronizada en tiempo real con la pestaña principal sin recálculos HTTP duplicados.
 */
export const DetachedWorkspace: React.FC<DetachedWorkspaceProps> = ({ mode }) => {
  const topologyMode = useLinkStore((s) => s.topologyMode);
  const siteA = useLinkStore((s) => s.siteA);
  const siteB = useLinkStore((s) => s.siteB);
  const sites = useLinkStore((s) => s.sites);
  const activeHopIndex = useLinkStore((s) => s.activeHopIndex);
  const pmpAp = useLinkStore((s) => s.pmpAp);
  const pmpCpes = useLinkStore((s) => s.pmpCpes);
  const activeCpeId = useLinkStore((s) => s.activeCpeId);

  const activeLinkName = useMemo(() => {
    if (topologyMode === 'PMP') {
      const activeCpe = pmpCpes.find((cpe) => cpe.id === activeCpeId) ?? pmpCpes[0];
      const apName = pmpAp.name?.trim() || 'AP Base';
      const cpeName = activeCpe?.name?.trim() || 'Sector PMP';
      return `${apName} ➔ ${cpeName}`;
    }

    if (sites.length > 2) {
      const idx = Math.max(0, Math.min(activeHopIndex, sites.length - 2));
      const originName = sites[idx]?.name?.trim() || `Nodo ${idx + 1}`;
      const destName = sites[idx + 1]?.name?.trim() || `Nodo ${idx + 2}`;
      return `Salto ${idx + 1}/${sites.length - 1}: ${originName} ➔ ${destName}`;
    }

    const nameA = siteA.name?.trim() || 'Sitio A';
    const nameB = siteB.name?.trim() || 'Sitio B';
    return `${nameA} ➔ ${nameB}`;
  }, [topologyMode, siteA.name, siteB.name, sites, activeHopIndex, pmpAp.name, pmpCpes, activeCpeId]);

  const modeLabel = mode === 'profile' ? 'Perfil Topográfico' : 'Mapa 2D';

  useEffect(() => {
    document.title = `${modeLabel} · ${activeLinkName} | ANSLINKS`;
  }, [modeLabel, activeLinkName]);

  useEffect(() => {
    const applyStoredTheme = (rawTheme: string | null) => {
      if (rawTheme === 'dark') {
        document.documentElement.classList.add('dark');
      } else if (rawTheme === 'light') {
        document.documentElement.classList.remove('dark');
      }
    };

    try {
      applyStoredTheme(window.localStorage.getItem('anslink_theme'));
    } catch {
      // Ignora restricciones de acceso a localStorage.
    }

    const onStorage = (event: StorageEvent) => {
      if (event.key === 'anslink_theme') {
        applyStoredTheme(event.newValue);
      }
    };

    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  return (
    <div className="h-screen w-screen overflow-hidden bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 transition-colors duration-150">
      {mode === 'profile' ? <ProfileChart isDetached /> : <SiteMap isDetached />}
    </div>
  );
};
