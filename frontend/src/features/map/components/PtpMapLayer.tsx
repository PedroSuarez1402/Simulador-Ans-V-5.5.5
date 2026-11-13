import React from 'react';
import { Marker, Polyline, Popup } from 'react-leaflet';
import L from 'leaflet';
import { hasValidSiteCoords, SiteConfig } from '../../../types';
import { ValidIndexedSite } from '../hooks/useSiteMap';
import {
  createPinIcon,
  getLinkPathOptions,
  getSiteColor,
  getSiteRoleLabel,
} from '../utils/mapStyles';
import { NodePopupContent } from './NodePopupContent';

interface PtpMapLayerProps {
  sites: SiteConfig[];
  validIndexedSites: ValidIndexedSite[];
  activeHopIndex: number;
  setActiveHopIndex: (idx: number) => void;
  onSiteDragEnd: (idx: number, latlng: L.LatLng) => void;
  onRemoveSite: (idx: number) => void;
}

// Capa PTP / Multi-Salto: pines arrastrables por sitio y líneas entre saltos
export const PtpMapLayer: React.FC<PtpMapLayerProps> = ({
  sites,
  validIndexedSites,
  activeHopIndex,
  setActiveHopIndex,
  onSiteDragEnd,
  onRemoveSite,
}) => (
  <>
    {validIndexedSites.map(({ site, idx }) => {
      const letter = String.fromCharCode(65 + idx);
      const color = getSiteColor(idx, sites.length);
      const canRemove = sites.length > 2;

      return (
        <Marker
          key={`ptp_${idx}_${letter}`}
          position={[site.lat, site.lon]}
          icon={createPinIcon(letter, color)}
          draggable
          eventHandlers={{
            dragend: (e) => onSiteDragEnd(idx, (e.target as L.Marker).getLatLng()),
          }}
        >
          <Popup>
            <NodePopupContent
              title={`${letter}: ${site.name.trim() || `Sitio ${letter}`}`}
              titleColor={color}
              subtitle={getSiteRoleLabel(idx, sites.length, letter)}
              lat={site.lat}
              lon={site.lon}
              heightLabel="Altura Torre"
              heightM={site.height_m}
              footnote="* Arrastra este pin para ajustar ubicación en el mapa"
              removeLabel={canRemove ? `Eliminar nodo (${letter})` : undefined}
              onRemove={canRemove ? () => onRemoveSite(idx) : undefined}
            />
          </Popup>
        </Marker>
      );
    })}

    {sites.slice(0, -1).map((fromSite, hopIdx) => {
      const toSite = sites[hopIdx + 1];
      if (!hasValidSiteCoords(fromSite) || !hasValidSiteCoords(toSite)) return null;
      const isActive = hopIdx === activeHopIndex;

      return (
        <Polyline
          key={`hop_line_${hopIdx}`}
          positions={[
            [fromSite.lat, fromSite.lon],
            [toSite.lat, toSite.lon],
          ]}
          pathOptions={getLinkPathOptions(isActive, isActive ? '#0284c7' : '#10b981')}
          eventHandlers={{ click: () => setActiveHopIndex(hopIdx) }}
        />
      );
    })}
  </>
);

