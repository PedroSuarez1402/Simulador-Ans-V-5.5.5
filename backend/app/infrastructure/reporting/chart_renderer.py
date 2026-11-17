"""Módulo de infraestructura para renderizado de perfiles topográficos en PNG (300 DPI) con Pillow."""

import io
import math
from typing import List, Tuple

from PIL import Image, ImageDraw, ImageFont

from app.api.v1.schemas.profile import ProfilePoint
from app.api.v1.schemas.report import ChainHopReportConfig
from app.domain.constants import DEFAULT_K_FACTOR, EARTH_RADIUS_KM
from app.domain.rf_math import calculate_profile_geometry
from app.infrastructure.canopy.gee_provider import compute_combined_canopy_profile
from app.infrastructure.elevation.dem_provider import get_elevation_profile


def _sync_points_geometry(
    pts: List[ProfilePoint],
    height_a_m: float,
    height_b_m: float,
    freq_ghz: float,
    factor_k: float = DEFAULT_K_FACTOR,
) -> List[ProfilePoint]:
    """Recalcula y sincroniza la geometría LOS y Fresnel con las alturas reales de antena A y B."""
    if not pts or len(pts) < 2:
        return pts

    elevations = [float(p.elevacion_terreno_m) for p in pts]
    distances = [float(p.distancia_km) for p in pts]
    geom = calculate_profile_geometry(
        elevations=elevations,
        distances_km=distances,
        height_a_m=height_a_m,
        height_b_m=height_b_m,
        freq_ghz=freq_ghz,
        k_factor=factor_k,
    )

    synced: List[ProfilePoint] = []
    for idx, p in enumerate(pts):
        terr_curved = float(geom["terrain_curved_m"][idx])
        cota_los = round(float(geom["los_m"][idx]), 2)
        cota_los_worst = round(float(geom["los_worst_m"][idx]), 2)
        fresnel_up = round(float(geom["fresnel_upper_m"][idx]), 2)
        fresnel_low = round(float(geom["fresnel_lower_m"][idx]), 2)

        tree_h = max(0.0, float(p.altura_arbol_m or 0.0))
        bldg_h = max(0.0, float(getattr(p, "altura_edificio_m", 0.0) or 0.0))
        obs_top = round(terr_curved + max(tree_h, bldg_h), 2)

        margen_los = round(cota_los - obs_top, 2)
        margen_fresnel = round(fresnel_low - obs_top, 2)
        clearance = round(min(margen_los, margen_fresnel), 2)

        if margen_los < 0:
            status_str = "🔴 Obstruye LOS"
        elif margen_fresnel < 0:
            status_str = "🟠 Invade Fresnel 60%"
        else:
            status_str = "🟢 Despejado"

        synced.append(
            p.model_copy(
                update={
                    "cota_los_m": cota_los,
                    "cota_los_worst_m": cota_los_worst,
                    "fresnel_superior_m": fresnel_up,
                    "fresnel_inferior_m": fresnel_low,
                    "cota_obstruccion_m": obs_top,
                    "margen_los_m": margen_los,
                    "margen_fresnel_m": margen_fresnel,
                    "margen_despeje_m": clearance,
                    "status": status_str,
                }
            )
        )
    return synced


