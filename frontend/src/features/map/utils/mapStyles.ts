import L from 'leaflet';
import { PmpCpeBudgetResult } from '../../../types';

// Centro y zoom predeterminados sobre Colombia cuando no hay nodos ubicados
export const DEFAULT_COLOMBIA_CENTER: [number, number] = [4.65, -74.08];
export const DEFAULT_COLOMBIA_ZOOM = 6;

// Genera un pin HTML nítido con la letra del sitio (A, B, C, AP...)
export const createPinIcon = (label: string, color: string): L.DivIcon => {
  const fontSize = label.length > 1 ? '11px' : '13px';
  return L.divIcon({
    className: 'custom-pin-icon',
    html: `
      <div style="
        background: ${color};
        color: white;
        width: 32px;
        height: 32px;
        border-radius: 50% 50% 50% 0;
        transform: rotate(-45deg);
        display: flex;
        align-items: center;
        justify-content: center;
        border: 2px solid #ffffff;
        box-shadow: 0 4px 12px rgba(0,0,0,0.55);
        cursor: grab;
      ">
        <span style="
          transform: rotate(45deg);
          font-weight: 800;
          font-size: ${fontSize};
          font-family: sans-serif;
          letter-spacing: -0.02em;
        ">${label}</span>
      </div>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 32],
    popupAnchor: [0, -32],
  });
};

// Color del pin PTP: azul origen, rojo destino final, ámbar repetidor
export const getSiteColor = (idx: number, total: number): string => {
  if (idx === 0) return '#0284c7';
  if (idx === total - 1) return '#dc2626';
  return '#f59e0b';
};

// Etiqueta de rol del sitio dentro de la cadena multi-salto
export const getSiteRoleLabel = (idx: number, total: number, letter: string): string => {
  if (idx === 0) return 'Extremo Inicial (Origen)';
  if (idx === total - 1) return 'Extremo Final (Destino)';
  return `Repetidor Intermedio ${letter}`;
};

// Color del pin CPE según selección y estado de línea de vista
export const getCpePinColor = (isActive: boolean, metric?: PmpCpeBudgetResult): string => {
  if (isActive) return '#dc2626';
  if (metric?.estado_los === 'OBSTRUIDO') return '#b91c1c';
  if (metric?.estado_los === 'ADVERTENCIA_FRESNEL') return '#d97706';
  return '#059669';
};

// Color de la línea radial AP→CPE según selección y estado de línea de vista
export const getRadialLineColor = (isActive: boolean, metric?: PmpCpeBudgetResult): string => {
  if (metric?.estado_los === 'OBSTRUIDO') return '#dc2626';
  if (isActive) return '#0284c7';
  if (metric?.estado_los === 'ADVERTENCIA_FRESNEL') return '#f59e0b';
  return metric ? '#10b981' : '#64748b';
};

// Estilo de polilínea: sólida y gruesa si está activa, punteada si no
export const getLinkPathOptions = (isActive: boolean, color: string, idleOpacity = 0.75) => ({
  color,
  weight: isActive ? 5 : 3,
  opacity: isActive ? 1.0 : idleOpacity,
  dashArray: isActive ? undefined : '6, 6',
});

// Redondea un LatLng de Leaflet a 6 decimales (~10 cm de precisión)
export const roundLatLng = (latlng: L.LatLng): { lat: number; lon: number } => ({
  lat: Number(latlng.lat.toFixed(6)),
  lon: Number(latlng.lng.toFixed(6)),
});

