"""Generación de plantillas y lectura masiva de hojas Excel/CSV para catálogo RF."""

import io
import json
from pathlib import Path
import re
from typing import Any, Dict, List, Tuple

import pandas as pd

from app.domain.rf_math import build_mcs_curve, normalize_rx_sensitivity_map
from app.infrastructure.parsers.pdf_extractor import (
    normalize_manufacturer_name,
    parse_numeric_value,
)

RADIO_TEMPLATE_COLUMNS = [
    "fabricante", "modelo", "frec_min_ghz", "frec_max_ghz", "tx_power_dbm",
    "ganancia_integrada_dbi", "throughput_gbps", "anchos_banda_mhz", "mimo",
    "modulacion", "sensibilidad_20mhz_dbm", "sensibilidad_40mhz_dbm",
    "sensibilidad_80mhz_dbm", "sensibilidad_160mhz_dbm", "notas",
]

ANTENNA_TEMPLATE_COLUMNS = [
    "fabricante", "modelo", "ganancia_dbi", "ganancia_low_dbi", "ganancia_mid_dbi",
    "ganancia_high_dbi", "beamwidth_deg", "diametro_m", "frec_min_ghz", "frec_max_ghz",
    "polarizacion", "relacion_frente_espalda_db", "aislamiento_puertos_db", "vswr",
    "tipo_conector", "blindaje_radomo", "peso_kg", "viento_operacional_kmh",
    "viento_supervivencia_kmh", "notas",
]

_DEFAULT_BULK_RX_MAP = {
    "20": {"mcs_min": -92.0, "mcs_max": -53.0},
    "40": {"mcs_min": -89.0, "mcs_max": -50.0},
    "80": {"mcs_min": -86.0, "mcs_max": -47.0},
    "160": {"mcs_min": -83.0, "mcs_max": -44.0},
}


