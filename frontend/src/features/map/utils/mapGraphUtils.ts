import { getHopEndpoints } from '../../../store/helpers/linkStoreHelpers';
import { hasValidSiteCoords, PtpHopEdge, PtpSiteNode, ValidatedSiteConfig } from '../../../types';
import { getSiteColor, getSiteRoleLabel } from './mapStyles';

export type ValidIndexedSite = { site: PtpSiteNode & ValidatedSiteConfig; idx: number };

export interface ResolvedPtpMarker {
  key: string;
  idx: number;
  letter: string;
  title: string;
  roleSubtitle: string;
  color: string;
  lat: number;
  lon: number;
  heightM: number;
  canRemove: boolean;
}

export interface ResolvedPtpHopLine {
  key: string;
  hopIdx: number;
  isActive: boolean;
  positions: [[number, number], [number, number]];
}

// Construye los marcadores de nodos PTP únicos y detecta concentradores con >= 2 enlaces
export function buildPtpSiteMarkers(
  nodes: PtpSiteNode[],
  hops: PtpHopEdge[],
  activeHopIndex: number,
  validIndexedSites: ValidIndexedSite[]
): ResolvedPtpMarker[] {
  const activeEndpoints = getHopEndpoints(nodes, hops, activeHopIndex);
  return validIndexedSites.map(({ site, idx }) => {
    const letter = idx < 26 ? String.fromCharCode(65 + idx) : `N${idx + 1}`;
    const isActiveFrom = idx === activeEndpoints.fromIdx;
    const isActiveTo = idx === activeEndpoints.toIdx;
    const color = isActiveFrom
      ? '#0284c7'
      : isActiveTo
      ? '#dc2626'
      : getSiteColor(idx, nodes.length);
    const incidentCount = hops.filter(
      (h) => h.fromNodeId === site.id || h.toNodeId === site.id
    ).length;
    const roleSubtitle =
      incidentCount >= 2
        ? `Nodo Concentrador / Repetidor (${incidentCount} enlaces)`
        : getSiteRoleLabel(idx, nodes.length, letter);

    const resolvedHeightM = isActiveFrom
      ? activeEndpoints.fromNode.height_m
      : isActiveTo
      ? activeEndpoints.toNode.height_m
      : (hops.find((h) => h.fromNodeId === site.id)?.fromHeightM ??
        hops.find((h) => h.toNodeId === site.id)?.toHeightM ??
        site.height_m);

    return {
      key: site.id || `ptp_${idx}_${letter}`,
      idx,
      letter,
      title: `${letter}: ${site.name.trim() || `Sitio ${letter}`}`,
      roleSubtitle,
      color,
      lat: site.lat,
      lon: site.lon,
      heightM: resolvedHeightM,
      canRemove: nodes.length > 2,
    };
  });
}

// Construye las polilíneas explícitas de saltos PTP iterando sobre hops[]
export function buildPtpHopLines(
  nodes: PtpSiteNode[],
  hops: PtpHopEdge[],
  activeHopIndex: number
): ResolvedPtpHopLine[] {
  const lines: ResolvedPtpHopLine[] = [];
  hops.forEach((hop, hopIdx) => {
    const { fromNode, toNode } = getHopEndpoints(nodes, hops, hopIdx);
    if (!hasValidSiteCoords(fromNode) || !hasValidSiteCoords(toNode)) return;
    lines.push({
      key: hop.id || `hop_line_${hopIdx}`,
      hopIdx,
      isActive: hopIdx === activeHopIndex,
      positions: [
        [fromNode.lat, fromNode.lon],
        [toNode.lat, toNode.lon],
      ],
    });
  });
  return lines;
}
