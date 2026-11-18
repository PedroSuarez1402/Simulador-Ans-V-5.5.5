"""Utilidades comunes de texto/regex, validación de seguridad PDF y Template Method base."""

from abc import ABC, abstractmethod
import io
import logging
import re
import time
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

_NUM_RE = re.compile(r"[-+]?\d+(?:\.\d+)?")
_WS_RE = re.compile(r"\s+")

_MANUFACTURER_ALIASES: Dict[str, str] = {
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


def parse_numeric_value(val: Any) -> Optional[float]:
    """Convierte un valor a flotante limpiando unidades o símbolos comunes."""
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return None
    s = str(val).strip()
    if not s or s.lower() in ("nan", "none", "null", ""):
        return None
    m = _NUM_RE.search(s.replace(",", "."))
    if not m:
        return None
    try:
        return float(m.group(0))
    except Exception:
        return None


def first_regex_match(patterns: List[str], text: str, flags: int = re.I | re.S) -> Optional[str]:
    """Retorna el primer grupo coincidente de una lista de expresiones regulares."""
    for p in patterns:
        m = re.search(p, text, flags)
        if m:
            return m.group(1).strip()
    return None


def normalize_manufacturer_name(raw_name: Optional[str]) -> str:
    """Normaliza la capitalización de fabricantes reconocidos de telecomunicaciones."""
    if not raw_name:
        return "Desconocido"
    clean = raw_name.strip()
    return _MANUFACTURER_ALIASES.get(clean.lower(), clean)


def parse_frequency_range(text: str, labels: List[str]) -> Tuple[Optional[float], Optional[float]]:
    """Extrae rango de frecuencia en GHz a partir de etiquetas comunes."""
    label = "(?:" + "|".join(labels) + ")"
    m = re.search(
        label + r".{0,250}?([0-9]+(?:[.,][0-9]+)?)\s*(?:GHz|MHz)?\s*[–\-to a]+\s*([0-9]+(?:[.,][0-9]+)?)\s*(GHz|MHz)",
        text,
        re.I | re.S,
    )
    if not m:
        return None, None
    a, b, unit = parse_numeric_value(m.group(1)), parse_numeric_value(m.group(2)), m.group(3).lower()
    if a is not None and b is not None and unit == "mhz":
        a, b = round(a / 1000.0, 4), round(b / 1000.0, 4)
    return a, b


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
    """Extrae texto plano y tablas usando pdfplumber (primario) con respaldo en pypdf."""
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
                        for t in page.extract_tables() or []:
                            cleaned = [
                                [str(cell or "").strip().replace("\n", " ") for cell in row]
                                for row in t
                                if row
                            ]
                            if cleaned:
                                all_tables.append(cleaned)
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

    table_lines = [" | ".join(c for c in row if c) for t in all_tables for row in t]
    full_text = "\n".join(pages_text)
    if table_lines:
        full_text = full_text + "\n" + "\n".join(table_lines)

    logger.info(
        "PDF procesado exitosamente: %.1f KB, %d/%d págs en %.1f ms (%d tablas extraídas)",
        len(file_bytes) / 1024.0,
        pages_processed,
        total_pages,
        (time.time() - t0) * 1000.0,
        len(all_tables),
    )
    return full_text, all_tables


class BasePdfDatasheetParser(ABC):
    """Template Method base para parsers de datasheets PDF (radios y antenas)."""

    def parse(self, file_bytes: bytes, filename: str) -> Tuple[List[Dict[str, Any]], str]:
        text, tables = extract_pdf_text_and_tables(file_bytes)
        compact = _WS_RE.sub(" ", text)
        products = self._parse_document(text, compact, tables, filename)
        return products, text

    @abstractmethod
    def _parse_document(
        self,
        text: str,
        compact: str,
        tables: List[List[List[str]]],
        filename: str,
    ) -> List[Dict[str, Any]]:
        """Implementa la extracción específica de entidades del datasheet."""
