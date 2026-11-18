import React from 'react';
import { Check, ClipboardPaste, Copy } from 'lucide-react';
import { Button, Input, NumberStepper } from '../../../components/ui';
import {
  ChainProfileResponse,
  ChainRFBudgetResponse,
  PtpHopEdge,
  PtpSiteNode,
  SiteConfig,
} from '../../../types';
import { PasteTarget } from '../hooks/useLinkHeader';
import { MultiHopBar } from './MultiHopBar';
import { UnifiedCoordinateInput } from './UnifiedCoordinateInput';

interface PtpSitesPanelProps {
  siteA: SiteConfig;
  siteB: SiteConfig;
  setSiteA: (patch: Partial<SiteConfig>) => void;
  setSiteB: (patch: Partial<SiteConfig>) => void;
  nodes: PtpSiteNode[];
  hops: PtpHopEdge[];
  activeHopIndex: number;
  addSite: () => void;
  addBranchedHop: (
    fromNodeId: string | 'NEW',
    toNodeId: string | 'NEW',
    customNewSite?: Partial<SiteConfig>
  ) => void;
  removeHop: (hopIdOrIndex: string | number) => void;
  setActiveHopIndex: (idx: number) => void;
  chainBudget: ChainRFBudgetResponse | null;
  chainProfile: ChainProfileResponse | null;
  recalculateChain: () => void;
  loadingChain: boolean;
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

// Vista de configuración de nodos Punto a Punto y redes Multi-Salto (lineales y ramificadas)
export const PtpSitesPanel: React.FC<PtpSitesPanelProps> = ({
  siteA,
  siteB,
  setSiteA,
  setSiteB,
  nodes,
  hops,
  activeHopIndex,
  addSite,
  addBranchedHop,
  removeHop,
  setActiveHopIndex,
  chainBudget,
  chainProfile,
  recalculateChain,
  loadingChain,
  originLetter,
  destLetter,
  copiedTarget,
  handleCopyCoords,
  handleSiteCoordsChange,
  openPasteModal,
}) => {
  return (
    <>
      <MultiHopBar
        nodes={nodes}
        hops={hops}
        activeHopIndex={activeHopIndex}
        addSite={addSite}
        addBranchedHop={addBranchedHop}
        removeHop={removeHop}
        setActiveHopIndex={setActiveHopIndex}
        chainBudget={chainBudget}
        chainProfile={chainProfile}
        recalculateChain={recalculateChain}
        loadingChain={loadingChain}
      />

      <div className="max-w-7xl mx-auto px-4 py-3">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-950/70 border border-gray-200 dark:border-slate-800 rounded-xl p-3 flex flex-col gap-2 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 flex-1 mr-2">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  {originLetter}
                </span>
                <Input
                  type="text"
                  variant="ghost"
                  value={siteA.name}
                  onChange={(e) => setSiteA({ name: e.target.value })}
                  placeholder={`Nombre Nodo ${originLetter} (ej. Torre Principal)`}
                />
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => handleCopyCoords(siteA.lat, siteA.lon, 'PTP_A')}
                  disabled={siteA.lat === null || siteA.lon === null}
                  leftIcon={
                    copiedTarget === 'PTP_A' ? (
                      <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )
                  }
                  title={
                    siteA.lat !== null && siteA.lon !== null
                      ? 'Copiar coordenadas al portapapeles'
                      : 'Sin coordenadas para copiar'
                  }
                >
                  <span>{copiedTarget === 'PTP_A' ? 'Copiado' : 'Copiar Coords'}</span>
                </Button>

                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => openPasteModal({ kind: 'PTP_A', label: `Sitio ${originLetter}` })}
                  leftIcon={<ClipboardPaste className="w-3 h-3" />}
                >
                  <span>Pegar Coords</span>
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <UnifiedCoordinateInput
                lat={siteA.lat}
                lon={siteA.lon}
                onApplyCoords={(lat, lon) => handleSiteCoordsChange('A', lat, lon)}
                containerClassName="col-span-2"
              />
              <NumberStepper
                label="Altura Torre (m)"
                layout="split"
                value={siteA.height_m}
                min={1}
                max={300}
                step={1}
                decrementTitle="Bajar 1 m"
                incrementTitle="Subir 1 m"
                onChange={(val) => setSiteA({ height_m: val })}
              />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-950/70 border border-gray-200 dark:border-slate-800 rounded-xl p-3 flex flex-col gap-2 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 flex-1 mr-2">
                <span className="w-5 h-5 rounded-full bg-rose-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  {destLetter}
                </span>
                <Input
                  type="text"
                  variant="ghost"
                  value={siteB.name}
                  onChange={(e) => setSiteB({ name: e.target.value })}
                  placeholder={`Nombre Nodo ${destLetter} (ej. Sede Remota)`}
                  className="focus:border-rose-600"
                />
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => handleCopyCoords(siteB.lat, siteB.lon, 'PTP_B')}
                  disabled={siteB.lat === null || siteB.lon === null}
                  leftIcon={
                    copiedTarget === 'PTP_B' ? (
                      <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )
                  }
                  title={
                    siteB.lat !== null && siteB.lon !== null
                      ? 'Copiar coordenadas al portapapeles'
                      : 'Sin coordenadas para copiar'
                  }
                >
                  <span>{copiedTarget === 'PTP_B' ? 'Copiado' : 'Copiar Coords'}</span>
                </Button>

                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => openPasteModal({ kind: 'PTP_B', label: `Sitio ${destLetter}` })}
                  leftIcon={<ClipboardPaste className="w-3 h-3" />}
                >
                  <span>Pegar Coords</span>
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <UnifiedCoordinateInput
                lat={siteB.lat}
                lon={siteB.lon}
                onApplyCoords={(lat, lon) => handleSiteCoordsChange('B', lat, lon)}
                containerClassName="col-span-2"
              />
              <NumberStepper
                label="Altura Torre (m)"
                layout="split"
                value={siteB.height_m}
                min={1}
                max={300}
                step={1}
                decrementTitle="Bajar 1 m"
                incrementTitle="Subir 1 m"
                onChange={(val) => setSiteB({ height_m: val })}
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
