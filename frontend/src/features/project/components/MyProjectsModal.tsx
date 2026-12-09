import React, { useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  FolderOpen,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Badge, Button, Input, Modal, SegmentedControl } from '../../../components/ui';
import {
  CloudProjectSummary,
  CloudTopologyFilter,
} from '../types/cloudProjectTypes';

interface MyProjectsModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: CloudProjectSummary[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  topologyFilter: CloudTopologyFilter;
  onTopologyFilterChange: (value: CloudTopologyFilter) => void;
  activeProjectUuid: string | null;
  busyUuid: string | null;
  onRefresh: () => void;
  onCreateNew: () => void;
  onOpenProject: (uuid: string) => void;
  onDuplicateProject: (project: CloudProjectSummary) => void;
  onRenameProject: (
    project: CloudProjectSummary,
    nextName: string,
    nextDescription: string
  ) => Promise<boolean>;
  onDeleteProject: (project: CloudProjectSummary) => void;
}

const formatRelativeDate = (isoString: string): string => {
  try {
    const dt = new Date(isoString);
    return dt.toLocaleString('es-CO', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return isoString;
  }
};

const getTopologyBadge = (mode: string): { label: string; variant: 'info' | 'success' | 'warning' } => {
  const clean = (mode || '').toUpperCase();
  if (clean === 'PMP') return { label: 'PMP', variant: 'warning' };
  if (clean === 'MULTIHOP') return { label: 'Multi-Hop', variant: 'info' };
  return { label: 'PTP', variant: 'success' };
};

export const MyProjectsModal: React.FC<MyProjectsModalProps> = ({
  isOpen,
  onClose,
  projects,
  loading,
  error,
  searchQuery,
  onSearchChange,
  topologyFilter,
  onTopologyFilterChange,
  activeProjectUuid,
  busyUuid,
  onRefresh,
  onCreateNew,
  onOpenProject,
  onDuplicateProject,
  onRenameProject,
  onDeleteProject,
}) => {
  const [editingUuid, setEditingUuid] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [confirmDeleteUuid, setConfirmDeleteUuid] = useState<string | null>(null);

  const startEditing = (proj: CloudProjectSummary) => {
    setConfirmDeleteUuid(null);
    setEditingUuid(proj.uuid);
    setEditName(proj.nombre);
    setEditDescription(proj.descripcion || '');
  };

  const handleSaveEdit = async (proj: CloudProjectSummary) => {
    const ok = await onRenameProject(proj, editName, editDescription);
    if (ok) setEditingUuid(null);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClass="max-w-4xl"
      icon={
        <div className="p-2 rounded-xl bg-blue-50 dark:bg-sky-950/70 text-blue-600 dark:text-sky-400 border border-blue-200 dark:border-sky-800">
          <Cloud className="w-4 h-4" />
        </div>
      }
      title="Mis Proyectos en la Nube"
      subtitle="Diseños sincronizados en MySQL · Aislados para tu cuenta corporativa"
      headerActions={
        <div className="flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="xs"
            onClick={onRefresh}
            disabled={loading}
            leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
          >
            Actualizar
          </Button>
          <Button
            variant="primary"
            size="xs"
            onClick={() => {
              onClose();
              onCreateNew();
            }}
            leftIcon={<Plus className="w-3.5 h-3.5" />}
          >
            Nuevo proyecto
          </Button>
        </div>
      }
      footer={
        <Button variant="secondary" size="sm" onClick={onClose}>
          Cerrar
        </Button>
      }
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex-1 min-w-0">
          <Input
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar proyecto por nombre..."
            leftElement={<Search className="w-3.5 h-3.5 text-slate-400" />}
            rightElement={
              searchQuery ? (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => onSearchChange('')}
                  className="p-0.5"
                  title="Limpiar búsqueda"
                >
                  <X className="w-3 h-3" />
                </Button>
              ) : undefined
            }
          />
        </div>

        <SegmentedControl<CloudTopologyFilter>
          size="xs"
          ariaLabel="Filtrar proyectos por topología"
          value={topologyFilter}
          onChange={onTopologyFilterChange}
          options={[
            { value: 'ALL', label: 'Todos' },
            { value: 'PTP', label: 'PTP' },
            { value: 'MULTIHOP', label: 'Multi-Hop' },
            { value: 'PMP', label: 'PMP' },
          ]}
        />
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading && projects.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
          Consultando tus proyectos en la nube...
        </div>
      ) : projects.length === 0 ? (
        <div className="py-12 px-4 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/60">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            No se encontraron proyectos con este criterio.
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Guarda tu diseño actual con el botón "Guardar" de la barra superior o crea un proyecto nuevo.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5">
          {projects.map((proj) => {
            const topo = getTopologyBadge(proj.topology_mode);
            const isActive = proj.uuid === activeProjectUuid;
            const isBusy = busyUuid === proj.uuid;
            const isEditing = editingUuid === proj.uuid;
            const isConfirmingDelete = confirmDeleteUuid === proj.uuid;

            return (
              <div
                key={proj.uuid}
                className={`rounded-xl border p-3.5 bg-white dark:bg-slate-950/70 transition-colors ${
                  isActive
                    ? 'border-blue-400 dark:border-sky-600 ring-1 ring-blue-500/20'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                {isEditing ? (
                  <div className="flex flex-col gap-2.5">
                    <Input
                      label="Nombre del proyecto"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      maxLength={150}
                      autoFocus
                    />
                    <Input
                      label="Descripción (opcional)"
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      placeholder="Cliente, ciudad o notas del enlace"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => setEditingUuid(null)}
                        disabled={isBusy}
                      >
                        Cancelar
                      </Button>
                      <Button
                        variant="primary"
                        size="xs"
                        isLoading={isBusy}
                        onClick={() => void handleSaveEdit(proj)}
                        leftIcon={<Check className="w-3.5 h-3.5" />}
                      >
                        Guardar cambios
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-xs text-slate-900 dark:text-slate-100 truncate">
                          {proj.nombre}
                        </span>
                        <Badge variant={topo.variant} size="xs">
                          {topo.label}
                        </Badge>
                        <Badge variant="neutral" size="xs" className="font-mono">
                          v{proj.version}
                        </Badge>
                        {isActive && (
                          <Badge variant="info" size="xs">
                            Abierto
                          </Badge>
                        )}
                      </div>

                      {proj.descripcion && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
                          {proj.descripcion}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{proj.site_count} sitios</span>
                        <span>•</span>
                        <span>
                          {proj.link_count} {proj.link_count === 1 ? 'enlace' : 'enlaces'}
                        </span>
                        <span>•</span>
                        <span>
                          {typeof proj.frecuencia_ghz === 'number'
                            ? `${proj.frecuencia_ghz.toFixed(2)} GHz`
                            : 'Frec. N/D'}
                        </span>
                        <span>•</span>
                        <span>
                          {typeof proj.distancia_total_km === 'number'
                            ? `${proj.distancia_total_km.toFixed(2)} km`
                            : 'Sin coordenadas'}
                        </span>
                        <span>•</span>
                        <span>Actualizado: {formatRelativeDate(proj.updated_at)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {isConfirmingDelete ? (
                        <>
                          <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 mr-1">
                            ¿Eliminar?
                          </span>
                          <Button
                            variant="danger"
                            size="xs"
                            isLoading={isBusy}
                            onClick={() => {
                              setConfirmDeleteUuid(null);
                              onDeleteProject(proj);
                            }}
                          >
                            Sí, eliminar
                          </Button>
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={() => setConfirmDeleteUuid(null)}
                            disabled={isBusy}
                          >
                            No
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            variant="primary"
                            size="xs"
                            isLoading={isBusy}
                            onClick={() => onOpenProject(proj.uuid)}
                            leftIcon={<FolderOpen className="w-3.5 h-3.5" />}
                          >
                            Abrir
                          </Button>
                          <Button
                            variant="outline"
                            size="xs"
                            disabled={isBusy}
                            onClick={() => onDuplicateProject(proj)}
                            leftIcon={<Copy className="w-3.5 h-3.5" />}
                            title="Duplicar proyecto"
                          >
                            Duplicar
                          </Button>
                          <Button
                            variant="ghost"
                            size="xs"
                            disabled={isBusy}
                            onClick={() => startEditing(proj)}
                            title="Renombrar o editar descripción"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="xs"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteUuid(proj.uuid)}
                            className="text-rose-600 hover:text-rose-700 dark:text-rose-400"
                            title="Eliminar proyecto"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
};
