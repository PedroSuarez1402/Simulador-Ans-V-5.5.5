import React, { useMemo, useEffect, useRef, useState, useCallback } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap, LayersControl } from 'react-leaflet';
import L from 'leaflet';
import { useLinkStore } from '../store/useLinkStore';
import { MapPin, Navigation, MousePointer, Mouse, Sparkles } from 'lucide-react';

// Generador de iconos HTML nítidos para sitios con letras A, B, C, D...
const createPinIcon = (label: string, color: string) => {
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
        box-shadow: 0 4px 12px rgba(0,0,0,0.6);
        cursor: grab;
      ">
        <span style="
          transform: rotate(45deg);
          font-weight: 800;
          font-size: 13px;
          font-family: sans-serif;
        ">${label}</span>
      </div>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 32],
    popupAnchor: [0, -32],
  });
};

const getSiteColor = (idx: number, total: number): string => {
  if (idx === 0) return '#0284c7'; // Azul (Origen A)
  if (idx === total - 1) return '#dc2626'; // Rojo (Destino final)
  return '#f59e0b'; // Ámbar/Naranja (Repetidor intermedio)
};

// Componente para forzar recálculo del tamaño del contenedor Leaflet (evita mapas grises o a medias)
function LeafletResizer() {
  const map = useMap();

  useEffect(() => {
    // Forzar redibujado en varios intervalos clave de montaje
    map.invalidateSize();
    const t1 = setTimeout(() => map.invalidateSize(), 50);
    const t2 = setTimeout(() => map.invalidateSize(), 200);
    const t3 = setTimeout(() => map.invalidateSize(), 500);

    // Observar cualquier cambio de tamaño del contenedor (flex, grid, tabs, etc.)
    const container = map.getContainer();
    const ro = new ResizeObserver(() => {
      map.invalidateSize();
    });
    ro.observe(container);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      ro.disconnect();
    };
  }, [map]);

  return null;
}

// Auto-ajustar vista del mapa al cambiar coordenadas con invalidateSize
function MapBoundsUpdater({ bounds }: { bounds: L.LatLngBoundsExpression }) {
  const map = useMap();
  useEffect(() => {
    try {
      map.invalidateSize();
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
    } catch {
      // Ignorar durante inicialización
    }
  }, [bounds, map]);
  return null;
}

// Controlador de Clic con la Rueda del Ratón (Middle Mouse Button, e.button === 1)
function MouseWheelPlacer({
  targetMode,
  nextSite,
  onPlacePoint,
}: {
  targetMode: 'auto' | 'A' | 'B';
  nextSite: 'A' | 'B';
  onPlacePoint: (site: 'A' | 'B', coords: { lat: number; lon: number }) => void;
}) {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();

    const handleMouseDown = (e: MouseEvent) => {
      // e.button === 1 es el clic físico de la rueda del ratón
      if (e.button === 1) {
        e.preventDefault();
        e.stopPropagation();

        const rect = container.getBoundingClientRect();
        const containerPoint = L.point(e.clientX - rect.left, e.clientY - rect.top);
        const latlng = map.containerPointToLatLng(containerPoint);

        const lat = Number(latlng.lat.toFixed(6));
        const lon = Number(latlng.lng.toFixed(6));

        const siteToPlace = targetMode === 'auto' ? nextSite : targetMode;
        onPlacePoint(siteToPlace, { lat, lon });
      }
    };

    const handleAuxClick = (e: MouseEvent) => {
      if (e.button === 1) {
        e.preventDefault();
      }
    };

    container.addEventListener('mousedown', handleMouseDown);
    container.addEventListener('auxclick', handleAuxClick);

    return () => {
      container.removeEventListener('mousedown', handleMouseDown);
      container.removeEventListener('auxclick', handleAuxClick);
    };
  }, [map, targetMode, nextSite, onPlacePoint]);

  return null;
}

