import React from 'react';
import { MapContainer, ZoomControl } from 'react-leaflet';
import { ResizableContainer } from '../../../components/ui';
import { getDetachedWorkspaceMode } from '../../../utils/workspaceTabSync';
import { useSiteMap } from '../hooks/useSiteMap';
import {
  DEFAULT_COLOMBIA_CENTER,
  DEFAULT_COLOMBIA_ZOOM,
} from '../utils/mapStyles';
import { LeafletResizer } from './controllers/LeafletResizer';
import { MapViewportController } from './controllers/MapViewportController';
import { MouseWheelPlacer } from './controllers/MouseWheelPlacer';
import { MapBaseLayers } from './MapBaseLayers';
import { MapHint, MapToast } from './MapOverlays';
import { MapToolbar } from './MapToolbar';
import { PmpMapLayer } from './PmpMapLayer';
import { PtpMapLayer } from './PtpMapLayer';

interface SiteMapProps {
  isDetached?: boolean;
}

// Orquestador presentacional del mapa interactivo (PTP / Multi-Salto y PMP Radial)
export const SiteMap: React.FC<SiteMapProps> = ({
  isDetached = Boolean(getDetachedWorkspaceMode()),
}) => {
  const {
    isPmp,
    setActiveHopIndex,
    removeSite,
    profile,
    validAp,
    pmpCpes,
    activeCpeId,
    setActiveCpeId,
    removePmpCpe,
    cpeMetricsById,
    wheelMode,
    setWheelMode,
    nextSite,
    wheelToast,
    originLetter,
    destLetter,
    validIndexedCpes,
    validPositions,
    ptpSiteMarkers,
    ptpHopLines,
    handlePlaceWithWheel,
    handleSiteDragEnd,
    handleApDragEnd,
    handleCpeDragEnd,
  } = useSiteMap();

  let summaryText: string;
  let summaryIsMetric = false;
  if (isPmp && validIndexedCpes.length > 0 && validAp) {
    summaryText = `AP → ${validIndexedCpes.length} CPE${validIndexedCpes.length > 1 ? 's' : ''}`;
    summaryIsMetric = true;
  } else if (profile?.distancia_total_km !== undefined && validPositions.length >= 2) {
    summaryText = `${profile.distancia_total_km.toFixed(2)} km`;
    summaryIsMetric = true;
  } else {
    summaryText =
      validPositions.length === 0
        ? 'Sin nodos ubicados'
        : `${validPositions.length} nodo(s) ubicado(s)`;
  }

  const mapViewport = (
    <ResizableContainer
      defaultHeight={480}
      minHeight={300}
      maxHeight={850}
      fillParent={isDetached}
    >
      <MapToast message={wheelToast} />
      <MapToolbar
        isPmp={isPmp}
        summaryText={summaryText}
        summaryIsMetric={summaryIsMetric}
        wheelMode={wheelMode}
        setWheelMode={setWheelMode}
        nextSite={nextSite}
        originLetter={originLetter}
        destLetter={destLetter}
      />
      <MapHint isPmp={isPmp} />

      <MapContainer
        center={validPositions.length > 0 ? validPositions[0] : DEFAULT_COLOMBIA_CENTER}
        zoom={validPositions.length > 0 ? 12 : DEFAULT_COLOMBIA_ZOOM}
        style={{ width: '100%', height: '100%' }}
        scrollWheelZoom={true}
        zoomControl={false}
      >
        <ZoomControl position="bottomright" />
        <LeafletResizer />
        <MapBaseLayers />
        <MapViewportController validPositions={validPositions} />
        <MouseWheelPlacer
          targetMode={wheelMode}
          nextSite={nextSite}
          onPlacePoint={handlePlaceWithWheel}
        />

        {!isPmp ? (
          <PtpMapLayer
            markers={ptpSiteMarkers}
            hopLines={ptpHopLines}
            setActiveHopIndex={setActiveHopIndex}
            onSiteDragEnd={handleSiteDragEnd}
            onRemoveSite={removeSite}
          />
        ) : (
          <PmpMapLayer
            ap={validAp}
            validIndexedCpes={validIndexedCpes}
            totalCpes={pmpCpes.length}
            activeCpeId={activeCpeId}
            cpeMetricsById={cpeMetricsById}
            setActiveCpeId={setActiveCpeId}
            onApDragEnd={handleApDragEnd}
            onCpeDragEnd={handleCpeDragEnd}
            onRemoveCpe={removePmpCpe}
          />
        )}
      </MapContainer>
    </ResizableContainer>
  );

  if (isDetached) {
    return mapViewport;
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-2xs">
      {mapViewport}
    </div>
  );
};
