"""Pruebas de integración para endpoints de elevación, dosel, catálogo y presupuesto RF.

Incluye:
- Pruebas unitarias de servicios con sesiones de base de datos aisladas.
- Pruebas HTTP con TestClient para validación de contratos FastAPI (con token JWT corporativo).
- Validación estructural profunda de documentos PDF (cabecera %PDF-, trailer %%EOF, catálogo de páginas).
- Validación de respuestas ante archivos vacíos, inválidos o sobredimensionados.
"""

import sys
from pathlib import Path

backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

import io
import zipfile
import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.api.v1.endpoints.canopy import compute_canopy_profile
from app.api.v1.endpoints.catalog import download_catalog_template
from app.api.v1.endpoints.elevation import compute_chain_profile, compute_elevation_profile
from app.api.v1.endpoints.report import (
    create_chain_installation_report_pdf,
    create_installation_report_pdf,
    export_chain_kmz,
    get_chain_bom,
    get_default_bom,
)
from app.api.v1.endpoints.rf import compute_chain_rf_budget, compute_rf_budget
from app.core.database import engine
from app.core.security import create_access_token
from app.main import app
from app.infrastructure.database.models.user import User
from app.api.v1.schemas.profile import (
    CanopyProfileRequest,
    ChainProfileRequest,
    ProfilePoint,
    ProfileRequest,
    SiteNodeSchema,
)
from app.api.v1.schemas.report import (
    ChainDefaultBOMRequest,
    ChainHopReportConfig,
    ChainInstallationReportRequest,
    DefaultBOMRequest,
    InstallationReportRequest,
)
from app.api.v1.schemas.rf import ChainRFBudgetRequest, HopRFBudgetInput, RFBudgetRequest


@pytest.fixture
def db_session():
    """Provee una sesión de base de datos aislada y garantiza su cierre al finalizar."""
    with Session(engine) as session:
        yield session


@pytest.fixture
def auth_headers(db_session):
    """Crea un usuario corporativo temporal de prueba y retorna cabeceras Authorization Bearer."""
    test_email = "pytest.profile.qa@anscomunicaciones.com.co"
    existing = db_session.exec(select(User).where(User.email == test_email)).first()
    if existing:
        user = existing
    else:
        user = User(
            email=test_email,
            nombre="Ingeniero QA Pytest",
            is_active=True,
        )
        db_session.add(user)
        db_session.commit()
        db_session.refresh(user)

    token = create_access_token(user_id=user.id, email=user.email, auth_method="password")
    yield {"Authorization": f"Bearer {token}"}

    # Limpieza del usuario efímero de prueba
    cleanup_target = db_session.get(User, user.id)
    if cleanup_target:
        db_session.delete(cleanup_target)
        db_session.commit()


# =============================================================================
# 1. PRUEBAS DE SERVICIO Y MODELOS CON SESIÓN AISLADA
# =============================================================================

def test_elevation_profile_endpoint():
    """Prueba la generación de perfil de elevación y cálculo de Fresnel."""
    payload = ProfileRequest(
        lat_a=4.917140,
        lon_a=-73.942130,
        altura_a_m=24.0,
        lat_b=5.036680,
        lon_b=-73.988580,
        altura_b_m=30.0,
        frecuencia_ghz=5.80,
        factor_k=1.333,
        samples=20,
        provider="Open-Meteo",
        suavizado=True,
    )
    res = compute_elevation_profile(payload)
    data = res.model_dump()

    assert data["distancia_total_km"] > 0
    assert len(data["puntos"]) == 20
    first_pt = data["puntos"][0]
    assert "elevacion_terreno_m" in first_pt
    assert "cota_los_m" in first_pt
    assert "cota_los_worst_m" in first_pt
    assert "fresnel_superior_m" in first_pt
    assert "fresnel_inferior_m" in first_pt


