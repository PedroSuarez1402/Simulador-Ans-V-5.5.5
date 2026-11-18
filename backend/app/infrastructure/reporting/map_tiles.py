"""Proyección Web Mercator, descarga paralela de teselas con caché LRU y retícula offline."""

from __future__ import annotations

from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor, as_completed
import io
import math
import threading
from typing import Callable, Dict, List, Optional, Sequence, Tuple

from PIL import Image, ImageDraw
import requests

from app.infrastructure.reporting.map_overlays import MapNode, load_map_font

TILE_SIZE = 256
_MAX_TILE_CACHE_ENTRIES = 256
_TILE_CACHE: OrderedDict[Tuple[str, int, int, int], bytes] = OrderedDict()
_TILE_CACHE_LOCK = threading.Lock()

_TILE_PROVIDERS: Tuple[Tuple[str, str, str], ...] = (
    ("OSM", "https://tile.openstreetmap.org/{z}/{x}/{y}.png", "© OpenStreetMap"),
    ("CARTO", "https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png", "© Carto / OSM"),
    (
        "ESRI",
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
        "© Esri World Topo",
    ),
)

_HTTP_HEADERS = {
    "User-Agent": "ANSLINKS-RF-Simulator/5.5.5 (+https://anscomunicaciones.com.co)",
    "Accept": "image/png,image/*;q=0.8,*/*;q=0.5",
}


def clamp_lat(lat: float) -> float:
    return max(-85.051128, min(85.051128, float(lat)))


def latlon_to_world_px(lat: float, lon: float, zoom: int) -> Tuple[float, float]:
    """Proyecta coordenadas WGS-84 a píxeles globales Web Mercator."""
    lat_c = clamp_lat(lat)
    n = float(1 << zoom)
    wx = ((float(lon) + 180.0) / 360.0) * n * TILE_SIZE
    wy = (1.0 - math.asinh(math.tan(math.radians(lat_c))) / math.pi) / 2.0 * n * TILE_SIZE
    return wx, wy


def world_px_to_latlon(wx: float, wy: float, zoom: int) -> Tuple[float, float]:
    """Convierte píxeles globales Web Mercator a `(lat, lon)`."""
    n = float(1 << zoom)
    lon = (wx / (n * TILE_SIZE)) * 360.0 - 180.0
    lat = math.degrees(math.atan(math.sinh(math.pi * (1.0 - 2.0 * (wy / (n * TILE_SIZE))))))
    return lat, lon


def choose_zoom_and_viewport(
    nodes: Sequence[MapNode],
    width: int,
    height: int,
) -> Tuple[int, float, float, float, float]:
    """Selecciona el zoom y ventana de teselas para que el enlace ocupe ~75%-82% del mapa."""
    lats = [clamp_lat(n.lat) for n in nodes]
    lons = [float(n.lon) for n in nodes]
    min_lat, max_lat = min(lats), max(lats)
    min_lon, max_lon = min(lons), max(lons)

    lat_span, lon_span = max_lat - min_lat, max_lon - min_lon
    aspect = float(width) / max(1.0, float(height))
    min_scale, max_scale = 1.50, 2.65
    max_view_w, max_view_h = width / min_scale, height / min_scale

    if lat_span < 0.0015 and lon_span < 0.0015:
        chosen_zoom = 15
    else:
        chosen_zoom = 4
        allow_w, allow_h = max_view_w * 0.80, max_view_h * 0.74
        for z in range(16, 2, -1):
            wx1, wy1 = latlon_to_world_px(max_lat, min_lon, z)
            wx2, wy2 = latlon_to_world_px(min_lat, max_lon, z)
            if abs(wx2 - wx1) <= allow_w and abs(wy2 - wy1) <= allow_h:
                chosen_zoom = z
                break

    wx_min, wy_min = latlon_to_world_px(max_lat, min_lon, chosen_zoom)
    wx_max, wy_max = latlon_to_world_px(min_lat, max_lon, chosen_zoom)
    span_wx, span_wy = abs(wx_max - wx_min), abs(wy_max - wy_min)

    req_w_for_x = span_wx / 0.78 if span_wx > 1.0 else (width / 2.0)
    req_h_for_y = span_wy / 0.72 if span_wy > 1.0 else (height / 2.0)
    view_w = max(width / max_scale, min(max_view_w, max(req_w_for_x, req_h_for_y * aspect)))
    base_scale = width / view_w

    center_wx = (wx_min + wx_max) / 2.0
    center_wy = ((wy_min + wy_max) / 2.0) + ((height / base_scale) * 0.015)
    return chosen_zoom, center_wx, center_wy, (min_lat + max_lat) / 2.0, base_scale


def fetch_tile_bytes(
    provider_id: str,
    url_template: str,
    z: int,
    x: int,
    y: int,
    timeout: float = 2.0,
    http_get: Optional[Callable[..., requests.Response]] = None,
) -> Optional[bytes]:
    """Descarga una tesela cartográfica (con caché LRU en memoria)."""
    n_tiles = 1 << z
    if y < 0 or y >= n_tiles:
        return None
    x_wrapped = x % n_tiles
    cache_key = (provider_id, z, x_wrapped, y)

    with _TILE_CACHE_LOCK:
        cached = _TILE_CACHE.get(cache_key)
        if cached is not None:
            _TILE_CACHE.move_to_end(cache_key)
            return cached

    getter = http_get or requests.get
    url = url_template.format(z=z, x=x_wrapped, y=y)
    try:
        resp = getter(url, headers=_HTTP_HEADERS, timeout=timeout)
        if resp.status_code == 200 and resp.content and len(resp.content) > 100:
            data = resp.content
            with _TILE_CACHE_LOCK:
                _TILE_CACHE[cache_key] = data
                _TILE_CACHE.move_to_end(cache_key)
                while len(_TILE_CACHE) > _MAX_TILE_CACHE_ENTRIES:
                    _TILE_CACHE.popitem(last=False)
            return data
    except Exception:
        return None
    return None


