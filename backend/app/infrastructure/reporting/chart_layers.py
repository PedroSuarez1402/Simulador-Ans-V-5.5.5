"""Capas de dibujo Pillow para cuadrícula, obstáculos, leyenda y ejes del perfil topográfico."""

from typing import Callable, List, Tuple
from PIL import Image, ImageDraw, ImageFont

RgbaColor = Tuple[int, int, int, int]
ToPxFn = Callable[[float, float], Tuple[int, int]]


def load_chart_fonts() -> Tuple[ImageFont.ImageFont, ImageFont.ImageFont, ImageFont.ImageFont, ImageFont.ImageFont]:
    """Carga las fuentes TrueType para títulos, etiquetas, ticks y leyenda."""
    try:
        return (
            ImageFont.truetype("arialbd.ttf", 28),
            ImageFont.truetype("arial.ttf", 26),
            ImageFont.truetype("arial.ttf", 23),
            ImageFont.truetype("arial.ttf", 20),
        )
    except Exception:
        default = ImageFont.load_default()
        return default, default, default, default


def draw_chart_grid_and_ticks(
    draw: ImageDraw.ImageDraw,
    to_px: ToPxFn,
    left_m: int,
    top_m: int,
    plot_w: int,
    plot_h: int,
    min_x: float,
    max_x: float,
    ymin: float,
    ymax: float,
    step_y: float,
    font_tick: ImageFont.ImageFont,
) -> None:
    """Dibuja la cuadrícula horizontal/vertical y las marcas numéricas en ambos ejes."""
    curr_y = ymin
    while curr_y <= ymax + 0.001:
        _, py = to_px(min_x, curr_y)
        draw.line([(left_m, py), (left_m + plot_w, py)], fill=(230, 234, 240, 255), width=2)
        draw.line([(left_m - 8, py), (left_m, py)], fill=(30, 30, 30, 255), width=2)
        draw.line([(left_m + plot_w, py), (left_m + plot_w + 8, py)], fill=(30, 30, 30, 255), width=2)
        lbl = f"{int(round(curr_y))}"
        bbox = draw.textbbox((0, 0), lbl, font=font_tick)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        draw.text((left_m - 14 - tw, py - th // 2 - 2), lbl, fill=(20, 20, 20, 255), font=font_tick)
        draw.text((left_m + plot_w + 14, py - th // 2 - 2), lbl, fill=(20, 20, 20, 255), font=font_tick)
        curr_y += step_y

    if max_x <= 2.0:
        step_x = 0.2
    elif max_x <= 12.0:
        step_x = 0.5
    elif max_x <= 25.0:
        step_x = 2.0
    else:
        step_x = 5.0

    curr_x = step_x
    while curr_x < max_x - step_x * 0.15:
        px, _ = to_px(curr_x, ymin)
        draw.line([(px, top_m), (px, top_m + plot_h)], fill=(235, 238, 242, 255), width=2)
        draw.line([(px, top_m + plot_h), (px, top_m + plot_h + 8)], fill=(30, 30, 30, 255), width=2)
        lbl = f"{curr_x:g}"
        bbox = draw.textbbox((0, 0), lbl, font=font_tick)
        draw.text((px - (bbox[2] - bbox[0]) // 2, top_m + plot_h + 14), lbl, fill=(20, 20, 20, 255), font=font_tick)
        curr_x = round(curr_x + step_x, 4)


def draw_obstacle_blocks(
    draw: ImageDraw.ImageDraw,
    dists: List[float],
    terr: List[float],
    heights: List[float],
    max_x: float,
    half_step_km: float,
    to_px: ToPxFn,
    fill_color: RgbaColor,
    outline_color: RgbaColor,
) -> None:
    """Dibuja bloques continuos de obstáculos (árboles o edificaciones) sobre la cota del terreno."""
    n_pts = len(dists)
    idx = 0
    while idx < n_pts:
        if heights[idx] > 0.5:
            seg_start = idx
            while idx < n_pts and heights[idx] > 0.5:
                idx += 1
            seg_end = idx

            poly_top: List[Tuple[int, int]] = []
            poly_bot: List[Tuple[int, int]] = []
            for j in range(seg_start, seg_end):
                xc = dists[j]
                xl = max(0.0, xc - half_step_km) if j == seg_start else (dists[j - 1] + xc) / 2.0
                xr = min(max_x, xc + half_step_km) if j == seg_end - 1 else (xc + dists[j + 1]) / 2.0
                g_m = terr[j]
                top_m_val = g_m + heights[j]
                poly_top.append(to_px(xl, top_m_val))
                poly_top.append(to_px(xr, top_m_val))
                poly_bot.insert(0, to_px(xr, g_m))
                poly_bot.insert(0, to_px(xl, g_m))

            poly_pts = poly_top + poly_bot
            if len(poly_pts) >= 3:
                draw.polygon(poly_pts, fill=fill_color, outline=outline_color)
        else:
            idx += 1


def draw_chart_legend_and_axes(
    img: Image.Image,
    draw: ImageDraw.ImageDraw,
    site_a_name: str,
    site_b_name: str,
    width: int,
    left_m: int,
    top_m: int,
    plot_w: int,
    plot_h: int,
    font_label: ImageFont.ImageFont,
    font_small: ImageFont.ImageFont,
) -> None:
    """Dibuja títulos de sitios, leyenda inferior, marca de agua y títulos de ejes X/Y."""
    draw.text((left_m + 18, top_m + 12), site_a_name.upper(), fill=(20, 20, 20, 255), font=font_label)
    b_label = site_b_name.upper()
    bbox_b = draw.textbbox((0, 0), b_label, font=font_label)
    draw.text((left_m + plot_w - (bbox_b[2] - bbox_b[0]) - 18, top_m + 12), b_label, fill=(20, 20, 20, 255), font=font_label)

    leg_y = top_m + plot_h - 36
    legend_items = [
        (left_m + 20, "Árboles (ETH 10m)", (46, 204, 46, 235), (24, 145, 24, 255)),
        (left_m + 245, "Edificaciones 2.5D / OSM", (220, 38, 38, 235), (153, 27, 27, 255)),
        (left_m + 525, "Fresnel 60%", (59, 130, 246, 130), (29, 78, 216, 255)),
        (left_m + 690, "Fresnel 100% (F1)", (125, 211, 252, 95), (14, 116, 144, 230)),
    ]
    for lx, label_txt, fill_c, out_c in legend_items:
        draw.rectangle([lx, leg_y + 4, lx + 22, leg_y + 20], fill=fill_c, outline=out_c)
        draw.text((lx + 28, leg_y), label_txt, fill=(40, 40, 40, 255), font=font_small)

    wm_text = "ANSCOMUNICACIONES S.A.S - ANSLINKS"
    bbox_wm = draw.textbbox((0, 0), wm_text, font=font_small)
    draw.text((left_m + plot_w - (bbox_wm[2] - bbox_wm[0]) - 20, leg_y), wm_text, fill=(155, 160, 170, 220), font=font_small)

    x_title = "Distancia en ruta (km)"
    bbox_xt = draw.textbbox((0, 0), x_title, font=font_label)
    draw.text((left_m + (plot_w - (bbox_xt[2] - bbox_xt[0])) // 2, top_m + plot_h + 52), x_title, fill=(15, 15, 15, 255), font=font_label)

    y_title = "Elevación sobre el nivel del mar (m)"
    txt_img = Image.new("RGBA", (plot_h, 45), (255, 255, 255, 0))
    try:
        txt_draw = ImageDraw.Draw(txt_img)
        bbox_yt = txt_draw.textbbox((0, 0), y_title, font=font_label)
        txt_draw.text(((plot_h - (bbox_yt[2] - bbox_yt[0])) // 2, 6), y_title, fill=(15, 15, 15, 255), font=font_label)
        left_rot = txt_img.rotate(90, expand=True)
        right_rot = txt_img.rotate(270, expand=True)
        try:
            img.paste(left_rot, (30, top_m), left_rot)
            img.paste(right_rot, (width - 75, top_m), right_rot)
        finally:
            left_rot.close()
            right_rot.close()
    finally:
        txt_img.close()
