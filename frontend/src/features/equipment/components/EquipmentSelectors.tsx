import React from 'react';
import { Radio as RadioIcon } from 'lucide-react';
import { SearchableSelect, SearchableOption } from '../../../components/SearchableSelect';
import { NumberStepper, Select } from '../../../components/ui';

interface EquipmentSelectorsProps {
  isPmp: boolean;
  gainA: number;
  gainB: number;
  radioOptions: SearchableOption[];
  antennaOptions: SearchableOption[];
  channelOptions: number[];
  loFreq: number;
  hiFreq: number;
  selectedRadioAId: number | null;
  selectedRadioBId: number | null;
  selectedAntennaAId: number | null;
  selectedAntennaBId: number | null;
  symmetricEquipment: boolean;
  freqGhz: number;
  factorK: number;
  txPowerDbm: number;
  channelMhz: number;
  additionalLossesDb: number;
  minFadeMarginDb: number;
  setEquipment: (params: Record<string, any>) => void;
  setLinkParams: (params: Record<string, any>) => void;
  stepFreq: (delta: number) => void;
  stepTxPower: (delta: number) => void;
  stepLosses: (delta: number) => void;
}

// Tarjetas de selección de radios, antenas y controles numéricos RF
export const EquipmentSelectors: React.FC<EquipmentSelectorsProps> = ({
  isPmp,
  gainA,
  gainB,
  radioOptions,
  antennaOptions,
  channelOptions,
  loFreq,
  hiFreq,
  selectedRadioAId,
  selectedRadioBId,
  selectedAntennaAId,
  selectedAntennaBId,
  symmetricEquipment,
  freqGhz,
  factorK,
  txPowerDbm,
  channelMhz,
  additionalLossesDb,
  minFadeMarginDb,
  setEquipment,
  setLinkParams,
  stepFreq,
  stepTxPower,
  stepLosses,
}) => {
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="bg-white dark:bg-slate-950/80 border border-gray-200 dark:border-slate-800 rounded-xl p-2.5 flex flex-col gap-2 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-blue-600 dark:text-sky-400 flex items-center gap-1">
              <RadioIcon className="w-3.5 h-3.5" />
              <span>{isPmp ? 'Estación Base (AP)' : 'Sitio A'}</span>
            </span>
            <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
              Ganancia: {gainA.toFixed(1)} dBi
            </span>
          </div>

          <SearchableSelect
            label={isPmp ? 'Radio Estación Base (AP)' : 'Radio A'}
            options={radioOptions}
            value={selectedRadioAId}
            onChange={(id) => setEquipment({ radioAId: id })}
            placeholder={isPmp ? 'Seleccionar Radio AP...' : 'Seleccionar Radio A...'}
            searchPlaceholder="Buscar radio por modelo o marca..."
            variant="sky"
          />

          <SearchableSelect
            label={isPmp ? 'Antena Sectorial AP' : 'Antena A'}
            options={antennaOptions}
            value={selectedAntennaAId}
            onChange={(id) => setEquipment({ antennaAId: id })}
            placeholder={isPmp ? 'Seleccionar Antena Sectorial...' : 'Seleccionar Antena A...'}
            searchPlaceholder="Buscar antena por modelo o ganancia..."
            variant="sky"
          />
        </div>

        <div className="bg-white dark:bg-slate-950/80 border border-gray-200 dark:border-slate-800 rounded-xl p-2.5 flex flex-col gap-2 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-600 dark:text-red-400 flex items-center gap-1">
              <RadioIcon className="w-3.5 h-3.5" />
              <span>{isPmp ? 'Suscriptores (CPE)' : 'Sitio B'}</span>
            </span>
            <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
              Ganancia: {gainB.toFixed(1)} dBi
            </span>
          </div>

          <SearchableSelect
            label={isPmp ? 'Radio Suscriptor (CPE)' : 'Radio B'}
            disabled={symmetricEquipment}
            options={radioOptions}
            value={selectedRadioBId}
            onChange={(id) => setEquipment({ radioBId: id })}
            placeholder={isPmp ? 'Seleccionar Radio CPE...' : 'Seleccionar Radio B...'}
            searchPlaceholder="Buscar radio por modelo o marca..."
            variant="red"
          />

          <SearchableSelect
            label={isPmp ? 'Antena Directiva CPE' : 'Antena B'}
            disabled={symmetricEquipment}
            options={antennaOptions}
            value={selectedAntennaBId}
            onChange={(id) => setEquipment({ antennaBId: id })}
            placeholder={isPmp ? 'Seleccionar Antena CPE...' : 'Seleccionar Antena B...'}
            searchPlaceholder="Buscar antena por modelo o ganancia..."
            variant="red"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-gray-50 dark:bg-slate-950/70 p-3 rounded-xl border border-gray-200 dark:border-slate-800 text-xs shadow-sm">
        <NumberStepper
          label={
            <>
              Frecuencia (GHz){' '}
              <span className="text-gray-500 font-mono">
                [{loFreq}-{hiFreq}]
              </span>
            </>
          }
          labelClassName="text-[10px] text-gray-600 dark:text-slate-400 block mb-1 font-medium"
          value={freqGhz}
          min={loFreq}
          max={hiFreq}
          step={0.01}
          onChange={(val) => setLinkParams({ freqGhz: val })}
          onStep={stepFreq}
        />

        <NumberStepper
          label={isPmp ? 'Potencia TX AP (dBm)' : 'Potencia TX (dBm)'}
          labelClassName="text-[10px] text-gray-600 dark:text-slate-400 block mb-1 font-medium"
          value={txPowerDbm}
          min={0}
          max={40}
          step={0.5}
          onChange={(val) => setEquipment({ txPower: val })}
          onStep={stepTxPower}
        />

        <Select
          label="Ancho de canal (MHz)"
          labelClassName="text-[10px] text-gray-600 dark:text-slate-400 block mb-1 font-medium"
          mono
          value={channelMhz}
          onChange={(e) => setEquipment({ channelMhz: Number(e.target.value) })}
          className="py-1"
        >
          {channelOptions.map((bw) => (
            <option key={bw} value={bw}>
              {bw} MHz
            </option>
          ))}
        </Select>

        <NumberStepper
          label="Pérdidas adicionales (dB)"
          labelClassName="text-[10px] text-gray-600 dark:text-slate-400 block mb-1 font-medium"
          value={additionalLossesDb}
          min={0}
          max={30}
          step={0.5}
          onChange={(val) => setEquipment({ losses: val })}
          onStep={stepLosses}
        />

        <Select
          label="Factor K"
          labelClassName="text-[10px] text-gray-600 dark:text-slate-400 block mb-1 font-medium"
          mono
          value={factorK}
          onChange={(e) => setLinkParams({ factorK: parseFloat(e.target.value) })}
          className="py-1"
        >
          <option value="0.667">0.667 (Sub-refractivo)</option>
          <option value="1">1.000 (Tierra plana)</option>
          <option value="1.333">1.333 (Estándar 4/3)</option>
          <option value="2">2.000 (Super-refractivo)</option>
        </Select>

        <Select
          label="Meta Fade Margin 99.99%"
          labelClassName="text-[10px] text-gray-600 dark:text-slate-400 block mb-1 font-medium"
          mono
          value={minFadeMarginDb}
          onChange={(e) => setEquipment({ minMargin: parseFloat(e.target.value) })}
          className="py-1 text-emerald-700 dark:text-emerald-300 font-bold"
        >
          <option value="28">28.0 dB (Estándar ITU-R 99.99%)</option>
          <option value="29">29.0 dB (Alta exigencia)</option>
          <option value="30">30.0 dB (Misión crítica 99.99%)</option>
        </Select>
      </div>
    </>
  );
};
