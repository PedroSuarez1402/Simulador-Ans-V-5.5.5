import React, { useMemo, useEffect, useRef, useState, useCallback } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  useMap,
  LayersControl,
} from 'react-leaflet';
import L from 'leaflet';
import { hasValidCpeCoords, useLinkStore } from '../../../store/useLinkStore';
import {
  areAllSitesValid,
  hasValidSiteCoords,
  PmpCpeNode,
  ValidatedSiteConfig,
} from '../../../types';
import { Navigation, MousePointer, Mouse, Sparkles, Trash2 } from 'lucide-react';
import { ResizableContainer } from '../../../components/ui';

// Centro predeterminado sobre Colombia cuando los nodos están en blanco
const DEFAULT_COLOMBIA_CENTER: [number, number] = [4.65, -74.08];
const DEFAULT_COLOMBIA_ZOOM = 6;

// Generador de iconos HTML nítidos para sitios con letras A, B, C, AP...
const createPinIcon = (label: string, color: string) => {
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

const getSiteColor = (idx: number, total: number): string => {
  if (idx === 0) return '#0284c7'; // Azul (Origen A)
  if (idx === total - 1) return '#dc2626'; // Rojo (Destino final)
  return '#f59e0b'; // Ámbar/Naranja (Repetidor intermedio)
};

// Componente para forzar recálculo del tamaño del contenedor Leaflet
function LeafletResizer() {
  const map = useMap();

  useEffect(() => {
    map.invalidateSize();
    const t1 = setTimeout(() => map.invalidateSize(), 50);
    const t2 = setTimeout(() => map.invalidateSize(), 200);
    const t3 = setTimeout(() => map.invalidateSize(), 500);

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

// Auto-ajustar vista del mapa cuando hay 0, 1 o múltiples sitios ubicados
function MapViewportController({ validPositions }: { validPositions: [number, number][] }) {
  const map = useMap();
  const signature = validPositions.map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join('|');

  useEffect(() => {
    try {
      map.invalidateSize();
      if (validPositions.length === 0) {
        return;
      }
      if (validPositions.length === 1) {
        map.setView(validPositions[0], Math.max(map.getZoom(), 13));
        return;
      }
      const bounds = L.latLngBounds(validPositions);
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
    } catch {
      // Ignorar durante inicialización temprana
    }
  }, [signature, map]); // eslint-disable-line react-hooks/exhaustive-deps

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
    topologyMode,
    setSiteA,
    setSiteB,
    sites,
    activeHopIndex,
    setActiveHopIndex,
    updateSite,
    profile,
    pmpAp,
    pmpCpes,
    activeCpeId,
    pmpResults,
    setPmpAp,
    updatePmpCpe,
    setActiveCpeId,
    removeSite,
    removePmpCpe,
    undoMapAction,
  } = useLinkStore();

  const debounceTimer = useRef<number | null>(null);

  const [wheelMode, setWheelMode] = useState<'auto' | 'A' | 'B'>('auto');
  const [nextSite, setNextSite] = useState<'A' | 'B'>('A');
  const [wheelToast, setWheelToast] = useState<string | null>(null);

  // Escucha de teclado global para Deshacer acciones en el mapa (Ctrl + Z o Cmd + Z)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        const undone = undoMapAction();
        if (undone) {
          setWheelToast('Acción deshecha (Ctrl+Z)');
          setTimeout(() => setWheelToast(null), 2500);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [undoMapAction]);

  const isPmp = topologyMode === 'PMP';
  const activeCpeIndex = Math.max(
    0,
    pmpCpes.findIndex((c) => c.id === activeCpeId)
  );
  const activeCpeLetter = String.fromCharCode(66 + activeCpeIndex);

  const originLetter = isPmp ? 'AP' : String.fromCharCode(65 + activeHopIndex);
  const destLetter = isPmp
    ? `CPE ${activeCpeLetter}`
    : String.fromCharCode(65 + activeHopIndex + 1);

  const triggerDebouncedRecalculate = useCallback(() => {
    if (debounceTimer.current) {
      window.clearTimeout(debounceTimer.current);
    }
    debounceTimer.current = window.setTimeout(() => {
      const st = useLinkStore.getState();
      if (st.topologyMode === 'PMP') {
        if (hasValidSiteCoords(st.pmpAp) && st.pmpCpes.some((c) => hasValidCpeCoords(c))) {
          st.recalculatePmp();
        }
        return;
      }
      if (hasValidSiteCoords(st.siteA) && hasValidSiteCoords(st.siteB)) {
        st.recalculateProfile();
      }
      if (st.sites.length > 2 && areAllSitesValid(st.sites)) {
        st.recalculateChain();
      }
    }, 450);
  }, []);

  const handlePlaceWithWheel = useCallback(
    (site: 'A' | 'B', coords: { lat: number; lon: number }) => {
      if (isPmp) {
        if (site === 'A') {
          setPmpAp({ lat: coords.lat, lon: coords.lon });
          setWheelToast(`Estación Base (AP) ubicada en ${coords.lat}, ${coords.lon}`);
          setNextSite('B');
        } else {
          const targetId = activeCpeId || pmpCpes[0]?.id;
          if (targetId) {
            updatePmpCpe(targetId, { lat: coords.lat, lon: coords.lon });
            setWheelToast(`${destLetter} ubicado en ${coords.lat}, ${coords.lon}`);
          }
          setNextSite('A');
        }
      } else {
        if (site === 'A') {
          setSiteA({ lat: coords.lat, lon: coords.lon });
          setWheelToast(`Sitio ${originLetter} colocado en ${coords.lat}, ${coords.lon}`);
          setNextSite('B');
        } else {
          setSiteB({ lat: coords.lat, lon: coords.lon });
          setWheelToast(`Sitio ${destLetter} colocado en ${coords.lat}, ${coords.lon}`);
          setNextSite('A');
        }
      }

      triggerDebouncedRecalculate();
      setTimeout(() => setWheelToast(null), 2500);
    },
    [
      isPmp,
      activeCpeId,
      pmpCpes,
      setPmpAp,
      updatePmpCpe,
      setSiteA,
      setSiteB,
      originLetter,
      destLetter,
      triggerDebouncedRecalculate,
    ]
  );

  // Sitios válidos para PTP_MULTIHOP
  const validIndexedSites = useMemo(() => {
    return sites
      .map((site, idx) => ({ site, idx }))
      .filter((entry): entry is { site: ValidatedSiteConfig; idx: number } =>
        hasValidSiteCoords(entry.site)
      );
  }, [sites]);

  // CPEs válidos para PMP
  const validIndexedCpes = useMemo(() => {
    return pmpCpes
      .map((cpe, idx) => ({ cpe, idx }))
      .filter(
        (entry): entry is { cpe: PmpCpeNode & { lat: number; lon: number }; idx: number } =>
          hasValidCpeCoords(entry.cpe)
      );
  }, [pmpCpes]);

  const validPositions = useMemo<[number, number][]>(() => {
    if (isPmp) {
      const pts: [number, number][] = [];
      if (hasValidSiteCoords(pmpAp)) {
        pts.push([pmpAp.lat, pmpAp.lon]);
      }
      for (const { cpe } of validIndexedCpes) {
        pts.push([cpe.lat, cpe.lon]);
      }
      return pts;
    }
    return validIndexedSites.map(({ site }) => [site.lat, site.lon]);
  }, [isPmp, pmpAp, validIndexedCpes, validIndexedSites]);

  return (
    <ResizableContainer
      defaultHeight={440}
      minHeight={280}
      maxHeight={850}
      className="relative w-full rounded-xl overflow-hidden border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-md transition-colors duration-150"
    >
      <div className="relative w-full h-full flex flex-col">
        {/* Toast informativo al colocar con la rueda */}
      {wheelToast && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-[1500] bg-slate-900/95 text-white border border-blue-500/80 px-3.5 py-1.5 rounded-full shadow-xl backdrop-blur-md text-xs font-semibold flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-sky-400" />
          <span>{wheelToast}</span>
        </div>
      )}

      {/* Barra de herramientas flotante superior */}
      <div className="absolute top-2.5 left-2.5 right-14 z-[1000] flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="bg-white/95 dark:bg-slate-900/90 backdrop-blur-md px-3 py-1.5 rounded-lg border border-gray-200 dark:border-slate-700/80 text-xs text-gray-800 dark:text-slate-200 shadow-sm flex items-center gap-2.5 pointer-events-auto">
          <div className="flex items-center gap-1.5 font-bold text-blue-600 dark:text-sky-400">
            <Navigation className="w-3.5 h-3.5" />
            <span>{isPmp ? 'Mapa Radial PMP' : 'Mapa 2D'}</span>
          </div>
          {isPmp && validIndexedCpes.length > 0 && hasValidSiteCoords(pmpAp) ? (
            <span className="font-mono text-gray-900 dark:text-slate-300 font-semibold">
              AP &rarr; {validIndexedCpes.length} CPE{validIndexedCpes.length > 1 ? 's' : ''}
            </span>
          ) : profile?.distancia_total_km !== undefined && validPositions.length >= 2 ? (
            <span className="font-mono text-gray-900 dark:text-slate-300 font-semibold">
              {profile.distancia_total_km.toFixed(2)} km
            </span>
          ) : (
            <span className="text-[11px] text-gray-500 dark:text-slate-400">
              {validPositions.length === 0
                ? 'Sin nodos ubicados'
                : `${validPositions.length} nodo(s) ubicado(s)`}
            </span>
          )}
        </div>

        {/* Selector de modo Rueda del Ratón */}
        <div className="bg-white/95 dark:bg-slate-900/90 backdrop-blur-md px-2.5 py-1 rounded-lg border border-gray-200 dark:border-slate-700/80 shadow-sm flex items-center gap-1.5 text-xs pointer-events-auto">
          <div className="flex items-center gap-1 text-[11px] text-gray-600 dark:text-slate-400 mr-1 font-medium">
            <Mouse className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
            <span className="hidden sm:inline">Clic Rueda:</span>
          </div>

          <button
            type="button"
            onClick={() => setWheelMode('auto')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors border border-transparent ${
              wheelMode === 'auto'
                ? 'bg-amber-600 text-white font-bold shadow-2xs'
                : 'bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100'
            }`}
            title={`Alterna entre colocar ${originLetter} y ${destLetter} con cada clic de la rueda`}
          >
            Auto ({nextSite === 'A' ? `👉 ${originLetter}` : `👉 ${destLetter}`})
          </button>

          <button
            type="button"
            onClick={() => setWheelMode('A')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors border border-transparent ${
              wheelMode === 'A'
                ? 'bg-blue-600 text-white font-bold shadow-2xs'
                : 'bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100'
            }`}
            title={`Poner siempre ${originLetter} con la rueda del ratón`}
          >
            Fijar {originLetter}
          </button>

          <button
            type="button"
            onClick={() => setWheelMode('B')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors border border-transparent ${
              wheelMode === 'B'
                ? 'bg-rose-600 text-white font-bold shadow-2xs'
                : 'bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100'
            }`}
            title={`Poner siempre ${destLetter} con la rueda del ratón`}
          >
            Fijar {destLetter}
          </button>
        </div>
      </div>

      {/* Hint inferior explicativo */}
      <div className="absolute bottom-2 left-2 z-[1000] bg-white/95 dark:bg-slate-950/85 backdrop-blur-sm px-2.5 py-1 rounded border border-gray-200 dark:border-slate-800 text-[10px] text-gray-700 dark:text-slate-400 flex items-center gap-1.5 pointer-events-none shadow-xs">
        <MousePointer className="w-3 h-3 text-amber-500 dark:text-amber-400" />
        <span>
          {isPmp ? (
            <>
              Haz clic en cualquier línea radial o pin CPE para inspeccionar su perfil, o{' '}
              <strong>arrastra</strong> los pines
            </>
          ) : (
            <>
              Clic con la <strong>rueda central</strong> para ubicar nodos en el mapa o{' '}
              <strong>arrastra</strong> los pines
            </>
          )}
        </span>
      </div>

      <div className="w-full h-full flex-1">
        <MapContainer
          center={validPositions.length > 0 ? validPositions[0] : DEFAULT_COLOMBIA_CENTER}
          zoom={validPositions.length > 0 ? 12 : DEFAULT_COLOMBIA_ZOOM}
          style={{ width: '100%', height: '100%' }}
          scrollWheelZoom={true}
        >
          <LeafletResizer />

          <LayersControl position="topright">
            <LayersControl.BaseLayer checked name="OpenStreetMap">
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                maxZoom={17}
              />
            </LayersControl.BaseLayer>
            <LayersControl.BaseLayer name="OpenTopoMap (Relieve)">
              <TileLayer
                attribution='Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, SRTM | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a>'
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

          <MapViewportController validPositions={validPositions} />

          <MouseWheelPlacer
            targetMode={wheelMode}
            nextSite={nextSite}
            onPlacePoint={handlePlaceWithWheel}
          />

          {/* =============================================================== */}
          {/* RENDERIZADO 1: MODO PTP LINEAL / MULTI-SALTO (100% INTACTO)     */}
          {/* =============================================================== */}
          {!isPmp &&
            validIndexedSites.map(({ site: s, idx }) => {
              const letter = String.fromCharCode(65 + idx);
              const displayName = s.name.trim() || `Sitio ${letter}`;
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
                  key={`ptp_${idx}_${letter}`}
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
                        {letter}: {displayName}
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
                      {sites.length > 2 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeSite(idx);
                          }}
                          className="mt-2 w-full flex items-center justify-center gap-1.5 px-2 py-1 text-[11px] font-medium text-white bg-red-600 hover:bg-red-700 active:bg-red-800 rounded shadow-sm transition-colors cursor-pointer"
                          title={`Eliminar nodo ${letter}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Eliminar nodo ({letter})</span>
                        </button>
                      )}
                    </div>
                  </Popup>
                </Marker>
              );
            })}

          {!isPmp &&
            sites.slice(0, sites.length - 1).map((_, hopIdx) => {
              const fromSite = sites[hopIdx];
              const toSite = sites[hopIdx + 1];
              if (!hasValidSiteCoords(fromSite) || !hasValidSiteCoords(toSite)) {
                return null;
              }
              const p1: [number, number] = [fromSite.lat, fromSite.lon];
              const p2: [number, number] = [toSite.lat, toSite.lon];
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

          {/* =============================================================== */}
          {/* RENDERIZADO 2: MODO PMP RADIAL (AP -> MÚLTIPLES CPEs)           */}
          {/* =============================================================== */}
          {isPmp && hasValidSiteCoords(pmpAp) && (
            <Marker
              key="pmp_ap_marker"
              position={[pmpAp.lat, pmpAp.lon]}
              icon={createPinIcon('AP', '#2563eb')}
              draggable={true}
              eventHandlers={{
                dragend: (e: any) => {
                  const latlng = e.target?.getLatLng();
                  if (latlng) {
                    setPmpAp({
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
                  <strong className="font-bold block text-sm text-blue-700">
                    AP: {pmpAp.name.trim() || 'Estación Base (AP)'}
                  </strong>
                  <span className="text-[10px] text-slate-500 uppercase font-semibold block">
                    Estación Base Multipunto (Sectorial)
                  </span>
                  <div className="mt-1 font-mono text-[11px]">Lat: {pmpAp.lat.toFixed(6)}°</div>
                  <div className="font-mono text-[11px]">Lon: {pmpAp.lon.toFixed(6)}°</div>
                  <div className="text-[11px]">
                    Altura Torre AP: <strong>{pmpAp.height_m} m</strong>
                  </div>
                </div>
              </Popup>
            </Marker>
          )}

          {isPmp &&
            validIndexedCpes.map(({ cpe, idx }) => {
              const letter = String.fromCharCode(66 + idx);
              const isActive = cpe.id === activeCpeId;
              const cpeMetric = pmpResults?.results.find((r) => r.cpe_id === cpe.id);
              const pinColor = isActive
                ? '#dc2626'
                : cpeMetric?.estado_los === 'OBSTRUIDO'
                ? '#b91c1c'
                : cpeMetric?.estado_los === 'ADVERTENCIA_FRESNEL'
                ? '#d97706'
                : '#059669';

              return (
                <Marker
                  key={`pmp_cpe_${cpe.id}`}
                  position={[cpe.lat, cpe.lon]}
                  icon={createPinIcon(letter, pinColor)}
                  draggable={true}
                  eventHandlers={{
                    click: () => setActiveCpeId(cpe.id),
                    dragend: (e: any) => {
                      const latlng = e.target?.getLatLng();
                      if (latlng) {
                        updatePmpCpe(cpe.id, {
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
                      <strong style={{ color: pinColor }} className="font-bold block text-sm">
                        CPE {letter}: {cpe.name.trim() || `Nodo ${letter}`}
                      </strong>
                      <span className="text-[10px] text-slate-500 uppercase font-semibold block">
                        Suscriptor Remoto &rarr; {pmpAp.name.trim() || 'AP'}
                      </span>
                      <div className="mt-1 font-mono text-[11px]">Lat: {cpe.lat.toFixed(6)}°</div>
                      <div className="font-mono text-[11px]">Lon: {cpe.lon.toFixed(6)}°</div>
                      <div className="text-[11px]">
                        Altura Torre: <strong>{cpe.height_m} m</strong>
                      </div>
                      {cpeMetric && (
                        <div className="mt-1 pt-1 border-t border-slate-200 font-mono text-[11px]">
                          <div>Distancia: {cpeMetric.distancia_km.toFixed(2)} km</div>
                          <div>RX: {cpeMetric.nivel_rx_dbm.toFixed(1)} dBm</div>
                          <div>ITU-R: {cpeMetric.disponibilidad_itu_pct.toFixed(4)}%</div>
                        </div>
                      )}
                      {pmpCpes.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removePmpCpe(cpe.id);
                          }}
                          className="mt-2 w-full flex items-center justify-center gap-1.5 px-2 py-1 text-[11px] font-medium text-white bg-red-600 hover:bg-red-700 active:bg-red-800 rounded shadow-sm transition-colors cursor-pointer"
                          title={`Eliminar CPE ${letter}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Eliminar CPE ({letter})</span>
                        </button>
                      )}
                    </div>
                  </Popup>
                </Marker>
              );
            })}

          {/* Líneas radiales AP -> Cada CPE */}
          {isPmp &&
            hasValidSiteCoords(pmpAp) &&
            validIndexedCpes.map(({ cpe }) => {
              const isActive = cpe.id === activeCpeId;
              const cpeMetric = pmpResults?.results.find((r) => r.cpe_id === cpe.id);
              const statusColor =
                cpeMetric?.estado_los === 'OBSTRUIDO'
                  ? '#dc2626'
                  : cpeMetric?.estado_los === 'ADVERTENCIA_FRESNEL'
                  ? '#f59e0b'
                  : cpeMetric
                  ? '#10b981'
                  : '#64748b';
              const lineColor = isActive
                ? cpeMetric?.estado_los === 'OBSTRUIDO'
                  ? '#dc2626'
                  : '#0284c7'
                : statusColor;

              return (
                <Polyline
                  key={`pmp_radial_${cpe.id}`}
                  positions={[
                    [pmpAp.lat, pmpAp.lon],
                    [cpe.lat, cpe.lon],
                  ]}
                  pathOptions={{
                    color: lineColor,
                    weight: isActive ? 5 : 3,
                    opacity: isActive ? 1.0 : 0.82,
                    dashArray: isActive ? undefined : '6, 6',
                  }}
                  eventHandlers={{
                    click: () => setActiveCpeId(cpe.id),
                  }}
                />
              );
            })}
        </MapContainer>
      </div>
    </div>
  </ResizableContainer>
  );
};
