import React, { Suspense, lazy, useState } from 'react';
import { Radio as RadioIcon, Search } from 'lucide-react';
import { Button, NumberStepper, Select } from '../../../components/ui';
import { Antenna, Radio } from '../../../types';
import type { EquipmentCatalogKind } from './EquipmentCatalogModal';

const EquipmentCatalogModal = lazy(() =>
  import('./EquipmentCatalogModal').then((m) => ({ default: m.EquipmentCatalogModal }))
);

interface EquipmentSelectorsProps {
  isPmp: boolean;
  siteALabel?: string;
  siteBLabel?: string;
  gainA: number;
  gainB: number;
  radios: Radio[];
  antennas: Antenna[];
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

interface ActivePickerModal {
  kind: EquipmentCatalogKind;
  slot: 'radioA' | 'antennaA' | 'radioB' | 'antennaB';
  title: string;
}

// Tarjetas de selección de radios, antenas y controles numéricos RF
export const EquipmentSelectors: React.FC<EquipmentSelectorsProps> = ({
  isPmp,
  siteALabel,
  siteBLabel,
  gainA,
  gainB,
  radios,
  antennas,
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
  const [activePicker, setActivePicker] = useState<ActivePickerModal | null>(null);

  const radioA = radios.find((r) => r.id === selectedRadioAId);
  const radioB = radios.find((r) => r.id === selectedRadioBId);
  const antennaA = antennas.find((a) => a.id === selectedAntennaAId);
  const antennaB = antennas.find((a) => a.id === selectedAntennaBId);

  const renderPickerButton = (
    label: string,
    selectedText: string | null,
    badgeText: string | null,
    placeholder: string,
    accent: 'sky' | 'red',
    disabled: boolean,
    onOpen: () => void
  ) => (
    <div className={disabled ? 'opacity-60' : ''}>
      <span className="text-[11px] font-medium text-gray-600 dark:text-slate-400 block mb-1">
        {label}
      </span>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={disabled}
        onClick={onOpen}
        className={`w-full justify-between text-left px-2.5 py-1.5 font-normal ${
          accent === 'sky'
            ? 'hover:border-blue-400 dark:hover:border-sky-500'
            : 'hover:border-rose-400 dark:hover:border-red-500'
        }`}
        title={
          disabled
            ? 'Desactiva la simetría para elegir un equipo distinto en este extremo'
            : 'Abrir catálogo interactivo para filtrar por marca y comparar equipos'
        }
      >
        <span className="truncate font-medium text-slate-900 dark:text-slate-100">
          {selectedText || placeholder}
        </span>
        <span className="flex items-center gap-1.5 shrink-0 ml-2">
          {badgeText && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
              {badgeText}
            </span>
          )}
          <Search className="w-3.5 h-3.5 text-slate-400" />
        </span>
      </Button>
    </div>
  );

  const modalSelectedId =
    activePicker?.slot === 'radioA'
      ? selectedRadioAId
      : activePicker?.slot === 'radioB'
      ? selectedRadioBId
      : activePicker?.slot === 'antennaA'
      ? selectedAntennaAId
      : activePicker?.slot === 'antennaB'
      ? selectedAntennaBId
      : null;

  const handleModalSelect = (id: number) => {
    if (!activePicker) return;
    if (activePicker.slot === 'radioA') setEquipment({ radioAId: id });
    if (activePicker.slot === 'antennaA') setEquipment({ antennaAId: id });
    if (activePicker.slot === 'radioB') setEquipment({ radioBId: id });
    if (activePicker.slot === 'antennaB') setEquipment({ antennaBId: id });
  };

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="bg-white dark:bg-slate-950/80 border border-gray-200 dark:border-slate-800 rounded-xl p-2.5 flex flex-col gap-2 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-blue-600 dark:text-sky-400 flex items-center gap-1 truncate">
              <RadioIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{isPmp ? 'Estación Base (AP)' : siteALabel || 'Sitio A'}</span>
            </span>
            <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
              Ganancia: {gainA.toFixed(1)} dBi
            </span>
          </div>

          {renderPickerButton(
            isPmp ? 'Radio Estación Base (AP)' : 'Radio A',
            radioA ? `${radioA.fabricante} ${radioA.modelo}` : null,
            radioA?.tx_power_dbm != null ? `+${radioA.tx_power_dbm} dBm` : null,
            isPmp ? 'Seleccionar Radio AP...' : 'Seleccionar Radio A...',
            'sky',
            false,
            () =>
              setActivePicker({
                kind: 'radio',
                slot: 'radioA',
                title: isPmp
                  ? 'Seleccionar Radio Estación Base (AP)'
                  : `Seleccionar Radio — ${siteALabel || 'Sitio A'}`,
              })
          )}

          {renderPickerButton(
            isPmp ? 'Antena Sectorial AP' : 'Antena A',
            antennaA ? `${antennaA.fabricante} ${antennaA.modelo}` : null,
            antennaA ? `${antennaA.ganancia_dbi} dBi` : null,
            isPmp ? 'Seleccionar Antena Sectorial...' : 'Seleccionar Antena A...',
            'sky',
            false,
            () =>
              setActivePicker({
                kind: 'antenna',
                slot: 'antennaA',
                title: isPmp
                  ? 'Seleccionar Antena Sectorial (AP)'
                  : `Seleccionar Antena — ${siteALabel || 'Sitio A'}`,
              })
          )}
        </div>

        <div className="bg-white dark:bg-slate-950/80 border border-gray-200 dark:border-slate-800 rounded-xl p-2.5 flex flex-col gap-2 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-600 dark:text-red-400 flex items-center gap-1 truncate">
              <RadioIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{isPmp ? 'Suscriptores (CPE)' : siteBLabel || 'Sitio B'}</span>
            </span>
            <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
              Ganancia: {gainB.toFixed(1)} dBi
            </span>
          </div>

          {renderPickerButton(
            isPmp ? 'Radio Suscriptor (CPE)' : 'Radio B',
            radioB ? `${radioB.fabricante} ${radioB.modelo}` : null,
            radioB?.tx_power_dbm != null ? `+${radioB.tx_power_dbm} dBm` : null,
            isPmp ? 'Seleccionar Radio CPE...' : 'Seleccionar Radio B...',
            'red',
            symmetricEquipment,
            () =>
              setActivePicker({
                kind: 'radio',
                slot: 'radioB',
                title: isPmp
                  ? 'Seleccionar Radio Suscriptor (CPE)'
                  : `Seleccionar Radio — ${siteBLabel || 'Sitio B'}`,
              })
          )}

          {renderPickerButton(
            isPmp ? 'Antena Directiva CPE' : 'Antena B',
            antennaB ? `${antennaB.fabricante} ${antennaB.modelo}` : null,
            antennaB ? `${antennaB.ganancia_dbi} dBi` : null,
            isPmp ? 'Seleccionar Antena CPE...' : 'Seleccionar Antena B...',
            'red',
            symmetricEquipment,
            () =>
              setActivePicker({
                kind: 'antenna',
                slot: 'antennaB',
                title: isPmp
                  ? 'Seleccionar Antena Directiva (CPE)'
                  : `Seleccionar Antena — ${siteBLabel || 'Sitio B'}`,
              })
          )}
        </div>
      </div>

      {activePicker && (
        <Suspense fallback={null}>
          <EquipmentCatalogModal
            isOpen={Boolean(activePicker)}
            onClose={() => setActivePicker(null)}
            kind={activePicker?.kind ?? 'radio'}
            title={activePicker?.title ?? 'Catálogo de Equipos RF'}
            selectedId={modalSelectedId}
            radios={radios}
            antennas={antennas}
            freqGhz={freqGhz}
            onSelect={handleModalSelect}
          />
        </Suspense>
      )}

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
