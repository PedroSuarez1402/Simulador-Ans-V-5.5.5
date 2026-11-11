"""Subcapa de infraestructura para parseo de archivos externos (KMZ/KML, PDFs y hojas de datos)."""

from app.infrastructure.parsers.kmz_parser import MAX_KMZ_SIZE_BYTES, parse_kmz_placemarks
from app.infrastructure.parsers.pdf_parser import (
    ANTENNA_TEMPLATE_COLUMNS,
    RADIO_TEMPLATE_COLUMNS,
    _extract_multicolumn_antenna_family,
    _extract_rx_sensitivity_structure,
    _extract_tx_power_dbm,
    extract_pdf_text_and_tables,
    generate_template_bytes,
    parse_antenna_pdf_bytes,
    parse_bulk_spreadsheet,
    parse_radio_pdf_bytes,
    validate_pdf_bytes,
)

__all__ = [
    "ANTENNA_TEMPLATE_COLUMNS",
    "MAX_KMZ_SIZE_BYTES",
    "RADIO_TEMPLATE_COLUMNS",
    "_extract_multicolumn_antenna_family",
    "_extract_rx_sensitivity_structure",
    "_extract_tx_power_dbm",
    "extract_pdf_text_and_tables",
    "generate_template_bytes",
    "parse_antenna_pdf_bytes",
    "parse_bulk_spreadsheet",
    "parse_kmz_placemarks",
    "parse_radio_pdf_bytes",
    "validate_pdf_bytes",
]