def draw_offline_graticule_canvas(
    zoom: int,
    center_wx: float,
    center_wy: float,
    width: int,
    height: int,
    scale_factor: float,
) -> Image.Image:
    """Genera un mapa base vectorial con retícula geográfica WGS-84 sin conexión."""
    img = Image.new("RGB", (width, height), (242, 246, 250))
    draw = ImageDraw.Draw(img)
    font_coord = load_map_font(22, bold=True)

    half_base_w, half_base_h = (width / scale_factor) / 2.0, (height / scale_factor) / 2.0
    top_lat, left_lon = world_px_to_latlon(center_wx - half_base_w, center_wy - half_base_h, zoom)
    bot_lat, right_lon = world_px_to_latlon(center_wx + half_base_w, center_wy + half_base_h, zoom)

    max_span = max(max(0.005, abs(right_lon - left_lon)), max(0.005, abs(top_lat - bot_lat)))
    step = (
        0.01 if max_span <= 0.05 else
        0.025 if max_span <= 0.15 else
        0.05 if max_span <= 0.4 else
        0.1 if max_span <= 1.0 else
        0.25 if max_span <= 2.5 else
        0.5 if max_span <= 6.0 else 1.0
    )

    curr_lon = math.floor(min(left_lon, right_lon) / step) * step
    while curr_lon <= max(left_lon, right_lon) + step * 0.1:
        wx, _ = latlon_to_world_px((top_lat + bot_lat) / 2.0, curr_lon, zoom)
        px = int(round((wx - (center_wx - half_base_w)) * scale_factor))
        if 0 <= px <= width:
            draw.line([(px, 0), (px, height)], fill=(214, 222, 232), width=2)
            draw.text((px + 8, 14), f"{abs(curr_lon):.2f}°{'O' if curr_lon < 0 else 'E'}", fill=(100, 116, 139), font=font_coord)
        curr_lon += step

    curr_lat = math.floor(min(bot_lat, top_lat) / step) * step
    while curr_lat <= max(bot_lat, top_lat) + step * 0.1:
        _, wy = latlon_to_world_px(curr_lat, (left_lon + right_lon) / 2.0, zoom)
        py = int(round((wy - (center_wy - half_base_h)) * scale_factor))
        if 0 <= py <= height:
            draw.line([(0, py), (width, py)], fill=(214, 222, 232), width=2)
            draw.text((14, py + 6), f"{abs(curr_lat):.2f}°{'N' if curr_lat >= 0 else 'S'}", fill=(100, 116, 139), font=font_coord)
        curr_lat += step

    return img


def build_basemap(
    zoom: int,
    center_wx: float,
    center_wy: float,
    width: int,
    height: int,
    base_scale: float = 2.0,
    http_get: Optional[Callable[..., requests.Response]] = None,
) -> Tuple[Image.Image, Optional[str]]:
    """Construye el mapa base descargando teselas en paralelo con respaldo offline automático."""
    base_w = max(64, int(round(width / base_scale)))
    base_h = max(64, int(round(height / base_scale)))
    top_left_wx, top_left_wy = center_wx - base_w / 2.0, center_wy - base_h / 2.0

    tx_min, tx_max = int(math.floor(top_left_wx / TILE_SIZE)), int(math.floor((top_left_wx + base_w) / TILE_SIZE))
    ty_min, ty_max = int(math.floor(top_left_wy / TILE_SIZE)), int(math.floor((top_left_wy + base_h) / TILE_SIZE))
    ctx, cty = int(math.floor(center_wx / TILE_SIZE)), int(math.floor(center_wy / TILE_SIZE))
    tile_coords = [(tx, ty) for tx in range(tx_min, tx_max + 1) for ty in range(ty_min, ty_max + 1)]

    for provider_id, url_tpl, attr_label in _TILE_PROVIDERS:
        center_bytes = fetch_tile_bytes(provider_id, url_tpl, zoom, ctx, cty, timeout=1.6, http_get=http_get)
        if center_bytes is None:
            continue

        downloaded: Dict[Tuple[int, int], bytes] = {(ctx, cty): center_bytes}
        remaining = [coord for coord in tile_coords if coord != (ctx, cty)]
        if remaining:
            with ThreadPoolExecutor(max_workers=8) as pool:
                future_map = {
                    pool.submit(fetch_tile_bytes, provider_id, url_tpl, zoom, tx, ty, 2.2, http_get): (tx, ty)
                    for tx, ty in remaining
                }
                for fut in as_completed(future_map):
                    try:
                        raw = fut.result()
                        if raw is not None:
                            downloaded[future_map[fut]] = raw
                    except Exception:
                        pass

        if len(downloaded) >= max(1, int(len(tile_coords) * 0.55)):
            base_canvas = Image.new("RGB", (base_w, base_h), (236, 240, 244))
            for (tx, ty), raw_bytes in downloaded.items():
                try:
                    with Image.open(io.BytesIO(raw_bytes)) as t_img:
                        base_canvas.paste(t_img.convert("RGB"), (int(round(tx * TILE_SIZE - top_left_wx)), int(round(ty * TILE_SIZE - top_left_wy))))
                except Exception:
                    continue
            upscaled = base_canvas.resize((width, height), Image.Resampling.LANCZOS)
            base_canvas.close()
            return upscaled, attr_label

    return draw_offline_graticule_canvas(zoom, center_wx, center_wy, width, height, base_scale), None
