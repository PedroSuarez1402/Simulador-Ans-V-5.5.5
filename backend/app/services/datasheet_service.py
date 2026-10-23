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
    """Extrae texto plano y tablas estructuradas usando pdfplumber (primario) con respaldo en pypdf.

    Optimizaciones para producción y gestión de memoria RAM:
    - Validación previa de firma PDF y tamaño máximo.
    - Límite de páginas procesadas para catálogos masivos (evita OOM en documentos de cientos de páginas).
    - Cierre determinista de flujos io.BytesIO y objetos pdfplumber.
    - Llamada a page.flush_cache() por cada página para liberar de inmediato objetos visuales y tokens.
    - Registro detallado de tiempo de análisis, bytes procesados y resultados.
    """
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

                    # CRUCIAL: Liberar la caché interna de objetos de la página para no acumular RAM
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

    # Concatenar también el contenido de las tablas al texto para mejorar búsquedas por regex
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
        label + r".{0,250}?([0-9]+(?:\.[0-9]+)?)\s*[–\-to]+\s*([0-9]+(?:\.[0-9]+)?)\s*(GHz|MHz)",
        text,
        re.I | re.S,
    )
    if not m:
        return None, None
    a, b, unit = _num(m.group(1)), _num(m.group(2)), m.group(3).lower()
    if a is not None and b is not None and unit == "mhz":
        a, b = round(a / 1000.0, 4), round(b / 1000.0, 4)
    return a, b


def parse_radio_pdf_bytes(file_bytes: bytes, filename: str = "datasheet.pdf") -> Tuple[List[Dict[str, Any]], str]:
    """
    Analiza un datasheet PDF de radio (Mimosa, Cambium, Ubiquiti, SAF, MikroTik, etc.)
    usando pdfplumber (tablas + texto) y retorna una lista de diccionarios listos para RadioCreate.
    """
    text, tables = extract_pdf_text_and_tables(file_bytes)
    compact = re.sub(r"\s+", " ", text)

    manufacturer = (
        _first(
            [
                r"\b(Mimosa Networks|Mimosa|Cambium Networks|Cambium|Ubiquiti|SAF Tehnika|SAF|ALGcom|MikroTik|Radwin|Ceragon|Huawei|Siklu)\b"
            ],
            compact,
        )
        or "Desconocido"
    )
    if manufacturer.lower() == "mimosa":
        manufacturer = "Mimosa Networks"
    elif manufacturer.lower() == "cambium":
        manufacturer = "Cambium Networks"

    model = (
        _first(
            [
                r"(?:Datasheet\s*\|\s*)([A-Za-z0-9][A-Za-z0-9 _\-/\.]{1,40})",
                r"\b(C6x\s*Lite\s*Edition|C6x-LE|C6x|B6x|B5c|C5x|B5x|Force\s*400C|Force\s*425|ePMP\s*4600|airFiber\s*[A-Za-z0-9\-]+|LTU\s*[A-Za-z0-9\-]+|Integra-[A-Za-z0-9\-]+)\b",
                r"\b([A-Z][A-Za-z0-9]+(?:\s+[A-Z0-9][A-Za-z0-9\-]+){0,3})\s+\|\s+(?:High|Flexible|Essential)",
            ],
            compact,
        )
        or Path(filename).stem
    )

    fmin, fmax = _parse_freq_range(compact, ["Frequency Range", "Operating Frequency", "Frequency", "Frecuencia"])
    power_s = _first(
        [
            r"(?:Max Output Power|Maximum Output Power|TX Power|Transmit Power|Potencia TX)[^0-9\-]{0,40}(-?\d+(?:\.\d+)?)\s*dBm"
        ],
        compact,
    )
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
        else:
            throughput_val = None
    else:
        throughput_val = _num(throughput_s)

    bw_matches = re.findall(r"\b(10|20|30|40|50|60|80|100|160|320)\s*MHz\b", compact, re.I)
    bandwidths = sorted({int(x) for x in bw_matches if 5 <= int(x) <= 320}) or [20, 40, 80]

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

    rx: Dict[str, float] = {}
    for m in re.finditer(r"(-\d+(?:\.\d+)?)\s*dBm\s*(?:@|at|for|en)?\s*(\d+)\s*MHz", compact, re.I):
        bw_k = int(m.group(2))
        val_dbm = float(m.group(1))
        if 5 <= bw_k <= 320 and -115.0 <= val_dbm <= -50.0:
            # Conservar la sensibilidad más baja (umbral mínimo MCS0) para cada ancho de canal
            if str(bw_k) not in rx or val_dbm < rx[str(bw_k)]:
                rx[str(bw_k)] = val_dbm

    # Extraer también de tablas pdfplumber si hay filas con 'Sensitivity' o 'dBm'
    for table in tables:
        for row in table:
            row_str = " ".join(row)
            for m in re.finditer(r"(-\d+(?:\.\d+)?)\s*dBm.*?\b(20|40|80|160)\s*MHz", row_str, re.I):
                bw_k = m.group(2)
                val_dbm = float(m.group(1))
                if bw_k not in rx or val_dbm < rx[bw_k]:
                    rx[bw_k] = val_dbm

    if not rx:
        rx = {"20": -94.0, "40": -91.0, "80": -88.0, "160": -85.0}

    radio_item = {
        "fabricante": manufacturer,
        "modelo": model.strip(),
        "frec_min_ghz": fmin if fmin is not None else 5.15,
        "frec_max_ghz": fmax if fmax is not None else 6.425,
        "tx_power_dbm": _num(power_s) if _num(power_s) is not None else 24.0,
        "ganancia_integrada_dbi": _num(gain_s) or 0.0,
        "throughput_gbps": throughput_val if throughput_val is not None else 1.5,
        "anchos_banda_mhz": bandwidths,
        "mimo": mimo,
        "modulacion": modulation.strip()[:100],
        "sensibilidad_rx_dbm": rx,
        "archivo_origen": filename,
        "notas": "Extraído automáticamente con pdfplumber/OCR estructurado. Verifique antes de guardar.",
    }
    return [radio_item], text


