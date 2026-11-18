import { PtpHopEdge, PtpSiteNode, SiteConfig } from '../../types';

// Crea una configuración de sitio en blanco con altura de torre personalizable.
export function createBlankSite(heightM: number = 24.0): SiteConfig {
  return {
    name: '',
    lat: null,
    lon: null,
    height_m: heightM,
  };
}

// Proyecta la lista de nodos únicos al arreglo plano SiteConfig[] por compatibilidad.
export function nodesToSites(nodes: PtpSiteNode[]): SiteConfig[] {
  return nodes.map(({ name, lat, lon, height_m }) => ({
    name,
    lat,
    lon,
    height_m,
  }));
}

// Crea un nodo PTP con identificador único para grafos multi-salto ramificados.
export function createPtpSiteNode(
  index: number,
  custom?: Partial<PtpSiteNode>
): PtpSiteNode {
  return {
    id: custom?.id || `node_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
    name: custom?.name ?? '',
    lat: custom?.lat ?? null,
    lon: custom?.lon ?? null,
    height_m: custom?.height_m ?? 25.0,
  };
}

// Crea un salto explícito entre dos nodos PTP por sus identificadores.
export function createPtpHopEdge(
  index: number,
  fromNodeId: string,
  toNodeId: string,
  customId?: string
): PtpHopEdge {
  return {
    id: customId || `hop_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
    fromNodeId,
    toNodeId,
  };
}

// Normaliza y migra proyectos lineales (sites[]) o ramificados (nodes[] + hops[]) garantizando integridad del grafo.
export function normalizePtpGraph(
  rawSites?: SiteConfig[] | null,
  rawNodes?: PtpSiteNode[] | null,
  rawHops?: PtpHopEdge[] | null
): { nodes: PtpSiteNode[]; hops: PtpHopEdge[]; sites: SiteConfig[] } {
  let nodes: PtpSiteNode[] = [];

  if (Array.isArray(rawNodes) && rawNodes.length >= 2) {
    nodes = rawNodes.map((n, idx) => ({
      id: n?.id ? String(n.id) : `node_init_${idx}`,
      name: typeof n?.name === 'string' ? n.name : '',
      lat: typeof n?.lat === 'number' && Number.isFinite(n.lat) ? n.lat : null,
      lon: typeof n?.lon === 'number' && Number.isFinite(n.lon) ? n.lon : null,
      height_m: typeof n?.height_m === 'number' && Number.isFinite(n.height_m) ? n.height_m : 25.0,
    }));
  } else if (Array.isArray(rawSites) && rawSites.length >= 2) {
    nodes = rawSites.map((s, idx) => ({
      id: (s as any)?.id ? String((s as any).id) : `node_init_${idx}`,
      name: typeof s?.name === 'string' ? s.name : '',
      lat: typeof s?.lat === 'number' && Number.isFinite(s.lat) ? s.lat : null,
      lon: typeof s?.lon === 'number' && Number.isFinite(s.lon) ? s.lon : null,
      height_m: typeof s?.height_m === 'number' && Number.isFinite(s.height_m) ? s.height_m : 25.0,
    }));
  } else {
    nodes = [
      { id: 'node_init_0', ...createBlankSite(24.0) },
      { id: 'node_init_1', ...createBlankSite(30.0) },
    ];
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  let hops: PtpHopEdge[] = [];

  if (Array.isArray(rawHops) && rawHops.length >= 1) {
    hops = rawHops
      .filter(
        (h) =>
          h &&
          typeof h.fromNodeId === 'string' &&
          typeof h.toNodeId === 'string' &&
          h.fromNodeId !== h.toNodeId &&
          nodeIds.has(h.fromNodeId) &&
          nodeIds.has(h.toNodeId)
      )
      .map((h, idx) => ({
        id: h.id ? String(h.id) : `hop_init_${idx}`,
        fromNodeId: h.fromNodeId,
        toNodeId: h.toNodeId,
      }));
  }

  if (hops.length === 0) {
    hops = nodes.slice(0, -1).map((fromN, idx) => ({
      id: `hop_init_${idx}`,
      fromNodeId: fromN.id,
      toNodeId: nodes[idx + 1].id,
    }));
  }

  return { nodes, hops, sites: nodesToSites(nodes) };
}

// Resuelve los nodos origen y destino, índices y etiquetas alfabéticas para un salto dado.
export function getHopEndpoints(
  nodes: PtpSiteNode[],
  hops: PtpHopEdge[],
  hopIndex: number
): {
  hop: PtpHopEdge | undefined;
  fromNode: PtpSiteNode;
  toNode: PtpSiteNode;
  fromIdx: number;
  toIdx: number;
  fromLetter: string;
  toLetter: string;
} {
  const safeHopIdx = Math.max(0, Math.min(hopIndex, Math.max(0, hops.length - 1)));
  const hop = hops[safeHopIdx];
  let fromIdx = hop ? nodes.findIndex((n) => n.id === hop.fromNodeId) : 0;
  let toIdx = hop ? nodes.findIndex((n) => n.id === hop.toNodeId) : Math.min(1, nodes.length - 1);

  if (fromIdx < 0) fromIdx = 0;
  if (toIdx < 0 || toIdx === fromIdx) toIdx = fromIdx === 0 ? Math.min(1, nodes.length - 1) : 0;

  const fromNode = nodes[fromIdx] || { id: 'node_fallback_a', ...createBlankSite(24.0) };
  const toNode = nodes[toIdx] || { id: 'node_fallback_b', ...createBlankSite(30.0) };

  const fromLetter = fromIdx < 26 ? String.fromCharCode(65 + fromIdx) : `N${fromIdx + 1}`;
  const toLetter = toIdx < 26 ? String.fromCharCode(65 + toIdx) : `N${toIdx + 1}`;

  return { hop, fromNode, toNode, fromIdx, toIdx, fromLetter, toLetter };
}
