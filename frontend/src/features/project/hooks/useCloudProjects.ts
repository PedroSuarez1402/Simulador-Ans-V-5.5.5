import { useCallback, useEffect, useRef, useState } from 'react';
import { useLinkStore } from '../../../store/useLinkStore';
import {
  createCloudProject,
  deleteCloudProject,
  duplicateCloudProject,
  extractProjectApiError,
  extractVersionConflict,
  getCloudProject,
  listCloudProjects,
  patchCloudProject,
  replaceCloudProject,
} from '../services/projectsApi';
import {
  CloudProjectSummary,
  CloudTopologyFilter,
  VersionConflictInfo,
} from '../types/cloudProjectTypes';
import {
  buildDefaultProjectName,
  DEFAULT_PROJECT_SCHEMA_VERSION,
  extractPureDesignPayload,
} from '../utils/designSerializer';
import { useCloudProjectStatus } from './useCloudProjectStatus';

export interface SaveDialogState {
  isOpen: boolean;
  initialName: string;
  initialDescription: string;
  title: string;
  submitLabel: string;
  error: string | null;
  submitting: boolean;
}

export interface ConflictModalState {
  isOpen: boolean;
  uuid: string;
  nombre: string;
  descripcion: string;
  info: VersionConflictInfo | null;
  resolving: boolean;
}

export interface UnsavedConfirmState {
  isOpen: boolean;
  actionLabel: string;
  message: string;
}

type ShowBannerFn = (type: 'success' | 'error', text: string) => void;

/**
 * Controlador integral para proyectos en la nube (/api/v1/projects),
 * modal "Mis Proyectos", guardado optimista y resolución de conflictos 409.
 */
