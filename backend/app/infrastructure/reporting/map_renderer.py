"""Módulo de infraestructura para renderizado de mapas geográficos en PNG (300 DPI) con Pillow.

Genera vistas cartográficas de alta resolución mostrando:
- Emplazamientos georreferenciados (Sitio A, Sitio B, Repetidores y AP/CPEs en topologías PTP, Multi-Salto y PMP).
- Trazado de enlaces RF con etiquetas de distancia/azimut y dirección.
- Escala gráfica real en km/m (proyección Web Mercator EPSG:3857), rosa/flecha Norte y leyenda técnica.
- Descarga paralela de teselas cartográficas (OSM / Carto / Esri) con caché LRU en RAM y respaldo vectorial
  automático sobre cuadrícula geográfica WGS-84 cuando el entorno no tiene acceso a red.
"""

from __future__ import annotations

from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
import io
import math
import threading
from typing import Dict, List, Optional, Sequence, Tuple

from PIL import Image, ImageDraw, ImageFont
import requests

from app.api.v1.schemas.report import ChainHopReportConfig
from app.domain.rf_math import calculate_bearing, haversine_distance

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


@dataclass(frozen=True)
class MapNode:
    """Nodo geográfico a representar sobre el mapa."""

    label: str
    name: str
    lat: float
    lon: float
    color: Tuple[int, int, int] = (2, 132, 199)
    role: str = ""


@dataclass(frozen=True)
class MapLink:
    """Enlace punto a punto entre dos coordenadas geográficas."""

    lat_a: float
    lon_a: float
    lat_b: float
    lon_b: float
    label: str = ""
    color: Tuple[int, int, int] = (2, 132, 199)
    dashed: bool = False


def _load_font(size: int, bold: bool = False) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
    """Carga tipografía TrueType multiplataforma (Windows/Linux) con respaldo seguro."""
    candidates = (
        ("arialbd.ttf", "DejaVuSans-Bold.ttf", "LiberationSans-Bold.ttf")
        if bold
        else ("arial.ttf", "DejaVuSans.ttf", "LiberationSans-Regular.ttf")
    )
    for name in candidates:
        try:
            return ImageFont.truetype(name, size)
        except Exception:
            continue
    try:
        return ImageFont.load_default(size=size)
    except Exception:
        return ImageFont.load_default()


def _clamp_lat(lat: float) -> float:
    return max(-85.051128, min(85.051128, float(lat)))


def _latlon_to_world_px(lat: float, lon: float, zoom: int) -> Tuple[float, float]:
    """Proyecta coordenadas geográficas WGS-84 a píxeles globales Web Mercator (zoom dado)."""
    lat_c = _clamp_lat(lat)
    n = float(1 << zoom)
    wx = ((float(lon) + 180.0) / 360.0) * n * TILE_SIZE
    lat_rad = math.radians(lat_c)
    wy = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n * TILE_SIZE
    return wx, wy


def _world_px_to_latlon(wx: float, wy: float, zoom: int) -> Tuple[float, float]:
    """Convierte píxeles globales Web Mercator a coordenadas (lat, lon)."""
    n = float(1 << zoom)
    lon = (wx / (n * TILE_SIZE)) * 360.0 - 180.0
    lat_rad = math.atan(math.sinh(math.pi * (1.0 - 2.0 * (wy / (n * TILE_SIZE)))))
    lat = math.degrees(lat_rad)
    return lat, lon


