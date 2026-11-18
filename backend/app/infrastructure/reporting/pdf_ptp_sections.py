"""Construcción de secciones del reporte PDF Punto a Punto (PTP)."""

import io
import math
from typing import Any, Dict, List, Optional, Tuple

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import Image as RLImage, PageBreak, Paragraph, Spacer, Table, TableStyle

from app.api.v1.schemas.report import BOMItemSchema, InstallationReportRequest
from app.infrastructure.reporting.bom_builder import _build_bom_table
from app.infrastructure.reporting.chart_renderer import render_profile_chart_png
from app.infrastructure.reporting.map_renderer import render_ptp_map_png
from app.infrastructure.reporting.pdf_helpers import (
    build_kv_table,
    build_visual_card,
    format_decimal_cardinal,
    format_dms,
)


def append_ptp_cover_story(
    story: List[Any],
    request: InstallationReportRequest,
    styles: Any,
    logo_path: Optional[str],
    report_date: str,
    link_name: str,
    summary_rows: List[Tuple[str, str]],
) -> None:
    """Agrega la portada institucional y el resumen ejecutivo del enlace PTP."""
    title_style = ParagraphStyle("CoverTitle", parent=styles["Normal"], fontName="Helvetica", fontSize=20, leading=25, alignment=TA_CENTER, textColor=colors.HexColor("#111827"), spaceAfter=10)
    subtitle_style = ParagraphStyle("CoverSub", parent=styles["Normal"], fontName="Helvetica", fontSize=15, leading=20, alignment=TA_CENTER, textColor=colors.HexColor("#1f2937"), spaceAfter=8)
    date_style = ParagraphStyle("CoverDate", parent=styles["Normal"], fontName="Helvetica", fontSize=14, leading=18, alignment=TA_CENTER, textColor=colors.HexColor("#111827"), spaceAfter=18)
    note_style = ParagraphStyle("NoteText", parent=styles["Normal"], fontName="Helvetica", fontSize=8.2, leading=11, textColor=colors.HexColor("#1f2937"))

    banner_text = Paragraph(
        f"<font color='#ffffff' size='15'><b>{request.organization}</b></font><br/><font color='#93c5fd' size='8.5'>ANSLINKS</font>",
        styles["Normal"],
    )
    if logo_path:
        banner_tbl = Table([[RLImage(logo_path, width=0.68 * inch, height=0.36 * inch), banner_text]], colWidths=[0.85 * inch, 6.05 * inch], rowHeights=[0.62 * inch])
        banner_tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#163a70")), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("ALIGN", (0, 0), (0, 0), "CENTER"), ("ALIGN", (1, 0), (1, 0), "LEFT"), ("LEFTPADDING", (0, 0), (0, 0), 10), ("RIGHTPADDING", (0, 0), (0, 0), 4), ("LEFTPADDING", (1, 0), (1, 0), 6)]))
    else:
        banner_tbl = Table([[banner_text]], colWidths=[6.9 * inch], rowHeights=[0.62 * inch])
        banner_tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#163a70")), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LEFTPADDING", (0, 0), (-1, -1), 16)]))

    story.extend([
        banner_tbl, Spacer(1, 0.32 * inch),
        Paragraph(f"Proyecto {request.project_name}", title_style),
        Paragraph(f"Enlace {link_name}", subtitle_style),
        Paragraph("Reporte Ejecutivo de Instalación ANSLINKS", subtitle_style),
        Spacer(1, 0.08 * inch),
        Paragraph(report_date, date_style),
    ])

    info_r = ParagraphStyle("InfoR", parent=note_style, alignment=TA_RIGHT, fontName="Helvetica-Bold")
    info_l = ParagraphStyle("InfoL", parent=note_style, alignment=TA_LEFT)
    contact_tbl = Table(
        [
            ["", Paragraph(f"<b>{request.engineer_name}</b>", info_l)],
            [Paragraph("Organización:", info_r), Paragraph(request.organization, info_l)],
            [Paragraph("Cliente / Proyecto:", info_r), Paragraph(request.client_name, info_l)],
            [Paragraph("Teléfono:", info_r), Paragraph(request.phone, info_l)],
            [Paragraph("Correo:", info_r), Paragraph(request.email, info_l)],
        ],
        colWidths=[2.6 * inch, 4.3 * inch],
    )
    contact_tbl.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 2), ("BOTTOMPADDING", (0, 0), (-1, -1), 2), ("RIGHTPADDING", (0, 0), (0, -1), 10)]))
    story.extend([contact_tbl, Spacer(1, 0.30 * inch)])

    if logo_path:
        mid_logo = Table([[RLImage(logo_path, width=0.72 * inch, height=0.38 * inch), Paragraph(f"<font color='#163a70' size='14'><b>{request.organization}</b></font>", ParagraphStyle("MidLogo", parent=styles["Normal"], alignment=TA_LEFT, leading=16))]], colWidths=[0.85 * inch, 3.2 * inch])
        mid_logo.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("ALIGN", (0, 0), (0, 0), "RIGHT"), ("ALIGN", (1, 0), (1, 0), "LEFT"), ("RIGHTPADDING", (0, 0), (0, 0), 8)]))
    else:
        mid_logo = Table([[Paragraph(f"<font color='#163a70' size='14'><b>🌐 {request.organization}</b></font>", ParagraphStyle("MidLogo", parent=styles["Normal"], alignment=TA_CENTER))]], colWidths=[6.9 * inch])

    story.extend([mid_logo, Spacer(1, 0.22 * inch), build_kv_table("Resumen del Enlace", summary_rows), PageBreak()])


