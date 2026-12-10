"""Plantillas XML/KML para exportación 3D de enlaces PTP y cadenas Multi-Salto."""

import html
from typing import Any, Dict, List


def build_ptp_kml_document(ctx: Dict[str, Any]) -> str:
    """Construye el documento KML completo para un enlace Punto a Punto (PTP)."""
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>{ctx['safe_proj']} — {ctx['safe_a']} a {ctx['safe_b']}</name>
    <open>1</open>
    <description><![CDATA[
      <div style="font-family:Arial,sans-serif;max-width:680px;">
        <div style="background:#163a70;color:#ffffff;padding:10px 14px;border-radius:6px;">
          <h3 style="margin:0;font-size:15px;">{ctx['safe_org']} — ANSLINKS 3D KMZ</h3>
          <div style="font-size:12px;color:#93c5fd;">Proyecto: {ctx['safe_proj']} | Ingeniero: {ctx['safe_eng']}</div>
        </div>
        <table style="width:100%;border-collapse:collapse;margin-top:8px;font-size:12px;" border="1" cellpadding="5">
          <tr style="background:#e5e7eb;"><th colspan="2">Resumen Ejecutivo del Radioenlace PTP</th></tr>
          <tr><td><b>Enlace</b></td><td>{ctx['safe_a']} ➔ {ctx['safe_b']} ({ctx['dist_km']:.3f} km)</td></tr>
          <tr><td><b>Estado Línea de Vista</b></td><td><b>{ctx['status_badge']}</b></td></tr>
          <tr><td><b>Frecuencia / Canal</b></td><td>{ctx['frecuencia_ghz']:.2f} GHz / {ctx['ancho_canal_mhz']} MHz</td></tr>
          <tr><td><b>Azimut Verdadero / Magnético</b></td><td>A➔B: {ctx['az_ab']:.2f}° ({ctx['mag_ab']:.2f}° Mag) | B➔A: {ctx['az_ba']:.2f}° ({ctx['mag_ba']:.2f}° Mag)</td></tr>
          <tr><td><b>Ángulo Tilt Antenas</b></td><td>Sitio A: <b>{ctx['tilt_ab_str']}</b> | Sitio B: <b>{ctx['tilt_ba_str']}</b></td></tr>
          <tr><td><b>Nivel RX / Fade Margin</b></td><td>{ctx['rx_dbm']:.1f} dBm / <b>{ctx['fade_margin_db']:.2f} dB</b> (Req 99.99%: {ctx['req_margin_db']:.1f} dB)</td></tr>
          <tr><td><b>Disponibilidad ITU-R P.530-17</b></td><td><b>{ctx['avail_pct']:.4f}%</b></td></tr>
          <tr><td><b>Modulación / Capacidad IP</b></td><td><b>{ctx['mcs_mode']}</b> ({ctx['cap_mbps']:.1f} Mbps agregados)</td></tr>
        </table>
        <div style="margin-top:10px;text-align:center;">
          <img src="files/profile_chart.png" width="650" style="border:1px solid #cbd5e1;border-radius:4px;" />
        </div>
      </div>
    ]]></description>

    <LookAt>
      <longitude>{ctx['mid_lon']:.6f}</longitude>
      <latitude>{ctx['mid_lat']:.6f}</latitude>
      <altitude>{(ctx['ant_alt_a_m'] + ctx['ant_alt_b_m']) / 2.0:.1f}</altitude>
      <heading>{(ctx['az_ab'] - 65.0) % 360.0:.2f}</heading>
      <tilt>62</tilt>
      <range>{ctx['mid_range_m']:.0f}</range>
      <altitudeMode>absolute</altitudeMode>
    </LookAt>

    <Folder>
      <name>🗼 Sitios y Torres 3D ({ctx['safe_a']} / {ctx['safe_b']})</name>
      <open>1</open>
      {_build_ptp_site_placemark(ctx, is_master=True)}
      {_build_ptp_site_placemark(ctx, is_master=False)}
    </Folder>

    <Folder>
      <name>📡 Línea de Vista Directa (LOS) y Cortina 3D</name>
      <open>1</open>
      <Placemark>
        <name>Haz Central LOS ({ctx['link_title']})</name>
        <description><![CDATA[
          <b>Haz de Línea de Vista Directa (LOS)</b><br/>
          Estado: <b>{ctx['status_badge']}</b><br/>
          Distancia: {ctx['dist_km']:.3f} km | FSPL: {ctx['fspl_db']:.2f} dB<br/>
          <img src="files/profile_chart.png" width="600" />
        ]]></description>
        <Style>
          <LineStyle><color>{ctx['los_kml_color']}</color><width>4</width></LineStyle>
          <PolyStyle><color>35ffffff</color><fill>1</fill><outline>0</outline></PolyStyle>
        </Style>
        <LineString><extrude>1</extrude><tessellate>1</tessellate><altitudeMode>absolute</altitudeMode><coordinates>{ctx['los_coords_str']}</coordinates></LineString>
      </Placemark>
      <Placemark>
        <name>Curva Peor Caso / Refracción K={ctx['factor_k']}</name>
        <Style><LineStyle><color>ffaaaaaa</color><width>2</width></LineStyle></Style>
        <LineString><altitudeMode>absolute</altitudeMode><coordinates>{ctx['worst_coords_str']}</coordinates></LineString>
      </Placemark>
      <Placemark>
        <name>Traza Topográfica del Terreno (SRTM DEM)</name>
        <Style><LineStyle><color>ff214b7a</color><width>2.5</width></LineStyle></Style>
        <LineString><altitudeMode>absolute</altitudeMode><coordinates>{ctx['terrain_coords_str']}</coordinates></LineString>
      </Placemark>
    </Folder>

    <Folder>
      <name>🔵 Elipsoide Volumétrico 3D Zona de Fresnel</name>
      <open>1</open>
      <Placemark>
        <name>Zona de Fresnel 60% F1 (Volumen Crítico 3D)</name>
        <description><![CDATA[
          <b>Elipsoide 3D del 60% de la Primera Zona de Fresnel (F1)</b><br/>
          Frecuencia: {ctx['frecuencia_ghz']:.2f} GHz<br/>
          El volumen interior azul debe permanecer libre de árboles y edificaciones para garantizar pérdidas por difracción nulas.
        ]]></description>
        <Style><LineStyle><color>99ff7800</color><width>1</width></LineStyle><PolyStyle><color>4dff901e</color><fill>1</fill><outline>1</outline></PolyStyle></Style>
        {ctx['fresnel_60_mesh']}
      </Placemark>
      <Placemark>
        <name>Zona de Fresnel 100% F1 (Envolvente Completa 3D)</name>
        <visibility>0</visibility>
        <Style><LineStyle><color>66ffff00</color><width>1</width></LineStyle><PolyStyle><color>22ffff00</color><fill>1</fill><outline>1</outline></PolyStyle></Style>
        {ctx['fresnel_100_mesh']}
      </Placemark>
    </Folder>

    <Folder><name>🏢 Edificaciones 2.5D en Rojo ({ctx['n_bldgs']})</name><open>1</open>{ctx['bldgs_xml']}</Folder>
    <Folder><name>🌳 Arborización ETH 10m en Verde ({ctx['n_trees']})</name><open>0</open>{ctx['trees_xml']}</Folder>
    <Folder><name>⚠️ Puntos Críticos / Obstrucciones ({ctx['n_crit']})</name><open>1</open>{ctx['crit_xml']}</Folder>
  </Document>