def _choose_zoom_and_viewport(
    nodes: Sequence[MapNode],
    width: int,
    height: int,
) -> Tuple[int, float, float, float, float]:
    """Selecciona un zoom cercano y ajusta la ventana de teselas para que el enlace ocupe ~75%-82% del mapa."""
    lats = [_clamp_lat(n.lat) for n in nodes]
    lons = [float(n.lon) for n in nodes]
    min_lat, max_lat = min(lats), max(lats)
    min_lon, max_lon = min(lons), max(lons)

    lat_span = max_lat - min_lat
    lon_span = max_lon - min_lon
    aspect = float(width) / max(1.0, float(height))

    # Límites de escala sobre los tiles originales de 256px para preservar nitidez de textos cartográficos
    min_scale = 1.50
    max_scale = 2.65
    max_view_w = width / min_scale
    max_view_h = height / min_scale

    if lat_span < 0.0015 and lon_span < 0.0015:
        chosen_zoom = 15
    else:
        chosen_zoom = 4
        # Permitir hasta 80% de ancho y 74% de alto en el nivel de zoom más cercano posible (+1 nivel)
        allow_w = max_view_w * 0.80
        allow_h = max_view_h * 0.74
        for z in range(16, 2, -1):
            wx1, wy1 = _latlon_to_world_px(max_lat, min_lon, z)
            wx2, wy2 = _latlon_to_world_px(min_lat, max_lon, z)
            if abs(wx2 - wx1) <= allow_w and abs(wy2 - wy1) <= allow_h:
                chosen_zoom = z
                break

    wx_min, wy_min = _latlon_to_world_px(max_lat, min_lon, chosen_zoom)
    wx_max, wy_max = _latlon_to_world_px(min_lat, max_lon, chosen_zoom)
    span_wx = abs(wx_max - wx_min)
    span_wy = abs(wy_max - wy_min)

    # Ajustar el encuadre (bounding box) para que el enlace ocupe ~78% del ancho o ~72% del alto
    req_w_for_x = span_wx / 0.78 if span_wx > 1.0 else (width / 2.0)
    req_h_for_y = span_wy / 0.72 if span_wy > 1.0 else (height / 2.0)
    ideal_view_w = max(req_w_for_x, req_h_for_y * aspect)

    min_view_w = width / max_scale
    view_w = max(min_view_w, min(max_view_w, ideal_view_w))
    base_scale = width / view_w

    center_wx = (wx_min + wx_max) / 2.0
    # Ligerísimo desplazamiento vertical (+1.5%) para equilibrar el espacio de pines arriba y leyenda abajo
    view_h = height / base_scale
    center_wy = ((wy_min + wy_max) / 2.0) + (view_h * 0.015)
    center_lat = (min_lat + max_lat) / 2.0
    return chosen_zoom, center_wx, center_wy, center_lat, base_scale