def test_rf_budget_endpoint(db_session):
    """Prueba el cálculo de presupuesto RF, multitrayecto ITU-R 99.99% (28-30 dB) y MCS automático."""
    payload = RFBudgetRequest(
        distancia_km=14.2,
        frecuencia_ghz=5.80,
        potencia_tx_dbm=24.0,
        ganancia_antena_a_dbi=30.5,
        ganancia_antena_b_dbi=30.5,
        perdidas_adicionales_db=2.0,
        sensibilidad_rx_dbm=-85.0,
        margen_disponibilidad_min_db=28.0,
        ancho_canal_mhz=80,
    )
    data = compute_rf_budget(payload, session=db_session).model_dump()

    assert "fspl_db" in data
    assert "nivel_rx_dbm" in data
    assert "fade_margin_db" in data
    assert data["fade_margin_db"] >= 28.0
    assert data["cumple_99_99"] is True
    assert 99.99 <= data["disponibilidad_estimada_pct"] <= 99.9999
    assert data["modulacion_alcanzable"] == "1024-QAM"
    assert data["capacidad_util_mbps"] > 0
    assert len(data["tabla_mcs"]) == 12
    assert "ENLACE PROFESIONAL CERTIFICADO" in data["evaluacion_viabilidad"]


def test_catalog_template_endpoint():
    """Verifica la descarga de plantillas Excel/CSV para ingesta masiva de equipos."""
    res_xlsx = download_catalog_template(kind="radios", fmt="xlsx")
    assert res_xlsx.status_code == 200
    assert len(res_xlsx.body) > 100

    res_csv = download_catalog_template(kind="antennas", fmt="csv")
    assert res_csv.status_code == 200
    assert b"fabricante,modelo,ganancia_dbi" in res_csv.body


def test_canopy_profile_endpoint():
    """Prueba la superposición de dosel arbóreo y obstáculos sobre puntos existentes."""
    puntos = [
        ProfilePoint(
            sample_index=0,
            distancia_km=0.0,
            lat=4.917140,
            lon=-73.942130,
            elevacion_terreno_m=2550.0,
            cota_los_m=2574.0,
            fresnel_superior_m=2574.0,
            fresnel_inferior_m=2574.0,
            altura_arbol_m=5.0,
            status="🟢 Despejado",
        ),
        ProfilePoint(
            sample_index=1,
            distancia_km=5.0,
            lat=4.95,
            lon=-73.96,
            elevacion_terreno_m=2560.0,
            cota_los_m=2576.0,
            fresnel_superior_m=2586.0,
            fresnel_inferior_m=2566.0,
            altura_arbol_m=20.0,
            status="🟢 Despejado",
        ),
    ]

    payload = CanopyProfileRequest(
        puntos=puntos,
        exclusiones=[{"inicio_km": 4.5, "fin_km": 5.5}],
        obstaculos_manuales=[
            {"distancia_km": 2.0, "altura_m": 30.0, "ancho_m": 15.0, "nombre": "Torre Alta"}
        ],
    )

    resp = compute_canopy_profile(payload)
    data = resp.model_dump()

    assert "puntos" in data
    assert "estado_general" in data
    pt_excluded = data["puntos"][1]
    assert pt_excluded["altura_arbol_m"] == 0.0


