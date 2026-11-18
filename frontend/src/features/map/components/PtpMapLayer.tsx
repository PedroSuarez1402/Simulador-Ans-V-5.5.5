import React from 'react';
import { Marker, Polyline, Popup } from 'react-leaflet';
import L from 'leaflet';
import { ResolvedPtpHopLine, ResolvedPtpMarker } from '../utils/mapGraphUtils';
import { createPinIcon, getLinkPathOptions } from '../utils/mapStyles';
import { NodePopupContent } from './NodePopupContent';

interface PtpMapLayerProps {
  markers: ResolvedPtpMarker[];
  hopLines: ResolvedPtpHopLine[];
  setActiveHopIndex: (idx: number) => void;
  onSiteDragEnd: (idx: number, latlng: L.LatLng) => void;
  onRemoveSite: (idx: number) => void;
}

// Capa presentacional PTP / Multi-Salto en Grafo: pines únicos y polilíneas pre-resueltas en useSiteMap
export const PtpMapLayer: React.FC<PtpMapLayerProps> = ({
  markers,
  hopLines,
  setActiveHopIndex,
  onSiteDragEnd,
  onRemoveSite,
}) => {
  return (
    <>
      {markers.map((marker) => (
        <Marker
          key={marker.key}
          position={[marker.lat, marker.lon]}
          icon={createPinIcon(marker.letter, marker.color)}
          draggable
          eventHandlers={{
            dragend: (e) => onSiteDragEnd(marker.idx, (e.target as L.Marker).getLatLng()),
          }}
        >
          <Popup>
            <NodePopupContent
              title={marker.title}
              titleColor={marker.color}
              subtitle={marker.roleSubtitle}
              lat={marker.lat}
              lon={marker.lon}
              heightLabel="Altura Torre"
              heightM={marker.heightM}
              footnote="* Arrastra este pin para ajustar ubicación en el mapa"
              removeLabel={marker.canRemove ? `Eliminar nodo (${marker.letter})` : undefined}
              onRemove={marker.canRemove ? () => onRemoveSite(marker.idx) : undefined}
            />
          </Popup>
        </Marker>
      ))}

      {hopLines.map((line) => (
        <Polyline
          key={line.key}
          positions={line.positions}
          pathOptions={getLinkPathOptions(line.isActive, line.isActive ? '#0284c7' : '#10b981')}
          eventHandlers={{ click: () => setActiveHopIndex(line.hopIdx) }}
        />
      ))}
    </>
  );
};
