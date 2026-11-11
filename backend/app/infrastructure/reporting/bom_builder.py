"""Módulo de infraestructura para construcción de la Lista de Materiales (BOM) y tablas ReportLab."""

import math
from typing import Any, Dict, List, Optional, Tuple

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, Table, TableStyle

from app.api.v1.schemas.report import BOMItemSchema, ChainHopReportConfig
from app.infrastructure.database.models.antenna import Antenna
from app.infrastructure.database.models.radio import Radio


def _infer_radio_part_number(radio: Optional[Radio]) -> Tuple[str, str]:
    """Infiere el código de parte (Part Number) y descripción comercial del radio."""
    if not radio:
        return "RAD-PTP-5GHZ-01", "Radio PTP Banda 5 GHz Conectorizado Dual-Pol (Kit con PoE y herraje)"

    fab = (radio.fabricante or "").strip()
    mod = (radio.modelo or "").strip()
    full_upper = f"{fab} {mod}".upper()

    if "400C" in full_upper:
        return (
            "C050940C221",
            f"ePMP 5 GHz {mod} (ROW). Kit incluye radio conectorizado, fuente PoE, cable AC y soporte de montaje",
        )
    if "400" in full_upper and "CAMBIUM" in full_upper:
        return (
            "C050940A021",
            f"Cambium {mod} Integrated/Connectorized PTP Radio Kit con inyector PoE y soporte",
        )
    if "300" in full_upper and "CAMBIUM" in full_upper:
        return "C058910C102", f"Cambium {mod} 5 GHz Radio Kit con PoE y herraje de montaje"
    if "PTP 550" in full_upper or "PTP550" in full_upper:
        return "C050910C101", f"Cambium {mod} Dual-Channel 5 GHz Conectorizado con fuente PoE"
    if "B5C" in full_upper:
        return "100-00018", f"Mimosa {mod} Backhaul 4.9-6.2 GHz Conectorizado 2x N-Hembra + PoE 50V"
    if "C5C" in full_upper:
        return "100-00043", f"Mimosa {mod} Client/PTP Conectorizado RP-SMA Dual-Pol"
    if "C6X" in full_upper:
        return "100-00105", f"Mimosa {mod} Wi-Fi 6E / 5-6 GHz Modular Radio (Twist-on N5-X)"
    if "B6X" in full_upper:
        return "100-00107", f"Mimosa {mod} Backhaul 5/6 GHz Conectorizado N-Type IP67"
    if "B11" in full_upper:
        return "100-00029", f"Mimosa {mod} 11 GHz Licensed Backhaul Radio"
    if "5XHD" in full_upper:
        return "AF-5XHD", f"Ubiquiti airFiber {mod} 5 GHz Carrier Backhaul Radio con GPS Sync y PoE"
    if "LTU" in full_upper:
        return "LTU-ROCKET", f"Ubiquiti {mod} 5 GHz PtP/PtMP BaseStation Radio con GPS"

    clean_code = "".join(ch if ch.isalnum() else "-" for ch in mod.upper()).strip("-")
    return (
        f"PN-{clean_code[:14] or 'RAD5G'}",
        f"{fab} {mod} ({radio.frec_min_ghz or 5.1}-{radio.frec_max_ghz or 5.9} GHz, {radio.mimo or '2x2 MIMO'}). Kit incluye radio, fuente PoE y soporte",
    )


def _infer_antenna_part_number(antenna: Optional[Antenna]) -> Tuple[str, str]:
    """Infiere el código de parte (Part Number) y descripción técnica de la antena."""
    if not antenna:
        return (
            "RDH4508C",
            "High Performance 4.9-6 GHz, 2-FT (0.6m), Dual-Pol Parabolic Antenna con 2x Conectores N-Type",
        )

    fab = (antenna.fabricante or "").strip()
    mod = (antenna.modelo or "").strip()
    diam_str = f"{antenna.diametro_m:.1f}m" if antenna.diametro_m else "0.6m"
    conn_str = antenna.tipo_conector or "2x N-Type Hembra"
    pol_str = antenna.polarizacion or "Dual-Pol (V/H o Slant ±45°)"
    radome_str = f", Radomo: {antenna.blindaje_radomo}" if antenna.blindaje_radomo else ""

    clean_code = "".join(ch if ch.isalnum() or ch == "-" else "" for ch in mod.upper())
    part_no = clean_code[:18] if clean_code else "ANT-DP-5GHZ"

    desc = (
        f"Antena Parabólica {fab} {mod} ({antenna.ganancia_dbi:.1f} dBi, plato {diam_str}, "
        f"{pol_str}, Conector: {conn_str}{radome_str}) incluye herraje de fijación a mástil"
    )
    return part_no, desc


