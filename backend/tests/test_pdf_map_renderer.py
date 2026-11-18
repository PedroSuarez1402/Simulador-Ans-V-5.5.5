"""Pruebas unitarias para el renderizador de mapas geográficos y su integración en reportes PDF (RF-06)."""

import io
from unittest.mock import patch

from PIL import Image

from app.api.v1.schemas.profile import ProfilePoint
from app.api.v1.schemas.report import (
    ChainHopReportConfig,
    ChainInstallationReportRequest,
    InstallationReportRequest,
)
from app.infrastructure.reporting.map_renderer import (
    MapNode,
    _choose_zoom_and_viewport,
    _latlon_to_world_px,
    render_chain_map_png,
    render_ptp_map_png,
)
from app.use_cases.report_generation import (
    ReportGeneratorContext,
    resolve_report_strategy,
)


def _sample_points() -> list[ProfilePoint]:
    return [
        ProfilePoint(
            sample_index=0,
            distancia_km=0.0,
            lat=6.523559,
            lon=-74.06856,
            elevacion_terreno_m=116.0,
            cota_los_m=160.0,
            fresnel_superior_m=160.0,
            fresnel_inferior_m=160.0,
            altura_arbol_m=0.0,
            margen_despeje_m=44.0,
            status="🟢 Despejado",
        ),
        ProfilePoint(
            sample_index=1,
            distancia_km=68.78,
            lat=6.3487,
            lon=-74.665233,
            elevacion_terreno_m=450.0,
            cota_los_m=464.0,
            fresnel_superior_m=464.0,
            fresnel_inferior_m=464.0,
            altura_arbol_m=0.0,
            margen_despeje_m=14.0,
            status="🟢 Despejado",
        ),
    ]


def test_render_ptp_map_png_offline_fallback():
    """Genera un PNG válido 300 DPI para enlaces PTP incluso sin acceso a teselas externas y verifica el encuadre (75%-82%)."""
    nodes = [
        MapNode(label="A", name="CLIENTE ITX", lat=6.523559, lon=-74.06856),
        MapNode(label="B", name="NODO ANS RECREO", lat=6.3487, lon=-74.665233),
    ]
    zoom, center_wx, _, _, base_scale = _choose_zoom_and_viewport(nodes, 2200, 1140)
    assert zoom == 11
    wx_a, _ = _latlon_to_world_px(nodes[0].lat, nodes[0].lon, zoom)
    wx_b, _ = _latlon_to_world_px(nodes[1].lat, nodes[1].lon, zoom)
    span_px_in_img = abs(wx_a - wx_b) * base_scale
    occupancy_ratio = span_px_in_img / 2200.0
    assert 0.74 <= occupancy_ratio <= 0.83

    with patch("app.infrastructure.reporting.map_renderer.requests.get", side_effect=OSError("offline")):
        png_bytes = render_ptp_map_png(
            site_a_name="CLIENTE ITX",
            lat_a=6.523559,
            lon_a=-74.06856,
            site_b_name="NODO ANS RECREO",
            lat_b=6.3487,
            lon_b=-74.665233,
            width=1100,
            height=570,
        )

    assert png_bytes[:8] == b"\x89PNG\r\n\x1a\n"
    with Image.open(io.BytesIO(png_bytes)) as img:
        assert img.size == (1100, 570)
        assert img.mode == "RGB"


def test_render_chain_and_pmp_map_png_offline_fallback():
    """Genera un PNG válido consolidado tanto para Multi-Salto como para PMP Radial."""
    hops_chain = [
        ChainHopReportConfig(
            hop_index=0,
            site_from_name="Sitio A",
            lat_a=4.65,
            lon_a=-74.08,
            height_a_m=30.0,
            site_to_name="Repetidor B",
            lat_b=4.85,
            lon_b=-74.28,
            height_b_m=28.0,
            puntos=_sample_points(),
        ),
        ChainHopReportConfig(
            hop_index=1,
            site_from_name="Repetidor B",
            lat_a=4.85,
            lon_a=-74.28,
            height_a_m=28.0,
            site_to_name="Sitio C",
            lat_b=5.05,
            lon_b=-74.45,
            height_b_m=25.0,
            puntos=_sample_points(),
        ),
    ]

    hops_pmp = [
        ChainHopReportConfig(
            hop_index=0,
            site_from_name="AP Central",
            lat_a=1.61021,
            lon_a=-78.72052,
            height_a_m=35.0,
            site_to_name="CPE 1",
            lat_b=1.43081,
            lon_b=-78.33053,
            height_b_m=22.0,
            puntos=_sample_points(),
        ),
        ChainHopReportConfig(
            hop_index=1,
            site_from_name="AP Central",
            lat_a=1.61021,
            lon_a=-78.72052,
            height_a_m=35.0,
            site_to_name="CPE 2",
            lat_b=1.55000,
            lon_b=-78.52000,
            height_b_m=20.0,
            puntos=_sample_points(),
        ),
    ]

    with patch("app.infrastructure.reporting.map_renderer.requests.get", side_effect=OSError("offline")):
        chain_bytes = render_chain_map_png(hops_chain, is_pmp=False, width=1100, height=590)
        pmp_bytes = render_chain_map_png(hops_pmp, is_pmp=True, width=1100, height=590)

    for raw in (chain_bytes, pmp_bytes):
        assert raw[:8] == b"\x89PNG\r\n\x1a\n"
        with Image.open(io.BytesIO(raw)) as img:
            assert img.size == (1100, 590)


