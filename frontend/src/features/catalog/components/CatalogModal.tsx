import React from 'react';
import { AntennaFormData, RadioFormData } from './catalogConstants';
import { RadioFormFields } from './RadioFormFields';
import { AntennaFormFields } from './AntennaFormFields';
import { Button, Modal } from '../../../components/ui';

export interface CatalogModalProps {
  showModal: boolean;
  editingId: number | null;
  activeTab: 'radios' | 'antennas';
  busy: boolean;
  radioForm: RadioFormData;
  setRadioForm: React.Dispatch<React.SetStateAction<RadioFormData>>;
  antennaForm: AntennaFormData;
  setAntennaForm: React.Dispatch<React.SetStateAction<AntennaFormData>>;
  onSaveManual: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const CatalogModal: React.FC<CatalogModalProps> = ({
  showModal,
  editingId,
  activeTab,
  busy,
  radioForm,
  setRadioForm,
  antennaForm,
  setAntennaForm,
  onSaveManual,
  onClose,
}) => {
  const modalTitle = `${editingId !== null ? '✏️ Editar' : '➕ Registrar'} ${
    activeTab === 'radios' ? 'Equipo de Radio' : 'Antena Directiva'
  }`;

  return (
    <Modal isOpen={showModal} onClose={onClose} title={modalTitle} maxWidthClass="max-w-2xl">
      <form onSubmit={onSaveManual} className="flex flex-col gap-4">
        {activeTab === 'radios' ? (
          <RadioFormFields radioForm={radioForm} setRadioForm={setRadioForm} />
        ) : (
          <AntennaFormFields
            antennaForm={antennaForm}
            setAntennaForm={setAntennaForm}
          />
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <Button variant="secondary" size="md" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" size="md" isLoading={busy}>
            {editingId !== null ? 'Guardar Cambios' : 'Crear Registro'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
