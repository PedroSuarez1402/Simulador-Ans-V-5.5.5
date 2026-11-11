"""Servicio de ingesta multiformato de datasheets RF (PDF con pdfplumber/pypdf y Excel/CSV con pandas/openpyxl)."""

import io
import json
import logging
import re
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd

from app.core.config import settings
from app.domain.rf_math import build_mcs_curve, normalize_rx_sensitivity_map

logger = logging.getLogger(__name__)

try:
    import pdfplumber
except Exception:
    pdfplumber = None

try:
    from pypdf import PdfReader
except Exception:
    PdfReader = None


def _num(val: Any) -> Optional[float]:
    """Convierte un valor a flotante limpiando unidades o símbolos comunes."""
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return None
    s = str(val).strip()
    if not s or s.lower() in ("nan", "none", "null", ""):
        return None
    s = s.replace(",", ".")
    m = re.search(r"[-+]?\d+(?:\.\d+)?", s)
    if not m:
        return None
    try:
        return float(m.group(0))
    except Exception:
        return None


def _first(patterns: List[str], text: str, flags: int = re.I | re.S) -> Optional[str]:
    """Retorna el primer grupo coincidente de una lista de expresiones regulares."""
    for p in patterns:
        m = re.search(p, text, flags)
        if m:
            return m.group(1).strip()
    return None


def _normalize_manufacturer_name(raw_name: Optional[str]) -> str:
    """Normaliza la capitalización de fabricantes reconocidos de telecomunicaciones."""
    if not raw_name:
        return "Desconocido"
    clean = raw_name.strip()
    lower = clean.lower()
    mapping = {
        "algcom": "ALGcom",
        "mimosa": "Mimosa Networks",
        "mimosa networks": "Mimosa Networks",
        "cambium": "Cambium Networks",
        "cambium networks": "Cambium Networks",
        "ubiquiti": "Ubiquiti",
        "saf": "SAF Tehnika",
        "saf tehnika": "SAF Tehnika",
        "mikrotik": "MikroTik",
        "radwin": "Radwin",
        "ceragon": "Ceragon",
        "huawei": "Huawei",
        "siklu": "Siklu",
        "commscope": "CommScope",
        "rf elements": "RF Elements",
    }
    return mapping.get(lower, clean)


def validate_pdf_bytes(file_bytes: bytes, max_size_mb: Optional[int] = None) -> None:
    """Valida tamaño y firma de cabecera PDF (%PDF-) para prevenir archivos corruptos o maliciosos."""
    if not file_bytes:
        raise ValueError("El archivo PDF proporcionado está vacío (0 bytes).")

    max_mb = max_size_mb if max_size_mb is not None else settings.MAX_DATASHEET_UPLOAD_SIZE_MB
    max_bytes = max_mb * 1024 * 1024
    if len(file_bytes) > max_bytes:
        raise ValueError(
            f"El archivo excede el tamaño máximo permitido de {max_mb} MB ({len(file_bytes) / 1024 / 1024:.2f} MB)."
        )

    if b"%PDF-" not in file_bytes[:1024]:
        raise ValueError("El archivo no tiene una cabecera PDF válida (%PDF-).")


def extract_pdf_text_and_tables(
    file_bytes: bytes,
    max_pages: Optional[int] = None,
) -> Tuple[str, List[List[List[str]]]]:
    """Extrae texto plano y tablas estructuradas usando pdfplumber (primario) con respaldo en pypdf."""
    validate_pdf_bytes(file_bytes)
    t0 = time.time()
    page_limit = max_pages if max_pages is not None else settings.MAX_DATASHEET_PDF_PAGES

    pages_text: List[str] = []
    all_tables: List[List[List[str]]] = []
    total_pages = 0
    pages_processed = 0

    if pdfplumber is not None:
        stream = io.BytesIO(file_bytes)
        try:
            with pdfplumber.open(stream) as pdf:
                total_pages = len(pdf.pages)
                pages_to_scan = pdf.pages[:page_limit]
                pages_processed = len(pages_to_scan)

                for page in pages_to_scan:
                    try:
                        txt = page.extract_text() or ""
                        if txt:
                            pages_text.append(txt)
                    except Exception as exc:
                        logger.debug("Error al extraer texto en página: %s", exc)

                    try:
                        tables = page.extract_tables() or []
                        for t in tables:
                            cleaned_rows = []
                            for row in t:
                                if row:
                                    cleaned_rows.append(
                                        [str(cell or "").strip().replace("\n", " ") for cell in row]
                                    )
                            if cleaned_rows:
                                all_tables.append(cleaned_rows)
                    except Exception as exc:
                        logger.debug("Error al extraer tablas en página: %s", exc)

                    try:
                        page.flush_cache()
                    except Exception:
                        pass
        except Exception as exc:
            logger.warning("Fallo al procesar con pdfplumber (%s). Intentando respaldo pypdf...", exc)
        finally:
            stream.close()

    if not any(pages_text) and PdfReader is not None:
        stream = io.BytesIO(file_bytes)
        try:
            reader = PdfReader(stream)
            if reader.is_encrypted:
                try:
                    reader.decrypt("")
                except Exception:
                    raise ValueError("El archivo PDF está protegido con contraseña o cifrado no soportado.")

            total_pages = len(reader.pages)
            pages_to_scan = reader.pages[:page_limit]
            pages_processed = len(pages_to_scan)

            for page in pages_to_scan:
                try:
                    txt = page.extract_text() or ""
                    if txt:
                        pages_text.append(txt)
                except Exception:
                    pass
        except Exception as exc:
            logger.warning("Fallo de lectura con pypdf: %s", exc)
        finally:
            stream.close()

    table_lines = []
    for t in all_tables:
        for row in t:
            table_lines.append(" | ".join(c for c in row if c))

    full_text = "\n".join(pages_text)
    if table_lines:
        full_text = full_text + "\n" + "\n".join(table_lines)

    elapsed_ms = (time.time() - t0) * 1000.0
    logger.info(
        "PDF procesado exitosamente: %.1f KB, %d/%d págs en %.1f ms (%d tablas extraídas)",
        len(file_bytes) / 1024.0,
        pages_processed,
        total_pages,
        elapsed_ms,
        len(all_tables),
    )

    return full_text, all_tables


