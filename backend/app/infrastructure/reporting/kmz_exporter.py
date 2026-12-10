"""Módulo de infraestructura para exportación a KMZ 3D (Google Earth Pro y Web)."""

import html
from typing import Any, Dict, List, Optional, Tuple

from app.api.v1.schemas.profile import ProfilePoint
from app.api.v1.schemas.report import (
    ChainHopReportConfig,
    ChainInstallationReportRequest,
    InstallationReportRequest,
)
from app.domain.rf_math import (
    calculate_bearing,
    free_space_path_loss,
    haversine_distance,
    resolve_antenna_gain_dbi,
)
from app.infrastructure.database.models.antenna import Antenna
from app.infrastructure.database.models.radio import Radio
from app.infrastructure.reporting.chart_renderer import (
    _ensure_hop_profile_points,
    render_profile_chart_png,
)
from app.infrastructure.reporting.kml_geometry import (
    build_fresnel_3d_tube_polygons,
    build_fresnel_3d_tube_polygons as _build_fresnel_3d_tube_polygons,
    build_obstacle_placemarks,
    build_obstacle_placemarks as _build_obstacle_placemarks,
    offset_lat_lon as _offset_lat_lon,
    pack_kmz_bytes,
    square_footprint_coords,
    square_footprint_coords as _square_footprint_coords,
)
from app.infrastructure.reporting.kml_templates import (
    build_chain_kml_document,
    build_chain_site_placemark,
    build_ptp_kml_document,
)
from app.infrastructure.reporting.pdf_canvas import (
    calculate_antenna_tilt_deg,
    estimate_magnetic_declination_west,
    format_dms,
)

__all__ = [
    "_build_fresnel_3d_tube_polygons",
    "_build_obstacle_placemarks",
    "_offset_lat_lon",
    "_square_footprint_coords",
    "export_chain_kmz_3d",
    "generate_link_kmz_bytes",
]


