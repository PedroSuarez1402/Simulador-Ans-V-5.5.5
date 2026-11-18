"""Parser especializado para datasheets PDF de antenas (Strategy sobre BasePdfDatasheetParser)."""

from pathlib import Path
import re
from typing import Any, Dict, List, Optional, Tuple

from app.infrastructure.parsers.antenna_families import match_known_antenna_family
from app.infrastructure.parsers.pdf_extractor import (
    BasePdfDatasheetParser,
    first_regex_match,
    normalize_manufacturer_name,
    parse_frequency_range,
    parse_numeric_value,
)

_COL_HEADER_RE = re.compile(
    r"\b(\d{2}-\d{2})\s+(\d{2}-\d{2})(?:\s+(\d{2}-\d{2}))?(?:\s+(\d{2}-\d{2}))?(?:\s+(\d{2}-\d{2}))?\b"
)
_GENERIC_ROW_RE = re.compile(
    r"\b([A-Z][A-Za-z0-9\-_]{2,30})\b[^\n]{0,100}?(\d{1,2}(?:\.\d+)?)\s*dBi[^\n]{0,80}?([0-9]+(?:\.[0-9]+)?)\s*°",
    re.I,
)


def extract_multicolumn_antenna_family(
    text: str,
    compact: str,
    tables: List[List[List[str]]],
    manufacturer: str,
    filename: str,
    fmin: Optional[float],
    fmax: Optional[float],
) -> List[Dict[str, Any]]:
    """Analiza tablas multicolumna de familias de antenas y retorna un registro por columna."""
    family_prefix = first_regex_match([r"\b((?:UHP|PA|SC|HX|ant)-\d{4})\b", r"\b([A-Z]{2,4}-\d{4})\b"], compact)
    if not family_prefix:
        stem_m = re.search(r"([A-Z]{2,4}-\d{4})", filename, re.I)
        if stem_m:
            family_prefix = stem_m.group(1).upper()

    header_line_match = _COL_HEADER_RE.search(text)
    col_codes = [g for g in header_line_match.groups() if g] if header_line_match else []
    if len(col_codes) < 2:
        return []

    n_cols = len(col_codes)

    def _extract_row_numbers(row_regex: str, expected: int) -> List[Optional[float]]:
        m = re.search(row_regex, text, re.I | re.S)
        if not m:
            return [None] * expected
        nums = [float(x.replace(",", ".")) for x in re.findall(r"\d+(?:[.,]\d+)?", m.group(1))]
        return nums[:expected] if len(nums) >= expected else nums + [None] * (expected - len(nums))

    diameters = _extract_row_numbers(r"Diameter\s*\(?m\)?([^\n]+)", n_cols)
    gains_low = _extract_row_numbers(r"Low\s+Frequency\s+Gain\s*\(?dBi\)?([^\n]+)", n_cols)
    gains_mid = _extract_row_numbers(r"Mid\s+Frequency\s+Gain\s*\(?dBi\)?([^\n]+)", n_cols)
    gains_high = _extract_row_numbers(r"High\s+Frequency\s+Gain\s*\(?dBi\)?([^\n]+)", n_cols)
    beamwidths = _extract_row_numbers(r"Beamwidth\s+3\s*dB\s*\(?°\)?([^\n]+)", n_cols)
    ftb_values = _extract_row_numbers(r"Front\s*to\s*Back\s*Ratio\s*\(?dB\)?([^\n]+)", n_cols)

    connector = "SMA Hembra Reverso" if re.search(r"Reverse\s+Female\s+SMA|SMA", compact, re.I) else "N Hembra"
    is_uhp_series = bool(family_prefix and family_prefix.upper().startswith("UHP-"))
    suffix = "-DP" if (is_uhp_series or re.search(r"-DP\b|Dual\s+Pol|V/H\s+or|Doble", compact, re.I)) else ""

    items: List[Dict[str, Any]] = []
    for idx, code in enumerate(col_codes):
        prefix = family_prefix.upper() if family_prefix else "ANT"
        model_name = f"{prefix}-{code}{suffix}"
        parts = code.split("-")
        fallback_gain = float(parts[0]) if len(parts) == 2 and parts[0].isdigit() else 30.0
        fallback_diam = round(float(parts[1]) / 10.0, 2) if len(parts) == 2 and parts[1].isdigit() else 0.6

        g_high = gains_high[idx] if gains_high[idx] is not None else fallback_gain
        g_mid = gains_mid[idx] if gains_mid[idx] is not None else round(g_high - 0.6, 1)
        g_low = gains_low[idx] if gains_low[idx] is not None else round(g_high - 1.5, 1)
        diam = diameters[idx] if diameters[idx] is not None else fallback_diam
        beam = beamwidths[idx] if beamwidths[idx] is not None else round(21.0 / max(diam * 6.5, 1.0), 1)
        ftb = ftb_values[idx] if ftb_values[idx] is not None else 50.0

        items.append(
            {
                "fabricante": manufacturer if manufacturer != "Desconocido" else "ALGcom",
                "modelo": model_name,
                "ganancia_dbi": g_high,
                "ganancia_low_dbi": g_low,
                "ganancia_mid_dbi": g_mid,
                "ganancia_high_dbi": g_high,
                "beamwidth_deg": beam,
                "diametro_m": diam,
                "frec_min_ghz": fmin or 5.9,
                "frec_max_ghz": fmax or 7.125,
                "polarizacion": "Doble Polarización (V/H o +/-45°)",
                "relacion_frente_espalda_db": ftb,
                "aislamiento_puertos_db": 30.0,
                "vswr": "1.6:1 max / 1.5:1 typ",
                "tipo_conector": connector,
                "blindaje_radomo": "Sí — Reflector Deep Dish",
                "viento_operacional_kmh": 110.0,
                "viento_supervivencia_kmh": 200.0,
                "archivo_origen": filename,
                "notas": f"Variante {model_name} (Ø {diam}m, {g_high} dBi) extraída de tabla multicolumna del datasheet.",
            }
        )
    return items


