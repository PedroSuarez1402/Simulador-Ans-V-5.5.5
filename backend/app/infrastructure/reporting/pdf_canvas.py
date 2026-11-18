"""Orquestador de generación de documentos PDF (ReportLab) para enlaces PTP y cadenas Multi-Salto."""

from datetime import datetime
import io
import math
from typing import Any, Dict, List, Optional

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer

from app.api.v1.schemas.profile import ProfilePoint
from app.api.v1.schemas.report import (
    BOMItemSchema,
    ChainInstallationReportRequest,
    InstallationReportRequest,
)
from app.domain.constants import DEFAULT_RECEIVER_NOISE_FIGURE_DB
from app.domain.rf_math import (
    calculate_bearing,
    calculate_thermal_noise_floor,
    free_space_path_loss,
    haversine_distance,
    resolve_antenna_gain_dbi,
)
from app.infrastructure.database.models.antenna import Antenna
from app.infrastructure.database.models.radio import Radio
from app.infrastructure.reporting.bom_builder import (
    _build_bom_table,
    generate_chain_bom,
    generate_default_bom,
)
from app.infrastructure.reporting.chart_renderer import _ensure_hop_profile_points
from app.infrastructure.reporting.pdf_chain_sections import (
    append_chain_hops_story,
    append_chain_summary_story,
)
from app.infrastructure.reporting.pdf_helpers import (
    build_kv_table as _build_kv_table,
    build_visual_card as _build_visual_card,
    calculate_antenna_tilt_deg,
    draw_standard_page_decorations,
    estimate_antenna_beamwidth_deg,
    estimate_magnetic_declination_west,
    format_decimal_cardinal,
    format_dms,
    get_ans_logo_path as _get_ans_logo_path,
)
from app.infrastructure.reporting.pdf_ptp_sections import (
    append_ptp_cover_story,
    append_ptp_installation_story,
    append_ptp_visuals_story,
    build_ptp_mcs_table,
)

__all__ = [
    "_build_kv_table",
    "_build_visual_card",
    "_get_ans_logo_path",
    "calculate_antenna_tilt_deg",
    "estimate_antenna_beamwidth_deg",
    "estimate_magnetic_declination_west",
    "format_decimal_cardinal",
    "format_dms",
    "generate_chain_installation_report_pdf",
    "generate_installation_report_pdf",
]


def _close_buffers(buffers: List[io.BytesIO]) -> None:
    for buf in buffers:
        try:
            buf.close()
        except Exception:
            pass


