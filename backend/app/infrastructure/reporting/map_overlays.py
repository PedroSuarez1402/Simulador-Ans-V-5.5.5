"""Tipos de mapa y helpers de dibujo HUD (pines, flecha Norte, escala, etiquetas y leyenda)."""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import List, Optional, Tuple
from PIL import ImageDraw, ImageFont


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


def load_map_font(size: int, bold: bool = False) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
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


def draw_dashed_line(
    draw: ImageDraw.ImageDraw,
    p1: Tuple[float, float],
    p2: Tuple[float, float],
    fill: Tuple[int, int, int, int],
    width: int,
    dash_len: float = 22.0,
    gap_len: float = 14.0,
) -> None:
    """Traza una línea segmentada entre dos píxeles."""
    dx, dy = p2[0] - p1[0], p2[1] - p1[1]
    dist = math.hypot(dx, dy)
    if dist < 1.0:
        return
    ux, uy = dx / dist, dy / dist
    pos = 0.0
    while pos < dist:
        seg_end = min(dist, pos + dash_len)
        draw.line([(p1[0] + ux * pos, p1[1] + uy * pos), (p1[0] + ux * seg_end, p1[1] + uy * seg_end)], fill=fill, width=width)
        pos += dash_len + gap_len


def boxes_overlap(a: Tuple[int, int, int, int], b: Tuple[int, int, int, int], pad: int = 8) -> bool:
    """Comprueba si dos cajas delimitadoras `(x0, y0, x1, y1)` se superponen."""
    return not (a[2] + pad < b[0] or a[0] - pad > b[2] or a[3] + pad < b[1] or a[1] - pad > b[3])


def draw_shadowed_card(
    draw: ImageDraw.ImageDraw,
    box: Tuple[int, int, int, int],
    outline: Tuple[int, int, int, int],
    width: int = 2,
    fill: Tuple[int, int, int, int] = (255, 255, 255, 248),
    shadow_alpha: int = 65,
) -> None:
    """Dibuja una tarjeta redondeada con sombra paralela."""
    draw.rounded_rectangle([box[0] + 3, box[1] + 3, box[2] + 3, box[3] + 3], radius=10, fill=(15, 23, 42, shadow_alpha))
    draw.rounded_rectangle(box, radius=10, fill=fill, outline=outline, width=width)


def draw_pin_marker(
    draw: ImageDraw.ImageDraw,
    px: int,
    py: int,
    label: str,
    color: Tuple[int, int, int],
    font_pin: ImageFont.ImageFont | ImageFont.FreeTypeFont,
) -> None:
    """Dibuja un marcador de sitio georreferenciado de alto contraste."""
    r, cy = 28, py - 44
    draw.ellipse([px - 16, py - 5, px + 16, py + 6], fill=(15, 23, 42, 95))
    draw.polygon([(px - 24, cy + 12), (px + 24, cy + 12), (px, py + 5)], fill=(15, 23, 42, 180))
    draw.ellipse([px - r - 6, cy - r - 6, px + r + 6, cy + r + 6], fill=(15, 23, 42, 180))
    draw.polygon([(px - 22, cy + 12), (px + 22, cy + 12), (px, py + 3)], fill=(255, 255, 255, 255))
    draw.ellipse([px - r - 4, cy - r - 4, px + r + 4, cy + r + 4], fill=(255, 255, 255, 255))
    draw.polygon([(px - 18, cy + 14), (px + 18, cy + 14), (px, py)], fill=(*color, 255))
    draw.ellipse([px - r, cy - r, px + r, cy + r], fill=(*color, 255))

    bbox = draw.textbbox((0, 0), label, font=font_pin)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    draw.text((px - tw / 2.0 - bbox[0], cy - th / 2.0 - bbox[1]), label, fill=(255, 255, 255, 255), font=font_pin)


