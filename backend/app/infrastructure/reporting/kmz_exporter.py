"""Módulo de infraestructura para exportación a KMZ 3D (Google Earth Pro y Google Earth Web)."""

import html
import io
import math
import zipfile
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
    fresnel_zone_radius,
    haversine_distance,
    resolve_antenna_gain_dbi,
)
from app.infrastructure.database.models.antenna import Antenna
from app.infrastructure.database.models.radio import Radio
from app.infrastructure.reporting.chart_renderer import (
    _ensure_hop_profile_points,
    render_profile_chart_png,
)
from app.infrastructure.reporting.pdf_canvas import (
    calculate_antenna_tilt_deg,
    estimate_magnetic_declination_west,
    format_dms,
)


def _offset_lat_lon(lat: float, lon: float, dn_m: float, de_m: float) -> Tuple[float, float]:
    """Desplaza una coordenada (lat, lon) por dn_m metros al Norte y de_m metros al Este."""
    d_lat = dn_m / 111320.0
    cos_lat = max(0.05, math.cos(math.radians(lat)))
    d_lon = de_m / (111320.0 * cos_lat)
    return lat + d_lat, lon + d_lon


def _square_footprint_coords(lat: float, lon: float, half_side_m: float, alt_m: float) -> str:
    """Genera las coordenadas KML cerradas de un cuadrado centrado en (lat, lon) a altitud alt_m."""
    corners = [
        _offset_lat_lon(lat, lon, -half_side_m, -half_side_m),
        _offset_lat_lon(lat, lon, -half_side_m, half_side_m),
        _offset_lat_lon(lat, lon, half_side_m, half_side_m),
        _offset_lat_lon(lat, lon, half_side_m, -half_side_m),
        _offset_lat_lon(lat, lon, -half_side_m, -half_side_m),
    ]
    return " ".join(f"{c_lon:.6f},{c_lat:.6f},{alt_m:.2f}" for c_lat, c_lon in corners)


