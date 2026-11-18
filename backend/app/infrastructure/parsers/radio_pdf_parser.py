"""Parser especializado para datasheets PDF de radios (Strategy sobre BasePdfDatasheetParser)."""

from pathlib import Path
import re
from typing import Any, Dict, List, Tuple

from app.domain.rf_math import build_mcs_curve, normalize_rx_sensitivity_map
from app.infrastructure.parsers.pdf_extractor import (
    BasePdfDatasheetParser,
    first_regex_match,
    normalize_manufacturer_name,
    parse_frequency_range,
    parse_numeric_value,
)

_TX_ROW_RE = re.compile(r"Transmit\s+Power|Output\s+Power|Potencia\s+TX", re.I)
_DBM_POSITIVE_RE = re.compile(r"[-+]?(\d+(?:\.\d+)?)\s*dBm", re.I)
_DBM_NEGATIVE_RE = re.compile(r"(-\d+(?:\.\d+)?)\s*dBm", re.I)
_MCS_RANGE_RE = re.compile(
    r"@?\s*(10|20|30|40|50|60|80|100|160|320)\s*MHz(?:\s*Channel)?\s*[:\-]?\s*"
    r"(?:MCS\s*0|MCS\s*1|BPSK|QPSK)?[^0-9\-]{0,30}(-\d+(?:\.\d+)?)\s*dBm\s*"
    r"(?:to|a|–|-)\s*(?:MCS\s*\d+[^=\-]{0,35})?[=\s]*(-\d+(?:\.\d+)?)\s*dBm",
    re.I,
)
_DBM_AT_BW_RE = re.compile(r"(-\d+(?:\.\d+)?)\s*dBm\s*(?:@|at|for|en)?\s*(\d+)\s*MHz", re.I)
_BW_AT_DBM_RE = re.compile(r"@?\s*(\d+)\s*MHz[^0-9\-]{0,35}(-\d+(?:\.\d+)?)\s*dBm", re.I)
_BW_LIST_RE = re.compile(r"\b(10|20|30|40|50|60|80|100|160|320)\s*MHz\b", re.I)
_QAM_SPACE_RE = re.compile(r"(\d+)\s+QAM")

_DEFAULT_MCS_RANGES: Dict[str, Tuple[float, float]] = {
    "20": (-92.0, -53.0),
    "40": (-89.0, -50.0),
    "80": (-86.0, -47.0),
    "160": (-83.0, -44.0),
}


def extract_tx_power_dbm(compact: str, tables: List[List[List[str]]]) -> float:
    """Extrae la potencia máxima de transmisión (TX Power) en dBm."""
    range_patterns = [
        r"(?:Transmit\s+Power(?:\s+Range)?|Max(?:imum)?\s+Output\s+Power|TX\s+Power|Potencia\s+TX)[^0-9\-+]{0,45}[-+]?\d+(?:\.\d+)?\s*(?:to|a|–|-|~)\s*\+?(-?\d+(?:\.\d+)?)\s*dBm",
        r"[-+]?\d+(?:\.\d+)?\s*(?:to|a|–|-)\s*\+?(\d+(?:\.\d+)?)\s*dBm\s*\(\s*combined",
    ]
    for pat in range_patterns:
        m = re.search(pat, compact, re.I)
        if m:
            val = parse_numeric_value(m.group(1))
            if val is not None and 0.0 <= val <= 50.0:
                return val

    single_patterns = [
        r"(?:Max(?:imum)?\s+Output\s+Power|Maximum\s+Transmit\s+Power|Transmit\s+Power(?:\s+Range)?|TX\s+Power|Potencia\s+TX)[^0-9\-+]{0,40}\+?(-?\d+(?:\.\d+)?)\s*dBm",
    ]
    for pat in single_patterns:
        m = re.search(pat, compact, re.I)
        if m:
            val = parse_numeric_value(m.group(1))
            if val is not None and 5.0 <= val <= 50.0:
                return val

    for table in tables:
        for row in table:
            row_str = " ".join(row)
            if _TX_ROW_RE.search(row_str):
                dbm_vals = [
                    float(x)
                    for x in _DBM_POSITIVE_RE.findall(row_str)
                    if 5.0 <= float(x) <= 50.0
                ]
                if dbm_vals:
                    return max(dbm_vals)

    return 28.0


