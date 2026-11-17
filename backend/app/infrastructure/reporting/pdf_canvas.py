"""Módulo de infraestructura para construcción de documentos PDF (ReportLab) y utilidades de formato de reporte."""

import io
import math
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    Image as RLImage,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.api.v1.schemas.profile import ProfilePoint
from app.api.v1.schemas.report import (
    BOMItemSchema,
    ChainInstallationReportRequest,
    InstallationReportRequest,
)
from app.api.v1.schemas.rf import RFBudgetRequest
from app.domain.constants import (
    DEFAULT_K_FACTOR,
    DEFAULT_RECEIVER_NOISE_FIGURE_DB,
    EARTH_RADIUS_KM,
)
from app.domain.rf_math import (
    calculate_bearing,
    calculate_thermal_noise_floor,
    default_rx_sensitivity_for_bw,
    evaluate_rf_budget,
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
from app.infrastructure.reporting.chart_renderer import (
    _ensure_hop_profile_points,
    render_profile_chart_png,
)
from app.infrastructure.reporting.map_renderer import (
    render_chain_map_png,
    render_ptp_map_png,
)


def _get_ans_logo_path() -> Optional[str]:
    """Localiza el archivo de imagen del logo corporativo ANS en backend o frontend."""
    this_file = Path(__file__).resolve()
    app_dir = this_file.parents[2]  # backend/app
    repo_root = this_file.parents[4]  # workspace root
    candidates = [
        app_dir / "assets" / "ans-logo.png",
        repo_root / "frontend" / "public" / "ans-logo.png",
        repo_root / "frontend" / "src" / "assets" / "ans-logo.png",
    ]
    for candidate in candidates:
        if candidate.is_file():
            return str(candidate)
    return None


def format_dms(deg: float, is_lat: bool = True) -> str:
    """Convierte grados decimales al formato DMS de LINKPlanner (ej. 03:44:51.68N, 071:51:54.40W)."""
    if is_lat:
        hemi = "N" if deg >= 0 else "S"
        width = 2
    else:
        hemi = "E" if deg >= 0 else "W"
        width = 3

    abs_val = abs(float(deg))
    d = int(abs_val)
    rem_m = (abs_val - d) * 60.0
    m = int(rem_m)
    s = (rem_m - m) * 60.0
    if s >= 59.995:
        s = 0.0
        m += 1
    if m >= 60:
        m = 0
        d += 1
    return f"{d:0{width}d}:{m:02d}:{s:05.2f}{hemi}"


def format_decimal_cardinal(deg: float, is_lat: bool = True) -> str:
    """Convierte grados decimales al formato decimal con sufijo cardinal (ej. 03.74769N, 071.86511W)."""
    if is_lat:
        hemi = "N" if deg >= 0 else "S"
        return f"{abs(float(deg)):08.5f}{hemi}"
    else:
        hemi = "E" if deg >= 0 else "W"
        return f"{abs(float(deg)):09.5f}{hemi}"


def estimate_magnetic_declination_west(lat: float, lon: float) -> float:
    """Estima la declinación magnética Oeste (° W) para Colombia y Latinoamérica (modelo WMM simplificado)."""
    base_decl = 8.2 + 0.28 * (lon + 74.0) - 0.12 * (lat - 4.5)
    return round(max(4.0, min(14.0, base_decl)), 2)


def calculate_antenna_tilt_deg(
    elev_from_m: float,
    height_from_m: float,
    elev_to_m: float,
    height_to_m: float,
    distance_km: float,
    k_factor: float = DEFAULT_K_FACTOR,
) -> Tuple[float, str]:
    """Calcula el ángulo de elevación mecánica de antena (tilt) en grados teniendo en cuenta la curvatura terrestre.

    Retorna (tilt_deg, texto_formateado) donde positivo es 'uptilt' y negativo es 'downtilt'.
    """
    d_km = max(0.05, float(distance_km))
    d_m = d_km * 1000.0
    alt_from = float(elev_from_m) + float(height_from_m)
    alt_to = float(elev_to_m) + float(height_to_m)
    delta_h = alt_to - alt_from

    r_eff_m = EARTH_RADIUS_KM * max(0.5, float(k_factor)) * 1000.0
    angle_rad = math.atan2(delta_h - (d_m ** 2) / (2.0 * r_eff_m), d_m)
    tilt_deg = round(math.degrees(angle_rad), 2)

    if abs(tilt_deg) < 0.05:
        return 0.0, "0.0° (horizontal)"
    elif tilt_deg > 0:
        return tilt_deg, f"{tilt_deg:.1f}° (inclinación arriba)"
    else:
        return tilt_deg, f"{tilt_deg:.1f}° (inclinación abajo)"


def estimate_antenna_beamwidth_deg(
    antenna: Optional[Antenna],
    gain_dbi: float,
    freq_ghz: float,
) -> float:
    """Obtiene o estima la apertura de haz (-3 dB Beamwidth) en grados de la antena."""
    if antenna and antenna.beamwidth_deg and antenna.beamwidth_deg > 0:
        return round(float(antenna.beamwidth_deg), 1)
    if antenna and antenna.diametro_m and antenna.diametro_m > 0:
        bw = 21.0 / (max(0.5, freq_ghz) * float(antenna.diametro_m))
        return round(max(1.0, min(90.0, bw)), 1)
    bw_est = 10.0 ** ((44.4 - max(10.0, min(42.0, gain_dbi))) / 20.0)
    return round(max(1.5, min(60.0, bw_est)), 1)


def _build_kv_table(
    title: str,
    rows: List[Tuple[str, str]],
    col_widths: Tuple[float, float] = (2.85 * inch, 4.40 * inch),
) -> Table:
    """Construye una tabla de dos columnas (Clave / Valor) con estilo Clean Corporate ANSLINKS."""
    styles = getSampleStyleSheet()
    header_style = ParagraphStyle(
        "LPTableHeader",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=9.5,
        leading=12,
        alignment=TA_CENTER,
        textColor=colors.HexColor("#ffffff"),
    )
    key_style = ParagraphStyle(
        "LPKey",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8.5,
        leading=11,
        textColor=colors.HexColor("#1e293b"),
    )
    val_style = ParagraphStyle(
        "LPVal",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8.5,
        leading=11,
        textColor=colors.HexColor("#0f172a"),
    )

    data: List[List[Any]] = [[Paragraph(title, header_style), ""]]
    for k, v in rows:
        data.append([Paragraph(str(k), key_style), Paragraph(str(v), val_style)])

    tbl = Table(data, colWidths=list(col_widths), repeatRows=1)
    tbl.setStyle(
        TableStyle(
            [
                ("SPAN", (0, 0), (1, 0)),
                ("BACKGROUND", (0, 0), (1, 0), colors.HexColor("#163a70")),
                ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#ffffff")),
                ("LINEBELOW", (0, 0), (1, 0), 0.8, colors.HexColor("#163a70")),
                ("LINEBELOW", (0, 1), (1, -1), 0.25, colors.HexColor("#e2e8f0")),
                ("TOPPADDING", (0, 0), (-1, 0), 5.5),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 5.5),
                ("TOPPADDING", (0, 1), (-1, -1), 4.5),
                ("BOTTOMPADDING", (0, 1), (-1, -1), 4.5),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ]
        )
    )
    return tbl