def generate_installation_report_pdf(
    request: InstallationReportRequest,
    radio_a: Optional[Radio],
    radio_b: Optional[Radio],
    antenna_a: Optional[Antenna],
    antenna_b: Optional[Antenna],
    budget_data: Dict[str, Any],
) -> bytes:
    """Genera el documento PDF completo del Reporte Ejecutivo de Instalación y BOM (PTP)."""
    buffer = io.BytesIO()
    report_date = request.report_date or datetime.now().strftime("%d/%m/%Y")
    link_name = f"{request.site_a_name} a {request.site_b_name}"

    dist_km = haversine_distance(request.lat_a, request.lon_a, request.lat_b, request.lon_b)
    if dist_km <= 0.001 and request.puntos and len(request.puntos) > 1:
        dist_km = float(request.puntos[-1].distancia_km)

    az_ab, az_ba = calculate_bearing(request.lat_a, request.lon_a, request.lat_b, request.lon_b)
    decl_a = estimate_magnetic_declination_west(request.lat_a, request.lon_a)
    decl_b = estimate_magnetic_declination_west(request.lat_b, request.lon_b)
    mag_ab, mag_ba = round((az_ab + decl_a) % 360.0, 2), round((az_ba + decl_b) % 360.0, 2)

    elev_a_amsl = float(request.puntos[0].elevacion_terreno_m) if request.puntos else 0.0
    elev_b_amsl = float(request.puntos[-1].elevacion_terreno_m) if request.puntos else 0.0
    _, tilt_ab_str = calculate_antenna_tilt_deg(elev_a_amsl, request.height_a_m, elev_b_amsl, request.height_b_m, dist_km, request.factor_k)
    _, tilt_ba_str = calculate_antenna_tilt_deg(elev_b_amsl, request.height_b_m, elev_a_amsl, request.height_a_m, dist_km, request.factor_k)

    min_clearance_m, obstructed_pts = 0.0, 0
    if request.puntos:
        clearances = [float(p.margen_despeje_m if p.margen_despeje_m is not None else (p.cota_los_m - p.elevacion_terreno_m)) for p in request.puntos]
        min_clearance_m = round(min(clearances), 1)
        obstructed_pts = sum(1 for p in request.puntos if isinstance(p.status, str) and ("Obstru" in p.status or p.status == "OBSTRUCTED"))

    radio_a_model = f"{radio_a.fabricante} {radio_a.modelo}" if radio_a else "Radio PTP 5 GHz Conectorizado"
    radio_b_model = radio_a_model if (request.symmetric or not radio_b) else f"{radio_b.fabricante} {radio_b.modelo}"
    gain_a = resolve_antenna_gain_dbi(antenna_a, request.frecuencia_ghz, fallback_gain_dbi=28.0)
    gain_b = resolve_antenna_gain_dbi(antenna_b, request.frecuencia_ghz, fallback_gain_dbi=gain_a) if (not request.symmetric and antenna_b) else gain_a
    ant_a_name = f"{antenna_a.fabricante} {antenna_a.modelo} ({gain_a:.1f} dBi)" if antenna_a else f"Antena Parabólica Dual-Pol ({gain_a:.1f} dBi)"
    ant_b_name = ant_a_name if (request.symmetric or not antenna_b) else f"{antenna_b.fabricante} {antenna_b.modelo} ({gain_b:.1f} dBi)"

    fspl_db = float(budget_data.get("fspl_db", free_space_path_loss(dist_km, request.frecuencia_ghz)))
    rx_dbm = float(budget_data.get("nivel_rx_dbm", -49.36))
    rx_target_dbm = float(budget_data.get("nivel_rx_target_dbm", math.floor(rx_dbm)))
    fade_margin_db = float(budget_data.get("fade_margin_db", 30.0))
    fade_margin_favorable_db = float(budget_data.get("fade_margin_favorable_db", fade_margin_db))
    fade_margin_desfavorable_db = float(budget_data.get("fade_margin_desfavorable_db", fade_margin_db))
    req_margin_db = float(budget_data.get("margen_requerido_99_99_db", 27.28))
    avail_pct = float(budget_data.get("disponibilidad_estimada_pct", 99.9950))
    downtime_min = float(budget_data.get("tiempo_fuera_servicio_min_anual", 26.28))
    cumple_99_99 = bool(budget_data.get("cumple_99_99", fade_margin_db >= req_margin_db))
    mcs_mode = str(budget_data.get("modo_mcs_alcanzable", "1024-QAM 5/6"))
    modulacion_str = str(budget_data.get("modulacion_alcanzable", "1024-QAM"))
    cap_neta_mbps = float(budget_data.get("capacidad_util_mbps", 238.0))
    dir_mbps = round(cap_neta_mbps / 2.0, 2)
    noise_figure_db = float(budget_data.get("figura_ruido_db", DEFAULT_RECEIVER_NOISE_FIGURE_DB))
    noise_floor_dbm = float(budget_data.get("ruido_piso_dbm", calculate_thermal_noise_floor(request.ancho_canal_mhz, noise_figure_db)))
    snr_db = round(rx_dbm - noise_floor_dbm, 2)

    bom_list: List[BOMItemSchema] = request.bom_items if request.bom_items is not None else generate_default_bom(
        radio_a=radio_a, radio_b=radio_b, antenna_a=antenna_a, antenna_b=antenna_b,
        symmetric=request.symmetric, height_a_m=request.height_a_m, height_b_m=request.height_b_m,
    )

    pdf_title = f"Reporte ANSLINKS - {request.project_name.strip() or link_name}"
    logo_path = _get_ans_logo_path()
    doc = SimpleDocTemplate(buffer, pagesize=letter, leftMargin=0.6 * inch, rightMargin=0.6 * inch, topMargin=0.78 * inch, bottomMargin=0.65 * inch, title=pdf_title, author=request.organization or request.engineer_name, subject=f"Reporte Ejecutivo de Instalación RF - {link_name}", creator="ANSLINKS - ANSCOMUNICACIONES S.A.S")
    styles = getSampleStyleSheet()
    note_style = ParagraphStyle("NoteText", parent=styles["Normal"], fontName="Helvetica", fontSize=8.2, leading=11, textColor=colors.HexColor("#1f2937"))
    story: List[Any] = []

    f_min_mhz, f_max_mhz = int(round((request.frecuencia_ghz - 0.075) * 1000)), int(round((request.frecuencia_ghz + 0.075) * 1000))
    status_99_99 = "VIABLE / 99.99% CUMPLIDO" if cumple_99_99 else "DEGRADADO (< 99.99%)"
    profile_str = "Línea de Vista (LOS Despejado)" if obstructed_pts == 0 else f"Obstruido ({obstructed_pts} pts)"

    append_ptp_cover_story(story, request, styles, logo_path, report_date, link_name, [
        ("Nombre del Enlace", link_name), ("Tipo de Perfil", profile_str), ("Tipo de Equipo", radio_a_model),
        ("Despeje Zona de Fresnel", f"{min_clearance_m:.1f} metros"), ("Distancia del Enlace", f"{dist_km:.3f} kilómetros"),
        ("Pérdida en Espacio Libre (FSPL)", f"{fspl_db:.2f} dB"), ("Pérdidas Adicionales / Exceso", f"{request.perdidas_adicionales_db:.2f} dB"),
        ("Capacidad IP Agregada Esperada", f"Agregado {cap_neta_mbps:.2f} Mbps ({dir_mbps:.2f} Mbps/sentido) en {mcs_mode}"),
        ("Banda de Frecuencia RF", f"{request.frecuencia_ghz:.2f} GHz ({f_min_mhz} a {f_max_mhz} MHz)"),
        ("Ancho de Canal RF", f"{request.ancho_canal_mhz} MHz"),
        ("Relación Señal a Ruido (SNR)", f"{snr_db:.2f} dB (RX {rx_dbm:.2f} dBm − Ruido de Piso {noise_floor_dbm:.2f} dBm, NF {noise_figure_db:.1f} dB)"),
        ("Disponibilidad Anual (ITU-R P.530-17)", f"{avail_pct:.4f}% — {status_99_99} (Fade Margin Muy Favorable +{request.perdidas_adicionales_db:.1f} dB: {fade_margin_favorable_db:.2f} dB / Poco Favorable -{request.perdidas_adicionales_db:.1f} dB: {fade_margin_desfavorable_db:.2f} dB | Req 99.99%: {req_margin_db:.2f} dB)"),
    ])

    buffers_to_close = append_ptp_visuals_story(story, request, styles, dist_km, az_ab)
    append_ptp_installation_story(story, request, styles, bom_list, {
        "link_name": link_name, "dist_km": dist_km, "snr_db": snr_db, "mcs_mode": mcs_mode,
        "modulacion_str": modulacion_str, "elev_a_amsl": elev_a_amsl, "elev_b_amsl": elev_b_amsl,
        "radio_a_model": radio_a_model, "radio_b_model": radio_b_model, "ant_a_name": ant_a_name, "ant_b_name": ant_b_name,
        "bw_a_deg": estimate_antenna_beamwidth_deg(antenna_a, gain_a, request.frecuencia_ghz),
        "bw_b_deg": estimate_antenna_beamwidth_deg(antenna_b if not request.symmetric else antenna_a, gain_b, request.frecuencia_ghz),
        "gain_a": gain_a, "gain_b": gain_b, "tilt_ab_str": tilt_ab_str, "tilt_ba_str": tilt_ba_str,
        "az_ab": az_ab, "az_ba": az_ba, "mag_ab": mag_ab, "mag_ba": mag_ba, "decl_a": decl_a, "decl_b": decl_b,
        "rx_dbm": rx_dbm, "rx_target_dbm": rx_target_dbm, "link_loss_db": round(fspl_db + request.perdidas_adicionales_db, 2),
        "eirp_a_dbm": float(budget_data.get("eirp_a_dbm", request.potencia_tx_dbm + gain_a)),
    })

    perf_rows = [
        ("Tamaño de Trama", "1518 Bytes"),
        ("Throughput IP Promedio Predicho (Por Sentido / Agregado)", f"{dir_mbps:.2f} Mbps ({cap_neta_mbps:.2f} Mbps Agregado)"),
        ("Throughput IP Requerido", f"{request.capacidad_requerida_mbps:.2f} Mbps"),
        ("Fade Margin (Muy Favorable / Poco Favorable vs Req 99.99%)", f"+{request.perdidas_adicionales_db:.1f} dB: {fade_margin_favorable_db:.2f} dB / -{request.perdidas_adicionales_db:.1f} dB: {fade_margin_desfavorable_db:.2f} dB (Req: {req_margin_db:.2f} dB)"),
        ("Disponibilidad Mínima de Throughput IP Predicha", f"{avail_pct:.4f}% (indisponible {int(round(downtime_min * 60.0))} seg/año ≈ {downtime_min:.2f} min/año)"),
    ]
    story.extend([
        Spacer(1, 0.12 * inch), _build_kv_table(f"Rendimiento — {request.site_a_name} *", perf_rows), PageBreak(),
        _build_kv_table(f"Rendimiento — {request.site_b_name} *", perf_rows), Spacer(1, 0.10 * inch),
        Paragraph(f"* Disponibilidad por multitrayecto calculada mediante ITU-R P.530-17: P<sub>0</sub> = K<sub>geo</sub> · d<sup>3</sup> · f · 10<sup>-A/10</sup> (Umbral estricto ≥ 99.99% requiere Fade Margin ≥ {req_margin_db:.1f} dB).", note_style),
        Spacer(1, 0.14 * inch),
        build_ptp_mcs_table(request, styles, budget_data, gain_a, gain_b),
        Spacer(1, 0.22 * inch),
        Paragraph(f"<b>Certificación de Ingeniería — {request.organization}:</b> Este reporte ha sido generado mediante el motor de simulación física ANSLINKS (SRTM 30m DEM, ETH Zurich 10m Canopy, Google Research Open Buildings 2.5D y modelo de multitrayecto ITU-R P.530-17). Verifique siempre las alturas de estructuras y línea de vista en sitio antes de la instalación definitiva.", note_style),
    ])

    def _decorate(canvas: Any, _doc: Any) -> None:
        draw_standard_page_decorations(
            canvas, canvas.getPageNumber(), pdf_title, request.organization or request.engineer_name,
            f"Reporte Ejecutivo de Instalación RF - {link_name}", request.organization,
            f"Proyecto {request.project_name[:58]}", f"{report_date} | ANSLINKS v5.5.5",
            logo_path, margin_in=0.6, skip_header_on_first=True,
        )

    try:
        doc.build(story, onFirstPage=_decorate, onLaterPages=_decorate)
        return buffer.getvalue()
    finally:
        buffer.close()
        _close_buffers(buffers_to_close)