def generate_default_bom(
    radio_a: Optional[Radio],
    radio_b: Optional[Radio],
    antenna_a: Optional[Antenna],
    antenna_b: Optional[Antenna],
    symmetric: bool = True,
    height_a_m: float = 30.0,
    height_b_m: float = 30.0,
) -> List[BOMItemSchema]:
    """Genera automáticamente la Lista de Materiales (BOM) para compras y logística."""
    items: List[BOMItemSchema] = []

    # 1. Supresores de sobretensión Gigabit (estilo LINKPlanner C000000L033)
    items.append(
        BOMItemSchema(
            part_number="C000000L033",
            quantity=4,
            description="Gigabit Surge Suppressor (56V), 10/100/1000/2.5G BaseT (2 por sitio: arriba en torre y abajo en nodo)",
            category="Protección Eléctrica",
        )
    )

    # 2. Radios A y B
    pn_ra, desc_ra = _infer_radio_part_number(radio_a)
    if symmetric or not radio_b or (radio_a and radio_b and radio_a.id == radio_b.id):
        items.append(
            BOMItemSchema(
                part_number=pn_ra,
                quantity=2,
                description=desc_ra,
                category="Radio Transceptor",
            )
        )
    else:
        items.append(
            BOMItemSchema(
                part_number=pn_ra,
                quantity=1,
                description=f"[Sitio A] {desc_ra}",
                category="Radio Transceptor",
            )
        )
        pn_rb, desc_rb = _infer_radio_part_number(radio_b)
        items.append(
            BOMItemSchema(
                part_number=pn_rb,
                quantity=1,
                description=f"[Sitio B] {desc_rb}",
                category="Radio Transceptor",
            )
        )

    # 3. Garantía / Soporte extendido (igual que en LINKPlanner)
    items.append(
        BOMItemSchema(
            part_number="EW-PTP-EXT-2Y",
            quantity=2,
            description="Garantía Extendida Corporativa y Soporte de Ingeniería, 2 Años Adicionales",
            category="Garantía y Soporte",
        )
    )

    # 4. Antenas Parabólicas Directivas A y B
    pn_aa, desc_aa = _infer_antenna_part_number(antenna_a)
    if symmetric or not antenna_b or (antenna_a and antenna_b and antenna_a.id == antenna_b.id):
        items.append(
            BOMItemSchema(
                part_number=pn_aa,
                quantity=2,
                description=desc_aa,
                category="Antena Directiva",
            )
        )
    else:
        items.append(
            BOMItemSchema(
                part_number=pn_aa,
                quantity=1,
                description=f"[Sitio A] {desc_aa}",
                category="Antena Directiva",
            )
        )
        pn_ab, desc_ab = _infer_antenna_part_number(antenna_b)
        items.append(
            BOMItemSchema(
                part_number=pn_ab,
                quantity=1,
                description=f"[Sitio B] {desc_ab}",
                category="Antena Directiva",
            )
        )

    # 5. Jumpers Coaxiales RF / Conectores y Herraje de Montaje
    conn_type = (antenna_a.tipo_conector if antenna_a and antenna_a.tipo_conector else "N-Type")
    if " twist" not in conn_type.lower() and "guía" not in conn_type.lower():
        items.append(
            BOMItemSchema(
                part_number="JMP-LMR240-NM-06M",
                quantity=4,
                description=f"Jumper Coaxial RF Baja Pérdida LMR-240 Ultraflex (0.6m) para interconexión Radio-Antena ({conn_type}) + Cinta Vulcanizada 3M",
                category="Conectores y Jumpers RF",
            )
        )

    items.append(
        BOMItemSchema(
            part_number="BRK-HD-GALV-24",
            quantity=2,
            description="Herraje de Montaje Pesado Galvanizado en Caliente para Torre (abrazadera mástil Ø 2\" a 4\" con ajuste fino de Azimut y Tilt)",
            category="Montaje en Torre",
        )
    )

    # 6. Cableado SFTP Exterior + Conectores RJ45 Blindados + Kits de Tierra
    cable_total_m = int(math.ceil((float(height_a_m) + float(height_b_m) + 35.0) / 10.0) * 10)
    items.append(
        BOMItemSchema(
            part_number="CAB-SFTP-CAT6A-UV",
            quantity=max(50, cable_total_m),
            description="Metros de Cable Par Trenzado Blindado SFTP Cat6A Chaqueta Doble PE UV para Exteriores (Torre a Rack) + 8 Conectores RJ45 Metálicos Blindados",
            category="Cableado y Conectores",
        )
    )

    items.append(
        BOMItemSchema(
            part_number="GND-KIT-CU-TORRE",
            quantity=2,
            description="Kit de Puesta a Tierra en Torre (Barra de cobre, cable 6 AWG verde/amarillo y terminales bimetálicos para Radio, Antena y Supresor)",
            category="Protección Eléctrica",
        )
    )

    return items