def _build_visual_card(
    title_text: str,
    rl_img: RLImage,
    base_style: ParagraphStyle,
    width_in: float = 7.25,
) -> Table:
    """Construye una tarjeta enmarcada con cabecera azul institucional para gráficas o mapas."""
    card = Table(
        [
            [
                Paragraph(
                    f"<b>{title_text}</b>",
                    ParagraphStyle(
                        "VisualCardHead",
                        parent=base_style,
                        fontName="Helvetica-Bold",
                        fontSize=9.5,
                        alignment=TA_CENTER,
                        textColor=colors.HexColor("#ffffff"),
                    ),
                )
            ],
            [rl_img],
        ],
        colWidths=[width_in * inch],
    )
    card.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, 0), colors.HexColor("#163a70")),
                ("LINEBELOW", (0, 0), (0, 0), 0.8, colors.HexColor("#163a70")),
                ("LINEBELOW", (0, 1), (0, 1), 0.25, colors.HexColor("#e2e8f0")),
                ("ALIGN", (0, 1), (0, 1), "CENTER"),
                ("TOPPADDING", (0, 0), (0, 0), 5.5),
                ("BOTTOMPADDING", (0, 0), (0, 0), 5.5),
                ("TOPPADDING", (0, 1), (0, 1), 6),
                ("BOTTOMPADDING", (0, 1), (0, 1), 6),
            ]
        )
    )
    return card