</kml>
"""


def _build_ptp_site_placemark(ctx: Dict[str, Any], is_master: bool) -> str:
    prefix = "a" if is_master else "b"
    other = "b" if is_master else "a"
    role = "Master" if is_master else "Slave"
    title_color = "#163a70" if is_master else "#991b1b"
    kml_color = "ffffaa00" if is_master else "ff4444ff"
    poly_color = "ccff8800" if is_master else "cc2626dc"
    az = ctx["az_ab"] if is_master else ctx["az_ba"]
    mag = ctx["mag_ab"] if is_master else ctx["mag_ba"]
    tilt = ctx["tilt_ab_str"] if is_master else ctx["tilt_ba_str"]
    safe_name = ctx[f"safe_{prefix}"]
    safe_other = ctx[f"safe_{other}"]
    lat = ctx[f"lat_{prefix}"]
    lon = ctx[f"lon_{prefix}"]
    elev = ctx[f"elev_{prefix}_m"]
    height = ctx[f"height_{prefix}_m"]
    ant_alt = ctx[f"ant_alt_{prefix}_m"]

    return f"""
      <Placemark>
        <name>🗼 {role}: {safe_name} ({height:.1f}m)</name>
        <description><![CDATA[
          <div style="font-family:Arial,sans-serif;font-size:12px;width:360px;">
            <h4 style="margin:0 0 6px 0;color:{title_color};">Sitio {prefix.upper()} ({role}): {safe_name}</h4>
            <table style="width:100%;border-collapse:collapse;" border="1" cellpadding="4">
              <tr><td><b>Latitud DMS</b></td><td>{ctx[f'dms_lat_{prefix}']} ({lat:.6f}°)</td></tr>
              <tr><td><b>Longitud DMS</b></td><td>{ctx[f'dms_lon_{prefix}']} ({lon:.6f}°)</td></tr>
              <tr><td><b>Elevación Terreno</b></td><td>{elev:.1f} m AMSL</td></tr>
              <tr><td><b>Altura Antena (Torre)</b></td><td><b>{height:.1f} m</b> (Cota: {ant_alt:.1f} msnm)</td></tr>
              <tr><td><b>Azimut hacia {safe_other}</b></td><td><b>{az:.2f}° Norte Verdadero</b> ({mag:.2f}° Magnético)</td></tr>
              <tr><td><b>Ángulo de Elevación (Tilt)</b></td><td><b>{tilt}</b></td></tr>
              <tr><td><b>Radio / Antena</b></td><td>{html.escape(ctx[f'radio_{prefix}_str'])} / {html.escape(ctx[f'ant_{prefix}_str'])}</td></tr>
              <tr><td><b>Potencia TX / Nivel RX</b></td><td>{ctx['potencia_tx_dbm']:.1f} dBm / {ctx['rx_dbm']:.1f} dBm</td></tr>
            </table>
          </div>
        ]]></description>
        <LookAt><longitude>{lon:.6f}</longitude><latitude>{lat:.6f}</latitude><altitude>{ant_alt + 5.0:.1f}</altitude><heading>{az:.2f}</heading><tilt>78</tilt><range>220</range><altitudeMode>absolute</altitudeMode></LookAt>
        <Style>
          <IconStyle><color>{kml_color}</color><scale>1.3</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/target.png</href></Icon></IconStyle>
          <LineStyle><color>{kml_color}</color><width>3</width></LineStyle>
          <PolyStyle><color>{poly_color}</color><fill>1</fill><outline>1</outline></PolyStyle>
        </Style>
        <MultiGeometry>
          <Point><extrude>1</extrude><altitudeMode>absolute</altitudeMode><coordinates>{lon:.6f},{lat:.6f},{ant_alt:.2f}</coordinates></Point>
          <Polygon><extrude>1</extrude><altitudeMode>absolute</altitudeMode><outerBoundaryIs><LinearRing><coordinates>{ctx[f'tower_{prefix}_coords']}</coordinates></LinearRing></outerBoundaryIs></Polygon>
        </MultiGeometry>
      </Placemark>"""


def build_chain_site_placemark(s_name: str, s_data: Dict[str, Any], dms_lat: str, dms_lon: str, tower_coords: str) -> str:
    """Construye el Placemark 3D de un emplazamiento en topología Multi-Salto/PMP."""
    s_safe = html.escape(s_name)
    mounts = s_data.get("mounts") or []
    unique_heights = (
        sorted({round(float(m["height_m"]), 1) for m in mounts})
        if mounts
        else [round(float(s_data["height_m"]), 1)]
    )
    if len(unique_heights) > 1:
        heights_title = " / ".join(f"{h:.1f}m" for h in unique_heights)
        height_summary_html = (
            f"<b>Altura Torre (Máx):</b> {s_data['height_m']:.1f} m "
            f"(Cota Máx: {s_data['ant_alt_m']:.1f} msnm)"
        )
    else:
        heights_title = f"{s_data['height_m']:.1f}m"
        height_summary_html = (
            f"<b>Altura Torre:</b> {s_data['height_m']:.1f} m "
            f"(Cota Antena: {s_data['ant_alt_m']:.1f} msnm)"
        )

    mounts_table_html = ""
    if len(mounts) > 1:
        rows_html = "".join(
            f"<tr>"
            f"<td>Salto {int(m['hop_num'])} ({html.escape(str(m.get('role', '')))})</td>"
            f"<td>{html.escape(str(m.get('target', '')))}</td>"
            f"<td><b>{float(m['height_m']):.1f} m</b></td>"
            f"<td>{float(m.get('azimut', 0.0)):.2f}° / {html.escape(str(m.get('tilt', '')))}</td>"
            f"<td>{html.escape(str(m.get('radio', '')))} / {html.escape(str(m.get('antenna', '')))}</td>"
            f"</tr>"
            for m in mounts
        )
        mounts_table_html = (
            '<div style="margin-top:8px;">'
            '<b style="color:#163a70;">Montaje de Antenas por Salto</b>'
            '<table style="width:100%;border-collapse:collapse;margin-top:4px;font-size:11px;" border="1" cellpadding="3">'
            '<tr style="background:#e5e7eb;">'
            '<th>Salto</th><th>Hacia</th><th>Altura</th><th>Azimut / Tilt</th><th>Equipo</th>'
            '</tr>'
            f"{rows_html}"
            "</table></div>"
        )

    return f"""
      <Placemark>
        <name>🗼 {s_safe} ({heights_title})</name>
        <description><![CDATA[
          <div style="font-family:Arial,sans-serif;font-size:12px;width:420px;">
            <h3 style="margin:0 0 6px 0;color:#163a70;">Sitio: {s_safe}</h3>
            <p style="margin:3px 0;"><b>Coordenadas:</b> {dms_lat}, {dms_lon} ({s_data['lat']:.6f}°, {s_data['lon']:.6f}°)</p>
            <p style="margin:3px 0;"><b>Elevación Terreno:</b> {s_data['elev_m']:.1f} msnm</p>
            <p style="margin:3px 0;">{height_summary_html}</p>
            <p style="margin:3px 0;"><b>Tipo de Radio:</b> {html.escape(s_data['radio'])}</p>
            <p style="margin:3px 0;"><b>Tipo de Antena:</b> {html.escape(s_data['antenna'])}</p>
            <p style="margin:3px 0;"><b>Azimut:</b> {s_data['azimut']:.2f}° (Hacia {html.escape(s_data['target'])})</p>
            <p style="margin:3px 0;"><b>Tilt:</b> {html.escape(str(s_data['tilt']))}</p>
            {mounts_table_html}
          </div>
        ]]></description>
        <styleUrl>#sn_tower</styleUrl>
        <MultiGeometry>
          <Point><extrude>1</extrude><altitudeMode>absolute</altitudeMode><coordinates>{s_data['lon']:.6f},{s_data['lat']:.6f},{s_data['ant_alt_m']:.2f}</coordinates></Point>
          <Polygon><extrude>1</extrude><altitudeMode>absolute</altitudeMode><outerBoundaryIs><LinearRing><coordinates>{tower_coords}</coordinates></LinearRing></outerBoundaryIs></Polygon>
        </MultiGeometry>
      </Placemark>"""


def build_chain_kml_document(
    safe_proj: str,
    safe_org: str,
    safe_eng: str,
    n_hops: int,
    site_placemarks: List[str],
    hop_folders: List[str],
    all_buildings: List[str],
    all_trees: List[str],
    all_critical: List[str],
) -> str:
    """Construye el documento KML completo para una cadena Multi-Salto/PMP."""
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>{safe_proj} - Cadena Multi-Salto</name>
    <description><![CDATA[
      <h2>{safe_proj}</h2>
      <p><b>Organización:</b> {safe_org}</p>
      <p><b>Ingeniero:</b> {safe_eng}</p>
      <p><b>Total de Saltos:</b> {n_hops}</p>
    ]]></description>

    <Style id="sn_tower"><IconStyle><scale>1.2</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle><LineStyle><color>ff00ffff</color><width>3</width></LineStyle></Style>
    <Style id="sn_los"><LineStyle><color>ff3ac838</color><width>4.0</width></LineStyle></Style>
    <Style id="sn_fresnel_60"><LineStyle><color>6000d7ff</color><width>1.2</width></LineStyle><PolyStyle><color>3000d7ff</color><fill>1</fill><outline>1</outline></PolyStyle></Style>
    <Style id="sn_fresnel_100"><LineStyle><color>400080ff</color><width>1.0</width></LineStyle><PolyStyle><color>150080ff</color><fill>1</fill><outline>1</outline></PolyStyle></Style>

    <Folder><name>🗼 Emplazamientos y Torres ({len(site_placemarks)})</name><open>1</open>{"".join(site_placemarks)}</Folder>
    <Folder><name>🔗 Saltos Consecutivos ({n_hops})</name><open>1</open>{"".join(hop_folders)}</Folder>
    <Folder><name>🏢 Edificaciones 2.5D en Rojo ({len(all_buildings)})</name><open>1</open>{"".join(all_buildings)}</Folder>
    <Folder><name>🌳 Arborización ETH 10m en Verde ({len(all_trees)})</name><open>0</open>{"".join(all_trees)}</Folder>
    <Folder><name>⚠️ Puntos Críticos / Obstrucciones ({len(all_critical)})</name><open>1</open>{"".join(all_critical)}</Folder>
  </Document>
</kml>
"""
