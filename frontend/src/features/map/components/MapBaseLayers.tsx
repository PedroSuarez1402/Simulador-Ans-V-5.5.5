import React from 'react';
import { LayersControl, TileLayer } from 'react-leaflet';

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const TOPO_ATTRIBUTION =
  'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, SRTM | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a>';

// Selector de capas base: OpenStreetMap, relieve topográfico y satélite Esri
export const MapBaseLayers: React.FC = () => (
  <LayersControl position="topright">
    <LayersControl.BaseLayer checked name="OpenStreetMap">
      <TileLayer
        attribution={OSM_ATTRIBUTION}
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={17}
      />
    </LayersControl.BaseLayer>
    <LayersControl.BaseLayer name="OpenTopoMap (Relieve)">
      <TileLayer
        attribution={TOPO_ATTRIBUTION}
        url="https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png"
        maxZoom={17}
      />
    </LayersControl.BaseLayer>
    <LayersControl.BaseLayer name="Satélite Esri">
      <TileLayer
        attribution="Tiles &copy; Esri"
        url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
        maxZoom={18}
      />
    </LayersControl.BaseLayer>
  </LayersControl>
);

