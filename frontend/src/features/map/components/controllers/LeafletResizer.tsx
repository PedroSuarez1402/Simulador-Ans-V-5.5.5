import { useEffect } from 'react';
import { useMap } from 'react-leaflet';

// Fuerza a Leaflet a recalcular su tamaño cuando el contenedor cambia de dimensiones
export const LeafletResizer: React.FC = () => {
  const map = useMap();

  useEffect(() => {
    map.invalidateSize();
    const timers = [50, 200, 500].map((ms) => setTimeout(() => map.invalidateSize(), ms));

    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(map.getContainer());

    return () => {
      timers.forEach(clearTimeout);
      ro.disconnect();
    };
  }, [map]);

  return null;
};

