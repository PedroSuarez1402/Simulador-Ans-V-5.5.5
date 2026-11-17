"""Subcapa de infraestructura para reportes (PDF, gráficas Pillow, BOM y KMZ 3D)."""

from app.infrastructure.reporting.bom_builder import (
    _build_bom_table,
    _infer_antenna_part_number,
    _infer_radio_part_number,
    generate_chain_bom,
    generate_default_bom,
)
from app.infrastructure.reporting.chart_renderer import (
    _ensure_hop_profile_points,
    render_profile_chart_png,
)
from app.infrastructure.reporting.map_renderer import (
    MapLink,
    MapNode,
    render_chain_map_png,
    render_geographic_map_png,
    render_ptp_map_png,
)
from app.infrastructure.reporting.kmz_exporter import (
    _build_fresnel_3d_tube_polygons,
    _offset_lat_lon,
    _square_footprint_coords,
    export_chain_kmz_3d,
    generate_link_kmz_bytes,
)
from app.infrastructure.reporting.pdf_canvas import (
    _build_kv_table,
    _get_ans_logo_path,
    calculate_antenna_tilt_deg,
    estimate_antenna_beamwidth_deg,
    estimate_magnetic_declination_west,
    format_decimal_cardinal,
    format_dms,
    generate_chain_installation_report_pdf,
    generate_installation_report_pdf,
)

__all__ = [
    "_build_bom_table",
    "_build_fresnel_3d_tube_polygons",
    "_build_kv_table",
    "_ensure_hop_profile_points",
    "_get_ans_logo_path",
    "_infer_antenna_part_number",
    "_infer_radio_part_number",
    "_offset_lat_lon",
    "_square_footprint_coords",
    "calculate_antenna_tilt_deg",
    "estimate_antenna_beamwidth_deg",
    "estimate_magnetic_declination_west",
    "export_chain_kmz_3d",
    "format_decimal_cardinal",
    "format_dms",
    "generate_chain_bom",
    "generate_chain_installation_report_pdf",
    "generate_default_bom",
    "generate_installation_report_pdf",
    "generate_link_kmz_bytes",
    "MapLink",
    "MapNode",
    "render_chain_map_png",
    "render_geographic_map_png",
    "render_profile_chart_png",
    "render_ptp_map_png",
]
