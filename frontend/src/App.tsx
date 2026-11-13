import React, { useEffect, useState } from 'react';
import { DetachedWorkspace } from './components/DetachedWorkspace';
import { getDetachedWorkspaceMode, initWorkspaceTabSync } from './utils/workspaceTabSync';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { hasValidCpeCoords, useLinkStore } from './store/useLinkStore';
import { useAuthStore } from './store/useAuthStore';
import { AppNavbar } from './components/AppNavbar';
import { LinkHeader } from './features/sites';
import { SiteMap } from './features/map';
import { ProfileChart } from './features/profile';
import { EquipmentPanel } from './features/equipment';
import { ObstacleEditor } from './features/obstacles';
import { CatalogManager } from './features/catalog';
import { ReportModal } from './features/report';
import { KmzImportModal } from './components/KmzImportModal';
import { LoginPage } from './components/LoginPage';
import { SetPasswordModal } from './components/SetPasswordModal';
import { AppViewMode, useProjectIO } from './features/project/hooks/useProjectIO';
import { areAllSitesValid, hasValidSiteCoords } from './types';
import ansLogo from './assets/ans-logo.png';

// Componente raíz que coordina autenticación, vistas de simulación y modales globales
export const App: React.FC = () => {
  const { user, isAuthenticated, initializing, initializeAuth, logout } = useAuthStore();
  const { initCatalog } = useLinkStore();

  const [viewMode, setViewMode] = useState<AppViewMode>('split');
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);

  const {
    canExportLink,
    downloadingKmz,
    importingKmz,
    kmzModalOpen,
    setKmzModalOpen,
    kmzPlacemarks,
    kmzFilename,
    projectBanner,
    projectFileInputRef,
    kmzFileInputRef,
    handleSaveProjectAnsp,
    handleOpenProjectFile,
    handleImportKmzChange,
    handleQuickExportKmz,
  } = useProjectIO(viewMode, setViewMode);

  // Inicializa la sesión JWT/Google OAuth y escucha expiraciones 401
  useEffect(() => {
    initializeAuth();
    const handleUnauthorized = () => logout();
    window.addEventListener('anslinks:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('anslinks:unauthorized', handleUnauthorized);
  }, [initializeAuth, logout]);

  // Carga el catálogo RF, sincroniza pestañas y recalcula la topología al iniciar sesión
  useEffect(() => {
    if (!isAuthenticated) return;

    const triggerInitialRecalculate = async () => {
      await initCatalog();
      const st = useLinkStore.getState();
      if (st.topologyMode === 'PMP') {
        if (hasValidSiteCoords(st.pmpAp) && st.pmpCpes.some((c) => hasValidCpeCoords(c))) {
          st.recalculatePmp();
        }
      } else {
        if (hasValidSiteCoords(st.siteA) && hasValidSiteCoords(st.siteB)) {
          st.recalculateProfile();
        }
        if (st.sites.length > 2 && areAllSitesValid(st.sites)) {
          st.recalculateChain();
        }
      }
    };

    const detachedMode = getDetachedWorkspaceMode();
    if (!detachedMode) {
      void triggerInitialRecalculate();
    }

    const cleanupSync = initWorkspaceTabSync({
      isDetached: Boolean(detachedMode),
      onInitialSyncTimeout: () => {
        void triggerInitialRecalculate();
      },
    });

    return cleanupSync;
  }, [isAuthenticated, initCatalog]);

  if (initializing) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center gap-3 font-sans">
        <div className="w-13 h-13 rounded-2xl bg-white p-2 flex items-center justify-center shadow-xl border border-white/80 animate-pulse">
          <img src={ansLogo} alt="ANS Comunicaciones" className="w-full h-full object-contain" />
        </div>
        <div className="text-sm font-bold tracking-wide text-white">ANSLINKS v2.0</div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="w-3.5 h-3.5 border-2 border-sky-500 border-t-transparent rounded-full animate-spin" />
          <span>Verificando sesión corporativa...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <LoginPage />;
  }

  const detachedMode = getDetachedWorkspaceMode();
  if (detachedMode) {
    return <DetachedWorkspace mode={detachedMode} />;
  }

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors duration-150 selection:bg-blue-600 selection:text-white">
      <input
        ref={projectFileInputRef}
        type="file"
        accept=".ansp,application/json"
        onChange={handleOpenProjectFile}
        className="hidden"
      />
      <input
        ref={kmzFileInputRef}
        type="file"
        accept=".kmz,.kml"
        onChange={handleImportKmzChange}
        className="hidden"
      />

      <AppNavbar
        viewMode={viewMode}
        setViewMode={setViewMode}
        canExportLink={canExportLink}
        downloadingKmz={downloadingKmz}
        importingKmz={importingKmz}
        onOpenReportModal={() => setIsReportModalOpen(true)}
        onSaveProjectAnsp={handleSaveProjectAnsp}
        onTriggerOpenProject={() => projectFileInputRef.current?.click()}
        onTriggerImportKmz={() => kmzFileInputRef.current?.click()}
        onQuickExportKmz={handleQuickExportKmz}
      />

      {projectBanner && (
        <div
          className={`px-4 py-2 text-xs font-medium border-b flex items-center justify-center gap-2 ${
            projectBanner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200'
          }`}
        >
          {projectBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{projectBanner.text}</span>
        </div>
      )}

      {viewMode !== 'catalog' && <LinkHeader />}

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-5 flex flex-col gap-5">
        {viewMode === 'catalog' ? (
          <CatalogManager />
        ) : (
          <>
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

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <EquipmentPanel />
              <ObstacleEditor />
            </section>
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 px-6 py-3 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between">
        <span className="font-semibold text-slate-700 dark:text-slate-400 tracking-wider">
          ANSLINKS
        </span>
        <span className="text-[11px] text-slate-500 dark:text-slate-500 font-mono">
          Formato de Proyecto Nativo: .ansp | Interoperabilidad GIS: KMZ / KML
        </span>
      </footer>

      <KmzImportModal
        isOpen={kmzModalOpen}
        onClose={() => setKmzModalOpen(false)}
        placemarks={kmzPlacemarks}
        filename={kmzFilename}
      />

      <ReportModal isOpen={isReportModalOpen} onClose={() => setIsReportModalOpen(false)} />

      <SetPasswordModal />
    </div>
  );
};