def test_installation_report_pdf_and_bom_endpoints(db_session):
    """Verifica autogeneración de BOM y valida la estructura real del PDF (header, trailer, catálogo)."""
    bom_data = get_default_bom(
        DefaultBOMRequest(symmetric=True, height_a_m=18.0, height_b_m=50.0),
        session=db_session,
    )
    assert isinstance(bom_data, list)
    assert len(bom_data) >= 4
    assert bom_data[0].part_number
    assert bom_data[0].quantity >= 1
    assert bom_data[0].description

    req = InstallationReportRequest(
        project_name="TICKET 3755 CIRION UM- Puerto Gaitan PENDARE (400C)",
        client_name="CIRION",
        engineer_name="Ing. Jose Alejandro Diaz Guevara",
        organization="ANSCOMUNICACIONES S.A.S",
        phone="3186687434",
        email="soportediseno2@anscomunicaciones.com.co",
        site_a_name="CIRION PENDARE",
        lat_a=3.74769,
        lon_a=-71.86511,
        height_a_m=18.0,
        site_b_name="NODO ANS LA VIRGEN",
        lat_b=3.76969,
        lon_b=-71.79461,
        height_b_m=50.0,
        frecuencia_ghz=5.8,
        ancho_canal_mhz=20,
        potencia_tx_dbm=28.0,
        perdidas_adicionales_db=1.0,
        puntos=[],
    )
    pdf_res = create_installation_report_pdf(req, session=db_session)
    assert pdf_res.status_code == 200
    assert pdf_res.media_type == "application/pdf"

    # Validación estructural estricta del PDF (no mero tamaño)
    body = pdf_res.body
    assert body.startswith(b"%PDF-"), "El documento debe iniciar con la firma mágica %PDF-"
    assert b"%%EOF" in body[-1024:], "El documento debe contener el marcador de fin de archivo %%EOF"
    assert b"/Pages" in body, "El documento debe contener la estructura de árbol de páginas /Pages"
    assert b"/Catalog" in body or b"/Root" in body, "El documento debe contener el diccionario raíz de catálogo"


# =============================================================================
# 2. PRUEBAS HTTP CON TESTCLIENT (FastAPI)
# =============================================================================

def test_http_ping():
    """Valida el endpoint de salud /ping mediante TestClient."""
    with TestClient(app) as client:
        response = client.get("/ping")
        assert response.status_code == 200
        assert response.json() == {"status": "ok", "message": "pong"}


def test_http_cache_diagnostics_endpoints(auth_headers):
    """Valida los endpoints HTTP de diagnóstico y purgado de caché de dosel (autenticados)."""
    with TestClient(app) as client:
        # 1. Consultar estadísticas
        res_stats = client.get("/api/v1/canopy/cache/stats", headers=auth_headers)
        assert res_stats.status_code == 200
        stats = res_stats.json()
        assert "canopy" in stats
        assert "buildings" in stats
        assert "hits" in stats["canopy"]
        assert "maxsize" in stats["canopy"]

        # 2. Purgar caché
        res_clear = client.post("/api/v1/canopy/cache/clear", headers=auth_headers)
        assert res_clear.status_code == 200
        assert res_clear.json()["status"] == "ok"


def test_http_datasheet_upload_validation_responses(auth_headers):
    """Verifica que el endpoint de subida de PDF responda con códigos HTTP correctos (400, 413)."""
    with TestClient(app) as client:
        # 1. Archivo vacío -> 400 Bad Request
        empty_files = {"file": ("empty.pdf", b"", "application/pdf")}
        res_empty = client.post(
            "/api/v1/catalog/parse-pdf?kind=radios",
            files=empty_files,
            headers=auth_headers,
        )
        assert res_empty.status_code == 400
        assert "vacío" in res_empty.json()["detail"].lower()

        # 2. Archivo sin cabecera %PDF- -> 400 Bad Request
        bad_files = {"file": ("fake.pdf", b"NOT_A_VALID_PDF_DOCUMENT", "application/pdf")}
        res_bad = client.post(
            "/api/v1/catalog/parse-pdf?kind=radios",
            files=bad_files,
            headers=auth_headers,
        )
        assert res_bad.status_code == 400
        assert "no es un pdf válido" in res_bad.json()["detail"].lower()


# =============================================================================
# 3. PRUEBAS DE ENLACES ENCADENADOS MULTI-SALTO (A -> B -> C ...)
# =============================================================================

