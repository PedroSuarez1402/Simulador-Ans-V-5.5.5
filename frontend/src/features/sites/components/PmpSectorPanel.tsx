import React from 'react';
import { Check, ClipboardPaste, Copy, Plus } from 'lucide-react';
import { Badge, Button, Input, NumberStepper } from '../../../components/ui';
import { PmpBudgetResponse, PmpCpeNode, SiteConfig } from '../../../types';
import { PasteTarget } from '../hooks/useLinkHeader';
import { PmpCpeList } from './PmpCpeList';
import { UnifiedCoordinateInput } from './UnifiedCoordinateInput';

interface PmpSectorPanelProps {
  pmpAp: SiteConfig;
  pmpCpes: PmpCpeNode[];
  activeCpeId: string;
  pmpResults: PmpBudgetResponse | null;
  setPmpAp: (patch: Partial<SiteConfig>) => void;
  addPmpCpe: () => void;
  updatePmpCpe: (id: string, patch: Partial<PmpCpeNode>) => void;
  removePmpCpe: (id: string) => void;
  setActiveCpeId: (id: string) => void;
  nextCpeLetter: string;
  copiedTarget: string | null;
  handleCopyCoords: (lat: number | null | undefined, lon: number | null | undefined, targetId: string) => void;
  handlePmpApCoordsChange: (lat: number | null, lon: number | null) => void;
  handlePmpCpeCoordsChange: (cpeId: string, lat: number | null, lon: number | null) => void;
  openPasteModal: (target: PasteTarget) => void;
}

// Vista compacta Multipunto Radial (Inspector AP Base + Lista de suscriptores CPE)
export const PmpSectorPanel: React.FC<PmpSectorPanelProps> = ({
  pmpAp,
  pmpCpes,
  activeCpeId,
  pmpResults,
  setPmpAp,
  addPmpCpe,
  updatePmpCpe,
  removePmpCpe,
  setActiveCpeId,
  nextCpeLetter,
  copiedTarget,
  handleCopyCoords,
  handlePmpApCoordsChange,
  handlePmpCpeCoordsChange,
  openPasteModal,
}) => {
  return (
    <div className="max-w-[1920px] mx-auto px-3 py-1.5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-start">
        <div className="lg:col-span-5 bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              <span className="px-1.5 py-0.5 rounded bg-blue-600 dark:bg-sky-600 text-white text-[10px] font-mono font-bold shrink-0">
                AP
              </span>
              <Input
                type="text"
                variant="ghost"
                value={pmpAp.name}
                onChange={(e) => setPmpAp({ name: e.target.value })}
                placeholder="Estación Base (AP)"
                containerClassName="flex-1 min-w-0"
                className="py-0.5 text-xs truncate"
              />
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {pmpResults && (
                <Badge variant="info" size="xs" className="font-mono">
                  Prom {pmpResults.capacidad_promedio_mbps.toFixed(0)} Mbps
                </Badge>
              )}

              <Button
                variant="ghost"
                size="xs"
                onClick={() => handleCopyCoords(pmpAp.lat, pmpAp.lon, 'PMP_AP')}
                disabled={pmpAp.lat === null || pmpAp.lon === null}
                className="h-6 w-6 p-0"
                title={
                  pmpAp.lat !== null && pmpAp.lon !== null
                    ? 'Copiar coordenadas del AP'
                    : 'Sin coordenadas para copiar'
                }
              >
                {copiedTarget === 'PMP_AP' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-500" />
                )}
              </Button>

              <Button
                variant="ghost"
                size="xs"
                onClick={() => openPasteModal({ kind: 'PMP_AP', label: 'Estación Base (AP)' })}
                className="h-6 w-6 p-0"
                title="Pegar coordenadas para Estación Base AP"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-slate-500" />
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
            <UnifiedCoordinateInput
              label=""
              lat={pmpAp.lat}
              lon={pmpAp.lon}
              onApplyCoords={handlePmpApCoordsChange}
              placeholder="Lat, Lon AP (ej. 1.1275, -77.3135)"
              containerClassName="flex-1 min-w-[170px]"
              className="py-1 px-2 text-[11px] h-7"
            />
            <div className="flex items-center gap-1 shrink-0">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Torre
              </span>
              <NumberStepper
                compact
                unit="m"
                value={pmpAp.height_m}
                min={1}
                max={300}
                step={1}
                decrementTitle="Bajar 1 m"
                incrementTitle="Subir 1 m"
                onChange={(val) => setPmpAp({ height_m: val })}
                containerClassName="w-[122px]"
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                Suscriptores CPE
              </span>
              <Badge variant="neutral" size="xs" className="font-mono">
                {pmpCpes.length}
              </Badge>
            </div>

            <Button
              variant="outline"
              size="xs"
              onClick={() => addPmpCpe()}
              leftIcon={<Plus className="w-3 h-3" />}
              className="h-6 px-2"
              title="Añadir un nuevo suscriptor remoto CPE apuntando a la Estación Base AP"
            >
              <span>Agregar CPE ({nextCpeLetter})</span>
            </Button>
          </div>

          <PmpCpeList
            apName={pmpAp.name}
            pmpCpes={pmpCpes}
            activeCpeId={activeCpeId}
            pmpResults={pmpResults}
            copiedTarget={copiedTarget}
            setActiveCpeId={setActiveCpeId}
            updatePmpCpe={updatePmpCpe}
            removePmpCpe={removePmpCpe}
            handleCopyCoords={handleCopyCoords}
            handlePmpCpeCoordsChange={handlePmpCpeCoordsChange}
            openPasteModal={openPasteModal}
          />
        </div>
      </div>
    </div>
  );
};