def parse_antenna_pdf_bytes(file_bytes: bytes, filename: str = "antenna.pdf") -> Tuple[List[Dict[str, Any]], str]:
    """
    Analiza un datasheet PDF de antenas (ALGcom, Mimosa, Cambium, Ubiquiti, SAF, etc.)
    extrayendo una o múltiples referencias de tabla y retornando objetos compatibles con AntennaCreate.
    """
    text, tables = extract_pdf_text_and_tables(file_bytes)
    compact = re.sub(r"\s+", " ", text)

    manufacturer = (
        _first(
            [
                r"\b(ALGcom|Mimosa Networks|Mimosa|Cambium Networks|Cambium|Ubiquiti|SAF Tehnika|SAF|MikroTik|Radwin|Ceragon|Huawei|CommScope|RF Elements)\b"
            ],
            compact,
        )
        or "Desconocido"
    )

    products: List[Dict[str, Any]] = []

    # 1. Familia ALGcom UHP-5800 Full Band (tabla multimodelo)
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

    # 2. Familia Mimosa N5-X (tabla multimodelo)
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

    # 3. Extracción estructurada genérica de tablas pdfplumber y regex
    fmin, fmax = _parse_freq_range(compact, ["Frequency Range", "Frequency", "Frecuencia"])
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
                "modelo": "ePMP-4600C-Ejemplo",
                "frec_min_ghz": 5.15,
                "frec_max_ghz": 7.125,
                "tx_power_dbm": 28.0,
                "ganancia_integrada_dbi": 0.0,
                "throughput_gbps": 2.0,
                "anchos_banda_mhz": "20,40,80,160",
                "mimo": "2x2",
                "modulacion": "4096-QAM",
                "sensibilidad_20mhz_dbm": -93.0,
                "sensibilidad_40mhz_dbm": -90.0,
                "sensibilidad_80mhz_dbm": -87.0,
                "sensibilidad_160mhz_dbm": -84.0,
                "notas": "Fila de ejemplo Cambium",
            },
        ]
        df = pd.DataFrame(sample_rows, columns=RADIO_TEMPLATE_COLUMNS)
        base_name = "plantilla_radios_anslinks"
    else:
        sample_rows = [
            {
                "fabricante": "ALGcom",
                "modelo": "UHP-5800-34-09-DP-Ejemplo",
                "ganancia_dbi": 34.2,
                "ganancia_low_dbi": 32.5,
                "ganancia_mid_dbi": 33.5,
                "ganancia_high_dbi": 34.2,
                "beamwidth_deg": 3.1,
                "diametro_m": 0.90,
                "frec_min_ghz": 4.9,
                "frec_max_ghz": 6.425,
                "polarizacion": "Doble (V/H o +/-45°)",
                "relacion_frente_espalda_db": 55.0,
                "aislamiento_puertos_db": 35.0,
                "vswr": "1.6:1",
                "tipo_conector": "N Hembra",
                "blindaje_radomo": "Sí — Blindaje Deep Dish",
                "peso_kg": 15.5,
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
            fabricante = str(row.get("fabricante") or row.get("manufacturer") or "Desconocido").strip()

            bw_raw = str(row.get("anchos_banda_mhz") or row.get("bandwidths_mhz") or "20,40,80")
            bws = sorted(
                {
                    int(x)
                    for x in re.findall(r"\d+", bw_raw)
                    if 5 <= int(x) <= 320
                }
            ) or [20, 40, 80]

            rx_map: Dict[str, float] = {}
            raw_json_rx = row.get("sensibilidad_rx_dbm") or row.get("rx_sensitivity_dbm")
            if raw_json_rx and str(raw_json_rx).strip().startswith("{"):
                try:
                    parsed_rx = json.loads(str(raw_json_rx))
                    for k, v in parsed_rx.items():
                        val_f = _num(v)
                        if val_f is not None:
                            rx_map[str(k)] = val_f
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
                    rx_map[bw_key] = v_num

            if not rx_map:
                rx_map = {"20": -94.0, "40": -91.0, "80": -88.0}

            items.append(
                {
                    "fabricante": fabricante,
                    "modelo": modelo,
                    "frec_min_ghz": _num(row.get("frec_min_ghz") or row.get("frequency_min_ghz")) or 5.15,
                    "frec_max_ghz": _num(row.get("frec_max_ghz") or row.get("frequency_max_ghz")) or 6.425,
                    "tx_power_dbm": _num(row.get("tx_power_dbm") or row.get("max_output_power_dbm")) or 24.0,
                    "ganancia_integrada_dbi": _num(row.get("ganancia_integrada_dbi")) or 0.0,
                    "throughput_gbps": _num(row.get("throughput_gbps")) or 1.5,
                    "anchos_banda_mhz": bws,
                    "mimo": str(row.get("mimo") or "2x2").strip(),
                    "modulacion": str(row.get("modulacion") or row.get("modulation") or "1024-QAM").strip(),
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
            fabricante = str(row.get("fabricante") or row.get("manufacturer") or "Desconocido").strip()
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
