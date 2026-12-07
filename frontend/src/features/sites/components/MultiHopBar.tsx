import React from 'react';
import { GitBranch, Link2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Button, Select } from '../../../components/ui';
import {
  areAllHopsValid,
  ChainProfileResponse,
  ChainRFBudgetResponse,
  PtpHopEdge,
  PtpSiteNode,
  SiteConfig,
} from '../../../types';
import { useMultiHopBar } from '../hooks/useMultiHopBar';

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

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
            {resolvedHops.map((h) => (
              <Button
                key={h.hopId}
                variant={h.isActive ? 'outline' : 'ghost'}
                size="xs"
                onClick={() => setActiveHopIndex(h.idx)}
                className={`h-6 px-2 rounded-md shrink-0 ${
                  h.isActive
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white border-slate-300 dark:border-sky-500/70 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                }`}
                title={`Salto ${h.idx + 1}: Nodo ${h.fromLetter} (${h.fromName}) ➔ Nodo ${h.toLetter} (${h.toName})`}
              >
                <span
                  className={`w-4 h-4 rounded text-[10px] font-mono flex items-center justify-center font-bold shrink-0 ${
                    h.isActive
                      ? 'bg-blue-600 dark:bg-sky-500 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {h.idx + 1}
                </span>
                <span
                  className={`truncate ${
                    hops.length > 2 && !h.isActive ? 'max-w-[115px]' : 'max-w-[175px]'
                  }`}
                >
                  {h.fromLetter}: {h.fromName} &rarr; {h.toLetter}: {h.toName}
                </span>
              </Button>
            ))}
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
                <Select
                  value={branchFromId}
                  onChange={(e) => setBranchFromId(e.target.value)}
                  options={nodeSelectOptions}
                  className="min-w-[175px] py-1"
                />
              </div>

              <span className="font-bold text-slate-400">&rarr;</span>

              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Destino:
                </span>
                <Select
                  value={branchToId}
                  onChange={(e) => setBranchToId(e.target.value)}
                  options={nodeSelectOptions}
                  className="min-w-[175px] py-1"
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
