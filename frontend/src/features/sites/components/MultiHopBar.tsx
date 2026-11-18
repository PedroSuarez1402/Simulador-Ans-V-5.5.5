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
}

// Barra presentacional de gestión de saltos lineales y ramificados (grafo de nodos y enlaces PTP)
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
    <div className="max-w-7xl mx-auto px-4 pt-2.5 pb-1.5 flex flex-col gap-2 border-b border-slate-200 dark:border-slate-800/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1 mr-1">
            <Link2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
            <span>Saltos:</span>
          </span>

          {resolvedHops.map((h) => (
            <Button
              key={h.hopId}
              variant={h.isActive ? 'primary' : 'secondary'}
              size="xs"
              onClick={() => setActiveHopIndex(h.idx)}
              className="px-3 py-1 rounded-lg"
              title={`Salto ${h.idx + 1}: Nodo ${h.fromLetter} (${h.fromName}) ➔ Nodo ${h.toLetter} (${h.toName})`}
            >
              <span
                className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center font-bold ${
                  h.isActive
                    ? 'bg-white text-blue-700'
                    : 'bg-slate-300 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {h.idx + 1}
              </span>
              <span>
                {h.fromLetter}: {h.fromName} ➔ {h.toLetter}: {h.toName}
              </span>
            </Button>
          ))}

          <Button
            variant="secondary"
            size="xs"
            onClick={() => addSite()}
            leftIcon={<Plus className="w-3.5 h-3.5" />}
            className="px-2.5 py-1 rounded-lg"
            title="Añadir un nuevo punto consecutivo al final del último salto"
          >
            <span>Añadir Salto ({nextNodeLetter})</span>
          </Button>

          <Button
            variant={showBranchForm ? 'primary' : 'secondary'}
            size="xs"
            onClick={() => setShowBranchForm((prev) => !prev)}
            leftIcon={<GitBranch className="w-3.5 h-3.5" />}
            className="px-2.5 py-1 rounded-lg"
            title="Conectar cualquier nodo existente o nuevo para crear ramificaciones (ej. E ➔ A, F ➔ E)"
          >
            <span>+ Bifurcar / Conectar Nodos</span>
          </Button>

          {hops.length > 1 && (
            <Button
              variant="secondary"
              size="xs"
              onClick={() => removeHop(activeHopIndex)}
              leftIcon={<Trash2 className="w-3 h-3" />}
              className="px-2 py-1 rounded-lg"
              title="Eliminar este salto de la topología sin afectar otras ramas"
            >
              <span>Quitar Salto {activeHopIndex + 1}</span>
            </Button>
          )}
        </div>

        {hops.length > 1 && (
          <div className="flex items-center gap-3 text-xs flex-wrap bg-slate-50 dark:bg-slate-950/90 px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
            <div className="flex items-center gap-1 text-slate-600 dark:text-slate-300 font-mono">
              <span className="text-slate-500 font-sans">Red Total:</span>
              <strong className="text-blue-700 dark:text-sky-300 font-bold">
                {hops.length} saltos ({nodes.length} nodos)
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
              disabled={!areAllHopsValid(nodes, hops)}
              isLoading={loadingChain}
              leftIcon={<RefreshCw className="w-3 h-3" />}
              title="Recalcular métricas de todos los saltos de la red"
            >
              <span>E2E</span>
            </Button>
          </div>
        )}
      </div>

      {showBranchForm && (
        <div className="bg-blue-50/70 dark:bg-sky-950/35 border border-blue-200 dark:border-sky-800/80 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-blue-900 dark:text-sky-300 flex items-center gap-1">
              <GitBranch className="w-3.5 h-3.5" />
              <span>Conectar Salto / Ramificación:</span>
            </span>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Origen:
              </span>
              <Select
                value={branchFromId}
                onChange={(e) => setBranchFromId(e.target.value)}
                options={nodeSelectOptions}
                className="min-w-[180px] py-1"
              />
            </div>

            <span className="font-bold text-blue-600 dark:text-sky-400">➔</span>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Destino:
              </span>
              <Select
                value={branchToId}
                onChange={(e) => setBranchToId(e.target.value)}
                options={nodeSelectOptions}
                className="min-w-[180px] py-1"
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {!canConnectBranch && (
              <span className="text-[11px] text-rose-600 dark:text-rose-400 mr-1">
                Elige dos nodos distintos
              </span>
            )}
            <Button variant="secondary" size="xs" onClick={() => setShowBranchForm(false)}>
              Cancelar
            </Button>
            <Button variant="primary" size="xs" disabled={!canConnectBranch} onClick={handleConfirmBranch}>
              Conectar Salto
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