def extract_rx_sensitivity_structure(
    compact: str,
    tables: List[List[List[str]]],
    bandwidths: List[int],
) -> Dict[str, Any]:
    """Extrae la sensibilidad RX por ancho de canal con `mcs_min`, `mcs_max` y curva `mcs`."""
    structured_rx: Dict[str, Any] = {}

    for m in _MCS_RANGE_RE.finditer(compact):
        bw_str = str(int(m.group(1)))
        v1, v2 = float(m.group(2)), float(m.group(3))
        mcs_min, mcs_max = min(v1, v2), max(v1, v2)
        structured_rx[bw_str] = {
            "mcs_min": mcs_min,
            "mcs_max": mcs_max,
            "mcs": build_mcs_curve(mcs_min, mcs_max),
        }

    for table in tables:
        for row in table:
            row_str = " ".join(row)
            for bw_candidate in (20, 40, 80, 160):
                if str(bw_candidate) in structured_rx:
                    continue
                if re.search(rf"(?:@\s*)?\b{bw_candidate}\s*MHz\b", row_str, re.I):
                    vals = [
                        float(v)
                        for v in _DBM_NEGATIVE_RE.findall(row_str)
                        if -115.0 <= float(v) <= -35.0
                    ]
                    if vals:
                        mcs_min = min(vals)
                        mcs_max = max(vals) if len(vals) >= 2 else round(mcs_min + 39.0, 1)
                        structured_rx[str(bw_candidate)] = {
                            "mcs_min": mcs_min,
                            "mcs_max": mcs_max,
                            "mcs": build_mcs_curve(mcs_min, mcs_max),
                        }

    flat_candidates: Dict[str, List[float]] = {}
    for m in _DBM_AT_BW_RE.finditer(compact):
        bw_k, val_dbm = str(int(m.group(2))), float(m.group(1))
        if 5 <= int(bw_k) <= 320 and -115.0 <= val_dbm <= -35.0:
            flat_candidates.setdefault(bw_k, []).append(val_dbm)
    for m in _BW_AT_DBM_RE.finditer(compact):
        bw_k, val_dbm = str(int(m.group(1))), float(m.group(2))
        if 5 <= int(bw_k) <= 320 and -115.0 <= val_dbm <= -35.0:
            flat_candidates.setdefault(bw_k, []).append(val_dbm)

    for bw_k, vals in flat_candidates.items():
        if bw_k not in structured_rx and vals:
            mcs_min = min(vals)
            mcs_max = max(vals) if len(vals) > 1 and max(vals) > mcs_min + 5 else round(mcs_min + 39.0, 1)
            structured_rx[bw_k] = {
                "mcs_min": mcs_min,
                "mcs_max": mcs_max,
                "mcs": build_mcs_curve(mcs_min, mcs_max),
            }

    target_bws = (
        [str(b) for b in bandwidths if str(b) in _DEFAULT_MCS_RANGES] or ["20", "40", "80", "160"]
        if not structured_rx
        else [str(b) for b in bandwidths if str(b) in _DEFAULT_MCS_RANGES]
    )
    for bw_str in target_bws:
        if bw_str not in structured_rx:
            mn, mx = _DEFAULT_MCS_RANGES[bw_str]
            structured_rx[bw_str] = {"mcs_min": mn, "mcs_max": mx, "mcs": build_mcs_curve(mn, mx)}

    return normalize_rx_sensitivity_map(structured_rx) or structured_rx


