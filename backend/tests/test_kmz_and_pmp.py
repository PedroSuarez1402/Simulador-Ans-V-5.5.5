"""Pruebas unitarias y de contrato para el importador KMZ y el motor Multipunto (PMP).

Ejecuta directamente los controladores FastAPI (`import_kmz_file` y `compute_pmp_rf_budget`)
con sesión SQLite en memoria y mocks deterministas de DEM para operar sin sockets de red.
"""

import io
import sys
import zipfile
from pathlib import Path
from unittest.mock import patch

backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

import numpy as np
import pytest
from fastapi import HTTPException
from sqlmodel import Session, SQLModel, create_engine

from app.api.v1.endpoints.import_export import import_kmz_file
from app.api.v1.endpoints.rf import compute_pmp_rf_budget
from app.api.v1.schemas.rf import PmpApInput, PmpBudgetRequest, PmpCpeInput
from app.domain.rf_math import haversine_distance
from app.infrastructure.parsers.kmz_parser import parse_kmz_placemarks


class _MemoryUploadFile:
    """Doble de prueba ligero compatible con UploadFile en memoria sin requerir event loop con sockets."""

    def __init__(self, filename: str, data: bytes):
        self.filename = filename
        self._data = data

    async def read(self) -> bytes:
        return self._data


def _run_immediate_coro(coro):
    """Ejecuta una corrutina inmediata en memoria sin abrir socketpair() en Windows."""
    try:
        coro.send(None)
    except StopIteration as stop:
        return stop.value
    finally:
        coro.close()
    raise RuntimeError("La corrutina intentó suspenderse en I/O externo inesperado.")


@pytest.fixture
def sqlite_session():
    """Sesión SQLModel aislada sobre SQLite en memoria."""
    sqlite_engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(sqlite_engine)
    with Session(sqlite_engine) as s:
        yield s


def _build_sample_kmz_bytes() -> bytes:
    kml_xml = """<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Proyecto Multipunto Casanare</name>
    <Folder>
      <name>Estaciones y Suscriptores</name>
      <Placemark>
        <name>AP Cerro Buenavista</name>
        <Point>
          <coordinates>-72.851150,4.845631,632</coordinates>
        </Point>
      </Placemark>
      <Placemark>
        <name>CPE Planta Norte</name>
        <Point>
          <coordinates>-72.801200,4.812340,410</coordinates>
        </Point>
      </Placemark>
      <Placemark>
        <name>CPE Estación Sur</name>
        <MultiGeometry>
          <Point>
            <coordinates>-72.785400,4.789120,380</coordinates>
          </Point>
        </MultiGeometry>
      </Placemark>
      <Placemark>
        <name>Ruta Fibra (Sin Point)</name>
        <LineString>
          <coordinates>-72.85115,4.84563,0 -72.80120,4.81234,0</coordinates>
        </LineString>
      </Placemark>
    </Folder>
  </Document>
</kml>"""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("doc.kml", kml_xml.encode("utf-8"))
    return buf.getvalue()


def _mock_elevation_profile(lat_a, lon_a, lat_b, lon_b, samples=24, **kwargs):
    n = max(2, int(samples))
    lats = np.linspace(lat_a, lat_b, n)
    lons = np.linspace(lon_a, lon_b, n)
    total_d = haversine_distance(lat_a, lon_a, lat_b, lon_b)
    dists = np.linspace(0.0, total_d, n)
    elevs = np.linspace(620.0, 340.0, n)
    return [
        {
            "sample_index": idx,
            "lat": round(float(lats[idx]), 6),
            "lon": round(float(lons[idx]), 6),
            "distancia_km": round(float(dists[idx]), 4),
            "elevacion_m": round(float(elevs[idx]), 2),
            "fuente": "Mock DEM Determinista",
        }
        for idx in range(n)
    ]


def test_parse_kmz_placemarks_unit():
    """Verifica que kmz_parser extraiga únicamente los Placemark con Point y convierta lon,lat -> lat,lon."""
    kmz_bytes = _build_sample_kmz_bytes()
    pts = parse_kmz_placemarks(kmz_bytes, filename="casanare.kmz")

    assert len(pts) == 3
    assert pts[0] == {"name": "AP Cerro Buenavista", "lat": 4.845631, "lon": -72.85115}
    assert pts[1] == {"name": "CPE Planta Norte", "lat": 4.81234, "lon": -72.8012}
    assert pts[2] == {"name": "CPE Estación Sur", "lat": 4.78912, "lon": -72.7854}


