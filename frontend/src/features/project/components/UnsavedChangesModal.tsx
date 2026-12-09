import React from 'react';
import { AlertCircle, CloudUpload, Trash2 } from 'lucide-react';
import { Button, Modal } from '../../../components/ui';

interface UnsavedChangesModalProps {
  isOpen: boolean;
  actionLabel: string;
  message: string;
  saving?: boolean;
  onCancel: () => void;
  onSaveAndContinue: () => void;
  onDiscardAndContinue: () => void;
}

export const UnsavedChangesModal: React.FC<UnsavedChangesModalProps> = ({
  isOpen,
  actionLabel,
  message,
  saving = false,
  onCancel,
  onSaveAndContinue,
  onDiscardAndContinue,
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      maxWidthClass="max-w-md"
      closable={!saving}
      icon={
        <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
          <AlertCircle className="w-4 h-4" />
        </div>
      }
      title={actionLabel || 'Cambios sin guardar'}
      subtitle="Confirmación antes de reemplazar el espacio de trabajo"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={saving}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={saving}
            onClick={onDiscardAndContinue}
            leftIcon={<Trash2 className="w-3.5 h-3.5" />}
          >
            Continuar sin guardar
          </Button>
          <Button
            variant="primary"
            size="sm"
            isLoading={saving}
            loadingText="Guardando..."
            onClick={onSaveAndContinue}
            leftIcon={<CloudUpload className="w-3.5 h-3.5" />}
          >
            Guardar primero
          </Button>
        </>
      }
    >
      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{message}</p>
    </Modal>
  );
};
