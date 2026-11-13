import React from 'react';
import { Mouse, Navigation } from 'lucide-react';
import { Button } from '../../../components/ui';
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

// Barra flotante superior: resumen del enlace y selector de modo de la rueda del ratón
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
  <div className="absolute top-2.5 left-2.5 right-14 z-[1000] flex flex-wrap items-center justify-between gap-2 pointer-events-none">
    <div className="bg-white/95 dark:bg-slate-900/90 backdrop-blur-md px-3 py-1.5 rounded-lg border border-gray-200 dark:border-slate-700/80 text-xs text-gray-800 dark:text-slate-200 shadow-sm flex items-center gap-2.5 pointer-events-auto">
      <div className="flex items-center gap-1.5 font-bold text-blue-600 dark:text-sky-400">
        <Navigation className="w-3.5 h-3.5" />
        <span>{isPmp ? 'Mapa Radial PMP' : 'Mapa 2D'}</span>
      </div>
      <span
        className={
          summaryIsMetric
            ? 'font-mono text-gray-900 dark:text-slate-300 font-semibold'
            : 'text-[11px] text-gray-500 dark:text-slate-400'
        }
      >
        {summaryText}
      </span>
    </div>

    <div className="bg-white/95 dark:bg-slate-900/90 backdrop-blur-md px-2.5 py-1 rounded-lg border border-gray-200 dark:border-slate-700/80 shadow-sm flex items-center gap-1.5 text-xs pointer-events-auto">
      <div className="flex items-center gap-1 text-[11px] text-gray-600 dark:text-slate-400 mr-1 font-medium">
        <Mouse className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
        <span className="hidden sm:inline">Clic Rueda:</span>
      </div>

      <Button
        size="xs"
        variant={wheelMode === 'auto' ? 'warning' : 'secondary'}
        onClick={() => setWheelMode('auto')}
        aria-pressed={wheelMode === 'auto'}
        title={`Alterna entre colocar ${originLetter} y ${destLetter} con cada clic de la rueda`}
      >
        Auto (👉 {nextSite === 'A' ? originLetter : destLetter})
      </Button>

      <Button
        size="xs"
        variant={wheelMode === 'A' ? 'primary' : 'secondary'}
        onClick={() => setWheelMode('A')}
        aria-pressed={wheelMode === 'A'}
        title={`Poner siempre ${originLetter} con la rueda del ratón`}
      >
        Fijar {originLetter}
      </Button>

      <Button
        size="xs"
        variant={wheelMode === 'B' ? 'danger' : 'secondary'}
        onClick={() => setWheelMode('B')}
        aria-pressed={wheelMode === 'B'}
        title={`Poner siempre ${destLetter} con la rueda del ratón`}
      >
        Fijar {destLetter}
      </Button>
    </div>
  </div>
);