def test_import_kmz_endpoint_controller():
    """Valida el controlador POST /api/v1/import/kmz tanto para archivos válidos como corruptos."""
    kmz_bytes = _build_sample_kmz_bytes()
    upload = _MemoryUploadFile(filename="sitios_red.kmz", data=kmz_bytes)
    data = _run_immediate_coro(import_kmz_file(file=upload))  # type: ignore[arg-type]

    assert isinstance(data, list)
    assert len(data) == 3
    assert data[0].name == "AP Cerro Buenavista"
    assert data[0].lat == pytest.approx(4.845631, abs=1e-6)
    assert data[0].lon == pytest.approx(-72.85115, abs=1e-6)

    bad_upload = _MemoryUploadFile(filename="corrupto.kmz", data=b"NOT_A_ZIP_OR_KML")
    with pytest.raises(HTTPException) as exc_info:
        _run_immediate_coro(import_kmz_file(file=bad_upload))  # type: ignore[arg-type]
    assert exc_info.value.status_code == 400


def test_pmp_budget_endpoint_controller(sqlite_session):
    """Valida POST /api/v1/rf/pmp-budget calculando simultáneamente múltiples CPEs contra un AP."""
    req = PmpBudgetRequest(
        ap=PmpApInput(
            name="Estación Base AP Buenavista",
            lat=4.845631,
            lon=-72.851150,
            height_m=35.0,
            antenna_gain_dbi=17.5,
            potencia_tx_dbm=27.0,
            frecuencia_ghz=5.80,
            ancho_canal_mhz=40,
            perdidas_adicionales_db=1.5,
            factor_k=1.333,
            margen_disponibilidad_min_db=28.0,
            sensibilidad_rx_dbm=-89.0,
        ),
        cpes=[
            PmpCpeInput(
                cpe_id="cpe_b",
                name="Nodo B - Planta Norte",
                lat=4.812340,
                lon=-72.801200,
                height_m=15.0,
                antenna_gain_dbi=25.0,
            ),
            PmpCpeInput(
                cpe_id="cpe_c",
                name="Nodo C - Estación Sur",
                lat=4.789120,
                lon=-72.785400,
                height_m=18.0,
                antenna_gain_dbi=27.0,
            ),
            PmpCpeInput(
                cpe_id="cpe_d",
                name="Nodo D - Sede Este",
                lat=4.835000,
                lon=-72.770000,
                height_m=12.0,
                antenna_gain_dbi=25.0,
            ),
        ],
        samples_per_cpe=24,
        provider="Open-Meteo",
        suavizado=True,
    )

    with patch("app.api.v1.endpoints.elevation.get_elevation_profile", side_effect=_mock_elevation_profile):
        res = compute_pmp_rf_budget(request=req, session=sqlite_session)

    body = res.model_dump()
    assert body["total_cpes"] == 3
    assert len(body["results"]) == 3

    for idx, cpe_id in enumerate(["cpe_b", "cpe_c", "cpe_d"]):
        item = body["results"][idx]
        assert item["cpe_id"] == cpe_id
        assert item["distancia_km"] > 0
        assert item["fspl_db"] > 100
        assert "fade_margin_db" in item
        assert 0.0 <= item["disponibilidad_itu_pct"] <= 99.9999
        assert len(item["profile"]["puntos"]) == 24
        assert len(item["budget"]["tabla_mcs"]) >= 12