def generate_chain_bom(
    hops: List[ChainHopReportConfig],
    session: Any,
) -> List[BOMItemSchema]:
    """Genera la Lista de Materiales (BOM) consolidada para una cadena multi-salto.

    Toma en consideración que los sitios repetidores intermedios alojan 2 radios y 2 antenas
    (uno apuntando al salto previo y otro al siguiente), agrupando y sumando cantidades por part_number.
    """
    items_by_pn: Dict[str, BOMItemSchema] = {}

    for h in hops:
        radio_a = session.get(Radio, h.radio_a_id) if h.radio_a_id else None
        radio_b = session.get(Radio, h.radio_b_id) if h.radio_b_id else None
        ant_a = session.get(Antenna, h.antenna_a_id) if h.antenna_a_id else None
        ant_b = session.get(Antenna, h.antenna_b_id) if h.antenna_b_id else None

        hop_bom = generate_default_bom(
            radio_a=radio_a,
            radio_b=radio_b,
            antenna_a=ant_a,
            antenna_b=ant_b,
            symmetric=h.symmetric,
            height_a_m=h.height_a_m,
            height_b_m=h.height_b_m,
        )

        for item in hop_bom:
            if item.part_number in items_by_pn:
                items_by_pn[item.part_number].quantity += item.quantity
            else:
                items_by_pn[item.part_number] = BOMItemSchema(
                    part_number=item.part_number,
                    quantity=item.quantity,
                    description=item.description,
                    category=item.category,
                )

    return list(items_by_pn.values())


def _build_bom_table(bom_list: List[BOMItemSchema]) -> Table:
    """Construye la tabla formateada de Bill of Materials (BOM) estilo LINKPlanner."""
    styles = getSampleStyleSheet()
    note_style = ParagraphStyle(
        "BOMNote",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8.5,
        leading=11.5,
        textColor=colors.HexColor("#111827"),
    )
    bom_header_style = ParagraphStyle(
        "BOMTitle", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=9, alignment=TA_CENTER
    )
    bom_col_hdr = ParagraphStyle(
        "BOMColHdr", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=8.5, textColor=colors.HexColor("#111827")
    )
    bom_cell = ParagraphStyle("BOMCell", parent=note_style, fontSize=8.2, leading=10.5)

    bom_table_data: List[List[Any]] = [
        [Paragraph("Bill of Materials (Lista de Materiales para Logística y Compras)", bom_header_style), "", ""],
        [Paragraph("Part Number", bom_col_hdr), Paragraph("Qty", bom_col_hdr), Paragraph("Description", bom_col_hdr)],
    ]
    if not bom_list:
        bom_table_data.append(
            [
                Paragraph("<i>(Sin materiales)</i>", bom_cell),
                Paragraph("-", bom_cell),
                Paragraph("<i>No se incluyeron materiales adicionales para este enlace.</i>", bom_cell),
            ]
        )
        t_styles = [
            ("SPAN", (0, 0), (2, 0)),
            ("BACKGROUND", (0, 0), (2, 0), colors.HexColor("#e5e7eb")),
            ("LINEABOVE", (0, 0), (2, 0), 1.1, colors.HexColor("#1f2937")),
            ("LINEBELOW", (0, 0), (2, 0), 0.8, colors.HexColor("#1f2937")),
            ("LINEBELOW", (0, 1), (2, 1), 0.9, colors.HexColor("#1f2937")),
            ("LINEBELOW", (0, -1), (2, -1), 1.1, colors.HexColor("#1f2937")),
            ("TOPPADDING", (0, 0), (-1, -1), 3.5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ]
        bom_tbl = Table(bom_table_data, colWidths=[1.55 * inch, 0.65 * inch, 4.70 * inch], repeatRows=2)
        bom_tbl.setStyle(TableStyle(t_styles))
        return bom_tbl

    for item in bom_list:
        bom_table_data.append(
            [
                Paragraph(f"<b>{item.part_number}</b>", bom_cell),
                Paragraph(str(item.quantity), bom_cell),
                Paragraph(item.description, bom_cell),
            ]
        )

    t_styles = [
        ("SPAN", (0, 0), (2, 0)),
        ("BACKGROUND", (0, 0), (2, 0), colors.HexColor("#e5e7eb")),
        ("LINEABOVE", (0, 0), (2, 0), 1.1, colors.HexColor("#1f2937")),
        ("LINEBELOW", (0, 0), (2, 0), 0.8, colors.HexColor("#1f2937")),
        ("LINEBELOW", (0, 1), (2, 1), 0.9, colors.HexColor("#1f2937")),
        ("LINEBELOW", (0, -1), (2, -1), 1.1, colors.HexColor("#1f2937")),
        ("TOPPADDING", (0, 0), (-1, -1), 3.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]
    if len(bom_list) > 1:
        t_styles.append(("LINEBELOW", (0, 2), (2, -2), 0.4, colors.HexColor("#9ca3af")))

    bom_tbl = Table(bom_table_data, colWidths=[1.55 * inch, 0.65 * inch, 4.70 * inch], repeatRows=2)
    bom_tbl.setStyle(TableStyle(t_styles))
    return bom_tbl
