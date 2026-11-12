import React from 'react';
import { SiteConfig, RFBudgetResponse, TopologyMode } from '../../../types';
import {
  GeoPreviewData,
  MultiHopSummaryData,
  PmpSummaryData,
} from '../hooks/useReportModal';
import { ReportSingleHopPreview } from './ReportSingleHopPreview';
import { ReportMultiHopPreview } from './ReportMultiHopPreview';
import { ReportPmpPreview } from './ReportPmpPreview';

export interface ReportSitePreviewCardsProps {
  topologyMode?: TopologyMode;
  reportScope?: 'single' | 'chain';
  hasMultipleLinks?: boolean;
  siteA: SiteConfig;
  siteB: SiteConfig;
  displaySiteAName: string;
  displaySiteBName: string;
  geoPreview: GeoPreviewData;
  budget: RFBudgetResponse | null;
  multiHopSummary?: MultiHopSummaryData | null;
  pmpSummary?: PmpSummaryData | null;
}

export const ReportSitePreviewCards: React.FC<ReportSitePreviewCardsProps> = ({
  topologyMode = 'PTP_MULTIHOP',
  reportScope = 'single',
  hasMultipleLinks = false,
  siteA,
  siteB,
  displaySiteAName,
  displaySiteBName,
  geoPreview,
  budget,
  multiHopSummary,
  pmpSummary,
}) => {
  // Estrategia 1: Punto a Multipunto (PMP) en alcance de todo el sector
  if (topologyMode === 'PMP' && reportScope === 'chain' && pmpSummary) {
    return <ReportPmpPreview summary={pmpSummary} />;
  }

  // Estrategia 2: Multi-Salto (Cadena de saltos A-B, B-C, C-D...) en alcance de toda la cadena
  if (
    topologyMode === 'PTP_MULTIHOP' &&
    reportScope === 'chain' &&
    hasMultipleLinks &&
    multiHopSummary &&
    multiHopSummary.totalHops > 1
  ) {
    return <ReportMultiHopPreview summary={multiHopSummary} />;
  }

  // Estrategia 3: Enlace único puntual (PTP simple o salto individual seleccionado)
  return (
    <ReportSingleHopPreview
      siteA={siteA}
      siteB={siteB}
      displaySiteAName={displaySiteAName}
      displaySiteBName={displaySiteBName}
      geoPreview={geoPreview}
      budget={budget}
    />
  );
};