def _fetch_tile_bytes(
    provider_id: str,
    url_template: str,
    z: int,
    x: int,
    y: int,
    timeout: float = 2.0,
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

    url = url_template.format(z=z, x=x_wrapped, y=y)
    try:
        resp = requests.get(url, headers=_HTTP_HEADERS, timeout=timeout)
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


def _draw_offline_graticule_canvas(
    zoom: int,
    center_wx: float,
    center_wy: float,
    width: int,
    height: int,
    scale_factor: float,
) -> Image.Image:
    """Genera un mapa base vectorial con retícula geográfica WGS-84 si no hay conexión a teselas."""
    img = Image.new("RGB", (width, height), (242, 246, 250))
    draw = ImageDraw.Draw(img)
    font_coord = _load_font(22, bold=True)

    half_base_w = (width / scale_factor) / 2.0
    half_base_h = (height / scale_factor) / 2.0
    top_lat, left_lon = _world_px_to_latlon(center_wx - half_base_w, center_wy - half_base_h, zoom)
    bot_lat, right_lon = _world_px_to_latlon(center_wx + half_base_w, center_wy + half_base_h, zoom)

    lon_span = max(0.005, abs(right_lon - left_lon))
    lat_span = max(0.005, abs(top_lat - bot_lat))
    max_span = max(lon_span, lat_span)

    if max_span <= 0.05:
        step = 0.01
    elif max_span <= 0.15:
        step = 0.025
    elif max_span <= 0.4:
        step = 0.05
    elif max_span <= 1.0:
        step = 0.1
    elif max_span <= 2.5:
        step = 0.25
    elif max_span <= 6.0:
        step = 0.5
    else:
        step = 1.0

    start_lon = math.floor(min(left_lon, right_lon) / step) * step
    end_lon = max(left_lon, right_lon)
    curr_lon = start_lon
    while curr_lon <= end_lon + step * 0.1:
        wx, _ = _latlon_to_world_px((top_lat + bot_lat) / 2.0, curr_lon, zoom)
        px = int(round((wx - (center_wx - half_base_w)) * scale_factor))
        if 0 <= px <= width:
            draw.line([(px, 0), (px, height)], fill=(214, 222, 232), width=2)
            lbl = f"{abs(curr_lon):.2f}°{'O' if curr_lon < 0 else 'E'}"
            draw.text((px + 8, 14), lbl, fill=(100, 116, 139), font=font_coord)
        curr_lon += step

    start_lat = math.floor(min(bot_lat, top_lat) / step) * step
    end_lat = max(bot_lat, top_lat)
    curr_lat = start_lat
    while curr_lat <= end_lat + step * 0.1:
        _, wy = _latlon_to_world_px(curr_lat, (left_lon + right_lon) / 2.0, zoom)
        py = int(round((wy - (center_wy - half_base_h)) * scale_factor))
        if 0 <= py <= height:
            draw.line([(0, py), (width, py)], fill=(214, 222, 232), width=2)
            lbl = f"{abs(curr_lat):.2f}°{'N' if curr_lat >= 0 else 'S'}"
            draw.text((14, py + 6), lbl, fill=(100, 116, 139), font=font_coord)
        curr_lat += step

    return img


def _build_basemap(
    zoom: int,
    center_wx: float,
    center_wy: float,
    width: int,
    height: int,
    base_scale: float = 2.0,
) -> Tuple[Image.Image, Optional[str]]:
    """Construye el mapa base descargando teselas en paralelo con respaldo offline automático."""
    base_w = max(64, int(round(width / base_scale)))
    base_h = max(64, int(round(height / base_scale)))

    top_left_wx = center_wx - base_w / 2.0
    top_left_wy = center_wy - base_h / 2.0

    tx_min = int(math.floor(top_left_wx / TILE_SIZE))
    tx_max = int(math.floor((top_left_wx + base_w) / TILE_SIZE))
    ty_min = int(math.floor(top_left_wy / TILE_SIZE))
    ty_max = int(math.floor((top_left_wy + base_h) / TILE_SIZE))

    ctx = int(math.floor(center_wx / TILE_SIZE))
    cty = int(math.floor(center_wy / TILE_SIZE))

    tile_coords: List[Tuple[int, int]] = [
        (tx, ty) for tx in range(tx_min, tx_max + 1) for ty in range(ty_min, ty_max + 1)
    ]

    for provider_id, url_tpl, attr_label in _TILE_PROVIDERS:
        center_bytes = _fetch_tile_bytes(provider_id, url_tpl, zoom, ctx, cty, timeout=1.6)
        if center_bytes is None:
            continue

        downloaded: Dict[Tuple[int, int], bytes] = {(ctx, cty): center_bytes}
        remaining = [coord for coord in tile_coords if coord != (ctx, cty)]

        if remaining:
            with ThreadPoolExecutor(max_workers=8) as pool:
                future_map = {
                    pool.submit(_fetch_tile_bytes, provider_id, url_tpl, zoom, tx, ty, 2.2): (tx, ty)
                    for tx, ty in remaining
                }
                for fut in as_completed(future_map):
                    coord = future_map[fut]
                    try:
                        raw = fut.result()
                        if raw is not None:
                            downloaded[coord] = raw
                    except Exception:
                        pass

        if len(downloaded) >= max(1, int(len(tile_coords) * 0.55)):
            base_canvas = Image.new("RGB", (base_w, base_h), (236, 240, 244))
            for (tx, ty), raw_bytes in downloaded.items():
                try:
                    with Image.open(io.BytesIO(raw_bytes)) as t_img:
                        rgb_tile = t_img.convert("RGB")
                        dest_x = int(round(tx * TILE_SIZE - top_left_wx))
                        dest_y = int(round(ty * TILE_SIZE - top_left_wy))
                        base_canvas.paste(rgb_tile, (dest_x, dest_y))
                except Exception:
                    continue

            upscaled = base_canvas.resize((width, height), Image.Resampling.LANCZOS)
            base_canvas.close()
            return upscaled, attr_label

    return _draw_offline_graticule_canvas(zoom, center_wx, center_wy, width, height, base_scale), None


def _draw_dashed_line(
    draw: ImageDraw.ImageDraw,
    p1: Tuple[float, float],
    p2: Tuple[float, float],
    fill: Tuple[int, int, int, int],
    width: int,
    dash_len: float = 22.0,
    gap_len: float = 14.0,
) -> None:
    dx = p2[0] - p1[0]
    dy = p2[1] - p1[1]
    dist = math.hypot(dx, dy)
    if dist < 1.0:
        return
    ux, uy = dx / dist, dy / dist
    pos = 0.0
    while pos < dist:
        seg_end = min(dist, pos + dash_len)
        draw.line(
            [(p1[0] + ux * pos, p1[1] + uy * pos), (p1[0] + ux * seg_end, p1[1] + uy * seg_end)],
            fill=fill,
            width=width,
        )
        pos += dash_len + gap_len


def _boxes_overlap(a: Tuple[int, int, int, int], b: Tuple[int, int, int, int], pad: int = 8) -> bool:
    return not (
        a[2] + pad < b[0]
        or a[0] - pad > b[2]
        or a[3] + pad < b[1]
        or a[1] - pad > b[3]
    )


def _draw_pin_marker(
    draw: ImageDraw.ImageDraw,
    px: int,
    py: int,
    label: str,
    color: Tuple[int, int, int],
    font_pin: ImageFont.ImageFont | ImageFont.FreeTypeFont,
) -> None:
    """Dibuja un marcador de sitio georreferenciado de alto contraste con puntero y borde blanco."""
    r = 28
    cy = py - 44
    tip = (px, py)

    # Sombra elíptica bajo la punta del pin
    draw.ellipse([px - 16, py - 5, px + 16, py + 6], fill=(15, 23, 42, 95))

    # Halo exterior oscuro fino + borde blanco grueso
    draw.polygon([(px - 24, cy + 12), (px + 24, cy + 12), (px, py + 5)], fill=(15, 23, 42, 180))
    draw.ellipse([px - r - 6, cy - r - 6, px + r + 6, cy + r + 6], fill=(15, 23, 42, 180))

    draw.polygon([(px - 22, cy + 12), (px + 22, cy + 12), (px, py + 3)], fill=(255, 255, 255, 255))
    draw.ellipse([px - r - 4, cy - r - 4, px + r + 4, cy + r + 4], fill=(255, 255, 255, 255))

    # Cuerpo coloreado del pin
    draw.polygon([(px - 18, cy + 14), (px + 18, cy + 14), tip], fill=(*color, 255))
    draw.ellipse([px - r, cy - r, px + r, cy + r], fill=(*color, 255))

    # Letra centrada en blanco
    bbox = draw.textbbox((0, 0), label, font=font_pin)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    draw.text(
        (px - tw / 2.0 - bbox[0], cy - th / 2.0 - bbox[1]),
        label,
        fill=(255, 255, 255, 255),
        font=font_pin,
    )


def _draw_scale_bar(
    draw: ImageDraw.ImageDraw,
    zoom: int,
    center_lat: float,
    base_scale: float,
    x: int,
    y: int,
    font_scale: ImageFont.ImageFont | ImageFont.FreeTypeFont,
) -> Tuple[int, int, int, int]:
    """Dibuja una barra de escala gráfica legible y devuelve su caja delimitadora."""
    meters_per_px = (
        156543.03392 * math.cos(math.radians(_clamp_lat(center_lat))) / float(1 << zoom)
    ) / base_scale

    target_m = meters_per_px * 260.0
    nice_steps_m = [
        50, 100, 200, 500,
        1000, 2000, 5000, 10000, 15000, 20000, 25000, 50000, 100000, 200000,
    ]
    chosen_m = min(nice_steps_m, key=lambda v: abs(v - target_m))
    bar_px = max(90, int(round(chosen_m / max(meters_per_px, 0.01))))
    lbl = f"Escala: {chosen_m // 1000} km" if chosen_m >= 1000 else f"Escala: {chosen_m} m"

    bbox = draw.textbbox((0, 0), lbl, font=font_scale)
    tw = bbox[2] - bbox[0]
    inner_w = max(bar_px, tw)
    card_box = (x - 16, y - 44, x + inner_w + 24, y + 20)

    draw.rounded_rectangle(
        [card_box[0] + 3, card_box[1] + 3, card_box[2] + 3, card_box[3] + 3],
        radius=10,
        fill=(15, 23, 42, 55),
    )
    draw.rounded_rectangle(
        card_box,
        radius=10,
        fill=(255, 255, 255, 246),
        outline=(71, 85, 105, 235),
        width=2,
    )
    draw.text((x, y - 36), lbl, fill=(15, 23, 42, 255), font=font_scale)
    draw.rectangle([x, y, x + bar_px // 2, y + 10], fill=(15, 23, 42, 255), outline=(15, 23, 42, 255))
    draw.rectangle([x + bar_px // 2, y, x + bar_px, y + 10], fill=(255, 255, 255, 255), outline=(15, 23, 42, 255), width=2)
    return card_box


def _draw_north_arrow(
    draw: ImageDraw.ImageDraw,
    cx: int,
    cy: int,
    font_bold: ImageFont.ImageFont | ImageFont.FreeTypeFont,
) -> Tuple[int, int, int, int]:
    """Dibuja la rosa/flecha de orientación Norte en la esquina superior derecha."""
    r = 40
    box = (cx - r, cy - r, cx + r, cy + r)
    draw.ellipse([cx - r + 3, cy - r + 3, cx + r + 3, cy + r + 3], fill=(15, 23, 42, 55))
    draw.ellipse(box, fill=(255, 255, 255, 245), outline=(71, 85, 105, 235), width=2)
    draw.polygon([(cx, cy - 28), (cx - 13, cy + 8), (cx, cy + 1)], fill=(22, 58, 112, 255))
    draw.polygon([(cx, cy - 28), (cx + 13, cy + 8), (cx, cy + 1)], fill=(59, 130, 246, 255))
    bbox = draw.textbbox((0, 0), "N", font=font_bold)
    tw = bbox[2] - bbox[0]
    draw.text((cx - tw / 2.0 - bbox[0], cy + 7), "N", fill=(15, 23, 42, 255), font=font_bold)
    return box


def render_geographic_map_png(
    nodes: Sequence[MapNode],
    links: Sequence[MapLink],
    width: int = 2200,
    height: int = 1160,
    is_pmp: bool = False,
) -> bytes:
    """Renderiza un mapa geográfico 300 DPI con nodos, etiquetas de alto contraste, enlaces, escala y leyenda."""
    if not nodes:
        img = Image.new("RGB", (width, height), (244, 246, 249))
        draw = ImageDraw.Draw(img)
        font_msg = _load_font(32, bold=True)
        draw.rectangle([16, 16, width - 16, height - 16], outline=(203, 213, 225), width=3)
        draw.text((width // 2 - 280, height // 2 - 18), "Sin coordenadas válidas para mapa geográfico", fill=(71, 85, 105), font=font_msg)
        with io.BytesIO() as out:
            img.save(out, format="PNG", dpi=(300, 300), optimize=True)
            img.close()
            return out.getvalue()

    zoom, center_wx, center_wy, center_lat, base_scale = _choose_zoom_and_viewport(nodes, width, height)
    base_w = width / base_scale
    base_h = height / base_scale

    basemap_rgb, tile_attr = _build_basemap(zoom, center_wx, center_wy, width, height, base_scale)
    img = basemap_rgb.convert("RGBA")
    basemap_rgb.close()

    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay, "RGBA")

    # Tipografías ampliadas para lectura nítida en impresión PDF (300 DPI)
    font_pin = _load_font(26, bold=True)
    font_node_lbl = _load_font(30, bold=True)
    font_link_lbl = _load_font(27, bold=True)
    font_hud = _load_font(23, bold=True)
    font_attr = _load_font(20, bold=False)
    font_north = _load_font(24, bold=True)

    half_base_w = base_w / 2.0
    half_base_h = base_h / 2.0

    def to_px(lat: float, lon: float) -> Tuple[int, int]:
        wx, wy = _latlon_to_world_px(lat, lon, zoom)
        px = int(round((wx - (center_wx - half_base_w)) * base_scale))
        py = int(round((wy - (center_wy - half_base_h)) * base_scale))
        return px, py

    placed_boxes: List[Tuple[int, int, int, int]] = []

    # 1. Dibujar primero los elementos HUD fijos (Rosa Norte, Escala y Leyenda) y registrar sus cajas
    north_box = _draw_north_arrow(draw, width - 64, 64, font_north)
    placed_boxes.append(north_box)

    scale_box = _draw_scale_bar(draw, zoom, center_lat, base_scale, 42, height - 44, font_hud)
    placed_boxes.append(scale_box)

    legend_items: List[Tuple[str, Tuple[int, int, int]]] = (
        [("Estación Base (AP)", (37, 99, 235)), ("Suscriptor (CPE)", (5, 150, 105)), ("Enlace Radial", (2, 132, 199))]
        if is_pmp
        else [("Origen (A)", (2, 132, 199)), ("Destino", (220, 38, 38)), ("Repetidor", (245, 158, 11)), ("Enlace RF", (2, 132, 199))]
    )
    if not is_pmp and len(nodes) <= 2:
        legend_items = [("Sitio A (Maestro)", (2, 132, 199)), ("Sitio B (Esclavo)", (220, 38, 38)), ("Trayecto Enlace RF", (2, 132, 199))]

    attr_text = f"Base cartográfica: {tile_attr or 'Cuadrícula Geodésica WGS-84'}"
    leg_text_w = sum((draw.textbbox((0, 0), lbl, font=font_hud)[2] - draw.textbbox((0, 0), lbl, font=font_hud)[0]) + 66 for lbl, _ in legend_items)
    attr_bbox = draw.textbbox((0, 0), attr_text, font=font_attr)
    attr_w = (attr_bbox[2] - attr_bbox[0]) + 32
    box_total_w = max(leg_text_w + 28, attr_w + 28)
    lx0 = max(scale_box[2] + 24, width - box_total_w - 26)
    ly0 = height - 98
    legend_box = (lx0, ly0, width - 24, height - 20)

    draw.rounded_rectangle(
        [legend_box[0] + 3, legend_box[1] + 3, legend_box[2] + 3, legend_box[3] + 3],
        radius=10,
        fill=(15, 23, 42, 55),
    )
    draw.rounded_rectangle(
        legend_box,
        radius=10,
        fill=(255, 255, 255, 246),
        outline=(71, 85, 105, 235),
        width=2,
    )

    cur_x = lx0 + 18
    for lbl, col in legend_items:
        if "Enlace" in lbl or "Trayecto" in lbl:
            draw.line([(cur_x, ly0 + 24), (cur_x + 28, ly0 + 24)], fill=(*col, 255), width=7)
            tx_offset = 36
        else:
            draw.ellipse([cur_x + 2, ly0 + 13, cur_x + 24, ly0 + 35], fill=(*col, 255), outline=(255, 255, 255, 255), width=2)
            tx_offset = 32
        draw.text((cur_x + tx_offset, ly0 + 11), lbl, fill=(15, 23, 42, 255), font=font_hud)
        lb_box = draw.textbbox((0, 0), lbl, font=font_hud)
        cur_x += (lb_box[2] - lb_box[0]) + tx_offset + 28

    draw.text((lx0 + 18, ly0 + 46), attr_text, fill=(71, 85, 105, 255), font=font_attr)
    placed_boxes.append(legend_box)

    # 2. Trazar líneas de enlace RF más gruesas con halo blanco
    link_segments: List[Tuple[MapLink, Tuple[int, int], Tuple[int, int]]] = []
    for lnk in links:
        p1 = to_px(lnk.lat_a, lnk.lon_a)
        p2 = to_px(lnk.lat_b, lnk.lon_b)
        link_segments.append((lnk, p1, p2))

        if lnk.dashed:
            _draw_dashed_line(draw, p1, p2, (255, 255, 255, 245), width=15)
            _draw_dashed_line(draw, p1, p2, (*lnk.color, 250), width=8)
        else:
            draw.line([p1, p2], fill=(255, 255, 255, 245), width=15)
            draw.line([p1, p2], fill=(*lnk.color, 255), width=8)

        seg_len = math.hypot(p2[0] - p1[0], p2[1] - p1[1])
        if seg_len >= 110:
            ux = (p2[0] - p1[0]) / seg_len
            uy = (p2[1] - p1[1]) / seg_len
            nx, ny = -uy, ux
            tip_x = p1[0] + (p2[0] - p1[0]) * 0.62
            tip_y = p1[1] + (p2[1] - p1[1]) * 0.62
            arrow_pts = [
                (tip_x + ux * 15, tip_y + uy * 15),
                (tip_x - ux * 13 + nx * 11, tip_y - uy * 13 + ny * 11),
                (tip_x - ux * 13 - nx * 11, tip_y - uy * 13 - ny * 11),
            ]
            draw.polygon(arrow_pts, fill=(*lnk.color, 255), outline=(255, 255, 255, 255))

    # 3. Reservar área de todos los pines
    node_pixels: List[Tuple[MapNode, int, int]] = []
    for node in nodes:
        px, py = to_px(node.lat, node.lon)
        node_pixels.append((node, px, py))
        placed_boxes.append((px - 36, py - 76, px + 36, py + 8))

    # 4. Etiquetas centrales de distancia y azimut con alto contraste
    for lnk, p1, p2 in link_segments:
        if not lnk.label:
            continue
        mx = int(round((p1[0] + p2[0]) / 2.0))
        my = int(round((p1[1] + p2[1]) / 2.0))
        seg_len = max(1.0, math.hypot(p2[0] - p1[0], p2[1] - p1[1]))
        nx = -(p2[1] - p1[1]) / seg_len
        ny = (p2[0] - p1[0]) / seg_len

        bbox = draw.textbbox((0, 0), lnk.label, font=font_link_lbl)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]
        pad_x, pad_y = 16, 10
        box_w = tw + 2 * pad_x
        box_h = th + 2 * pad_y

        link_candidates = [
            (mx - box_w // 2, my - box_h // 2),
            (int(round(mx + nx * 42)) - box_w // 2, int(round(my + ny * 42)) - box_h // 2),
            (int(round(mx - nx * 42)) - box_w // 2, int(round(my - ny * 42)) - box_h // 2),
        ]

        chosen_lbox: Optional[Tuple[int, int, int, int]] = None
        for lx, ly in link_candidates:
            lx_c = max(22, min(width - box_w - 22, lx))
            ly_c = max(22, min(height - box_h - 110, ly))
            cand = (lx_c, ly_c, lx_c + box_w, ly_c + box_h)
            if not any(_boxes_overlap(cand, prev, pad=6) for prev in placed_boxes):
                chosen_lbox = cand
                break

        if chosen_lbox is None and len(links) <= 4:
            lx_c = max(22, min(width - box_w - 22, link_candidates[0][0]))
            ly_c = max(22, min(height - box_h - 110, link_candidates[0][1]))
            chosen_lbox = (lx_c, ly_c, lx_c + box_w, ly_c + box_h)

        if chosen_lbox is not None:
            draw.rounded_rectangle(
                [chosen_lbox[0] + 3, chosen_lbox[1] + 3, chosen_lbox[2] + 3, chosen_lbox[3] + 3],
                radius=10,
                fill=(15, 23, 42, 65),
            )
            draw.rounded_rectangle(
                chosen_lbox,
                radius=10,
                fill=(255, 255, 255, 248),
                outline=(*lnk.color, 255),
                width=3,
            )
            draw.text(
                (chosen_lbox[0] + pad_x - bbox[0], chosen_lbox[1] + pad_y - bbox[1]),
                lnk.label,
                fill=(15, 23, 42, 255),
                font=font_link_lbl,
            )
            placed_boxes.append(chosen_lbox)

    # 5. Dibujar pines y etiquetas de sitios con detección inteligente de bordes
    for node, px, py in node_pixels:
        _draw_pin_marker(draw, px, py, node.label, node.color, font_pin)

        short_name = (node.name or "").strip() or f"Sitio {node.label}"
        if len(short_name) > 30:
            short_name = short_name[:28].rstrip() + "..."
        tag_text = f"{node.label}: {short_name}"
        bbox = draw.textbbox((0, 0), tag_text, font=font_node_lbl)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]
        pad_x, pad_y = 16, 10
        box_w = tw + 2 * pad_x
        box_h = th + 2 * pad_y

        pos_above = (px - box_w // 2, py - 84 - box_h)
        pos_below = (px - box_w // 2, py + 14)
        pos_right = (px + 36, py - 44 - box_h // 2)
        pos_left = (px - 36 - box_w, py - 44 - box_h // 2)
        pos_above_left = (px - box_w + 24, py - 84 - box_h)
        pos_above_right = (px - 24, py - 84 - box_h)

        near_right = px > width * 0.68
        near_left = px < width * 0.32
        near_top = py < height * 0.24
        near_bottom = py > height * 0.72

        if near_right:
            candidates = [pos_left, pos_above_left, pos_below, pos_above, pos_right]
        elif near_left:
            candidates = [pos_right, pos_above_right, pos_below, pos_above, pos_left]
        elif near_top:
            candidates = [pos_below, pos_right, pos_left, pos_above]
        elif near_bottom:
            candidates = [pos_above, pos_right, pos_left, pos_below]
        else:
            candidates = [pos_above, pos_right, pos_left, pos_below, pos_above_left, pos_above_right]

        chosen_box: Optional[Tuple[int, int, int, int]] = None
        for cx0, cy0 in candidates:
            cx0_c = max(22, min(width - box_w - 22, cx0))
            cy0_c = max(22, min(height - box_h - 108, cy0))
            cand_box = (cx0_c, cy0_c, cx0_c + box_w, cy0_c + box_h)
            if not any(_boxes_overlap(cand_box, prev, pad=6) for prev in placed_boxes):
                chosen_box = cand_box
                break

        if chosen_box is None:
            cx0_c = max(22, min(width - box_w - 22, candidates[0][0]))
            cy0_c = max(22, min(height - box_h - 108, candidates[0][1]))
            chosen_box = (cx0_c, cy0_c, cx0_c + box_w, cy0_c + box_h)

        draw.rounded_rectangle(
            [chosen_box[0] + 3, chosen_box[1] + 3, chosen_box[2] + 3, chosen_box[3] + 3],
            radius=10,
            fill=(15, 23, 42, 65),
        )
        draw.rounded_rectangle(
            chosen_box,
            radius=10,
            fill=(255, 255, 255, 248),
            outline=(*node.color, 255),
            width=3,
        )
        draw.text(
            (chosen_box[0] + pad_x - bbox[0], chosen_box[1] + pad_y - bbox[1]),
            tag_text,
            fill=(15, 23, 42, 255),
            font=font_node_lbl,
        )
        placed_boxes.append(chosen_box)

    # Marco exterior limpio
    draw.rectangle([2, 2, width - 3, height - 3], outline=(30, 41, 59, 255), width=4)

    composed = Image.alpha_composite(img, overlay).convert("RGB")
    img.close()
    overlay.close()
    try:
        with io.BytesIO() as out:
            composed.save(out, format="PNG", dpi=(300, 300), optimize=True)
            return out.getvalue()
    finally:
        composed.close()


def render_ptp_map_png(
    site_a_name: str,
    lat_a: float,
    lon_a: float,
    site_b_name: str,
    lat_b: float,
    lon_b: float,
    dist_km: Optional[float] = None,
    az_ab: Optional[float] = None,
    width: int = 2200,
    height: int = 1140,
) -> bytes:
    """Genera el mapa geográfico 300 DPI para un enlace Punto a Punto (PTP)."""
    d_km = dist_km if (dist_km is not None and dist_km > 0) else haversine_distance(lat_a, lon_a, lat_b, lon_b)
    az = az_ab if az_ab is not None else calculate_bearing(lat_a, lon_a, lat_b, lon_b)[0]

    nodes = [
        MapNode(label="A", name=site_a_name, lat=lat_a, lon=lon_a, color=(2, 132, 199), role="Maestro"),
        MapNode(label="B", name=site_b_name, lat=lat_b, lon=lon_b, color=(220, 38, 38), role="Esclavo"),
    ]
    links = [
        MapLink(
            lat_a=lat_a,
            lon_a=lon_a,
            lat_b=lat_b,
            lon_b=lon_b,
            label=f"{d_km:.2f} km | Az: {az:.1f}°",
            color=(2, 132, 199),
            dashed=False,
        )
    ]
    return render_geographic_map_png(nodes=nodes, links=links, width=width, height=height, is_pmp=False)


def render_chain_map_png(
    hops: Sequence[ChainHopReportConfig],
    is_pmp: bool = False,
    width: int = 2200,
    height: int = 1180,
) -> bytes:
    """Genera el mapa geográfico consolidado 300 DPI para topologías Multi-Salto o PMP Radial."""
    if not hops:
        return render_geographic_map_png(nodes=[], links=[], width=width, height=height, is_pmp=is_pmp)

    nodes: List[MapNode] = []
    links: List[MapLink] = []
    seen_coords: set[Tuple[float, float, str]] = set()

    if is_pmp:
        ap = hops[0]
        nodes.append(
            MapNode(
                label="AP",
                name=ap.site_from_name,
                lat=ap.lat_a,
                lon=ap.lon_a,
                color=(37, 99, 235),
                role="Estación Base",
            )
        )
        for idx, h in enumerate(hops):
            letter = chr(66 + (idx % 25)) if idx < 25 else f"C{idx + 1}"
            nodes.append(
                MapNode(
                    label=letter,
                    name=h.site_to_name,
                    lat=h.lat_b,
                    lon=h.lon_b,
                    color=(5, 150, 105),
                    role="CPE",
                )
            )
            d_km = haversine_distance(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
            az, _ = calculate_bearing(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
            links.append(
                MapLink(
                    lat_a=h.lat_a,
                    lon_a=h.lon_a,
                    lat_b=h.lat_b,
                    lon_b=h.lon_b,
                    label=f"{d_km:.1f} km | Az: {az:.0f}°" if len(hops) <= 6 else (f"{d_km:.1f} km" if len(hops) <= 10 else ""),
                    color=(2, 132, 199) if idx == 0 else (16, 185, 129),
                    dashed=False,
                )
            )
    else:
        ordered_sites: List[Tuple[str, float, float]] = []
        for h in hops:
            key_a = (round(h.lat_a, 5), round(h.lon_a, 5), h.site_from_name.strip())
            if key_a not in seen_coords:
                seen_coords.add(key_a)
                ordered_sites.append((h.site_from_name, h.lat_a, h.lon_a))
            key_b = (round(h.lat_b, 5), round(h.lon_b, 5), h.site_to_name.strip())
            if key_b not in seen_coords:
                seen_coords.add(key_b)
                ordered_sites.append((h.site_to_name, h.lat_b, h.lon_b))

        total_sites = len(ordered_sites)
        for idx, (s_name, s_lat, s_lon) in enumerate(ordered_sites):
            letter = chr(65 + idx) if idx < 26 else f"S{idx + 1}"
            if idx == 0:
                color = (2, 132, 199)
            elif idx == total_sites - 1:
                color = (220, 38, 38)
            else:
                color = (245, 158, 11)
            nodes.append(MapNode(label=letter, name=s_name, lat=s_lat, lon=s_lon, color=color))

        for idx, h in enumerate(hops):
            d_km = haversine_distance(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
            az, _ = calculate_bearing(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
            links.append(
                MapLink(
                    lat_a=h.lat_a,
                    lon_a=h.lon_a,
                    lat_b=h.lat_b,
                    lon_b=h.lon_b,
                    label=f"S{idx + 1}: {d_km:.1f} km | Az: {az:.0f}°" if len(hops) <= 6 else "",
                    color=(2, 132, 199),
                    dashed=False,
                )
            )

    return render_geographic_map_png(nodes=nodes, links=links, width=width, height=height, is_pmp=is_pmp)
