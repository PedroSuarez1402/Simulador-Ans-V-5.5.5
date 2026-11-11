import React from 'react';
import { RadioFormData } from './catalogConstants';
import { Button, Input } from '../../../components/ui';

export interface RadioFormFieldsProps {
  radioForm: RadioFormData;
  setRadioForm: React.Dispatch<React.SetStateAction<RadioFormData>>;
}

export const RadioFormFields: React.FC<RadioFormFieldsProps> = ({
  radioForm,
  setRadioForm,
}) => {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Input
        required
        type="text"
        label="Fabricante *"
        labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
        value={radioForm.fabricante}
        onChange={(e) => setRadioForm({ ...radioForm, fabricante: e.target.value })}
      />
      <Input
        required
        type="text"
        label="Modelo del Radio *"
        labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
        value={radioForm.modelo}
        onChange={(e) => setRadioForm({ ...radioForm, modelo: e.target.value })}
        className="font-bold"
      />
      <Input
        type="number"
        step="0.005"
        mono
        label="Frecuencia Mín. (GHz)"
        labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
        value={radioForm.frec_min_ghz}
        onChange={(e) =>
          setRadioForm({ ...radioForm, frec_min_ghz: parseFloat(e.target.value) })
        }
      />
      <Input
        type="number"
        step="0.005"
        mono
        label="Frecuencia Máx. (GHz)"
        labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
        value={radioForm.frec_max_ghz}
        onChange={(e) =>
          setRadioForm({ ...radioForm, frec_max_ghz: parseFloat(e.target.value) })
        }
      />
      <Input
        type="number"
        step="0.5"
        min={0}
        max={45}
        mono
        label={
          <>
            Potencia TX Máx. (dBm){' '}
            <span className="text-amber-700 dark:text-amber-400 font-mono font-semibold">
              (ej. +28 dBm)
            </span>
          </>
        }
        labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
        value={radioForm.tx_power_dbm}
        onChange={(e) =>
          setRadioForm({ ...radioForm, tx_power_dbm: parseFloat(e.target.value) })
        }
        className="text-amber-700 dark:text-amber-300 font-bold"
      />
      <Input
        type="number"
        step="0.5"
        mono
        label="Ganancia Integrada (dBi)"
        labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
        value={radioForm.ganancia_integrada_dbi}
        onChange={(e) =>
          setRadioForm({
            ...radioForm,
            ganancia_integrada_dbi: parseFloat(e.target.value),
          })
        }
      />
      <Input
        type="number"
        step="0.05"
        mono
        label="Throughput Máx. (Gbps)"
        labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
        value={radioForm.throughput_gbps}
        onChange={(e) =>
          setRadioForm({ ...radioForm, throughput_gbps: parseFloat(e.target.value) })
        }
      />
      <Input
        type="text"
        mono
        label="Anchos de Canal (MHz, sep. por coma)"
        labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
        value={radioForm.anchos_banda_str}
        onChange={(e) => setRadioForm({ ...radioForm, anchos_banda_str: e.target.value })}
      />
      <Input
        type="text"
        label="Configuración MIMO"
        labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
        value={radioForm.mimo}
        onChange={(e) => setRadioForm({ ...radioForm, mimo: e.target.value })}
      />
      <Input
        type="text"
        label="Modulación Máxima"
        labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
        value={radioForm.modulacion}
        onChange={(e) => setRadioForm({ ...radioForm, modulacion: e.target.value })}
      />

      {/* Matriz de Sensibilidad RX por Ancho de Canal y Rango MCS (ITU-R P.530) */}
      <div className="sm:col-span-2 bg-slate-50 dark:bg-slate-950 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col gap-2.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 block">
              Matriz de Sensibilidad Umbral RX (dBm) por Ancho de Canal y Modulación MCS (ITU-R P.530)
            </span>
            <span className="text-[10px] text-slate-600 dark:text-slate-400">
              Define{' '}
              <code className="text-blue-700 dark:text-sky-300 bg-white dark:bg-slate-900 px-1 py-0.5 rounded border border-slate-200 dark:border-slate-800 font-mono">
                mcs_min
              </code>{' '}
              (MCS 0/1 base) y{' '}
              <code className="text-amber-700 dark:text-amber-300 bg-white dark:bg-slate-900 px-1 py-0.5 rounded border border-slate-200 dark:border-slate-800 font-mono">
                mcs_max
              </code>{' '}
              (MCS 12/13 4096-QAM) para interpolar toda la curva MCS 0 a MCS 13.
            </span>
          </div>
          <Button
            variant="secondary"
            size="xs"
            onClick={() =>
              setRadioForm({
                ...radioForm,
                modelo: radioForm.modelo === 'ePMP 4600' ? 'ePMP Force 4600C' : radioForm.modelo,
                tx_power_dbm: 28.0,
                modulacion: '4096-QAM',
                sens_20: -92.0,
                sens_20_max: -53.0,
                sens_40: -89.0,
                sens_40_max: -50.0,
                sens_80: -86.0,
                sens_80_max: -47.0,
                sens_160: -83.0,
                sens_160_max: -44.0,
              })
            }
          >
            Aplicar Perfil Force 4600C (+28 dBm / -83 dBm @ 160MHz)
          </Button>
        </div>

        {/* Fila MCS Mín (MCS 0 / Base) */}
        <div>
          <span className="text-[10px] font-semibold text-blue-800 dark:text-sky-300 block mb-1">
            Umbral Base MCS 0 / MCS 1 (
            <code className="text-blue-700 dark:text-sky-400">mcs_min</code> en dBm — Sensibilidad Base)
          </span>
          <div className="grid grid-cols-4 gap-2">
            <Input
              type="number"
              step="0.5"
              mono
              label="20 MHz (MCS 0)"
              value={radioForm.sens_20}
              onChange={(e) =>
                setRadioForm({ ...radioForm, sens_20: parseFloat(e.target.value) })
              }
            />
            <Input
              type="number"
              step="0.5"
              mono
              label="40 MHz (MCS 0)"
              value={radioForm.sens_40}
              onChange={(e) =>
                setRadioForm({ ...radioForm, sens_40: parseFloat(e.target.value) })
              }
            />
            <Input
              type="number"
              step="0.5"
              mono
              label="80 MHz (MCS 0)"
              value={radioForm.sens_80}
              onChange={(e) =>
                setRadioForm({ ...radioForm, sens_80: parseFloat(e.target.value) })
              }
            />
            <Input
              type="number"
              step="0.5"
              mono
              label="160 MHz (MCS 0)"
              labelClassName="text-[10px] text-emerald-700 dark:text-emerald-300 font-bold block mb-0.5"
              value={radioForm.sens_160}
              onChange={(e) =>
                setRadioForm({ ...radioForm, sens_160: parseFloat(e.target.value) })
              }
              className="text-emerald-800 dark:text-emerald-300 font-bold"
            />
          </div>
        </div>

        {/* Fila MCS Máx (MCS 12/13 / 4096-QAM) */}
        <div>
          <span className="text-[10px] font-semibold text-amber-800 dark:text-amber-300 block mb-1">
            Umbral Modulación Máxima MCS 12 / MCS 13 (
            <code className="text-amber-700 dark:text-amber-400">mcs_max</code> en dBm — 4096-QAM 5/6)
          </span>
          <div className="grid grid-cols-4 gap-2">
            <Input
              type="number"
              step="0.5"
              mono
              label="20 MHz (MCS 13)"
              value={radioForm.sens_20_max}
              onChange={(e) =>
                setRadioForm({ ...radioForm, sens_20_max: parseFloat(e.target.value) })
              }
            />
            <Input
              type="number"
              step="0.5"
              mono
              label="40 MHz (MCS 13)"
              value={radioForm.sens_40_max}
              onChange={(e) =>
                setRadioForm({ ...radioForm, sens_40_max: parseFloat(e.target.value) })
              }
            />
            <Input
              type="number"
              step="0.5"
              mono
              label="80 MHz (MCS 13)"
              value={radioForm.sens_80_max}
              onChange={(e) =>
                setRadioForm({ ...radioForm, sens_80_max: parseFloat(e.target.value) })
              }
            />
            <Input
              type="number"
              step="0.5"
              mono
              label="160 MHz (MCS 13)"
              labelClassName="text-[10px] text-amber-800 dark:text-amber-300 font-bold block mb-0.5"
              value={radioForm.sens_160_max}
              onChange={(e) =>
                setRadioForm({ ...radioForm, sens_160_max: parseFloat(e.target.value) })
              }
              className="text-amber-800 dark:text-amber-300 font-bold"
            />
          </div>
        </div>
      </div>

      <Input
        type="text"
        label="Notas Técnicas"
        labelClassName="text-slate-700 dark:text-slate-400 font-medium block mb-1"
        containerClassName="sm:col-span-2"
        value={radioForm.notas}
        onChange={(e) => setRadioForm({ ...radioForm, notas: e.target.value })}
      />
    </div>
  );
};