def generate_chain_installation_report_pdf(request: ChainInstallationReportRequest, session: Any) -> bytes:
    """Genera el Reporte Ejecutivo de Instalación en PDF para una cadena multi-salto o PMP."""
    buffer = io.BytesIO()
    pdf_title = f"Reporte ANSLINKS - {request.project_name.strip() or 'Red Multisalto ANSCOMUNICACIONES'}"
    logo_path = _get_ans_logo_path()
    doc = SimpleDocTemplate(buffer, pagesize=letter, leftMargin=0.55 * inch, rightMargin=0.55 * inch, topMargin=0.80 * inch, bottomMargin=0.65 * inch, title=pdf_title, author=request.organization or request.engineer_name, subject=f"Reporte Multisalto ({len(request.hops)} Saltos) - {request.organization}", creator="ANSLINKS - ANSCOMUNICACIONES S.A.S")
    styles = getSampleStyleSheet()
    section_heading = ParagraphStyle("ChainHeading", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=11, leading=14, textColor=colors.HexColor("#0f274a"), spaceBefore=8, spaceAfter=4)

    story: List[Any] = []
    report_date = request.report_date or datetime.now().strftime("%d-%b-%Y")
    resolved_hops: List[List[ProfilePoint]] = [_ensure_hop_profile_points(h) for h in request.hops]
    is_pmp = (any(h.site_from_name == request.hops[0].site_from_name for h in request.hops[1:]) if len(request.hops) > 1 else False) or any(k in request.project_name.lower() for k in ("pmp", "sector", "multipunto"))
    topo_label = "PUNTO A MULTIPUNTO (PMP RADIAL)" if is_pmp else "MULTI-SALTO (PTP CONSECUTIVO)"

    buffers_to_close = append_chain_summary_story(story, request, resolved_hops, styles, section_heading, is_pmp, topo_label, report_date)
    buffers_to_close.extend(append_chain_hops_story(story, request, resolved_hops, session, section_heading, is_pmp))

    bom_items = request.bom_items if request.bom_items is not None else generate_chain_bom(request.hops, session=session)
    bom_title = "Lista Consolidada de Materiales (BOM) - Sector PMP Completo" if is_pmp else "Lista Consolidada de Materiales (BOM) - Cadena Completa"
    story.extend([Paragraph(f"<b>{bom_title}</b>", section_heading), Spacer(1, 0.05 * inch), _build_bom_table(bom_items)])

    def _decorate(canvas: Any, current_doc: Any) -> None:
        draw_standard_page_decorations(
            canvas, current_doc.page, pdf_title, request.organization or request.engineer_name,
            f"Reporte {topo_label} ({len(request.hops)} Enlaces) - {request.organization}",
            request.organization, f"Proyecto: {request.project_name[:52]}",
            f"Fecha: {report_date} | ANSLINKS v5.5.5 {topo_label}", logo_path, margin_in=0.55, skip_header_on_first=False,
        )

    try:
        doc.build(story, onFirstPage=_decorate, onLaterPages=_decorate)
        return buffer.getvalue()
    finally:
        buffer.close()
        _close_buffers(buffers_to_close)
