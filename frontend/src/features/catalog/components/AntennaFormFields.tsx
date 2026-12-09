import React from 'react';
import { AntennaFormData } from './catalogConstants';
import { Input } from '../../../components/ui';

export interface AntennaFormFieldsProps {
  antennaForm: AntennaFormData;
  setAntennaForm: React.Dispatch<React.SetStateAction<AntennaFormData>>;
}

export const AntennaFormFields: React.FC<AntennaFormFieldsProps> = ({
  antennaForm,
  setAntennaForm,
}) => {
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Input
          required
          type="text"
          label="Fabricante *"
          labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
          value={antennaForm.fabricante}
          onChange={(e) => setAntennaForm({ ...antennaForm, fabricante: e.target.value })}
        />
        <Input
          required
          type="text"
          label="Modelo de la Antena *"
          labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
          containerClassName="sm:col-span-2"
          value={antennaForm.modelo}
          onChange={(e) => setAntennaForm({ ...antennaForm, modelo: e.target.value })}
          className="font-bold"
        />
        <Input
          required
          type="number"
          step="0.1"
          mono
          label="Ganancia Nominal / Alta (dBi) *"
          labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
          value={antennaForm.ganancia_dbi}
          onChange={(e) => {
            const val = parseFloat(e.target.value);
            setAntennaForm({
              ...antennaForm,
              ganancia_dbi: val,
              ganancia_high_dbi: val,
            });
          }}
          className="text-amber-700 dark:text-amber-300 font-bold"
        />
        <Input
          type="number"
          step="0.1"
          mono
          label="Ganancia Frec. Media (dBi)"
          labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
          value={antennaForm.ganancia_mid_dbi}
          onChange={(e) =>
            setAntennaForm({
              ...antennaForm,
              ganancia_mid_dbi: parseFloat(e.target.value),
            })
          }
        />
        <Input
          type="number"
          step="0.1"
          mono
          label="Ganancia Frec. Baja (dBi)"
          labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
          value={antennaForm.ganancia_low_dbi}
          onChange={(e) =>
            setAntennaForm({
              ...antennaForm,
              ganancia_low_dbi: parseFloat(e.target.value),
            })
          }
        />
        <Input
          type="number"
          step="0.1"
          mono
          label="Beamwidth -3 dB (°)"
          labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
          value={antennaForm.beamwidth_deg}
          onChange={(e) =>
            setAntennaForm({
              ...antennaForm,
              beamwidth_deg: parseFloat(e.target.value),
            })
          }
        />
        <Input
          type="number"
          step="0.05"
          mono
          label="Diámetro Plato (m)"
          labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
          value={antennaForm.diametro_m}
          onChange={(e) =>
            setAntennaForm({ ...antennaForm, diametro_m: parseFloat(e.target.value) })
          }
        />
        <Input
          type="number"
          step="1"
          mono
          label="Frente/Espalda (dB)"
          labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
          value={antennaForm.relacion_frente_espalda_db}
          onChange={(e) =>
            setAntennaForm({
              ...antennaForm,
              relacion_frente_espalda_db: parseFloat(e.target.value),
            })
          }
        />
        <Input
          type="number"
          step="0.01"
          mono
          label="Frec. Mín (GHz)"
          labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
          value={antennaForm.frec_min_ghz}
          onChange={(e) =>
            setAntennaForm({
              ...antennaForm,
              frec_min_ghz: parseFloat(e.target.value),
            })
          }
        />
        <Input
          type="number"
          step="0.01"
          mono
          label="Frec. Máx (GHz)"
          labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
          value={antennaForm.frec_max_ghz}
          onChange={(e) =>
            setAntennaForm({
              ...antennaForm,
              frec_max_ghz: parseFloat(e.target.value),
            })
          }
        />
        <Input
          type="text"
          label="Polarización"
          labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
          value={antennaForm.polarizacion}
          onChange={(e) => setAntennaForm({ ...antennaForm, polarizacion: e.target.value })}
        />
        <Input
          type="text"
          label="Conector RF"
          labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
          value={antennaForm.tipo_conector}
          onChange={(e) => setAntennaForm({ ...antennaForm, tipo_conector: e.target.value })}
        />
        <Input
          type="text"
          label="Blindaje / Radomo"
          labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
          value={antennaForm.blindaje_radomo}
          onChange={(e) =>
            setAntennaForm({ ...antennaForm, blindaje_radomo: e.target.value })
          }
        />
        <Input
          type="text"
          label="Notas Técnicas"
          labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
          containerClassName="sm:col-span-2"
          value={antennaForm.notas}
          onChange={(e) => setAntennaForm({ ...antennaForm, notas: e.target.value })}
        />
      </div>
    </div>
  );
};