class RadioPdfParser(BasePdfDatasheetParser):
    """Estrategia de extracción para datasheets de radios PTP/PMP."""

    def _parse_document(
        self,
        text: str,
        compact: str,
        tables: List[List[List[str]]],
        filename: str,
    ) -> List[Dict[str, Any]]:
        raw_manufacturer = first_regex_match(
            [r"\b(Mimosa Networks|Mimosa|Cambium Networks|Cambium|Ubiquiti|SAF Tehnika|SAF|ALGcom|MikroTik|Radwin|Ceragon|Huawei|Siklu)\b"],
            compact,
        )
        manufacturer = normalize_manufacturer_name(raw_manufacturer)

        model = (
            first_regex_match(
                [
                    r"\b(ePMP\s*(?:6\s*GHz\s*)?Force\s*4600C|ePMP\s*Force\s*4625|Force\s*4600C|Force\s*4625|Force\s*400C|Force\s*425)\b",
                    r"(?:Datasheet\s*\|\s*)([A-Za-z0-9][A-Za-z0-9 _\-/\.]{1,40})",
                    r"\b(C6x\s*Lite\s*Edition|C6x-LE|C6x|B6x|B5c|C5x|B5x|ePMP\s*4600|airFiber\s*[A-Za-z0-9\-]+|LTU\s*[A-Za-z0-9\-]+|Integra-[A-Za-z0-9\-]+)\b",
                    r"\b([A-Z][A-Za-z0-9]+(?:\s+[A-Z0-9][A-Za-z0-9\-]+){0,3})\s+\|\s+(?:High|Flexible|Essential)",
                ],
                compact,
            )
            or Path(filename).stem
        )
        if re.search(r"Force\s*4600C", compact, re.I):
            model = "ePMP Force 4600C"
        elif re.search(r"Force\s*4625", compact, re.I):
            model = "ePMP Force 4625"

        fmin, fmax = parse_frequency_range(compact, ["Frequency Range", "Operating Frequency", "Frequency", "Frecuencia"])
        tx_power_val = extract_tx_power_dbm(compact, tables)
        gain_s = first_regex_match(
            [r"(?:Integrated\s+)(\d+(?:\.\d+)?)\s*dBi\s+antenna", r"(?:antenna\s+gain|ganancia)[^0-9]{0,25}(\d+(?:\.\d+)?)\s*dBi"],
            compact,
        )
        throughput_s = first_regex_match(
            [r"(?:PTP:|PTP\s*|Max Throughput|Aggregate Throughput|Capacidad)[^0-9]{0,25}(\d+(?:\.\d+)?)\s*Gbps", r"(?:up to\s*)(\d+(?:\.\d+)?)\s*Gbps"],
            compact,
        )
        if not throughput_s:
            tp_mbps = first_regex_match([r"(?:Max Throughput|Throughput|Data Rate)[^0-9]{0,25}(\d+(?:\.\d+)?)\s*Mbps"], compact)
            if tp_mbps and parse_numeric_value(tp_mbps):
                throughput_val = round((parse_numeric_value(tp_mbps) or 0.0) / 1000.0, 3)
            elif re.search(r"Multi-Gbps|4096\s*-?\s*QAM", compact, re.I):
                throughput_val = 2.0
            else:
                throughput_val = None
        else:
            throughput_val = parse_numeric_value(throughput_s)

        bandwidths = sorted({int(x) for x in _BW_LIST_RE.findall(compact) if 5 <= int(x) <= 320}) or [20, 40, 80, 160]
        mimo = first_regex_match([r"(\d+x\d+)\s*(?:MU-)?MIMO", r"MIMO[^\d]*(\d+x\d+)"], compact) or "2x2"
        modulation = (
            first_regex_match(
                [
                    r"\b(4096\s*-?\s*QAM|1024\s*-?\s*QAM|256\s*-?\s*QAM|64\s*-?\s*QAM)\b",
                    r"MIMO\s*&\s*Modulation\s*([^\n]{0,120})",
                    r"Modulation\s*[: ]*([^\n]{0,100})",
                ],
                text,
            )
            or "1024-QAM"
        )
        modulation = _QAM_SPACE_RE.sub(r"\1-QAM", modulation.strip())

        return [
            {
                "fabricante": manufacturer,
                "modelo": model.strip(),
                "frec_min_ghz": fmin if fmin is not None else 5.725,
                "frec_max_ghz": fmax if fmax is not None else 7.125,
                "tx_power_dbm": tx_power_val,
                "ganancia_integrada_dbi": parse_numeric_value(gain_s) or 0.0,
                "throughput_gbps": throughput_val if throughput_val is not None else 1.5,
                "anchos_banda_mhz": bandwidths,
                "mimo": mimo,
                "modulacion": modulation[:100],
                "sensibilidad_rx_dbm": extract_rx_sensitivity_structure(compact, tables, bandwidths),
                "archivo_origen": filename,
                "notas": "Extraído automáticamente con pdfplumber/OCR estructurado. Incluye umbrales MCS (mcs_min / mcs_max).",
            }
        ]


_RADIO_PARSER = RadioPdfParser()


def parse_radio_pdf_bytes(file_bytes: bytes, filename: str = "datasheet.pdf") -> Tuple[List[Dict[str, Any]], str]:
    """Analiza un datasheet PDF de radio y retorna una lista de diccionarios para RadioCreate."""
    return _RADIO_PARSER.parse(file_bytes, filename)