def generate_installation_report_pdf(
    request: InstallationReportRequest,
    radio_a: Optional[Radio],
    radio_b: Optional[Radio],
    antenna_a: Optional[Antenna],
    antenna_b: Optional[Antenna],
    budget_data: Dict[str, Any],
) -> bytes:
    """Genera el documento PDF completo del Reporte Ejecutivo de Instalación y BOM (estilo LINKPlanner)."""
    buffer = io.BytesIO()

    report_date = request.report_date or datetime.now().strftime("%d/%m/%Y")
    link_name = f"{request.site_a_name} a {request.site_b_name}"

    dist_km = haversine_distance(request.lat_a, request.lon_a, request.lat_b, request.lon_b)
    if dist_km <= 0.001 and request.puntos and len(request.puntos) > 1:
        dist_km = float(request.puntos[-1].distancia_km)

    az_ab, az_ba = calculate_bearing(request.lat_a, request.lon_a, request.lat_b, request.lon_b)
    decl_a = estimate_magnetic_declination_west(request.lat_a, request.lon_a)
    decl_b = estimate_magnetic_declination_west(request.lat_b, request.lon_b)
    mag_ab = round((az_ab + decl_a) % 360.0, 2)
    mag_ba = round((az_ba + decl_b) % 360.0, 2)

    elev_a_amsl = float(request.puntos[0].elevacion_terreno_m) if request.puntos else 0.0
    elev_b_amsl = float(request.puntos[-1].elevacion_terreno_m) if request.puntos else 0.0

    _, tilt_ab_str = calculate_antenna_tilt_deg(
        elev_a_amsl, request.height_a_m, elev_b_amsl, request.height_b_m, dist_km, request.factor_k
    )
    _, tilt_ba_str = calculate_antenna_tilt_deg(
        elev_b_amsl, request.height_b_m, elev_a_amsl, request.height_a_m, dist_km, request.factor_k
    )

    min_clearance_m = 0.0
    obstructed_pts = 0
    if request.puntos:
        clearances = [
            float(p.margen_despeje_m if p.margen_despeje_m is not None else (p.cota_los_m - p.elevacion_terreno_m))
            for p in request.puntos
        ]
        min_clearance_m = round(min(clearances), 1)
        obstructed_pts = sum(
            1 for p in request.puntos if isinstance(p.status, str) and ("Obstru" in p.status or p.status == "OBSTRUCTED")
        )

    profile_type_str = "Línea de Vista (LOS Despejado)" if obstructed_pts == 0 else f"Obstruido ({obstructed_pts} pts)"

    radio_a_model = f"{radio_a.fabricante} {radio_a.modelo}" if radio_a else "Radio PTP 5 GHz Conectorizado"
    radio_b_model = (
        radio_a_model
        if (request.symmetric or not radio_b)
        else f"{radio_b.fabricante} {radio_b.modelo}"
    )

    gain_a = resolve_antenna_gain_dbi(antenna_a, request.frecuencia_ghz, fallback_gain_dbi=28.0)
    gain_b = (
        resolve_antenna_gain_dbi(antenna_b, request.frecuencia_ghz, fallback_gain_dbi=gain_a)
        if (not request.symmetric and antenna_b)
        else gain_a
    )
    ant_a_name = (
        f"{antenna_a.fabricante} {antenna_a.modelo} ({gain_a:.1f} dBi)"
        if antenna_a
        else f"Antena Parabólica Dual-Pol ({gain_a:.1f} dBi)"
    )
    ant_b_name = (
        ant_a_name
        if (request.symmetric or not antenna_b)
        else f"{antenna_b.fabricante} {antenna_b.modelo} ({gain_b:.1f} dBi)"
    )

    bw_a_deg = estimate_antenna_beamwidth_deg(antenna_a, gain_a, request.frecuencia_ghz)
    bw_b_deg = estimate_antenna_beamwidth_deg(
        antenna_b if not request.symmetric else antenna_a, gain_b, request.frecuencia_ghz
    )

    fspl_db = float(budget_data.get("fspl_db", free_space_path_loss(dist_km, request.frecuencia_ghz)))
    rx_dbm = float(budget_data.get("nivel_rx_dbm", -49.36))
    rx_target_dbm = float(budget_data.get("nivel_rx_target_dbm", math.floor(rx_dbm)))
    fade_margin_db = float(budget_data.get("fade_margin_db", 30.0))
    fade_margin_favorable_db = float(budget_data.get("fade_margin_favorable_db", fade_margin_db))
    fade_margin_desfavorable_db = float(budget_data.get("fade_margin_desfavorable_db", fade_margin_db))
    req_margin_db = float(budget_data.get("margen_requerido_99_99_db", 27.28))
    avail_pct = float(budget_data.get("disponibilidad_estimada_pct", 99.9950))
    downtime_min = float(budget_data.get("tiempo_fuera_servicio_min_anual", 26.28))
    downtime_sec = int(round(downtime_min * 60.0))
    cumple_99_99 = bool(budget_data.get("cumple_99_99", fade_margin_db >= req_margin_db))
    status_99_99_str = "VIABLE / 99.99% CUMPLIDO" if cumple_99_99 else "DEGRADADO (< 99.99%)"
    mcs_mode = str(budget_data.get("modo_mcs_alcanzable", "1024-QAM 5/6"))
    modulacion_str = str(budget_data.get("modulacion_alcanzable", "1024-QAM"))
    cap_neta_mbps = float(budget_data.get("capacidad_util_mbps", 238.0))
    dir_mbps = round(cap_neta_mbps / 2.0, 2)
    eirp_a_dbm = float(budget_data.get("eirp_a_dbm", request.potencia_tx_dbm + gain_a))
    link_loss_db = round(fspl_db + request.perdidas_adicionales_db, 2)
    noise_figure_db = float(budget_data.get("figura_ruido_db", DEFAULT_RECEIVER_NOISE_FIGURE_DB))
    noise_floor_dbm = float(
        budget_data.get(
            "ruido_piso_dbm",
            calculate_thermal_noise_floor(request.ancho_canal_mhz, noise_figure_db),
        )
    )
    snr_db = round(rx_dbm - noise_floor_dbm, 2)

    if request.bom_items is not None:
        bom_list: List[BOMItemSchema] = request.bom_items
    else:
        bom_list: List[BOMItemSchema] = generate_default_bom(
            radio_a=radio_a,
            radio_b=radio_b,
            antenna_a=antenna_a,
            antenna_b=antenna_b,
            symmetric=request.symmetric,
            height_a_m=request.height_a_m,
            height_b_m=request.height_b_m,
        )

    pdf_title = f"Reporte ANSLINKS - {request.project_name.strip() or link_name}"
    logo_path = _get_ans_logo_path()

    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        leftMargin=0.6 * inch,
        rightMargin=0.6 * inch,
        topMargin=0.78 * inch,
        bottomMargin=0.65 * inch,
        title=pdf_title,
        author=request.organization or request.engineer_name,
        subject=f"Reporte Ejecutivo de Instalación RF - {link_name}",
        creator="ANSLINKS - ANSCOMUNICACIONES S.A.S",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "CoverTitle",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=20,
        leading=25,
        alignment=TA_CENTER,
        textColor=colors.HexColor("#111827"),
        spaceAfter=10,
    )
    subtitle_style = ParagraphStyle(
        "CoverSub",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=15,
        leading=20,
        alignment=TA_CENTER,
        textColor=colors.HexColor("#1f2937"),
        spaceAfter=8,
    )
    date_style = ParagraphStyle(
        "CoverDate",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=14,
        leading=18,
        alignment=TA_CENTER,
        textColor=colors.HexColor("#111827"),
        spaceAfter=18,
    )
    note_style = ParagraphStyle(
        "NoteText",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8.2,
        leading=11,
        textColor=colors.HexColor("#1f2937"),
    )
    bold_note_style = ParagraphStyle(
        "BoldNoteText",
        parent=note_style,
        fontName="Helvetica-Bold",
        fontSize=8.8,
        spaceAfter=4,
    )

    story: List[Any] = []

    if logo_path:
        banner_logo = RLImage(logo_path, width=0.68 * inch, height=0.36 * inch)
        banner_tbl = Table(
            [
                [
                    banner_logo,
                    Paragraph(
                        f"<font color='#ffffff' size='15'><b>{request.organization}</b></font><br/>"
                        "<font color='#93c5fd' size='8.5'>ANSLINKS</font>",
                        styles["Normal"],
                    ),
                ]
            ],
            colWidths=[0.85 * inch, 6.05 * inch],
            rowHeights=[0.62 * inch],
        )
        banner_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#163a70")),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("ALIGN", (0, 0), (0, 0), "CENTER"),
                    ("ALIGN", (1, 0), (1, 0), "LEFT"),
                    ("LEFTPADDING", (0, 0), (0, 0), 10),
                    ("RIGHTPADDING", (0, 0), (0, 0), 4),
                    ("LEFTPADDING", (1, 0), (1, 0), 6),
                ]
            )
        )
    else:
        banner_tbl = Table(
            [
                [
                    Paragraph(
                        f"<font color='#ffffff' size='15'><b>{request.organization}</b></font><br/>"
                        "<font color='#93c5fd' size='8.5'>ANSLINKS</font>",
                        styles["Normal"],
                    )
                ]
            ],
            colWidths=[6.9 * inch],
            rowHeights=[0.62 * inch],
        )
        banner_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#163a70")),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 16),
                ]
            )
        )
    story.append(banner_tbl)
    story.append(Spacer(1, 0.32 * inch))

    story.append(Paragraph(f"Proyecto {request.project_name}", title_style))
    story.append(Paragraph(f"Enlace {link_name}", subtitle_style))
    story.append(Paragraph("Reporte Ejecutivo de Instalación ANSLINKS", subtitle_style))
    story.append(Spacer(1, 0.08 * inch))
    story.append(Paragraph(report_date, date_style))

    info_style_r = ParagraphStyle("InfoR", parent=note_style, alignment=TA_RIGHT, fontName="Helvetica-Bold")
    info_style_l = ParagraphStyle("InfoL", parent=note_style, alignment=TA_LEFT)
    contact_rows = [
        ["", Paragraph(f"<b>{request.engineer_name}</b>", info_style_l)],
        [Paragraph("Organización:", info_style_r), Paragraph(request.organization, info_style_l)],
        [Paragraph("Cliente / Proyecto:", info_style_r), Paragraph(request.client_name, info_style_l)],
        [Paragraph("Teléfono:", info_style_r), Paragraph(request.phone, info_style_l)],
        [Paragraph("Correo:", info_style_r), Paragraph(request.email, info_style_l)],
    ]
    contact_tbl = Table(contact_rows, colWidths=[2.6 * inch, 4.3 * inch])
    contact_tbl.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 2),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
                ("RIGHTPADDING", (0, 0), (0, -1), 10),
            ]
        )
    )
    story.append(contact_tbl)
    story.append(Spacer(1, 0.30 * inch))

    if logo_path:
        cover_logo_img = RLImage(logo_path, width=0.72 * inch, height=0.38 * inch)
        mid_logo = Table(
            [
                [
                    cover_logo_img,
                    Paragraph(
                        f"<font color='#163a70' size='14'><b>{request.organization}</b></font>",
                        ParagraphStyle("MidLogo", parent=styles["Normal"], alignment=TA_LEFT, leading=16),
                    ),
                ]
            ],
            colWidths=[0.85 * inch, 3.2 * inch],
        )
        mid_logo.setStyle(
            TableStyle(
                [
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("ALIGN", (0, 0), (0, 0), "RIGHT"),
                    ("ALIGN", (1, 0), (1, 0), "LEFT"),
                    ("RIGHTPADDING", (0, 0), (0, 0), 8),
                ]
            )
        )
    else:
        mid_logo = Table(
            [
                [
                    Paragraph(
                        f"<font color='#163a70' size='14'><b>🌐 {request.organization}</b></font>",
                        ParagraphStyle("MidLogo", parent=styles["Normal"], alignment=TA_CENTER),
                    )
                ]
            ],
            colWidths=[6.9 * inch],
        )
    story.append(mid_logo)
    story.append(Spacer(1, 0.22 * inch))

    f_min_mhz = int(round((request.frecuencia_ghz - 0.075) * 1000))
    f_max_mhz = int(round((request.frecuencia_ghz + 0.075) * 1000))
    summary_rows = [
        ("Nombre del Enlace", link_name),
        ("Tipo de Perfil", profile_type_str),
        ("Tipo de Equipo", radio_a_model),
        ("Despeje Zona de Fresnel", f"{min_clearance_m:.1f} metros"),
        ("Distancia del Enlace", f"{dist_km:.3f} kilómetros"),
        ("Pérdida en Espacio Libre (FSPL)", f"{fspl_db:.2f} dB"),
        ("Pérdidas Adicionales / Exceso", f"{request.perdidas_adicionales_db:.2f} dB"),
        (
            "Capacidad IP Agregada Esperada",
            f"Agregado {cap_neta_mbps:.2f} Mbps ({dir_mbps:.2f} Mbps/sentido) en {mcs_mode}",
        ),
        ("Banda de Frecuencia RF", f"{request.frecuencia_ghz:.2f} GHz ({f_min_mhz} a {f_max_mhz} MHz)"),
        ("Ancho de Canal RF", f"{request.ancho_canal_mhz} MHz"),
        (
            "Relación Señal a Ruido (SNR)",
            f"{snr_db:.2f} dB (RX {rx_dbm:.2f} dBm − Ruido de Piso {noise_floor_dbm:.2f} dBm, NF {noise_figure_db:.1f} dB)",
        ),
        (
            "Disponibilidad Anual (ITU-R P.530-17)",
            f"{avail_pct:.4f}% — {status_99_99_str} "
            f"(Fade Margin Muy Favorable +{request.perdidas_adicionales_db:.1f} dB: {fade_margin_favorable_db:.2f} dB / "
            f"Poco Favorable -{request.perdidas_adicionales_db:.1f} dB: {fade_margin_desfavorable_db:.2f} dB | "
            f"Req 99.99%: {req_margin_db:.2f} dB)",
        ),
    ]
    story.append(_build_kv_table("Resumen del Enlace", summary_rows))
    story.append(PageBreak())

    png_bytes = render_profile_chart_png(
        puntos=request.puntos,
        site_a_name=request.site_a_name,
        site_b_name=request.site_b_name,
        height_a_m=request.height_a_m,
        height_b_m=request.height_b_m,
        factor_k=request.factor_k,
        width=2200,
        height=1300,
    )
    chart_buf = io.BytesIO(png_bytes)
    rl_img = RLImage(chart_buf, width=7.25 * inch, height=4.28 * inch)
    story.append(_build_visual_card("Perfil Topográfico del Enlace", rl_img, styles["Normal"]))

    fresnel_chart_buf = None
    if getattr(request, "include_fresnel_focus_chart", False):
        story.append(Spacer(1, 0.12 * inch))

        fresnel_png_bytes = render_profile_chart_png(
            puntos=request.puntos,
            site_a_name=request.site_a_name,
            site_b_name=request.site_b_name,
            height_a_m=request.height_a_m,
            height_b_m=request.height_b_m,
            factor_k=request.factor_k,
            width=2200,
            height=1150,
            focus_fresnel=True,
        )
        fresnel_chart_buf = io.BytesIO(fresnel_png_bytes)
        rl_fresnel_img = RLImage(fresnel_chart_buf, width=7.25 * inch, height=3.79 * inch)
        story.append(
            _build_visual_card(
                "Detalle de Zona de Fresnel (Enfoque Corredor LOS)",
                rl_fresnel_img,
                styles["Normal"],
            )
        )

    map_buf = None
    if getattr(request, "include_geographic_map", True):
        story.append(Spacer(1, 0.14 * inch))
        map_png_bytes = render_ptp_map_png(
            site_a_name=request.site_a_name,
            lat_a=request.lat_a,
            lon_a=request.lon_a,
            site_b_name=request.site_b_name,
            lat_b=request.lat_b,
            lon_b=request.lon_b,
            dist_km=dist_km,
            az_ab=az_ab,
            width=2200,
            height=1140,
        )
        map_buf = io.BytesIO(map_png_bytes)
        rl_map_img = RLImage(map_buf, width=7.25 * inch, height=3.76 * inch)
        story.append(
            _build_visual_card(
                "Mapa Geográfico del Enlace (Ubicación de Nodos y Trazado)",
                rl_map_img,
                styles["Normal"],
            )
        )

    story.append(Spacer(1, 0.16 * inch))

    link_cfg_rows = [
        ("Modo PTP", "PTP (Punto a Punto)"),
        ("Ancho de Banda", f"{request.ancho_canal_mhz} MHz"),
        ("Relación Señal a Ruido (SNR)", f"{snr_db:.2f} dB"),
        ("Relación DL/UL", "50/50"),
        ("Período de Trama", "5 ms"),
        ("Modo de Modulación Máximo", f"{mcs_mode} ({modulacion_str} Dual)"),
        ("Maestro (Sitio A)", request.site_a_name),
        ("Esclavo (Sitio B)", request.site_b_name),
    ]
    story.append(_build_kv_table("Configuración del Enlace", link_cfg_rows))
    story.append(Spacer(1, 0.16 * inch))

    story.append(_build_bom_table(bom_list))
    story.append(Spacer(1, 0.16 * inch))

    phys_a_part1 = [
        ("Nombre del Enlace", link_name),
        ("Latitud", f"{format_dms(request.lat_a, True)} ({request.lat_a:.6f}°)"),
        ("Longitud", f"{format_dms(request.lon_a, False)} ({request.lon_a:.6f}°)"),
        ("Elevación del Sitio", f"{elev_a_amsl:.0f} metros SNMM"),
        ("Tipo de Equipo", radio_a_model),
        ("Variante de Plataforma", "Conectorizado"),
        ("Tipo de Antena", ant_a_name),
    ]
    story.append(_build_kv_table(f"Notas de Instalación Física — {request.site_a_name}", phys_a_part1))
    story.append(PageBreak())

    phys_a_part2 = [
        ("Apertura de Haz (Beamwidth)", f"{bw_a_deg:.1f}°"),
        ("Ganancia de Antena", f"{gain_a:.2f} dBi"),
        ("Altura de Antena (Sobre Torre)", f"{request.height_a_m:.1f} m"),
        ("Ángulo de Inclinación (Tilt)", tilt_ab_str),
        (
            f"Azimut hacia {request.site_b_name}",
            f"{az_ab:.2f}° Norte Verdadero<br/>{mag_ab:.2f}° Norte Magnético",
        ),
        ("Declinación Magnética", f"{decl_a:.2f}° O ±0.31° variación de 0.18° O por año"),
        ("Pérdida por Cable / Conectores", f"{request.perdidas_adicionales_db / 2.0:.1f} dB"),
    ]
    story.append(_build_kv_table(f"Notas de Instalación Física — {request.site_a_name} (continuación)", phys_a_part2))
    story.append(Spacer(1, 0.18 * inch))

    phys_b_rows = [
        ("Nombre del Enlace", link_name),
        ("Latitud", f"{format_dms(request.lat_b, True)} ({request.lat_b:.6f}°)"),
        ("Longitud", f"{format_dms(request.lon_b, False)} ({request.lon_b:.6f}°)"),
        ("Elevación del Sitio", f"{elev_b_amsl:.0f} metros SNMM"),
        ("Tipo de Equipo", radio_b_model),
        ("Variante de Plataforma", "Conectorizado"),
        ("Tipo de Antena", ant_b_name),
        ("Apertura de Haz (Beamwidth)", f"{bw_b_deg:.1f}°"),
        ("Ganancia de Antena", f"{gain_b:.2f} dBi"),
        ("Altura de Antena (Sobre Torre)", f"{request.height_b_m:.1f} m"),
        ("Ángulo de Inclinación (Tilt)", tilt_ba_str),
        (
            f"Azimut hacia {request.site_a_name}",
            f"{az_ba:.2f}° Norte Verdadero<br/>{mag_ba:.2f}° Norte Magnético",
        ),
        ("Declinación Magnética", f"{decl_b:.2f}° O ±0.31° variación de 0.18° O por año"),
        ("Pérdida por Cable / Conectores", f"{request.perdidas_adicionales_db / 2.0:.1f} dB"),
    ]
    story.append(_build_kv_table(f"Notas de Instalación Física — {request.site_b_name}", phys_b_rows))
    story.append(Spacer(1, 0.18 * inch))

    comm_a_rows = [
        ("Modo de Radio", "Punto de Acceso / Maestro"),
        ("Modo de Driver", "TDD PTP"),
        ("País", "Colombia / Otro"),
        ("Alcance Máximo", f"{max(1, int(math.ceil(dist_km + 1.0)))} kilómetros"),
        ("Unidad de Distancia", "kilómetros"),
        ("Nombre del Enlace", request.site_a_name),
        ("Ganancia de Antena", f"{gain_a:.1f} dBi"),
        ("Nivel RX Objetivo del Esclavo", f"{rx_target_dbm:.0f} dBm"),
        ("Relación Downlink/Uplink", "50/50"),
        ("Intervalo de Guarda", "Corto"),
        ("Ancho de Canal", f"{request.ancho_canal_mhz} MHz"),
        ("Potencia de Transmisión", f"{request.potencia_tx_dbm:.1f} dBm"),
        ("Período de Trama", "5 ms"),
        ("Tasa Máxima Downlink", f"{mcs_mode} ({modulacion_str} Dual)"),
        ("Latitud del Dispositivo (grados)", format_decimal_cardinal(request.lat_a, True)),
        ("Longitud del Dispositivo (grados)", format_decimal_cardinal(request.lon_a, False)),
    ]
    story.append(_build_kv_table(f"Notas de Comisionamiento de Radio — {request.site_a_name}", comm_a_rows))
    story.append(PageBreak())

    comm_a_cont = [
        ("Altura del Dispositivo (metros)", f"{elev_a_amsl + request.height_a_m:.1f} m SNMM"),
        ("Potencia RX Predicha", f"{rx_target_dbm:.0f} dBm ± 5 dB al alinear ({rx_dbm:.2f} dBm)"),
        ("Pérdida de Enlace Predicha", f"{link_loss_db:.2f} dB ± 5.00 dB"),
    ]
    story.append(_build_kv_table(f"Notas de Comisionamiento de Radio — {request.site_a_name} (continuación)", comm_a_cont))
    story.append(Spacer(1, 0.16 * inch))

    comm_b_rows = [
        ("Modo de Radio", "Esclavo / Estación Remota"),
        ("Modo de Driver", "TDD"),
        ("Potencia TX Máxima", "Manual / Automático"),
        ("Ganancia de Antena", f"{gain_b:.1f} dBi"),
        ("Potencia de Transmisión", f"{request.potencia_tx_dbm:.1f} dBm"),
        ("Tasa Máxima Uplink", f"{mcs_mode} ({modulacion_str} Dual)"),
        ("Nombre del Dispositivo", request.site_b_name),
        ("Latitud del Dispositivo (grados)", format_decimal_cardinal(request.lat_b, True)),
        ("Longitud del Dispositivo (grados)", format_decimal_cardinal(request.lon_b, False)),
        ("Altura del Dispositivo (metros)", f"{elev_b_amsl + request.height_b_m:.1f} m SNMM"),
        ("Potencia RX Predicha", f"{rx_target_dbm:.0f} dBm ± 5 dB al alinear ({rx_dbm:.2f} dBm)"),
        ("Pérdida de Enlace Predicha", f"{link_loss_db:.2f} dB ± 5.00 dB"),
    ]
    story.append(_build_kv_table(f"Notas de Comisionamiento de Radio — {request.site_b_name}", comm_b_rows))
    story.append(Spacer(1, 0.16 * inch))

    reg_rows = [
        ("País", "Colombia (ANE) / Otro"),
        ("Banda", f"{request.frecuencia_ghz:.1f} GHz"),
        ("EIRP Máximo", f"{eirp_a_dbm:.1f} dBm"),
        ("Potencia de Salida", f"{request.potencia_tx_dbm:.1f} dBm"),
    ]
    story.append(_build_kv_table("Condiciones Regulatorias", reg_rows))
    story.append(Spacer(1, 0.16 * inch))

    story.append(Paragraph("<b>Instrucciones de Instalación (Protocolo de Alineación en Campo)</b>", bold_note_style))
    story.append(
        Paragraph(
            "Verifique los siguientes pasos durante el montaje en torre:",
            note_style,
        )
    )
    story.append(Spacer(1, 4))
    instructions = [
        f"1. Verifique con GPS en campo que se encuentra en las coordenadas exactas del sitio ({format_dms(request.lat_a, True)}, {format_dms(request.lon_a, False)} en {request.site_a_name}).",
        f"2. Verifique cuidadosamente el azimut hacia el otro extremo del enlace ({az_ab:.2f}° Norte Verdadero / {mag_ab:.2f}° Norte Magnético desde A hacia B, e inclinación mecánica {tilt_ab_str}).",
        f"3. Al alinear las antenas, barra lentamente en azimut y elevación para encontrar el centro del lóbulo principal (Main Beam). Verifique que el nivel de potencia recibida alcance {rx_dbm:.1f} dBm (± 5 dB) para descartar alineación sobre un lóbulo secundario (Side Lobe).",
        f"4. Una hora después de fijar los herrajes, compruebe que la pérdida media del enlace coincida con el valor predicho ({link_loss_db:.2f} dB ± 5.00 dB) y que la potencia recibida no supere -30 dBm.",
    ]
    for inst in instructions:
        story.append(Paragraph(inst, note_style))
        story.append(Spacer(1, 3))

    story.append(Spacer(1, 0.12 * inch))

    perf_a_rows = [
        ("Tamaño de Trama", "1518 Bytes"),
        ("Throughput IP Promedio Predicho (Por Sentido / Agregado)", f"{dir_mbps:.2f} Mbps ({cap_neta_mbps:.2f} Mbps Agregado)"),
        ("Throughput IP Requerido", f"{request.capacidad_requerida_mbps:.2f} Mbps"),
        (
            "Fade Margin (Muy Favorable / Poco Favorable vs Req 99.99%)",
            f"+{request.perdidas_adicionales_db:.1f} dB: {fade_margin_favorable_db:.2f} dB / "
            f"-{request.perdidas_adicionales_db:.1f} dB: {fade_margin_desfavorable_db:.2f} dB "
            f"(Req: {req_margin_db:.2f} dB)",
        ),
        (
            "Disponibilidad Mínima de Throughput IP Predicha",
            f"{avail_pct:.4f}% (indisponible {downtime_sec} seg/año ≈ {downtime_min:.2f} min/año)",
        ),
    ]
    story.append(_build_kv_table(f"Rendimiento — {request.site_a_name} *", perf_a_rows))
    story.append(PageBreak())

    story.append(_build_kv_table(f"Rendimiento — {request.site_b_name} *", perf_a_rows))
    story.append(Spacer(1, 0.10 * inch))
    story.append(
        Paragraph(
            "* Disponibilidad por multitrayecto calculada mediante ITU-R P.530-17:  "
            "P<sub>0</sub> = K<sub>geo</sub> · d<sup>3</sup> · f · 10<sup>-A/10</sup> "
            f"(Umbral estricto ≥ 99.99% requiere Fade Margin ≥ {req_margin_db:.1f} dB).",
            note_style,
        )
    )
    story.append(Spacer(1, 0.14 * inch))

    tabla_mcs_raw: List[Any] = budget_data.get("tabla_mcs") or []
    tabla_mcs_desc = list(reversed(tabla_mcs_raw))

    th_center = ParagraphStyle(
        "MCSTH",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=7.8,
        leading=9.5,
        alignment=TA_CENTER,
        textColor=colors.HexColor("#111827"),
    )
    td_center = ParagraphStyle(
        "MCSTD",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=7.8,
        leading=9.5,
        alignment=TA_CENTER,
        textColor=colors.HexColor("#111827"),
    )

    mcs_rows: List[List[Any]] = [
        [
            Paragraph("Modo<br/>(MCS / QAM)", th_center),
            Paragraph("Throughput IP<br/>Agregado Máx.<br/>(Mbps)", th_center),
            Paragraph("Throughput IP<br/>Máx. por Sentido<br/>(Mbps)", th_center),
            Paragraph(f"<b>{request.site_a_name}</b>", th_center),
            "",
            "",
            Paragraph(f"<b>{request.site_b_name}</b>", th_center),
            "",
            "",
        ],
        [
            "",
            "",
            "",
            Paragraph("Fade<br/>Margin<br/>(dB)", th_center),
            Paragraph("Disponibilidad<br/>Throughput IP<br/>(%) *", th_center),
            Paragraph("Tiempo RX<br/>en Modo (%)", th_center),
            Paragraph("Fade<br/>Margin<br/>(dB)", th_center),
            Paragraph("Disponibilidad<br/>Throughput IP<br/>(%) *", th_center),
            Paragraph("Tiempo RX<br/>en Modo (%)", th_center),
        ],
    ]

    prev_avail = 0.0
    for m_item in tabla_mcs_desc:
        if isinstance(m_item, dict):
            mcs_tag = str(m_item.get("mcs_label", "")).strip()
            modo_raw = str(m_item.get("modo", "MCS"))
            modo_lbl = f"{mcs_tag} ({modo_raw})" if mcs_tag and mcs_tag not in modo_raw else modo_raw
            cap_agg = float(m_item.get("capacidad_neta_mbps", 0.0))
            fm_val = float(m_item.get("fade_margin_db", 0.0))
            disp_val = float(m_item.get("disponibilidad_pct", 0.0))
            alcanzable = bool(m_item.get("alcanzable", fm_val >= 0))
        else:
            mcs_tag = str(getattr(m_item, "mcs_label", "")).strip()
            modo_raw = str(m_item.modo)
            modo_lbl = f"{mcs_tag} ({modo_raw})" if mcs_tag and mcs_tag not in modo_raw else modo_raw
            cap_agg = float(m_item.capacidad_neta_mbps)
            fm_val = float(m_item.fade_margin_db)
            disp_val = float(m_item.disponibilidad_pct)
            alcanzable = bool(m_item.alcanzable)

        cap_dir = round(cap_agg / 2.0, 2)
        if not alcanzable:
            rx_time = 0.0
            disp_show = 0.0
        else:
            if prev_avail == 0.0:
                rx_time = disp_val
                prev_avail = disp_val
            else:
                rx_time = max(0.0, round(disp_val - prev_avail, 4))
                prev_avail = max(prev_avail, disp_val)
            disp_show = disp_val

        diff_gain = gain_b - gain_a
        fm_b = round(fm_val + diff_gain, 2)

        mcs_rows.append(
            [
                Paragraph(f"<b>{modo_lbl} Dual</b>", td_center),
                Paragraph(f"{cap_agg:.2f}", td_center),
                Paragraph(f"{cap_dir:.2f}", td_center),
                Paragraph(f"{fm_val:.2f}", td_center),
                Paragraph(f"{disp_show:.4f}", td_center),
                Paragraph(f"{rx_time:.4f}", td_center),
                Paragraph(f"{fm_b:.2f}", td_center),
                Paragraph(f"{disp_show:.4f}", td_center),
                Paragraph(f"{rx_time:.4f}", td_center),
            ]
        )

    col_w = [
        1.15 * inch,
        0.82 * inch,
        0.85 * inch,
        0.64 * inch,
        0.74 * inch,
        0.66 * inch,
        0.64 * inch,
        0.74 * inch,
        0.66 * inch,
    ]
    mcs_tbl = Table(mcs_rows, colWidths=col_w, repeatRows=2)
    mcs_tbl.setStyle(
        TableStyle(
            [
                ("SPAN", (0, 0), (0, 1)),
                ("SPAN", (1, 0), (1, 1)),
                ("SPAN", (2, 0), (2, 1)),
                ("SPAN", (3, 0), (5, 0)),
                ("SPAN", (6, 0), (8, 0)),
                ("BACKGROUND", (0, 0), (-1, 1), colors.HexColor("#e5e7eb")),
                ("LINEABOVE", (0, 0), (-1, 0), 1.2, colors.HexColor("#111827")),
                ("LINEBELOW", (3, 0), (5, 0), 0.7, colors.HexColor("#111827")),
                ("LINEBELOW", (6, 0), (8, 0), 0.7, colors.HexColor("#111827")),
                ("LINEBELOW", (0, 1), (-1, 1), 1.0, colors.HexColor("#111827")),
                ("LINEBELOW", (0, 2), (-1, -2), 0.4, colors.HexColor("#9ca3af")),
                ("LINEBELOW", (0, -1), (-1, -1), 1.2, colors.HexColor("#111827")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 3.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
                ("LEFTPADDING", (0, 0), (-1, -1), 3),
                ("RIGHTPADDING", (0, 0), (-1, -1), 3),
            ]
        )
    )
    story.append(mcs_tbl)
    story.append(Spacer(1, 0.22 * inch))

    disclaimer = (
        f"<b>Certificación de Ingeniería — {request.organization}:</b> Este reporte ha sido generado mediante el motor de simulación "
        "física ANSLINKS (SRTM 30m DEM, ETH Zurich 10m Canopy, Google Research Open Buildings 2.5D y modelo de multitrayecto ITU-R P.530-17). "
        "Verifique siempre las alturas de estructuras y línea de vista en sitio antes de la instalación definitiva."
    )
    story.append(Paragraph(disclaimer, note_style))

    def _draw_page_decorations(canvas, doc_obj):
        canvas.saveState()
        canvas.setTitle(pdf_title)
        canvas.setAuthor(request.organization or request.engineer_name)
        canvas.setSubject(f"Reporte Ejecutivo de Instalación RF - {link_name}")
        canvas.setCreator("ANSLINKS - ANSCOMUNICACIONES S.A.S")

        page_num = canvas.getPageNumber()
        w, h = letter

        if page_num > 1:
            org_x = 0.6 * inch
            if logo_path:
                try:
                    canvas.drawImage(
                        logo_path,
                        0.6 * inch,
                        h - 0.56 * inch,
                        width=0.46 * inch,
                        height=0.24 * inch,
                        preserveAspectRatio=True,
                        mask="auto",
                    )
                    org_x = 1.12 * inch
                except Exception:
                    org_x = 0.6 * inch

            canvas.setFont("Helvetica-Bold", 9.5)
            canvas.setFillColor(colors.HexColor("#163a70"))
            canvas.drawString(org_x, h - 0.48 * inch, request.organization)

            canvas.setFont("Helvetica", 8.5)
            canvas.setFillColor(colors.HexColor("#111827"))
            canvas.drawRightString(w - 0.6 * inch, h - 0.48 * inch, f"Proyecto {request.project_name[:58]}")

            canvas.setStrokeColor(colors.HexColor("#cbd5e1"))
            canvas.setLineWidth(0.6)
            canvas.line(0.6 * inch, h - 0.62 * inch, w - 0.6 * inch, h - 0.62 * inch)

            canvas.setFont("Helvetica", 7.8)
            canvas.setFillColor(colors.HexColor("#374151"))
            canvas.drawString(0.6 * inch, 0.42 * inch, report_date)
            canvas.drawString(0.6 * inch, 0.28 * inch, "ANSLINKS v5.5.5")
            canvas.drawRightString(w - 0.6 * inch, 0.42 * inch, f"Página {page_num}")
        else:
            canvas.setFont("Helvetica", 8.2)
            canvas.setFillColor(colors.HexColor("#374151"))
            canvas.drawCentredString(w / 2.0, 0.42 * inch, "Página 1")

        canvas.restoreState()

    try:
        doc.build(story, onFirstPage=_draw_page_decorations, onLaterPages=_draw_page_decorations)
        return buffer.getvalue()
    finally:
        buffer.close()
        try:
            chart_buf.close()
        except Exception:
            pass
        try:
            if fresnel_chart_buf is not None:
                fresnel_chart_buf.close()
        except Exception:
            pass
        try:
            if map_buf is not None:
                map_buf.close()
        except Exception:
            pass


def generate_chain_installation_report_pdf(
    request: ChainInstallationReportRequest,
    session: Any,
) -> bytes:
    """Genera el Reporte Ejecutivo de Instalación en PDF para una cadena multi-salto o PMP completa."""
    buffer = io.BytesIO()
    pdf_title = f"Reporte ANSLINKS - {request.project_name.strip() or 'Red Multisalto ANSCOMUNICACIONES'}"
    logo_path = _get_ans_logo_path()

    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        leftMargin=0.55 * inch,
        rightMargin=0.55 * inch,
        topMargin=0.80 * inch,
        bottomMargin=0.65 * inch,
        title=pdf_title,
        author=request.organization or request.engineer_name,
        subject=f"Reporte Multisalto ({len(request.hops)} Saltos) - {request.organization}",
        creator="ANSLINKS - ANSCOMUNICACIONES S.A.S",
    )
    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        "ChainTitle",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=15,
        leading=19,
        textColor=colors.HexColor("#0f274a"),
        alignment=TA_CENTER,
    )
    subtitle_style = ParagraphStyle(
        "ChainSubtitle",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9.5,
        leading=13,
        textColor=colors.HexColor("#374151"),
        alignment=TA_CENTER,
    )
    section_heading = ParagraphStyle(
        "ChainHeading",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=11,
        leading=14,
        textColor=colors.HexColor("#0f274a"),
        spaceBefore=8,
        spaceAfter=4,
    )
    tbl_header_style = ParagraphStyle(
        "ChainTableHeader",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=8.5,
        leading=10.5,
        textColor=colors.HexColor("#FFFFFF"),
        alignment=TA_CENTER,
    )
    tbl_cell_center = ParagraphStyle(
        "ChainCellCenter",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8.0,
        leading=10.5,
        textColor=colors.HexColor("#111827"),
        alignment=TA_CENTER,
        wordWrap="CJK",
    )
    tbl_cell_bold_center = ParagraphStyle(
        "ChainCellBoldCenter",
        parent=tbl_cell_center,
        fontName="Helvetica-Bold",
    )
    tbl_cell_trayecto = ParagraphStyle(
        "ChainCellTrayecto",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8.0,
        leading=10.5,
        textColor=colors.HexColor("#111827"),
        alignment=TA_LEFT,
        wordWrap="CJK",
    )

    story: List[Any] = []
    report_date = request.report_date or datetime.now().strftime("%d-%b-%Y")

    resolved_hops_points: List[List[ProfilePoint]] = [
        _ensure_hop_profile_points(h) for h in request.hops
    ]

    is_pmp = any(h.site_from_name == request.hops[0].site_from_name for h in request.hops[1:]) if len(request.hops) > 1 else False
    if "pmp" in request.project_name.lower() or "sector" in request.project_name.lower() or "multipunto" in request.project_name.lower():
        is_pmp = True

    topo_type_label = "PUNTO A MULTIPUNTO (PMP RADIAL)" if is_pmp else "MULTI-SALTO (PTP CONSECUTIVO)"
    summary_title = "Resumen Ejecutivo del Sector Punto a Multipunto (PMP)" if is_pmp else "Resumen Ejecutivo de la Red Multi-Salto"
    col_salto_title = "Suscriptor" if is_pmp else "Salto"

    story.append(Paragraph(f"<b>{request.project_name.upper()}</b>", title_style))
    story.append(Spacer(1, 0.08 * inch))
    story.append(
        Paragraph(
            f"<b>REPORTE TÉCNICO EJECUTIVO DE ENLACES — {topo_type_label} ({len(request.hops)} ENLACES ACTIVOS)</b><br/>"
            f"Cliente: <b>{request.client_name}</b> &bull; Diseño: <b>{request.engineer_name}</b> ({request.organization}) &bull; Fecha: {report_date}",
            subtitle_style,
        )
    )
    story.append(Spacer(1, 0.18 * inch))

    chain_summary_data: List[List[Any]] = [
        [
            Paragraph(col_salto_title, tbl_header_style),
            Paragraph("Trayecto", tbl_header_style),
            Paragraph("Distancia", tbl_header_style),
            Paragraph("Azimut", tbl_header_style),
            Paragraph("Frec / Canal", tbl_header_style),
            Paragraph("Potencia TX", tbl_header_style),
            Paragraph("Despeje Mín", tbl_header_style),
        ]
    ]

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
            valid_clearances = [
                float(p.margen_despeje_m if p.margen_despeje_m is not None else (p.cota_los_m - p.elevacion_terreno_m))
                for p in hop_pts
            ]
            if valid_clearances:
                min_clr = f"{min(valid_clearances):.1f} m"

        row_item_name = f"CPE {idx_h + 1}" if is_pmp else f"Salto {h.hop_index + 1}"
        chain_summary_data.append(
            [
                Paragraph(row_item_name, tbl_cell_bold_center),
                Paragraph(f"{h.site_from_name} ➔ {h.site_to_name}", tbl_cell_trayecto),
                Paragraph(f"{d_km:.2f} km", tbl_cell_center),
                Paragraph(f"{az_ab:.1f}°", tbl_cell_center),
                Paragraph(f"{h.frecuencia_ghz:.2f} GHz / {h.ancho_canal_mhz} MHz", tbl_cell_center),
                Paragraph(f"{h.potencia_tx_dbm:.1f} dBm", tbl_cell_center),
                Paragraph(min_clr, tbl_cell_bold_center),
            ]
        )

    chain_table = Table(
        chain_summary_data,
        colWidths=[
            0.62 * inch,
            2.58 * inch,
            0.78 * inch,
            0.62 * inch,
            1.22 * inch,
            0.78 * inch,
            0.80 * inch,
        ],
        repeatRows=1,
    )
    chain_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#163a70")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#FFFFFF")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("ALIGN", (1, 1), (1, -1), "LEFT"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#d1d5db")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.HexColor("#ffffff"), colors.HexColor("#f8fafc")]),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(Paragraph(f"<b>{summary_title}</b>", section_heading))
    story.append(chain_table)
    story.append(Spacer(1, 0.15 * inch))

    total_sites_count = (1 + len(request.hops)) if is_pmp else (len(request.hops) + 1)
    sites_label = f"1 Estación Base (AP) + {len(request.hops)} Suscriptores (CPEs)" if is_pmp else f"{total_sites_count} emplazamientos"
    links_count_label = f"{len(request.hops)} enlaces radiales activos" if is_pmp else f"{len(request.hops)} vanos consecutivos"
    dist_label = f"Cobertura Total Sumada ({len(request.hops)} Enlaces)" if is_pmp else "Distancia Acumulada de la Cadena"

    metrics_kv = [
        (dist_label, f"{total_dist_km:.3f} km"),
        ("Enlaces Totales Analizados", links_count_label),
        ("Infraestructura de Emplazamientos", sites_label),
        ("Organización Responsable", request.organization),
        ("Contacto de Ingeniería", f"{request.phone} | {request.email}"),
    ]
    story.append(_build_kv_table(f"Métricas de Rendimiento Global ({topo_type_label})", metrics_kv))

    chart_buffers_to_close = []
    if getattr(request, "include_geographic_map", True):
        story.append(Spacer(1, 0.14 * inch))
        chain_map_bytes = render_chain_map_png(
            hops=request.hops,
            is_pmp=is_pmp,
            width=2200,
            height=1180,
        )
        chain_map_buf = io.BytesIO(chain_map_bytes)
        chart_buffers_to_close.append(chain_map_buf)
        chain_map_img = RLImage(chain_map_buf, width=7.25 * inch, height=3.89 * inch)
        map_title = (
            "Mapa Geográfico del Sector PMP (Estación Base, Suscriptores y Trazados)"
            if is_pmp
            else "Mapa Geográfico de la Red Multi-Salto (Nodos y Trazado de Enlaces)"
        )
        story.append(_build_visual_card(map_title, chain_map_img, styles["Normal"]))

    story.append(PageBreak())

    for idx_h, h in enumerate(request.hops):
        hop_pts = resolved_hops_points[idx_h]
        hop_header_label = f"Enlace {idx_h + 1} (AP ➔ CPE): {h.site_from_name} ➔ {h.site_to_name}" if is_pmp else f"Salto {h.hop_index + 1}: {h.site_from_name} ➔ {h.site_to_name}"
        story.append(
            Paragraph(
                f"<b>{hop_header_label}</b>",
                section_heading,
            )
        )
        story.append(Spacer(1, 0.05 * inch))

        png_bytes = render_profile_chart_png(
            puntos=hop_pts,
            site_a_name=h.site_from_name,
            site_b_name=h.site_to_name,
            height_a_m=h.height_a_m,
            height_b_m=h.height_b_m,
            factor_k=h.factor_k,
            width=2200,
            height=1620,
        )
        c_buf = io.BytesIO(png_bytes)
        chart_buffers_to_close.append(c_buf)
        img = RLImage(c_buf, width=7.25 * inch, height=5.34 * inch)
        story.append(img)
        story.append(Spacer(1, 0.08 * inch))

        if getattr(request, "include_fresnel_focus_chart", False):
            fresnel_hop_bytes = render_profile_chart_png(
                puntos=hop_pts,
                site_a_name=h.site_from_name,
                site_b_name=h.site_to_name,
                height_a_m=h.height_a_m,
                height_b_m=h.height_b_m,
                factor_k=h.factor_k,
                width=2200,
                height=1150,
                focus_fresnel=True,
            )
            c_fresnel_buf = io.BytesIO(fresnel_hop_bytes)
            chart_buffers_to_close.append(c_fresnel_buf)
            fresnel_hop_img = RLImage(c_fresnel_buf, width=7.25 * inch, height=3.79 * inch)
            story.append(fresnel_hop_img)
            story.append(Spacer(1, 0.08 * inch))

        hop_d_km = haversine_distance(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
        if hop_d_km <= 0.001 and hop_pts and len(hop_pts) > 1:
            hop_d_km = float(hop_pts[-1].distancia_km)
        hop_az_ab, hop_az_ba = calculate_bearing(h.lat_a, h.lon_a, h.lat_b, h.lon_b)

        # Cálculo de elevaciones y ángulo de inclinación mecánica (Tilt)
        elev_a_m = float(hop_pts[0].elevacion_terreno_m) if hop_pts else 0.0
        elev_b_m = float(hop_pts[-1].elevacion_terreno_m) if hop_pts else 0.0
        _, tilt_ab_str = calculate_antenna_tilt_deg(elev_a_m, h.height_a_m, elev_b_m, h.height_b_m, hop_d_km, h.factor_k)
        _, tilt_ba_str = calculate_antenna_tilt_deg(elev_b_m, h.height_b_m, elev_a_m, h.height_a_m, hop_d_km, h.factor_k)

        # Resolución de antenas y cálculo del nivel de recepción estimado (RX) y Fade Margin dual
        ant_a = session.get(Antenna, h.antenna_a_id) if (session and h.antenna_a_id) else None
        ant_b = session.get(Antenna, h.antenna_b_id) if (session and h.antenna_b_id) else None
        radio_h = session.get(Radio, h.radio_a_id) if (session and h.radio_a_id) else None
        gain_a = resolve_antenna_gain_dbi(ant_a, h.frecuencia_ghz, fallback_gain_dbi=30.0)
        gain_b = (
            resolve_antenna_gain_dbi(ant_b, h.frecuencia_ghz, fallback_gain_dbi=gain_a)
            if (ant_b and not h.symmetric)
            else gain_a
        )

        hop_rf_req = RFBudgetRequest(
            distancia_km=max(0.1, hop_d_km),
            frecuencia_ghz=h.frecuencia_ghz,
            ancho_canal_mhz=h.ancho_canal_mhz,
            potencia_tx_dbm=h.potencia_tx_dbm,
            ganancia_antena_a_dbi=gain_a,
            ganancia_antena_b_dbi=gain_b,
            perdidas_adicionales_db=h.perdidas_adicionales_db,
            altitud_a_m=elev_a_m + float(h.height_a_m),
            altitud_b_m=elev_b_m + float(h.height_b_m),
            sensibilidad_rx_dbm=default_rx_sensitivity_for_bw(h.ancho_canal_mhz),
            margen_disponibilidad_min_db=h.margen_disponibilidad_min_db,
            factor_k=h.factor_k,
            radio_id=h.radio_a_id,
        )
        hop_budget = evaluate_rf_budget(request=hop_rf_req, db_radio=radio_h)
        hop_rx_dbm = hop_budget.nivel_rx_dbm

        origin_label = "Estación Base AP (A)" if is_pmp else "Sitio Origen (A)"
        dest_label = "Suscriptor CPE (B)" if is_pmp else "Sitio Destino (B)"
        az_a_label = "Azimut AP ➔ CPE" if is_pmp else "Azimut A ➔ B"
        az_b_label = "Azimut CPE ➔ AP" if is_pmp else "Azimut B ➔ A"
        tilt_a_label = "Ángulo de Inclinación AP ➔ CPE (Tilt)" if is_pmp else "Ángulo de Inclinación A ➔ B (Tilt)"
        tilt_b_label = "Ángulo de Inclinación CPE ➔ AP (Tilt)" if is_pmp else "Ángulo de Inclinación B ➔ A (Tilt)"

        hop_kv = [
            ("Distancia del Vano", f"{hop_d_km:.3f} km"),
            (az_a_label, f"{hop_az_ab:.1f}°"),
            (az_b_label, f"{hop_az_ba:.1f}°"),
            (tilt_a_label, tilt_ab_str),
            (tilt_b_label, tilt_ba_str),
            ("Nivel RX Estimado", f"{hop_rx_dbm:.1f} dBm (± {h.perdidas_adicionales_db:.1f} dB extras)"),
            (
                "Fade Margin (Muy Favorable / Poco Favorable)",
                f"+{h.perdidas_adicionales_db:.1f} dB: {hop_budget.fade_margin_favorable_db:.1f} dB / "
                f"-{h.perdidas_adicionales_db:.1f} dB: {hop_budget.fade_margin_desfavorable_db:.1f} dB "
                f"(Disp. ITU-R: {hop_budget.disponibilidad_estimada_pct:.4f}%)",
            ),
            ("Frecuencia / Canal", f"{h.frecuencia_ghz:.2f} GHz / {h.ancho_canal_mhz} MHz"),
            (
                "Relación Señal a Ruido (SNR)",
                f"{(hop_rx_dbm - hop_budget.ruido_piso_dbm):.2f} dB",
            ),
            ("Potencia TX / Pérdidas Extra", f"{h.potencia_tx_dbm:.1f} dBm / {h.perdidas_adicionales_db:.1f} dB"),
            (origin_label, f"{h.site_from_name} ({format_dms(h.lat_a, True)}, {format_dms(h.lon_a, False)}) - Torre: {h.height_a_m:.1f}m"),
            (dest_label, f"{h.site_to_name} ({format_dms(h.lat_b, True)}, {format_dms(h.lon_b, False)}) - Torre: {h.height_b_m:.1f}m"),
        ]
        param_table_title = f"Parámetros Técnicos - {h.site_to_name}" if is_pmp else f"Parámetros Técnicos - Salto {h.hop_index + 1}"
        story.append(_build_kv_table(param_table_title, hop_kv))
        story.append(PageBreak())

    bom_items = request.bom_items if request.bom_items is not None else generate_chain_bom(request.hops, session=session)
    bom_title = "Lista Consolidada de Materiales (BOM) - Sector PMP Completo" if is_pmp else "Lista Consolidada de Materiales (BOM) - Cadena Completa"
    story.append(Paragraph(f"<b>{bom_title}</b>", section_heading))
    story.append(Spacer(1, 0.05 * inch))
    story.append(_build_bom_table(bom_items))

    def _draw_chain_page_decorations(canvas: Any, current_doc: Any) -> None:
        canvas.saveState()
        canvas.setTitle(pdf_title)
        canvas.setAuthor(request.organization or request.engineer_name)
        canvas.setSubject(f"Reporte {topo_type_label} ({len(request.hops)} Enlaces) - {request.organization}")
        canvas.setCreator("ANSLINKS - ANSCOMUNICACIONES S.A.S")

        w, h = letter
        p_num = current_doc.page

        org_x = 0.55 * inch
        if logo_path:
            try:
                canvas.drawImage(
                    logo_path,
                    0.55 * inch,
                    h - 0.55 * inch,
                    width=0.46 * inch,
                    height=0.24 * inch,
                    preserveAspectRatio=True,
                    mask="auto",
                )
                org_x = 1.07 * inch
            except Exception:
                org_x = 0.55 * inch

        canvas.setFont("Helvetica-Bold", 9.5)
        canvas.setFillColor(colors.HexColor("#163a70"))
        canvas.drawString(org_x, h - 0.46 * inch, request.organization)
        canvas.setFont("Helvetica", 8.5)
        canvas.setFillColor(colors.HexColor("#111827"))
        canvas.drawRightString(w - 0.55 * inch, h - 0.46 * inch, f"Proyecto: {request.project_name[:52]}")

        canvas.setStrokeColor(colors.HexColor("#cbd5e1"))
        canvas.setLineWidth(0.6)
        canvas.line(0.55 * inch, h - 0.61 * inch, w - 0.55 * inch, h - 0.61 * inch)

        sub_footer = f"ANSLINKS v5.5.5 {topo_type_label}"
        canvas.setFont("Helvetica", 7.8)
        canvas.setFillColor(colors.HexColor("#374151"))
        canvas.drawString(0.55 * inch, 0.40 * inch, f"Fecha: {report_date} | {sub_footer}")
        canvas.drawRightString(w - 0.55 * inch, 0.40 * inch, f"Página {p_num}")
        canvas.restoreState()

    try:
        doc.build(story, onFirstPage=_draw_chain_page_decorations, onLaterPages=_draw_chain_page_decorations)
        return buffer.getvalue()
    finally:
        buffer.close()
        for cb in chart_buffers_to_close:
            try:
                cb.close()
            except Exception:
                pass
