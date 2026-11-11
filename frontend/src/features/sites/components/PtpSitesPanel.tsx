import React from 'react';
import { Check, ClipboardPaste, Copy, Link2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Button, Input, NumberStepper } from '../../../components/ui';
import {
  areAllSitesValid,
  ChainProfileResponse,
  ChainRFBudgetResponse,
  SiteConfig,
} from '../../../types';
import { PasteTarget } from '../hooks/useLinkHeader';

interface PtpSitesPanelProps {
  siteA: SiteConfig;
  siteB: SiteConfig;
  setSiteA: (patch: Partial<SiteConfig>) => void;
  setSiteB: (patch: Partial<SiteConfig>) => void;
  sites: SiteConfig[];
  activeHopIndex: number;
  addSite: () => void;
  removeSite: (idx: number) => void;
  setActiveHopIndex: (idx: number) => void;
  chainBudget: ChainRFBudgetResponse | null;
  chainProfile: ChainProfileResponse | null;
  recalculateChain: () => void;
  loadingChain: boolean;
  originLetter: string;
  destLetter: string;
  copiedTarget: string | null;
  handleCopyCoords: (lat: number | null | undefined, lon: number | null | undefined, targetId: string) => void;
  handleCoordinateInput: (site: 'A' | 'B', field: 'lat' | 'lon', rawValue: string) => void;
  openPasteModal: (target: PasteTarget) => void;
}

// Vista de configuración de nodos Punto a Punto y cadena Multi-Salto (A -> B -> C)
export const PtpSitesPanel: React.FC<PtpSitesPanelProps> = ({
  siteA,
  siteB,
  setSiteA,
  setSiteB,
  sites,
  activeHopIndex,
  addSite,
  removeSite,
  setActiveHopIndex,
  chainBudget,
  chainProfile,
  recalculateChain,
  loadingChain,
  originLetter,
  destLetter,
  copiedTarget,
  handleCopyCoords,
  handleCoordinateInput,
  openPasteModal,
}) => {
  return (
    <>
      <div className="max-w-7xl mx-auto px-4 pt-2.5 pb-1 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800/60">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1 mr-1">
            <Link2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
            <span>Saltos:</span>
          </span>
          {sites.slice(0, sites.length - 1).map((_, idx) => {
            const fromLetter = String.fromCharCode(65 + idx);
            const toLetter = String.fromCharCode(65 + idx + 1);
            const fromName = sites[idx]?.name?.trim() || `Sitio ${fromLetter}`;
            const toName = sites[idx + 1]?.name?.trim() || `Sitio ${toLetter}`;
            const isActive = idx === activeHopIndex;
            return (
              <Button
                key={idx}
                variant={isActive ? 'primary' : 'secondary'}
                size="xs"
                onClick={() => setActiveHopIndex(idx)}
                className="px-3 py-1 rounded-lg"
              >
                <span
                  className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center font-bold ${
                    isActive
                      ? 'bg-white text-blue-700'
                      : 'bg-slate-300 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {idx + 1}
                </span>
                <span>
                  {fromName} ➔ {toName}
                </span>
              </Button>
            );
          })}

          <Button
            variant="secondary"
            size="xs"
            onClick={() => addSite()}
            leftIcon={<Plus className="w-3.5 h-3.5" />}
            className="px-2.5 py-1 rounded-lg"
            title="Añadir un nuevo punto consecutivo a la cadena (Salto consecutivo)"
          >
            <span>Añadir Salto ({String.fromCharCode(65 + sites.length)})</span>
          </Button>

          {sites.length > 2 && (
            <Button
              variant="secondary"
              size="xs"
              onClick={() => removeSite(activeHopIndex + 1)}
              leftIcon={<Trash2 className="w-3 h-3" />}
              className="px-2 py-1 rounded-lg"
              title="Eliminar el extremo destino de este salto y compactar la cadena"
            >
              <span>Quitar Salto {activeHopIndex + 1}</span>
            </Button>
          )}
        </div>

        {sites.length > 2 && (
          <div className="flex items-center gap-3 text-xs flex-wrap bg-slate-50 dark:bg-slate-950/90 px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
            <div className="flex items-center gap-1 text-slate-600 dark:text-slate-300 font-mono">
              <span className="text-slate-500 font-sans">Cadena Total:</span>
              <strong className="text-blue-700 dark:text-sky-300 font-bold">
                {sites.length - 1} saltos ({sites.length} sitios)
              </strong>
            </div>
            {chainProfile?.distancia_total_cadena_km !== undefined && (
              <div className="flex items-center gap-1 font-mono text-slate-700 dark:text-slate-300">
                <span className="text-slate-500 font-sans">Dist. Acum:</span>
                <strong className="text-slate-900 dark:text-white font-bold">
                  {chainProfile.distancia_total_cadena_km.toFixed(2)} km
                </strong>
              </div>
            )}
            {chainBudget && (
              <>
                <div className="flex items-center gap-1 font-mono text-slate-700 dark:text-slate-300">
                  <span className="text-slate-500 font-sans">Disp. E2E:</span>
                  <strong
                    className={
                      chainBudget.cumple_99_99_global
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }
                  >
                    {chainBudget.disponibilidad_acumulada_pct.toFixed(4)}%
                  </strong>
                </div>
                <div className="flex items-center gap-1 font-mono text-slate-700 dark:text-slate-300">
                  <span className="text-slate-500 font-sans">Cuello Botella:</span>
                  <strong className="text-blue-700 dark:text-sky-400 font-bold">
                    {chainBudget.capacidad_cuello_botella_mbps} Mbps
                  </strong>
                </div>
              </>
            )}
            <Button
              variant="secondary"
              size="xs"
              onClick={() => recalculateChain()}
              disabled={!areAllSitesValid(sites)}
              isLoading={loadingChain}
              leftIcon={<RefreshCw className="w-3 h-3" />}
              title="Recalcular métricas de toda la cadena multi-salto"
            >
              <span>E2E</span>
            </Button>
          </div>
        )}
      </div>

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
              <Input
                type="number"
                step="0.000001"
                mono
                label="Latitud (°)"
                value={siteA.lat ?? ''}
                placeholder="En blanco"
                onChange={(e) => handleCoordinateInput('A', 'lat', e.target.value)}
                className="py-1"
              />
              <Input
                type="number"
                step="0.000001"
                mono
                label="Longitud (°)"
                value={siteA.lon ?? ''}
                placeholder="En blanco"
                onChange={(e) => handleCoordinateInput('A', 'lon', e.target.value)}
                className="py-1"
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
              <Input
                type="number"
                step="0.000001"
                mono
                label="Latitud (°)"
                value={siteB.lat ?? ''}
                placeholder="En blanco"
                onChange={(e) => handleCoordinateInput('B', 'lat', e.target.value)}
                className="py-1"
              />
              <Input
                type="number"
                step="0.000001"
                mono
                label="Longitud (°)"
                value={siteB.lon ?? ''}
                placeholder="En blanco"
                onChange={(e) => handleCoordinateInput('B', 'lon', e.target.value)}
                className="py-1"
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
