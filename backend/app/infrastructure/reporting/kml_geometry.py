"""Geometría KML 3D (malla de Fresnel, huellas de torres, obstáculos) y empaquetado KMZ."""

import html
import io
import math
import zipfile
from typing import Dict, List, Optional, Tuple

from app.api.v1.schemas.profile import ProfilePoint
from app.domain.rf_math import fresnel_zone_radius


def offset_lat_lon(lat: float, lon: float, dn_m: float, de_m: float) -> Tuple[float, float]:
    """Desplaza `(lat, lon)` por `dn_m` metros al Norte y `de_m` metros al Este."""
    d_lat = dn_m / 111320.0
    cos_lat = max(0.05, math.cos(math.radians(lat)))
    d_lon = de_m / (111320.0 * cos_lat)
    return lat + d_lat, lon + d_lon


def square_footprint_coords(lat: float, lon: float, half_side_m: float, alt_m: float) -> str:
    """Genera las coordenadas KML cerradas de un cuadrado centrado en `(lat, lon)` a `alt_m`."""
    corners = [
        offset_lat_lon(lat, lon, -half_side_m, -half_side_m),
        offset_lat_lon(lat, lon, -half_side_m, half_side_m),
        offset_lat_lon(lat, lon, half_side_m, half_side_m),
        offset_lat_lon(lat, lon, half_side_m, -half_side_m),
        offset_lat_lon(lat, lon, -half_side_m, -half_side_m),
    ]
    return " ".join(f"{c_lon:.6f},{c_lat:.6f},{alt_m:.2f}" for c_lat, c_lon in corners)