class AntennaPdfParser(BasePdfDatasheetParser):
    """Estrategia de extracción para datasheets de antenas directivas."""

    def _parse_document(
        self,
        text: str,
        compact: str,
        tables: List[List[List[str]]],
        filename: str,
    ) -> List[Dict[str, Any]]:
        raw_manufacturer = first_regex_match(
            [r"\b(ALGcom|Mimosa Networks|Mimosa|Cambium Networks|Cambium|Ubiquiti|SAF Tehnika|SAF|MikroTik|Radwin|Ceragon|Huawei|CommScope|RF Elements)\b"],
            compact,
        )
        manufacturer = normalize_manufacturer_name(raw_manufacturer)

        known_products = match_known_antenna_family(compact, filename)
        if known_products:
            return known_products

        fmin, fmax = parse_frequency_range(compact, ["Frequency Range", "Frequency", "Frecuencia"])
        multicol_items = extract_multicolumn_antenna_family(
            text, compact, tables, manufacturer, filename, fmin, fmax
        )
        if multicol_items:
            return multicol_items

        products: List[Dict[str, Any]] = []
        seen_models = set()
        for prod, gain_s, beam_s in _GENERIC_ROW_RE.findall(text):
            if prod.upper() in ("GAIN", "ANTENNA", "MODEL", "FREQUENCY", "POLARIZATION"):
                continue
            if prod not in seen_models:
                seen_models.add(prod)
                g_val = float(gain_s)
                products.append(
                    {
                        "fabricante": manufacturer,
                        "modelo": prod,
                        "ganancia_dbi": g_val,
                        "ganancia_low_dbi": round(g_val - 1.0, 1),
                        "ganancia_mid_dbi": g_val,
                        "ganancia_high_dbi": g_val,
                        "beamwidth_deg": float(beam_s),
                        "frec_min_ghz": fmin or 5.15,
                        "frec_max_ghz": fmax or 6.425,
                        "polarizacion": "Dual Linear / Slant",
                        "archivo_origen": filename,
                        "notas": "Extraído automáticamente del datasheet PDF.",
                    }
                )

        if products:
            return products

        gain_single = first_regex_match([r"(\d{1,2}(?:\.\d+)?)\s*dBi"], compact)
        beam_single = first_regex_match([r"(\d{1,2}(?:\.\d+)?)\s*(?:deg|°)\b"], compact)
        diam_single = first_regex_match([r"(\d+(?:\.\d+)?)\s*m\b"], compact)
        return [
            {
                "fabricante": manufacturer,
                "modelo": Path(filename).stem,
                "ganancia_dbi": parse_numeric_value(gain_single) or 30.0,
                "beamwidth_deg": parse_numeric_value(beam_single) or 5.5,
                "diametro_m": parse_numeric_value(diam_single) or 0.6,
                "frec_min_ghz": fmin or 5.15,
                "frec_max_ghz": fmax or 6.425,
                "polarizacion": "Doble Polarización",
                "archivo_origen": filename,
                "notas": "Extraído automáticamente del datasheet PDF; verifique los parámetros.",
            }
        ]


_ANTENNA_PARSER = AntennaPdfParser()


def parse_antenna_pdf_bytes(file_bytes: bytes, filename: str = "antenna.pdf") -> Tuple[List[Dict[str, Any]], str]:
    """Analiza un datasheet PDF de antenas y retorna objetos compatibles con AntennaCreate."""
    return _ANTENNA_PARSER.parse(file_bytes, filename)
