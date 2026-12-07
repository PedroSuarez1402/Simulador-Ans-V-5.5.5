import React from 'react';
import { Check, ChevronDown, ChevronRight, ClipboardPaste, Copy, Trash2 } from 'lucide-react';
import { Badge, Button, Input, NumberStepper } from '../../../components/ui';
import { hasValidCpeCoords } from '../../../store/useLinkStore';
import { PmpBudgetResponse, PmpCpeNode } from '../../../types';
import { PasteTarget } from '../hooks/useLinkHeader';
import { UnifiedCoordinateInput } from './UnifiedCoordinateInput';

interface PmpCpeListProps {
  apName: string;
  pmpCpes: PmpCpeNode[];
  activeCpeId: string;
  pmpResults: PmpBudgetResponse | null;
  copiedTarget: string | null;
  setActiveCpeId: (id: string) => void;
  updatePmpCpe: (id: string, patch: Partial<PmpCpeNode>) => void;
  removePmpCpe: (id: string) => void;
  handleCopyCoords: (lat: number | null | undefined, lon: number | null | undefined, targetId: string) => void;
  handlePmpCpeCoordsChange: (cpeId: string, lat: number | null, lon: number | null) => void;
  openPasteModal: (target: PasteTarget) => void;
}

// Lista compacta tipo CAD de suscriptores CPE del sector Multipunto
export const PmpCpeList: React.FC<PmpCpeListProps> = ({
  apName,
  pmpCpes,
  activeCpeId,
  pmpResults,
  copiedTarget,
  setActiveCpeId,
  updatePmpCpe,
  removePmpCpe,
  handleCopyCoords,
  handlePmpCpeCoordsChange,
  openPasteModal,
}) => {
  return (
    <div className="max-h-[144px] overflow-y-auto pr-0.5 flex flex-col gap-1">
      {pmpCpes.map((cpe, idx) => {
        const letter = String.fromCharCode(66 + idx);
        const isActive = cpe.id === activeCpeId;
        const cpeMetric = pmpResults?.results.find((r) => r.cpe_id === cpe.id);
        const validCoords = hasValidCpeCoords(cpe);

        return (
          <div
            key={cpe.id}
            className={`rounded-md border transition-colors ${
              isActive
                ? 'bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-sky-600/80'
                : 'bg-white dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div
              onClick={() => setActiveCpeId(cpe.id)}
              className="px-2 py-1 flex items-center justify-between gap-2 cursor-pointer select-none"
            >
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                {isActive ? (
                  <ChevronDown className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
                <span
                  className={`w-4 h-4 rounded text-white text-[10px] font-mono font-bold flex items-center justify-center shrink-0 ${
                    isActive ? 'bg-rose-600' : 'bg-slate-500 dark:bg-slate-700'
                  }`}
                >
                  {letter}
                </span>
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {cpe.name.trim() || `Nodo ${letter}`}
                </span>
                <span className="text-[10px] text-slate-400 hidden sm:inline truncate">
                  &rarr; {apName.trim() || 'AP'}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {cpeMetric ? (
                  <>
                    <span className="text-[10px] font-mono bg-white dark:bg-slate-950 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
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
                      size="xs"
                      className="font-mono"
                    >
                      {cpeMetric.nivel_rx_dbm.toFixed(1)} dBm
                    </Badge>
                    <span
                      className={`text-[10px] font-mono font-bold px-1 ${
                        cpeMetric.cumple_99_99
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {cpeMetric.disponibilidad_itu_pct.toFixed(2)}%
                    </span>
                  </>
                ) : (
                  <span className="text-[10px] italic text-slate-400 pr-1">
                    {validCoords ? 'Pendiente' : 'Sin coords'}
                  </span>
                )}

                <Button
                  variant="ghost"
                  size="xs"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCopyCoords(cpe.lat, cpe.lon, cpe.id);
                  }}
                  disabled={cpe.lat === null || cpe.lon === null}
                  className="h-6 w-6 p-0"
                  title={
                    cpe.lat !== null && cpe.lon !== null
                      ? 'Copiar coordenadas de este CPE'
                      : 'Sin coordenadas para copiar'
                  }
                >
                  {copiedTarget === cpe.id ? (
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3 text-slate-500" />
                  )}
                </Button>

                <Button
                  variant="ghost"
                  size="xs"
                  onClick={(e) => {
                    e.stopPropagation();
                    openPasteModal({
                      kind: 'PMP_CPE',
                      cpeId: cpe.id,
                      label: cpe.name.trim() || `CPE Nodo ${letter}`,
                    });
                  }}
                  className="h-6 w-6 p-0"
                  title="Pegar coordenadas para este CPE"
                >
                  <ClipboardPaste className="w-3 h-3 text-slate-500" />
                </Button>

                {pmpCpes.length > 1 && (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={(e) => {
                      e.stopPropagation();
                      removePmpCpe(cpe.id);
                    }}
                    className="h-6 w-6 p-0 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                    title="Eliminar este CPE del sector"
                  >
                    <Trash2 className="w-3 h-3" />
                  </Button>
                )}
              </div>
            </div>

            {isActive && (
              <div className="px-2 pb-1.5 pt-1 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                <Input
                  type="text"
                  value={cpe.name}
                  onChange={(e) => updatePmpCpe(cpe.id, { name: e.target.value })}
                  placeholder={`Nombre CPE ${letter}`}
                  containerClassName="flex-1 min-w-[110px]"
                  className="py-1 px-2 text-[11px] h-7"
                />
                <UnifiedCoordinateInput
                  label=""
                  lat={cpe.lat}
                  lon={cpe.lon}
                  onApplyCoords={(lat, lon) => handlePmpCpeCoordsChange(cpe.id, lat, lon)}
                  placeholder="Lat, Lon"
                  containerClassName="w-full sm:w-[200px] shrink-0"
                  className="py-1 px-2 text-[11px] h-7"
                />
                <NumberStepper
                  compact
                  unit="m"
                  value={cpe.height_m}
                  min={1}
                  max={300}
                  step={0.5}
                  decrementTitle="Bajar 0.5 m"
                  incrementTitle="Subir 0.5 m"
                  onChange={(val) => updatePmpCpe(cpe.id, { height_m: val })}
                  containerClassName="w-[122px] shrink-0"
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
