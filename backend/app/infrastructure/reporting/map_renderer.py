"""Orquestación de renderizado de mapas geográficos en PNG (300 DPI) con Pillow."""

from __future__ import annotations

import io
import math
from typing import List, Optional, Sequence, Tuple

from PIL import Image, ImageDraw
import requests

from app.api.v1.schemas.report import ChainHopReportConfig
from app.domain.rf_math import calculate_bearing, haversine_distance
from app.infrastructure.reporting.map_overlays import (
    MapLink,
    MapNode,
    boxes_overlap,
    draw_dashed_line,
    draw_legend_card,
    draw_north_arrow,
    draw_pin_marker,
    draw_scale_bar,
    draw_shadowed_card,
    load_map_font,
)
from app.infrastructure.reporting.map_tiles import (
    build_basemap,
    choose_zoom_and_viewport,
    choose_zoom_and_viewport as _choose_zoom_and_viewport,
    latlon_to_world_px,
    latlon_to_world_px as _latlon_to_world_px,
)

__all__ = [
    "MapLink",
    "MapNode",
    "_choose_zoom_and_viewport",
    "_latlon_to_world_px",
    "render_chain_map_png",
    "render_geographic_map_png",
    "render_ptp_map_png",
]


def _render_empty_map(width: int, height: int) -> bytes:
    img = Image.new("RGB", (width, height), (244, 246, 249))
    draw = ImageDraw.Draw(img)
    draw.rectangle([16, 16, width - 16, height - 16], outline=(203, 213, 225), width=3)
    draw.text((width // 2 - 280, height // 2 - 18), "Sin coordenadas válidas para mapa geográfico", fill=(71, 85, 105), font=load_map_font(32, bold=True))
    with io.BytesIO() as out:
        img.save(out, format="PNG", dpi=(300, 300), optimize=True)
        img.close()
        return out.getvalue()


def _place_label_box(
    candidates: List[Tuple[int, int]],
    box_w: int,
    box_h: int,
    width: int,
    max_y: int,
    placed_boxes: List[Tuple[int, int, int, int]],
    fallback_first: bool = True,
) -> Optional[Tuple[int, int, int, int]]:
    for cx0, cy0 in candidates:
        cx0_c = max(22, min(width - box_w - 22, cx0))
        cy0_c = max(22, min(max_y, cy0))
        cand = (cx0_c, cy0_c, cx0_c + box_w, cy0_c + box_h)
        if not any(boxes_overlap(cand, prev, pad=6) for prev in placed_boxes):
            return cand
    if fallback_first and candidates:
        cx0_c = max(22, min(width - box_w - 22, candidates[0][0]))
        cy0_c = max(22, min(max_y, candidates[0][1]))
        return (cx0_c, cy0_c, cx0_c + box_w, cy0_c + box_h)
    return None


def render_geographic_map_png(
    nodes: Sequence[MapNode],
    links: Sequence[MapLink],
    width: int = 2200,
    height: int = 1160,
    is_pmp: bool = False,
) -> bytes:
    """Renderiza un mapa geográfico 300 DPI con nodos, enlaces, escala y leyenda."""
    if not nodes:
        return _render_empty_map(width, height)

    zoom, center_wx, center_wy, center_lat, base_scale = choose_zoom_and_viewport(nodes, width, height)
    half_base_w, half_base_h = (width / base_scale) / 2.0, (height / base_scale) / 2.0

    basemap_rgb, tile_attr = build_basemap(
        zoom, center_wx, center_wy, width, height, base_scale, http_get=requests.get
    )
    img = basemap_rgb.convert("RGBA")
    basemap_rgb.close()
    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay, "RGBA")

    font_pin = load_map_font(26, bold=True)
    font_node_lbl = load_map_font(30, bold=True)
    font_link_lbl = load_map_font(27, bold=True)
    font_hud = load_map_font(23, bold=True)
    font_attr = load_map_font(20, bold=False)

    def to_px(lat: float, lon: float) -> Tuple[int, int]:
        wx, wy = latlon_to_world_px(lat, lon, zoom)
        return int(round((wx - (center_wx - half_base_w)) * base_scale)), int(round((wy - (center_wy - half_base_h)) * base_scale))

    placed_boxes: List[Tuple[int, int, int, int]] = [draw_north_arrow(draw, width - 64, 64, load_map_font(24, bold=True))]
    scale_box = draw_scale_bar(draw, zoom, center_lat, base_scale, 42, height - 44, font_hud)
    placed_boxes.append(scale_box)
    placed_boxes.append(draw_legend_card(draw, width, height, scale_box, is_pmp, len(nodes), tile_attr, font_hud, font_attr))

    link_segments: List[Tuple[MapLink, Tuple[int, int], Tuple[int, int]]] = []
    for lnk in links:
        p1, p2 = to_px(lnk.lat_a, lnk.lon_a), to_px(lnk.lat_b, lnk.lon_b)
        link_segments.append((lnk, p1, p2))
        if lnk.dashed:
            draw_dashed_line(draw, p1, p2, (255, 255, 255, 245), width=15)
            draw_dashed_line(draw, p1, p2, (*lnk.color, 250), width=8)
        else:
            draw.line([p1, p2], fill=(255, 255, 255, 245), width=15)
            draw.line([p1, p2], fill=(*lnk.color, 255), width=8)

        seg_len = math.hypot(p2[0] - p1[0], p2[1] - p1[1])
        if seg_len >= 110:
            ux, uy = (p2[0] - p1[0]) / seg_len, (p2[1] - p1[1]) / seg_len
            nx, ny = -uy, ux
            tip_x, tip_y = p1[0] + (p2[0] - p1[0]) * 0.62, p1[1] + (p2[1] - p1[1]) * 0.62
            draw.polygon(
                [(tip_x + ux * 15, tip_y + uy * 15), (tip_x - ux * 13 + nx * 11, tip_y - uy * 13 + ny * 11), (tip_x - ux * 13 - nx * 11, tip_y - uy * 13 - ny * 11)],
                fill=(*lnk.color, 255), outline=(255, 255, 255, 255),
            )

    node_pixels: List[Tuple[MapNode, int, int]] = []
    for node in nodes:
        px, py = to_px(node.lat, node.lon)
        node_pixels.append((node, px, py))
        placed_boxes.append((px - 36, py - 76, px + 36, py + 8))

    for lnk, p1, p2 in link_segments:
        if not lnk.label:
            continue
        mx, my = int(round((p1[0] + p2[0]) / 2.0)), int(round((p1[1] + p2[1]) / 2.0))
        seg_len = max(1.0, math.hypot(p2[0] - p1[0], p2[1] - p1[1]))
        nx, ny = -(p2[1] - p1[1]) / seg_len, (p2[0] - p1[0]) / seg_len
        bbox = draw.textbbox((0, 0), lnk.label, font=font_link_lbl)
        box_w, box_h = (bbox[2] - bbox[0]) + 32, (bbox[3] - bbox[1]) + 20
        cands = [
            (mx - box_w // 2, my - box_h // 2),
            (int(round(mx + nx * 42)) - box_w // 2, int(round(my + ny * 42)) - box_h // 2),
            (int(round(mx - nx * 42)) - box_w // 2, int(round(my - ny * 42)) - box_h // 2),
        ]
        chosen = _place_label_box(cands, box_w, box_h, width, height - box_h - 110, placed_boxes, fallback_first=len(links) <= 4)
        if chosen is not None:
            draw_shadowed_card(draw, chosen, outline=(*lnk.color, 255), width=3)
            draw.text((chosen[0] + 16 - bbox[0], chosen[1] + 10 - bbox[1]), lnk.label, fill=(15, 23, 42, 255), font=font_link_lbl)
            placed_boxes.append(chosen)

    for node, px, py in node_pixels:
        draw_pin_marker(draw, px, py, node.label, node.color, font_pin)
        short_name = (node.name or "").strip() or f"Sitio {node.label}"
        short_name = (short_name[:28].rstrip() + "...") if len(short_name) > 30 else short_name
        tag_text = f"{node.label}: {short_name}"
        bbox = draw.textbbox((0, 0), tag_text, font=font_node_lbl)
        box_w, box_h = (bbox[2] - bbox[0]) + 32, (bbox[3] - bbox[1]) + 20
        pos_above, pos_below = (px - box_w // 2, py - 84 - box_h), (px - box_w // 2, py + 14)
        pos_right, pos_left = (px + 36, py - 44 - box_h // 2), (px - 36 - box_w, py - 44 - box_h // 2)
        pos_al, pos_ar = (px - box_w + 24, py - 84 - box_h), (px - 24, py - 84 - box_h)

        cands = (
            [pos_left, pos_al, pos_below, pos_above, pos_right] if px > width * 0.68 else
            [pos_right, pos_ar, pos_below, pos_above, pos_left] if px < width * 0.32 else
            [pos_below, pos_right, pos_left, pos_above] if py < height * 0.24 else
            [pos_above, pos_right, pos_left, pos_below] if py > height * 0.72 else
            [pos_above, pos_right, pos_left, pos_below, pos_al, pos_ar]
        )
        chosen = _place_label_box(cands, box_w, box_h, width, height - box_h - 108, placed_boxes, fallback_first=True)
        assert chosen is not None
        draw_shadowed_card(draw, chosen, outline=(*node.color, 255), width=3)
        draw.text((chosen[0] + 16 - bbox[0], chosen[1] + 10 - bbox[1]), tag_text, fill=(15, 23, 42, 255), font=font_node_lbl)
        placed_boxes.append(chosen)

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
    site_a_name: str, lat_a: float, lon_a: float,
    site_b_name: str, lat_b: float, lon_b: float,
    dist_km: Optional[float] = None, az_ab: Optional[float] = None,
    width: int = 2200, height: int = 1140,
) -> bytes:
    """Genera el mapa geográfico 300 DPI para un enlace Punto a Punto (PTP)."""
    d_km = dist_km if (dist_km is not None and dist_km > 0) else haversine_distance(lat_a, lon_a, lat_b, lon_b)
    az = az_ab if az_ab is not None else calculate_bearing(lat_a, lon_a, lat_b, lon_b)[0]
    nodes = [
        MapNode(label="A", name=site_a_name, lat=lat_a, lon=lon_a, color=(2, 132, 199), role="Maestro"),
        MapNode(label="B", name=site_b_name, lat=lat_b, lon=lon_b, color=(220, 38, 38), role="Esclavo"),
    ]
    links = [MapLink(lat_a=lat_a, lon_a=lon_a, lat_b=lat_b, lon_b=lon_b, label=f"{d_km:.2f} km | Az: {az:.1f}°")]
    return render_geographic_map_png(nodes=nodes, links=links, width=width, height=height, is_pmp=False)


def render_chain_map_png(
    hops: Sequence[ChainHopReportConfig], is_pmp: bool = False, width: int = 2200, height: int = 1180,
) -> bytes:
    """Genera el mapa geográfico consolidado 300 DPI para topologías Multi-Salto o PMP Radial."""
    if not hops:
        return render_geographic_map_png(nodes=[], links=[], width=width, height=height, is_pmp=is_pmp)

    nodes: List[MapNode] = []
    links: List[MapLink] = []
    seen_coords: set[Tuple[float, float, str]] = set()

    if is_pmp:
        ap = hops[0]
        nodes.append(MapNode(label="AP", name=ap.site_from_name, lat=ap.lat_a, lon=ap.lon_a, color=(37, 99, 235), role="Estación Base"))
        for idx, h in enumerate(hops):
            letter = chr(66 + (idx % 25)) if idx < 25 else f"C{idx + 1}"
            nodes.append(MapNode(label=letter, name=h.site_to_name, lat=h.lat_b, lon=h.lon_b, color=(5, 150, 105), role="CPE"))
            d_km = haversine_distance(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
            az, _ = calculate_bearing(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
            lbl = f"{d_km:.1f} km | Az: {az:.0f}°" if len(hops) <= 6 else (f"{d_km:.1f} km" if len(hops) <= 10 else "")
            links.append(MapLink(lat_a=h.lat_a, lon_a=h.lon_a, lat_b=h.lat_b, lon_b=h.lon_b, label=lbl, color=(2, 132, 199) if idx == 0 else (16, 185, 129)))
    else:
        ordered_sites: List[Tuple[str, float, float]] = []
        for h in hops:
            for name_s, lat_s, lon_s in ((h.site_from_name, h.lat_a, h.lon_a), (h.site_to_name, h.lat_b, h.lon_b)):
                key = (round(lat_s, 5), round(lon_s, 5), name_s.strip())
                if key not in seen_coords:
                    seen_coords.add(key)
                    ordered_sites.append((name_s, lat_s, lon_s))
        for idx, (s_name, s_lat, s_lon) in enumerate(ordered_sites):
            letter = chr(65 + idx) if idx < 26 else f"S{idx + 1}"
            color = (2, 132, 199) if idx == 0 else ((220, 38, 38) if idx == len(ordered_sites) - 1 else (245, 158, 11))
            nodes.append(MapNode(label=letter, name=s_name, lat=s_lat, lon=s_lon, color=color))
        for idx, h in enumerate(hops):
            d_km = haversine_distance(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
            az, _ = calculate_bearing(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
            links.append(MapLink(lat_a=h.lat_a, lon_a=h.lon_a, lat_b=h.lat_b, lon_b=h.lon_b, label=f"S{idx + 1}: {d_km:.1f} km | Az: {az:.0f}°" if len(hops) <= 6 else ""))

    return render_geographic_map_png(nodes=nodes, links=links, width=width, height=height, is_pmp=is_pmp)
