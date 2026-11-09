import React from 'react';
import { X } from 'lucide-react';
import { AntennaFormData, RadioFormData, UhpVariantPreset } from './catalogConstants';
import { RadioFormFields } from './RadioFormFields';
import { AntennaFormFields } from './AntennaFormFields';

interface CatalogModalProps {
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
  onApplyUhp6500Variant: (v: UhpVariantPreset) => void;
  onRegisterAllUhp6500Variants: () => void;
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
  onApplyUhp6500Variant,
  onRegisterAllUhp6500Variants,
}) => {
  if (!showModal) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] bg-slate-950/60 dark:bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
            {editingId !== null ? '✏️ Editar' : '➕ Registrar'}{' '}
            {activeTab === 'radios' ? 'Equipo de Radio' : 'Antena Directiva'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/80 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 cursor-pointer transition-colors"
            title="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={onSaveManual}
          className="p-5 overflow-y-auto flex flex-col gap-4 text-xs bg-slate-100/40 dark:bg-slate-900"
        >
          {activeTab === 'radios' ? (
            <RadioFormFields radioForm={radioForm} setRadioForm={setRadioForm} />
          ) : (
            <AntennaFormFields
              antennaForm={antennaForm}
              setAntennaForm={setAntennaForm}
              onApplyUhp6500Variant={onApplyUhp6500Variant}
              onRegisterAllUhp6500Variants={onRegisterAllUhp6500Variants}
              busy={busy}
            />
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl font-medium cursor-pointer border border-slate-300 dark:border-slate-700 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer shadow-sm transition-colors"
            >
              {editingId !== null ? 'Guardar Cambios' : 'Crear Registro'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

