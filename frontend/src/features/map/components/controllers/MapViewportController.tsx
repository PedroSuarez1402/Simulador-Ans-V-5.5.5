import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';

interface MapViewportControllerProps {
  validPositions: [number, number][];
}

// Encuadra automáticamente el mapa según haya 0, 1 o varios nodos ubicados
export const MapViewportController: React.FC<MapViewportControllerProps> = ({ validPositions }) => {
  const map = useMap();
  const signature = validPositions.map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join('|');

  useEffect(() => {
    try {
      map.invalidateSize();
      if (validPositions.length === 0) return;
      if (validPositions.length === 1) {
        map.setView(validPositions[0], Math.max(map.getZoom(), 13));
        return;
      }
      map.fitBounds(L.latLngBounds(validPositions), { padding: [50, 50], maxZoom: 14 });
    } catch {
      // Ignorar errores durante la inicialización temprana de Leaflet
    }
  }, [signature, map]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
};

