import React from 'react';
import { Mouse, Navigation } from 'lucide-react';
import { SegmentedControl } from '../../../components/ui';
import { WheelMode, WheelTarget } from '../hooks/useSiteMap';

interface MapToolbarProps {
  isPmp: boolean;
  summaryText: string;
  summaryIsMetric: boolean;
  wheelMode: WheelMode;
  setWheelMode: (mode: WheelMode) => void;
  nextSite: WheelTarget;
  originLetter: string;
  destLetter: string;
}

// Controles flotantes del mapa distribuidos sin colisiones con Zoom (bottomright) ni Capas (topright)
export const MapToolbar: React.FC<MapToolbarProps> = ({
  isPmp,
  summaryText,
  summaryIsMetric,
  wheelMode,
  setWheelMode,
  nextSite,
  originLetter,
  destLetter,
}) => (
  <>
    <div className="absolute top-2.5 left-2.5 z-[1000] pointer-events-none">
      <div className="bg-white/95 dark:bg-slate-900/90 backdrop-blur-md px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700/80 text-xs text-slate-800 dark:text-slate-200 shadow-2xs flex items-center gap-2 pointer-events-auto">
        <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
          <Navigation className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
          <span>{isPmp ? 'Mapa Radial PMP' : 'Mapa 2D'}</span>
        </div>
        <span
          className={
            summaryIsMetric
              ? 'font-mono text-slate-700 dark:text-slate-300 font-semibold'
              : 'text-[11px] text-slate-500 dark:text-slate-400'
          }
        >
          {summaryText}
        </span>
      </div>
    </div>

    <div className="absolute bottom-9 left-2 z-[1000] pointer-events-none">
      <div className="bg-white/95 dark:bg-slate-900/90 backdrop-blur-md px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700/80 shadow-2xs flex items-center gap-1.5 text-xs pointer-events-auto">
        <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
          <Mouse className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
          <span className="hidden sm:inline">Rueda:</span>
        </div>

        <SegmentedControl<WheelMode>
          size="xs"
          ariaLabel="Modo clic de rueda en mapa"
          value={wheelMode}
          onChange={setWheelMode}
          options={[
            {
              value: 'auto',
              label: `Auto (${nextSite === 'A' ? originLetter : destLetter})`,
              title: `Alterna entre colocar ${originLetter} y ${destLetter} con cada clic de la rueda`,
            },
            {
              value: 'A',
              label: originLetter,
              title: `Fijar siempre ${originLetter} con la rueda del ratón`,
            },
            {
              value: 'B',
              label: destLetter,
              title: `Fijar siempre ${destLetter} con la rueda del ratón`,
            },
          ]}
        />
      </div>
    </div>
  </>
);
