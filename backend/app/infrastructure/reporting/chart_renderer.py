"""Renderizado de perfiles topográficos en PNG (300 DPI) con Pillow."""

import io
import math
from typing import List, Tuple
from PIL import Image, ImageDraw

from app.api.v1.schemas.profile import ProfilePoint
from app.domain.constants import DEFAULT_K_FACTOR, EARTH_RADIUS_KM
from app.infrastructure.reporting.chart_geometry import (
    _ensure_hop_profile_points,
    _sync_points_geometry,
)
from app.infrastructure.reporting.chart_layers import (
    draw_chart_grid_and_ticks,
    draw_chart_legend_and_axes,
    draw_obstacle_blocks,
    load_chart_fonts,
)

__all__ = [
    "_ensure_hop_profile_points",
    "_sync_points_geometry",
    "render_profile_chart_png",
]


def _encode_png(img: Image.Image) -> bytes:
    """Convierte la imagen RGBA a RGB y la serializa en PNG de 300 DPI."""
    rgb_conv = img.convert("RGB")
    img.close()
    try:
        with io.BytesIO() as out:
            rgb_conv.save(out, format="PNG", dpi=(300, 300), compress_level=4)
            return out.getvalue()
    finally:
        rgb_conv.close()


def render_profile_chart_png(
    puntos: List[ProfilePoint],
    site_a_name: str,
    site_b_name: str,
    height_a_m: float,
    height_b_m: float,
    factor_k: float = DEFAULT_K_FACTOR,
    width: int = 2200,
    height: int = 1620,
    focus_fresnel: bool = False,
) -> bytes:
    """Renderiza una imagen PNG de alta resolución (2200x1620 px, 300 DPI) del perfil topográfico."""
    img = Image.new("RGBA", (width, height), (255, 255, 255, 255))
    draw = ImageDraw.Draw(img, "RGBA")
    font_title, font_label, font_tick, font_small = load_chart_fonts()

    left_m, right_m, top_m, bottom_m = 165, 165, 55, 115
    plot_w, plot_h = width - left_m - right_m, height - top_m - bottom_m

    if not puntos or len(puntos) < 2:
        draw.rectangle([left_m, top_m, left_m + plot_w, top_m + plot_h], outline=(40, 40, 40, 255), width=3)
        draw.text((left_m + 60, top_m + plot_h // 2), "Sin datos de perfil topográfico", fill=(80, 80, 80, 255), font=font_title)
        return _encode_png(img)

    dists = [float(p.distancia_km) for p in puntos]
    terr_raw = [float(p.elevacion_terreno_m) for p in puntos]
    trees = [float(p.altura_arbol_m or 0.0) for p in puntos]
    bldgs = [float(getattr(p, "altura_edificio_m", 0.0) or 0.0) for p in puntos]
    los = [float(p.cota_los_m) for p in puntos]
    f_up = [float(p.fresnel_superior_m) for p in puntos]
    f_low = [float(p.fresnel_inferior_m) for p in puntos]
    f1_up = [l + max(0.0, fu - l) / 0.60 for l, fu in zip(los, f_up)]
    f1_low = [l - max(0.0, l - fl) / 0.60 for l, fl in zip(los, f_low)]

    min_x, max_x = 0.0, max(0.01, dists[-1])
    k_eff = max(float(factor_k), 0.1)
    k_worst = min(k_eff, 0.667)
    bulge = [((x * max(max_x - x, 0.0)) / (2.0 * EARTH_RADIUS_KM * k_eff)) * 1000.0 for x in dists]
    bulge_worst = [((x * max(max_x - x, 0.0)) / (2.0 * EARTH_RADIUS_KM * k_worst)) * 1000.0 for x in dists]
    terr = [t + b for t, b in zip(terr_raw, bulge)]
    terr_worst = [t + bw for t, bw in zip(terr_raw, bulge_worst)]

    valid_terr = [t for t in terr if t > 0.0]
    min_elev = min(valid_terr) if (valid_terr and len(valid_terr) >= len(terr) * 0.8 and min(valid_terr) > 50.0) else min(terr)
    max_top = max(max(f1_up), max(t + max(tr, bl) for t, tr, bl in zip(terr, trees, bldgs)), terr[0] + height_a_m, terr[-1] + height_b_m)

    full_ymin, full_ymax = min_elev - 15.0, max_top + 15.0
    raw_ymin = max(full_ymin, min(f1_low) - 45.0) if focus_fresnel else full_ymin
    raw_ymax = (max(f1_up) + 15.0) if focus_fresnel else full_ymax
    y_span = max(20.0, raw_ymax - raw_ymin)

    step_y = 5.0 if y_span <= 60 else (10.0 if y_span <= 140 else (20.0 if y_span <= 300 else (50.0 if y_span <= 600 else (100.0 if y_span <= 1400 else 200.0))))
    ymin = math.floor(raw_ymin / step_y) * step_y
    ymax = max(ymin + 50.0, math.ceil(raw_ymax / step_y) * step_y)

    def to_px(x_km: float, y_m: float) -> Tuple[int, int]:
        px = int(round(left_m + ((x_km - min_x) / (max_x - min_x)) * plot_w))
        py = int(round(top_m + plot_h - ((y_m - ymin) / (ymax - ymin)) * plot_h))
        return max(left_m, min(left_m + plot_w, px)), max(top_m, min(top_m + plot_h, py))

    draw_chart_grid_and_ticks(draw, to_px, left_m, top_m, plot_w, plot_h, min_x, max_x, ymin, ymax, step_y, font_tick)

    half_step_km = max(0.008, ((max_x - min_x) / max(1, len(puntos) - 1)) * 0.48)
    draw_obstacle_blocks(draw, dists, terr, trees, max_x, half_step_km, to_px, (46, 204, 46, 235), (24, 145, 24, 255))
    draw_obstacle_blocks(draw, dists, terr, bldgs, max_x, half_step_km, to_px, (220, 38, 38, 235), (153, 27, 27, 255))

    terr_px = [to_px(x, y) for x, y in zip(dists, terr)]
    draw.polygon(terr_px + [to_px(dists[-1], ymin), to_px(dists[0], ymin)], fill=(215, 202, 188, 95))
    draw.line([(px, min(top_m + plot_h, py + 7)) for px, py in terr_px], fill=(210, 210, 210, 190), width=6)
    draw.line(terr_px, fill=(140, 88, 40, 255), width=4)

    f1_up_px, f1_low_px = [to_px(x, y) for x, y in zip(dists, f1_up)], [to_px(x, y) for x, y in zip(dists, f1_low)]
    if len(f1_up_px) >= 2:
        draw.polygon(f1_up_px + list(reversed(f1_low_px)), fill=(125, 211, 252, 70))
        draw.line(f1_up_px, fill=(14, 116, 144, 215), width=2)
        draw.line(f1_low_px, fill=(14, 116, 144, 215), width=2)

    f_up_px, f_low_px = [to_px(x, y) for x, y in zip(dists, f_up)], [to_px(x, y) for x, y in zip(dists, f_low)]
    if len(f_up_px) >= 2:
        draw.polygon(f_up_px + list(reversed(f_low_px)), fill=(59, 130, 246, 120))
        draw.line(f_up_px, fill=(29, 78, 216, 255), width=2)
        draw.line(f_low_px, fill=(29, 78, 216, 255), width=2)

    draw.line([to_px(x, y) for x, y in zip(dists, terr_worst)], fill=(120, 125, 135, 210), width=2)
    draw.line([to_px(x, y) for x, y in zip(dists, los)], fill=(227, 26, 28, 240), width=2)
    draw.line([to_px(dists[0], terr[0]), to_px(dists[0], terr[0] + height_a_m)], fill=(30, 30, 30, 255), width=5)
    draw.line([to_px(dists[-1], terr[-1]), to_px(dists[-1], terr[-1] + height_b_m)], fill=(30, 30, 30, 255), width=5)
    draw.rectangle([left_m, top_m, left_m + plot_w, top_m + plot_h], outline=(20, 20, 20, 255), width=3)

    draw_chart_legend_and_axes(img, draw, site_a_name, site_b_name, width, left_m, top_m, plot_w, plot_h, font_label, font_small)
    return _encode_png(img)