export const SiteMap: React.FC = () => {
  const {
    siteA,
    siteB,
    setSiteA,
    setSiteB,
    sites,
    activeHopIndex,
    setActiveHopIndex,
    updateSite,
    profile,
    recalculateProfile,
  } = useLinkStore();

  const debounceTimer = useRef<number | null>(null);

  // Modo de asignación con la rueda del ratón: 'auto' (alterna A y B), 'A' fija A, 'B' fija B
  const [wheelMode, setWheelMode] = useState<'auto' | 'A' | 'B'>('auto');
  const [nextSite, setNextSite] = useState<'A' | 'B'>('A');
  const [wheelToast, setWheelToast] = useState<string | null>(null);

  const triggerDebouncedRecalculate = useCallback(() => {
    if (debounceTimer.current) {
      window.clearTimeout(debounceTimer.current);
    }
    debounceTimer.current = window.setTimeout(() => {
      recalculateProfile();
    }, 450);
  }, [recalculateProfile]);

  // Manejador central cuando se hace clic con la rueda del ratón
  const handlePlaceWithWheel = useCallback(
    (site: 'A' | 'B', coords: { lat: number; lon: number }) => {
      if (site === 'A') {
        setSiteA({ lat: coords.lat, lon: coords.lon });
        setWheelToast(`Sitio Origen colocado en ${coords.lat}, ${coords.lon}`);
        setNextSite('B'); // El próximo clic con rueda colocará B
      } else {
        setSiteB({ lat: coords.lat, lon: coords.lon });
        setWheelToast(`Sitio Destino colocado en ${coords.lat}, ${coords.lon}`);
        setNextSite('A'); // El próximo clic con rueda colocará A
      }

      triggerDebouncedRecalculate();

      // Ocultar mensaje tras 2.5s
      setTimeout(() => setWheelToast(null), 2500);
    },
    [setSiteA, setSiteB, triggerDebouncedRecalculate]
  );

  const allPositions = useMemo(() => {
    return sites.map((s) => [s.lat, s.lon] as [number, number]);
  }, [sites]);

  const bounds = useMemo(() => {
    return L.latLngBounds(allPositions);
  }, [allPositions]);

  return (
    <div className="relative w-full h-[440px] min-h-[440px] rounded-xl overflow-hidden border border-slate-800 bg-slate-950 shadow-xl flex flex-col">
      {/* Toast informativo al colocar con la rueda */}
      {wheelToast && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-[1500] bg-slate-900/95 text-white border border-sky-500/80 px-3.5 py-1.5 rounded-full shadow-2xl backdrop-blur-md text-xs font-semibold flex items-center gap-2 animate-fade-in">
          <Sparkles className="w-3.5 h-3.5 text-sky-400" />
          <span>{wheelToast}</span>
        </div>
      )}

      {/* Barra de herramientas flotante superior */}
      <div className="absolute top-2.5 left-2.5 right-14 z-[1000] flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        {/* Info general */}
        <div className="bg-slate-900/90 backdrop-blur-md px-3 py-1.5 rounded-lg border border-slate-700/80 text-xs text-slate-200 shadow-xl flex items-center gap-2.5 pointer-events-auto">
          <div className="flex items-center gap-1.5 font-bold text-sky-400">
            <Navigation className="w-3.5 h-3.5" />
            <span>Mapa 2D</span>
          </div>
          {profile?.distancia_total_km !== undefined && (
            <span className="font-mono text-slate-300">
              {profile.distancia_total_km.toFixed(2)} km
            </span>
          )}
        </div>

        {/* Selector de modo Rueda del Ratón */}
        <div className="bg-slate-900/90 backdrop-blur-md px-2.5 py-1 rounded-lg border border-slate-700/80 shadow-xl flex items-center gap-1.5 text-xs pointer-events-auto">
          <div className="flex items-center gap-1 text-[11px] text-slate-400 mr-1">
            <Mouse className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Clic Rueda:</span>
          </div>

          <button
            type="button"
            onClick={() => setWheelMode('auto')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
              wheelMode === 'auto'
                ? 'bg-amber-600 text-white font-bold'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
            title="Alterna entre colocar Sitio A y Sitio B con cada clic de la rueda"
          >
            Auto ({nextSite === 'A' ? '👉 A' : '👉 B'})
          </button>

          <button
            type="button"
            onClick={() => setWheelMode('A')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
              wheelMode === 'A'
                ? 'bg-sky-600 text-white font-bold'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
            title="Poner siempre Sitio A con la rueda del ratón"
          >
            Fijar A
          </button>

          <button
            type="button"
            onClick={() => setWheelMode('B')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
              wheelMode === 'B'
                ? 'bg-red-600 text-white font-bold'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
            title="Poner siempre Sitio B con la rueda del ratón"
          >
            Fijar B
          </button>
        </div>
      </div>

      {/* Hint inferior explicativo */}
      <div className="absolute bottom-2 left-2 z-[1000] bg-slate-950/85 backdrop-blur-sm px-2.5 py-1 rounded border border-slate-800 text-[10px] text-slate-400 flex items-center gap-1.5 pointer-events-none">
        <MousePointer className="w-3 h-3 text-amber-400" />
        <span>Clic con la <strong>rueda central</strong> para reubicar al instante o <strong>arrastra</strong> los pines</span>
      </div>

      <div className="w-full h-full flex-1">
        <MapContainer
          bounds={bounds}
          style={{ width: '100%', height: '100%', minHeight: '440px' }}
          zoom={12}
          scrollWheelZoom={true}
        >
          {/* Resizer automático para recalcular dimensiones de Leaflet */}
          <LeafletResizer />

          {/* Control de Capas */}
          <LayersControl position="topright">
            <LayersControl.BaseLayer checked name="OpenStreetMap">
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                maxZoom={19}
              />
            </LayersControl.BaseLayer>
            <LayersControl.BaseLayer name="CartoDB Positron">
              <TileLayer
                attribution='&copy; <a href="https://carto.com/">CARTO</a>'
                url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
                maxZoom={19}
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

          <MapBoundsUpdater bounds={bounds} />

          {/* Plugin para capturar clic con rueda de ratón */}
          <MouseWheelPlacer
            targetMode={wheelMode}
            nextSite={nextSite}
            onPlacePoint={handlePlaceWithWheel}
          />

          {/* Marcadores de Todos los Sitios en la Cadena (A, B, C, D...) */}
          {sites.map((s, idx) => {
            const letter = String.fromCharCode(65 + idx);
            const color = getSiteColor(idx, sites.length);
            const icon = createPinIcon(letter, color);
            const isFirst = idx === 0;
            const isLast = idx === sites.length - 1;
            const roleLabel = isFirst
              ? 'Extremo Inicial (Origen)'
              : isLast
              ? 'Extremo Final (Destino)'
              : `Repetidor Intermedio ${letter}`;

            return (
              <Marker
                key={`${idx}_${s.name}`}
                position={[s.lat, s.lon]}
                icon={icon}
                draggable={true}
                eventHandlers={{
                  dragend: (e: any) => {
                    const latlng = e.target?.getLatLng();
                    if (latlng) {
                      updateSite(idx, {
                        lat: Number(latlng.lat.toFixed(6)),
                        lon: Number(latlng.lng.toFixed(6)),
                      });
                      triggerDebouncedRecalculate();
                    }
                  },
                }}
              >
                <Popup>
                  <div className="text-slate-900 text-xs p-1">
                    <strong style={{ color }} className="font-bold block text-sm">
                      {letter}: {s.name}
                    </strong>
                    <span className="text-[10px] text-slate-500 uppercase font-semibold block">
                      {roleLabel}
                    </span>
                    <div className="mt-1 font-mono text-[11px]">Lat: {s.lat.toFixed(6)}°</div>
                    <div className="font-mono text-[11px]">Lon: {s.lon.toFixed(6)}°</div>
                    <div className="text-[11px]">
                      Altura Torre: <strong>{s.height_m} m</strong>
                    </div>
                    <div className="text-[10px] text-slate-500 italic mt-1">
                      * Arrastra este pin para ajustar ubicación en el mapa
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}

          {/* Líneas LOS para Cada Salto Consecutivo */}
          {sites.slice(0, sites.length - 1).map((_, hopIdx) => {
            const p1: [number, number] = [sites[hopIdx].lat, sites[hopIdx].lon];
            const p2: [number, number] = [sites[hopIdx + 1].lat, sites[hopIdx + 1].lon];
            const isActive = hopIdx === activeHopIndex;
            return (
              <Polyline
                key={`hop_line_${hopIdx}`}
                positions={[p1, p2]}
                pathOptions={{
                  color: isActive ? '#0284c7' : '#10b981',
                  weight: isActive ? 5 : 3,
                  opacity: isActive ? 1.0 : 0.75,
                  dashArray: isActive ? undefined : '6, 6',
                }}
                eventHandlers={{
                  click: () => setActiveHopIndex(hopIdx),
                }}
              />
            );
          })}
        </MapContainer>
      </div>
    </div>
  );
};
