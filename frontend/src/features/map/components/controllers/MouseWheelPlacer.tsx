import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { WheelMode, WheelTarget } from '../../hooks/useSiteMap';

interface MouseWheelPlacerProps {
  targetMode: WheelMode;
  nextSite: WheelTarget;
  onPlacePoint: (site: WheelTarget, coords: { lat: number; lon: number }) => void;
}

// Captura el clic con la rueda central (button === 1) y lo convierte en coordenadas
export const MouseWheelPlacer: React.FC<MouseWheelPlacerProps> = ({
  targetMode,
  nextSite,
  onPlacePoint,
}) => {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();

    const handleMouseDown = (e: MouseEvent) => {
      if (e.button !== 1) return;
      e.preventDefault();
      e.stopPropagation();

      const rect = container.getBoundingClientRect();
      const latlng = map.containerPointToLatLng(
        L.point(e.clientX - rect.left, e.clientY - rect.top)
      );
      const site = targetMode === 'auto' ? nextSite : targetMode;
      onPlacePoint(site, {
        lat: Number(latlng.lat.toFixed(6)),
        lon: Number(latlng.lng.toFixed(6)),
      });
    };

    // Evita que el navegador abra el autoscroll o pestañas con el clic central
    const handleAuxClick = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault();
    };

    container.addEventListener('mousedown', handleMouseDown);
    container.addEventListener('auxclick', handleAuxClick);
    return () => {
      container.removeEventListener('mousedown', handleMouseDown);
      container.removeEventListener('auxclick', handleAuxClick);
    };
  }, [map, targetMode, nextSite, onPlacePoint]);

  return null;
};

