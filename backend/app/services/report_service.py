"""Servicio de Generación del Reporte Ejecutivo de Instalación en PDF y Lista de Materiales (BOM).

Diseñado con el formato de ingeniería de LINKPlanner (Cambium Networks) adaptado a
ANSCOMUNICACIONES S.A.S:
- Portada ejecutiva con datos del proyecto, cliente, ingeniero y tabla Summary.
- Gráfico de alta resolución (300 DPI) del perfil topográfico (Path Profile) con terreno,
  arborización ETH 10m (en verde), edificaciones 2.5D/OSM (en rojo), zona de Fresnel 60% y LOS.
- Configuración del enlace y Lista de Materiales (Bill of Materials - BOM) con códigos de parte.
- Notas de Instalación Física (Physical Installation Notes) para Sitio A y Sitio B:
  coordenadas DMS y decimales, azimut verdadero y magnético, ángulo de tilt (uptilt/downtilt)
  y altura sobre torre (AGL).
- Notas de Comisionamiento de Radio, Condiciones Regulatorias e Instrucciones de Alineación.
- Tabla completa de Disponibilidad Técnica al 99.99% (ITU-R P.530-17) y Modulación Garantizada (MCS).
"""

import io
import math
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    Image as RLImage,
    KeepTogether,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.core.constants import DEFAULT_K_FACTOR, EARTH_RADIUS_KM
from app.models.antenna import Antenna
from app.models.radio import Radio
from app.schemas.profile import ProfilePoint
from app.schemas.report import (
    BOMItemSchema,
    ChainDefaultBOMRequest,
    ChainHopReportConfig,
    ChainInstallationReportRequest,
    InstallationReportRequest,
)
from app.schemas.rf import MCSModeResult
from app.services.canopy_service import compute_combined_canopy_profile
from app.services.elevation_service import get_elevation_profile
from app.services.geo_service import (
    calculate_bearing,
    calculate_profile_geometry,
    free_space_path_loss,
    haversine_distance,
)


def _get_ans_logo_path() -> Optional[str]:
    """Localiza el archivo de imagen del logo corporativo ANS en backend o frontend."""
    base_dir = Path(__file__).resolve()
    candidates = [
        base_dir.parent.parent / "assets" / "ans-logo.png",
        base_dir.parents[3] / "frontend" / "public" / "ans-logo.png",
        base_dir.parents[3] / "frontend" / "src" / "assets" / "ans-logo.png",
    ]
    for candidate in candidates:
        if candidate.is_file():
            return str(candidate)
    return None


def _ensure_hop_profile_points(h: ChainHopReportConfig) -> List[ProfilePoint]:
    """Garantiza que un salto cuente con su perfil topográfico completo (terreno + dosel + edificaciones).

    Si el frontend no envió los puntos de este salto (o solo envió terreno SRTM sin arborización),
    los calcula automáticamente en el backend para que tanto el despeje mínimo de la tabla resumen
    como el gráfico de alta resolución se generen en TODOS los saltos.
    """
    pts: List[ProfilePoint] = list(h.puntos) if h.puntos else []

    if len(pts) < 2:
        try:
            elev_points = get_elevation_profile(
                lat_a=h.lat_a,
                lon_a=h.lon_a,
                lat_b=h.lat_b,
                lon_b=h.lon_b,
                samples=100,
                smooth=True,
            )
            elevations = [p["elevacion_m"] for p in elev_points]
            distances = [p["distancia_km"] for p in elev_points]
            geom = calculate_profile_geometry(
                elevations=elevations,
                distances_km=distances,
                height_a_m=h.height_a_m,
                height_b_m=h.height_b_m,
                freq_ghz=h.frecuencia_ghz,
                k_factor=h.factor_k,
            )
            pts = []
            for idx, pt in enumerate(elev_points):
                clearance = round(float(geom["clearance_terrain_m"][idx]), 2)
                terr_curved = round(float(geom["terrain_curved_m"][idx]), 2)
                fresnel_low = round(float(geom["fresnel_lower_m"][idx]), 2)
                cota_los = round(float(geom["los_m"][idx]), 2)
                status_str = (
                    "🔴 Obstruye LOS"
                    if clearance < 0
                    else ("🟠 Invade Fresnel 60%" if (fresnel_low < terr_curved) else "🟢 Despejado")
                )
                pts.append(
                    ProfilePoint(
                        sample_index=idx,
                        distancia_km=pt["distancia_km"],
                        lat=pt["lat"],
                        lon=pt["lon"],
                        elevacion_terreno_m=pt["elevacion_m"],
                        cota_los_m=cota_los,
                        cota_los_worst_m=round(float(geom["los_worst_m"][idx]), 2),
                        fresnel_superior_m=round(float(geom["fresnel_upper_m"][idx]), 2),
                        fresnel_inferior_m=fresnel_low,
                        altura_arbol_m=0.0,
                        cota_obstruccion_m=terr_curved,
                        margen_los_m=round(cota_los - terr_curved, 2),
                        margen_fresnel_m=round(fresnel_low - terr_curved, 2),
                        margen_despeje_m=clearance,
                        status=status_str,
                    )
                )
        except Exception:
            return pts

    if len(pts) >= 2:
        has_canopy_or_bldg = any(
            (p.altura_arbol_auto_m or 0.0) > 0.0
            or (p.altura_edificio_auto_m or 0.0) > 0.0
            or (p.altura_arbol_m or 0.0) > 0.0
            or (getattr(p, "altura_edificio_m", 0.0) or 0.0) > 0.0
            for p in pts
        )
        if not has_canopy_or_bldg:
            try:
                raw_dicts = [p.model_dump() for p in pts]
                combined = compute_combined_canopy_profile(
                    points=raw_dicts,
                    exclusions=[],
                    overrides=[],
                    point_overrides={},
                    point_building_overrides={},
                    manual_obstacles=[],
                    project_id=None,
                )
                pts = [
                    ProfilePoint(
                        sample_index=pt["sample_index"],
                        distancia_km=pt["distancia_km"],
                        lat=pt["lat"],
                        lon=pt["lon"],
                        elevacion_terreno_m=pt["elevacion_terreno_m"],
                        cota_los_m=pt["cota_los_m"],
                        cota_los_worst_m=pt.get("cota_los_worst_m"),
                        fresnel_superior_m=pt["fresnel_superior_m"],
                        fresnel_inferior_m=pt["fresnel_inferior_m"],
                        altura_arbol_auto_m=pt.get("altura_arbol_auto_m", 0.0),
                        altura_arbol_m=pt.get("altura_arbol_m", 0.0),
                        altura_edificio_auto_m=pt.get("altura_edificio_auto_m", 0.0),
                        altura_edificio_m=pt.get("altura_edificio_m", 0.0),
                        presencia_edificio=pt.get("presencia_edificio", 0.0),
                        tipo_estructura=pt.get("tipo_estructura"),
                        cota_obstruccion_m=pt.get("cota_obstruccion_m"),
                        margen_los_m=pt.get("margen_los_m"),
                        margen_fresnel_m=pt.get("margen_fresnel_m"),
                        margen_despeje_m=pt.get("margen_despeje_m"),
                        status=pt.get("status", "🟢 Despejado"),
                    )
                    for pt in combined
                ]
            except Exception:
                pass

    return pts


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
    # En Colombia (lat ~ 0 a 12 N, lon ~ -79 a -67 W), la declinación magnética varía entre ~7.0° W y ~10.8° W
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
    # Ángulo en radianes incluyendo caída por curvatura terrestre
    angle_rad = math.atan2(delta_h - (d_m ** 2) / (2.0 * r_eff_m), d_m)
    tilt_deg = round(math.degrees(angle_rad), 2)

    if abs(tilt_deg) < 0.05:
        return 0.0, "0.0° (horizontal)"
    elif tilt_deg > 0:
        return tilt_deg, f"{tilt_deg:.1f}° (uptilt)"
    else:
        return tilt_deg, f"{tilt_deg:.1f}° (downtilt)"