def append_ptp_visuals_story(
    story: List[Any],
    request: InstallationReportRequest,
    styles: Any,
    dist_km: float,
    az_ab: float,
) -> List[io.BytesIO]:
    """Genera e inserta el perfil topográfico, zoom Fresnel opcional y mapa geográfico PTP."""
    buffers: List[io.BytesIO] = []
    chart_buf = io.BytesIO(render_profile_chart_png(
        puntos=request.puntos, site_a_name=request.site_a_name, site_b_name=request.site_b_name,
        height_a_m=request.height_a_m, height_b_m=request.height_b_m, factor_k=request.factor_k, width=2200, height=1300,
    ))
    buffers.append(chart_buf)
    story.append(build_visual_card("Perfil Topográfico del Enlace", RLImage(chart_buf, width=7.25 * inch, height=4.28 * inch), styles["Normal"]))

    if getattr(request, "include_fresnel_focus_chart", False):
        fresnel_buf = io.BytesIO(render_profile_chart_png(
            puntos=request.puntos, site_a_name=request.site_a_name, site_b_name=request.site_b_name,
            height_a_m=request.height_a_m, height_b_m=request.height_b_m, factor_k=request.factor_k, width=2200, height=1150, focus_fresnel=True,
        ))
        buffers.append(fresnel_buf)
        story.extend([Spacer(1, 0.12 * inch), build_visual_card("Detalle de Zona de Fresnel (Enfoque Corredor LOS)", RLImage(fresnel_buf, width=7.25 * inch, height=3.79 * inch), styles["Normal"])])

    if getattr(request, "include_geographic_map", True):
        map_buf = io.BytesIO(render_ptp_map_png(
            site_a_name=request.site_a_name, lat_a=request.lat_a, lon_a=request.lon_a,
            site_b_name=request.site_b_name, lat_b=request.lat_b, lon_b=request.lon_b,
            dist_km=dist_km, az_ab=az_ab, width=2200, height=1140,
        ))
        buffers.append(map_buf)
        story.extend([Spacer(1, 0.14 * inch), build_visual_card("Mapa Geográfico del Enlace (Ubicación de Nodos y Trazado)", RLImage(map_buf, width=7.25 * inch, height=3.76 * inch), styles["Normal"])])

    story.append(Spacer(1, 0.16 * inch))
    return buffers