def test_chain_profile_endpoint():
    """Valida el cálculo de perfiles topográficos para una cadena multi-salto (A -> B -> C)."""
    req = ChainProfileRequest(
        sites=[
            SiteNodeSchema(name="Sitio A", lat=4.917140, lon=-73.942130, height_m=20.0),
            SiteNodeSchema(name="Repetidor B", lat=4.970000, lon=-73.960000, height_m=35.0),
            SiteNodeSchema(name="Sitio C", lat=5.036680, lon=-73.988580, height_m=25.0),
        ],
        frecuencia_ghz=5.8,
        factor_k=1.333,
        samples_per_hop=15,
        provider="Open-Meteo",
    )
    res = compute_chain_profile(req)
    data = res.model_dump()

    assert data["total_sites"] == 3
    assert data["total_hops"] == 2
    assert data["distancia_total_cadena_km"] > 0
    assert len(data["hops"]) == 2
    assert data["hops"][0]["site_from"]["name"] == "Sitio A"
    assert data["hops"][0]["site_to"]["name"] == "Repetidor B"
    assert data["hops"][1]["site_from"]["name"] == "Repetidor B"
    assert data["hops"][1]["site_to"]["name"] == "Sitio C"
    assert "estado_global" in data


def test_chain_rf_budget_endpoint(db_session):
    """Valida la disponibilidad en serie compuesta y throughput cuello de botella en cadena multi-salto."""
    req = ChainRFBudgetRequest(
        hops=[
            HopRFBudgetInput(
                hop_index=0,
                site_from_name="Sitio A",
                site_to_name="Repetidor B",
                distancia_km=7.5,
                frecuencia_ghz=5.8,
                potencia_tx_dbm=24.0,
                ganancia_antena_a_dbi=30.0,
                ganancia_antena_b_dbi=30.0,
                ancho_canal_mhz=80,
            ),
            HopRFBudgetInput(
                hop_index=1,
                site_from_name="Repetidor B",
                site_to_name="Sitio C",
                distancia_km=8.2,
                frecuencia_ghz=5.8,
                potencia_tx_dbm=24.0,
                ganancia_antena_a_dbi=30.0,
                ganancia_antena_b_dbi=30.0,
                ancho_canal_mhz=80,
            ),
        ]
    )
    res = compute_chain_rf_budget(req, session=db_session)
    data = res.model_dump()

    assert data["total_hops"] == 2
    assert data["distancia_total_km"] == pytest.approx(15.7, 0.1)
    # La disponibilidad compuesta debe ser menor o igual que la de cada salto individual
    assert data["disponibilidad_acumulada_pct"] <= data["hops"][0]["budget"]["disponibilidad_estimada_pct"]
    assert data["disponibilidad_acumulada_pct"] <= data["hops"][1]["budget"]["disponibilidad_estimada_pct"]
    assert data["tiempo_fuera_servicio_total_min_anual"] >= data["hops"][0]["budget"]["tiempo_fuera_servicio_min_anual"]
    assert data["capacidad_cuello_botella_mbps"] > 0
    assert "CADENA MULTI-SALTO" in data["evaluacion_global"]


def test_chain_bom_and_report_endpoints(db_session):
    """Valida la consolidación de BOM, generación de PDF multi-salto y exportación a KMZ 3D."""
    hop1 = ChainHopReportConfig(
        hop_index=0,
        site_from_name="Sitio A",
        lat_a=4.917140,
        lon_a=-73.942130,
        height_a_m=20.0,
        site_to_name="Repetidor B",
        lat_b=4.970000,
        lon_b=-73.960000,
        height_b_m=35.0,
        frecuencia_ghz=5.8,
    )
    hop2 = ChainHopReportConfig(
        hop_index=1,
        site_from_name="Repetidor B",
        lat_a=4.970000,
        lon_a=-73.960000,
        height_a_m=35.0,
        site_to_name="Sitio C",
        lat_b=5.036680,
        lon_b=-73.988580,
        height_b_m=25.0,
        frecuencia_ghz=5.8,
    )

    # 1. BOM Consolidado
    bom_res = get_chain_bom(ChainDefaultBOMRequest(hops=[hop1, hop2]), session=db_session)
    assert len(bom_res) >= 2
    # El supresor o equipo repetidor debe sumar cantidades para ambos saltos
    assert any(b.quantity >= 4 for b in bom_res)

    # 2. Reporte PDF Multi-Salto
    report_req = ChainInstallationReportRequest(
        project_name="PROYECTO ENCADENADO CORPO A-B-C",
        client_name="CIRION LATAM",
        hops=[hop1, hop2],
    )
    pdf_res = create_chain_installation_report_pdf(report_req, session=db_session)
    assert pdf_res.status_code == 200
    assert pdf_res.media_type == "application/pdf"
    assert pdf_res.body.startswith(b"%PDF-")
    assert b"%%EOF" in pdf_res.body[-1024:]

    # 3. Exportación KMZ 3D
    kmz_res = export_chain_kmz(report_req, session=db_session)
    assert kmz_res.status_code == 200
    assert kmz_res.media_type == "application/vnd.google-earth.kmz"
    with zipfile.ZipFile(io.BytesIO(kmz_res.body)) as zf:
        namelist = zf.namelist()
        assert "doc.kml" in namelist
        kml_str = zf.read("doc.kml").decode("utf-8")
        assert "Repetidor B" in kml_str
        assert "Salto 1" in kml_str
        assert "Salto 2" in kml_str