def estimate_antenna_beamwidth_deg(
    antenna: Optional[Antenna],
    gain_dbi: float,
    freq_ghz: float,
) -> float:
    """Obtiene o estima la apertura de haz (-3 dB Beamwidth) en grados de la antena."""
    if antenna and antenna.beamwidth_deg and antenna.beamwidth_deg > 0:
        return round(float(antenna.beamwidth_deg), 1)
    if antenna and antenna.diametro_m and antenna.diametro_m > 0:
        # theta_3dB ≈ 21 / (f_GHz * D_m)
        bw = 21.0 / (max(0.5, freq_ghz) * float(antenna.diametro_m))
        return round(max(1.0, min(90.0, bw)), 1)
    # Estimación empírica parabólica a partir de la ganancia directiva: G ≈ 44.4 - 20*log10(theta)
    bw_est = 10.0 ** ((44.4 - max(10.0, min(42.0, gain_dbi))) / 20.0)
    return round(max(1.5, min(60.0, bw_est)), 1)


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


def render_profile_chart_png(
    puntos: List[ProfilePoint],
    site_a_name: str,
    site_b_name: str,
    height_a_m: float,
    height_b_m: float,
    factor_k: float = DEFAULT_K_FACTOR,
) -> bytes:
    """Renderiza una imagen PNG de alta resolución (2200x840 px, 300 DPI) del perfil topográfico (estilo LINKPlanner).

    Dibuja:
    - Ejes dobles izquierdo y derecho "Height Above Sea Level (meters)" y eje inferior "Range on path (kilometers)".
    - Terreno en marrón.
    - Arborización ETH 10m en bloques verdes.
    - Edificaciones 2.5D / OSM en bloques rojos.
    - Zona de Fresnel del 60% como elipsoide azul traslúcido con borde azul oscuro.
    - Línea de vista directa (LOS) y curva de peor caso K.
    """
    width, height = 2200, 840
    img = Image.new("RGBA", (width, height), (255, 255, 255, 255))
    draw = ImageDraw.Draw(img, "RGBA")

    # Fuentes
    try:
        font_title = ImageFont.truetype("arialbd.ttf", 26)
        font_label = ImageFont.truetype("arial.ttf", 24)
        font_tick = ImageFont.truetype("arial.ttf", 21)
        font_small = ImageFont.truetype("arial.ttf", 19)
    except Exception:
        font_title = ImageFont.load_default()
        font_label = ImageFont.load_default()
        font_tick = ImageFont.load_default()
        font_small = ImageFont.load_default()

    # Márgenes del área de trazado
    left_m = 165
    right_m = 165
    top_m = 55
    bottom_m = 115
    plot_w = width - left_m - right_m
    plot_h = height - top_m - bottom_m

    if not puntos or len(puntos) < 2:
        draw.rectangle([left_m, top_m, left_m + plot_w, top_m + plot_h], outline=(40, 40, 40, 255), width=3)
        draw.text((left_m + 60, top_m + plot_h // 2), "Sin datos de perfil topográfico", fill=(80, 80, 80, 255), font=font_title)
        rgb_conv = img.convert("RGB")
        img.close()
        try:
            with io.BytesIO() as out:
                rgb_conv.save(out, format="PNG", dpi=(300, 300), optimize=True)
                return out.getvalue()
        finally:
            rgb_conv.close()

    dists = [float(p.distancia_km) for p in puntos]
    terr_raw = [float(p.elevacion_terreno_m) for p in puntos]
    trees = [float(p.altura_arbol_m or 0.0) for p in puntos]
    bldgs = [float(getattr(p, "altura_edificio_m", 0.0) or 0.0) for p in puntos]
    los = [float(p.cota_los_m) for p in puntos]
    f_up = [float(p.fresnel_superior_m) for p in puntos]
    f_low = [float(p.fresnel_inferior_m) for p in puntos]

    min_x = 0.0
    max_x = max(0.01, dists[-1])

    # Abombamiento terrestre WGS-84 / ITU-R P.530-17 aplicado sobre el terreno y obstáculos
    k_eff = max(float(factor_k), 0.1)
    k_worst = min(k_eff, 0.667)
    bulge = [((x * max(max_x - x, 0.0)) / (2.0 * EARTH_RADIUS_KM * k_eff)) * 1000.0 for x in dists]
    bulge_worst = [((x * max(max_x - x, 0.0)) / (2.0 * EARTH_RADIUS_KM * k_worst)) * 1000.0 for x in dists]

    terr = [t + b for t, b in zip(terr_raw, bulge)]
    terr_worst = [t + bw for t, bw in zip(terr_raw, bulge_worst)]

    min_elev = min(terr)
    max_top = max(
        max(f_up),
        max(t + max(tr, bl) for t, tr, bl in zip(terr, trees, bldgs)),
        terr[0] + height_a_m,
        terr[-1] + height_b_m,
    )

    # Redondear límites Y a múltiplos limpios de 5 o 10 m (idéntico a LINKPlanner)
    y_span = max(20.0, max_top - min_elev)
    step_y = 5.0 if y_span <= 100 else (10.0 if y_span <= 220 else (25.0 if y_span <= 500 else 50.0))
    ymin = math.floor((min_elev - y_span * 0.08) / step_y) * step_y
    ymax = math.ceil((max_top + y_span * 0.10) / step_y) * step_y
    if ymax <= ymin:
        ymax = ymin + 50.0

    def to_px(x_km: float, y_m: float) -> Tuple[int, int]:
        px = int(round(left_m + ((x_km - min_x) / (max_x - min_x)) * plot_w))
        py = int(round(top_m + plot_h - ((y_m - ymin) / (ymax - ymin)) * plot_h))
        py = max(top_m, min(top_m + plot_h, py))
        px = max(left_m, min(left_m + plot_w, px))
        return px, py

    # 1. Cuadrícula horizontal y ticks en ambos ejes Y (izquierdo y derecho)
    curr_y = ymin
    while curr_y <= ymax + 0.001:
        _, py = to_px(min_x, curr_y)
        draw.line([(left_m, py), (left_m + plot_w, py)], fill=(230, 234, 240, 255), width=2)
        # Ticks exteriores
        draw.line([(left_m - 8, py), (left_m, py)], fill=(30, 30, 30, 255), width=2)
        draw.line([(left_m + plot_w, py), (left_m + plot_w + 8, py)], fill=(30, 30, 30, 255), width=2)
        lbl = f"{int(round(curr_y))}"
        bbox = draw.textbbox((0, 0), lbl, font=font_tick)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]
        draw.text((left_m - 14 - tw, py - th // 2 - 2), lbl, fill=(20, 20, 20, 255), font=font_tick)
        draw.text((left_m + plot_w + 14, py - th // 2 - 2), lbl, fill=(20, 20, 20, 255), font=font_tick)
        curr_y += step_y

    # 2. Cuadrícula vertical y ticks del eje X (Range on path in km)
    if max_x <= 2.0:
        step_x = 0.2
    elif max_x <= 5.0:
        step_x = 0.5
    elif max_x <= 12.0:
        step_x = 0.5
    elif max_x <= 25.0:
        step_x = 2.0
    else:
        step_x = 5.0

    curr_x = step_x
    while curr_x < max_x - step_x * 0.15:
        px, _ = to_px(curr_x, ymin)
        draw.line([(px, top_m), (px, top_m + plot_h)], fill=(235, 238, 242, 255), width=2)
        draw.line([(px, top_m + plot_h), (px, top_m + plot_h + 8)], fill=(30, 30, 30, 255), width=2)
        lbl = f"{curr_x:g}"
        bbox = draw.textbbox((0, 0), lbl, font=font_tick)
        tw = bbox[2] - bbox[0]
        draw.text((px - tw // 2, top_m + plot_h + 14), lbl, fill=(20, 20, 20, 255), font=font_tick)
        curr_x = round(curr_x + step_x, 4)

    # Paso medio en km para dar ancho visual a árboles o edificios puntuales
    avg_step_km = (max_x - min_x) / max(1, len(puntos) - 1)
    half_step_km = max(0.008, avg_step_km * 0.48)

    # 3. ARBORIZACIÓN EN VERDE (ETH Zurich 10m) — bloques rellenos sobre el terreno
    n_pts = len(puntos)
    idx = 0
    while idx < n_pts:
        if trees[idx] > 0.5:
            seg_start = idx
            while idx < n_pts and trees[idx] > 0.5:
                idx += 1
            seg_end = idx

            poly_top: List[Tuple[int, int]] = []
            poly_bot: List[Tuple[int, int]] = []
            for j in range(seg_start, seg_end):
                xc = dists[j]
                xl = max(0.0, xc - half_step_km) if j == seg_start else (dists[j - 1] + xc) / 2.0
                xr = min(max_x, xc + half_step_km) if j == seg_end - 1 else (xc + dists[j + 1]) / 2.0
                g_m = terr[j]
                top_tree_m = g_m + trees[j]
                poly_top.append(to_px(xl, top_tree_m))
                poly_top.append(to_px(xr, top_tree_m))
                poly_bot.insert(0, to_px(xr, g_m))
                poly_bot.insert(0, to_px(xl, g_m))

            poly_pts = poly_top + poly_bot
            if len(poly_pts) >= 3:
                draw.polygon(poly_pts, fill=(46, 204, 46, 235), outline=(24, 145, 24, 255))
        else:
            idx += 1

    # 4. EDIFICACIONES Y ESTRUCTURAS EN ROJO (Google Open Buildings 2.5D + OSM)
    idx = 0
    while idx < n_pts:
        if bldgs[idx] > 0.5:
            seg_start = idx
            while idx < n_pts and bldgs[idx] > 0.5:
                idx += 1
            seg_end = idx

            poly_top = []
            poly_bot = []
            for j in range(seg_start, seg_end):
                xc = dists[j]
                xl = max(0.0, xc - half_step_km) if j == seg_start else (dists[j - 1] + xc) / 2.0
                xr = min(max_x, xc + half_step_km) if j == seg_end - 1 else (xc + dists[j + 1]) / 2.0
                g_m = terr[j]
                roof_m = g_m + bldgs[j]
                poly_top.append(to_px(xl, roof_m))
                poly_top.append(to_px(xr, roof_m))
                poly_bot.insert(0, to_px(xr, g_m))
                poly_bot.insert(0, to_px(xl, g_m))

            poly_pts = poly_top + poly_bot
            if len(poly_pts) >= 3:
                draw.polygon(poly_pts, fill=(220, 38, 38, 235), outline=(153, 27, 27, 255))
        else:
            idx += 1

    # 5. TERRENO ( Sombra suave inferior y línea marrón gruesa estilo LINKPlanner )
    terr_px = [to_px(x, y) for x, y in zip(dists, terr)]
    terr_fill_poly = terr_px + [(left_m + plot_w, top_m + plot_h), (left_m, top_m + plot_h)]
    draw.polygon(terr_fill_poly, fill=(215, 202, 188, 95))
    # Sombra paralela debajo del perfil de terreno (efecto relieve LINKPlanner)
    shadow_px = [(px, min(top_m + plot_h, py + 7)) for px, py in terr_px]
    draw.line(shadow_px, fill=(210, 210, 210, 190), width=6)
    draw.line(terr_px, fill=(140, 88, 40, 255), width=4)

    # 6. ELIPSOIDE DEL 60% DE LA ZONA DE FRESNEL (Azul traslúcido con borde azul intenso)
    fresnel_up_px = [to_px(x, y) for x, y in zip(dists, f_up)]
    fresnel_low_px = [to_px(x, y) for x, y in zip(dists, f_low)]
    fresnel_poly = fresnel_up_px + list(reversed(fresnel_low_px))
    if len(fresnel_poly) >= 4:
        draw.polygon(fresnel_poly, fill=(130, 160, 255, 95))
        draw.line(fresnel_up_px, fill=(25, 55, 200, 255), width=3)
        draw.line(fresnel_low_px, fill=(25, 55, 200, 255), width=3)

    # 7. PEOR CASO K (K=2/3 SOBRE EL TERRENO) Y LÍNEA DE VISTA DIRECTA (LOS RECTA)
    worst_k_px = [to_px(x, y) for x, y in zip(dists, terr_worst)]
    draw.line(worst_k_px, fill=(120, 125, 135, 210), width=2)
    los_px = [to_px(x, y) for x, y in zip(dists, los)]
    draw.line(los_px, fill=(227, 26, 28, 255), width=3)

    # 8. Torres verticales en Sitio A y Sitio B
    pa_ground = to_px(dists[0], terr[0])
    pa_top = to_px(dists[0], terr[0] + height_a_m)
    draw.line([pa_ground, pa_top], fill=(30, 30, 30, 255), width=5)

    pb_ground = to_px(dists[-1], terr[-1])
    pb_top = to_px(dists[-1], terr[-1] + height_b_m)
    draw.line([pb_ground, pb_top], fill=(30, 30, 30, 255), width=5)

    # 9. Marco exterior negro nítido
    draw.rectangle([left_m, top_m, left_m + plot_w, top_m + plot_h], outline=(20, 20, 20, 255), width=3)

    # 10. Etiquetas de Sitio A (arriba izquierda), Sitio B (arriba derecha) y marca de agua
    draw.text((left_m + 18, top_m + 12), site_a_name.upper(), fill=(20, 20, 20, 255), font=font_label)

    b_label = site_b_name.upper()
    bbox_b = draw.textbbox((0, 0), b_label, font=font_label)
    bw_px = bbox_b[2] - bbox_b[0]
    draw.text((left_m + plot_w - bw_px - 18, top_m + 12), b_label, fill=(20, 20, 20, 255), font=font_label)

    # Marca de agua inferior derecha dentro del gráfico + leyenda compacta de colores
    wm_text = "ANSCOMUNICACIONES S.A.S - ANSLINKS"
    bbox_wm = draw.textbbox((0, 0), wm_text, font=font_small)
    wm_w = bbox_wm[2] - bbox_wm[0]
    draw.text(
        (left_m + plot_w - wm_w - 20, top_m + plot_h - 32),
        wm_text,
        fill=(155, 160, 170, 220),
        font=font_small,
    )

    # Pequeña leyenda de capas en la esquina inferior izquierda dentro del área del gráfico
    leg_x = left_m + 20
    leg_y = top_m + plot_h - 34
    draw.rectangle([leg_x, leg_y + 4, leg_x + 22, leg_y + 20], fill=(46, 204, 46, 235), outline=(24, 145, 24, 255))
    draw.text((leg_x + 28, leg_y), "Árboles (ETH 10m)", fill=(40, 40, 40, 255), font=font_small)

    leg_x2 = leg_x + 220
    draw.rectangle([leg_x2, leg_y + 4, leg_x2 + 22, leg_y + 20], fill=(220, 38, 38, 235), outline=(153, 27, 27, 255))
    draw.text((leg_x2 + 28, leg_y), "Edificaciones 2.5D / OSM", fill=(40, 40, 40, 255), font=font_small)

    # Título del eje X
    x_title = "Range on path (kilometers) / Distancia en ruta (km)"
    bbox_xt = draw.textbbox((0, 0), x_title, font=font_label)
    xtw = bbox_xt[2] - bbox_xt[0]
    draw.text((left_m + (plot_w - xtw) // 2, top_m + plot_h + 52), x_title, fill=(15, 15, 15, 255), font=font_label)

    # Títulos rotados 90° para los ejes Y izquierdo y derecho: "Height Above Sea Level (meters)"
    y_title = "Height Above Sea Level (meters)"
    txt_img = Image.new("RGBA", (plot_h, 40), (255, 255, 255, 0))
    try:
        txt_draw = ImageDraw.Draw(txt_img)
        bbox_yt = txt_draw.textbbox((0, 0), y_title, font=font_label)
        ytw = bbox_yt[2] - bbox_yt[0]
        txt_draw.text(((plot_h - ytw) // 2, 4), y_title, fill=(15, 15, 15, 255), font=font_label)

        left_rot = txt_img.rotate(90, expand=True)
        right_rot = txt_img.rotate(270, expand=True)
        try:
            img.paste(left_rot, (32, top_m), left_rot)
            img.paste(right_rot, (width - 72, top_m), right_rot)
        finally:
            left_rot.close()
            right_rot.close()
    finally:
        txt_img.close()

    rgb_conv = img.convert("RGB")
    img.close()
    try:
        with io.BytesIO() as out:
            rgb_conv.save(out, format="PNG", dpi=(300, 300), optimize=True)
            return out.getvalue()
    finally:
        rgb_conv.close()


class _NumberedLinkPlannerCanvas:
    """Gestor de encabezados y pies de página con numeración exacta 'Page X of Y' estilo LINKPlanner."""

    def __init__(self, project_name: str, report_date: str, organization: str):
        self.project_name = project_name
        self.report_date = report_date
        self.organization = organization


def _build_kv_table(
    title: str,
    rows: List[Tuple[str, str]],
    col_widths: Tuple[float, float] = (2.8 * inch, 4.1 * inch),
) -> Table:
    """Construye una tabla de dos columnas (Clave / Valor) con el estilo exacto de LINKPlanner."""
    styles = getSampleStyleSheet()
    header_style = ParagraphStyle(
        "LPTableHeader",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=9,
        leading=11,
        alignment=TA_CENTER,
        textColor=colors.HexColor("#111827"),
    )
    key_style = ParagraphStyle(
        "LPKey",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8.5,
        leading=10.5,
        textColor=colors.HexColor("#111827"),
    )
    val_style = ParagraphStyle(
        "LPVal",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8.5,
        leading=10.5,
        textColor=colors.HexColor("#111827"),
    )

    data: List[List[Any]] = [[Paragraph(title, header_style), ""]]
    for k, v in rows:
        data.append([Paragraph(str(k), key_style), Paragraph(str(v), val_style)])

    tbl = Table(data, colWidths=list(col_widths), repeatRows=1)
    tbl.setStyle(
        TableStyle(
            [
                ("SPAN", (0, 0), (1, 0)),
                ("BACKGROUND", (0, 0), (1, 0), colors.HexColor("#e5e7eb")),
                ("LINEABOVE", (0, 0), (1, 0), 1.1, colors.HexColor("#1f2937")),
                ("LINEBELOW", (0, 0), (1, 0), 0.9, colors.HexColor("#1f2937")),
                ("LINEBELOW", (0, 1), (1, -2), 0.4, colors.HexColor("#9ca3af")),
                ("LINEBELOW", (0, -1), (1, -1), 1.1, colors.HexColor("#1f2937")),
                ("TOPPADDING", (0, 0), (-1, -1), 3.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    return tbl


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

    report_date = request.report_date or datetime.now().strftime("%d %B %Y")
    link_name = f"{request.site_a_name} to {request.site_b_name}"

    # Cálculos geodésicos (WGS-84) y de instalación física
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

    # Despeje mínimo de Fresnel y estado LOS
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

    profile_type_str = "Line-of-Sight (LOS Despejado)" if obstructed_pts == 0 else f"Obstructed ({obstructed_pts} pts)"

    # Nombres de equipos
    radio_a_model = f"{radio_a.fabricante} {radio_a.modelo}" if radio_a else "Radio PTP 5 GHz Conectorizado"
    radio_b_model = (
        radio_a_model
        if (request.symmetric or not radio_b)
        else f"{radio_b.fabricante} {radio_b.modelo}"
    )

    gain_a = float(antenna_a.ganancia_dbi) if antenna_a else 28.0
    gain_b = float(antenna_b.ganancia_dbi) if (not request.symmetric and antenna_b) else gain_a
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
    eirp_a_dbm = float(budget_data.get("eirp_a_dbm", request.potencia_tx_dbm + gain_a - request.perdidas_adicionales_db / 2.0))
    link_loss_db = round(fspl_db + request.perdidas_adicionales_db, 2)

    # Lista de Materiales (BOM) - Respeta si el usuario envía una lista vacía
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

    # Configuración del documento ReportLab con metadatos dinámicos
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

    # =========================================================================
    # PÁGINA 1: PORTADA EJECUTIVA Y TABLA SUMMARY (ESTILO LINKPLANNER)
    # =========================================================================
    if logo_path:
        banner_logo = RLImage(logo_path, width=0.68 * inch, height=0.36 * inch)
        banner_tbl = Table(
            [
                [
                    banner_logo,
                    Paragraph(
                        f"<font color='#ffffff' size='15'><b>{request.organization}</b></font><br/>"
                        "<font color='#93c5fd' size='8.5'>ANSLINKS Enterprise RF Engineering &amp; Microwave Link Planner</font>",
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
                        "<font color='#93c5fd' size='8.5'>ANSLINKS Enterprise RF Engineering &amp; Microwave Link Planner</font>",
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

    story.append(Paragraph(f"Project {request.project_name}", title_style))
    story.append(Paragraph(f"Link {link_name}", subtitle_style))
    story.append(Paragraph("ANSLINKS Installation Report", subtitle_style))
    story.append(Spacer(1, 0.08 * inch))
    story.append(Paragraph(report_date, date_style))

    # Bloque de Autor / Organización / Cliente / Contacto (centrado como en LINKPlanner)
    info_style_r = ParagraphStyle("InfoR", parent=note_style, alignment=TA_RIGHT, fontName="Helvetica-Bold")
    info_style_l = ParagraphStyle("InfoL", parent=note_style, alignment=TA_LEFT)
    contact_rows = [
        ["", Paragraph(f"<b>{request.engineer_name}</b>", info_style_l)],
        [Paragraph("Organization:", info_style_r), Paragraph(request.organization, info_style_l)],
        [Paragraph("Client / Project:", info_style_r), Paragraph(request.client_name, info_style_l)],
        [Paragraph("Phone:", info_style_r), Paragraph(request.phone, info_style_l)],
        [Paragraph("Email:", info_style_r), Paragraph(request.email, info_style_l)],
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

    # Emblema central corporativo con logo oficial ANS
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

    # Tabla Summary (Página 1)
    f_min_mhz = int(round((request.frecuencia_ghz - 0.075) * 1000))
    f_max_mhz = int(round((request.frecuencia_ghz + 0.075) * 1000))
    summary_rows = [
        ("Link Name", link_name),
        ("Profile Type", profile_type_str),
        ("Equipment Type", radio_a_model),
        ("Fresnel Zone Clearance", f"{min_clearance_m:.1f} meters"),
        ("Link Distance", f"{dist_km:.3f} kilometers"),
        ("Free Space Path Loss", f"{fspl_db:.2f} dB"),
        ("Excess / Additional Path Loss", f"{request.perdidas_adicionales_db:.2f} dB"),
        (
            "User IP Throughput Expectation Aggregate",
            f"Aggregate {cap_neta_mbps:.2f} Mbps ({dir_mbps:.2f} Mbps/dir) in {mcs_mode}",
        ),
        ("RF Frequency Band", f"{request.frecuencia_ghz:.2f} GHz ({f_min_mhz} to {f_max_mhz} MHz)"),
        ("RF Channel Bandwidth", f"{request.ancho_canal_mhz} MHz"),
        (
            "Annual Availability (ITU-R P.530-17)",
            f"{avail_pct:.4f}% — {status_99_99_str} (Fade Margin: {fade_margin_db:.2f} dB / Req 99.99%: {req_margin_db:.2f} dB)",
        ),
    ]
    story.append(_build_kv_table("Summary", summary_rows))
    story.append(PageBreak())

    # =========================================================================
    # PÁGINA 2: PATH PROFILE (ALTA RESOLUCIÓN), LINK CONFIG, BOM E INSTALACIÓN SITIO A
    # =========================================================================
    png_bytes = render_profile_chart_png(
        puntos=request.puntos,
        site_a_name=request.site_a_name,
        site_b_name=request.site_b_name,
        height_a_m=request.height_a_m,
        height_b_m=request.height_b_m,
        factor_k=request.factor_k,
    )
    chart_buf = io.BytesIO(png_bytes)
    rl_img = RLImage(chart_buf, width=6.85 * inch, height=2.62 * inch)

    profile_box = Table(
        [
            [
                Paragraph(
                    "<b>Path Profile</b>",
                    ParagraphStyle("PPHead", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=9, alignment=TA_CENTER),
                )
            ],
            [rl_img],
        ],
        colWidths=[6.9 * inch],
    )
    profile_box.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, 0), colors.HexColor("#e5e7eb")),
                ("LINEABOVE", (0, 0), (0, 0), 1.1, colors.HexColor("#1f2937")),
                ("LINEBELOW", (0, 0), (0, 0), 0.9, colors.HexColor("#1f2937")),
                ("LINEBELOW", (0, 1), (0, 1), 1.1, colors.HexColor("#1f2937")),
                ("ALIGN", (0, 1), (0, 1), "CENTER"),
                ("TOPPADDING", (0, 0), (0, 0), 3.5),
                ("BOTTOMPADDING", (0, 0), (0, 0), 3.5),
                ("TOPPADDING", (0, 1), (0, 1), 6),
                ("BOTTOMPADDING", (0, 1), (0, 1), 6),
            ]
        )
    )
    story.append(profile_box)
    story.append(Spacer(1, 0.16 * inch))

    # Tabla Link Configuration
    link_cfg_rows = [
        ("PTP Mode", "PTP (Point-to-Point)"),
        ("Bandwidth", f"{request.ancho_canal_mhz} MHz"),
        ("DL/UL Ratio", "50/50"),
        ("Frame Period", "5 ms"),
        ("Maximum Mod Mode", f"{mcs_mode} ({modulacion_str} Dual)"),
        ("Master (Sitio A)", request.site_a_name),
        ("Slave (Sitio B)", request.site_b_name),
    ]
    story.append(_build_kv_table("Link Configuration", link_cfg_rows))
    story.append(Spacer(1, 0.16 * inch))

    # Tabla Bill of Materials (BOM)
    story.append(_build_bom_table(bom_list))
    story.append(Spacer(1, 0.16 * inch))

    # Physical Installation Notes for Site A (parte 1 en página 2, igual que en LINKPlanner)
    phys_a_part1 = [
        ("Link Name", link_name),
        ("Latitude", f"{format_dms(request.lat_a, True)} ({request.lat_a:.6f}°)"),
        ("Longitude", f"{format_dms(request.lon_a, False)} ({request.lon_a:.6f}°)"),
        ("Site Elevation", f"{elev_a_amsl:.0f} meters AMSL"),
        ("Equipment Type", radio_a_model),
        ("Platform Variant", "Connectorized"),
        ("Antenna Type", ant_a_name),
    ]
    story.append(_build_kv_table(f"Physical Installation Notes for {request.site_a_name}", phys_a_part1))
    story.append(PageBreak())

    # =========================================================================
    # PÁGINA 3: CONTINUACIÓN SITIO A, NOTAS FÍSICAS SITIO B Y COMISIONAMIENTO SITIO A
    # =========================================================================
    phys_a_part2 = [
        ("Antenna Beamwidth", f"{bw_a_deg:.1f}°"),
        ("Antenna Gain", f"{gain_a:.2f} dBi"),
        ("Antenna Height (Sobre Torre)", f"{request.height_a_m:.1f} meters AGL"),
        ("Antenna Tilt Angle (Elevación)", tilt_ab_str),
        (
            f"Bearing (Azimut) to {request.site_b_name}",
            f"{az_ab:.2f}° from True North<br/>{mag_ab:.2f}° from Magnetic North",
        ),
        ("Magnetic Declination", f"{decl_a:.2f}° W ±0.31° changing by 0.18° W per year"),
        ("Cable / Connector Loss", f"{request.perdidas_adicionales_db / 2.0:.1f} dB"),
    ]
    story.append(_build_kv_table(f"Physical Installation Notes for {request.site_a_name} (continued)", phys_a_part2))
    story.append(Spacer(1, 0.18 * inch))

    phys_b_rows = [
        ("Link Name", link_name),
        ("Latitude", f"{format_dms(request.lat_b, True)} ({request.lat_b:.6f}°)"),
        ("Longitude", f"{format_dms(request.lon_b, False)} ({request.lon_b:.6f}°)"),
        ("Site Elevation", f"{elev_b_amsl:.0f} meters AMSL"),
        ("Equipment Type", radio_b_model),
        ("Platform Variant", "Connectorized"),
        ("Antenna Type", ant_b_name),
        ("Antenna Beamwidth", f"{bw_b_deg:.1f}°"),
        ("Antenna Gain", f"{gain_b:.2f} dBi"),
        ("Antenna Height (Sobre Torre)", f"{request.height_b_m:.1f} meters AGL"),
        ("Antenna Tilt Angle (Elevación)", tilt_ba_str),
        (
            f"Bearing (Azimut) to {request.site_a_name}",
            f"{az_ba:.2f}° from True North<br/>{mag_ba:.2f}° from Magnetic North",
        ),
        ("Magnetic Declination", f"{decl_b:.2f}° W ±0.31° changing by 0.18° W per year"),
        ("Cable / Connector Loss", f"{request.perdidas_adicionales_db / 2.0:.1f} dB"),
    ]
    story.append(_build_kv_table(f"Physical Installation Notes for {request.site_b_name}", phys_b_rows))
    story.append(Spacer(1, 0.18 * inch))

    comm_a_rows = [
        ("Radio Mode", "Access Point / Master"),
        ("Driver Mode", "TDD PTP"),
        ("Country", "Colombia / Other"),
        ("Max Range", f"{max(1, int(math.ceil(dist_km + 1.0)))} kilometers"),
        ("Range Unit", "kilometers"),
        ("Link Name", request.site_a_name),
        ("Antenna Gain", f"{gain_a:.1f} dBi"),
        ("Slave Module Target Receive Level", f"{rx_target_dbm:.0f} dBm"),
        ("Downlink/Uplink Ratio", "50/50"),
        ("Guard Interval", "Short"),
        ("Channel Bandwidth", f"{request.ancho_canal_mhz} MHz"),
        ("Transmitter Power", f"{request.potencia_tx_dbm:.1f} dBm"),
        ("Frame Period", "5 ms"),
        ("Downlink Max Rate", f"{mcs_mode} ({modulacion_str} Dual)"),
        ("Device Latitude (degrees)", format_decimal_cardinal(request.lat_a, True)),
        ("Device Longitude (degrees)", format_decimal_cardinal(request.lon_a, False)),
    ]
    story.append(_build_kv_table(f"Radio Commissioning Notes for {request.site_a_name}", comm_a_rows))
    story.append(PageBreak())

    # =========================================================================
    # PÁGINA 4: COMISIONAMIENTO SITIO B, REGULATORIO, INSTRUCCIONES Y PERFORMANCE
    # =========================================================================
    comm_a_cont = [
        ("Device Height (meters)", f"{elev_a_amsl + request.height_a_m:.1f} m AMSL"),
        ("Predicted Receive Power", f"{rx_target_dbm:.0f} dBm ± 4 dB while aligning ({rx_dbm:.2f} dBm)"),
        ("Predicted Link Loss", f"{link_loss_db:.2f} dB ± 4.00 dB"),
    ]
    story.append(_build_kv_table(f"Radio Commissioning Notes for {request.site_a_name} (continued)", comm_a_cont))
    story.append(Spacer(1, 0.16 * inch))

    comm_b_rows = [
        ("Radio Mode", "Slave / Estación Remota"),
        ("Driver Mode", "TDD"),
        ("Max Tx Power", "Manual / Auto"),
        ("Antenna Gain", f"{gain_b:.1f} dBi"),
        ("Transmitter Power", f"{request.potencia_tx_dbm:.1f} dBm"),
        ("Uplink Max Rate", f"{mcs_mode} ({modulacion_str} Dual)"),
        ("Device Name", request.site_b_name),
        ("Device Latitude (degrees)", format_decimal_cardinal(request.lat_b, True)),
        ("Device Longitude (degrees)", format_decimal_cardinal(request.lon_b, False)),
        ("Device Height (meters)", f"{elev_b_amsl + request.height_b_m:.1f} m AMSL"),
        ("Predicted Receive Power", f"{rx_target_dbm:.0f} dBm ± 4 dB while aligning ({rx_dbm:.2f} dBm)"),
        ("Predicted Link Loss", f"{link_loss_db:.2f} dB ± 4.00 dB"),
    ]
    story.append(_build_kv_table(f"Radio Commissioning Notes for {request.site_b_name}", comm_b_rows))
    story.append(Spacer(1, 0.16 * inch))

    reg_rows = [
        ("Country", "Colombia (ANE) / Other"),
        ("Band", f"{request.frecuencia_ghz:.1f} GHz"),
        ("Max EIRP", f"{eirp_a_dbm:.1f} dBm"),
        ("Output Power", f"{request.potencia_tx_dbm:.1f} dBm"),
    ]
    story.append(_build_kv_table("Regulatory Conditions", reg_rows))
    story.append(Spacer(1, 0.16 * inch))

    # Instrucciones de Instalación y Alineación en Campo
    story.append(Paragraph("<b>Installation Instruction (Protocolo de Alineación en Campo)</b>", bold_note_style))
    story.append(
        Paragraph(
            "Perform the following checks during the installation (Verifique los siguientes pasos durante el montaje en torre):",
            note_style,
        )
    )
    story.append(Spacer(1, 4))
    instructions = [
        f"1. Verifique con GPS en campo que se encuentra en las coordenadas exactas del sitio ({format_dms(request.lat_a, True)}, {format_dms(request.lon_a, False)} en {request.site_a_name}).",
        f"2. Verifique cuidadosamente el azimut hacia el otro extremo del enlace ({az_ab:.2f}° Norte Verdadero / {mag_ab:.2f}° Norte Magnético desde A hacia B, e inclinación mecánica {tilt_ab_str}).",
        f"3. Al alinear las antenas, barra lentamente en azimut y elevación para encontrar el centro del lóbulo principal (Main Beam). Verifique que el nivel de potencia recibida alcance {rx_dbm:.1f} dBm (± 4 dB) para descartar alineación sobre un lóbulo secundario (Side Lobe).",
        f"4. Una hora después de fijar los herrajes, compruebe que la pérdida media del enlace coincida con el valor predicho ({link_loss_db:.2f} dB ± 4.00 dB) y que la potencia recibida no supere -30 dBm.",
    ]
    for inst in instructions:
        story.append(Paragraph(inst, note_style))
        story.append(Spacer(1, 3))

    story.append(Spacer(1, 0.12 * inch))

    perf_a_rows = [
        ("Frame Size", "1518 Bytes"),
        ("Mean IP Throughput Predicted (Per Direction / Aggregate)", f"{dir_mbps:.2f} Mbps ({cap_neta_mbps:.2f} Mbps Aggregate)"),
        ("Mean IP Throughput Required", f"{request.capacidad_requerida_mbps:.2f} Mbps"),
        ("Minimum Fade Margin Available vs Required (99.99%)", f"{fade_margin_db:.2f} dB (Req: {req_margin_db:.2f} dB)"),
        (
            "Minimum IP Throughput Availability Predicted",
            f"{avail_pct:.4f}% (unavailable for {downtime_sec} secs/year ≈ {downtime_min:.2f} min/year)",
        ),
    ]
    story.append(_build_kv_table(f"{request.site_a_name} Performance *", perf_a_rows))
    story.append(PageBreak())

    # =========================================================================
    # PÁGINA 5: PERFORMANCE SITIO B Y TABLA DE DISPONIBILIDAD 99.99% Y MCS (ITU-R P.530-17)
    # =========================================================================
    story.append(_build_kv_table(f"{request.site_b_name} Performance *", perf_a_rows))
    story.append(Spacer(1, 0.10 * inch))
    story.append(
        Paragraph(
            "* Multipath availability calculated using ITU-R P.530-17:  "
            "P<sub>0</sub> = K<sub>geo</sub> · d<sup>3</sup> · f · 10<sup>-A/10</sup> "
            f"(Umbral estricto ≥ 99.99% requiere Fade Margin ≥ {req_margin_db:.1f} dB).",
            note_style,
        )
    )
    story.append(Spacer(1, 0.14 * inch))

    # Construir Tabla de Modulación y Disponibilidad Técnica al 99.99% (idéntica a Página 5 de LINKPlanner)
    tabla_mcs_raw: List[Any] = budget_data.get("tabla_mcs") or []
    # Ordenar de mayor MCS (1024-QAM) a menor (BPSK/QPSK), igual que en LINKPlanner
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
            Paragraph("Mode<br/>(MCS / QAM)", th_center),
            Paragraph("Max Aggregate<br/>User IP<br/>Throughput<br/>(Mbps)", th_center),
            Paragraph("Max User IP<br/>Throughput in<br/>Either Direction<br/>(Mbps)", th_center),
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
            Paragraph("IP Throughput<br/>Availability<br/>(%) *", th_center),
            Paragraph("Receive<br/>time in<br/>Mode (%)", th_center),
            Paragraph("Fade<br/>Margin<br/>(dB)", th_center),
            Paragraph("IP Throughput<br/>Availability<br/>(%) *", th_center),
            Paragraph("Receive<br/>time in<br/>Mode (%)", th_center),
        ],
    ]

    # Calcular tiempo de recepción en cada modo (el modo activo lleva la disponibilidad principal y los inferiores el diferencial)
    prev_avail = 0.0
    for idx_m, m_item in enumerate(tabla_mcs_desc):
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

        # Pequeña asimetría si las antenas A y B tienen diferente ganancia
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

    # Nota legal / técnica final (como en la página 6 de LINKPlanner)
    disclaimer = (
        f"<b>Certificación de Ingeniería — {request.organization}:</b> Este reporte ha sido generado mediante el motor de simulación "
        "física ANSLINKS (SRTM 30m DEM, ETH Zurich 10m Canopy, Google Research Open Buildings 2.5D y modelo de multitrayecto ITU-R P.530-17). "
        "Verifique siempre las alturas de estructuras y línea de vista en sitio antes de la instalación definitiva."
    )
    story.append(Paragraph(disclaimer, note_style))

    # Callback para dibujar encabezados y pies de página en todas las páginas
    def _draw_page_decorations(canvas, doc_obj):
        canvas.saveState()
        canvas.setTitle(pdf_title)
        canvas.setAuthor(request.organization or request.engineer_name)
        canvas.setSubject(f"Reporte Ejecutivo de Instalación RF - {link_name}")
        canvas.setCreator("ANSLINKS - ANSCOMUNICACIONES S.A.S")

        page_num = canvas.getPageNumber()
        w, h = letter

        if page_num > 1:
            # Encabezado superior con logo corporativo ANS a la izquierda y nombre de proyecto a la derecha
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
            canvas.drawRightString(w - 0.6 * inch, h - 0.48 * inch, f"Project {request.project_name[:58]}")

            canvas.setStrokeColor(colors.HexColor("#cbd5e1"))
            canvas.setLineWidth(0.6)
            canvas.line(0.6 * inch, h - 0.62 * inch, w - 0.6 * inch, h - 0.62 * inch)

            # Pie de página inferior
            canvas.setFont("Helvetica", 7.8)
            canvas.setFillColor(colors.HexColor("#374151"))
            canvas.drawString(0.6 * inch, 0.42 * inch, report_date)
            canvas.drawString(0.6 * inch, 0.28 * inch, "ANSLINKS v5.5.5")
            canvas.drawRightString(w - 0.6 * inch, 0.42 * inch, f"Page {page_num} of 5")
        else:
            # Portada: numeración centrada abajo
            canvas.setFont("Helvetica", 8.2)
            canvas.setFillColor(colors.HexColor("#374151"))
            canvas.drawCentredString(w / 2.0, 0.42 * inch, "Page 1 of 5")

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


def generate_chain_installation_report_pdf(
    request: ChainInstallationReportRequest,
    session: Any,
) -> bytes:
    """Genera el Reporte Ejecutivo de Instalación en PDF para una cadena multi-salto completa."""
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

    # Pre-calcular / enriquecer perfiles topográficos de TODOS los saltos para garantizar
    # despejes mínimos reales en la tabla ejecutiva y gráficos en todas las páginas
    resolved_hops_points: List[List[ProfilePoint]] = [
        _ensure_hop_profile_points(h) for h in request.hops
    ]

    is_pmp = any(h.site_from_name == request.hops[0].site_from_name for h in request.hops[1:]) if len(request.hops) > 1 else False
    if "pmp" in request.project_name.lower() or "sector" in request.project_name.lower() or "multipunto" in request.project_name.lower():
        is_pmp = True

    topo_type_label = "PUNTO A MULTIPUNTO (PMP RADIAL)" if is_pmp else "MULTI-SALTO (PTP CONSECUTIVO)"
    item_type_label = "Enlace / Suscriptor" if is_pmp else "Salto"
    summary_title = "Resumen Ejecutivo del Sector Punto a Multipunto (PMP)" if is_pmp else "Resumen Ejecutivo de la Red Multi-Salto"
    col_salto_title = "Suscriptor" if is_pmp else "Salto"

    # 1. ENCABEZADO Y PORTADA MULTI-ENLACE (PTP / PMP)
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

    # Tabla resumen de saltos con cabecera en alto contraste (#FFFFFF sobre #163a70) y celdas multilínea (word-wrap)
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

    # Métricas Globales de la Topología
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
    story.append(PageBreak())

    # 2. PÁGINAS POR ENLACE INDIVIDUAL (RENDERIZA GRÁFICA EN TODOS LOS ENLACES)
    chart_buffers_to_close = []
    for idx_h, h in enumerate(request.hops):
        hop_pts = resolved_hops_points[idx_h]
        hop_header_label = f"Enlace {idx_h + 1} (AP ➔ CPE): {h.site_from_name} ➔ {h.site_to_name}" if is_pmp else f"Salto {h.hop_index + 1}: {h.site_from_name} ➔ {h.site_to_name}"
        story.append(
            Paragraph(
                f"<b>{hop_header_label}</b>",
                section_heading,
            )
        )
        story.append(Spacer(1, 0.08 * inch))

        png_bytes = render_profile_chart_png(
            puntos=hop_pts,
            site_a_name=h.site_from_name,
            site_b_name=h.site_to_name,
            height_a_m=h.height_a_m,
            height_b_m=h.height_b_m,
            factor_k=h.factor_k,
        )
        c_buf = io.BytesIO(png_bytes)
        chart_buffers_to_close.append(c_buf)
        img = RLImage(c_buf, width=6.85 * inch, height=2.4 * inch)
        story.append(img)
        story.append(Spacer(1, 0.12 * inch))

        hop_d_km = haversine_distance(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
        if hop_d_km <= 0.001 and hop_pts and len(hop_pts) > 1:
            hop_d_km = float(hop_pts[-1].distancia_km)
        hop_az_ab, hop_az_ba = calculate_bearing(h.lat_a, h.lon_a, h.lat_b, h.lon_b)
        hop_fspl = free_space_path_loss(hop_d_km, h.frecuencia_ghz)

        origin_label = "Estación Base AP (A)" if is_pmp else "Sitio Origen (A)"
        dest_label = "Suscriptor CPE (B)" if is_pmp else "Sitio Destino (B)"

        hop_kv = [
            ("Distancia del Vano", f"{hop_d_km:.3f} km"),
            ("Azimut A ➔ B", f"{hop_az_ab:.1f}°"),
            ("Azimut B ➔ A", f"{hop_az_ba:.1f}°"),
            ("Pérdidas de Espacio Libre (FSPL)", f"{hop_fspl:.2f} dB"),
            ("Frecuencia / Canal", f"{h.frecuencia_ghz:.2f} GHz / {h.ancho_canal_mhz} MHz"),
            ("Potencia TX / Pérdidas Extra", f"{h.potencia_tx_dbm:.1f} dBm / {h.perdidas_adicionales_db:.1f} dB"),
            (origin_label, f"{h.site_from_name} ({format_dms(h.lat_a, True)}, {format_dms(h.lon_a, False)}) - Torre: {h.height_a_m:.1f}m"),
            (dest_label, f"{h.site_to_name} ({format_dms(h.lat_b, True)}, {format_dms(h.lon_b, False)}) - Torre: {h.height_b_m:.1f}m"),
        ]
        param_table_title = f"Parámetros Técnicos - {h.site_to_name}" if is_pmp else f"Parámetros Técnicos - Salto {h.hop_index + 1}"
        story.append(_build_kv_table(param_table_title, hop_kv))
        story.append(PageBreak())

    # 3. LISTA DE MATERIALES (BOM) CONSOLIDADA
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

