import React, { Suspense, lazy, useEffect, useState } from 'react';
import { focusDetachedProfile, getDetachedWorkspaceMode, initWorkspaceTabSync, reattachDetachedProfile, useDetachedProfileState,
} from './utils/workspaceTabSync';
import { AlertCircle, CheckCircle2, CornerDownLeft, ExternalLink } from 'lucide-react';
import { Button } from './components/ui';
import { useLinkStore, hasValidCpeCoords } from './store/useLinkStore';
import { useAuthStore } from './store/useAuthStore';
import { resolveWorkspaceUserScope } from './store/persistence/workspaceStorageAdapter';
import { AppNavbar } from './components/AppNavbar';
import { ModuleAccessDeniedScreen } from './components/ModuleAccessDeniedScreen';
import { LinkHeader } from './features/sites';
import { SiteMap } from './features/map';
import { ProfileChart } from './features/profile';
import { EquipmentPanel } from './features/equipment';
import { ObstacleEditor } from './features/obstacles';
import { AppViewMode, useCloudProjects, useProjectIO } from './features/project';
import { buildPortalLoginRedirectUrl, RADIO_PERMISSIONS } from './config/suiteConfig';
import { areAllHopsValid, hasValidSiteCoords } from './types';
import ansLogo from './assets/ans-logo.png';

const DetachedWorkspace = lazy(() =>
  import('./components/DetachedWorkspace').then((m) => ({ default: m.DetachedWorkspace }))
);
const CatalogManager = lazy(() =>
  import('./features/catalog').then((m) => ({ default: m.CatalogManager }))
);
const ReportModal = lazy(() =>
  import('./features/report').then((m) => ({ default: m.ReportModal }))
);
const KmzImportModal = lazy(() =>
  import('./components/KmzImportModal').then((m) => ({ default: m.KmzImportModal }))
);
const SetPasswordModal = lazy(() =>
  import('./components/SetPasswordModal').then((m) => ({ default: m.SetPasswordModal }))
);
const MyProjectsModal = lazy(() =>
  import('./features/project/components/MyProjectsModal').then((m) => ({
    default: m.MyProjectsModal,
  }))
);
const SaveProjectModal = lazy(() =>
  import('./features/project/components/SaveProjectModal').then((m) => ({
    default: m.SaveProjectModal,
  }))
);
const VersionConflictModal = lazy(() =>
  import('./features/project/components/VersionConflictModal').then((m) => ({
    default: m.VersionConflictModal,
  }))
);
const UnsavedChangesModal = lazy(() =>
  import('./features/project/components/UnsavedChangesModal').then((m) => ({
    default: m.UnsavedChangesModal,
  }))
);