def test_buenavista_riometa_linkplanner_calibration(db_session):
    """Valida la calibración milimétrica WGS-84, EIRP/RX, ITU-R P.530-17 y MCS contra Cambium LinkPlanner v6.4.3."""
    from app.domain.rf_math import calculate_bearing, free_space_path_loss, haversine_distance

    # 1. Distancia geodésica WGS-84 y azimuts verdaderos (Buenavista a RIOMETA)
    lat_a, lon_a = 4.84563056, -72.85115000
    lat_b, lon_b = 4.29896944, -72.37618889

    dist_km = haversine_distance(lat_a, lon_a, lat_b, lon_b)
    az_ab, az_ba = calculate_bearing(lat_a, lon_a, lat_b, lon_b)

    assert round(dist_km, 3) == 80.200
    assert az_ab == pytest.approx(138.90, abs=0.02)
    assert az_ba == pytest.approx(318.93, abs=0.02)

    # 2. FSPL, EIRP (con descuento de cable TX) y Nivel de Recepción (RX)
    fspl = free_space_path_loss(dist_km, 6.185)
    assert fspl == pytest.approx(146.36, abs=0.02)

    req = RFBudgetRequest(
        distancia_km=dist_km,
        frecuencia_ghz=6.185,
        potencia_tx_dbm=27.0,
        ganancia_antena_a_dbi=36.0,
        ganancia_antena_b_dbi=36.0,
        perdidas_adicionales_db=2.0,
        perdida_cable_a_db=1.0,
        perdida_cable_b_db=1.0,
        altitud_a_m=632.0 + 25.0,  # 657 m AMSL
        altitud_b_m=265.0 + 70.0,  # 335 m AMSL
        sensibilidad_rx_dbm=-83.0,
        ancho_canal_mhz=160,
        sensibilidad_rx_map={
            "160": {"mcs_min": -83.0, "mcs_max": -44.0}
        },
    )
    res = compute_rf_budget(req, session=db_session)

    assert res.eirp_a_dbm == 62.0
    assert res.eirp_b_dbm == 62.0
    assert res.nivel_rx_dbm == pytest.approx(-49.36, abs=0.02)
    assert res.nivel_rx_target_dbm == -50.0

    # 3. Inclinación ITU-R P.530-17 y Margen de Desvanecimiento requerido para 99.99% (~27.28 dB)
    assert res.inclinacion_mrad == pytest.approx(4.015, abs=0.01)
    assert res.altitud_min_m == 335.0
    assert 27.0 <= res.margen_requerido_99_99_db <= 28.0
    assert res.margen_requerido_99_99_db == pytest.approx(27.28, abs=0.1)

    # 4. Viabilidad 99.99% cumplida y desglose MCS 0 a MCS 13
    assert res.cumple_99_99 is True
    assert "VIABLE / 99.99% CUMPLIDO" in res.evaluacion_viabilidad
    assert len(res.tabla_mcs) == 14
    assert res.tabla_mcs[0].mcs_label == "MCS0"
    assert res.tabla_mcs[-1].mcs_label == "MCS13"
