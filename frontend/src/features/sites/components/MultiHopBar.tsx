import React from 'react';
import { AlertTriangle, GitBranch, Link2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Button, DropdownSelect } from '../../../components/ui';
import {
  areAllHopsValid,
  ChainProfileResponse,
  ChainRFBudgetResponse,
  PtpHopEdge,
  PtpSiteNode,
  SiteConfig,
} from '../../../types';
import { useMultiHopBar } from '../hooks/useMultiHopBar';
import { useLinkStore } from '../../../store/useLinkStore';

interface MultiHopBarProps {
  nodes: PtpSiteNode[];
  hops: PtpHopEdge[];
  activeHopIndex: number;
  addSite: (customSite?: Partial<SiteConfig>) => void;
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
  rightSlot?: React.ReactNode;
}

// Cinta horizontal única de saltos lineales/ramificados con métricas E2E compactas
export const MultiHopBar: React.FC<MultiHopBarProps> = ({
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
  rightSlot,
}) => {
  const pendingHopsProgress = useLinkStore((s) => s.pendingHopsProgress);
  const chainError = useLinkStore((s) => s.chainError);
  const {
    showBranchForm,
    setShowBranchForm,
    branchFromId,
    setBranchFromId,
    branchToId,
    setBranchToId,
    nextNodeLetter,
    nodeSelectOptions,
    resolvedHops,
    canConnectBranch,
    handleConfirmBranch,
  } = useMultiHopBar({ nodes, hops, activeHopIndex, addBranchedHop });

  return (
    <div className="w-full">
      <div className="max-w-[1920px] mx-auto px-3 py-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1 shrink-0">
            <Link2 className="w-3 h-3 text-slate-500 dark:text-sky-400" />
            <span className="hidden sm:inline">Saltos</span>
          </span>

          <div className="min-w-[120px] max-w-[260px] flex-1">
            <DropdownSelect<number>
              ariaLabel="Seleccionar salto activo"
              headerLabel={`Saltos del proyecto (${hops.length})`}
              value={activeHopIndex}
              onChange={(val) => setActiveHopIndex(val)}
              className="w-full"
              options={resolvedHops.map((h) => ({
                value: h.idx,
                badge: (
                  <span
                    className={`w-5 h-5 rounded text-[10px] font-mono font-bold flex items-center justify-center ${
                      h.isActive
                        ? 'bg-blue-600 dark:bg-sky-500 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {h.idx + 1}
                  </span>
                ),
                label: (
                  <span className="flex items-center gap-1.5 truncate">
                    <span className="font-mono text-[10px] font-bold text-blue-700 dark:text-sky-400">
                      {h.fromLetter}
                    </span>
                    <span className="truncate">{h.fromName}</span>
                    <span className="text-slate-400">&rarr;</span>
                    <span className="font-mono text-[10px] font-bold text-rose-600 dark:text-rose-400">
                      {h.toLetter}
                    </span>
                    <span className="truncate">{h.toName}</span>
                  </span>
                ),
              }))}
              renderValue={() => {
                const active = resolvedHops[activeHopIndex];
                if (!active) return <span>Seleccionar salto</span>;
                return (
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-sky-950/70 text-blue-700 dark:text-sky-300 border border-blue-200/80 dark:border-sky-800/60 font-mono text-[10px] font-bold shrink-0">
                      {active.idx + 1}/{hops.length}
                    </span>
                    <span className="truncate text-[11px] font-semibold">
                      {active.fromLetter}: {active.fromName} &rarr; {active.toLetter}: {active.toName}
                    </span>
                  </span>
                );
              }}
              title={
                resolvedHops[activeHopIndex]
                  ? `Salto ${resolvedHops[activeHopIndex].idx + 1}: ${resolvedHops[activeHopIndex].fromLetter} (${resolvedHops[activeHopIndex].fromName}) ➔ ${resolvedHops[activeHopIndex].toLetter} (${resolvedHops[activeHopIndex].toName})`
                  : 'Seleccionar salto activo'
              }
            />
          </div>

          <div className="flex items-center gap-1 shrink-0 border-l border-slate-200 dark:border-slate-800 pl-1.5">
            <Button
              variant="outline"
              size="xs"
              onClick={() => addSite()}
              leftIcon={<Plus className="w-3 h-3" />}
              className="h-6 px-2"
              title="Añadir un nuevo punto consecutivo al final del último salto"
            >
              <span>Salto {nextNodeLetter}</span>
            </Button>

            <Button
              variant={showBranchForm ? 'secondary' : 'ghost'}
              size="xs"
              onClick={() => setShowBranchForm((prev) => !prev)}
              leftIcon={<GitBranch className="w-3 h-3" />}
              className="h-6 px-2"
              title="Conectar cualquier nodo existente o nuevo para crear ramificaciones (ej. E ➔ A, F ➔ E)"
            >
              <span className="hidden md:inline">Bifurcar</span>
            </Button>

            {hops.length > 1 && (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => removeHop(activeHopIndex)}
                leftIcon={<Trash2 className="w-3 h-3" />}
                className="h-6 px-1.5 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                title={`Eliminar Salto ${activeHopIndex + 1} sin afectar otras ramas`}
              />
            )}
          </div>

          {pendingHopsProgress && (
            <div
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/70 border border-sky-200 dark:border-sky-800/70 text-[10px] font-medium text-sky-700 dark:text-sky-300 shrink-0"
            >
              <span className="w-2.5 h-2.5 border-2 border-sky-600 dark:border-sky-400 border-t-transparent rounded-full animate-spin shrink-0" />
              <span>
                Calculando saltos pendientes ({pendingHopsProgress.current}/{pendingHopsProgress.total})...
              </span>
            </div>
          )}

          {!pendingHopsProgress && chainError && (
            <button
              type="button"
              onClick={() => recalculateChain()}
              title={`${chainError} — Haz clic para reintentar saltos pendientes`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-800/70 text-[10px] font-medium text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors shrink-0"
            >
              <AlertTriangle className="w-3 h-3 shrink-0" />
              <span>GIS ocupado · Reintentar saltos</span>
            </button>
          )}

          {hops.length > 1 && (
            <div className="hidden xl:flex items-center gap-1.5 bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800 text-[11px] font-mono shrink-0">
              <span className="text-slate-500 font-sans">E2E:</span>
              <strong className="text-slate-800 dark:text-slate-200">
                {hops.length}H/{nodes.length}N
              </strong>
              {chainProfile?.distancia_total_cadena_km !== undefined && (
                <>
                  <span className="text-slate-300 dark:text-slate-700">&middot;</span>
                  <strong className="text-slate-900 dark:text-white">
                    {chainProfile.distancia_total_cadena_km.toFixed(1)} km
                  </strong>
                </>
              )}
              {chainBudget && (
                <>
                  <span className="text-slate-300 dark:text-slate-700">&middot;</span>
                  <strong
                    className={
                      chainBudget.cumple_99_99_global
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }
                  >
                    {chainBudget.disponibilidad_acumulada_pct.toFixed(3)}%
                  </strong>
                  <span className="text-slate-300 dark:text-slate-700">&middot;</span>
                  <strong className="text-blue-700 dark:text-sky-400">
                    {chainBudget.capacidad_cuello_botella_mbps}M
                  </strong>
                </>
              )}
              <Button
                variant="ghost"
                size="xs"
                onClick={() => recalculateChain()}
                disabled={!areAllHopsValid(nodes, hops)}
                isLoading={loadingChain}
                leftIcon={<RefreshCw className="w-3 h-3" />}
                className="h-5 px-1 ml-0.5"
                title="Recalcular métricas de todos los saltos de la red"
              >
                E2E
              </Button>
            </div>
          )}
        </div>

        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>

      {showBranchForm && (
        <div className="bg-slate-100/90 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 px-3 py-1.5">
          <div className="max-w-[1920px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                <GitBranch className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                <span>Conectar Salto / Ramificación:</span>
              </span>

              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Origen:
                </span>
                <DropdownSelect<string>
                  ariaLabel="Nodo origen de bifurcación"
                  value={branchFromId}
                  onChange={setBranchFromId}
                  options={nodeSelectOptions}
                  triggerClassName="min-w-[185px] text-[11px]"
                />
              </div>

              <span className="font-bold text-slate-400">&rarr;</span>

              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Destino:
                </span>
                <DropdownSelect<string>
                  ariaLabel="Nodo destino de bifurcación"
                  value={branchToId}
                  onChange={setBranchToId}
                  options={nodeSelectOptions}
                  triggerClassName="min-w-[185px] text-[11px]"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {!canConnectBranch && (
                <span className="text-[11px] text-rose-600 dark:text-rose-400 mr-1">
                  Elige dos nodos distintos
                </span>
              )}
              <Button variant="ghost" size="xs" onClick={() => setShowBranchForm(false)}>
                Cancelar
              </Button>
              <Button variant="primary" size="xs" disabled={!canConnectBranch} onClick={handleConfirmBranch}>
                Conectar Salto
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