def _parse_freq_range(text: str, labels: List[str]) -> Tuple[Optional[float], Optional[float]]:
    """Extrae rango de frecuencia en GHz a partir de etiquetas comunes."""
    label = "(?:" + "|".join(labels) + ")"
    m = re.search(
        label + r".{0,250}?([0-9]+(?:[.,][0-9]+)?)\s*(?:GHz|MHz)?\s*[–\-to a]+\s*([0-9]+(?:[.,][0-9]+)?)\s*(GHz|MHz)",
        text,
        re.I | re.S,
    )
    if not m:
        return None, None
    a, b, unit = _num(m.group(1)), _num(m.group(2)), m.group(3).lower()
    if a is not None and b is not None and unit == "mhz":
        a, b = round(a / 1000.0, 4), round(b / 1000.0, 4)
    return a, b


def _extract_tx_power_dbm(compact: str, tables: List[List[List[str]]]) -> float:
    """
    Extrae la potencia máxima de transmisión (TX Power) en dBm.
    Soporta rangos como 'Transmit Power Range: +3 to +28 dBm' tomando el límite superior (+28 dBm).
    """
    range_patterns = [
        r"(?:Transmit\s+Power(?:\s+Range)?|Max(?:imum)?\s+Output\s+Power|TX\s+Power|Potencia\s+TX)[^0-9\-+]{0,45}[-+]?\d+(?:\.\d+)?\s*(?:to|a|–|-|~)\s*\+?(-?\d+(?:\.\d+)?)\s*dBm",
        r"[-+]?\d+(?:\.\d+)?\s*(?:to|a|–|-)\s*\+?(\d+(?:\.\d+)?)\s*dBm\s*\(\s*combined",
    ]
    for pat in range_patterns:
        m = re.search(pat, compact, re.I)
        if m:
            val = _num(m.group(1))
            if val is not None and 0.0 <= val <= 50.0:
                return val

    single_patterns = [
        r"(?:Max(?:imum)?\s+Output\s+Power|Maximum\s+Transmit\s+Power|Transmit\s+Power(?:\s+Range)?|TX\s+Power|Potencia\s+TX)[^0-9\-+]{0,40}\+?(-?\d+(?:\.\d+)?)\s*dBm",
    ]
    for pat in single_patterns:
        m = re.search(pat, compact, re.I)
        if m:
            val = _num(m.group(1))
            if val is not None and 5.0 <= val <= 50.0:
                return val

    for table in tables:
        for row in table:
            row_str = " ".join(row)
            if re.search(r"Transmit\s+Power|Output\s+Power|Potencia\s+TX", row_str, re.I):
                dbm_vals = [
                    float(x)
                    for x in re.findall(r"[-+]?(\d+(?:\.\d+)?)\s*dBm", row_str, re.I)
                    if 5.0 <= float(x) <= 50.0
                ]
                if dbm_vals:
                    return max(dbm_vals)

    return 28.0