export function useCloudProjects(
  showBanner: ShowBannerFn,
  onEnsureDesignView?: () => void
) {
  const { cloudProject, hasUnsavedChanges, statusKind, statusLabel } = useCloudProjectStatus();

  const [isMyProjectsOpen, setIsMyProjectsOpen] = useState(false);
  const [projects, setProjects] = useState<CloudProjectSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [topologyFilter, setTopologyFilter] = useState<CloudTopologyFilter>('ALL');
  const [busyUuid, setBusyUuid] = useState<string | null>(null);
  const [savingCloud, setSavingCloud] = useState(false);

  const [saveDialog, setSaveDialog] = useState<SaveDialogState>({
    isOpen: false,
    initialName: '',
    initialDescription: '',
    title: 'Guardar Proyecto en la Nube',
    submitLabel: 'Guardar en la nube',
    error: null,
    submitting: false,
  });

  const [conflictState, setConflictState] = useState<ConflictModalState>({
    isOpen: false,
    uuid: '',
    nombre: '',
    descripcion: '',
    info: null,
    resolving: false,
  });

  const [unsavedConfirm, setUnsavedConfirm] = useState<UnsavedConfirmState>({
    isOpen: false,
    actionLabel: '',
    message: '',
  });

  const pendingGuardedActionRef = useRef<(() => void | Promise<void>) | null>(null);

  const fetchProjectsList = useCallback(
    async (searchText: string, filterMode: CloudTopologyFilter) => {
      setLoadingList(true);
      setListError(null);
      try {
        const rows = await listCloudProjects({
          search: searchText || undefined,
          topology_mode: filterMode === 'ALL' ? undefined : filterMode,
          sort_by: 'updated_at',
          sort_order: 'desc',
          limit: 100,
        });
        setProjects(rows);
      } catch (err) {
        setListError(
          extractProjectApiError(err, 'No fue posible consultar tus proyectos en la nube.')
        );
      } finally {
        setLoadingList(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!isMyProjectsOpen) return;
    const timer = window.setTimeout(() => {
      void fetchProjectsList(searchQuery, topologyFilter);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [isMyProjectsOpen, searchQuery, topologyFilter, fetchProjectsList]);

  const openMyProjectsModal = useCallback(() => {
    setIsMyProjectsOpen(true);
  }, []);

  const closeMyProjectsModal = useCallback(() => {
    setIsMyProjectsOpen(false);
  }, []);

  const runWithUnsavedGuard = useCallback(
    (actionLabel: string, message: string, action: () => void | Promise<void>) => {
      if (!hasUnsavedChanges) {
        void action();
        return;
      }
      pendingGuardedActionRef.current = action;
      setUnsavedConfirm({
        isOpen: true,
        actionLabel,
        message,
      });
    },
    [hasUnsavedChanges]
  );

  const closeUnsavedConfirm = useCallback(() => {
    pendingGuardedActionRef.current = null;
    setUnsavedConfirm({ isOpen: false, actionLabel: '', message: '' });
  }, []);

  const confirmDiscardAndProceed = useCallback(() => {
    const action = pendingGuardedActionRef.current;
    pendingGuardedActionRef.current = null;
    setUnsavedConfirm({ isOpen: false, actionLabel: '', message: '' });
    if (action) void action();
  }, []);

  const openSaveDialog = useCallback((mode: 'create' | 'copy', customName?: string) => {
    const st = useLinkStore.getState();
    const fallbackName = buildDefaultProjectName(st);
    const baseName = st.cloudProject.nombre?.trim() || fallbackName;
    const suggestedName =
      customName ?? (mode === 'copy' ? `${baseName} (Copia)`.slice(0, 150) : baseName);

    setSaveDialog({
      isOpen: true,
      initialName: suggestedName,
      initialDescription: st.cloudProject.descripcion || '',
      title: mode === 'copy' ? 'Guardar como Copia en la Nube' : 'Guardar Proyecto en la Nube',
      submitLabel: mode === 'copy' ? 'Crear copia en la nube' : 'Guardar en la nube',
      error: null,
      submitting: false,
    });
  }, []);

  const closeSaveDialog = useCallback(() => {
    setSaveDialog((prev) => ({ ...prev, isOpen: false, error: null, submitting: false }));
  }, []);

  const handleSubmitSaveDialog = useCallback(
    async (nombre: string, descripcion: string) => {
      const cleanName = nombre.trim();
      if (!cleanName) {
        setSaveDialog((prev) => ({ ...prev, error: 'El nombre del proyecto es obligatorio.' }));
        return;
      }

      setSaveDialog((prev) => ({ ...prev, submitting: true, error: null }));
      try {
        const st = useLinkStore.getState();
        const pureDesign = extractPureDesignPayload(st);
        const created = await createCloudProject({
          nombre: cleanName,
          descripcion: descripcion.trim() || null,
          schema_version: DEFAULT_PROJECT_SCHEMA_VERSION,
          design_payload: pureDesign,
        });
        st.markCloudProjectSaved(created, pureDesign);
        setSaveDialog((prev) => ({ ...prev, isOpen: false, submitting: false, error: null }));
        setConflictState((prev) => ({ ...prev, isOpen: false, info: null }));
        showBanner('success', `Proyecto "${created.nombre}" guardado en la nube (v${created.version}).`);
        if (isMyProjectsOpen) {
          void fetchProjectsList(searchQuery, topologyFilter);
        }
        const pending = pendingGuardedActionRef.current;
        if (pending) {
          pendingGuardedActionRef.current = null;
          setUnsavedConfirm({ isOpen: false, actionLabel: '', message: '' });
          void pending();
        }
      } catch (err) {
        setSaveDialog((prev) => ({
          ...prev,
          submitting: false,
          error: extractProjectApiError(err, 'No fue posible guardar el proyecto en la nube.'),
        }));
      }
    },
    [fetchProjectsList, isMyProjectsOpen, searchQuery, showBanner, topologyFilter]
  );

  const handleQuickSave = useCallback(async (): Promise<boolean> => {
    const st = useLinkStore.getState();
    const meta = st.cloudProject;
    if (!meta.uuid || meta.version === null) {
      openSaveDialog('create');
      return false;
    }

    setSavingCloud(true);
    try {
      const pureDesign = extractPureDesignPayload(st);
      const updated = await replaceCloudProject(meta.uuid, {
        nombre: meta.nombre || buildDefaultProjectName(st),
        descripcion: meta.descripcion || null,
        schema_version: DEFAULT_PROJECT_SCHEMA_VERSION,
        design_payload: pureDesign,
        expected_version: meta.version,
      });
      st.markCloudProjectSaved(updated, pureDesign);
      showBanner('success', `Cambios guardados en la nube ("${updated.nombre}" · v${updated.version}).`);
      if (isMyProjectsOpen) {
        void fetchProjectsList(searchQuery, topologyFilter);
      }
      return true;
    } catch (err) {
      const conflict = extractVersionConflict(err);
      if (conflict) {
        setConflictState({
          isOpen: true,
          uuid: meta.uuid,
          nombre: meta.nombre || buildDefaultProjectName(st),
          descripcion: meta.descripcion || '',
          info: conflict,
          resolving: false,
        });
        return false;
      }
      showBanner('error', extractProjectApiError(err, 'No se pudieron guardar los cambios en la nube.'));
      return false;
    } finally {
      setSavingCloud(false);
    }
  }, [fetchProjectsList, isMyProjectsOpen, openSaveDialog, searchQuery, showBanner, topologyFilter]);

  const handleSaveBeforeProceeding = useCallback(async () => {
    const st = useLinkStore.getState();
    if (!st.cloudProject.uuid || st.cloudProject.version === null) {
      setUnsavedConfirm((prev) => ({ ...prev, isOpen: false }));
      openSaveDialog('create');
      return;
    }
    const saved = await handleQuickSave();
    if (saved) {
      confirmDiscardAndProceed();
    } else {
      setUnsavedConfirm({ isOpen: false, actionLabel: '', message: '' });
    }
  }, [confirmDiscardAndProceed, handleQuickSave, openSaveDialog]);

  const handleRequestNewProject = useCallback(() => {
    runWithUnsavedGuard(
      'Crear nuevo proyecto',
      'Tienes cambios sin guardar en el diseño actual. Si creas un nuevo proyecto sin guardar, perderás los cambios locales recientes.',
      () => {
        useLinkStore.getState().startNewProject();
        onEnsureDesignView?.();
        showBanner('success', 'Lienzo limpio listo para un nuevo proyecto.');
      }
    );
  }, [onEnsureDesignView, runWithUnsavedGuard, showBanner]);

  const executeOpenCloudProject = useCallback(
    async (projectUuid: string) => {
      setBusyUuid(projectUuid);
      try {
        const detail = await getCloudProject(projectUuid);
        useLinkStore.getState().loadCloudProject(detail);
        setIsMyProjectsOpen(false);
        onEnsureDesignView?.();
        showBanner('success', `Proyecto "${detail.nombre}" cargado desde la nube (v${detail.version}).`);
      } catch (err) {
        showBanner('error', extractProjectApiError(err, 'No fue posible abrir el proyecto seleccionado.'));
      } finally {
        setBusyUuid(null);
      }
    },
    [onEnsureDesignView, showBanner]
  );

  const handleRequestOpenCloudProject = useCallback(
    (projectUuid: string) => {
      runWithUnsavedGuard(
        'Abrir proyecto de la nube',
        'Tienes cambios sin guardar en el diseño actual. Si abres otro proyecto ahora, reemplazarás tu borrador local.',
        () => executeOpenCloudProject(projectUuid)
      );
    },
    [executeOpenCloudProject, runWithUnsavedGuard]
  );

  const handleDuplicateCloudProject = useCallback(
    async (project: CloudProjectSummary) => {
      setBusyUuid(project.uuid);
      try {
        const duplicated = await duplicateCloudProject(project.uuid);
        setProjects((prev) => [duplicated, ...prev]);
        showBanner('success', `Proyecto duplicado como "${duplicated.nombre}".`);
      } catch (err) {
        showBanner('error', extractProjectApiError(err, 'No fue posible duplicar el proyecto.'));
      } finally {
        setBusyUuid(null);
      }
    },
    [showBanner]
  );

  const handleRenameCloudProject = useCallback(
    async (project: CloudProjectSummary, nextName: string, nextDescription: string) => {
      const cleanName = nextName.trim();
      if (!cleanName) {
        showBanner('error', 'El nombre del proyecto no puede estar vacío.');
        return false;
      }
      setBusyUuid(project.uuid);
      try {
        const updated = await patchCloudProject(project.uuid, {
          expected_version: project.version,
          nombre: cleanName,
          descripcion: nextDescription.trim() || null,
        });
        setProjects((prev) =>
          prev.map((item) => (item.uuid === updated.uuid ? updated : item))
        );
        const st = useLinkStore.getState();
        if (st.cloudProject.uuid === updated.uuid) {
          st.updateCloudProjectMetadata({
            nombre: updated.nombre,
            descripcion: updated.descripcion || '',
            version: updated.version,
            lastSavedAt: updated.updated_at,
          });
        }
        showBanner('success', `Proyecto renombrado a "${updated.nombre}".`);
        return true;
      } catch (err) {
        showBanner('error', extractProjectApiError(err, 'No fue posible actualizar el proyecto.'));
        return false;
      } finally {
        setBusyUuid(null);
      }
    },
    [showBanner]
  );

  const handleDeleteCloudProject = useCallback(
    async (project: CloudProjectSummary) => {
      setBusyUuid(project.uuid);
      try {
        await deleteCloudProject(project.uuid);
        setProjects((prev) => prev.filter((item) => item.uuid !== project.uuid));
        const st = useLinkStore.getState();
        if (st.cloudProject.uuid === project.uuid) {
          st.unlinkCloudProject();
        }
        showBanner('success', `Proyecto "${project.nombre}" eliminado de la nube.`);
      } catch (err) {
        showBanner('error', extractProjectApiError(err, 'No fue posible eliminar el proyecto.'));
      } finally {
        setBusyUuid(null);
      }
    },
    [showBanner]
  );

  const handleConflictSaveAsNew = useCallback(() => {
    const baseName = conflictState.nombre || 'Proyecto';
    setConflictState((prev) => ({ ...prev, isOpen: false }));
    openSaveDialog('copy', `${baseName} (Copia local)`.slice(0, 150));
  }, [conflictState.nombre, openSaveDialog]);

  const handleConflictReloadCloud = useCallback(async () => {
    if (!conflictState.uuid) return;
    setConflictState((prev) => ({ ...prev, resolving: true }));
    try {
      const latest = await getCloudProject(conflictState.uuid);
      useLinkStore.getState().loadCloudProject(latest);
      setConflictState({
        isOpen: false,
        uuid: '',
        nombre: '',
        descripcion: '',
        info: null,
        resolving: false,
      });
      showBanner('success', `Se cargó la versión más reciente de la nube (v${latest.version}).`);
    } catch (err) {
      setConflictState((prev) => ({ ...prev, resolving: false }));
      showBanner('error', extractProjectApiError(err, 'No fue posible recargar la versión de la nube.'));
    }
  }, [conflictState.uuid, showBanner]);

  const closeConflictModal = useCallback(() => {
    setConflictState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  return {
    cloudProject,
    hasUnsavedChanges,
    statusKind,
    statusLabel,
    savingCloud,
    isMyProjectsOpen,
    openMyProjectsModal,
    closeMyProjectsModal,
    projects,
    loadingList,
    listError,
    searchQuery,
    setSearchQuery,
    topologyFilter,
    setTopologyFilter,
    busyUuid,
    saveDialog,
    openSaveAsDialog: () => openSaveDialog('copy'),
    closeSaveDialog,
    handleSubmitSaveDialog,
    conflictState,
    closeConflictModal,
    handleConflictSaveAsNew,
    handleConflictReloadCloud,
    unsavedConfirm,
    closeUnsavedConfirm,
    confirmDiscardAndProceed,
    handleSaveBeforeProceeding,
    runWithUnsavedGuard,
    handleQuickSave,
    handleRequestNewProject,
    handleRequestOpenCloudProject,
    handleDuplicateCloudProject,
    handleRenameCloudProject,
    handleDeleteCloudProject,
    refreshProjectsList: () => fetchProjectsList(searchQuery, topologyFilter),
  };
}
