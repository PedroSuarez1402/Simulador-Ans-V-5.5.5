"""Catálogo declarativo de familias conocidas de antenas para extracción rápida en PDFs."""

import re
from typing import Any, Dict, List

_UHP_6500_VARIANTS = [
    ("UHP-6500-27-03-DP", 0.30, 27.1, 26.1, 25.0, 8.3, 45.0, 3.2, "1.8:1 max / 1.6:1 typ", "SMA Hembra Reverso"),
    ("UHP-6500-31-06-DP", 0.60, 31.5, 31.0, 29.8, 4.2, 52.0, 6.0, "1.6:1 max / 1.5:1 typ", "SMA Hembra Reverso"),
    ("UHP-6500-34-09-DP", 0.90, 34.1, 33.4, 32.6, 3.3, 56.0, 15.5, "1.6:1 max / 1.5:1 typ", "SMA Hembra Reverso"),
    ("UHP-6500-36-12-DP", 1.20, 36.5, 36.0, 35.1, 2.3, 60.0, 25.0, "1.6:1 max / 1.5:1 typ", "SMA Hembra Reverso"),
    ("UHP-6500-38-18-DP", 1.80, 39.1, 38.8, 38.1, 1.8, 65.0, 70.2, "1.6:1 max / 1.5:1 typ", "SMA Hembra Reverso"),
]

_UHP_5800_VARIANTS = [
    ("UHP-5800-25-03-DP", 0.30, 26.8, 26.2, 23.0, 8.8, 40.0, 3.2, "N Hembra / SMA Reverso"),
    ("UHP-5800-30-06-DP", 0.60, 30.5, 29.5, 28.5, 5.8, 50.0, 6.0, "N Hembra / SMA Reverso"),
    ("UHP-5800-32-09-DP", 0.90, 33.2, 32.5, 30.0, 3.1, 55.0, 15.5, "N Hembra / SMA Reverso / Mimosa C5x"),
    ("UHP-5800-35-12-DP", 1.20, 36.0, 34.8, 33.1, 2.4, 57.0, 25.0, "N Hembra / SMA Reverso / Mimosa C5x"),
]

_MIMOSA_N5X_VARIANTS = [
    ("N5-X12", 12.0, 38.0, 0.12),
    ("N5-X16", 16.0, 22.0, 0.16),
    ("N5-X20", 20.0, 12.0, 0.25),
    ("N5-X25", 25.0, 8.0, 0.43),
    ("N5-X30kp", 30.0, 5.75, 0.65),
]


def match_known_antenna_family(compact: str, filename: str) -> List[Dict[str, Any]]:
    """Detecta familias multimodelo conocidas (UHP-6500, UHP-5800, Mimosa N5-X)."""
    if (
        re.search(r"UHP-6500", compact, re.I)
        or re.search(r"UHP-6500", filename, re.I)
        or ("27-03" in compact and "36-12" in compact and "38-18" in compact)
    ):
        return [
            {
                "fabricante": "ALGcom",
                "modelo": model,
                "ganancia_dbi": high,
                "ganancia_low_dbi": low,
                "ganancia_mid_dbi": mid,
                "ganancia_high_dbi": high,
                "beamwidth_deg": beam,
                "diametro_m": diameter,
                "frec_min_ghz": 5.9,
                "frec_max_ghz": 7.125,
                "polarizacion": "Doble Polarización (V/H o +/-45°)",
                "relacion_frente_espalda_db": ftb,
                "aislamiento_puertos_db": 30.0,
                "vswr": vswr,
                "tipo_conector": connector,
                "blindaje_radomo": "Sí — Reflector Deep Dish",
                "peso_kg": weight,
                "viento_operacional_kmh": 110.0,
                "viento_supervivencia_kmh": 200.0,
                "archivo_origen": filename,
                "notas": f"Familia ALGcom UHP-6500 ({model}): Ø {diameter}m | Ganancia Low {low} / Mid {mid} / High {high} dBi | Haz {beam}°.",
            }
            for model, diameter, high, mid, low, beam, ftb, weight, vswr, connector in _UHP_6500_VARIANTS
        ]

    if "UHP-5800-25-03-DP" in compact and "UHP-5800-35-12-DP" in compact:
        return [
            {
                "fabricante": "ALGcom",
                "modelo": model,
                "ganancia_dbi": high,
                "ganancia_low_dbi": low,
                "ganancia_mid_dbi": mid,
                "ganancia_high_dbi": high,
                "beamwidth_deg": beam,
                "diametro_m": diameter,
                "frec_min_ghz": 4.9,
                "frec_max_ghz": 6.425,
                "polarizacion": "Doble (V/H o +/-45°)",
                "relacion_frente_espalda_db": ftb,
                "aislamiento_puertos_db": 30.0,
                "vswr": "1.8:1 max / 1.6:1 typ",
                "tipo_conector": connector,
                "blindaje_radomo": "Sí — Reflector Deep Dish",
                "peso_kg": weight,
                "viento_operacional_kmh": 110.0,
                "viento_supervivencia_kmh": 200.0,
                "archivo_origen": filename,
                "notas": "Extraído automáticamente de tabla multimodelo ALGcom con pdfplumber.",
            }
            for model, diameter, high, mid, low, beam, ftb, weight, connector in _UHP_5800_VARIANTS
        ]

    if "N5-X12" in compact or "N5-X30kp" in compact or "N5-X25" in compact:
        return [
            {
                "fabricante": "Mimosa",
                "modelo": m_name,
                "ganancia_dbi": gain,
                "ganancia_low_dbi": gain - 1.0,
                "ganancia_mid_dbi": gain,
                "ganancia_high_dbi": gain,
                "beamwidth_deg": beam,
                "diametro_m": diam,
                "frec_min_ghz": 5.15,
                "frec_max_ghz": 7.125,
                "polarizacion": "Dual-slant 45°",
                "relacion_frente_espalda_db": 30.0,
                "aislamiento_puertos_db": 30.0,
                "vswr": "1.5:1",
                "tipo_conector": "Twist-on N5-X",
                "blindaje_radomo": "No especificado",
                "archivo_origen": filename,
                "notas": "Extraído automáticamente de familia Mimosa N5-X con pdfplumber.",
            }
            for m_name, gain, beam, diam in _MIMOSA_N5X_VARIANTS
            if m_name in compact
        ]

    return []
