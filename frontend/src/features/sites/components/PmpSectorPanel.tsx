import React from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Plus,
  Trash2,
} from 'lucide-react';
import { Badge, Button, Input, NumberStepper } from '../../../components/ui';
import { hasValidCpeCoords } from '../../../store/useLinkStore';
import { PmpBudgetResponse, PmpCpeNode, SiteConfig } from '../../../types';
import { PasteTarget } from '../hooks/useLinkHeader';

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
  handlePmpApCoordInput: (field: 'lat' | 'lon', rawValue: string) => void;
  handlePmpCpeCoordInput: (cpeId: string, field: 'lat' | 'lon', rawValue: string) => void;
  openPasteModal: (target: PasteTarget) => void;
}

// Vista de configuración Multipunto Radial (AP Fijo -> Lista en Acordeón de CPEs)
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
  handlePmpApCoordInput,
  handlePmpCpeCoordInput,
  openPasteModal,
}) => {
  return (
    <div className="max-w-7xl mx-auto px-4 py-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-5 bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-col gap-2.5 shadow-sm">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white text-[11px] font-bold tracking-wide shrink-0">
                AP
              </span>
              <div className="flex-1 min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-sky-400 block">
                  Estación Base (AP)
                </span>
                <Input
                  type="text"
                  variant="ghost"
                  value={pmpAp.name}
                  onChange={(e) => setPmpAp({ name: e.target.value })}
                  placeholder="Nombre Estación Base (ej. Cerro Principal AP)"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                variant="secondary"
                size="xs"
                onClick={() => handleCopyCoords(pmpAp.lat, pmpAp.lon, 'PMP_AP')}
                disabled={pmpAp.lat === null || pmpAp.lon === null}
                leftIcon={
                  copiedTarget === 'PMP_AP' ? (
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )
                }
                title={
                  pmpAp.lat !== null && pmpAp.lon !== null
                    ? 'Copiar coordenadas al portapapeles'
                    : 'Sin coordenadas para copiar'
                }
              >
                <span>{copiedTarget === 'PMP_AP' ? 'Copiado' : 'Copiar Coords'}</span>
              </Button>

              <Button
                variant="secondary"
                size="xs"
                onClick={() => openPasteModal({ kind: 'PMP_AP', label: 'Estación Base (AP)' })}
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
              label="Latitud AP (°)"
              value={pmpAp.lat ?? ''}
              placeholder="En blanco"
              onChange={(e) => handlePmpApCoordInput('lat', e.target.value)}
              className="py-1"
            />
            <Input
              type="number"
              step="0.000001"
              mono
              label="Longitud AP (°)"
              value={pmpAp.lon ?? ''}
              placeholder="En blanco"
              onChange={(e) => handlePmpApCoordInput('lon', e.target.value)}
              className="py-1"
            />
            <NumberStepper
              label="Altura Torre AP (m)"
              layout="split"
              value={pmpAp.height_m}
              min={1}
              max={300}
              step={1}
              decrementTitle="Bajar 1 m"
              incrementTitle="Subir 1 m"
              onChange={(val) => setPmpAp({ height_m: val })}
            />
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span>Nodo central del sector. Todos los CPEs apuntan hacia este AP.</span>
            {pmpResults && (
              <span className="font-mono font-semibold text-blue-700 dark:text-sky-400 shrink-0 ml-2">
                Prom: {pmpResults.capacidad_promedio_mbps.toFixed(0)} Mbps
              </span>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-col gap-2.5 shadow-sm">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                CPEs (Suscriptores)
              </span>
              <Badge variant="neutral" className="font-mono font-bold rounded px-2 py-0.5">
                {pmpCpes.length} nodo{pmpCpes.length === 1 ? '' : 's'}
              </Badge>
            </div>

            <Button
              variant="primary"
              size="xs"
              onClick={() => addPmpCpe()}
              leftIcon={<Plus className="w-3.5 h-3.5" />}
              className="px-2.5 py-1 rounded-lg"
              title="Añadir un nuevo suscriptor remoto CPE apuntando a la Estación Base AP"
            >
              <span>Agregar CPE (Nodo {nextCpeLetter})</span>
            </Button>
          </div>

          <div className="max-h-[260px] overflow-y-auto pr-1 flex flex-col gap-2">
            {pmpCpes.map((cpe, idx) => {
              const letter = String.fromCharCode(66 + idx);
              const isActive = cpe.id === activeCpeId;
              const cpeMetric = pmpResults?.results.find((r) => r.cpe_id === cpe.id);
              const validCoords = hasValidCpeCoords(cpe);

              return (
                <div
                  key={cpe.id}
                  className={`rounded-xl border transition-colors ${
                    isActive
                      ? 'bg-slate-50 dark:bg-slate-900 border-blue-500 dark:border-sky-600 shadow-xs'
                      : 'bg-white dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div
                    onClick={() => setActiveCpeId(cpe.id)}
                    className="px-3 py-2 flex items-center justify-between gap-2 cursor-pointer select-none"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {isActive ? (
                        <ChevronDown className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <span
                        className={`w-5 h-5 rounded-full text-white text-[11px] font-bold flex items-center justify-center shrink-0 ${
                          isActive ? 'bg-rose-600' : 'bg-slate-600 dark:bg-slate-700'
                        }`}
                      >
                        {letter}
                      </span>
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {cpe.name.trim() || `Nodo ${letter}`}
                      </span>
                      <span className="text-[10px] text-slate-400 hidden sm:inline">
                        &rarr; {pmpAp.name.trim() || 'AP'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      {cpeMetric ? (
                        <>
                          <span className="text-[11px] font-mono bg-white dark:bg-slate-950 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                            {cpeMetric.distancia_km.toFixed(2)} km
                          </span>
                          <Badge
                            variant={
                              cpeMetric.estado_los === 'DESPEJADO'
                                ? 'success'
                                : cpeMetric.estado_los === 'ADVERTENCIA_FRESNEL'
                                ? 'warning'
                                : 'danger'
                            }
                            className="font-mono px-1.5 py-0.5 rounded text-[11px]"
                          >
                            {cpeMetric.nivel_rx_dbm.toFixed(1)} dBm
                          </Badge>
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold ${
                              cpeMetric.cumple_99_99
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {cpeMetric.disponibilidad_itu_pct.toFixed(3)}%
                          </span>
                        </>
                      ) : (
                        <span className="text-[10px] italic text-slate-400">
                          {validCoords ? 'Pendiente cálculo' : 'Sin coordenadas'}
                        </span>
                      )}

                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopyCoords(cpe.lat, cpe.lon, cpe.id);
                        }}
                        disabled={cpe.lat === null || cpe.lon === null}
                        leftIcon={
                          copiedTarget === cpe.id ? (
                            <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )
                        }
                        title={
                          cpe.lat !== null && cpe.lon !== null
                            ? 'Copiar coordenadas de este CPE'
                            : 'Sin coordenadas para copiar'
                        }
                      >
                        <span className="hidden md:inline">
                          {copiedTarget === cpe.id ? 'Copiado' : 'Copiar'}
                        </span>
                      </Button>

                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          openPasteModal({
                            kind: 'PMP_CPE',
                            cpeId: cpe.id,
                            label: cpe.name.trim() || `CPE Nodo ${letter}`,
                          });
                        }}
                        leftIcon={<ClipboardPaste className="w-3 h-3" />}
                        title="Pegar coordenadas para este CPE"
                      >
                        <span className="hidden md:inline">Pegar</span>
                      </Button>

                      {pmpCpes.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={(e) => {
                            e.stopPropagation();
                            removePmpCpe(cpe.id);
                          }}
                          className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                          title="Eliminar este CPE del sector"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {isActive && (
                    <div className="px-3 pb-3 pt-1.5 border-t border-slate-200/80 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <Input
                        type="text"
                        label="Nombre Suscriptor"
                        containerClassName="sm:col-span-4"
                        value={cpe.name}
                        onChange={(e) => updatePmpCpe(cpe.id, { name: e.target.value })}
                        placeholder={`Nodo ${letter} (ej. Sede Cliente)`}
                        className="py-1"
                      />
                      <Input
                        type="number"
                        step="0.000001"
                        mono
                        label="Latitud (°)"
                        containerClassName="sm:col-span-3"
                        value={cpe.lat ?? ''}
                        placeholder="En blanco"
                        onChange={(e) => handlePmpCpeCoordInput(cpe.id, 'lat', e.target.value)}
                        className="py-1"
                      />
                      <Input
                        type="number"
                        step="0.000001"
                        mono
                        label="Longitud (°)"
                        containerClassName="sm:col-span-3"
                        value={cpe.lon ?? ''}
                        placeholder="En blanco"
                        onChange={(e) => handlePmpCpeCoordInput(cpe.id, 'lon', e.target.value)}
                        className="py-1"
                      />
                      <Input
                        type="number"
                        min="1"
                        max="300"
                        step="0.5"
                        mono
                        label="Torre (m)"
                        containerClassName="sm:col-span-2"
                        value={cpe.height_m}
                        onChange={(e) =>
                          updatePmpCpe(cpe.id, {
                            height_m: Math.max(1, parseFloat(e.target.value) || 1),
                          })
                        }
                        className="text-center py-1 px-1.5"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