def append_ptp_installation_story(
    story: List[Any],
    request: InstallationReportRequest,
    styles: Any,
    bom_list: List[BOMItemSchema],
    ctx: Dict[str, Any],
) -> None:
    """Agrega configuración, BOM, notas de instalación física, comisionamiento y alineación."""
    note_style = ParagraphStyle("NoteText", parent=styles["Normal"], fontName="Helvetica", fontSize=8.2, leading=11, textColor=colors.HexColor("#1f2937"))
    bold_note = ParagraphStyle("BoldNoteText", parent=note_style, fontName="Helvetica-Bold", fontSize=8.8, spaceAfter=4)

    story.append(build_kv_table("Configuración del Enlace", [
        ("Modo PTP", "PTP (Punto a Punto)"),
        ("Ancho de Banda", f"{request.ancho_canal_mhz} MHz"),
        ("Relación Señal a Ruido (SNR)", f"{ctx['snr_db']:.2f} dB"),
        ("Relación DL/UL", "50/50"),
        ("Período de Trama", "5 ms"),
        ("Modo de Modulación Máximo", f"{ctx['mcs_mode']} ({ctx['modulacion_str']} Dual)"),
        ("Maestro (Sitio A)", request.site_a_name),
        ("Esclavo (Sitio B)", request.site_b_name),
    ]))
    story.extend([Spacer(1, 0.16 * inch), _build_bom_table(bom_list), Spacer(1, 0.16 * inch)])

    story.append(build_kv_table(f"Notas de Instalación Física — {request.site_a_name}", [
        ("Nombre del Enlace", ctx["link_name"]),
        ("Latitud", f"{format_dms(request.lat_a, True)} ({request.lat_a:.6f}°)"),
        ("Longitud", f"{format_dms(request.lon_a, False)} ({request.lon_a:.6f}°)"),
        ("Elevación del Sitio", f"{ctx['elev_a_amsl']:.0f} metros SNMM"),
        ("Tipo de Equipo", ctx["radio_a_model"]),
        ("Variante de Plataforma", "Conectorizado"),
        ("Tipo de Antena", ctx["ant_a_name"]),
    ]))
    story.append(PageBreak())

    story.append(build_kv_table(f"Notas de Instalación Física — {request.site_a_name} (continuación)", [
        ("Apertura de Haz (Beamwidth)", f"{ctx['bw_a_deg']:.1f}°"),
        ("Ganancia de Antena", f"{ctx['gain_a']:.2f} dBi"),
        ("Altura de Antena (Sobre Torre)", f"{request.height_a_m:.1f} m"),
        ("Ángulo de Inclinación (Tilt)", ctx["tilt_ab_str"]),
        (f"Azimut hacia {request.site_b_name}", f"{ctx['az_ab']:.2f}° Norte Verdadero<br/>{ctx['mag_ab']:.2f}° Norte Magnético"),
        ("Declinación Magnética", f"{ctx['decl_a']:.2f}° O ±0.31° variación de 0.18° O por año"),
        ("Pérdida por Cable / Conectores", f"{request.perdidas_adicionales_db / 2.0:.1f} dB"),
    ]))
    story.append(Spacer(1, 0.18 * inch))

    story.append(build_kv_table(f"Notas de Instalación Física — {request.site_b_name}", [
        ("Nombre del Enlace", ctx["link_name"]),
        ("Latitud", f"{format_dms(request.lat_b, True)} ({request.lat_b:.6f}°)"),
        ("Longitud", f"{format_dms(request.lon_b, False)} ({request.lon_b:.6f}°)"),
        ("Elevación del Sitio", f"{ctx['elev_b_amsl']:.0f} metros SNMM"),
        ("Tipo de Equipo", ctx["radio_b_model"]),
        ("Variante de Plataforma", "Conectorizado"),
        ("Tipo de Antena", ctx["ant_b_name"]),
        ("Apertura de Haz (Beamwidth)", f"{ctx['bw_b_deg']:.1f}°"),
        ("Ganancia de Antena", f"{ctx['gain_b']:.2f} dBi"),
        ("Altura de Antena (Sobre Torre)", f"{request.height_b_m:.1f} m"),
        ("Ángulo de Inclinación (Tilt)", ctx["tilt_ba_str"]),
        (f"Azimut hacia {request.site_a_name}", f"{ctx['az_ba']:.2f}° Norte Verdadero<br/>{ctx['mag_ba']:.2f}° Norte Magnético"),
        ("Declinación Magnética", f"{ctx['decl_b']:.2f}° O ±0.31° variación de 0.18° O por año"),
        ("Pérdida por Cable / Conectores", f"{request.perdidas_adicionales_db / 2.0:.1f} dB"),
    ]))
    story.append(Spacer(1, 0.18 * inch))

    story.append(build_kv_table(f"Notas de Comisionamiento de Radio — {request.site_a_name}", [
        ("Modo de Radio", "Punto de Acceso / Maestro"),
        ("Modo de Driver", "TDD PTP"),
        ("País", "Colombia / Otro"),
        ("Alcance Máximo", f"{max(1, int(math.ceil(ctx['dist_km'] + 1.0)))} kilómetros"),
        ("Unidad de Distancia", "kilómetros"),
        ("Nombre del Enlace", request.site_a_name),
        ("Ganancia de Antena", f"{ctx['gain_a']:.1f} dBi"),
        ("Nivel RX Objetivo del Esclavo", f"{ctx['rx_target_dbm']:.0f} dBm"),
        ("Relación Downlink/Uplink", "50/50"),
        ("Intervalo de Guarda", "Corto"),
        ("Ancho de Canal", f"{request.ancho_canal_mhz} MHz"),
        ("Potencia de Transmisión", f"{request.potencia_tx_dbm:.1f} dBm"),
        ("Período de Trama", "5 ms"),
        ("Tasa Máxima Downlink", f"{ctx['mcs_mode']} ({ctx['modulacion_str']} Dual)"),
        ("Latitud del Dispositivo (grados)", format_decimal_cardinal(request.lat_a, True)),
        ("Longitud del Dispositivo (grados)", format_decimal_cardinal(request.lon_a, False)),
    ]))
    story.append(PageBreak())

    story.append(build_kv_table(f"Notas de Comisionamiento de Radio — {request.site_a_name} (continuación)", [
        ("Altura del Dispositivo (metros)", f"{ctx['elev_a_amsl'] + request.height_a_m:.1f} m SNMM"),
        ("Potencia RX Predicha", f"{ctx['rx_target_dbm']:.0f} dBm ± 5 dB al alinear ({ctx['rx_dbm']:.2f} dBm)"),
        ("Pérdida de Enlace Predicha", f"{ctx['link_loss_db']:.2f} dB ± 5.00 dB"),
    ]))
    story.append(Spacer(1, 0.16 * inch))

    story.append(build_kv_table(f"Notas de Comisionamiento de Radio — {request.site_b_name}", [
        ("Modo de Radio", "Esclavo / Estación Remota"),
        ("Modo de Driver", "TDD"),
        ("Potencia TX Máxima", "Manual / Automático"),
        ("Ganancia de Antena", f"{ctx['gain_b']:.1f} dBi"),
        ("Potencia de Transmisión", f"{request.potencia_tx_dbm:.1f} dBm"),
        ("Tasa Máxima Uplink", f"{ctx['mcs_mode']} ({ctx['modulacion_str']} Dual)"),
        ("Nombre del Dispositivo", request.site_b_name),
        ("Latitud del Dispositivo (grados)", format_decimal_cardinal(request.lat_b, True)),
        ("Longitud del Dispositivo (grados)", format_decimal_cardinal(request.lon_b, False)),
        ("Altura del Dispositivo (metros)", f"{ctx['elev_b_amsl'] + request.height_b_m:.1f} m SNMM"),
        ("Potencia RX Predicha", f"{ctx['rx_target_dbm']:.0f} dBm ± 5 dB al alinear ({ctx['rx_dbm']:.2f} dBm)"),
        ("Pérdida de Enlace Predicha", f"{ctx['link_loss_db']:.2f} dB ± 5.00 dB"),
    ]))
    story.append(Spacer(1, 0.16 * inch))

    story.append(build_kv_table("Condiciones Regulatorias", [
        ("País", "Colombia (ANE) / Otro"),
        ("Banda", f"{request.frecuencia_ghz:.1f} GHz"),
        ("EIRP Máximo", f"{ctx['eirp_a_dbm']:.1f} dBm"),
        ("Potencia de Salida", f"{request.potencia_tx_dbm:.1f} dBm"),
    ]))
    story.extend([Spacer(1, 0.16 * inch), Paragraph("<b>Instrucciones de Instalación (Protocolo de Alineación en Campo)</b>", bold_note), Paragraph("Verifique los siguientes pasos durante el montaje en torre:", note_style), Spacer(1, 4)])

    for inst in (
        f"1. Verifique con GPS en campo que se encuentra en las coordenadas exactas del sitio ({format_dms(request.lat_a, True)}, {format_dms(request.lon_a, False)} en {request.site_a_name}).",
        f"2. Verifique cuidadosamente el azimut hacia el otro extremo del enlace ({ctx['az_ab']:.2f}° Norte Verdadero / {ctx['mag_ab']:.2f}° Norte Magnético desde A hacia B, e inclinación mecánica {ctx['tilt_ab_str']}).",
        f"3. Al alinear las antenas, barra lentamente en azimut y elevación para encontrar el centro del lóbulo principal (Main Beam). Verifique que el nivel de potencia recibida alcance {ctx['rx_dbm']:.1f} dBm (± 5 dB) para descartar alineación sobre un lóbulo secundario (Side Lobe).",
        f"4. Una hora después de fijar los herrajes, compruebe que la pérdida media del enlace coincida con el valor predicho ({ctx['link_loss_db']:.2f} dB ± 5.00 dB) y que la potencia recibida no supere -30 dBm.",
    ):
        story.extend([Paragraph(inst, note_style), Spacer(1, 3)])