def test_kmz_fresnel_and_tower_altitude_sync(sqlite_session):
    """Verifica que los vértices iniciales y finales del elipsoide de Fresnel y las torres 3D
    en KMZ (PTP y Multi-Salto/PMP) queden anclados exactamente a elevacion_terreno_m + height_m
    en modo absolute, incluso si puntos traía cota_los_m desactualizada."""
    from app.api.v1.schemas.profile import ProfilePoint
    from app.api.v1.schemas.report import (
        ChainHopReportConfig,
        ChainInstallationReportRequest,
        InstallationReportRequest,
    )
    from app.infrastructure.reporting.kmz_exporter import (
        _build_fresnel_3d_tube_polygons,
        export_chain_kmz_3d,
        generate_link_kmz_bytes,
    )

    # Puntos con cota_los_m intencionalmente desfasada (ej. 9999.0) respecto a elev + height
    stale_points = [
        ProfilePoint(
            sample_index=0,
            distancia_km=0.0,
            lat=4.60,
            lon=-74.08,
            elevacion_terreno_m=500.0,
            cota_los_m=9999.0,
            fresnel_superior_m=9999.0,
            fresnel_inferior_m=9999.0,
            altura_arbol_m=5.0,
        ),
        ProfilePoint(
            sample_index=1,
            distancia_km=5.0,
            lat=4.62,
            lon=-74.06,
            elevacion_terreno_m=520.0,
            cota_los_m=9999.0,
            fresnel_superior_m=9999.0,
            fresnel_inferior_m=9999.0,
            altura_arbol_m=5.0,
        ),
        ProfilePoint(
            sample_index=2,
            distancia_km=10.0,
            lat=4.65,
            lon=-74.04,
            elevacion_terreno_m=600.0,
            cota_los_m=9999.0,
            fresnel_superior_m=9999.0,
            fresnel_inferior_m=9999.0,
            altura_arbol_m=5.0,
        ),
    ]

    mesh_kml = _build_fresnel_3d_tube_polygons(
        puntos=stale_points,
        azimuth_ab_deg=45.0,
        freq_ghz=5.8,
        ratio=0.60,
        num_sides=6,
        height_a_m=42.0,
        height_b_m=18.0,
        lat_a=4.60,
        lon_a=-74.08,
        lat_b=4.65,
        lon_b=-74.04,
    )
    # 500 + 42 = 542.00 m AMSL en inicio; 600 + 18 = 618.00 m AMSL en fin
    assert "-74.080000,4.600000,542.00" in mesh_kml
    assert "-74.040000,4.650000,618.00" in mesh_kml
    assert "9999.00" not in mesh_kml

    ptp_req = InstallationReportRequest(
        project_name="Test KMZ Sync",
        site_a_name="Sitio A",
        lat_a=4.60,
        lon_a=-74.08,
        height_a_m=42.0,
        site_b_name="Sitio B",
        lat_b=4.65,
        lon_b=-74.04,
        height_b_m=18.0,
        frecuencia_ghz=5.8,
        puntos=stale_points,
    )
    kmz_ptp = generate_link_kmz_bytes(ptp_req, None, None, None, None, {})
    with zipfile.ZipFile(io.BytesIO(kmz_ptp), "r") as zf:
        doc_kml = zf.read("doc.kml").decode("utf-8")
    assert "-74.080000,4.600000,542.00" in doc_kml
    assert "-74.040000,4.650000,618.00" in doc_kml
    assert "9999.00" not in doc_kml

    chain_req = ChainInstallationReportRequest(
        project_name="Test Chain KMZ Sync",
        hops=[
            ChainHopReportConfig(
                hop_index=0,
                site_from_name="Sitio A",
                lat_a=4.60,
                lon_a=-74.08,
                height_a_m=42.0,
                site_to_name="Sitio B",
                lat_b=4.65,
                lon_b=-74.04,
                height_b_m=18.0,
                frecuencia_ghz=5.8,
                puntos=stale_points,
            )
        ],
    )
    kmz_chain = export_chain_kmz_3d(chain_req, session=sqlite_session)
    with zipfile.ZipFile(io.BytesIO(kmz_chain), "r") as zf:
        chain_kml = zf.read("doc.kml").decode("utf-8")
    assert "-74.080000,4.600000,542.00" in chain_kml
    assert "-74.040000,4.650000,618.00" in chain_kml
    assert "9999.00" not in chain_kml


