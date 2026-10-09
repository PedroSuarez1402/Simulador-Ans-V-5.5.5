"""Pruebas de integración para el endpoint REST /api/v1/profile."""

from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_endpoint():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "healthy"}


def test_profile_endpoint_open_meteo():
    payload = {
        "name_a": "Sitio A Test",
        "lat_a": 4.91714,
        "lon_a": -73.94213,
        "height_a": 24.0,
        "name_b": "Sitio B Test",
        "lat_b": 5.03668,
        "lon_b": -73.98858,
        "height_b": 30.0,
        "frequency_ghz": 5.8,
        "tx_power_dbm": 24.0,
        "samples": 50,  # muestra pequeña para test rápido
        "elevation_provider": "Open-Meteo",
        "apply_smoothing": True,
        "include_canopy": False,
    }
    response = client.post("/api/v1/profile", json=payload)
    assert response.status_code == 200

    data = response.json()
    assert data["success"] is True
    summary = data["summary"]
    assert "distance_km" in summary
    assert summary["distance_km"] > 0
    assert "fspl_db" in summary
    assert "rsl_dbm" in summary
    assert "worst_status" in summary

    points = data["points"]
    assert len(points) == 50
    assert "elevation_m" in points[0]
    assert "los_m" in points[0]
    assert "fresnel_lower_m" in points[0]
