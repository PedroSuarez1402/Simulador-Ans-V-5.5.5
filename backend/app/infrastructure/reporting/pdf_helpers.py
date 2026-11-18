"""Utilidades de formato geográfico/RF y componentes compartidos ReportLab para PDFs."""

import math
from pathlib import Path
from typing import Any, List, Optional, Tuple

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Image as RLImage, Paragraph, Table, TableStyle

from app.domain.constants import DEFAULT_K_FACTOR, EARTH_RADIUS_KM
from app.infrastructure.database.models.antenna import Antenna


def get_ans_logo_path() -> Optional[str]:
    """Localiza el archivo de imagen del logo corporativo ANS en backend o frontend."""
    this_file = Path(__file__).resolve()
    app_dir = this_file.parents[2]
    repo_root = this_file.parents[4]
    for candidate in (
        app_dir / "assets" / "ans-logo.png",
        repo_root / "frontend" / "public" / "ans-logo.png",
        repo_root / "frontend" / "src" / "assets" / "ans-logo.png",
    ):
        if candidate.is_file():
            return str(candidate)
    return None


def format_dms(deg: float, is_lat: bool = True) -> str:
    """Convierte grados decimales al formato DMS de LINKPlanner (ej. 03:44:51.68N)."""
    hemi = ("N" if deg >= 0 else "S") if is_lat else ("E" if deg >= 0 else "W")
    width = 2 if is_lat else 3
    abs_val = abs(float(deg))
    d = int(abs_val)
    rem_m = (abs_val - d) * 60.0
    m = int(rem_m)
    s = (rem_m - m) * 60.0
    if s >= 59.995:
        s, m = 0.0, m + 1
    if m >= 60:
        m, d = 0, d + 1
    return f"{d:0{width}d}:{m:02d}:{s:05.2f}{hemi}"


def format_decimal_cardinal(deg: float, is_lat: bool = True) -> str:
    """Convierte grados decimales al formato decimal con sufijo cardinal."""
    if is_lat:
        return f"{abs(float(deg)):08.5f}{'N' if deg >= 0 else 'S'}"
    return f"{abs(float(deg)):09.5f}{'E' if deg >= 0 else 'W'}"


def estimate_magnetic_declination_west(lat: float, lon: float) -> float:
    """Estima la declinación magnética Oeste (° W) para Colombia y Latinoamérica."""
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
    """Calcula el ángulo de elevación mecánica de antena (tilt) en grados con curvatura terrestre."""
    d_m = max(0.05, float(distance_km)) * 1000.0
    delta_h = (float(elev_to_m) + float(height_to_m)) - (float(elev_from_m) + float(height_from_m))
    r_eff_m = EARTH_RADIUS_KM * max(0.5, float(k_factor)) * 1000.0
    tilt_deg = round(math.degrees(math.atan2(delta_h - (d_m ** 2) / (2.0 * r_eff_m), d_m)), 2)

    if abs(tilt_deg) < 0.05:
        return 0.0, "0.0° (horizontal)"
    if tilt_deg > 0:
        return tilt_deg, f"{tilt_deg:.1f}° (inclinación arriba)"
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


def build_kv_table(
    title: str,
    rows: List[Tuple[str, str]],
    col_widths: Tuple[float, float] = (2.85 * inch, 4.40 * inch),
) -> Table:
    """Construye una tabla de dos columnas (Clave / Valor) con estilo Clean Corporate ANSLINKS."""
    styles = getSampleStyleSheet()
    header_style = ParagraphStyle(
        "LPTableHeader", parent=styles["Normal"], fontName="Helvetica-Bold",
        fontSize=9.5, leading=12, alignment=TA_CENTER, textColor=colors.HexColor("#ffffff"),
    )
    key_style = ParagraphStyle(
        "LPKey", parent=styles["Normal"], fontName="Helvetica",
        fontSize=8.5, leading=11, textColor=colors.HexColor("#1e293b"),
    )
    val_style = ParagraphStyle(
        "LPVal", parent=styles["Normal"], fontName="Helvetica",
        fontSize=8.5, leading=11, textColor=colors.HexColor("#0f172a"),
    )

    data: List[List[Any]] = [[Paragraph(title, header_style), ""]]
    for k, v in rows:
        data.append([Paragraph(str(k), key_style), Paragraph(str(v), val_style)])

    tbl = Table(data, colWidths=list(col_widths), repeatRows=1)
    tbl.setStyle(
        TableStyle([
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
        ])
    )
    return tbl