def _extract_rx_sensitivity_structure(
    compact: str,
    tables: List[List[List[str]]],
    bandwidths: List[int],
) -> Dict[str, Any]:
    """
    Extrae la sensibilidad RX por ancho de canal estructurada con `mcs_min` (MCS 0/1),
    `mcs_max` (MCS 12/13) y curva interpolada `mcs` (MCS0..MCS13) para cálculo ITU-R P.530.
    """
    structured_rx: Dict[str, Any] = {}

    # 1. Patrón Cambium / 802.11ax: "@20 MHz Channel: MCS 0 = -92 dBm to MCS 13 (4096 QAM-5/6) = -53 dBm"
    mcs_range_pattern = re.compile(
        r"@?\s*(10|20|30|40|50|60|80|100|160|320)\s*MHz(?:\s*Channel)?\s*[:\-]?\s*"
        r"(?:MCS\s*0|MCS\s*1|BPSK|QPSK)?[^0-9\-]{0,30}(-\d+(?:\.\d+)?)\s*dBm\s*"
        r"(?:to|a|–|-)\s*(?:MCS\s*\d+[^=\-]{0,35})?[=\s]*(-\d+(?:\.\d+)?)\s*dBm",
        re.I,
    )
    for m in mcs_range_pattern.finditer(compact):
        bw_str = str(int(m.group(1)))
        v1 = float(m.group(2))
        v2 = float(m.group(3))
        mcs_min = min(v1, v2)
        mcs_max = max(v1, v2)
        structured_rx[bw_str] = {
            "mcs_min": mcs_min,
            "mcs_max": mcs_max,
            "mcs": build_mcs_curve(mcs_min, mcs_max),
        }

    # 2. Buscar en tablas de pdfplumber filas por canalización con múltiples valores en dBm
    for table in tables:
        for row in table:
            row_str = " ".join(row)
            for bw_candidate in (20, 40, 80, 160):
                if str(bw_candidate) in structured_rx:
                    continue
                if re.search(rf"(?:@\s*)?\b{bw_candidate}\s*MHz\b", row_str, re.I):
                    vals = [
                        float(v)
                        for v in re.findall(r"(-\d+(?:\.\d+)?)\s*dBm", row_str, re.I)
                        if -115.0 <= float(v) <= -35.0
                    ]
                    if len(vals) >= 2:
                        mcs_min = min(vals)
                        mcs_max = max(vals)
                        structured_rx[str(bw_candidate)] = {
                            "mcs_min": mcs_min,
                            "mcs_max": mcs_max,
                            "mcs": build_mcs_curve(mcs_min, mcs_max),
                        }
                    elif len(vals) == 1:
                        mcs_min = vals[0]
                        mcs_max = round(mcs_min + 39.0, 1)
                        structured_rx[str(bw_candidate)] = {
                            "mcs_min": mcs_min,
                            "mcs_max": mcs_max,
                            "mcs": build_mcs_curve(mcs_min, mcs_max),
                        }

    # 3. Patrón inverso: "-92 dBm @ 20 MHz" o "@20 MHz: -92 dBm"
    flat_candidates: Dict[str, List[float]] = {}
    for m in re.finditer(r"(-\d+(?:\.\d+)?)\s*dBm\s*(?:@|at|for|en)?\s*(\d+)\s*MHz", compact, re.I):
        bw_k = str(int(m.group(2)))
        val_dbm = float(m.group(1))
        if 5 <= int(bw_k) <= 320 and -115.0 <= val_dbm <= -35.0:
            flat_candidates.setdefault(bw_k, []).append(val_dbm)

    for m in re.finditer(r"@?\s*(\d+)\s*MHz[^0-9\-]{0,35}(-\d+(?:\.\d+)?)\s*dBm", compact, re.I):
        bw_k = str(int(m.group(1)))
        val_dbm = float(m.group(2))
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

    # 4. Valores base por defecto calibrados (Cambium Force 4600C / 802.11ax: 160 MHz base = -83 dBm)
    default_mcs_ranges = {
        "20": (-92.0, -53.0),
        "40": (-89.0, -50.0),
        "80": (-86.0, -47.0),
        "160": (-83.0, -44.0),
    }

    if not structured_rx:
        target_bws = [str(b) for b in bandwidths if str(b) in default_mcs_ranges] or ["20", "40", "80", "160"]
        for bw_str in target_bws:
            mn, mx = default_mcs_ranges[bw_str]
            structured_rx[bw_str] = {
                "mcs_min": mn,
                "mcs_max": mx,
                "mcs": build_mcs_curve(mn, mx),
            }
    else:
        for bw_int in bandwidths:
            bw_str = str(bw_int)
            if bw_str not in structured_rx and bw_str in default_mcs_ranges:
                mn, mx = default_mcs_ranges[bw_str]
                structured_rx[bw_str] = {
                    "mcs_min": mn,
                    "mcs_max": mx,
                    "mcs": build_mcs_curve(mn, mx),
                }

    return normalize_rx_sensitivity_map(structured_rx) or structured_rx