def generate_link_kmz_bytes(
    request: InstallationReportRequest,
    radio_a: Optional[Radio],
    radio_b: Optional[Radio],
    antenna_a: Optional[Antenna],
    antenna_b: Optional[Antenna],
    budget_data: Dict[str, Any],
) -> bytes:
    """Genera el archivo binario `.kmz` (KML 3D comprimido + gráfico de perfil embebido)."""
    hop_cfg = ChainHopReportConfig(
        hop_index=0,
        site_from_name=request.site_a_name,
        lat_a=request.lat_a,
        lon_a=request.lon_a,
        height_a_m=request.height_a_m,
        site_to_name=request.site_b_name,
        lat_b=request.lat_b,
        lon_b=request.lon_b,
        height_b_m=request.height_b_m,
        radio_a_id=request.radio_a_id,
        radio_b_id=request.radio_b_id,
        antenna_a_id=request.antenna_a_id,
        antenna_b_id=request.antenna_b_id,
        symmetric=request.symmetric,
        frecuencia_ghz=request.frecuencia_ghz,
        ancho_canal_mhz=request.ancho_canal_mhz,
        potencia_tx_dbm=request.potencia_tx_dbm,
        perdidas_adicionales_db=request.perdidas_adicionales_db,
        factor_k=request.factor_k,
        capacidad_requerida_mbps=request.capacidad_requerida_mbps,
        margen_disponibilidad_min_db=request.margen_disponibilidad_min_db,
        puntos=request.puntos or [],
    )
    puntos = _ensure_hop_profile_points(hop_cfg)
    dist_km = haversine_distance(request.lat_a, request.lon_a, request.lat_b, request.lon_b)
    if len(puntos) > 1:
        dist_km = max(dist_km, float(puntos[-1].distancia_km))

    az_ab, az_ba = calculate_bearing(request.lat_a, request.lon_a, request.lat_b, request.lon_b)
    mag_ab = round((az_ab + estimate_magnetic_declination_west(request.lat_a, request.lon_a)) % 360.0, 2)
    mag_ba = round((az_ba + estimate_magnetic_declination_west(request.lat_b, request.lon_b)) % 360.0, 2)

    elev_a_m = float(puntos[0].elevacion_terreno_m) if puntos else 0.0
    elev_b_m = float(puntos[-1].elevacion_terreno_m) if puntos else 0.0
    ant_alt_a_m = elev_a_m + float(request.height_a_m)
    ant_alt_b_m = elev_b_m + float(request.height_b_m)

    _, tilt_ab_str = calculate_antenna_tilt_deg(elev_a_m, request.height_a_m, elev_b_m, request.height_b_m, dist_km, request.factor_k)
    _, tilt_ba_str = calculate_antenna_tilt_deg(elev_b_m, request.height_b_m, elev_a_m, request.height_a_m, dist_km, request.factor_k)

    radio_a_str = f"{radio_a.fabricante} {radio_a.modelo}" if radio_a else "Radio PTP 5 GHz"
    radio_b_str = radio_a_str if (request.symmetric or not radio_b) else f"{radio_b.fabricante} {radio_b.modelo}"
    gain_a = resolve_antenna_gain_dbi(antenna_a, request.frecuencia_ghz, fallback_gain_dbi=28.0)
    gain_b = resolve_antenna_gain_dbi(antenna_b, request.frecuencia_ghz, fallback_gain_dbi=gain_a) if (not request.symmetric and antenna_b) else gain_a
    ant_a_str = f"{antenna_a.fabricante} {antenna_a.modelo} ({gain_a:.1f} dBi)" if antenna_a else f"Antena Directiva ({gain_a:.1f} dBi)"
    ant_b_str = ant_a_str if (request.symmetric or not antenna_b) else f"{antenna_b.fabricante} {antenna_b.modelo} ({gain_b:.1f} dBi)"

    obstructed_count = sum(1 for p in puntos if isinstance(p.status, str) and ("Obstru" in p.status or p.status == "OBSTRUCTED"))
    warning_count = sum(1 for p in puntos if isinstance(p.status, str) and ("Fresnel" in p.status or p.status == "FRESNEL_WARNING"))
    if obstructed_count > 0:
        los_kml_color, status_badge = "ff2626dc", f"OBSTRUIDO ({obstructed_count} pts)"
    elif warning_count > 0:
        los_kml_color, status_badge = "ff08b3ea", f"ADVERTENCIA FRESNEL ({warning_count} pts)"
    else:
        los_kml_color, status_badge = "ff3ac838", "100% DESPEJADO (LINE-OF-SIGHT)"

    if puntos:
        los_coords_str = " ".join([
            f"{request.lon_a:.6f},{request.lat_a:.6f},{ant_alt_a_m:.2f}",
            *[f"{p.lon:.6f},{p.lat:.6f},{p.cota_los_m:.2f}" for p in puntos[1:-1]],
            f"{request.lon_b:.6f},{request.lat_b:.6f},{ant_alt_b_m:.2f}",
        ])
        worst_coords_str = " ".join(f"{p.lon:.6f},{p.lat:.6f},{(p.cota_los_worst_m if p.cota_los_worst_m is not None else p.cota_los_m):.2f}" for p in puntos)
        terrain_coords_str = " ".join(f"{p.lon:.6f},{p.lat:.6f},{(p.elevacion_terreno_m + 0.5):.2f}" for p in puntos)
    else:
        los_coords_str = f"{request.lon_a:.6f},{request.lat_a:.6f},{ant_alt_a_m:.2f} {request.lon_b:.6f},{request.lat_b:.6f},{ant_alt_b_m:.2f}"
        worst_coords_str = los_coords_str
        terrain_coords_str = f"{request.lon_a:.6f},{request.lat_a:.6f},{elev_a_m:.2f} {request.lon_b:.6f},{request.lat_b:.6f},{elev_b_m:.2f}"

    trees_pm, bldgs_pm, crit_pm = build_obstacle_placemarks(puntos)
    fresnel_60 = build_fresnel_3d_tube_polygons(puntos, az_ab, request.frecuencia_ghz, 0.60, 10, request.height_a_m, request.height_b_m, request.lat_a, request.lon_a, request.lat_b, request.lon_b)
    fresnel_100 = build_fresnel_3d_tube_polygons(puntos, az_ab, request.frecuencia_ghz, 1.00, 10, request.height_a_m, request.height_b_m, request.lat_a, request.lon_a, request.lat_b, request.lon_b)

    kml_content = build_ptp_kml_document({
        "safe_proj": html.escape(request.project_name),
        "safe_org": html.escape(request.organization),
        "safe_eng": html.escape(request.engineer_name),
        "safe_a": html.escape(request.site_a_name),
        "safe_b": html.escape(request.site_b_name),
        "link_title": f"{request.site_a_name} ➔ {request.site_b_name}",
        "dist_km": dist_km,
        "status_badge": status_badge,
        "frecuencia_ghz": request.frecuencia_ghz,
        "ancho_canal_mhz": request.ancho_canal_mhz,
        "potencia_tx_dbm": request.potencia_tx_dbm,
        "factor_k": request.factor_k,
        "az_ab": az_ab, "az_ba": az_ba, "mag_ab": mag_ab, "mag_ba": mag_ba,
        "tilt_ab_str": tilt_ab_str, "tilt_ba_str": tilt_ba_str,
        "lat_a": request.lat_a, "lon_a": request.lon_a, "lat_b": request.lat_b, "lon_b": request.lon_b,
        "dms_lat_a": format_dms(request.lat_a, True), "dms_lon_a": format_dms(request.lon_a, False),
        "dms_lat_b": format_dms(request.lat_b, True), "dms_lon_b": format_dms(request.lon_b, False),
        "elev_a_m": elev_a_m, "elev_b_m": elev_b_m,
        "height_a_m": request.height_a_m, "height_b_m": request.height_b_m,
        "ant_alt_a_m": ant_alt_a_m, "ant_alt_b_m": ant_alt_b_m,
        "radio_a_str": radio_a_str, "radio_b_str": radio_b_str,
        "ant_a_str": ant_a_str, "ant_b_str": ant_b_str,
        "tower_a_coords": square_footprint_coords(request.lat_a, request.lon_a, 2.5, ant_alt_a_m),
        "tower_b_coords": square_footprint_coords(request.lat_b, request.lon_b, 2.5, ant_alt_b_m),
        "fspl_db": float(budget_data.get("fspl_db", free_space_path_loss(dist_km, request.frecuencia_ghz))),
        "rx_dbm": float(budget_data.get("nivel_rx_dbm", -52.0)),
        "fade_margin_db": float(budget_data.get("fade_margin_db", 30.0)),
        "req_margin_db": float(budget_data.get("margen_requerido_99_99_db", 28.0)),
        "avail_pct": float(budget_data.get("disponibilidad_estimada_pct", 99.9950)),
        "mcs_mode": str(budget_data.get("modo_mcs_alcanzable", "1024-QAM 5/6")),
        "cap_mbps": float(budget_data.get("capacidad_util_mbps", 238.0)),
        "mid_lat": (request.lat_a + request.lat_b) / 2.0,
        "mid_lon": (request.lon_a + request.lon_b) / 2.0,
        "mid_range_m": max(2500.0, dist_km * 1350.0),
        "los_kml_color": los_kml_color,
        "los_coords_str": los_coords_str,
        "worst_coords_str": worst_coords_str,
        "terrain_coords_str": terrain_coords_str,
        "fresnel_60_mesh": fresnel_60,
        "fresnel_100_mesh": fresnel_100,
        "n_bldgs": len(bldgs_pm), "bldgs_xml": "".join(bldgs_pm),
        "n_trees": len(trees_pm), "trees_xml": "".join(trees_pm),
        "n_crit": len(crit_pm), "crit_xml": "".join(crit_pm),
    })

    png_bytes = render_profile_chart_png(
        puntos=puntos,
        site_a_name=request.site_a_name,
        site_b_name=request.site_b_name,
        height_a_m=request.height_a_m,
        height_b_m=request.height_b_m,
    )
    return pack_kmz_bytes(kml_content, {"files/profile_chart.png": png_bytes})


