import React, { useEffect, useState } from 'react';
import { CloudUpload } from 'lucide-react';
import { Button, Input, Modal } from '../../../components/ui';

interface SaveProjectModalProps {
  isOpen: boolean;
  title: string;
  submitLabel: string;
  initialName: string;
  initialDescription: string;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (nombre: string, descripcion: string) => void;
}

export const SaveProjectModal: React.FC<SaveProjectModalProps> = ({
  isOpen,
  title,
  submitLabel,
  initialName,
  initialDescription,
  submitting,
  error,
  onClose,
  onSubmit,
}) => {
  const [nombre, setNombre] = useState(initialName);
  const [descripcion, setDescripcion] = useState(initialDescription);

  useEffect(() => {
    if (isOpen) {
      setNombre(initialName);
      setDescripcion(initialDescription);
    }
  }, [isOpen, initialName, initialDescription]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(nombre, descripcion);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClass="max-w-md"
      closable={!submitting}
      icon={
        <div className="p-2 rounded-xl bg-blue-50 dark:bg-sky-950/70 text-blue-600 dark:text-sky-400 border border-blue-200 dark:border-sky-800">
          <CloudUpload className="w-4 h-4" />
        </div>
      }
      title={title}
      subtitle="Se guardará la configuración completa del diseño en tu cuenta."
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="cloud-save-project-form"
            variant="primary"
            size="sm"
            isLoading={submitting}
            loadingText="Guardando..."
          >
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id="cloud-save-project-form" onSubmit={handleSubmit} className="flex flex-col gap-3">
        <Input
          label="Nombre del proyecto"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Ej. Enlace Troncal Bogotá - Tunja"
          maxLength={150}
          required
          autoFocus
        />

        <Input
          label="Descripción o notas (opcional)"
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          placeholder="Cliente, orden de trabajo o comentarios de ingeniería"
          maxLength={500}
        />

        {error && (
          <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-[11px] text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
};