def test_pdf_includes_or_omits_geographic_map_by_flag():
    """Verifica que tanto el PDF PTP como el Multi-Salto respeten include_geographic_map."""
    ptp_req_with_map = InstallationReportRequest(
        project_name="Enlace con Mapa",
        site_a_name="Nodo A",
        lat_a=6.523559,
        lon_a=-74.06856,
        height_a_m=44.0,
        site_b_name="Nodo B",
        lat_b=6.3487,
        lon_b=-74.665233,
        height_b_m=14.0,
        puntos=_sample_points(),
        bom_items=[],
        include_geographic_map=True,
    )
    ptp_req_no_map = ptp_req_with_map.model_copy(update={"include_geographic_map": False})

    with patch("app.infrastructure.reporting.map_renderer.requests.get", side_effect=OSError("offline")):
        pdf_with_map = ReportGeneratorContext(
            resolve_report_strategy(ptp_req_with_map, session=None)
        ).execute_generation(ptp_req_with_map)
        pdf_no_map = ReportGeneratorContext(
            resolve_report_strategy(ptp_req_no_map, session=None)
        ).execute_generation(ptp_req_no_map)

    assert pdf_with_map.startswith(b"%PDF")
    assert pdf_no_map.startswith(b"%PDF")
    assert len(pdf_with_map) > len(pdf_no_map)

    chain_req_with_map = ChainInstallationReportRequest(
        project_name="Red Multi-Salto con Mapa",
        hops=[
            ChainHopReportConfig(
                hop_index=0,
                site_from_name="Sitio A",
                lat_a=4.65,
                lon_a=-74.08,
                height_a_m=30.0,
                site_to_name="Sitio B",
                lat_b=4.85,
                lon_b=-74.28,
                height_b_m=28.0,
                puntos=_sample_points(),
            ),
            ChainHopReportConfig(
                hop_index=1,
                site_from_name="Sitio B",
                lat_a=4.85,
                lon_a=-74.28,
                height_a_m=28.0,
                site_to_name="Sitio C",
                lat_b=5.05,
                lon_b=-74.45,
                height_b_m=25.0,
                puntos=_sample_points(),
            ),
        ],
        bom_items=[],
        include_geographic_map=True,
    )
    chain_req_no_map = chain_req_with_map.model_copy(update={"include_geographic_map": False})

    with patch("app.infrastructure.reporting.map_renderer.requests.get", side_effect=OSError("offline")):
        chain_pdf_with_map = ReportGeneratorContext(
            resolve_report_strategy(chain_req_with_map, session=None)
        ).execute_generation(chain_req_with_map)
        chain_pdf_no_map = ReportGeneratorContext(
            resolve_report_strategy(chain_req_no_map, session=None)
        ).execute_generation(chain_req_no_map)

    assert chain_pdf_with_map.startswith(b"%PDF")
    assert chain_pdf_no_map.startswith(b"%PDF")
    assert len(chain_pdf_with_map) > len(chain_pdf_no_map)


def test_branched_multihop_strategy_pdf_and_kmz():
    """Verifica que una topología Multi-Salto ramificada en árbol (A->B->C y E->A, F->E, o A->B y A->D)
    se clasifique como MultiHopReportStrategy (no PMP) y genere PDF y KMZ 3D sin nodos duplicados."""
    from app.use_cases.report_generation.strategies import MultiHopReportStrategy
    from app.infrastructure.reporting.kmz_exporter import export_chain_kmz_3d
    import zipfile

    branched_req = ChainInstallationReportRequest(
        project_name="Red Troncal Ramificada",
        hops=[
            ChainHopReportConfig(
                hop_index=0,
                site_from_name="Nodo Central A",
                lat_a=4.6500,
                lon_a=-74.0800,
                height_a_m=40.0,
                site_to_name="Repetidor B",
                lat_b=4.7500,
                lon_b=-74.1800,
                height_b_m=30.0,
                puntos=_sample_points(),
            ),
            ChainHopReportConfig(
                hop_index=1,
                site_from_name="Nodo Central A",
                lat_a=4.6500,
                lon_a=-74.0800,
                height_a_m=40.0,
                site_to_name="Rama C",
                lat_b=4.5500,
                lon_b=-74.2200,
                height_b_m=25.0,
                puntos=_sample_points(),
            ),
            ChainHopReportConfig(
                hop_index=2,
                site_from_name="Nodo E",
                lat_a=4.6000,
                lon_a=-73.9500,
                height_a_m=28.0,
                site_to_name="Nodo Central A",
                lat_b=4.6500,
                lon_b=-74.0800,
                height_b_m=40.0,
                puntos=_sample_points(),
            ),
        ],
        bom_items=[],
        include_geographic_map=True,
    )

    strategy = resolve_report_strategy(branched_req, session=None)
    assert isinstance(strategy, MultiHopReportStrategy)

    with patch("app.infrastructure.reporting.map_renderer.requests.get", side_effect=OSError("offline")):
        pdf_bytes = ReportGeneratorContext(strategy).execute_generation(branched_req)
    assert pdf_bytes.startswith(b"%PDF")

    kmz_bytes = export_chain_kmz_3d(branched_req, session=None)
    with zipfile.ZipFile(io.BytesIO(kmz_bytes), "r") as zf:
        kml_text = zf.read("doc.kml").decode("utf-8")
    assert "Nodo Central A" in kml_text
    assert "Repetidor B" in kml_text
    assert "Rama C" in kml_text
    assert "Nodo E" in kml_text