def _ensure_hop_profile_points(h: ChainHopReportConfig) -> List[ProfilePoint]:
    """Garantiza que un salto cuente con su perfil topográfico completo (terreno + dosel + edificaciones).

    Si el frontend no envió los puntos de este salto (o solo envió terreno SRTM sin arborización),
    los calcula automáticamente en el backend para que tanto el despeje mínimo de la tabla resumen
    como el gráfico de alta resolución se generen en TODOS los saltos.
    """
    pts: List[ProfilePoint] = list(h.puntos) if h.puntos else []

    if len(pts) < 2:
        try:
            elev_points = get_elevation_profile(
                lat_a=h.lat_a,
                lon_a=h.lon_a,
                lat_b=h.lat_b,
                lon_b=h.lon_b,
                samples=100,
                smooth=True,
            )
            elevations = [p["elevacion_m"] for p in elev_points]
            distances = [p["distancia_km"] for p in elev_points]
            geom = calculate_profile_geometry(
                elevations=elevations,
                distances_km=distances,
                height_a_m=h.height_a_m,
                height_b_m=h.height_b_m,
                freq_ghz=h.frecuencia_ghz,
                k_factor=h.factor_k,
            )
            pts = []
            for idx, pt in enumerate(elev_points):
                clearance = round(float(geom["clearance_terrain_m"][idx]), 2)
                terr_curved = round(float(geom["terrain_curved_m"][idx]), 2)
                fresnel_low = round(float(geom["fresnel_lower_m"][idx]), 2)
                cota_los = round(float(geom["los_m"][idx]), 2)
                status_str = (
                    "🔴 Obstruye LOS"
                    if clearance < 0
                    else ("🟠 Invade Fresnel 60%" if (fresnel_low < terr_curved) else "🟢 Despejado")
                )
                pts.append(
                    ProfilePoint(
                        sample_index=idx,
                        distancia_km=pt["distancia_km"],
                        lat=pt["lat"],
                        lon=pt["lon"],
                        elevacion_terreno_m=pt["elevacion_m"],
                        cota_los_m=cota_los,
                        cota_los_worst_m=round(float(geom["los_worst_m"][idx]), 2),
                        fresnel_superior_m=round(float(geom["fresnel_upper_m"][idx]), 2),
                        fresnel_inferior_m=fresnel_low,
                        altura_arbol_m=0.0,
                        cota_obstruccion_m=terr_curved,
                        margen_los_m=round(cota_los - terr_curved, 2),
                        margen_fresnel_m=round(fresnel_low - terr_curved, 2),
                        margen_despeje_m=clearance,
                        status=status_str,
                    )
                )
        except Exception:
            return pts

    if len(pts) >= 2:
        has_canopy_or_bldg = any(
            (p.altura_arbol_auto_m or 0.0) > 0.0
            or (p.altura_edificio_auto_m or 0.0) > 0.0
            or (p.altura_arbol_m or 0.0) > 0.0
            or (getattr(p, "altura_edificio_m", 0.0) or 0.0) > 0.0
            for p in pts
        )
        if not has_canopy_or_bldg:
            try:
                raw_dicts = [p.model_dump() for p in pts]
                combined = compute_combined_canopy_profile(
                    points=raw_dicts,
                    exclusions=[],
                    overrides=[],
                    point_overrides={},
                    point_building_overrides={},
                    manual_obstacles=[],
                    project_id=None,
                )
                pts = [
                    ProfilePoint(
                        sample_index=pt["sample_index"],
                        distancia_km=pt["distancia_km"],
                        lat=pt["lat"],
                        lon=pt["lon"],
                        elevacion_terreno_m=pt["elevacion_terreno_m"],
                        cota_los_m=pt["cota_los_m"],
                        cota_los_worst_m=pt.get("cota_los_worst_m"),
                        fresnel_superior_m=pt["fresnel_superior_m"],
                        fresnel_inferior_m=pt["fresnel_inferior_m"],
                        altura_arbol_auto_m=pt.get("altura_arbol_auto_m", 0.0),
                        altura_arbol_m=pt.get("altura_arbol_m", 0.0),
                        altura_edificio_auto_m=pt.get("altura_edificio_auto_m", 0.0),
                        altura_edificio_m=pt.get("altura_edificio_m", 0.0),
                        presencia_edificio=pt.get("presencia_edificio", 0.0),
                        tipo_estructura=pt.get("tipo_estructura"),
                        cota_obstruccion_m=pt.get("cota_obstruccion_m"),
                        margen_los_m=pt.get("margen_los_m"),
                        margen_fresnel_m=pt.get("margen_fresnel_m"),
                        margen_despeje_m=pt.get("margen_despeje_m"),
                        status=pt.get("status", "🟢 Despejado"),
                    )
                    for pt in combined
                ]
            except Exception:
                pass

        pts = _sync_points_geometry(
            pts=pts,
            height_a_m=h.height_a_m,
            height_b_m=h.height_b_m,
            freq_ghz=h.frecuencia_ghz,
            factor_k=h.factor_k,
        )

    return pts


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
    """Renderiza una imagen PNG de alta resolución (2200x1620 px, 300 DPI) del perfil topográfico (estilo LINKPlanner).

    Dibuja:
    - Ejes dobles izquierdo y derecho "Height Above Sea Level (meters)" y eje inferior "Range on path (kilometers)".
    - Terreno en marrón.
    - Arborización ETH 10m en bloques verdes.
    - Edificaciones 2.5D / OSM en bloques rojos.
    - Zona de Fresnel del 60% como elipsoide azul traslúcido con borde azul oscuro.
    - Línea de vista directa (LOS) y curva de peor caso K.
    """
    img = Image.new("RGBA", (width, height), (255, 255, 255, 255))
    draw = ImageDraw.Draw(img, "RGBA")

    # Fuentes
    try:
        font_title = ImageFont.truetype("arialbd.ttf", 28)
        font_label = ImageFont.truetype("arial.ttf", 26)
        font_tick = ImageFont.truetype("arial.ttf", 23)
        font_small = ImageFont.truetype("arial.ttf", 20)
    except Exception:
        font_title = ImageFont.load_default()
        font_label = ImageFont.load_default()
        font_tick = ImageFont.load_default()
        font_small = ImageFont.load_default()

    # Márgenes del área de trazado
    left_m = 165
    right_m = 165
    top_m = 55
    bottom_m = 115
    plot_w = width - left_m - right_m
    plot_h = height - top_m - bottom_m

    if not puntos or len(puntos) < 2:
        draw.rectangle([left_m, top_m, left_m + plot_w, top_m + plot_h], outline=(40, 40, 40, 255), width=3)
        draw.text((left_m + 60, top_m + plot_h // 2), "Sin datos de perfil topográfico", fill=(80, 80, 80, 255), font=font_title)
        rgb_conv = img.convert("RGB")
        img.close()
        try:
            with io.BytesIO() as out:
                rgb_conv.save(out, format="PNG", dpi=(300, 300), optimize=True)
                return out.getvalue()
        finally:
            rgb_conv.close()

    dists = [float(p.distancia_km) for p in puntos]
    terr_raw = [float(p.elevacion_terreno_m) for p in puntos]
    trees = [float(p.altura_arbol_m or 0.0) for p in puntos]
    bldgs = [float(getattr(p, "altura_edificio_m", 0.0) or 0.0) for p in puntos]
    los = [float(p.cota_los_m) for p in puntos]
    f_up = [float(p.fresnel_superior_m) for p in puntos]
    f_low = [float(p.fresnel_inferior_m) for p in puntos]
    # Envolvente completa 100% de la 1.ª zona de Fresnel (F1 = F60 / 0.60)
    f1_up = [l + max(0.0, fu - l) / 0.60 for l, fu in zip(los, f_up)]
    f1_low = [l - max(0.0, l - fl) / 0.60 for l, fl in zip(los, f_low)]

    min_x = 0.0
    max_x = max(0.01, dists[-1])

    # Abombamiento terrestre WGS-84 / ITU-R P.530-17 aplicado sobre el terreno y obstáculos
    k_eff = max(float(factor_k), 0.1)
    k_worst = min(k_eff, 0.667)
    bulge = [((x * max(max_x - x, 0.0)) / (2.0 * EARTH_RADIUS_KM * k_eff)) * 1000.0 for x in dists]
    bulge_worst = [((x * max(max_x - x, 0.0)) / (2.0 * EARTH_RADIUS_KM * k_worst)) * 1000.0 for x in dists]

    terr = [t + b for t, b in zip(terr_raw, bulge)]
    terr_worst = [t + bw for t, bw in zip(terr_raw, bulge_worst)]

    valid_terr = [t for t in terr if t > 0.0]
    if valid_terr and len(valid_terr) >= len(terr) * 0.8 and min(valid_terr) > 50.0:
        min_elev = min(valid_terr)
    else:
        min_elev = min(terr)

    max_top = max(
        max(f1_up),
        max(t + max(tr, bl) for t, tr, bl in zip(terr, trees, bldgs)),
        terr[0] + height_a_m,
        terr[-1] + height_b_m,
    )

    # Cálculo dinámico optimizado de ymin y ymax:
    # ymin debe calcularse estrictamente como el punto de elevación MÁS BAJO del trayecto
    # menos un margen muy pequeño (15m a 20m máximo), NO acercándose a cero en cotas altas.
    margin_bottom = 15.0
    margin_top = 15.0

    full_ymin = min_elev - margin_bottom
    full_ymax = max_top + margin_top

    if focus_fresnel:
        min_fresnel = min(f1_low)
        max_fresnel = max(f1_up)
        raw_ymin = max(full_ymin, min_fresnel - 45.0)
        raw_ymax = max_fresnel + margin_top
    else:
        raw_ymin = full_ymin
        raw_ymax = full_ymax

    y_span = max(20.0, raw_ymax - raw_ymin)

    if y_span <= 60:
        step_y = 5.0
    elif y_span <= 140:
        step_y = 10.0
    elif y_span <= 300:
        step_y = 20.0
    elif y_span <= 600:
        step_y = 50.0
    elif y_span <= 1400:
        step_y = 100.0
    else:
        step_y = 200.0

    ymin = math.floor(raw_ymin / step_y) * step_y
    ymax = math.ceil(raw_ymax / step_y) * step_y
    if ymax <= ymin:
        ymax = ymin + 50.0

    def to_px(x_km: float, y_m: float) -> Tuple[int, int]:
        px = int(round(left_m + ((x_km - min_x) / (max_x - min_x)) * plot_w))
        py = int(round(top_m + plot_h - ((y_m - ymin) / (ymax - ymin)) * plot_h))
        py = max(top_m, min(top_m + plot_h, py))
        px = max(left_m, min(left_m + plot_w, px))
        return px, py

    # 1. Cuadrícula horizontal y ticks en ambos ejes Y (izquierdo y derecho)
    curr_y = ymin
    while curr_y <= ymax + 0.001:
        _, py = to_px(min_x, curr_y)
        draw.line([(left_m, py), (left_m + plot_w, py)], fill=(230, 234, 240, 255), width=2)
        draw.line([(left_m - 8, py), (left_m, py)], fill=(30, 30, 30, 255), width=2)
        draw.line([(left_m + plot_w, py), (left_m + plot_w + 8, py)], fill=(30, 30, 30, 255), width=2)
        lbl = f"{int(round(curr_y))}"
        bbox = draw.textbbox((0, 0), lbl, font=font_tick)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]
        draw.text((left_m - 14 - tw, py - th // 2 - 2), lbl, fill=(20, 20, 20, 255), font=font_tick)
        draw.text((left_m + plot_w + 14, py - th // 2 - 2), lbl, fill=(20, 20, 20, 255), font=font_tick)
        curr_y += step_y

    # 2. Cuadrícula vertical y ticks del eje X (Range on path in km)
    if max_x <= 2.0:
        step_x = 0.2
    elif max_x <= 5.0:
        step_x = 0.5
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
        tw = bbox[2] - bbox[0]
        draw.text((px - tw // 2, top_m + plot_h + 14), lbl, fill=(20, 20, 20, 255), font=font_tick)
        curr_x = round(curr_x + step_x, 4)

    # Paso medio en km para dar ancho visual a árboles o edificios puntuales
    avg_step_km = (max_x - min_x) / max(1, len(puntos) - 1)
    half_step_km = max(0.008, avg_step_km * 0.48)

    # 3. ARBORIZACIÓN EN VERDE (ETH Zurich 10m) — bloques rellenos sobre el terreno
    n_pts = len(puntos)
    idx = 0
    while idx < n_pts:
        if trees[idx] > 0.5:
            seg_start = idx
            while idx < n_pts and trees[idx] > 0.5:
                idx += 1
            seg_end = idx

            poly_top: List[Tuple[int, int]] = []
            poly_bot: List[Tuple[int, int]] = []
            for j in range(seg_start, seg_end):
                xc = dists[j]
                xl = max(0.0, xc - half_step_km) if j == seg_start else (dists[j - 1] + xc) / 2.0
                xr = min(max_x, xc + half_step_km) if j == seg_end - 1 else (xc + dists[j + 1]) / 2.0
                g_m = terr[j]
                top_tree_m = g_m + trees[j]
                poly_top.append(to_px(xl, top_tree_m))
                poly_top.append(to_px(xr, top_tree_m))
                poly_bot.insert(0, to_px(xr, g_m))
                poly_bot.insert(0, to_px(xl, g_m))

            poly_pts = poly_top + poly_bot
            if len(poly_pts) >= 3:
                draw.polygon(poly_pts, fill=(46, 204, 46, 235), outline=(24, 145, 24, 255))
        else:
            idx += 1

    # 4. EDIFICACIONES Y ESTRUCTURAS EN ROJO (Google Open Buildings 2.5D + OSM)
    idx = 0
    while idx < n_pts:
        if bldgs[idx] > 0.5:
            seg_start = idx
            while idx < n_pts and bldgs[idx] > 0.5:
                idx += 1
            seg_end = idx

            poly_top = []
            poly_bot = []
            for j in range(seg_start, seg_end):
                xc = dists[j]
                xl = max(0.0, xc - half_step_km) if j == seg_start else (dists[j - 1] + xc) / 2.0
                xr = min(max_x, xc + half_step_km) if j == seg_end - 1 else (xc + dists[j + 1]) / 2.0
                g_m = terr[j]
                roof_m = g_m + bldgs[j]
                poly_top.append(to_px(xl, roof_m))
                poly_top.append(to_px(xr, roof_m))
                poly_bot.insert(0, to_px(xr, g_m))
                poly_bot.insert(0, to_px(xl, g_m))

            poly_pts = poly_top + poly_bot
            if len(poly_pts) >= 3:
                draw.polygon(poly_pts, fill=(220, 38, 38, 235), outline=(153, 27, 27, 255))
        else:
            idx += 1

    # 5. TERRENO (Relleno marrón solo hasta ymin optimizado y línea marrón gruesa estilo LINKPlanner)
    terr_px = [to_px(x, y) for x, y in zip(dists, terr)]
    px_end_base = to_px(dists[-1], ymin)
    px_start_base = to_px(dists[0], ymin)
    terr_fill_poly = terr_px + [px_end_base, px_start_base]
    draw.polygon(terr_fill_poly, fill=(215, 202, 188, 95))
    shadow_px = [(px, min(top_m + plot_h, py + 7)) for px, py in terr_px]
    draw.line(shadow_px, fill=(210, 210, 210, 190), width=6)
    draw.line(terr_px, fill=(140, 88, 40, 255), width=4)

    # 6A. ELIPSOIDE EXTERIOR 100% DE LA 1.ª ZONA DE FRESNEL (Cian suave)
    f1_up_px = [to_px(x, y) for x, y in zip(dists, f1_up)]
    f1_low_px = [to_px(x, y) for x, y in zip(dists, f1_low)]
    f1_poly = f1_up_px + list(reversed(f1_low_px))
    if len(f1_poly) >= 4:
        draw.polygon(f1_poly, fill=(125, 211, 252, 70))
        draw.line(f1_up_px, fill=(14, 116, 144, 215), width=2)
        draw.line(f1_low_px, fill=(14, 116, 144, 215), width=2)

    # 6B. ELIPSOIDE DEL 60% DE LA ZONA DE FRESNEL (Azul contrastado)
    fresnel_up_px = [to_px(x, y) for x, y in zip(dists, f_up)]
    fresnel_low_px = [to_px(x, y) for x, y in zip(dists, f_low)]
    fresnel_poly = fresnel_up_px + list(reversed(fresnel_low_px))
    if len(fresnel_poly) >= 4:
        draw.polygon(fresnel_poly, fill=(59, 130, 246, 120))
        draw.line(fresnel_up_px, fill=(29, 78, 216, 255), width=2)
        draw.line(fresnel_low_px, fill=(29, 78, 216, 255), width=2)

    # 7. PEOR CASO K (K=2/3 SOBRE EL TERRENO) Y LÍNEA DE VISTA DIRECTA (LOS RECTA FINA)
    worst_k_px = [to_px(x, y) for x, y in zip(dists, terr_worst)]
    draw.line(worst_k_px, fill=(120, 125, 135, 210), width=2)
    los_px = [to_px(x, y) for x, y in zip(dists, los)]
    draw.line(los_px, fill=(227, 26, 28, 240), width=2)

    # 8. Torres verticales en Sitio A y Sitio B
    pa_ground = to_px(dists[0], terr[0])
    pa_top = to_px(dists[0], terr[0] + height_a_m)
    draw.line([pa_ground, pa_top], fill=(30, 30, 30, 255), width=5)

    pb_ground = to_px(dists[-1], terr[-1])
    pb_top = to_px(dists[-1], terr[-1] + height_b_m)
    draw.line([pb_ground, pb_top], fill=(30, 30, 30, 255), width=5)

    # 9. Marco exterior negro nítido
    draw.rectangle([left_m, top_m, left_m + plot_w, top_m + plot_h], outline=(20, 20, 20, 255), width=3)

    # 10. Etiquetas de Sitio A (arriba izquierda), Sitio B (arriba derecha) y marca de agua
    draw.text((left_m + 18, top_m + 12), site_a_name.upper(), fill=(20, 20, 20, 255), font=font_label)

    b_label = site_b_name.upper()
    bbox_b = draw.textbbox((0, 0), b_label, font=font_label)
    bw_px = bbox_b[2] - bbox_b[0]
    draw.text((left_m + plot_w - bw_px - 18, top_m + 12), b_label, fill=(20, 20, 20, 255), font=font_label)

    leg_x = left_m + 20
    leg_y = top_m + plot_h - 36
    draw.rectangle([leg_x, leg_y + 4, leg_x + 22, leg_y + 20], fill=(46, 204, 46, 235), outline=(24, 145, 24, 255))
    draw.text((leg_x + 28, leg_y), "Árboles (ETH 10m)", fill=(40, 40, 40, 255), font=font_small)

    leg_x2 = leg_x + 225
    draw.rectangle([leg_x2, leg_y + 4, leg_x2 + 22, leg_y + 20], fill=(220, 38, 38, 235), outline=(153, 27, 27, 255))
    draw.text((leg_x2 + 28, leg_y), "Edificaciones 2.5D / OSM", fill=(40, 40, 40, 255), font=font_small)

    leg_x3 = leg_x2 + 280
    draw.rectangle([leg_x3, leg_y + 4, leg_x3 + 22, leg_y + 20], fill=(59, 130, 246, 130), outline=(29, 78, 216, 255))
    draw.text((leg_x3 + 28, leg_y), "Fresnel 60%", fill=(40, 40, 40, 255), font=font_small)

    leg_x4 = leg_x3 + 165
    draw.rectangle([leg_x4, leg_y + 4, leg_x4 + 22, leg_y + 20], fill=(125, 211, 252, 95), outline=(14, 116, 144, 230))
    draw.text((leg_x4 + 28, leg_y), "Fresnel 100% (F1)", fill=(40, 40, 40, 255), font=font_small)

    wm_text = "ANSCOMUNICACIONES S.A.S - ANSLINKS"
    bbox_wm = draw.textbbox((0, 0), wm_text, font=font_small)
    wm_w = bbox_wm[2] - bbox_wm[0]
    draw.text(
        (left_m + plot_w - wm_w - 20, leg_y),
        wm_text,
        fill=(155, 160, 170, 220),
        font=font_small,
    )

    # Título del eje X
    x_title = "Distancia en ruta (km)"
    bbox_xt = draw.textbbox((0, 0), x_title, font=font_label)
    xtw = bbox_xt[2] - bbox_xt[0]
    draw.text((left_m + (plot_w - xtw) // 2, top_m + plot_h + 52), x_title, fill=(15, 15, 15, 255), font=font_label)

    # Títulos rotados 90° para los ejes Y izquierdo y derecho
    y_title = "Elevación sobre el nivel del mar (m)"
    txt_img = Image.new("RGBA", (plot_h, 45), (255, 255, 255, 0))
    try:
        txt_draw = ImageDraw.Draw(txt_img)
        bbox_yt = txt_draw.textbbox((0, 0), y_title, font=font_label)
        ytw = bbox_yt[2] - bbox_yt[0]
        txt_draw.text(((plot_h - ytw) // 2, 6), y_title, fill=(15, 15, 15, 255), font=font_label)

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

    rgb_conv = img.convert("RGB")
    img.close()
    try:
        with io.BytesIO() as out:
            rgb_conv.save(out, format="PNG", dpi=(300, 300), optimize=True)
            return out.getvalue()
    finally:
        rgb_conv.close()