def test_multihop_independent_heights_and_rf_params(sqlite_session):
    """Verifica que cada salto conserve alturas, potencia TX, frecuencia y factor K independientes en repetidores."""
    from app.api.v1.endpoints.elevation import compute_chain_profile
    from app.api.v1.endpoints.rf import compute_chain_rf_budget
    from app.api.v1.schemas.profile import ChainHopPairSchema, ChainProfileRequest, SiteNodeSchema
    from app.api.v1.schemas.rf import ChainRFBudgetRequest, HopRFBudgetInput

    site_a = SiteNodeSchema(name="Sitio A", lat=4.60, lon=-74.08, height_m=15.0)
    site_b_hop0 = SiteNodeSchema(name="Sitio B", lat=4.65, lon=-74.04, height_m=15.0)
    site_b_hop1 = SiteNodeSchema(name="Sitio B", lat=4.65, lon=-74.04, height_m=20.0)
    site_c = SiteNodeSchema(name="Sitio C", lat=4.70, lon=-74.00, height_m=20.0)

    with patch(
        "app.infrastructure.elevation.flyweight_cache.FlyweightElevationAdapter.fetch_profile",
        side_effect=_mock_elevation_profile,
    ):
        chain_prof = compute_chain_profile(
            ChainProfileRequest(
                sites=[site_a, site_b_hop1, site_c],
                hops=[
                    ChainHopPairSchema(
                        hop_index=0,
                        site_from=site_a,
                        site_to=site_b_hop0,
                        frecuencia_ghz=5.8,
                        factor_k=1.333,
                    ),
                    ChainHopPairSchema(
                        hop_index=1,
                        site_from=site_b_hop1,
                        site_to=site_c,
                        frecuencia_ghz=6.2,
                        factor_k=1.0,
                    ),
                ],
                frecuencia_ghz=5.8,
                factor_k=1.333,
                samples_per_hop=16,
            )
        )

    assert chain_prof.total_hops == 2
    assert chain_prof.hops[0].site_to.height_m == 15.0
    assert chain_prof.hops[1].site_from.height_m == 20.0
    # Cota LOS en B al final del Salto 0 (elev 340 + 15 = 355) vs inicio del Salto 1 (elev 620 + 20 = 640)
    assert chain_prof.hops[0].profile.puntos[-1].cota_los_m == pytest.approx(340.0 + 15.0, abs=0.1)
    assert chain_prof.hops[1].profile.puntos[0].cota_los_m == pytest.approx(620.0 + 20.0, abs=0.1)

    chain_budget = compute_chain_rf_budget(
        ChainRFBudgetRequest(
            hops=[
                HopRFBudgetInput(
                    hop_index=0,
                    site_from_name="Sitio A",
                    site_to_name="Sitio B",
                    distancia_km=chain_prof.hops[0].profile.distancia_total_km,
                    frecuencia_ghz=5.8,
                    potencia_tx_dbm=25.0,
                    ganancia_antena_a_dbi=30.0,
                    ganancia_antena_b_dbi=30.0,
                    perdidas_adicionales_db=2.0,
                    sensibilidad_rx_dbm=-86.0,
                    margen_disponibilidad_min_db=28.0,
                    ancho_canal_mhz=80,
                    factor_k=1.333,
                ),
                HopRFBudgetInput(
                    hop_index=1,
                    site_from_name="Sitio B",
                    site_to_name="Sitio C",
                    distancia_km=chain_prof.hops[1].profile.distancia_total_km,
                    frecuencia_ghz=6.2,
                    potencia_tx_dbm=28.0,
                    ganancia_antena_a_dbi=34.0,
                    ganancia_antena_b_dbi=34.0,
                    perdidas_adicionales_db=1.0,
                    sensibilidad_rx_dbm=-86.0,
                    margen_disponibilidad_min_db=28.0,
                    ancho_canal_mhz=40,
                    factor_k=1.0,
                ),
            ]
        ),
        session=sqlite_session,
    )

    assert chain_budget.total_hops == 2
    assert chain_budget.hops[0].budget.eirp_a_dbm == pytest.approx(25.0 + 30.0, abs=0.1)
    assert chain_budget.hops[1].budget.eirp_a_dbm == pytest.approx(28.0 + 34.0, abs=0.1)
    assert chain_budget.hops[0].budget.ancho_canal_mhz == 80
    assert chain_budget.hops[1].budget.ancho_canal_mhz == 40


