"""Cliente OpenStreetMap Overpass API y clasificación de estructuras físicas."""

import logging
from typing import Dict, List, Optional, Tuple
import httpx
import numpy as np

logger = logging.getLogger(__name__)


def classify_structure_type(
    height_m: float,
    presence: float,
    osm_tag: Optional[str] = None,
) -> Optional[str]:
    """Clasifica el tipo de estructura física según etiqueta cartográfica OSM y altura 2.5D."""
    if osm_tag:
        return osm_tag
    if height_m <= 0.5 or presence < 0.22:
        return None
    if height_m >= 14.0:
        return "Edificio / Nave Alta"
    if height_m >= 7.5:
        return "Bodega / Edificio"
    return "Casa / Estructura"


def query_osm_corridor_structures(
    latitudes: List[float],
    longitudes: List[float],
) -> Dict[int, Tuple[float, str]]:
    """Consulta Overpass API en el corredor del enlace y retorna `{sample_index: (altura_m, tipo)}`."""
    if not latitudes or not longitudes:
        return {}

    try:
        step = max(1, len(latitudes) // 25)
        sampled_coords = [
            f"{latitudes[i]:.5f},{longitudes[i]:.5f}"
            for i in range(0, len(latitudes), step)
        ]
        if f"{latitudes[-1]:.5f},{longitudes[-1]:.5f}" not in sampled_coords:
            sampled_coords.append(f"{latitudes[-1]:.5f},{longitudes[-1]:.5f}")

        poly_line = ",".join(sampled_coords)
        query = (
            f"[out:json][timeout:4];("
            f'way["building"](around:18,{poly_line});'
            f'node["man_made"~"tower|mast|communications_tower|water_tower"](around:25,{poly_line});'
            f'way["man_made"~"tower|mast|communications_tower|works|storage_tank"](around:20,{poly_line});'
            f");out center tags;"
        )
        with httpx.Client(timeout=4.5) as client:
            resp = client.post("https://overpass-api.de/api/interpreter", data={"data": query})
            if resp.status_code != 200:
                return {}
            data = resp.json()

        elements = data.get("elements", [])
        if not elements:
            return {}

        lats_arr = np.array(latitudes, dtype=float)
        lons_arr = np.array(longitudes, dtype=float)
        hits: Dict[int, Tuple[float, str]] = {}

        for el in elements:
            lat_el = el.get("lat") or (el.get("center") or {}).get("lat")
            lon_el = el.get("lon") or (el.get("center") or {}).get("lon")
            if lat_el is None or lon_el is None:
                continue

            d_lat = (lats_arr - float(lat_el)) * 111320.0
            d_lon = (lons_arr - float(lon_el)) * 111320.0 * np.cos(np.radians(float(lat_el)))
            dist_m = np.hypot(d_lat, d_lon)
            min_idx = int(np.argmin(dist_m))
            if dist_m[min_idx] > 28.0:
                continue

            tags = el.get("tags") or {}
            man_made = str(tags.get("man_made") or "").lower()
            b_type = str(tags.get("building") or "").lower()
            name = str(tags.get("name") or "").strip()

            osm_h = _extract_osm_height(tags)
            if man_made in ("tower", "mast", "communications_tower"):
                label = f"Torre ({name})" if name else "Torre Telecom / Estructura"
                osm_h = osm_h if osm_h > 0.0 else 24.0
            elif b_type in ("warehouse", "industrial", "hangar", "manufacture"):
                label = f"Bodega ({name})" if name else "Bodega Industrial"
                osm_h = osm_h if osm_h > 0.0 else 9.0
            elif b_type in ("apartments", "commercial", "office", "public", "hospital", "university"):
                label = f"Edificio ({name})" if name else "Edificio"
                osm_h = osm_h if osm_h > 0.0 else 12.0
            else:
                label = f"Casa / Edif. ({name})" if name else "Casa / Edificación"
                osm_h = osm_h if osm_h > 0.0 else 5.5

            prev = hits.get(min_idx)
            if not prev or osm_h > prev[0]:
                hits[min_idx] = (osm_h, label)

        return hits
    except Exception as exc:
        logger.debug(f"Overpass OSM opcional no respondió a tiempo: {exc}")
        return {}


def _extract_osm_height(tags: Dict[str, object]) -> float:
    """Extrae la altura etiquetada en OSM (`height` o `building:levels`)."""
    raw_h = str(tags.get("height") or "").replace("m", "").strip()
    try:
        if raw_h:
            return float(raw_h)
    except ValueError:
        pass
    if tags.get("building:levels"):
        try:
            return float(tags["building:levels"]) * 3.2  # type: ignore[arg-type]
        except ValueError:
            pass
    return 0.0
