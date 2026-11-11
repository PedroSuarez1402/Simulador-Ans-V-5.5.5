import React from 'react';
import { Layers } from 'lucide-react';
import { ALGCOM_UHP6500_VARIANTS, AntennaFormData, UhpVariantPreset } from './catalogConstants';
import { Button, Input } from '../../../components/ui';

export interface AntennaFormFieldsProps {
  antennaForm: AntennaFormData;
  setAntennaForm: React.Dispatch<React.SetStateAction<AntennaFormData>>;
  onApplyUhp6500Variant: (v: UhpVariantPreset) => void;
  onRegisterAllUhp6500Variants: () => void;
  busy: boolean;
}

export const AntennaFormFields: React.FC<AntennaFormFieldsProps> = ({
  antennaForm,
  setAntennaForm,
  onApplyUhp6500Variant,
  onRegisterAllUhp6500Variants,
  busy,
}) => {
  return (
    <div className="flex flex-col gap-3">
      {/* Selector rápido de Variante de Tabla Multicolumna (Familia ALGcom UHP-6500) */}
      <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-sky-800/70 rounded-xl p-3 flex flex-col gap-2 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-blue-800 dark:text-sky-300 font-bold text-[11px]">
            <Layers className="w-3.5 h-3.5" />
            <span>Selector de Variante de Tabla Multicolumna (Familia ALGcom UHP-6500)</span>
          </div>
          <Button
            variant="primary"
            size="xs"
            isLoading={busy}
            onClick={onRegisterAllUhp6500Variants}
          >
            Registrar las 5 Variantes en BD
          </Button>
        </div>
        <p className="text-[10px] text-slate-600 dark:text-slate-400">
          Selecciona cuál columna de la familia deseas aplicar en este registro (diámetro, ganancia y apertura reales) o registra toda la familia:
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
          {ALGCOM_UHP6500_VARIANTS.map((v) => {
            const isCurrent = antennaForm.modelo === v.modelo;
            return (
              <button
                key={v.code}
                type="button"
                onClick={() => onApplyUhp6500Variant(v)}
                className={`p-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                  isCurrent
                    ? 'bg-blue-100 dark:bg-sky-900/60 border-blue-500 dark:border-sky-400 text-blue-900 dark:text-white shadow-sm'
                    : 'bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="font-mono font-bold text-[10px] text-blue-700 dark:text-sky-300">
                  {v.code}-DP
                </div>
                <div className="text-[10px] text-amber-700 dark:text-amber-300 font-mono font-semibold">
                  {v.ganancia_high_dbi} dBi · {v.diametro_m}m
                </div>
                <div className="text-[9px] text-slate-500 dark:text-slate-400 font-mono">
                  Haz {v.beamwidth_deg}° · F/B {v.relacion_frente_espalda_db}dB
                </div>
              </button>
            );
          })}
        </div>
      </div>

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