def build_visual_card(
    title_text: str,
    rl_img: RLImage,
    base_style: ParagraphStyle,
    width_in: float = 7.25,
) -> Table:
    """Construye una tarjeta enmarcada con cabecera azul institucional para gráficas o mapas."""
    card = Table(
        [
            [Paragraph(f"<b>{title_text}</b>", ParagraphStyle("VisualCardHead", parent=base_style, fontName="Helvetica-Bold", fontSize=9.5, alignment=TA_CENTER, textColor=colors.HexColor("#ffffff")))],
            [rl_img],
        ],
        colWidths=[width_in * inch],
    )
    card.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (0, 0), colors.HexColor("#163a70")),
            ("LINEBELOW", (0, 0), (0, 0), 0.8, colors.HexColor("#163a70")),
            ("LINEBELOW", (0, 1), (0, 1), 0.25, colors.HexColor("#e2e8f0")),
            ("ALIGN", (0, 1), (0, 1), "CENTER"),
            ("TOPPADDING", (0, 0), (0, 0), 5.5),
            ("BOTTOMPADDING", (0, 0), (0, 0), 5.5),
            ("TOPPADDING", (0, 1), (0, 1), 6),
            ("BOTTOMPADDING", (0, 1), (0, 1), 6),
        ])
    )
    return card


def draw_standard_page_decorations(
    canvas: Any,
    page_num: int,
    pdf_title: str,
    author: str,
    subject: str,
    organization: str,
    right_header: str,
    footer_left: str,
    logo_path: Optional[str],
    margin_in: float = 0.6,
    skip_header_on_first: bool = False,
) -> None:
    """Dibuja metadatos PDF, cabecera corporativa con logo y pie de página con numeración."""
    canvas.saveState()
    canvas.setTitle(pdf_title)
    canvas.setAuthor(author)
    canvas.setSubject(subject)
    canvas.setCreator("ANSLINKS - ANSCOMUNICACIONES S.A.S")
    w, h = letter
    margin_pt = margin_in * inch

    if skip_header_on_first and page_num == 1:
        canvas.setFont("Helvetica", 8.2)
        canvas.setFillColor(colors.HexColor("#374151"))
        canvas.drawCentredString(w / 2.0, 0.42 * inch, "Página 1")
        canvas.restoreState()
        return

    org_x = margin_pt
    if logo_path:
        try:
            canvas.drawImage(
                logo_path, margin_pt, h - 0.56 * inch,
                width=0.46 * inch, height=0.24 * inch, preserveAspectRatio=True, mask="auto",
            )
            org_x = margin_pt + 0.52 * inch
        except Exception:
            org_x = margin_pt

    canvas.setFont("Helvetica-Bold", 9.5)
    canvas.setFillColor(colors.HexColor("#163a70"))
    canvas.drawString(org_x, h - 0.48 * inch, organization)
    canvas.setFont("Helvetica", 8.5)
    canvas.setFillColor(colors.HexColor("#111827"))
    canvas.drawRightString(w - margin_pt, h - 0.48 * inch, right_header)

    canvas.setStrokeColor(colors.HexColor("#cbd5e1"))
    canvas.setLineWidth(0.6)
    canvas.line(margin_pt, h - 0.62 * inch, w - margin_pt, h - 0.62 * inch)

    canvas.setFont("Helvetica", 7.8)
    canvas.setFillColor(colors.HexColor("#374151"))
    canvas.drawString(margin_pt, 0.42 * inch, footer_left)
    canvas.drawRightString(w - margin_pt, 0.42 * inch, f"Página {page_num}")
    canvas.restoreState()
