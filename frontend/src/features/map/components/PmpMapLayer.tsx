import React from 'react';
import { Marker, Polyline, Popup } from 'react-leaflet';
import L from 'leaflet';
import { PmpCpeBudgetResult, ValidatedSiteConfig } from '../../../types';
import { ValidIndexedCpe } from '../hooks/useSiteMap';
import {
  createPinIcon,
  getCpePinColor,
  getLinkPathOptions,
  getRadialLineColor,
} from '../utils/mapStyles';
import { NodePopupContent } from './NodePopupContent';

const AP_COLOR = '#2563eb';

interface PmpMapLayerProps {
  ap: ValidatedSiteConfig | null;
  validIndexedCpes: ValidIndexedCpe[];
  totalCpes: number;
  activeCpeId: string;
  cpeMetricsById: Map<string, PmpCpeBudgetResult>;
  setActiveCpeId: (id: string) => void;
  onApDragEnd: (latlng: L.LatLng) => void;
  onCpeDragEnd: (cpeId: string, latlng: L.LatLng) => void;
  onRemoveCpe: (cpeId: string) => void;
}

// Capa PMP Radial: pin de Estación Base, pines de CPEs y líneas radiales AP→CPE
export const PmpMapLayer: React.FC<PmpMapLayerProps> = ({
  ap,
  validIndexedCpes,
  totalCpes,
  activeCpeId,
  cpeMetricsById,
  setActiveCpeId,
  onApDragEnd,
  onCpeDragEnd,
  onRemoveCpe,
}) => {
  const apName = ap?.name.trim() || 'AP';

  return (
    <>
      {ap && (
        <Marker
          key="pmp_ap_marker"
          position={[ap.lat, ap.lon]}
          icon={createPinIcon('AP', AP_COLOR)}
          draggable
          eventHandlers={{ dragend: (e) => onApDragEnd((e.target as L.Marker).getLatLng()) }}
        >
          <Popup>
            <NodePopupContent
              title={`AP: ${ap.name.trim() || 'Estación Base (AP)'}`}
              titleColor="#1d4ed8"
              subtitle="Estación Base Multipunto (Sectorial)"
              lat={ap.lat}
              lon={ap.lon}
              heightLabel="Altura Torre AP"
              heightM={ap.height_m}
            />
          </Popup>
        </Marker>
      )}

      {validIndexedCpes.map(({ cpe, idx }) => {
        const letter = String.fromCharCode(66 + idx);
        const metric = cpeMetricsById.get(cpe.id);
        const pinColor = getCpePinColor(cpe.id === activeCpeId, metric);
        const canRemove = totalCpes > 1;

        return (
          <Marker
            key={`pmp_cpe_${cpe.id}`}
            position={[cpe.lat, cpe.lon]}
            icon={createPinIcon(letter, pinColor)}
            draggable
            eventHandlers={{
              click: () => setActiveCpeId(cpe.id),
              dragend: (e) => onCpeDragEnd(cpe.id, (e.target as L.Marker).getLatLng()),
            }}
          >
            <Popup>
              <NodePopupContent
                title={`CPE ${letter}: ${cpe.name.trim() || `Nodo ${letter}`}`}
                titleColor={pinColor}
                subtitle={<>Suscriptor Remoto &rarr; {apName}</>}
                lat={cpe.lat}
                lon={cpe.lon}
                heightLabel="Altura Torre"
                heightM={cpe.height_m}
                removeLabel={canRemove ? `Eliminar CPE (${letter})` : undefined}
                onRemove={canRemove ? () => onRemoveCpe(cpe.id) : undefined}
              >
                {metric && (
                  <div className="mt-1 pt-1 border-t border-slate-200 font-mono text-[11px]">
                    <div>Distancia: {metric.distancia_km.toFixed(2)} km</div>
                    <div>RX: {metric.nivel_rx_dbm.toFixed(1)} dBm</div>
                    <div>ITU-R: {metric.disponibilidad_itu_pct.toFixed(4)}%</div>
                  </div>
                )}
              </NodePopupContent>
            </Popup>
          </Marker>
        );
      })}

      {ap &&
        validIndexedCpes.map(({ cpe }) => {
          const isActive = cpe.id === activeCpeId;
          const color = getRadialLineColor(isActive, cpeMetricsById.get(cpe.id));
          return (
            <Polyline
              key={`pmp_radial_${cpe.id}`}
              positions={[
                [ap.lat, ap.lon],
                [cpe.lat, cpe.lon],
              ]}
              pathOptions={getLinkPathOptions(isActive, color, 0.82)}
              eventHandlers={{ click: () => setActiveCpeId(cpe.id) }}
            />
          );
        })}
    </>
  );
};