def draw_scale_bar(
    draw: ImageDraw.ImageDraw,
    zoom: int,
    center_lat: float,
    base_scale: float,
    x: int,
    y: int,
    font_scale: ImageFont.ImageFont | ImageFont.FreeTypeFont,
) -> Tuple[int, int, int, int]:
    """Dibuja una barra de escala gráfica legible y devuelve su caja delimitadora."""
    lat_c = max(-85.051128, min(85.051128, float(center_lat)))
    meters_per_px = (156543.03392 * math.cos(math.radians(lat_c)) / float(1 << zoom)) / base_scale
    target_m = meters_per_px * 260.0
    nice_steps = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 15000, 20000, 25000, 50000, 100000, 200000]
    chosen_m = min(nice_steps, key=lambda v: abs(v - target_m))
    bar_px = max(90, int(round(chosen_m / max(meters_per_px, 0.01))))
    lbl = f"Escala: {chosen_m // 1000} km" if chosen_m >= 1000 else f"Escala: {chosen_m} m"

    bbox = draw.textbbox((0, 0), lbl, font=font_scale)
    card_box = (x - 16, y - 44, x + max(bar_px, bbox[2] - bbox[0]) + 24, y + 20)
    draw_shadowed_card(draw, card_box, outline=(71, 85, 105, 235), fill=(255, 255, 255, 246), shadow_alpha=55)
    draw.text((x, y - 36), lbl, fill=(15, 23, 42, 255), font=font_scale)
    draw.rectangle([x, y, x + bar_px // 2, y + 10], fill=(15, 23, 42, 255), outline=(15, 23, 42, 255))
    draw.rectangle([x + bar_px // 2, y, x + bar_px, y + 10], fill=(255, 255, 255, 255), outline=(15, 23, 42, 255), width=2)
    return card_box


def draw_north_arrow(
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
    draw.text((cx - (bbox[2] - bbox[0]) / 2.0 - bbox[0], cy + 7), "N", fill=(15, 23, 42, 255), font=font_bold)
    return box


def draw_legend_card(
    draw: ImageDraw.ImageDraw,
    width: int,
    height: int,
    scale_box: Tuple[int, int, int, int],
    is_pmp: bool,
    node_count: int,
    tile_attr: Optional[str],
    font_hud: ImageFont.ImageFont | ImageFont.FreeTypeFont,
    font_attr: ImageFont.ImageFont | ImageFont.FreeTypeFont,
) -> Tuple[int, int, int, int]:
    """Dibuja la tarjeta de leyenda inferior derecha y devuelve su caja delimitadora."""
    if is_pmp:
        legend_items: List[Tuple[str, Tuple[int, int, int]]] = [
            ("Estación Base (AP)", (37, 99, 235)), ("Suscriptor (CPE)", (5, 150, 105)), ("Enlace Radial", (2, 132, 199))
        ]
    elif node_count <= 2:
        legend_items = [("Sitio A (Maestro)", (2, 132, 199)), ("Sitio B (Esclavo)", (220, 38, 38)), ("Trayecto Enlace RF", (2, 132, 199))]
    else:
        legend_items = [("Origen (A)", (2, 132, 199)), ("Destino", (220, 38, 38)), ("Repetidor", (245, 158, 11)), ("Enlace RF", (2, 132, 199))]

    attr_text = f"Base cartográfica: {tile_attr or 'Cuadrícula Geodésica WGS-84'}"
    leg_text_w = sum((draw.textbbox((0, 0), lbl, font=font_hud)[2] - draw.textbbox((0, 0), lbl, font=font_hud)[0]) + 66 for lbl, _ in legend_items)
    attr_w = (draw.textbbox((0, 0), attr_text, font=font_attr)[2] - draw.textbbox((0, 0), attr_text, font=font_attr)[0]) + 32
    lx0 = max(scale_box[2] + 24, width - max(leg_text_w + 28, attr_w + 28) - 26)
    ly0 = height - 98
    legend_box = (lx0, ly0, width - 24, height - 20)

    draw_shadowed_card(draw, legend_box, outline=(71, 85, 105, 235), fill=(255, 255, 255, 246), shadow_alpha=55)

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
    return legend_box
