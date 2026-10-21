"""Pruebas de integración para los endpoints de elevación, dosel y presupuesto RF."""

import sys
from pathlib import Path

backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_rf_budget_endpoint():
    """Prueba el cálculo de presupuesto RF, multitrayecto ITU-R 99.99% (28-30 dB) y MCS automático."""
    payload = {
        "distancia_km": 14.2,
        "frecuencia_ghz": 5.80,
        "potencia_tx_dbm": 24.0,
        "ganancia_antena_a_dbi": 30.5,
        "ganancia_antena_b_dbi": 30.5,
        "perdidas_adicionales_db": 2.0,
        "sensibilidad_rx_dbm": -85.0,
        "margen_disponibilidad_min_db": 28.0,
        "ancho_canal_mhz": 80,
    }
    response = client.post("/api/v1/rf/budget", json=payload)
    assert response.status_code == 200
    data = response.json()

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
    res_xlsx = client.get("/api/v1/catalog/template/radios?fmt=xlsx")
    assert res_xlsx.status_code == 200
    assert len(res_xlsx.content) > 100

    res_csv = client.get("/api/v1/catalog/template/antennas?fmt=csv")
    assert res_csv.status_code == 200
    assert b"fabricante,modelo,ganancia_dbi" in res_csv.content



def test_elevation_profile_endpoint():
    """Prueba la generación de perfil de elevación y cálculo de Fresnel."""
    payload = {
        "lat_a": 4.917140,
        "lon_a": -73.942130,
        "altura_a_m": 24.0,
        "lat_b": 5.036680,
        "lon_b": -73.988580,
        "altura_b_m": 30.0,
        "frecuencia_ghz": 5.80,
        "factor_k": 1.333,
        "samples": 20,
        "provider": "Open-Meteo",
        "suavizado": True,
    }
    response = client.post("/api/v1/elevation/profile", json=payload)
    assert response.status_code == 200
    data = response.json()

    assert data["distancia_total_km"] > 0
    assert len(data["puntos"]) == 20
    first_pt = data["puntos"][0]
    assert "elevacion_terreno_m" in first_pt
    assert "cota_los_m" in first_pt
    assert "cota_los_worst_m" in first_pt
    assert "fresnel_superior_m" in first_pt
    assert "fresnel_inferior_m" in first_pt


def test_canopy_profile_endpoint():
    """Prueba la superposición de dosel arbóreo y obstáculos sobre puntos existentes."""
    # Simular puntos de perfil
    puntos = [
        {
            "sample_index": 0,
            "distancia_km": 0.0,
            "lat": 4.917140,
            "lon": -73.942130,
            "elevacion_terreno_m": 2550.0,
            "cota_los_m": 2574.0,
            "fresnel_superior_m": 2574.0,
            "fresnel_inferior_m": 2574.0,
            "altura_arbol_m": 5.0,
            "status": "🟢 Despejado",
        },
        {
            "sample_index": 1,
            "distancia_km": 5.0,
            "lat": 4.95,
            "lon": -73.96,
            "elevacion_terreno_m": 2560.0,
            "cota_los_m": 2576.0,
            "fresnel_superior_m": 2586.0,
            "fresnel_inferior_m": 2566.0,
            "altura_arbol_m": 20.0,
            "status": "🟢 Despejado",
        },
    ]

    payload = {
        "puntos": puntos,
        "exclusiones": [{"inicio_km": 4.5, "fin_km": 5.5}],
        "obstaculos_manuales": [
            {"distancia_km": 2.0, "altura_m": 30.0, "ancho_m": 15.0, "nombre": "Torre Alta"}
        ],
    }

    response = client.post("/api/v1/canopy/profile", json=payload)
    assert response.status_code == 200
    data = response.json()

    assert "puntos" in data
    assert "estado_general" in data
    # El punto en 5.0 km fue excluido, por lo que su altura de árbol debe ser 0.0
    pt_excluded = data["puntos"][1]
    assert pt_excluded["altura_arbol_m"] == 0.0


def test_installation_report_pdf_and_bom_endpoints():
    """Verifica la autogeneración del BOM y la generación del Reporte Ejecutivo PDF estilo LINKPlanner."""
    from app.api.v1.endpoints.report import create_installation_report_pdf, get_default_bom
    from app.schemas.report import DefaultBOMRequest, InstallationReportRequest
    from app.core.database import get_session

    session = next(get_session())
    bom_data = get_default_bom(
        DefaultBOMRequest(symmetric=True, height_a_m=18.0, height_b_m=50.0),
        session=session,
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
    pdf_res = create_installation_report_pdf(req, session=session)
    assert pdf_res.status_code == 200
    assert pdf_res.media_type == "application/pdf"
    assert pdf_res.body.startswith(b"%PDF-")
    assert len(pdf_res.body) > 10000