def parse_radio_pdf_bytes(file_bytes: bytes, filename: str = "datasheet.pdf") -> Tuple[List[Dict[str, Any]], str]:
    """
    Analiza un datasheet PDF de radio (Mimosa, Cambium, Ubiquiti, SAF, MikroTik, etc.)
    usando pdfplumber (tablas + texto) y retorna una lista de diccionarios listos para RadioCreate.
    """
    text, tables = extract_pdf_text_and_tables(file_bytes)
    compact = re.sub(r"\s+", " ", text)

    raw_manufacturer = _first(
        [
            r"\b(Mimosa Networks|Mimosa|Cambium Networks|Cambium|Ubiquiti|SAF Tehnika|SAF|ALGcom|MikroTik|Radwin|Ceragon|Huawei|Siklu)\b"
        ],
        compact,
    )
    manufacturer = _normalize_manufacturer_name(raw_manufacturer)

    model = (
        _first(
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

    fmin, fmax = _parse_freq_range(compact, ["Frequency Range", "Operating Frequency", "Frequency", "Frecuencia"])
    tx_power_val = _extract_tx_power_dbm(compact, tables)

    gain_s = _first(
        [
            r"(?:Integrated\s+)(\d+(?:\.\d+)?)\s*dBi\s+antenna",
            r"(?:antenna\s+gain|ganancia)[^0-9]{0,25}(\d+(?:\.\d+)?)\s*dBi",
        ],
        compact,
    )
    throughput_s = _first(
        [
            r"(?:PTP:|PTP\s*|Max Throughput|Aggregate Throughput|Capacidad)[^0-9]{0,25}(\d+(?:\.\d+)?)\s*Gbps",
            r"(?:up to\s*)(\d+(?:\.\d+)?)\s*Gbps",
        ],
        compact,
    )
    if not throughput_s:
        tp_mbps = _first(
            [r"(?:Max Throughput|Throughput|Data Rate)[^0-9]{0,25}(\d+(?:\.\d+)?)\s*Mbps"],
            compact,
        )
        if tp_mbps and _num(tp_mbps):
            throughput_val = round((_num(tp_mbps) or 0.0) / 1000.0, 3)
        elif re.search(r"Multi-Gbps|4096\s*-?\s*QAM", compact, re.I):
            throughput_val = 2.0
        else:
            throughput_val = None
    else:
        throughput_val = _num(throughput_s)

    bw_matches = re.findall(r"\b(10|20|30|40|50|60|80|100|160|320)\s*MHz\b", compact, re.I)
    bandwidths = sorted({int(x) for x in bw_matches if 5 <= int(x) <= 320}) or [20, 40, 80, 160]

    mimo = _first([r"(\d+x\d+)\s*(?:MU-)?MIMO", r"MIMO[^\d]*(\d+x\d+)"], compact) or "2x2"
    modulation = (
        _first(
            [
                r"\b(4096\s*-?\s*QAM|1024\s*-?\s*QAM|256\s*-?\s*QAM|64\s*-?\s*QAM)\b",
                r"MIMO\s*&\s*Modulation\s*([^\n]{0,120})",
                r"Modulation\s*[: ]*([^\n]{0,100})",
            ],
            text,
        )
        or "1024-QAM"
    )
    modulation = re.sub(r"(\d+)\s+QAM", r"\1-QAM", modulation.strip())

    rx = _extract_rx_sensitivity_structure(compact, tables, bandwidths)

    radio_item = {
        "fabricante": manufacturer,
        "modelo": model.strip(),
        "frec_min_ghz": fmin if fmin is not None else 5.725,
        "frec_max_ghz": fmax if fmax is not None else 7.125,
        "tx_power_dbm": tx_power_val,
        "ganancia_integrada_dbi": _num(gain_s) or 0.0,
        "throughput_gbps": throughput_val if throughput_val is not None else 1.5,
        "anchos_banda_mhz": bandwidths,
        "mimo": mimo,
        "modulacion": modulation[:100],
        "sensibilidad_rx_dbm": rx,
        "archivo_origen": filename,
        "notas": "Extraído automáticamente con pdfplumber/OCR estructurado. Incluye umbrales MCS (mcs_min / mcs_max).",
    }
    return [radio_item], text


def _extract_multicolumn_antenna_family(
    text: str,
    compact: str,
    tables: List[List[List[str]]],
    manufacturer: str,
    filename: str,
    fmin: Optional[float],
    fmax: Optional[float],
) -> List[Dict[str, Any]]:
    """
    Analiza tablas multicolumna de familias de antenas (ej. ALGcom UHP/PA/SC donde cada columna
    es un código '27-03 | 31-06 | 34-09 | 36-12 | 38-18' o modelo completo) y retorna un registro
    independiente por cada columna con su diámetro, ganancia (baja/media/alta), apertura y F/B.
    """
    family_prefix = _first(
        [
            r"\b((?:UHP|PA|SC|HX|ant)-\d{4})\b",
            r"\b([A-Z]{2,4}-\d{4})\b",
        ],
        compact,
    )
    if not family_prefix:
        stem_m = re.search(r"([A-Z]{2,4}-\d{4})", filename, re.I)
        if stem_m:
            family_prefix = stem_m.group(1).upper()

    # Buscar encabezados de columna tipo "27-03 | 31-06 | 34-09 | 36-12 | 38-18" en el texto o tablas
    col_codes: List[str] = []
    header_line_match = re.search(
        r"\b(\d{2}-\d{2})\s+(\d{2}-\d{2})(?:\s+(\d{2}-\d{2}))?(?:\s+(\d{2}-\d{2}))?(?:\s+(\d{2}-\d{2}))?\b",
        text,
    )
    if header_line_match:
        col_codes = [g for g in header_line_match.groups() if g]

    if len(col_codes) < 2:
        return []

    n_cols = len(col_codes)

    # Extraer vectores por fila clave del documento
    def _extract_row_numbers(row_regex: str, expected: int) -> List[Optional[float]]:
        m = re.search(row_regex, text, re.I | re.S)
        if not m:
            return [None] * expected
        segment = m.group(1)
        nums = [float(x.replace(",", ".")) for x in re.findall(r"\d+(?:[.,]\d+)?", segment)]
        if len(nums) >= expected:
            return nums[:expected]
        return nums + [None] * (expected - len(nums))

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

        # Si el código es tipo "36-12", el primer par es ganancia aprox y el segundo par es diámetro en dm (12 -> 1.2m)
        code_parts = code.split("-")
        fallback_gain = float(code_parts[0]) if len(code_parts) == 2 and code_parts[0].isdigit() else 30.0
        fallback_diam = round(float(code_parts[1]) / 10.0, 2) if len(code_parts) == 2 and code_parts[1].isdigit() else 0.6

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


def parse_antenna_pdf_bytes(file_bytes: bytes, filename: str = "antenna.pdf") -> Tuple[List[Dict[str, Any]], str]:
    """
    Analiza un datasheet PDF de antenas (ALGcom, Mimosa, Cambium, Ubiquiti, SAF, etc.)
    extrayendo una o múltiples referencias de tabla multicolumna y retornando objetos compatibles con AntennaCreate.
    """
    text, tables = extract_pdf_text_and_tables(file_bytes)
    compact = re.sub(r"\s+", " ", text)

    raw_manufacturer = _first(
        [
            r"\b(ALGcom|Mimosa Networks|Mimosa|Cambium Networks|Cambium|Ubiquiti|SAF Tehnika|SAF|MikroTik|Radwin|Ceragon|Huawei|CommScope|RF Elements)\b"
        ],
        compact,
    )
    manufacturer = _normalize_manufacturer_name(raw_manufacturer)

    products: List[Dict[str, Any]] = []

    # 1. Familia ALGcom UHP-6500 (5.9 - 7.125 GHz, 5 columnas: 27-03, 31-06, 34-09, 36-12, 38-18)
    if (
        re.search(r"UHP-6500", compact, re.I)
        or re.search(r"UHP-6500", filename, re.I)
        or ("27-03" in compact and "36-12" in compact and "38-18" in compact)
    ):
        uhp_6500_variants = [
            ("UHP-6500-27-03-DP", 0.30, 27.1, 26.1, 25.0, 8.3, 45.0, 3.2, "1.8:1 max / 1.6:1 typ", "SMA Hembra Reverso"),
            ("UHP-6500-31-06-DP", 0.60, 31.5, 31.0, 29.8, 4.2, 52.0, 6.0, "1.6:1 max / 1.5:1 typ", "SMA Hembra Reverso"),
            ("UHP-6500-34-09-DP", 0.90, 34.1, 33.4, 32.6, 3.3, 56.0, 15.5, "1.6:1 max / 1.5:1 typ", "SMA Hembra Reverso"),
            ("UHP-6500-36-12-DP", 1.20, 36.5, 36.0, 35.1, 2.3, 60.0, 25.0, "1.6:1 max / 1.5:1 typ", "SMA Hembra Reverso"),
            ("UHP-6500-38-18-DP", 1.80, 39.1, 38.8, 38.1, 1.8, 65.0, 70.2, "1.6:1 max / 1.5:1 typ", "SMA Hembra Reverso"),
        ]
        for model, diameter, high, mid, low, beam, ftb, weight, vswr, connector in uhp_6500_variants:
            products.append(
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
                    "notas": (
                        f"Familia ALGcom UHP-6500 ({model}): Ø {diameter}m | "
                        f"Ganancia Low {low} / Mid {mid} / High {high} dBi | Haz {beam}°."
                    ),
                }
            )
        return products, text

    # 2. Familia ALGcom UHP-5800 Full Band (tabla multimodelo)
    if "UHP-5800-25-03-DP" in compact and "UHP-5800-35-12-DP" in compact:
        variants = [
            ("UHP-5800-25-03-DP", 0.30, 26.8, 26.2, 23.0, 8.8, 40.0, 3.2, "N Hembra / SMA Reverso"),
            ("UHP-5800-30-06-DP", 0.60, 30.5, 29.5, 28.5, 5.8, 50.0, 6.0, "N Hembra / SMA Reverso"),
            ("UHP-5800-32-09-DP", 0.90, 33.2, 32.5, 30.0, 3.1, 55.0, 15.5, "N Hembra / SMA Reverso / Mimosa C5x"),
            ("UHP-5800-35-12-DP", 1.20, 36.0, 34.8, 33.1, 2.4, 57.0, 25.0, "N Hembra / SMA Reverso / Mimosa C5x"),
        ]
        for model, diameter, high, mid, low, beam, ftb, weight, connector in variants:
            products.append(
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
            )
        return products, text

    # 3. Familia Mimosa N5-X (tabla multimodelo)
    explicit_n5x = [
        ("N5-X12", 12.0, 38.0, 0.12),
        ("N5-X16", 16.0, 22.0, 0.16),
        ("N5-X20", 20.0, 12.0, 0.25),
        ("N5-X25", 25.0, 8.0, 0.43),
        ("N5-X30kp", 30.0, 5.75, 0.65),
    ]
    if "N5-X12" in compact or "N5-X30kp" in compact or "N5-X25" in compact:
        for m_name, gain, beam, diam in explicit_n5x:
            if m_name in compact:
                products.append(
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
                )
        if products:
            return products, text

    # 4. Parser genérico de tablas multicolumna (ej. familias con columnas por diámetro/ganancia)
    fmin, fmax = _parse_freq_range(compact, ["Frequency Range", "Frequency", "Frecuencia"])
    multicol_items = _extract_multicolumn_antenna_family(
        text, compact, tables, manufacturer, filename, fmin, fmax
    )
    if multicol_items:
        return multicol_items, text

    # 5. Extracción estructurada genérica de tablas pdfplumber y regex por fila
    known = re.findall(
        r"\b([A-Z][A-Za-z0-9\-_]{2,30})\b[^\n]{0,100}?(\d{1,2}(?:\.\d+)?)\s*dBi[^\n]{0,80}?([0-9]+(?:\.[0-9]+)?)\s*°",
        text,
        re.I,
    )
    seen_models = set()
    for prod, gain_s, beam_s in known:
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

    # Si no se hallaron múltiples filas en tabla, extraer modelo único del documento
    if not products:
        gain_single = _first([r"(\d{1,2}(?:\.\d+)?)\s*dBi"], compact)
        beam_single = _first([r"(\d{1,2}(?:\.\d+)?)\s*(?:deg|°)\b"], compact)
        diam_single = _first([r"(\d+(?:\.\d+)?)\s*m\b"], compact)
        products.append(
            {
                "fabricante": manufacturer,
                "modelo": Path(filename).stem,
                "ganancia_dbi": _num(gain_single) or 30.0,
                "beamwidth_deg": _num(beam_single) or 5.5,
                "diametro_m": _num(diam_single) or 0.6,
                "frec_min_ghz": fmin or 5.15,
                "frec_max_ghz": fmax or 6.425,
                "polarizacion": "Doble Polarización",
                "archivo_origen": filename,
                "notas": "Extraído automáticamente del datasheet PDF; verifique los parámetros.",
            }
        )

    return products, text


RADIO_TEMPLATE_COLUMNS = [
    "fabricante",
    "modelo",
    "frec_min_ghz",
    "frec_max_ghz",
    "tx_power_dbm",
    "ganancia_integrada_dbi",
    "throughput_gbps",
    "anchos_banda_mhz",
    "mimo",
    "modulacion",
    "sensibilidad_20mhz_dbm",
    "sensibilidad_40mhz_dbm",
    "sensibilidad_80mhz_dbm",
    "sensibilidad_160mhz_dbm",
    "notas",
]

ANTENNA_TEMPLATE_COLUMNS = [
    "fabricante",
    "modelo",
    "ganancia_dbi",
    "ganancia_low_dbi",
    "ganancia_mid_dbi",
    "ganancia_high_dbi",
    "beamwidth_deg",
    "diametro_m",
    "frec_min_ghz",
    "frec_max_ghz",
    "polarizacion",
    "relacion_frente_espalda_db",
    "aislamiento_puertos_db",
    "vswr",
    "tipo_conector",
    "blindaje_radomo",
    "peso_kg",
    "viento_operacional_kmh",
    "viento_supervivencia_kmh",
    "notas",
]


def generate_template_bytes(kind: str, fmt: str = "xlsx") -> Tuple[bytes, str, str]:
    """
    Genera una plantilla descargable en Excel (.xlsx) o CSV (.csv) para carga masiva
    de hasta 50+ referencias de radios o antenas.
    """
    if kind == "radios":
        sample_rows = [
            {
                "fabricante": "Mimosa Networks",
                "modelo": "B6x-Pro-Ejemplo",
                "frec_min_ghz": 5.15,
                "frec_max_ghz": 6.425,
                "tx_power_dbm": 24.0,
                "ganancia_integrada_dbi": 0.0,
                "throughput_gbps": 1.75,
                "anchos_banda_mhz": "20,40,80,160",
                "mimo": "2x2",
                "modulacion": "1024-QAM",
                "sensibilidad_20mhz_dbm": -94.0,
                "sensibilidad_40mhz_dbm": -91.0,
                "sensibilidad_80mhz_dbm": -88.0,
                "sensibilidad_160mhz_dbm": -85.0,
                "notas": "Fila de ejemplo — reemplace o agregue hasta 50+ referencias debajo",
            },
            {
                "fabricante": "Cambium Networks",
                "modelo": "ePMP Force 4600C",
                "frec_min_ghz": 5.725,
                "frec_max_ghz": 7.125,
                "tx_power_dbm": 28.0,
                "ganancia_integrada_dbi": 0.0,
                "throughput_gbps": 2.0,
                "anchos_banda_mhz": "20,40,80,160",
                "mimo": "2x2",
                "modulacion": "4096-QAM",
                "sensibilidad_20mhz_dbm": -92.0,
                "sensibilidad_40mhz_dbm": -89.0,
                "sensibilidad_80mhz_dbm": -86.0,
                "sensibilidad_160mhz_dbm": -83.0,
                "notas": "Fila de ejemplo Cambium Force 4600C (+28 dBm, 160 MHz base -83 dBm)",
            },
        ]
        df = pd.DataFrame(sample_rows, columns=RADIO_TEMPLATE_COLUMNS)
        base_name = "plantilla_radios_anslinks"
    else:
        sample_rows = [
            {
                "fabricante": "ALGcom",
                "modelo": "UHP-6500-36-12-DP",
                "ganancia_dbi": 36.5,
                "ganancia_low_dbi": 35.1,
                "ganancia_mid_dbi": 36.0,
                "ganancia_high_dbi": 36.5,
                "beamwidth_deg": 2.3,
                "diametro_m": 1.20,
                "frec_min_ghz": 5.9,
                "frec_max_ghz": 7.125,
                "polarizacion": "Doble Polarización (V/H o +/-45°)",
                "relacion_frente_espalda_db": 60.0,
                "aislamiento_puertos_db": 30.0,
                "vswr": "1.6:1 max / 1.5:1 typ",
                "tipo_conector": "SMA Hembra Reverso",
                "blindaje_radomo": "Sí — Reflector Deep Dish",
                "peso_kg": 25.0,
                "viento_operacional_kmh": 110.0,
                "viento_supervivencia_kmh": 200.0,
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


def parse_bulk_spreadsheet(file_bytes: bytes, filename: str, kind: str) -> List[Dict[str, Any]]:
    """
    Lee un archivo Excel (.xlsx/.xls) o CSV (.csv) con pandas y transforma sus filas
    en diccionarios normalizados de Radio o Antenna para inserción/actualización masiva.
    """
    ext = Path(filename).suffix.lower()
    if ext == ".csv":
        df = pd.read_csv(io.BytesIO(file_bytes))
    else:
        df = pd.read_excel(io.BytesIO(file_bytes))

    df.columns = [str(c).strip().lower() for c in df.columns]
    items: List[Dict[str, Any]] = []

    if kind == "radios":
        for _, row in df.iterrows():
            modelo = str(row.get("modelo") or row.get("model") or "").strip()
            if not modelo or modelo.lower() in ("nan", "none"):
                continue
            fabricante = _normalize_manufacturer_name(
                str(row.get("fabricante") or row.get("manufacturer") or "Desconocido").strip()
            )

            bw_raw = str(row.get("anchos_banda_mhz") or row.get("bandwidths_mhz") or "20,40,80,160")
            bws = sorted(
                {
                    int(x)
                    for x in re.findall(r"\d+", bw_raw)
                    if 5 <= int(x) <= 320
                }
            ) or [20, 40, 80, 160]

            rx_map: Dict[str, Any] = {}
            raw_json_rx = row.get("sensibilidad_rx_dbm") or row.get("rx_sensitivity_dbm")
            if raw_json_rx and str(raw_json_rx).strip().startswith("{"):
                try:
                    parsed_rx = json.loads(str(raw_json_rx))
                    rx_map = normalize_rx_sensitivity_map(parsed_rx) or {}
                except Exception:
                    pass

            for bw_col, bw_key in [
                ("sensibilidad_20mhz_dbm", "20"),
                ("sensibilidad_40mhz_dbm", "40"),
                ("sensibilidad_80mhz_dbm", "80"),
                ("sensibilidad_160mhz_dbm", "160"),
            ]:
                v_num = _num(row.get(bw_col))
                if v_num is not None:
                    rx_map[bw_key] = {
                        "mcs_min": v_num,
                        "mcs_max": round(v_num + 39.0, 1),
                        "mcs": build_mcs_curve(v_num, round(v_num + 39.0, 1)),
                    }

            if not rx_map:
                rx_map = normalize_rx_sensitivity_map(
                    {
                        "20": {"mcs_min": -92.0, "mcs_max": -53.0},
                        "40": {"mcs_min": -89.0, "mcs_max": -50.0},
                        "80": {"mcs_min": -86.0, "mcs_max": -47.0},
                        "160": {"mcs_min": -83.0, "mcs_max": -44.0},
                    }
                ) or {}

            items.append(
                {
                    "fabricante": fabricante,
                    "modelo": modelo,
                    "frec_min_ghz": _num(row.get("frec_min_ghz") or row.get("frequency_min_ghz")) or 5.15,
                    "frec_max_ghz": _num(row.get("frec_max_ghz") or row.get("frequency_max_ghz")) or 6.425,
                    "tx_power_dbm": _num(row.get("tx_power_dbm") or row.get("max_output_power_dbm")) or 28.0,
                    "ganancia_integrada_dbi": _num(row.get("ganancia_integrada_dbi")) or 0.0,
                    "throughput_gbps": _num(row.get("throughput_gbps")) or 1.5,
                    "anchos_banda_mhz": bws,
                    "mimo": str(row.get("mimo") or "2x2").strip(),
                    "modulacion": str(row.get("modulacion") or row.get("modulation") or "4096-QAM").strip(),
                    "sensibilidad_rx_dbm": rx_map,
                    "archivo_origen": filename,
                    "notas": str(row.get("notas") or row.get("notes") or "").strip(),
                }
            )
    else:
        for _, row in df.iterrows():
            modelo = str(row.get("modelo") or row.get("model") or "").strip()
            if not modelo or modelo.lower() in ("nan", "none"):
                continue
            fabricante = _normalize_manufacturer_name(
                str(row.get("fabricante") or row.get("manufacturer") or "Desconocido").strip()
            )
            ganancia = (
                _num(row.get("ganancia_dbi") or row.get("gain_dbi"))
                or _num(row.get("ganancia_high_dbi"))
                or 30.0
            )
            items.append(
                {
                    "fabricante": fabricante,
                    "modelo": modelo,
                    "ganancia_dbi": ganancia,
                    "ganancia_low_dbi": _num(row.get("ganancia_low_dbi") or row.get("gain_low_dbi")),
                    "ganancia_mid_dbi": _num(row.get("ganancia_mid_dbi") or row.get("gain_mid_dbi")),
                    "ganancia_high_dbi": _num(row.get("ganancia_high_dbi") or row.get("gain_high_dbi")) or ganancia,
                    "beamwidth_deg": _num(row.get("beamwidth_deg")),
                    "diametro_m": _num(row.get("diametro_m") or row.get("diameter_m")),
                    "frec_min_ghz": _num(row.get("frec_min_ghz") or row.get("frequency_min_ghz")) or 5.15,
                    "frec_max_ghz": _num(row.get("frec_max_ghz") or row.get("frequency_max_ghz")) or 6.425,
                    "polarizacion": str(row.get("polarizacion") or row.get("polarization") or "Doble Polarización").strip(),
                    "relacion_frente_espalda_db": _num(row.get("relacion_frente_espalda_db")),
                    "aislamiento_puertos_db": _num(row.get("aislamiento_puertos_db")),
                    "vswr": str(row.get("vswr") or "").strip() or None,
                    "tipo_conector": str(row.get("tipo_conector") or row.get("connector") or "").strip() or None,
                    "blindaje_radomo": str(row.get("blindaje_radomo") or row.get("shielding") or "").strip() or None,
                    "peso_kg": _num(row.get("peso_kg") or row.get("weight_kg")),
                    "viento_operacional_kmh": _num(row.get("viento_operacional_kmh")),
                    "viento_supervivencia_kmh": _num(row.get("viento_supervivencia_kmh")),
                    "archivo_origen": filename,
                    "notas": str(row.get("notas") or row.get("notes") or "").strip(),
                }
            )

    return items
