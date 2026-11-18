"""Construcción de secciones del reporte PDF para cadenas Multi-Salto y PMP."""

import io
from typing import Any, List

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import Image as RLImage, PageBreak, Paragraph, Spacer, Table, TableStyle

from app.api.v1.schemas.profile import ProfilePoint
from app.api.v1.schemas.report import ChainInstallationReportRequest
from app.api.v1.schemas.rf import RFBudgetRequest
from app.domain.rf_math import (
    calculate_bearing,
    default_rx_sensitivity_for_bw,
    evaluate_rf_budget,
    haversine_distance,
    resolve_antenna_gain_dbi,
)
from app.domain.topology_rules import classify_chain_topology
from app.infrastructure.database.models.antenna import Antenna
from app.infrastructure.database.models.radio import Radio
from app.infrastructure.reporting.chart_renderer import render_profile_chart_png
from app.infrastructure.reporting.map_renderer import render_chain_map_png
from app.infrastructure.reporting.pdf_helpers import (
    build_kv_table,
    build_visual_card,
    calculate_antenna_tilt_deg,
    format_dms,
)


def append_chain_summary_story(
    story: List[Any],
    request: ChainInstallationReportRequest,
    resolved_hops_points: List[List[ProfilePoint]],
    styles: Any,
    section_heading: ParagraphStyle,
    is_pmp: bool,
    topo_type_label: str,
    report_date: str,
) -> List[io.BytesIO]:
    """Agrega la portada ejecutiva, tabla de resumen, métricas globales y mapa de la cadena."""
    buffers: List[io.BytesIO] = []
    title_s = ParagraphStyle("ChainTitle", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=15, leading=19, textColor=colors.HexColor("#0f274a"), alignment=TA_CENTER)
    sub_s = ParagraphStyle("ChainSubtitle", parent=styles["Normal"], fontName="Helvetica", fontSize=9.5, leading=13, textColor=colors.HexColor("#374151"), alignment=TA_CENTER)
    th_s = ParagraphStyle("ChainTH", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=8.5, leading=10.5, textColor=colors.HexColor("#FFFFFF"), alignment=TA_CENTER)
    td_c = ParagraphStyle("ChainTC", parent=styles["Normal"], fontName="Helvetica", fontSize=8.0, leading=10.5, textColor=colors.HexColor("#111827"), alignment=TA_CENTER, wordWrap="CJK")
    td_bc = ParagraphStyle("ChainTBC", parent=td_c, fontName="Helvetica-Bold")
    td_tr = ParagraphStyle("ChainTTr", parent=td_c, alignment=TA_LEFT)

    story.extend([
        Paragraph(f"<b>{request.project_name.upper()}</b>", title_s),
        Spacer(1, 0.08 * inch),
        Paragraph(
            f"<b>REPORTE TÉCNICO EJECUTIVO DE ENLACES — {topo_type_label} ({len(request.hops)} ENLACES ACTIVOS)</b><br/>"
            f"Cliente: <b>{request.client_name}</b> &bull; Diseño: <b>{request.engineer_name}</b> ({request.organization}) &bull; Fecha: {report_date}",
            sub_s,
        ),
        Spacer(1, 0.18 * inch),
    ])

    col_salto = "Suscriptor" if is_pmp else "Salto"
    rows: List[List[Any]] = [[Paragraph(c, th_s) for c in (col_salto, "Trayecto", "Distancia", "Azimut", "Frec / Canal", "Potencia TX", "Despeje Mín")]]
    total_dist_km = 0.0

    for idx_h, h in enumerate(request.hops):
        hop_pts = resolved_hops_points[idx_h]
        d_km = haversine_distance(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
        if d_km <= 0.001 and hop_pts and len(hop_pts) > 1:
            d_km = float(hop_pts[-1].distancia_km)
        total_dist_km += d_km
        az_ab, _ = calculate_bearing(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
        min_clr = "N/D"
        if hop_pts:
            clrs = [float(p.margen_despeje_m if p.margen_despeje_m is not None else (p.cota_los_m - p.elevacion_terreno_m)) for p in hop_pts]
            if clrs:
                min_clr = f"{min(clrs):.1f} m"
        rows.append([
            Paragraph(f"CPE {idx_h + 1}" if is_pmp else f"Salto {h.hop_index + 1}", td_bc),
            Paragraph(f"{h.site_from_name} ➔ {h.site_to_name}", td_tr),
            Paragraph(f"{d_km:.2f} km", td_c),
            Paragraph(f"{az_ab:.1f}°", td_c),
            Paragraph(f"{h.frecuencia_ghz:.2f} GHz / {h.ancho_canal_mhz} MHz", td_c),
            Paragraph(f"{h.potencia_tx_dbm:.1f} dBm", td_c),
            Paragraph(min_clr, td_bc),
        ])

    tbl = Table(rows, colWidths=[0.62 * inch, 2.58 * inch, 0.78 * inch, 0.62 * inch, 1.22 * inch, 0.78 * inch, 0.80 * inch], repeatRows=1)
    tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#163a70")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#FFFFFF")),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("ALIGN", (1, 1), (1, -1), "LEFT"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#d1d5db")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.HexColor("#ffffff"), colors.HexColor("#f8fafc")]),
        ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 5), ("RIGHTPADDING", (0, 0), (-1, -1), 5),
    ]))

    summary_title = "Resumen Ejecutivo del Sector Punto a Multipunto (PMP)" if is_pmp else "Resumen Ejecutivo de la Red Multi-Salto"
    story.extend([Paragraph(f"<b>{summary_title}</b>", section_heading), tbl, Spacer(1, 0.15 * inch)])

    unique_site_names = {h.site_from_name.strip() for h in request.hops} | {
        h.site_to_name.strip() for h in request.hops
    }
    _, is_branched, _ = classify_chain_topology(
        request.project_name,
        [(h.site_from_name, h.site_to_name) for h in request.hops],
    )
    sites_lbl = (
        f"1 Estación Base (AP) + {len(request.hops)} Suscriptores (CPEs)"
        if is_pmp
        else f"{len(unique_site_names)} emplazamientos únicos"
    )
    links_lbl = (
        f"{len(request.hops)} enlaces radiales activos"
        if is_pmp
        else (f"{len(request.hops)} vanos PTP (red ramificada)" if is_branched else f"{len(request.hops)} vanos consecutivos")
    )
    dist_lbl = f"Cobertura Total Sumada ({len(request.hops)} Enlaces)" if is_pmp else "Distancia Acumulada de la Red"

    story.append(build_kv_table(f"Métricas de Rendimiento Global ({topo_type_label})", [
        (dist_lbl, f"{total_dist_km:.3f} km"),
        ("Enlaces Totales Analizados", links_lbl),
        ("Infraestructura de Emplazamientos", sites_lbl),
        ("Organización Responsable", request.organization),
        ("Contacto de Ingeniería", f"{request.phone} | {request.email}"),
    ]))

    if getattr(request, "include_geographic_map", True):
        map_buf = io.BytesIO(render_chain_map_png(hops=request.hops, is_pmp=is_pmp, width=2200, height=1180))
        buffers.append(map_buf)
        map_title = "Mapa Geográfico del Sector PMP (Estación Base, Suscriptores y Trazados)" if is_pmp else "Mapa Geográfico de la Red Multi-Salto (Nodos y Trazado de Enlaces)"
        story.extend([Spacer(1, 0.14 * inch), build_visual_card(map_title, RLImage(map_buf, width=7.25 * inch, height=3.89 * inch), styles["Normal"])])

    story.append(PageBreak())
    return buffers