def _build_fresnel_3d_tube_polygons(
    puntos: List[ProfilePoint],
    azimuth_ab_deg: float,
    freq_ghz: float,
    ratio: float = 0.60,
    num_sides: int = 10,
    height_a_m: Optional[float] = None,
    height_b_m: Optional[float] = None,
    lat_a: Optional[float] = None,
    lon_a: Optional[float] = None,
    lat_b: Optional[float] = None,
    lon_b: Optional[float] = None,
) -> str:
    """Construye la malla tubular 3D (<MultiGeometry>) del elipsoide de Fresnel (60% o 100% F1)
    anclando estrictamente los extremos inicial y final a las cotas reales AMSL de cada antena."""
    if not puntos or len(puntos) < 2:
        return ""

    total_pts = len(puntos)
    step = max(1, total_pts // 42)
    sampled_indices = list(range(0, total_pts, step))
    if sampled_indices[-1] != total_pts - 1:
        sampled_indices.append(total_pts - 1)

    sampled = [puntos[i] for i in sampled_indices]
    total_dist_km = max(0.01, float(sampled[-1].distancia_km))

    elev_a_m = float(sampled[0].elevacion_terreno_m)
    elev_b_m = float(sampled[-1].elevacion_terreno_m)
    ant_alt_a_m = (elev_a_m + float(height_a_m)) if height_a_m is not None else float(sampled[0].cota_los_m)
    ant_alt_b_m = (elev_b_m + float(height_b_m)) if height_b_m is not None else float(sampled[-1].cota_los_m)

    start_lat = float(lat_a) if lat_a is not None else float(sampled[0].lat)
    start_lon = float(lon_a) if lon_a is not None else float(sampled[0].lon)
    end_lat = float(lat_b) if lat_b is not None else float(sampled[-1].lat)
    end_lon = float(lon_b) if lon_b is not None else float(sampled[-1].lon)

    perp_az_rad = math.radians((azimuth_ab_deg + 90.0) % 360.0)
    perp_n = math.cos(perp_az_rad)
    perp_e = math.sin(perp_az_rad)

    rings: List[List[Tuple[float, float, float]]] = []
    last_idx = len(sampled) - 1
    for idx, pt in enumerate(sampled):
        if idx == 0:
            ring_vertices = [(start_lon, start_lat, ant_alt_a_m) for _ in range(num_sides)]
            rings.append(ring_vertices)
            continue

        if idx == last_idx:
            ring_vertices = [(end_lon, end_lat, ant_alt_b_m) for _ in range(num_sides)]
            rings.append(ring_vertices)
            continue

        d1 = max(0.0, float(pt.distancia_km))
        d2 = max(0.0, total_dist_km - d1)
        f1_r = fresnel_zone_radius(d1, d2, freq_ghz, n=1) * ratio
        frac = min(1.0, max(0.0, d1 / total_dist_km))
        center_z = ant_alt_a_m + (ant_alt_b_m - ant_alt_a_m) * frac

        ring_vertices = []
        for s in range(num_sides):
            theta = (2.0 * math.pi * s) / num_sides
            horiz_offset_m = f1_r * math.cos(theta)
            vert_offset_m = f1_r * math.sin(theta)
            v_lat, v_lon = _offset_lat_lon(
                pt.lat,
                pt.lon,
                horiz_offset_m * perp_n,
                horiz_offset_m * perp_e,
            )
            v_alt = center_z + vert_offset_m
            ring_vertices.append((v_lon, v_lat, v_alt))
        rings.append(ring_vertices)

    polys_kml: List[str] = ["<MultiGeometry>"]
    for i in range(len(rings) - 1):
        r1 = rings[i]
        r2 = rings[i + 1]
        for s in range(num_sides):
            s_next = (s + 1) % num_sides
            v1 = r1[s]
            v2 = r1[s_next]
            v3 = r2[s_next]
            v4 = r2[s]
            coords_str = (
                f"{v1[0]:.6f},{v1[1]:.6f},{v1[2]:.2f} "
                f"{v2[0]:.6f},{v2[1]:.6f},{v2[2]:.2f} "
                f"{v3[0]:.6f},{v3[1]:.6f},{v3[2]:.2f} "
                f"{v4[0]:.6f},{v4[1]:.6f},{v4[2]:.2f} "
                f"{v1[0]:.6f},{v1[1]:.6f},{v1[2]:.2f}"
            )
            polys_kml.append(
                "<Polygon>"
                "<altitudeMode>absolute</altitudeMode>"
                "<outerBoundaryIs><LinearRing>"
                f"<coordinates>{coords_str}</coordinates>"
                "</LinearRing></outerBoundaryIs>"
                "</Polygon>"
            )
    polys_kml.append("</MultiGeometry>")
    return "".join(polys_kml)


def _build_obstacle_placemarks(
    puntos: List[ProfilePoint],
    hop_label: str = "",
) -> Tuple[List[str], List[str], List[str]]:
    """Genera placemarks KML 3D para árboles (ETH 10m), edificaciones (2.5D) y puntos críticos."""
    trees_placemarks: List[str] = []
    buildings_placemarks: List[str] = []
    critical_placemarks: List[str] = []

    hop_extra = f"Salto: {html.escape(hop_label)}<br/>" if hop_label else ""

    for p in puntos:
        tree_h = float(p.altura_arbol_m or 0.0)
        bldg_h = float(getattr(p, "altura_edificio_m", 0.0) or 0.0)
        terr_h = float(p.elevacion_terreno_m)

        if tree_h > 0.5:
            poly_coords = _square_footprint_coords(p.lat, p.lon, half_side_m=6.0, alt_m=tree_h)
            trees_placemarks.append(
                f"""
                <Placemark>
                  <name>🌳 Árbol ({tree_h:.1f} m) @ {p.distancia_km:.2f} km</name>
                  <description><![CDATA[
                    <b>Vegetación ETH Zurich 10m</b><br/>
                    {hop_extra}Distancia desde A: {p.distancia_km:.3f} km<br/>
                    Elevación terreno: {terr_h:.1f} msnm<br/>
                    Altura árbol: <b>{tree_h:.1f} m</b><br/>
                    Cota copa: {(terr_h + tree_h):.1f} msnm
                  ]]></description>
                  <Style>
                    <LineStyle><color>ff1b8a1b</color><width>1</width></LineStyle>
                    <PolyStyle><color>b83ac838</color><fill>1</fill><outline>1</outline></PolyStyle>
                  </Style>
                  <Polygon>
                    <extrude>1</extrude>
                    <altitudeMode>relativeToGround</altitudeMode>
                    <outerBoundaryIs><LinearRing><coordinates>{poly_coords}</coordinates></LinearRing></outerBoundaryIs>
                  </Polygon>
                </Placemark>
                """
            )

        if bldg_h > 0.5:
            tipo_lbl = html.escape((getattr(p, "tipo_estructura", None) or "Edificación 2.5D").replace("_", " ").upper())
            poly_coords = _square_footprint_coords(p.lat, p.lon, half_side_m=7.5, alt_m=bldg_h)
            buildings_placemarks.append(
                f"""
                <Placemark>
                  <name>🏢 {tipo_lbl} ({bldg_h:.1f} m) @ {p.distancia_km:.2f} km</name>
                  <description><![CDATA[
                    <b>Estructura / Edificación (Google 2.5D / OSM)</b><br/>
                    {hop_extra}Tipo: <b>{tipo_lbl}</b><br/>
                    Distancia desde A: {p.distancia_km:.3f} km<br/>
                    Elevación terreno: {terr_h:.1f} msnm<br/>
                    Altura estructura: <b style="color:#dc2626;">{bldg_h:.1f} m</b><br/>
                    Cota techo: {(terr_h + bldg_h):.1f} msnm
                  ]]></description>
                  <Style>
                    <LineStyle><color>ff1b1b99</color><width>1.5</width></LineStyle>
                    <PolyStyle><color>d82626dc</color><fill>1</fill><outline>1</outline></PolyStyle>
                  </Style>
                  <Polygon>
                    <extrude>1</extrude>
                    <altitudeMode>relativeToGround</altitudeMode>
                    <outerBoundaryIs><LinearRing><coordinates>{poly_coords}</coordinates></LinearRing></outerBoundaryIs>
                  </Polygon>
                </Placemark>
                """
            )

        if isinstance(p.status, str) and ("Obstru" in p.status or "Fresnel" in p.status or p.status in ("OBSTRUCTED", "FRESNEL_WARNING")):
            obs_h = max(tree_h, bldg_h, 2.0)
            obs_top = float(p.cota_obstruccion_m or (terr_h + obs_h))
            clr = float(p.margen_despeje_m or 0.0)
            critical_placemarks.append(
                f"""
                <Placemark>
                  <name>⚠️ {html.escape(str(p.status))} @ {p.distancia_km:.2f} km ({clr:.1f} m)</name>
                  <description><![CDATA[
                    <b>Punto Crítico en Ruta</b><br/>
                    {hop_extra}Distancia: {p.distancia_km:.3f} km ({int(round(p.distancia_km * 1000))} m)<br/>
                    Coordenadas: {p.lat:.5f}, {p.lon:.5f}<br/>
                    Cota obstáculo: {obs_top:.1f} msnm<br/>
                    Cota LOS: {p.cota_los_m:.1f} msnm<br/>
                    Margen despeje: <b>{clr:.2f} m</b>
                  ]]></description>
                  <Style>
                    <IconStyle>
                      <color>ff00aaff</color>
                      <scale>1.1</scale>
                      <Icon><href>http://maps.google.com/mapfiles/kml/shapes/caution.png</href></Icon>
                    </IconStyle>
                  </Style>
                  <Point>
                    <extrude>1</extrude>
                    <altitudeMode>relativeToGround</altitudeMode>
                    <coordinates>{p.lon:.6f},{p.lat:.6f},{obs_h:.2f}</coordinates>
                  </Point>
                </Placemark>
                """
            )

    return trees_placemarks, buildings_placemarks, critical_placemarks


def generate_link_kmz_bytes(
    request: InstallationReportRequest,
    radio_a: Optional[Radio],
    radio_b: Optional[Radio],
    antenna_a: Optional[Antenna],
    antenna_b: Optional[Antenna],
    budget_data: Dict[str, Any],
) -> bytes:
    """Genera el archivo binario .kmz (KML 3D comprimido + imagen de perfil embebida) para Google Earth."""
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
    decl_a = estimate_magnetic_declination_west(request.lat_a, request.lon_a)
    decl_b = estimate_magnetic_declination_west(request.lat_b, request.lon_b)
    mag_ab = round((az_ab + decl_a) % 360.0, 2)
    mag_ba = round((az_ba + decl_b) % 360.0, 2)

    elev_a_m = float(puntos[0].elevacion_terreno_m) if puntos else 0.0
    elev_b_m = float(puntos[-1].elevacion_terreno_m) if puntos else 0.0
    ant_alt_a_m = elev_a_m + float(request.height_a_m)
    ant_alt_b_m = elev_b_m + float(request.height_b_m)

    _, tilt_ab_str = calculate_antenna_tilt_deg(
        elev_a_m, request.height_a_m, elev_b_m, request.height_b_m, dist_km, request.factor_k
    )
    _, tilt_ba_str = calculate_antenna_tilt_deg(
        elev_b_m, request.height_b_m, elev_a_m, request.height_a_m, dist_km, request.factor_k
    )

    radio_a_str = f"{radio_a.fabricante} {radio_a.modelo}" if radio_a else "Radio PTP 5 GHz"
    radio_b_str = (
        radio_a_str
        if (request.symmetric or not radio_b)
        else f"{radio_b.fabricante} {radio_b.modelo}"
    )
    gain_a = resolve_antenna_gain_dbi(antenna_a, request.frecuencia_ghz, fallback_gain_dbi=28.0)
    gain_b = (
        resolve_antenna_gain_dbi(antenna_b, request.frecuencia_ghz, fallback_gain_dbi=gain_a)
        if (not request.symmetric and antenna_b)
        else gain_a
    )
    ant_a_str = f"{antenna_a.fabricante} {antenna_a.modelo} ({gain_a:.1f} dBi)" if antenna_a else f"Antena Directiva ({gain_a:.1f} dBi)"
    ant_b_str = ant_a_str if (request.symmetric or not antenna_b) else f"{antenna_b.fabricante} {antenna_b.modelo} ({gain_b:.1f} dBi)"

    fspl_db = float(budget_data.get("fspl_db", free_space_path_loss(dist_km, request.frecuencia_ghz)))
    rx_dbm = float(budget_data.get("nivel_rx_dbm", -52.0))
    fade_margin_db = float(budget_data.get("fade_margin_db", 30.0))
    req_margin_db = float(budget_data.get("margen_requerido_99_99_db", 28.0))
    avail_pct = float(budget_data.get("disponibilidad_estimada_pct", 99.9950))
    mcs_mode = str(budget_data.get("modo_mcs_alcanzable", "1024-QAM 5/6"))
    cap_mbps = float(budget_data.get("capacidad_util_mbps", 238.0))

    obstructed_count = sum(
        1 for p in puntos if isinstance(p.status, str) and ("Obstru" in p.status or p.status == "OBSTRUCTED")
    )
    warning_count = sum(
        1 for p in puntos if isinstance(p.status, str) and ("Fresnel" in p.status or p.status == "FRESNEL_WARNING")
    )
    if obstructed_count > 0:
        los_kml_color = "ff2626dc"
        status_badge = f"OBSTRUIDO ({obstructed_count} pts)"
    elif warning_count > 0:
        los_kml_color = "ff08b3ea"
        status_badge = f"ADVERTENCIA FRESNEL ({warning_count} pts)"
    else:
        los_kml_color = "ff3ac838"
        status_badge = "100% DESPEJADO (LINE-OF-SIGHT)"

    link_title = f"{request.site_a_name} ➔ {request.site_b_name}"
    safe_proj = html.escape(request.project_name)
    safe_org = html.escape(request.organization)
    safe_eng = html.escape(request.engineer_name)
    safe_a = html.escape(request.site_a_name)
    safe_b = html.escape(request.site_b_name)

    if puntos:
        los_coords_list = [
            f"{request.lon_a:.6f},{request.lat_a:.6f},{ant_alt_a_m:.2f}",
            *[f"{p.lon:.6f},{p.lat:.6f},{p.cota_los_m:.2f}" for p in puntos[1:-1]],
            f"{request.lon_b:.6f},{request.lat_b:.6f},{ant_alt_b_m:.2f}",
        ]
        los_coords_str = " ".join(los_coords_list)
        worst_coords_str = " ".join(
            f"{p.lon:.6f},{p.lat:.6f},{(p.cota_los_worst_m if p.cota_los_worst_m is not None else p.cota_los_m):.2f}"
            for p in puntos
        )
        terrain_coords_str = " ".join(
            f"{p.lon:.6f},{p.lat:.6f},{(p.elevacion_terreno_m + 0.5):.2f}" for p in puntos
        )
    else:
        los_coords_str = (
            f"{request.lon_a:.6f},{request.lat_a:.6f},{ant_alt_a_m:.2f} "
            f"{request.lon_b:.6f},{request.lat_b:.6f},{ant_alt_b_m:.2f}"
        )
        worst_coords_str = los_coords_str
        terrain_coords_str = (
            f"{request.lon_a:.6f},{request.lat_a:.6f},{elev_a_m:.2f} "
            f"{request.lon_b:.6f},{request.lat_b:.6f},{elev_b_m:.2f}"
        )

    fresnel_60_mesh = _build_fresnel_3d_tube_polygons(
        puntos=puntos,
        azimuth_ab_deg=az_ab,
        freq_ghz=request.frecuencia_ghz,
        ratio=0.60,
        num_sides=10,
        height_a_m=request.height_a_m,
        height_b_m=request.height_b_m,
        lat_a=request.lat_a,
        lon_a=request.lon_a,
        lat_b=request.lat_b,
        lon_b=request.lon_b,
    )
    fresnel_100_mesh = _build_fresnel_3d_tube_polygons(
        puntos=puntos,
        azimuth_ab_deg=az_ab,
        freq_ghz=request.frecuencia_ghz,
        ratio=1.00,
        num_sides=10,
        height_a_m=request.height_a_m,
        height_b_m=request.height_b_m,
        lat_a=request.lat_a,
        lon_a=request.lon_a,
        lat_b=request.lat_b,
        lon_b=request.lon_b,
    )

    trees_placemarks, buildings_placemarks, critical_placemarks = _build_obstacle_placemarks(puntos)

    tower_a_coords = _square_footprint_coords(request.lat_a, request.lon_a, half_side_m=2.5, alt_m=ant_alt_a_m)
    tower_b_coords = _square_footprint_coords(request.lat_b, request.lon_b, half_side_m=2.5, alt_m=ant_alt_b_m)

    mid_lat = (request.lat_a + request.lat_b) / 2.0
    mid_lon = (request.lon_a + request.lon_b) / 2.0
    mid_range_m = max(2500.0, dist_km * 1350.0)

    kml_content = f"""<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>{safe_proj} — {safe_a} a {safe_b}</name>
    <open>1</open>
    <description><![CDATA[
      <div style="font-family:Arial,sans-serif;max-width:680px;">
        <div style="background:#163a70;color:#ffffff;padding:10px 14px;border-radius:6px;">
          <h3 style="margin:0;font-size:15px;">{safe_org} — ANSLINKS 3D KMZ</h3>
          <div style="font-size:12px;color:#93c5fd;">Proyecto: {safe_proj} | Ingeniero: {safe_eng}</div>
        </div>
        <table style="width:100%;border-collapse:collapse;margin-top:8px;font-size:12px;" border="1" cellpadding="5">
          <tr style="background:#e5e7eb;"><th colspan="2">Resumen Ejecutivo del Radioenlace PTP</th></tr>
          <tr><td><b>Enlace</b></td><td>{safe_a} ➔ {safe_b} ({dist_km:.3f} km)</td></tr>
          <tr><td><b>Estado Línea de Vista</b></td><td><b>{status_badge}</b></td></tr>
          <tr><td><b>Frecuencia / Canal</b></td><td>{request.frecuencia_ghz:.2f} GHz / {request.ancho_canal_mhz} MHz</td></tr>
          <tr><td><b>Azimut Verdadero / Magnético</b></td><td>A➔B: {az_ab:.2f}° ({mag_ab:.2f}° Mag) | B➔A: {az_ba:.2f}° ({mag_ba:.2f}° Mag)</td></tr>
          <tr><td><b>Ángulo Tilt Antenas</b></td><td>Sitio A: <b>{tilt_ab_str}</b> | Sitio B: <b>{tilt_ba_str}</b></td></tr>
          <tr><td><b>Nivel RX / Fade Margin</b></td><td>{rx_dbm:.1f} dBm / <b>{fade_margin_db:.2f} dB</b> (Req 99.99%: {req_margin_db:.1f} dB)</td></tr>
          <tr><td><b>Disponibilidad ITU-R P.530-17</b></td><td><b>{avail_pct:.4f}%</b></td></tr>
          <tr><td><b>Modulación / Capacidad IP</b></td><td><b>{mcs_mode}</b> ({cap_mbps:.1f} Mbps agregados)</td></tr>
        </table>
        <div style="margin-top:10px;text-align:center;">
          <img src="files/profile_chart.png" width="650" style="border:1px solid #cbd5e1;border-radius:4px;" />
        </div>
      </div>
    ]]></description>

    <LookAt>
      <longitude>{mid_lon:.6f}</longitude>
      <latitude>{mid_lat:.6f}</latitude>
      <altitude>{(ant_alt_a_m + ant_alt_b_m) / 2.0:.1f}</altitude>
      <heading>{(az_ab - 65.0) % 360.0:.2f}</heading>
      <tilt>62</tilt>
      <range>{mid_range_m:.0f}</range>
      <altitudeMode>absolute</altitudeMode>
    </LookAt>

    <Folder>
      <name>🗼 Sitios y Torres 3D ({safe_a} / {safe_b})</name>
      <open>1</open>

      <Placemark>
        <name>🗼 Master: {safe_a} ({request.height_a_m:.1f}m)</name>
        <description><![CDATA[
          <div style="font-family:Arial,sans-serif;font-size:12px;width:360px;">
            <h4 style="margin:0 0 6px 0;color:#163a70;">Sitio A (Master): {safe_a}</h4>
            <table style="width:100%;border-collapse:collapse;" border="1" cellpadding="4">
              <tr><td><b>Latitud DMS</b></td><td>{format_dms(request.lat_a, True)} ({request.lat_a:.6f}°)</td></tr>
              <tr><td><b>Longitud DMS</b></td><td>{format_dms(request.lon_a, False)} ({request.lon_a:.6f}°)</td></tr>
              <tr><td><b>Elevación Terreno</b></td><td>{elev_a_m:.1f} m AMSL</td></tr>
              <tr><td><b>Altura Antena (Torre)</b></td><td><b>{request.height_a_m:.1f} m</b> (Cota: {ant_alt_a_m:.1f} msnm)</td></tr>
              <tr><td><b>Azimut hacia {safe_b}</b></td><td><b>{az_ab:.2f}° Norte Verdadero</b> ({mag_ab:.2f}° Magnético)</td></tr>
              <tr><td><b>Ángulo de Elevación (Tilt)</b></td><td><b>{tilt_ab_str}</b></td></tr>
              <tr><td><b>Radio / Antena</b></td><td>{html.escape(radio_a_str)} / {html.escape(ant_a_str)}</td></tr>
              <tr><td><b>Potencia TX / Nivel RX</b></td><td>{request.potencia_tx_dbm:.1f} dBm / {rx_dbm:.1f} dBm</td></tr>
            </table>
          </div>
        ]]></description>
        <LookAt>
          <longitude>{request.lon_a:.6f}</longitude>
          <latitude>{request.lat_a:.6f}</latitude>
          <altitude>{ant_alt_a_m + 5.0:.1f}</altitude>
          <heading>{az_ab:.2f}</heading>
          <tilt>78</tilt>
          <range>220</range>
          <altitudeMode>absolute</altitudeMode>
        </LookAt>
        <Style>
          <IconStyle>
            <color>ffffaa00</color>
            <scale>1.3</scale>
            <Icon><href>http://maps.google.com/mapfiles/kml/shapes/target.png</href></Icon>
          </IconStyle>
          <LineStyle><color>ffffaa00</color><width>3</width></LineStyle>
          <PolyStyle><color>ccff8800</color><fill>1</fill><outline>1</outline></PolyStyle>
        </Style>
        <MultiGeometry>
          <Point>
            <extrude>1</extrude>
            <altitudeMode>absolute</altitudeMode>
            <coordinates>{request.lon_a:.6f},{request.lat_a:.6f},{ant_alt_a_m:.2f}</coordinates>
          </Point>
          <Polygon>
            <extrude>1</extrude>
            <altitudeMode>absolute</altitudeMode>
            <outerBoundaryIs><LinearRing><coordinates>{tower_a_coords}</coordinates></LinearRing></outerBoundaryIs>
          </Polygon>
        </MultiGeometry>
      </Placemark>

      <Placemark>
        <name>🗼 Slave: {safe_b} ({request.height_b_m:.1f}m)</name>
        <description><![CDATA[
          <div style="font-family:Arial,sans-serif;font-size:12px;width:360px;">
            <h4 style="margin:0 0 6px 0;color:#991b1b;">Sitio B (Slave): {safe_b}</h4>
            <table style="width:100%;border-collapse:collapse;" border="1" cellpadding="4">
              <tr><td><b>Latitud DMS</b></td><td>{format_dms(request.lat_b, True)} ({request.lat_b:.6f}°)</td></tr>
              <tr><td><b>Longitud DMS</b></td><td>{format_dms(request.lon_b, False)} ({request.lon_b:.6f}°)</td></tr>
              <tr><td><b>Elevación Terreno</b></td><td>{elev_b_m:.1f} m AMSL</td></tr>
              <tr><td><b>Altura Antena (Torre)</b></td><td><b>{request.height_b_m:.1f} m</b> (Cota: {ant_alt_b_m:.1f} msnm)</td></tr>
              <tr><td><b>Azimut hacia {safe_a}</b></td><td><b>{az_ba:.2f}° Norte Verdadero</b> ({mag_ba:.2f}° Magnético)</td></tr>
              <tr><td><b>Ángulo de Elevación (Tilt)</b></td><td><b>{tilt_ba_str}</b></td></tr>
              <tr><td><b>Radio / Antena</b></td><td>{html.escape(radio_b_str)} / {html.escape(ant_b_str)}</td></tr>
              <tr><td><b>Potencia TX / Nivel RX</b></td><td>{request.potencia_tx_dbm:.1f} dBm / {rx_dbm:.1f} dBm</td></tr>
            </table>
          </div>
        ]]></description>
        <LookAt>
          <longitude>{request.lon_b:.6f}</longitude>
          <latitude>{request.lat_b:.6f}</latitude>
          <altitude>{ant_alt_b_m + 5.0:.1f}</altitude>
          <heading>{az_ba:.2f}</heading>
          <tilt>78</tilt>
          <range>220</range>
          <altitudeMode>absolute</altitudeMode>
        </LookAt>
        <Style>
          <IconStyle>
            <color>ff4444ff</color>
            <scale>1.3</scale>
            <Icon><href>http://maps.google.com/mapfiles/kml/shapes/target.png</href></Icon>
          </IconStyle>
          <LineStyle><color>ff4444ff</color><width>3</width></LineStyle>
          <PolyStyle><color>cc2626dc</color><fill>1</fill><outline>1</outline></PolyStyle>
        </Style>
        <MultiGeometry>
          <Point>
            <extrude>1</extrude>
            <altitudeMode>absolute</altitudeMode>
            <coordinates>{request.lon_b:.6f},{request.lat_b:.6f},{ant_alt_b_m:.2f}</coordinates>
          </Point>
          <Polygon>
            <extrude>1</extrude>
            <altitudeMode>absolute</altitudeMode>
            <outerBoundaryIs><LinearRing><coordinates>{tower_b_coords}</coordinates></LinearRing></outerBoundaryIs>
          </Polygon>
        </MultiGeometry>
      </Placemark>
    </Folder>

    <Folder>
      <name>📡 Línea de Vista Directa (LOS) y Cortina 3D</name>
      <open>1</open>

      <Placemark>
        <name>Haz Central LOS ({link_title})</name>
        <description><![CDATA[
          <b>Haz de Línea de Vista Directa (LOS)</b><br/>
          Estado: <b>{status_badge}</b><br/>
          Distancia: {dist_km:.3f} km | FSPL: {fspl_db:.2f} dB<br/>
          <img src="files/profile_chart.png" width="600" />
        ]]></description>
        <Style>
          <LineStyle><color>{los_kml_color}</color><width>4</width></LineStyle>
          <PolyStyle><color>35ffffff</color><fill>1</fill><outline>0</outline></PolyStyle>
        </Style>
        <LineString>
          <extrude>1</extrude>
          <tessellate>1</tessellate>
          <altitudeMode>absolute</altitudeMode>
          <coordinates>{los_coords_str}</coordinates>
        </LineString>
      </Placemark>

      <Placemark>
        <name>Curva Peor Caso / Refracción K={request.factor_k}</name>
        <Style>
          <LineStyle><color>ffaaaaaa</color><width>2</width></LineStyle>
        </Style>
        <LineString>
          <altitudeMode>absolute</altitudeMode>
          <coordinates>{worst_coords_str}</coordinates>
        </LineString>
      </Placemark>

      <Placemark>
        <name>Traza Topográfica del Terreno (SRTM DEM)</name>
        <Style>
          <LineStyle><color>ff214b7a</color><width>2.5</width></LineStyle>
        </Style>
        <LineString>
          <altitudeMode>absolute</altitudeMode>
          <coordinates>{terrain_coords_str}</coordinates>
        </LineString>
      </Placemark>
    </Folder>

    <Folder>
      <name>🔵 Elipsoide Volumétrico 3D Zona de Fresnel</name>
      <open>1</open>

      <Placemark>
        <name>Zona de Fresnel 60% F1 (Volumen Crítico 3D)</name>
        <description><![CDATA[
          <b>Elipsoide 3D del 60% de la Primera Zona de Fresnel (F1)</b><br/>
          Frecuencia: {request.frecuencia_ghz:.2f} GHz<br/>
          El volumen interior azul debe permanecer libre de árboles y edificaciones para garantizar pérdidas por difracción nulas.
        ]]></description>
        <Style>
          <LineStyle><color>99ff7800</color><width>1</width></LineStyle>
          <PolyStyle><color>4dff901e</color><fill>1</fill><outline>1</outline></PolyStyle>
        </Style>
        {fresnel_60_mesh}
      </Placemark>

      <Placemark>
        <name>Zona de Fresnel 100% F1 (Envolvente Completa 3D)</name>
        <visibility>0</visibility>
        <Style>
          <LineStyle><color>66ffff00</color><width>1</width></LineStyle>
          <PolyStyle><color>22ffff00</color><fill>1</fill><outline>1</outline></PolyStyle>
        </Style>
        {fresnel_100_mesh}
      </Placemark>
    </Folder>

    <Folder>
      <name>🏢 Edificaciones 2.5D en Rojo ({len(buildings_placemarks)})</name>
      <open>1</open>
      {"".join(buildings_placemarks)}
    </Folder>

    <Folder>
      <name>🌳 Arborización ETH 10m en Verde ({len(trees_placemarks)})</name>
      <open>0</open>
      {"".join(trees_placemarks)}
    </Folder>

    <Folder>
      <name>⚠️ Puntos Críticos / Obstrucciones ({len(critical_placemarks)})</name>
      <open>1</open>
      {"".join(critical_placemarks)}
    </Folder>

  </Document>
</kml>
"""

    png_bytes = render_profile_chart_png(
        puntos=puntos,
        site_a_name=request.site_a_name,
        site_b_name=request.site_b_name,
        height_a_m=request.height_a_m,
        height_b_m=request.height_b_m,
    )

    kmz_buffer = io.BytesIO()
    try:
        with zipfile.ZipFile(kmz_buffer, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("doc.kml", kml_content.encode("utf-8"))
            zf.writestr("files/profile_chart.png", png_bytes)
        return kmz_buffer.getvalue()
    finally:
        kmz_buffer.close()


def export_chain_kmz_3d(
    request: ChainInstallationReportRequest,
    session: Any,
) -> bytes:
    """Exporta una cadena multi-salto completa a un archivo KMZ 3D para Google Earth Pro / Web."""
    safe_proj = html.escape(request.project_name)
    safe_org = html.escape(request.organization)
    safe_eng = html.escape(request.engineer_name)

    hop_folders: List[str] = []
    site_placemarks: List[str] = []
    all_trees_placemarks: List[str] = []
    all_buildings_placemarks: List[str] = []
    all_critical_placemarks: List[str] = []

    radio_cache: Dict[int, Optional[Radio]] = {}
    antenna_cache: Dict[int, Optional[Antenna]] = {}

    def _get_radio_name(rid: Optional[int]) -> str:
        if not rid or not session:
            return "Radio PTP 5 GHz"
        if rid not in radio_cache:
            try:
                radio_cache[rid] = session.get(Radio, rid)
            except Exception:
                radio_cache[rid] = None
        r = radio_cache[rid]
        return f"{r.fabricante} {r.modelo}" if r else "Radio PTP 5 GHz"

    def _get_antenna_name(aid: Optional[int]) -> str:
        if not aid or not session:
            return "Antena Directiva"
        if aid not in antenna_cache:
            try:
                antenna_cache[aid] = session.get(Antenna, aid)
            except Exception:
                antenna_cache[aid] = None
        a = antenna_cache[aid]
        return f"{a.fabricante} {a.modelo}" if a else "Antena Directiva"

    resolved_hops_points: List[List[ProfilePoint]] = [
        _ensure_hop_profile_points(h) for h in request.hops
    ]

    seen_sites: Dict[str, Dict[str, Any]] = {}
    for idx_h, h in enumerate(request.hops):
        d_km = haversine_distance(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
        puntos = resolved_hops_points[idx_h]
        if len(puntos) > 1:
            d_km = max(d_km, float(puntos[-1].distancia_km))

        az_ab, az_ba = calculate_bearing(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
        elev_a = float(puntos[0].elevacion_terreno_m) if puntos else 0.0
        elev_b = float(puntos[-1].elevacion_terreno_m) if puntos else 0.0

        _, tilt_a_str = calculate_antenna_tilt_deg(
            elev_a, h.height_a_m, elev_b, h.height_b_m, d_km, h.factor_k
        )
        _, tilt_b_str = calculate_antenna_tilt_deg(
            elev_b, h.height_b_m, elev_a, h.height_a_m, d_km, h.factor_k
        )

        radio_a_name = _get_radio_name(h.radio_a_id)
        antenna_a_name = _get_antenna_name(h.antenna_a_id)

        radio_b_id = h.radio_a_id if (h.symmetric or not h.radio_b_id) else h.radio_b_id
        antenna_b_id = h.antenna_a_id if (h.symmetric or not h.antenna_b_id) else h.antenna_b_id
        radio_b_name = _get_radio_name(radio_b_id)
        antenna_b_name = _get_antenna_name(antenna_b_id)

        ant_alt_a = elev_a + float(h.height_a_m)
        ant_alt_b = elev_b + float(h.height_b_m)

        if h.site_from_name not in seen_sites:
            seen_sites[h.site_from_name] = {
                "name": h.site_from_name,
                "lat": h.lat_a,
                "lon": h.lon_a,
                "height_m": float(h.height_a_m),
                "elev_m": elev_a,
                "ant_alt_m": ant_alt_a,
                "radio": radio_a_name,
                "antenna": antenna_a_name,
                "azimut": az_ab,
                "tilt": tilt_a_str,
                "target": h.site_to_name,
            }
        else:
            if float(h.height_a_m) > seen_sites[h.site_from_name]["height_m"]:
                seen_sites[h.site_from_name]["height_m"] = float(h.height_a_m)
                seen_sites[h.site_from_name]["ant_alt_m"] = ant_alt_a

        if h.site_to_name not in seen_sites:
            seen_sites[h.site_to_name] = {
                "name": h.site_to_name,
                "lat": h.lat_b,
                "lon": h.lon_b,
                "height_m": float(h.height_b_m),
                "elev_m": elev_b,
                "ant_alt_m": ant_alt_b,
                "radio": radio_b_name,
                "antenna": antenna_b_name,
                "azimut": az_ba,
                "tilt": tilt_b_str,
                "target": h.site_from_name,
            }
        else:
            if float(h.height_b_m) > seen_sites[h.site_to_name]["height_m"]:
                seen_sites[h.site_to_name]["height_m"] = float(h.height_b_m)
                seen_sites[h.site_to_name]["ant_alt_m"] = ant_alt_b

    for s_name, s_data in seen_sites.items():
        s_safe = html.escape(s_name)
        s_target_safe = html.escape(s_data["target"])
        s_radio = html.escape(s_data["radio"])
        s_antenna = html.escape(s_data["antenna"])
        s_lat = s_data["lat"]
        s_lon = s_data["lon"]
        s_h = s_data["height_m"]
        s_elev = s_data["elev_m"]
        s_ant_alt = s_data["ant_alt_m"]
        s_az = s_data["azimut"]
        s_tilt = s_data["tilt"]

        tower_coords = _square_footprint_coords(s_lat, s_lon, half_side_m=2.5, alt_m=s_ant_alt)
        site_placemarks.append(
            f"""
      <Placemark>
        <name>🗼 {s_safe} ({s_h:.1f}m)</name>
        <description><![CDATA[
          <div style="font-family:Arial,sans-serif;font-size:12px;width:340px;">
            <h3 style="margin:0 0 6px 0;color:#163a70;">Sitio: {s_safe}</h3>
            <p style="margin:3px 0;"><b>Coordenadas:</b> {format_dms(s_lat, True)}, {format_dms(s_lon, False)} ({s_lat:.6f}°, {s_lon:.6f}°)</p>
            <p style="margin:3px 0;"><b>Elevación Terreno:</b> {s_elev:.1f} msnm</p>
            <p style="margin:3px 0;"><b>Altura Torre:</b> {s_h:.1f} m (Cota Antena: {s_ant_alt:.1f} msnm)</p>
            <p style="margin:3px 0;"><b>Tipo de Radio:</b> {s_radio}</p>
            <p style="margin:3px 0;"><b>Tipo de Antena:</b> {s_antenna}</p>
            <p style="margin:3px 0;"><b>Azimut:</b> {s_az:.2f}° (Hacia {s_target_safe})</p>
            <p style="margin:3px 0;"><b>Tilt:</b> {s_tilt}</p>
          </div>
        ]]></description>
        <styleUrl>#sn_tower</styleUrl>
        <MultiGeometry>
          <Point>
            <extrude>1</extrude>
            <altitudeMode>absolute</altitudeMode>
            <coordinates>{s_lon:.6f},{s_lat:.6f},{s_ant_alt:.2f}</coordinates>
          </Point>
          <Polygon>
            <extrude>1</extrude>
            <altitudeMode>absolute</altitudeMode>
            <outerBoundaryIs><LinearRing><coordinates>{tower_coords}</coordinates></LinearRing></outerBoundaryIs>
          </Polygon>
        </MultiGeometry>
      </Placemark>
            """
        )

    chart_files: Dict[str, bytes] = {}
    for idx_h, h in enumerate(request.hops):
        h_title = f"Salto {h.hop_index + 1}: {h.site_from_name} ➔ {h.site_to_name}"
        az_ab, _ = calculate_bearing(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
        puntos = resolved_hops_points[idx_h]

        if puntos:
            hop_elev_a = float(puntos[0].elevacion_terreno_m)
            hop_elev_b = float(puntos[-1].elevacion_terreno_m)
            hop_ant_alt_a = hop_elev_a + float(h.height_a_m)
            hop_ant_alt_b = hop_elev_b + float(h.height_b_m)

            los_coords_list = [
                f"{h.lon_a:.6f},{h.lat_a:.6f},{hop_ant_alt_a:.2f}",
                *[f"{p.lon:.6f},{p.lat:.6f},{p.cota_los_m:.2f}" for p in puntos[1:-1]],
                f"{h.lon_b:.6f},{h.lat_b:.6f},{hop_ant_alt_b:.2f}",
            ]
            los_coords_str = " ".join(los_coords_list)

            fresnel_60_mesh = _build_fresnel_3d_tube_polygons(
                puntos=puntos,
                azimuth_ab_deg=az_ab,
                freq_ghz=h.frecuencia_ghz,
                ratio=0.60,
                num_sides=8,
                height_a_m=h.height_a_m,
                height_b_m=h.height_b_m,
                lat_a=h.lat_a,
                lon_a=h.lon_a,
                lat_b=h.lat_b,
                lon_b=h.lon_b,
            )
            fresnel_100_mesh = _build_fresnel_3d_tube_polygons(
                puntos=puntos,
                azimuth_ab_deg=az_ab,
                freq_ghz=h.frecuencia_ghz,
                ratio=1.00,
                num_sides=8,
                height_a_m=h.height_a_m,
                height_b_m=h.height_b_m,
                lat_a=h.lat_a,
                lon_a=h.lon_a,
                lat_b=h.lat_b,
                lon_b=h.lon_b,
            )

            fresnel_60 = f"""
      <Placemark>
        <name>Zona de Fresnel 60% F1: {html.escape(h_title)}</name>
        <styleUrl>#sn_fresnel_60</styleUrl>
        {fresnel_60_mesh}
      </Placemark>
            """ if fresnel_60_mesh else ""

            fresnel_100 = f"""
      <Placemark>
        <name>Zona de Fresnel 100% F1: {html.escape(h_title)}</name>
        <visibility>0</visibility>
        <styleUrl>#sn_fresnel_100</styleUrl>
        {fresnel_100_mesh}
      </Placemark>
            """ if fresnel_100_mesh else ""

            h_label = f"{h.site_from_name} ➔ {h.site_to_name}"
            h_trees, h_bldgs, h_crit = _build_obstacle_placemarks(puntos, hop_label=h_label)
            all_trees_placemarks.extend(h_trees)
            all_buildings_placemarks.extend(h_bldgs)
            all_critical_placemarks.extend(h_crit)

            p_png = render_profile_chart_png(
                puntos=puntos,
                site_a_name=h.site_from_name,
                site_b_name=h.site_to_name,
                height_a_m=h.height_a_m,
                height_b_m=h.height_b_m,
            )
            chart_files[f"files/profile_hop_{h.hop_index + 1}.png"] = p_png
        else:
            los_coords_str = f"{h.lon_a:.6f},{h.lat_a:.6f},{h.height_a_m:.2f} {h.lon_b:.6f},{h.lat_b:.6f},{h.height_b_m:.2f}"
            fresnel_60 = ""
            fresnel_100 = ""

        hop_folder = f"""
    <Folder>
      <name>{html.escape(h_title)}</name>
      <open>1</open>
      <Placemark>
        <name>⚡ Haz LOS: {html.escape(h_title)}</name>
        <styleUrl>#sn_los</styleUrl>
        <LineString>
          <extrude>0</extrude>
          <tessellate>1</tessellate>
          <altitudeMode>absolute</altitudeMode>
          <coordinates>{los_coords_str}</coordinates>
        </LineString>
      </Placemark>
      {fresnel_60}
      {fresnel_100}
    </Folder>
        """
        hop_folders.append(hop_folder)

    kml_content = f"""<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>{safe_proj} - Cadena Multi-Salto</name>
    <description><![CDATA[
      <h2>{safe_proj}</h2>
      <p><b>Organización:</b> {safe_org}</p>
      <p><b>Ingeniero:</b> {safe_eng}</p>
      <p><b>Total de Saltos:</b> {len(request.hops)}</p>
    ]]></description>

    <Style id="sn_tower">
      <IconStyle>
        <scale>1.2</scale>
        <Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon>
      </IconStyle>
      <LineStyle><color>ff00ffff</color><width>3</width></LineStyle>
    </Style>

    <Style id="sn_los">
      <LineStyle><color>ff3ac838</color><width>4.0</width></LineStyle>
    </Style>

    <Style id="sn_fresnel_60">
      <LineStyle><color>6000d7ff</color><width>1.2</width></LineStyle>
      <PolyStyle><color>3000d7ff</color><fill>1</fill><outline>1</outline></PolyStyle>
    </Style>

    <Style id="sn_fresnel_100">
      <LineStyle><color>400080ff</color><width>1.0</width></LineStyle>
      <PolyStyle><color>150080ff</color><fill>1</fill><outline>1</outline></PolyStyle>
    </Style>

    <Folder>
      <name>🗼 Emplazamientos y Torres ({len(seen_sites)})</name>
      <open>1</open>
      {"".join(site_placemarks)}
    </Folder>

    <Folder>
      <name>🔗 Saltos Consecutivos ({len(request.hops)})</name>
      <open>1</open>
      {"".join(hop_folders)}
    </Folder>

    <Folder>
      <name>🏢 Edificaciones 2.5D en Rojo ({len(all_buildings_placemarks)})</name>
      <open>1</open>
      {"".join(all_buildings_placemarks)}
    </Folder>

    <Folder>
      <name>🌳 Arborización ETH 10m en Verde ({len(all_trees_placemarks)})</name>
      <open>0</open>
      {"".join(all_trees_placemarks)}
    </Folder>

    <Folder>
      <name>⚠️ Puntos Críticos / Obstrucciones ({len(all_critical_placemarks)})</name>
      <open>1</open>
      {"".join(all_critical_placemarks)}
    </Folder>

  </Document>
</kml>
"""

    kmz_buffer = io.BytesIO()
    try:
        with zipfile.ZipFile(kmz_buffer, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("doc.kml", kml_content.encode("utf-8"))
            for path_name, p_bytes in chart_files.items():
                zf.writestr(path_name, p_bytes)
        return kmz_buffer.getvalue()
    finally:
        kmz_buffer.close()
