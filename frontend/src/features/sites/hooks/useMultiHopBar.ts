import { useEffect, useMemo, useState } from 'react';
import { getHopEndpoints } from '../../../store/helpers/linkStoreHelpers';
import { PtpHopEdge, PtpSiteNode, SiteConfig } from '../../../types';

export interface ResolvedHopDisplay {
  hopId: string;
  idx: number;
  fromLetter: string;
  toLetter: string;
  fromName: string;
  toName: string;
  isActive: boolean;
}

interface UseMultiHopBarParams {
  nodes: PtpSiteNode[];
  hops: PtpHopEdge[];
  activeHopIndex: number;
  addBranchedHop: (
    fromNodeId: string | 'NEW',
    toNodeId: string | 'NEW',
    customNewSite?: Partial<SiteConfig>
  ) => void;
}

// Controlador de estado y resolución de nodos para la barra Multi-Salto y bifurcaciones
export const useMultiHopBar = ({
  nodes,
  hops,
  activeHopIndex,
  addBranchedHop,
}: UseMultiHopBarParams) => {
  const [showBranchForm, setShowBranchForm] = useState(false);
  const [branchFromId, setBranchFromId] = useState<string>('NEW');
  const [branchToId, setBranchToId] = useState<string>(nodes[0]?.id || 'NEW');

  const nextNodeLetter =
    nodes.length < 26 ? String.fromCharCode(65 + nodes.length) : `N${nodes.length + 1}`;

  useEffect(() => {
    if (!nodes.some((n) => n.id === branchToId) && branchToId !== 'NEW') {
      setBranchToId(nodes[0]?.id || 'NEW');
    }
    if (!nodes.some((n) => n.id === branchFromId) && branchFromId !== 'NEW') {
      setBranchFromId('NEW');
    }
  }, [nodes, branchFromId, branchToId]);

  const nodeSelectOptions = useMemo(
    () => [
      ...nodes.map((node, idx) => {
        const letter = idx < 26 ? String.fromCharCode(65 + idx) : `N${idx + 1}`;
        const labelName = node.name.trim() || `Sitio ${letter}`;
        return {
          value: node.id,
          label: `Nodo ${letter}: ${labelName}`,
        };
      }),
      {
        value: 'NEW',
        label: `+ Crear Nuevo Nodo (${nextNodeLetter})`,
      },
    ],
    [nodes, nextNodeLetter]
  );

  const resolvedHops = useMemo<ResolvedHopDisplay[]>(
    () =>
      hops.map((hop, idx) => {
        const { fromNode, toNode, fromLetter, toLetter } = getHopEndpoints(nodes, hops, idx);
        return {
          hopId: hop.id || String(idx),
          idx,
          fromLetter,
          toLetter,
          fromName: fromNode.name.trim() || `Sitio ${fromLetter}`,
          toName: toNode.name.trim() || `Sitio ${toLetter}`,
          isActive: idx === activeHopIndex,
        };
      }),
    [nodes, hops, activeHopIndex]
  );

  const canConnectBranch = !(branchFromId !== 'NEW' && branchFromId === branchToId);

  const handleConfirmBranch = () => {
    if (!canConnectBranch) return;
    addBranchedHop(branchFromId, branchToId);
    setShowBranchForm(false);
  };

  return {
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
  };
};