def export_chain_kmz_3d(request: ChainInstallationReportRequest, session: Any) -> bytes:
    """Exporta una cadena multi-salto completa a un archivo KMZ 3D para Google Earth."""
    hop_folders: List[str] = []
    all_trees, all_bldgs, all_crit = [], [], []
    radio_cache: Dict[int, Optional[Radio]] = {}
    antenna_cache: Dict[int, Optional[Antenna]] = {}

    def _get_name(model_cls: Any, cache: Dict[int, Any], item_id: Optional[int], default: str) -> str:
        if not item_id or not session:
            return default
        if item_id not in cache:
            try:
                cache[item_id] = session.get(model_cls, item_id)
            except Exception:
                cache[item_id] = None
        obj = cache[item_id]
        return f"{obj.fabricante} {obj.modelo}" if obj else default

    resolved_hops: List[List[ProfilePoint]] = [_ensure_hop_profile_points(h) for h in request.hops]
    seen_sites: Dict[Tuple[str, float, float], Dict[str, Any]] = {}
    chart_files: Dict[str, bytes] = {}

    for idx_h, h in enumerate(request.hops):
        puntos = resolved_hops[idx_h]
        d_km = max(haversine_distance(h.lat_a, h.lon_a, h.lat_b, h.lon_b), float(puntos[-1].distancia_km) if len(puntos) > 1 else 0.0)
        az_ab, az_ba = calculate_bearing(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
        elev_a = float(puntos[0].elevacion_terreno_m) if puntos else 0.0
        elev_b = float(puntos[-1].elevacion_terreno_m) if puntos else 0.0
        _, tilt_a_str = calculate_antenna_tilt_deg(elev_a, h.height_a_m, elev_b, h.height_b_m, d_km, h.factor_k)
        _, tilt_b_str = calculate_antenna_tilt_deg(elev_b, h.height_b_m, elev_a, h.height_a_m, d_km, h.factor_k)

        r_a = _get_name(Radio, radio_cache, h.radio_a_id, "Radio PTP 5 GHz")
        a_a = _get_name(Antenna, antenna_cache, h.antenna_a_id, "Antena Directiva")
        r_b = _get_name(Radio, radio_cache, h.radio_a_id if (h.symmetric or not h.radio_b_id) else h.radio_b_id, "Radio PTP 5 GHz")
        a_b = _get_name(Antenna, antenna_cache, h.antenna_a_id if (h.symmetric or not h.antenna_b_id) else h.antenna_b_id, "Antena Directiva")

        for s_name, s_role, s_lat, s_lon, s_h, s_elev, s_rad, s_ant, s_az, s_tilt, s_tgt in (
            (h.site_from_name, "Origen", h.lat_a, h.lon_a, h.height_a_m, elev_a, r_a, a_a, az_ab, tilt_a_str, h.site_to_name),
            (h.site_to_name, "Destino", h.lat_b, h.lon_b, h.height_b_m, elev_b, r_b, a_b, az_ba, tilt_b_str, h.site_from_name),
        ):
            site_key = (s_name, round(float(s_lat), 5), round(float(s_lon), 5))
            mount_entry = {
                "hop_num": h.hop_index + 1,
                "role": s_role,
                "height_m": float(s_h),
                "ant_alt_m": s_elev + float(s_h),
                "target": s_tgt,
                "azimut": s_az,
                "tilt": s_tilt,
                "radio": s_rad,
                "antenna": s_ant,
            }
            if site_key not in seen_sites:
                seen_sites[site_key] = {
                    "name": s_name, "lat": s_lat, "lon": s_lon, "height_m": float(s_h),
                    "elev_m": s_elev, "ant_alt_m": s_elev + float(s_h), "radio": s_rad,
                    "antenna": s_ant, "azimut": s_az, "tilt": s_tilt, "target": s_tgt,
                    "targets": [s_tgt],
                    "mounts": [mount_entry],
                }
            else:
                seen_sites[site_key]["mounts"].append(mount_entry)
                if s_tgt not in seen_sites[site_key]["targets"]:
                    seen_sites[site_key]["targets"].append(s_tgt)
                    seen_sites[site_key]["target"] = ", ".join(seen_sites[site_key]["targets"])
                if float(s_h) > seen_sites[site_key]["height_m"]:
                    seen_sites[site_key]["height_m"] = float(s_h)
                    seen_sites[site_key]["ant_alt_m"] = s_elev + float(s_h)

        h_title = f"Salto {h.hop_index + 1}: {h.site_from_name} ➔ {h.site_to_name}"
        chart_img_html = ""
        if puntos:
            los_coords = " ".join([
                f"{h.lon_a:.6f},{h.lat_a:.6f},{elev_a + float(h.height_a_m):.2f}",
                *[f"{p.lon:.6f},{p.lat:.6f},{p.cota_los_m:.2f}" for p in puntos[1:-1]],
                f"{h.lon_b:.6f},{h.lat_b:.6f},{elev_b + float(h.height_b_m):.2f}",
            ])
            f60_m = build_fresnel_3d_tube_polygons(puntos, az_ab, h.frecuencia_ghz, 0.60, 8, h.height_a_m, h.height_b_m, h.lat_a, h.lon_a, h.lat_b, h.lon_b)
            f100_m = build_fresnel_3d_tube_polygons(puntos, az_ab, h.frecuencia_ghz, 1.00, 8, h.height_a_m, h.height_b_m, h.lat_a, h.lon_a, h.lat_b, h.lon_b)
            fresnel_60 = f"<Placemark><name>Zona de Fresnel 60% F1: {html.escape(h_title)}</name><styleUrl>#sn_fresnel_60</styleUrl>{f60_m}</Placemark>" if f60_m else ""
            fresnel_100 = f"<Placemark><name>Zona de Fresnel 100% F1: {html.escape(h_title)}</name><visibility>0</visibility><styleUrl>#sn_fresnel_100</styleUrl>{f100_m}</Placemark>" if f100_m else ""
            ht, hb, hc = build_obstacle_placemarks(puntos, hop_label=f"{h.site_from_name} ➔ {h.site_to_name}")
            all_trees.extend(ht)
            all_bldgs.extend(hb)
            all_crit.extend(hc)
            chart_path = f"files/profile_hop_{h.hop_index + 1}.png"
            chart_files[chart_path] = render_profile_chart_png(
                puntos=puntos, site_a_name=h.site_from_name, site_b_name=h.site_to_name,
                height_a_m=h.height_a_m, height_b_m=h.height_b_m,
            )
            chart_img_html = f'<div style="margin-top:8px;"><img src="{chart_path}" width="600" /></div>'
        else:
            los_coords = f"{h.lon_a:.6f},{h.lat_a:.6f},{h.height_a_m:.2f} {h.lon_b:.6f},{h.lat_b:.6f},{h.height_b_m:.2f}"
            fresnel_60 = fresnel_100 = ""

        los_desc_html = (
            f'<div style="font-family:Arial,sans-serif;font-size:12px;">'
            f'<b>{html.escape(h_title)}</b><br/>'
            f'Origen: {html.escape(h.site_from_name)} ({h.height_a_m:.1f} m, Cota {elev_a + float(h.height_a_m):.1f} msnm)<br/>'
            f'Destino: {html.escape(h.site_to_name)} ({h.height_b_m:.1f} m, Cota {elev_b + float(h.height_b_m):.1f} msnm)<br/>'
            f'Distancia: {d_km:.3f} km | Frecuencia: {h.frecuencia_ghz:.2f} GHz'
            f'{chart_img_html}'
            f'</div>'
        )
        hop_folders.append(
            f"<Folder><name>{html.escape(h_title)}</name><open>1</open>"
            f"<Placemark><name>⚡ Haz LOS: {html.escape(h_title)}</name>"
            f"<description><![CDATA[{los_desc_html}]]></description><styleUrl>#sn_los</styleUrl>"
            f"<LineString><extrude>0</extrude><tessellate>1</tessellate><altitudeMode>absolute</altitudeMode><coordinates>{los_coords}</coordinates></LineString></Placemark>"
            f"{fresnel_60}{fresnel_100}</Folder>"
        )

    site_placemarks = [
        build_chain_site_placemark(
            s_data["name"], s_data, format_dms(s_data["lat"], True), format_dms(s_data["lon"], False),
            square_footprint_coords(s_data["lat"], s_data["lon"], 2.5, s_data["ant_alt_m"]),
        )
        for s_data in seen_sites.values()
    ]
    kml_content = build_chain_kml_document(
        html.escape(request.project_name), html.escape(request.organization), html.escape(request.engineer_name),
        len(request.hops), site_placemarks, hop_folders, all_bldgs, all_trees, all_crit,
    )
    return pack_kmz_bytes(kml_content, chart_files)
