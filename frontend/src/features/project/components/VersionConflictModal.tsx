import React from 'react';
import { AlertTriangle, CopyPlus, RotateCcw } from 'lucide-react';
import { Badge, Button, Modal } from '../../../components/ui';
import { VersionConflictInfo } from '../types/cloudProjectTypes';

interface VersionConflictModalProps {
  isOpen: boolean;
  projectName: string;
  info: VersionConflictInfo | null;
  resolving: boolean;
  onClose: () => void;
  onSaveAsNew: () => void;
  onReloadCloud: () => void;
}

export const VersionConflictModal: React.FC<VersionConflictModalProps> = ({
  isOpen,
  projectName,
  info,
  resolving,
  onClose,
  onSaveAsNew,
  onReloadCloud,
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClass="max-w-lg"
      closable={!resolving}
      icon={
        <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
          <AlertTriangle className="w-4 h-4" />
        </div>
      }
      title="Conflicto de versión en la nube"
      subtitle={`Proyecto: ${projectName}`}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose} disabled={resolving}>
            Cancelar
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={resolving}
            onClick={onSaveAsNew}
            leftIcon={<CopyPlus className="w-3.5 h-3.5" />}
          >
            Guardar mis cambios como proyecto nuevo
          </Button>
          <Button
            variant="warning"
            size="sm"
            isLoading={resolving}
            loadingText="Cargando nube..."
            onClick={onReloadCloud}
            leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
          >
            Descartar borrador y cargar la versión de la nube
          </Button>
        </>
      }
    >
      <div className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/40 p-3.5 text-xs text-slate-700 dark:text-slate-200 space-y-2.5">
        <p className="leading-relaxed">
          Este proyecto fue actualizado desde otra pestaña u otro computador mientras editabas. Para evitar perder el trabajo más reciente en el servidor, se detuvo la sobrescritura automática.
        </p>

        {info && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Badge variant="neutral" size="xs" className="font-mono">
              Tu edición partió de: v{info.expectedVersion}
            </Badge>
            <Badge variant="warning" size="xs" className="font-mono">
              Versión actual en la nube: v{info.currentVersion}
            </Badge>
          </div>
        )}
      </div>
    </Modal>
  );
};
