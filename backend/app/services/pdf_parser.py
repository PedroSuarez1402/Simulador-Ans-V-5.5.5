"""Módulo parser de datasheets PDF para radios y antenas (alias compatible con `datasheet_service`)."""

from app.services.datasheet_service import (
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
    "RADIO_TEMPLATE_COLUMNS",
    "_extract_multicolumn_antenna_family",
    "_extract_rx_sensitivity_structure",
    "_extract_tx_power_dbm",
    "extract_pdf_text_and_tables",
    "generate_template_bytes",
    "parse_antenna_pdf_bytes",
    "parse_bulk_spreadsheet",
    "parse_radio_pdf_bytes",
    "validate_pdf_bytes",
]
