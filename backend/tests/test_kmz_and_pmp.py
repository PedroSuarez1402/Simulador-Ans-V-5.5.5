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