def append_chain_hops_story(
    story: List[Any],
    request: ChainInstallationReportRequest,
    resolved_hops_points: List[List[ProfilePoint]],
    session: Any,
    section_heading: ParagraphStyle,
    is_pmp: bool,
) -> List[io.BytesIO]:
    """Genera las páginas de perfil y parámetros técnicos para cada salto de la cadena."""
    buffers: List[io.BytesIO] = []
    for idx_h, h in enumerate(request.hops):
        hop_pts = resolved_hops_points[idx_h]
        hop_header = f"Enlace {idx_h + 1} (AP ➔ CPE): {h.site_from_name} ➔ {h.site_to_name}" if is_pmp else f"Salto {h.hop_index + 1}: {h.site_from_name} ➔ {h.site_to_name}"
        c_buf = io.BytesIO(render_profile_chart_png(
            puntos=hop_pts, site_a_name=h.site_from_name, site_b_name=h.site_to_name,
            height_a_m=h.height_a_m, height_b_m=h.height_b_m, factor_k=h.factor_k, width=2200, height=1620,
        ))
        buffers.append(c_buf)
        story.extend([Paragraph(f"<b>{hop_header}</b>", section_heading), Spacer(1, 0.05 * inch), RLImage(c_buf, width=7.25 * inch, height=5.34 * inch), Spacer(1, 0.08 * inch)])

        if getattr(request, "include_fresnel_focus_chart", False):
            f_buf = io.BytesIO(render_profile_chart_png(
                puntos=hop_pts, site_a_name=h.site_from_name, site_b_name=h.site_to_name,
                height_a_m=h.height_a_m, height_b_m=h.height_b_m, factor_k=h.factor_k, width=2200, height=1150, focus_fresnel=True,
            ))
            buffers.append(f_buf)
            story.extend([RLImage(f_buf, width=7.25 * inch, height=3.79 * inch), Spacer(1, 0.08 * inch)])

        hop_d_km = haversine_distance(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
        if hop_d_km <= 0.001 and hop_pts and len(hop_pts) > 1:
            hop_d_km = float(hop_pts[-1].distancia_km)
        az_ab, az_ba = calculate_bearing(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
        elev_a = float(hop_pts[0].elevacion_terreno_m) if hop_pts else 0.0
        elev_b = float(hop_pts[-1].elevacion_terreno_m) if hop_pts else 0.0
        _, tilt_ab_str = calculate_antenna_tilt_deg(elev_a, h.height_a_m, elev_b, h.height_b_m, hop_d_km, h.factor_k)
        _, tilt_ba_str = calculate_antenna_tilt_deg(elev_b, h.height_b_m, elev_a, h.height_a_m, hop_d_km, h.factor_k)

        ant_a = session.get(Antenna, h.antenna_a_id) if (session and h.antenna_a_id) else None
        ant_b = session.get(Antenna, h.antenna_b_id) if (session and h.antenna_b_id) else None
        radio_h = session.get(Radio, h.radio_a_id) if (session and h.radio_a_id) else None
        gain_a = resolve_antenna_gain_dbi(ant_a, h.frecuencia_ghz, fallback_gain_dbi=30.0)
        gain_b = resolve_antenna_gain_dbi(ant_b, h.frecuencia_ghz, fallback_gain_dbi=gain_a) if (ant_b and not h.symmetric) else gain_a

        hop_budget = evaluate_rf_budget(
            request=RFBudgetRequest(
                distancia_km=max(0.1, hop_d_km), frecuencia_ghz=h.frecuencia_ghz, ancho_canal_mhz=h.ancho_canal_mhz,
                potencia_tx_dbm=h.potencia_tx_dbm, ganancia_antena_a_dbi=gain_a, ganancia_antena_b_dbi=gain_b,
                perdidas_adicionales_db=h.perdidas_adicionales_db, altitud_a_m=elev_a + float(h.height_a_m),
                altitud_b_m=elev_b + float(h.height_b_m), sensibilidad_rx_dbm=default_rx_sensitivity_for_bw(h.ancho_canal_mhz),
                margen_disponibilidad_min_db=h.margen_disponibilidad_min_db, factor_k=h.factor_k, radio_id=h.radio_a_id,
            ),
            db_radio=radio_h,
        )
        hop_kv = [
            ("Distancia del Vano", f"{hop_d_km:.3f} km"),
            ("Azimut AP ➔ CPE" if is_pmp else "Azimut A ➔ B", f"{az_ab:.1f}°"),
            ("Azimut CPE ➔ AP" if is_pmp else "Azimut B ➔ A", f"{az_ba:.1f}°"),
            ("Ángulo de Inclinación AP ➔ CPE (Tilt)" if is_pmp else "Ángulo de Inclinación A ➔ B (Tilt)", tilt_ab_str),
            ("Ángulo de Inclinación CPE ➔ AP (Tilt)" if is_pmp else "Ángulo de Inclinación B ➔ A (Tilt)", tilt_ba_str),
            ("Nivel RX Estimado", f"{hop_budget.nivel_rx_dbm:.1f} dBm (± {h.perdidas_adicionales_db:.1f} dB extras)"),
            ("Fade Margin (Muy Favorable / Poco Favorable)", f"+{h.perdidas_adicionales_db:.1f} dB: {hop_budget.fade_margin_favorable_db:.1f} dB / -{h.perdidas_adicionales_db:.1f} dB: {hop_budget.fade_margin_desfavorable_db:.1f} dB (Disp. ITU-R: {hop_budget.disponibilidad_estimada_pct:.4f}%)"),
            ("Frecuencia / Canal", f"{h.frecuencia_ghz:.2f} GHz / {h.ancho_canal_mhz} MHz"),
            ("Relación Señal a Ruido (SNR)", f"{(hop_budget.nivel_rx_dbm - hop_budget.ruido_piso_dbm):.2f} dB"),
            ("Potencia TX / Pérdidas Extra", f"{h.potencia_tx_dbm:.1f} dBm / {h.perdidas_adicionales_db:.1f} dB"),
            ("Estación Base AP (A)" if is_pmp else "Sitio Origen (A)", f"{h.site_from_name} ({format_dms(h.lat_a, True)}, {format_dms(h.lon_a, False)}) - Torre: {h.height_a_m:.1f}m"),
            ("Suscriptor CPE (B)" if is_pmp else "Sitio Destino (B)", f"{h.site_to_name} ({format_dms(h.lat_b, True)}, {format_dms(h.lon_b, False)}) - Torre: {h.height_b_m:.1f}m"),
        ]
        param_title = f"Parámetros Técnicos - {h.site_to_name}" if is_pmp else f"Parámetros Técnicos - Salto {h.hop_index + 1}"
        story.extend([build_kv_table(param_title, hop_kv), PageBreak()])

    return buffers