// Componente raíz que coordina autenticación SSO, permisos RBAC, vistas de simulación y modales globales
export const App: React.FC = () => {
  const {
    user,
    hasPermission,
    isAuthenticated,
    initializing,
    isPasswordModalOpen,
    initializeAuth,
    reconcileSsoSession,
    logout,
  } = useAuthStore();
  const { initCatalog } = useLinkStore();
  const canAccessModule = hasPermission(RADIO_PERMISSIONS.MODULE_ACCESS);
  const userScope = resolveWorkspaceUserScope(user);

  const [viewMode, setViewMode] = useState<AppViewMode>('split');
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const isProfileDetached = useDetachedProfileState();

  const {
    canExportLink,
    downloadingKmz,
    importingKmz,
    kmzModalOpen,
    setKmzModalOpen,
    kmzPlacemarks,
    kmzFilename,
    projectBanner,
    showBanner,
    projectFileInputRef,
    kmzFileInputRef,
    handleSaveProjectAnsp,
    handleOpenProjectFile,
    handleImportKmzChange,
    handleQuickExportKmz,
  } = useProjectIO(viewMode, setViewMode);

  const cloud = useCloudProjects(showBanner, () => {
    if (viewMode === 'catalog') setViewMode('split');
  });

  // Inicializa la sesión SSO contra ans-core, escucha 401 y detecta cambios de cuenta al volver a la pestaña
  useEffect(() => {
    void initializeAuth();
    let lastReconcileAt = 0;

    const handleUnauthorized = () => {
      void logout();
    };
    const handleForegroundSwitch = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastReconcileAt < 1500) return;
      lastReconcileAt = now;
      void reconcileSsoSession();
    };

    window.addEventListener('anslinks:unauthorized', handleUnauthorized);
    window.addEventListener('focus', handleForegroundSwitch);
    document.addEventListener('visibilitychange', handleForegroundSwitch);
    return () => {
      window.removeEventListener('anslinks:unauthorized', handleUnauthorized);
      window.removeEventListener('focus', handleForegroundSwitch);
      document.removeEventListener('visibilitychange', handleForegroundSwitch);
    };
  }, [initializeAuth, reconcileSsoSession, logout]);

  // Sin doble login: si no hay sesión SSO activa, redirige limpiamente al Portal Login
  useEffect(() => {
    if (!initializing && (!isAuthenticated || !user)) {
      window.location.replace(buildPortalLoginRedirectUrl(window.location.href));
    }
  }, [initializing, isAuthenticated, user]);

  // Carga el catálogo RF, sincroniza pestañas por usuario y recalcula la topología si posee radio.module.access
  useEffect(() => {
    if (!isAuthenticated || !canAccessModule || !userScope) return;

    const triggerInitialRecalculate = async () => {
      await initCatalog();
      const st = useLinkStore.getState();
      st.syncCleanDraftBaseline();
      if (st.topologyMode === 'PMP') {
        if (hasValidSiteCoords(st.pmpAp) && st.pmpCpes.some((c) => hasValidCpeCoords(c))) {
          st.recalculatePmp();
        }
      } else {
        if (hasValidSiteCoords(st.siteA) && hasValidSiteCoords(st.siteB)) {
          st.recalculateProfile();
        }
        if (st.hops.length > 1 && areAllHopsValid(st.nodes, st.hops)) {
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
      userScope,
      onInitialSyncTimeout: () => {
        void triggerInitialRecalculate();
      },
    });

    return cleanupSync;
  }, [isAuthenticated, canAccessModule, userScope, initCatalog]);

  if (initializing || !isAuthenticated || !user) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center gap-3 font-sans">
        <div className="w-13 h-13 rounded-2xl bg-white p-2 flex items-center justify-center shadow-xl border border-white/80 animate-pulse">
          <img src={ansLogo} alt="ANS Comunicaciones" className="w-full h-full object-contain" />
        </div>
        <div className="text-sm font-bold tracking-wide text-white">ANSLINKS v2.0 · Suite ANS</div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="w-3.5 h-3.5 border-2 border-sky-500 border-t-transparent rounded-full animate-spin" />
          <span>
            {initializing
              ? 'Verificando sesión corporativa Suite ANS...'
              : 'Redirigiendo al Portal de acceso único Suite ANS...'}
          </span>
        </div>
      </div>
    );
  }

  if (!canAccessModule) {
    return (
      <ModuleAccessDeniedScreen
        user={user}
        onLogout={() => {
          void logout();
        }}
      />
    );
  }

  const detachedMode = getDetachedWorkspaceMode();
  if (detachedMode) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-slate-950" />}>
        <DetachedWorkspace mode={detachedMode} />
      </Suspense>
    );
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
        projectName={cloud.cloudProject.nombre}
        hasCloudUuid={Boolean(cloud.cloudProject.uuid)}
        statusKind={cloud.statusKind}
        statusLabel={cloud.statusLabel}
        savingCloud={cloud.savingCloud}
        onQuickSaveCloud={() => {
          void cloud.handleQuickSave();
        }}
        onSaveAsCopyCloud={cloud.openSaveAsDialog}
        onOpenMyProjects={cloud.openMyProjectsModal}
        onNewProject={cloud.handleRequestNewProject}
        onOpenReportModal={() => setIsReportModalOpen(true)}
        onSaveProjectAnsp={handleSaveProjectAnsp}
        onTriggerOpenProject={() =>
          cloud.runWithUnsavedGuard(
            'Importar archivo .ansp',
            'Tienes cambios sin guardar en el diseño actual. Si importas un archivo .ansp, reemplazarás tu borrador local.',
            () => projectFileInputRef.current?.click()
          )
        }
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

      <main className="flex-1 max-w-[1920px] w-full mx-auto px-3 py-2.5 flex flex-col gap-3">
        {viewMode === 'catalog' ? (
          <Suspense
            fallback={
              <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                Cargando gestor de catálogo RF...
              </div>
            }
          >
            <CatalogManager />
          </Suspense>
        ) : (
          <>
            <section>
              {isProfileDetached ? (
                <div className="flex flex-col gap-3">
                  <div className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-sky-900/70 rounded-xl px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                      <span>
                        <strong>Perfil Topográfico</strong> abierto en ventana independiente (mapa ampliado).
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="xs"
                        leftIcon={<ExternalLink className="w-3.5 h-3.5" />}
                        onClick={focusDetachedProfile}
                      >
                        Traer ventana al frente
                      </Button>
                      <Button
                        variant="primary"
                        size="xs"
                        leftIcon={<CornerDownLeft className="w-3.5 h-3.5" />}
                        onClick={reattachDetachedProfile}
                      >
                        Regresar gráfico aquí
                      </Button>
                    </div>
                  </div>
                  <div className="w-full">
                    <SiteMap />
                  </div>
                </div>
              ) : (
                <>
                  {viewMode === 'split' && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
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
                </>
              )}
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <EquipmentPanel />
              <ObstacleEditor />
            </section>
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 px-4 py-2 text-[11px] text-slate-600 dark:text-slate-400 flex items-center justify-between">
        <span className="font-semibold text-slate-700 dark:text-slate-400 tracking-wider">
          ANSLINKS
        </span>
        <span className="text-[11px] text-slate-500 dark:text-slate-500 font-mono">
          Formato de Proyecto Nativo: .ansp | Interoperabilidad GIS: KMZ / KML
        </span>
      </footer>

      {kmzModalOpen && (
        <Suspense fallback={null}>
          <KmzImportModal
            isOpen={kmzModalOpen}
            onClose={() => setKmzModalOpen(false)}
            placemarks={kmzPlacemarks}
            filename={kmzFilename}
          />
        </Suspense>
      )}

      {isReportModalOpen && (
        <Suspense fallback={null}>
          <ReportModal isOpen={isReportModalOpen} onClose={() => setIsReportModalOpen(false)} />
        </Suspense>
      )}

      {isPasswordModalOpen && (
        <Suspense fallback={null}>
          <SetPasswordModal />
        </Suspense>
      )}

      {cloud.isMyProjectsOpen && (
        <Suspense fallback={null}>
          <MyProjectsModal
            isOpen={cloud.isMyProjectsOpen}
            onClose={cloud.closeMyProjectsModal}
            projects={cloud.projects}
            loading={cloud.loadingList}
            error={cloud.listError}
            searchQuery={cloud.searchQuery}
            onSearchChange={cloud.setSearchQuery}
            topologyFilter={cloud.topologyFilter}
            onTopologyFilterChange={cloud.setTopologyFilter}
            activeProjectUuid={cloud.cloudProject.uuid}
            busyUuid={cloud.busyUuid}
            onRefresh={cloud.refreshProjectsList}
            onCreateNew={cloud.handleRequestNewProject}
            onOpenProject={cloud.handleRequestOpenCloudProject}
            onDuplicateProject={(proj) => {
              void cloud.handleDuplicateCloudProject(proj);
            }}
            onRenameProject={cloud.handleRenameCloudProject}
            onDeleteProject={(proj) => {
              void cloud.handleDeleteCloudProject(proj);
            }}
          />
        </Suspense>
      )}

      {cloud.saveDialog.isOpen && (
        <Suspense fallback={null}>
          <SaveProjectModal
            isOpen={cloud.saveDialog.isOpen}
            title={cloud.saveDialog.title}
            submitLabel={cloud.saveDialog.submitLabel}
            initialName={cloud.saveDialog.initialName}
            initialDescription={cloud.saveDialog.initialDescription}
            submitting={cloud.saveDialog.submitting}
            error={cloud.saveDialog.error}
            onClose={cloud.closeSaveDialog}
            onSubmit={(nombre, descripcion) => {
              void cloud.handleSubmitSaveDialog(nombre, descripcion);
            }}
          />
        </Suspense>
      )}

      {cloud.conflictState.isOpen && (
        <Suspense fallback={null}>
          <VersionConflictModal
            isOpen={cloud.conflictState.isOpen}
            projectName={cloud.conflictState.nombre}
            info={cloud.conflictState.info}
            resolving={cloud.conflictState.resolving}
            onClose={cloud.closeConflictModal}
            onSaveAsNew={cloud.handleConflictSaveAsNew}
            onReloadCloud={() => {
              void cloud.handleConflictReloadCloud();
            }}
          />
        </Suspense>
      )}

      {cloud.unsavedConfirm.isOpen && (
        <Suspense fallback={null}>
          <UnsavedChangesModal
            isOpen={cloud.unsavedConfirm.isOpen}
            actionLabel={cloud.unsavedConfirm.actionLabel}
            message={cloud.unsavedConfirm.message}
            saving={cloud.savingCloud}
            onCancel={cloud.closeUnsavedConfirm}
            onSaveAndContinue={() => {
              void cloud.handleSaveBeforeProceeding();
            }}
            onDiscardAndContinue={cloud.confirmDiscardAndProceed}
          />
        </Suspense>
      )}
    </div>
  );
};
