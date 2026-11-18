"""Fachada de ingesta multiformato de datasheets RF (PDF y Excel/CSV).

Re-exporta los módulos separados por responsabilidad en `app.infrastructure.parsers`:
- `pdf_extractor`: validación PDF, extracción pdfplumber/pypdf y `BasePdfDatasheetParser` (Template Method).
- `radio_pdf_parser`: `RadioPdfParser` (Strategy) y extracción de TX/MCS.
- `antenna_families`: catálogo declarativo de familias conocidas (ALGcom UHP / Mimosa N5-X).
- `antenna_pdf_parser`: `AntennaPdfParser` (Strategy) y tablas multicolumna.
- `spreadsheet_parser`: plantillas y carga masiva Excel/CSV.
"""

from app.infrastructure.parsers.antenna_pdf_parser import (
    AntennaPdfParser,
    extract_multicolumn_antenna_family,
    extract_multicolumn_antenna_family as _extract_multicolumn_antenna_family,
    parse_antenna_pdf_bytes,
)
from app.infrastructure.parsers.pdf_extractor import (
    BasePdfDatasheetParser,
    extract_pdf_text_and_tables,
    first_regex_match as _first,
    normalize_manufacturer_name as _normalize_manufacturer_name,
    parse_frequency_range as _parse_freq_range,
    parse_numeric_value as _num,
    validate_pdf_bytes,
)
from app.infrastructure.parsers.radio_pdf_parser import (
    RadioPdfParser,
    extract_rx_sensitivity_structure,
    extract_rx_sensitivity_structure as _extract_rx_sensitivity_structure,
    extract_tx_power_dbm,
    extract_tx_power_dbm as _extract_tx_power_dbm,
    parse_radio_pdf_bytes,
)
from app.infrastructure.parsers.spreadsheet_parser import (
    ANTENNA_TEMPLATE_COLUMNS,
    RADIO_TEMPLATE_COLUMNS,
    generate_template_bytes,
    parse_bulk_spreadsheet,
)

__all__ = [
    "ANTENNA_TEMPLATE_COLUMNS",
    "AntennaPdfParser",
    "BasePdfDatasheetParser",
    "RADIO_TEMPLATE_COLUMNS",
    "RadioPdfParser",
    "_extract_multicolumn_antenna_family",
    "_extract_rx_sensitivity_structure",
    "_extract_tx_power_dbm",
    "_first",
    "_normalize_manufacturer_name",
    "_num",
    "_parse_freq_range",
    "extract_multicolumn_antenna_family",
    "extract_pdf_text_and_tables",
    "extract_rx_sensitivity_structure",
    "extract_tx_power_dbm",
    "generate_template_bytes",
    "parse_antenna_pdf_bytes",
    "parse_bulk_spreadsheet",
    "parse_radio_pdf_bytes",
    "validate_pdf_bytes",
]
