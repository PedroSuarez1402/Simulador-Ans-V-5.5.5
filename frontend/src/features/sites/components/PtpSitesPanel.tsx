import React from 'react';
import { Check, ClipboardPaste, Copy } from 'lucide-react';
import { Button, Input, NumberStepper } from '../../../components/ui';
import { SiteConfig } from '../../../types';
import { PasteTarget } from '../hooks/useLinkHeader';
import { UnifiedCoordinateInput } from './UnifiedCoordinateInput';

interface PtpSitesPanelProps {
  siteA: SiteConfig;
  siteB: SiteConfig;
  setSiteA: (patch: Partial<SiteConfig>) => void;
  setSiteB: (patch: Partial<SiteConfig>) => void;
  originLetter: string;
  destLetter: string;
  copiedTarget: string | null;
  handleCopyCoords: (
    lat: number | null | undefined,
    lon: number | null | undefined,
    targetId: string
  ) => void;
  handleSiteCoordsChange: (site: 'A' | 'B', lat: number | null, lon: number | null) => void;
  openPasteModal: (target: PasteTarget) => void;
}

// Inspector inline de extremos activos (Origen ⇄ Destino) en formato CAD de una fila por nodo
export const PtpSitesPanel: React.FC<PtpSitesPanelProps> = ({
  siteA,
  siteB,
  setSiteA,
  setSiteB,
  originLetter,
  destLetter,
  copiedTarget,
  handleCopyCoords,
  handleSiteCoordsChange,
  openPasteModal,
}) => {
  const renderSiteRow = (
    site: SiteConfig,
    letter: string,
    roleKey: 'A' | 'B',
    targetId: 'PTP_A' | 'PTP_B',
    badgeClass: string,
    onChangeName: (name: string) => void,
    onChangeHeight: (height_m: number) => void
  ) => (
    <div className="bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1 flex flex-wrap sm:flex-nowrap items-center gap-1.5">
      <span
        className={`w-5 h-5 rounded text-white text-[11px] font-bold font-mono flex items-center justify-center shrink-0 ${badgeClass}`}
      >
        {letter}
      </span>

      <Input
        type="text"
        variant="ghost"
        value={site.name}
        onChange={(e) => onChangeName(e.target.value)}
        placeholder={`Nombre Nodo ${letter}`}
        title={site.name || `Nombre Nodo ${letter}`}
        containerClassName="flex-1 min-w-[110px]"
        className="py-0.5 text-xs truncate"
      />

      <UnifiedCoordinateInput
        label=""
        lat={site.lat}
        lon={site.lon}
        onApplyCoords={(lat, lon) => handleSiteCoordsChange(roleKey, lat, lon)}
        placeholder="Lat, Lon (ej. 1.1275, -77.3135)"
        containerClassName="w-full sm:w-[190px] shrink-0"
        className="py-1 px-2 text-[11px] h-7"
      />

      <div className="flex items-center gap-0.5 shrink-0">
        <Button
          variant="ghost"
          size="xs"
          onClick={() => handleCopyCoords(site.lat, site.lon, targetId)}
          disabled={site.lat === null || site.lon === null}
          className="h-7 w-7 p-0"
          title={
            site.lat !== null && site.lon !== null
              ? 'Copiar coordenadas al portapapeles'
              : 'Sin coordenadas para copiar'
          }
        >
          {copiedTarget === targetId ? (
            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Copy className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          )}
        </Button>

        <Button
          variant="ghost"
          size="xs"
          onClick={() => openPasteModal({ kind: targetId, label: `Sitio ${letter}` })}
          className="h-7 w-7 p-0"
          title={`Pegar coordenadas (decimal o DMS) en Sitio ${letter}`}
        >
          <ClipboardPaste className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
        </Button>
      </div>

      <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-slate-200 dark:border-slate-800">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 hidden md:inline">
          Torre
        </span>
        <NumberStepper
          compact
          unit="m"
          value={site.height_m}
          min={1}
          max={300}
          step={1}
          decrementTitle="Bajar 1 m"
          incrementTitle="Subir 1 m"
          onChange={onChangeHeight}
          containerClassName="w-[122px]"
        />
      </div>
    </div>
  );

  return (
    <div className="max-w-[1920px] mx-auto px-3 py-1.5">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
        {renderSiteRow(
          siteA,
          originLetter,
          'A',
          'PTP_A',
          'bg-blue-600 dark:bg-sky-600',
          (name) => setSiteA({ name }),
          (height_m) => setSiteA({ height_m })
        )}
        {renderSiteRow(
          siteB,
          destLetter,
          'B',
          'PTP_B',
          'bg-rose-600',
          (name) => setSiteB({ name }),
          (height_m) => setSiteB({ height_m })
        )}
      </div>
    </div>
  );
};
