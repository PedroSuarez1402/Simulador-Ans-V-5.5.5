"""Pruebas unitarias para el servicio geodésico y fórmulas de propagación RF."""

import math
import sys
from pathlib import Path

# Asegurar backend en sys.path
backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

import pytest
from app.services.geo_service import (
    calculate_bearing,
    earth_curvature_bulge,
    free_space_path_loss,
    fresnel_zone_radius,
    haversine_distance,
)


def test_haversine_distance():
    """Valida la distancia geodésica ortodrómica contra distancias geográficas de referencia."""
    # Coordenadas idénticas
    assert haversine_distance(4.0, -74.0, 4.0, -74.0) == 0.0

    # Distancia Bogotá a Medellín (~246.1 km)
    dist_bog_med = haversine_distance(4.60971, -74.08175, 6.244203, -75.581211)
    assert 240.0 < dist_bog_med < 250.0

    # Distancia enlace Sopó a Zipaquirá (~14.2 km)
    dist_sopo_zipa = haversine_distance(4.917140, -73.942130, 5.036680, -73.988580)
    assert 13.8 < dist_sopo_zipa < 14.6


def test_calculate_bearing():
    """Valida el cálculo de azimut directo y retro-azimut en cuadrantes conocidos."""
    # Rumbo norte exacto
    az_ab, az_ba = calculate_bearing(0.0, 0.0, 1.0, 0.0)
    assert math.isclose(az_ab, 0.0, abs_tol=0.1)
    assert math.isclose(az_ba, 180.0, abs_tol=0.1)

    # Rumbo este exacto
    az_ab_e, az_ba_e = calculate_bearing(0.0, 0.0, 0.0, 1.0)
    assert math.isclose(az_ab_e, 90.0, abs_tol=0.1)
    assert math.isclose(az_ba_e, 270.0, abs_tol=0.1)

    # Rumbo sur exacto
    az_ab_s, az_ba_s = calculate_bearing(1.0, 0.0, 0.0, 0.0)
    assert math.isclose(az_ab_s, 180.0, abs_tol=0.1)
    assert math.isclose(az_ba_s, 0.0, abs_tol=0.1)


def test_earth_curvature_bulge():
    """Valida la flecha de curvatura terrestre con factor estándar K=1.333."""
    # En los extremos la flecha es cero
    assert earth_curvature_bulge(0.0, 20.0, 1.333) == 0.0
    assert earth_curvature_bulge(20.0, 0.0, 1.333) == 0.0

    # En el punto medio de un trayecto de 20 km (d1=10 km, d2=10 km)
    # h = (10 * 10) / (2 * 6371.0088 * 1.333) * 1000 ≈ 5.887 metros
    bulge = earth_curvature_bulge(10.0, 10.0, 1.333)
    assert 5.80 < bulge < 6.00


def test_fresnel_zone_radius():
    """Valida el radio de la primera zona de Fresnel en el centro y extremos."""
    # En extremos el radio es 0
    assert fresnel_zone_radius(0.0, 10.0, 5.8) == 0.0
    assert fresnel_zone_radius(10.0, 0.0, 5.8) == 0.0

    # En el punto medio de un enlace de 10 km a 5.8 GHz (d1=5 km, d2=5 km)
    # r1 = 17.32 * sqrt((5 * 5) / (5.8 * 10)) = 17.32 * sqrt(25/58) ≈ 11.37 metros
    r1 = fresnel_zone_radius(5.0, 5.0, 5.8)
    assert 11.20 < r1 < 11.50


def test_free_space_path_loss():
    """Valida la atenuación de espacio libre con valores teóricos conocidos."""
    # Para 1 km a 1 GHz: FSPL = 92.45 dB
    fspl_1k_1g = free_space_path_loss(1.0, 1.0)
    assert math.isclose(fspl_1k_1g, 92.45, abs_tol=0.05)

    # Para 10 km a 5.8 GHz:
    # FSPL = 92.45 + 20*log10(10) + 20*log10(5.8) = 92.45 + 20 + 15.268 = 127.72 dB
    fspl_10k_58g = free_space_path_loss(10.0, 5.8)
    assert math.isclose(fspl_10k_58g, 127.72, abs_tol=0.1)


if __name__ == "__main__":
    test_haversine_distance()
    test_calculate_bearing()
    test_earth_curvature_bulge()
    test_fresnel_zone_radius()
    test_free_space_path_loss()
    print(">>> TODOS LOS TESTS DE GEO_SERVICE PASARON EXITOSAMENTE! <<<")
