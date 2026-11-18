import React, { useEffect, useMemo } from 'react';
import { ProfileChart } from '../features/profile';
import { SiteMap } from '../features/map';
import { useLinkStore } from '../store/useLinkStore';
import { getHopEndpoints } from '../store/helpers/linkStoreHelpers';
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
  const nodes = useLinkStore((s) => s.nodes);
  const hops = useLinkStore((s) => s.hops);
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

    if (hops.length > 1) {
      const { fromNode, toNode, fromLetter, toLetter } = getHopEndpoints(
        nodes,
        hops,
        activeHopIndex
      );
      const originName = fromNode.name?.trim() || `Sitio ${fromLetter}`;
      const destName = toNode.name?.trim() || `Sitio ${toLetter}`;
      return `Salto ${activeHopIndex + 1}/${hops.length}: ${originName} ➔ ${destName}`;
    }

    const nameA = siteA.name?.trim() || 'Sitio A';
    const nameB = siteB.name?.trim() || 'Sitio B';
    return `${nameA} ➔ ${nameB}`;
  }, [topologyMode, siteA.name, siteB.name, nodes, hops, activeHopIndex, pmpAp.name, pmpCpes, activeCpeId]);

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