def build_ptp_mcs_table(
    request: InstallationReportRequest,
    styles: Any,
    budget_data: Dict[str, Any],
    gain_a: float,
    gain_b: float,
) -> Table:
    """Construye la tabla comparativa de modos MCS/QAM por sentido y disponibilidad."""
    th_c = ParagraphStyle("MCSTH", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=7.8, leading=9.5, alignment=TA_CENTER, textColor=colors.HexColor("#111827"))
    td_c = ParagraphStyle("MCSTD", parent=styles["Normal"], fontName="Helvetica", fontSize=7.8, leading=9.5, alignment=TA_CENTER, textColor=colors.HexColor("#111827"))

    mcs_rows: List[List[Any]] = [
        [Paragraph("Modo<br/>(MCS / QAM)", th_c), Paragraph("Throughput IP<br/>Agregado Máx.<br/>(Mbps)", th_c), Paragraph("Throughput IP<br/>Máx. por Sentido<br/>(Mbps)", th_c), Paragraph(f"<b>{request.site_a_name}</b>", th_c), "", "", Paragraph(f"<b>{request.site_b_name}</b>", th_c), "", ""],
        ["", "", "", Paragraph("Fade<br/>Margin<br/>(dB)", th_c), Paragraph("Disponibilidad<br/>Throughput IP<br/>(%) *", th_c), Paragraph("Tiempo RX<br/>en Modo (%)", th_c), Paragraph("Fade<br/>Margin<br/>(dB)", th_c), Paragraph("Disponibilidad<br/>Throughput IP<br/>(%) *", th_c), Paragraph("Tiempo RX<br/>en Modo (%)", th_c)],
    ]

    prev_avail = 0.0
    for m_item in reversed(budget_data.get("tabla_mcs") or []):
        get_v = (lambda k, d=0.0: m_item.get(k, d)) if isinstance(m_item, dict) else (lambda k, d=0.0: getattr(m_item, k, d))
        mcs_tag = str(get_v("mcs_label", "")).strip()
        modo_raw = str(get_v("modo", "MCS"))
        modo_lbl = f"{mcs_tag} ({modo_raw})" if mcs_tag and mcs_tag not in modo_raw else modo_raw
        cap_agg = float(get_v("capacidad_neta_mbps", 0.0))
        fm_val = float(get_v("fade_margin_db", 0.0))
        disp_val = float(get_v("disponibilidad_pct", 0.0))
        alcanzable = bool(get_v("alcanzable", fm_val >= 0))

        if not alcanzable:
            rx_time, disp_show = 0.0, 0.0
        else:
            rx_time = disp_val if prev_avail == 0.0 else max(0.0, round(disp_val - prev_avail, 4))
            prev_avail = max(prev_avail, disp_val)
            disp_show = disp_val

        mcs_rows.append([
            Paragraph(f"<b>{modo_lbl} Dual</b>", td_c), Paragraph(f"{cap_agg:.2f}", td_c), Paragraph(f"{round(cap_agg / 2.0, 2):.2f}", td_c),
            Paragraph(f"{fm_val:.2f}", td_c), Paragraph(f"{disp_show:.4f}", td_c), Paragraph(f"{rx_time:.4f}", td_c),
            Paragraph(f"{round(fm_val + (gain_b - gain_a), 2):.2f}", td_c), Paragraph(f"{disp_show:.4f}", td_c), Paragraph(f"{rx_time:.4f}", td_c),
        ])

    tbl = Table(mcs_rows, colWidths=[1.15 * inch, 0.82 * inch, 0.85 * inch, 0.64 * inch, 0.74 * inch, 0.66 * inch, 0.64 * inch, 0.74 * inch, 0.66 * inch], repeatRows=2)
    tbl.setStyle(TableStyle([
        ("SPAN", (0, 0), (0, 1)), ("SPAN", (1, 0), (1, 1)), ("SPAN", (2, 0), (2, 1)), ("SPAN", (3, 0), (5, 0)), ("SPAN", (6, 0), (8, 0)),
        ("BACKGROUND", (0, 0), (-1, 1), colors.HexColor("#e5e7eb")),
        ("LINEABOVE", (0, 0), (-1, 0), 1.2, colors.HexColor("#111827")),
        ("LINEBELOW", (3, 0), (5, 0), 0.7, colors.HexColor("#111827")),
        ("LINEBELOW", (6, 0), (8, 0), 0.7, colors.HexColor("#111827")),
        ("LINEBELOW", (0, 1), (-1, 1), 1.0, colors.HexColor("#111827")),
        ("LINEBELOW", (0, 2), (-1, -2), 0.4, colors.HexColor("#9ca3af")),
        ("LINEBELOW", (0, -1), (-1, -1), 1.2, colors.HexColor("#111827")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 3.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3),
    ]))
    return tbl