def build_fresnel_3d_tube_polygons(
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
    """Construye la malla tubular 3D (`<MultiGeometry>`) del elipsoide de Fresnel (60% o 100% F1)."""
    if not puntos or len(puntos) < 2:
        return ""

    total_pts = len(puntos)
    step = max(1, total_pts // 42)
    sampled_indices = list(range(0, total_pts, step))
    if sampled_indices[-1] != total_pts - 1:
        sampled_indices.append(total_pts - 1)

    sampled = [puntos[i] for i in sampled_indices]
    total_dist_km = max(0.01, float(sampled[-1].distancia_km))
    ant_alt_a = (float(sampled[0].elevacion_terreno_m) + float(height_a_m)) if height_a_m is not None else float(sampled[0].cota_los_m)
    ant_alt_b = (float(sampled[-1].elevacion_terreno_m) + float(height_b_m)) if height_b_m is not None else float(sampled[-1].cota_los_m)

    start_lat = float(lat_a) if lat_a is not None else float(sampled[0].lat)
    start_lon = float(lon_a) if lon_a is not None else float(sampled[0].lon)
    end_lat = float(lat_b) if lat_b is not None else float(sampled[-1].lat)
    end_lon = float(lon_b) if lon_b is not None else float(sampled[-1].lon)

    perp_az_rad = math.radians((azimuth_ab_deg + 90.0) % 360.0)
    perp_n, perp_e = math.cos(perp_az_rad), math.sin(perp_az_rad)

    rings: List[List[Tuple[float, float, float]]] = []
    last_idx = len(sampled) - 1
    for idx, pt in enumerate(sampled):
        if idx == 0:
            rings.append([(start_lon, start_lat, ant_alt_a) for _ in range(num_sides)])
            continue
        if idx == last_idx:
            rings.append([(end_lon, end_lat, ant_alt_b) for _ in range(num_sides)])
            continue

        d1 = max(0.0, float(pt.distancia_km))
        d2 = max(0.0, total_dist_km - d1)
        f1_r = fresnel_zone_radius(d1, d2, freq_ghz, n=1) * ratio
        center_z = ant_alt_a + (ant_alt_b - ant_alt_a) * min(1.0, max(0.0, d1 / total_dist_km))

        ring_vertices = []
        for s in range(num_sides):
            theta = (2.0 * math.pi * s) / num_sides
            horiz_m = f1_r * math.cos(theta)
            v_lat, v_lon = offset_lat_lon(pt.lat, pt.lon, horiz_m * perp_n, horiz_m * perp_e)
            ring_vertices.append((v_lon, v_lat, center_z + f1_r * math.sin(theta)))
        rings.append(ring_vertices)

    polys_kml: List[str] = ["<MultiGeometry>"]
    for i in range(len(rings) - 1):
        r1, r2 = rings[i], rings[i + 1]
        for s in range(num_sides):
            s_next = (s + 1) % num_sides
            v1, v2, v3, v4 = r1[s], r1[s_next], r2[s_next], r2[s]
            coords_str = (
                f"{v1[0]:.6f},{v1[1]:.6f},{v1[2]:.2f} "
                f"{v2[0]:.6f},{v2[1]:.6f},{v2[2]:.2f} "
                f"{v3[0]:.6f},{v3[1]:.6f},{v3[2]:.2f} "
                f"{v4[0]:.6f},{v4[1]:.6f},{v4[2]:.2f} "
                f"{v1[0]:.6f},{v1[1]:.6f},{v1[2]:.2f}"
            )
            polys_kml.append(
                "<Polygon><altitudeMode>absolute</altitudeMode>"
                "<outerBoundaryIs><LinearRing>"
                f"<coordinates>{coords_str}</coordinates>"
                "</LinearRing></outerBoundaryIs></Polygon>"
            )
    polys_kml.append("</MultiGeometry>")
    return "".join(polys_kml)


def build_obstacle_placemarks(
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
            poly_coords = square_footprint_coords(p.lat, p.lon, half_side_m=6.0, alt_m=tree_h)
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
                  <Style><LineStyle><color>ff1b8a1b</color><width>1</width></LineStyle><PolyStyle><color>b83ac838</color><fill>1</fill><outline>1</outline></PolyStyle></Style>
                  <Polygon><extrude>1</extrude><altitudeMode>relativeToGround</altitudeMode><outerBoundaryIs><LinearRing><coordinates>{poly_coords}</coordinates></LinearRing></outerBoundaryIs></Polygon>
                </Placemark>
                """
            )

        if bldg_h > 0.5:
            tipo_lbl = html.escape((getattr(p, "tipo_estructura", None) or "Edificación 2.5D").replace("_", " ").upper())
            poly_coords = square_footprint_coords(p.lat, p.lon, half_side_m=7.5, alt_m=bldg_h)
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
                  <Style><LineStyle><color>ff1b1b99</color><width>1.5</width></LineStyle><PolyStyle><color>d82626dc</color><fill>1</fill><outline>1</outline></PolyStyle></Style>
                  <Polygon><extrude>1</extrude><altitudeMode>relativeToGround</altitudeMode><outerBoundaryIs><LinearRing><coordinates>{poly_coords}</coordinates></LinearRing></outerBoundaryIs></Polygon>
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
                  <Style><IconStyle><color>ff00aaff</color><scale>1.1</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/caution.png</href></Icon></IconStyle></Style>
                  <Point><extrude>1</extrude><altitudeMode>relativeToGround</altitudeMode><coordinates>{p.lon:.6f},{p.lat:.6f},{obs_h:.2f}</coordinates></Point>
                </Placemark>
                """
            )

    return trees_placemarks, buildings_placemarks, critical_placemarks


def pack_kmz_bytes(kml_content: str, extra_files: Dict[str, bytes]) -> bytes:
    """Empaqueta el documento `doc.kml` y archivos binarios adjuntos en un `.kmz`."""
    kmz_buffer = io.BytesIO()
    try:
        with zipfile.ZipFile(kmz_buffer, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("doc.kml", kml_content.encode("utf-8"))
            for path_name, file_bytes in extra_files.items():
                zf.writestr(path_name, file_bytes)
        return kmz_buffer.getvalue()
    finally:
        kmz_buffer.close()
