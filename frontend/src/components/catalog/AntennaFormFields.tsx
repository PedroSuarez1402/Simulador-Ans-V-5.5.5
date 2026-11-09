import React from 'react';
import { Layers } from 'lucide-react';
import { ALGCOM_UHP6500_VARIANTS, AntennaFormData, UhpVariantPreset } from './catalogConstants';

interface AntennaFormFieldsProps {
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
          <button
            type="button"
            disabled={busy}
            onClick={onRegisterAllUhp6500Variants}
            className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-[10px] font-bold cursor-pointer shadow-sm transition-colors"
          >
            Registrar las 5 Variantes en BD
          </button>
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
                <div className="font-mono font-bold text-[10px] text-blue-700 dark:text-sky-300">{v.code}-DP</div>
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
        <div>
          <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Fabricante *</label>
          <input
            required
            type="text"
            value={antennaForm.fabricante}
            onChange={(e) => setAntennaForm({ ...antennaForm, fabricante: e.target.value })}
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Modelo de la Antena *</label>
          <input
            required
            type="text"
            value={antennaForm.modelo}
            onChange={(e) => setAntennaForm({ ...antennaForm, modelo: e.target.value })}
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-bold focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
          />
        </div>
        <div>
          <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Ganancia Nominal / Alta (dBi) *</label>
          <input
            required
            type="number"
            step="0.1"
            value={antennaForm.ganancia_dbi}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              setAntennaForm({
                ...antennaForm,
                ganancia_dbi: val,
                ganancia_high_dbi: val,
              });
            }}
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-amber-700 dark:text-amber-300 font-mono font-bold focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
          />
        </div>
        <div>
          <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Ganancia Frec. Media (dBi)</label>
          <input
            type="number"
            step="0.1"
            value={antennaForm.ganancia_mid_dbi}
            onChange={(e) =>
              setAntennaForm({
                ...antennaForm,
                ganancia_mid_dbi: parseFloat(e.target.value),
              })
            }
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
          />
        </div>
        <div>
          <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Ganancia Frec. Baja (dBi)</label>
          <input
            type="number"
            step="0.1"
            value={antennaForm.ganancia_low_dbi}
            onChange={(e) =>
              setAntennaForm({
                ...antennaForm,
                ganancia_low_dbi: parseFloat(e.target.value),
              })
            }
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
          />
        </div>
        <div>
          <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Beamwidth -3 dB (°)</label>
          <input
            type="number"
            step="0.1"
            value={antennaForm.beamwidth_deg}
            onChange={(e) =>
              setAntennaForm({
                ...antennaForm,
                beamwidth_deg: parseFloat(e.target.value),
              })
            }
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
          />
        </div>
        <div>
          <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Diámetro Plato (m)</label>
          <input
            type="number"
            step="0.05"
            value={antennaForm.diametro_m}
            onChange={(e) =>
              setAntennaForm({ ...antennaForm, diametro_m: parseFloat(e.target.value) })
            }
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
          />
        </div>
        <div>
          <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Frente/Espalda (dB)</label>
          <input
            type="number"
            step="1"
            value={antennaForm.relacion_frente_espalda_db}
            onChange={(e) =>
              setAntennaForm({
                ...antennaForm,
                relacion_frente_espalda_db: parseFloat(e.target.value),
              })
            }
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
          />
        </div>
        <div>
          <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Frec. Mín (GHz)</label>
          <input
            type="number"
            step="0.01"
            value={antennaForm.frec_min_ghz}
            onChange={(e) =>
              setAntennaForm({
                ...antennaForm,
                frec_min_ghz: parseFloat(e.target.value),
              })
            }
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
          />
        </div>
        <div>
          <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Frec. Máx (GHz)</label>
          <input
            type="number"
            step="0.01"
            value={antennaForm.frec_max_ghz}
            onChange={(e) =>
              setAntennaForm({
                ...antennaForm,
                frec_max_ghz: parseFloat(e.target.value),
              })
            }
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
          />
        </div>
        <div>
          <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Polarización</label>
          <input
            type="text"
            value={antennaForm.polarizacion}
            onChange={(e) => setAntennaForm({ ...antennaForm, polarizacion: e.target.value })}
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
          />
        </div>
        <div>
          <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Conector RF</label>
          <input
            type="text"
            value={antennaForm.tipo_conector}
            onChange={(e) => setAntennaForm({ ...antennaForm, tipo_conector: e.target.value })}
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
          />
        </div>
        <div>
          <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Blindaje / Radomo</label>
          <input
            type="text"
            value={antennaForm.blindaje_radomo}
            onChange={(e) =>
              setAntennaForm({ ...antennaForm, blindaje_radomo: e.target.value })
            }
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Notas Técnicas</label>
          <input
            type="text"
            value={antennaForm.notas}
            onChange={(e) => setAntennaForm({ ...antennaForm, notas: e.target.value })}
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
          />
        </div>
      </div>
    </div>
  );
};

