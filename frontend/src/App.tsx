import React, { useEffect, useState } from 'react';
import { useLinkStore } from './store/useLinkStore';
import { LinkHeader } from './components/LinkHeader';
import { SiteMap } from './components/SiteMap';
import { ProfileChart } from './components/ProfileChart';
import { EquipmentPanel } from './components/EquipmentPanel';
import { ObstacleEditor } from './components/ObstacleEditor';
import {
  Layers,
  Activity,
  SplitSquareVertical,
  ExternalLink,
  Database,
  Radio,
  CheckCircle,
  AlertCircle,
} from 'lucide-react';
import { seedCatalog } from './services/api';

export const App: React.FC = () => {
  const { initCatalog, recalculateProfile, loadingCatalog } = useLinkStore();

  // Modo de visualización superior: 'split' | 'profile' | 'map'
  const [viewMode, setViewMode] = useState<'split' | 'profile' | 'map'>('split');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    initCatalog();
    recalculateProfile();
  }, [initCatalog, recalculateProfile]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-sky-500 selection:text-white">
      {/* Toast flotante */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-[9999] bg-sky-900/90 text-white border border-sky-600 px-3.5 py-2 rounded-lg shadow-2xl backdrop-blur-md text-xs font-medium flex items-center gap-2">
          <CheckCircle className="w-4 h-4 text-sky-300" />
          <span>{toast}</span>
        </div>
      )}

      {/* HEADER PRINCIPAL */}
      <header className="bg-slate-900 border-b border-slate-800 px-4 md:px-6 py-2.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-sky-600 to-blue-700 flex items-center justify-center shadow-md">
            <Radio className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-white tracking-wide">ANSLINKS</h1>
              <span className="text-[10px] uppercase font-bold tracking-wider bg-sky-500/10 text-sky-400 border border-sky-500/30 px-1.5 py-0.2 rounded font-mono">
                v2.0 SPA
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:block">
              Simulador de Radioenlaces de Microondas Punto a Punto
            </p>
          </div>
        </div>

        {/* Acciones de Cabecera */}
        <div className="flex items-center gap-2">
          {/* Selector de modo de vista */}
          <div className="hidden sm:flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-xs">
            <button
              onClick={() => setViewMode('split')}
              className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                viewMode === 'split'
                  ? 'bg-sky-600 text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Vista Dividida
            </button>
            <button
              onClick={() => setViewMode('profile')}
              className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                viewMode === 'profile'
                  ? 'bg-sky-600 text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Solo Perfil
            </button>
            <button
              onClick={() => setViewMode('map')}
              className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                viewMode === 'map'
                  ? 'bg-sky-600 text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Solo Mapa
            </button>
          </div>

          <button
            onClick={async () => {
              try {
                await seedCatalog();
                await initCatalog();
                showToast('Catálogo sincronizado.');
              } catch {
                showToast('Error sincronizando catálogo.');
              }
            }}
            disabled={loadingCatalog}
            className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 active:bg-slate-600 text-slate-200 border border-slate-700 rounded-lg text-xs font-medium cursor-pointer transition-colors"
          >
            <Database className="w-3 h-3 text-sky-400" />
            <span className="hidden md:inline">Sincronizar BD</span>
          </button>

          <a
            href="http://127.0.0.1:8000/docs"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 px-2.5 py-1.5 bg-sky-950/70 hover:bg-sky-900 text-sky-300 border border-sky-800 rounded-lg text-xs font-medium transition-colors"
          >
            <span>Swagger API</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </header>

      {/* COMPONENTE 1: PANEL DE COORDENADAS Y ENLACE (LinkHeader) */}
      <LinkHeader />

      {/* CONTENIDO CENTRAL */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-5 flex flex-col gap-5">
        {/* COMPONENTES 2 Y 3: MAPA 2D (SiteMap) Y PERFIL TOPOGRÁFICO (ProfileChart) */}
        <section>
          {viewMode === 'split' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5">
                <SiteMap />
              </div>
              <div className="lg:col-span-7">
                <ProfileChart />
              </div>
            </div>
          )}

          {viewMode === 'profile' && (
            <div className="w-full">
              <ProfileChart />
            </div>
          )}

          {viewMode === 'map' && (
            <div className="w-full">
              <SiteMap />
            </div>
          )}
        </section>

        {/* COMPONENTES 4 Y 5: SELECTORES DE EQUIPOS (EquipmentPanel) Y EDITOR DE VEGETACIÓN (ObstacleEditor) */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <EquipmentPanel />
          <ObstacleEditor />
        </section>
      </main>

      {/* PIE DE PÁGINA */}
      <footer className="border-t border-slate-900 bg-slate-950 px-6 py-3 text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-400">ANSLINKS v2.0</span>
          <span>&bull;</span>
          <span>FastAPI + React 18 + Zustand + Leaflet + Plotly</span>
        </div>
        <div className="text-[11px] text-slate-600">
          Cálculos de Despeje según ITU-R P.530 &bull; DEM Copernicus 30m &bull; Canopia ETH 10m
        </div>
      </footer>
    </div>
  );
};