def test_chain_kmz_preserves_distinct_per_hop_heights_on_shared_site(sqlite_session):
    """Verifica que el KMZ multi-salto conserve y muestre las alturas independientes por salto en nodos compartidos."""
    from app.api.v1.schemas.profile import ProfilePoint
    from app.api.v1.schemas.report import ChainHopReportConfig, ChainInstallationReportRequest
    from app.infrastructure.reporting.kmz_exporter import export_chain_kmz_3d

    hop0_points = [
        ProfilePoint(
            sample_index=0,
            distancia_km=0.0,
            lat=4.60,
            lon=-74.08,
            elevacion_terreno_m=500.0,
            cota_los_m=515.0,
            fresnel_superior_m=515.0,
            fresnel_inferior_m=515.0,
            altura_arbol_m=2.0,
        ),
        ProfilePoint(
            sample_index=1,
            distancia_km=2.5,
            lat=4.625,
            lon=-74.06,
            elevacion_terreno_m=540.0,
            cota_los_m=569.5,
            fresnel_superior_m=575.0,
            fresnel_inferior_m=564.0,
            altura_arbol_m=2.0,
        ),
        ProfilePoint(
            sample_index=2,
            distancia_km=5.0,
            lat=4.65,
            lon=-74.04,
            elevacion_terreno_m=600.0,
            cota_los_m=624.0,
            fresnel_superior_m=624.0,
            fresnel_inferior_m=624.0,
            altura_arbol_m=2.0,
        ),
    ]
    hop1_points = [
        ProfilePoint(
            sample_index=0,
            distancia_km=0.0,
            lat=4.65,
            lon=-74.04,
            elevacion_terreno_m=600.0,
            cota_los_m=617.0,
            fresnel_superior_m=617.0,
            fresnel_inferior_m=617.0,
            altura_arbol_m=2.0,
        ),
        ProfilePoint(
            sample_index=1,
            distancia_km=2.5,
            lat=4.675,
            lon=-74.02,
            elevacion_terreno_m=570.0,
            cota_los_m=597.0,
            fresnel_superior_m=602.0,
            fresnel_inferior_m=592.0,
            altura_arbol_m=2.0,
        ),
        ProfilePoint(
            sample_index=2,
            distancia_km=5.0,
            lat=4.70,
            lon=-74.00,
            elevacion_terreno_m=560.0,
            cota_los_m=577.0,
            fresnel_superior_m=577.0,
            fresnel_inferior_m=577.0,
            altura_arbol_m=2.0,
        ),
    ]

    chain_req = ChainInstallationReportRequest(
        project_name="Test Alturas Por Salto",
        hops=[
            ChainHopReportConfig(
                hop_index=0,
                site_from_name="Sitio A",
                lat_a=4.60,
                lon_a=-74.08,
                height_a_m=15.0,
                site_to_name="Sitio B",
                lat_b=4.65,
                lon_b=-74.04,
                height_b_m=24.0,
                frecuencia_ghz=5.8,
                puntos=hop0_points,
            ),
            ChainHopReportConfig(
                hop_index=1,
                site_from_name="Sitio B",
                lat_a=4.65,
                lon_a=-74.04,
                height_a_m=17.0,
                site_to_name="Sitio C",
                lat_b=4.70,
                lon_b=-74.00,
                height_b_m=17.0,
                frecuencia_ghz=5.8,
                puntos=hop1_points,
            ),
        ],
    )

    kmz_bytes = export_chain_kmz_3d(chain_req, session=sqlite_session)
    with zipfile.ZipFile(io.BytesIO(kmz_bytes), "r") as zf:
        chain_kml = zf.read("doc.kml").decode("utf-8")

    assert "Sitio B (17.0m / 24.0m)" in chain_kml
    assert "Montaje de Antenas por Salto" in chain_kml
    assert "<b>24.0 m</b>" in chain_kml
    assert "<b>17.0 m</b>" in chain_kml
    assert "Sitio C (17.0m)" in chain_kml
    assert "Sitio C (24.0m)" not in chain_kml
    assert "-74.040000,4.650000,624.00" in chain_kml
    assert "-74.040000,4.650000,617.00" in chain_kml
    assert "Origen: Sitio A (15.0 m" in chain_kml
    assert "Destino: Sitio B (24.0 m" in chain_kml
    assert "Origen: Sitio B (17.0 m" in chain_kml
    assert "Destino: Sitio C (17.0 m" in chain_kml
    # Las torres deben renderizarse como mástil limpio (<Point extrude=1>) sin bloques <Polygon> extruidos
    sites_folder = chain_kml.split("Emplazamientos y Torres")[1].split("</Folder>")[0]
    assert "<Point><extrude>1</extrude><altitudeMode>absolute</altitudeMode>" in sites_folder
    assert "<Polygon>" not in sites_folder