def generate_template_bytes(kind: str, fmt: str = "xlsx") -> Tuple[bytes, str, str]:
    """Genera una plantilla descargable en Excel (.xlsx) o CSV (.csv) para carga masiva."""
    if kind == "radios":
        sample_rows = [
            {
                "fabricante": "Mimosa Networks", "modelo": "B6x-Pro-Ejemplo",
                "frec_min_ghz": 5.15, "frec_max_ghz": 6.425, "tx_power_dbm": 24.0,
                "ganancia_integrada_dbi": 0.0, "throughput_gbps": 1.75,
                "anchos_banda_mhz": "20,40,80,160", "mimo": "2x2", "modulacion": "1024-QAM",
                "sensibilidad_20mhz_dbm": -94.0, "sensibilidad_40mhz_dbm": -91.0,
                "sensibilidad_80mhz_dbm": -88.0, "sensibilidad_160mhz_dbm": -85.0,
                "notas": "Fila de ejemplo — reemplace o agregue hasta 50+ referencias debajo",
            },
            {
                "fabricante": "Cambium Networks", "modelo": "ePMP Force 4600C",
                "frec_min_ghz": 5.725, "frec_max_ghz": 7.125, "tx_power_dbm": 28.0,
                "ganancia_integrada_dbi": 0.0, "throughput_gbps": 2.0,
                "anchos_banda_mhz": "20,40,80,160", "mimo": "2x2", "modulacion": "4096-QAM",
                "sensibilidad_20mhz_dbm": -92.0, "sensibilidad_40mhz_dbm": -89.0,
                "sensibilidad_80mhz_dbm": -86.0, "sensibilidad_160mhz_dbm": -83.0,
                "notas": "Fila de ejemplo Cambium Force 4600C (+28 dBm, 160 MHz base -83 dBm)",
            },
        ]
        df = pd.DataFrame(sample_rows, columns=RADIO_TEMPLATE_COLUMNS)
        base_name = "plantilla_radios_anslinks"
    else:
        sample_rows = [
            {
                "fabricante": "ALGcom", "modelo": "UHP-6500-36-12-DP",
                "ganancia_dbi": 36.5, "ganancia_low_dbi": 35.1, "ganancia_mid_dbi": 36.0,
                "ganancia_high_dbi": 36.5, "beamwidth_deg": 2.3, "diametro_m": 1.20,
                "frec_min_ghz": 5.9, "frec_max_ghz": 7.125,
                "polarizacion": "Doble Polarización (V/H o +/-45°)",
                "relacion_frente_espalda_db": 60.0, "aislamiento_puertos_db": 30.0,
                "vswr": "1.6:1 max / 1.5:1 typ", "tipo_conector": "SMA Hembra Reverso",
                "blindaje_radomo": "Sí — Reflector Deep Dish", "peso_kg": 25.0,
                "viento_operacional_kmh": 110.0, "viento_supervivencia_kmh": 200.0,
                "notas": "Fila de ejemplo — reemplace o agregue hasta 50+ referencias debajo",
            }
        ]
        df = pd.DataFrame(sample_rows, columns=ANTENNA_TEMPLATE_COLUMNS)
        base_name = "plantilla_antenas_anslinks"

    if fmt.lower() == "csv":
        buf = io.StringIO()
        df.to_csv(buf, index=False, encoding="utf-8")
        return buf.getvalue().encode("utf-8-sig"), f"{base_name}.csv", "text/csv"

    out_bytes = io.BytesIO()
    with pd.ExcelWriter(out_bytes, engine="openpyxl") as writer:
        df.to_excel(writer, index=False, sheet_name=kind.capitalize())
    return (
        out_bytes.getvalue(),
        f"{base_name}.xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )


def _parse_radio_row(row: Any, filename: str) -> Dict[str, Any]:
    """Transforma una fila de hoja de cálculo en diccionario normalizado de Radio."""
    modelo = str(row.get("modelo") or row.get("model") or "").strip()
    fabricante = normalize_manufacturer_name(
        str(row.get("fabricante") or row.get("manufacturer") or "Desconocido").strip()
    )
    bw_raw = str(row.get("anchos_banda_mhz") or row.get("bandwidths_mhz") or "20,40,80,160")
    bws = sorted({int(x) for x in re.findall(r"\d+", bw_raw) if 5 <= int(x) <= 320}) or [20, 40, 80, 160]

    rx_map: Dict[str, Any] = {}
    raw_json_rx = row.get("sensibilidad_rx_dbm") or row.get("rx_sensitivity_dbm")
    if raw_json_rx and str(raw_json_rx).strip().startswith("{"):
        try:
            rx_map = normalize_rx_sensitivity_map(json.loads(str(raw_json_rx))) or {}
        except Exception:
            pass

    for bw_col, bw_key in [
        ("sensibilidad_20mhz_dbm", "20"),
        ("sensibilidad_40mhz_dbm", "40"),
        ("sensibilidad_80mhz_dbm", "80"),
        ("sensibilidad_160mhz_dbm", "160"),
    ]:
        v_num = parse_numeric_value(row.get(bw_col))
        if v_num is not None:
            rx_map[bw_key] = {
                "mcs_min": v_num,
                "mcs_max": round(v_num + 39.0, 1),
                "mcs": build_mcs_curve(v_num, round(v_num + 39.0, 1)),
            }

    if not rx_map:
        rx_map = normalize_rx_sensitivity_map(_DEFAULT_BULK_RX_MAP) or {}

    return {
        "fabricante": fabricante,
        "modelo": modelo,
        "frec_min_ghz": parse_numeric_value(row.get("frec_min_ghz") or row.get("frequency_min_ghz")) or 5.15,
        "frec_max_ghz": parse_numeric_value(row.get("frec_max_ghz") or row.get("frequency_max_ghz")) or 6.425,
        "tx_power_dbm": parse_numeric_value(row.get("tx_power_dbm") or row.get("max_output_power_dbm")) or 28.0,
        "ganancia_integrada_dbi": parse_numeric_value(row.get("ganancia_integrada_dbi")) or 0.0,
        "throughput_gbps": parse_numeric_value(row.get("throughput_gbps")) or 1.5,
        "anchos_banda_mhz": bws,
        "mimo": str(row.get("mimo") or "2x2").strip(),
        "modulacion": str(row.get("modulacion") or row.get("modulation") or "4096-QAM").strip(),
        "sensibilidad_rx_dbm": rx_map,
        "archivo_origen": filename,
        "notas": str(row.get("notas") or row.get("notes") or "").strip(),
    }


def _parse_antenna_row(row: Any, filename: str) -> Dict[str, Any]:
    """Transforma una fila de hoja de cálculo en diccionario normalizado de Antena."""
    modelo = str(row.get("modelo") or row.get("model") or "").strip()
    fabricante = normalize_manufacturer_name(
        str(row.get("fabricante") or row.get("manufacturer") or "Desconocido").strip()
    )
    ganancia = (
        parse_numeric_value(row.get("ganancia_dbi") or row.get("gain_dbi"))
        or parse_numeric_value(row.get("ganancia_high_dbi"))
        or 30.0
    )
    return {
        "fabricante": fabricante,
        "modelo": modelo,
        "ganancia_dbi": ganancia,
        "ganancia_low_dbi": parse_numeric_value(row.get("ganancia_low_dbi") or row.get("gain_low_dbi")),
        "ganancia_mid_dbi": parse_numeric_value(row.get("ganancia_mid_dbi") or row.get("gain_mid_dbi")),
        "ganancia_high_dbi": parse_numeric_value(row.get("ganancia_high_dbi") or row.get("gain_high_dbi")) or ganancia,
        "beamwidth_deg": parse_numeric_value(row.get("beamwidth_deg")),
        "diametro_m": parse_numeric_value(row.get("diametro_m") or row.get("diameter_m")),
        "frec_min_ghz": parse_numeric_value(row.get("frec_min_ghz") or row.get("frequency_min_ghz")) or 5.15,
        "frec_max_ghz": parse_numeric_value(row.get("frec_max_ghz") or row.get("frequency_max_ghz")) or 6.425,
        "polarizacion": str(row.get("polarizacion") or row.get("polarization") or "Doble Polarización").strip(),
        "relacion_frente_espalda_db": parse_numeric_value(row.get("relacion_frente_espalda_db")),
        "aislamiento_puertos_db": parse_numeric_value(row.get("aislamiento_puertos_db")),
        "vswr": str(row.get("vswr") or "").strip() or None,
        "tipo_conector": str(row.get("tipo_conector") or row.get("connector") or "").strip() or None,
        "blindaje_radomo": str(row.get("blindaje_radomo") or row.get("shielding") or "").strip() or None,
        "peso_kg": parse_numeric_value(row.get("peso_kg") or row.get("weight_kg")),
        "viento_operacional_kmh": parse_numeric_value(row.get("viento_operacional_kmh")),
        "viento_supervivencia_kmh": parse_numeric_value(row.get("viento_supervivencia_kmh")),
        "archivo_origen": filename,
        "notas": str(row.get("notas") or row.get("notes") or "").strip(),
    }


def parse_bulk_spreadsheet(file_bytes: bytes, filename: str, kind: str) -> List[Dict[str, Any]]:
    """Lee un archivo Excel (.xlsx/.xls) o CSV y retorna diccionarios normalizados."""
    ext = Path(filename).suffix.lower()
    df = pd.read_csv(io.BytesIO(file_bytes)) if ext == ".csv" else pd.read_excel(io.BytesIO(file_bytes))
    df.columns = [str(c).strip().lower() for c in df.columns]

    row_mapper = _parse_radio_row if kind == "radios" else _parse_antenna_row
    items: List[Dict[str, Any]] = []
    for _, row in df.iterrows():
        modelo = str(row.get("modelo") or row.get("model") or "").strip()
        if not modelo or modelo.lower() in ("nan", "none"):
            continue
        items.append(row_mapper(row, filename))
    return items
