"""Pruebas de regresión, gestión de memoria, cachés LRU con TTL y rendimiento.

Cubre:
1. BoundedTTLCache (límite de tamaño maxsize, política de desalojo LRU, TTL, concurrencia multihilo).
2. Generación determinista de imágenes y reportes PDF/KMZ (sin fugas de buffers BytesIO o lienzos Pillow).
3. Ingesta y validación de datasheets PDF (límites de tamaño, firma %PDF-, flushing de caché de páginas).
4. Persistencia y conexión optimizada al motor de base de datos MySQL.
5. Preservación estricta de cálculos y fórmulas de telecomunicaciones RF.
"""

import io
import threading
import time
import tracemalloc
import zipfile
from typing import List

import pytest

from app.core.config import settings
from app.core.database import get_engine_args
from app.api.v1.schemas.profile import ProfilePoint
from app.api.v1.schemas.report import InstallationReportRequest
from app.infrastructure.canopy.gee_provider import (
    BoundedTTLCache,
    clear_canopy_and_buildings_cache,
    get_canopy_cache_diagnostics,
)
from app.infrastructure.parsers.pdf_parser import (
    extract_pdf_text_and_tables,
    validate_pdf_bytes,
)
from app.domain.rf_math import (
    calculate_bearing,
    free_space_path_loss,
    fresnel_zone_radius,
    haversine_distance,
)
from app.infrastructure.reporting.kmz_exporter import generate_link_kmz_bytes
from app.infrastructure.reporting.chart_renderer import render_profile_chart_png
from app.infrastructure.reporting.pdf_canvas import (
    calculate_antenna_tilt_deg,
    estimate_magnetic_declination_west,
    format_decimal_cardinal,
    format_dms,
    generate_installation_report_pdf,
)


# =============================================================================
# 1. PRUEBAS DE CACHÉ ACOTADA LRU + TTL Y CONCURRENCIA
# =============================================================================

def test_bounded_ttl_cache_maxsize_and_eviction():
    """Verifica que la caché respete estrictamente el tamaño máximo y desaloje por LRU."""
    cache = BoundedTTLCache(maxsize=10, ttl_seconds=3600.0, name="test_lru")

    for i in range(25):
        cache.set(f"key_{i}", [float(i)])

    assert len(cache) == 10
    stats = cache.get_stats()
    assert stats["current_size"] == 10
    assert stats["maxsize"] == 10
    assert stats["evictions"] == 15

    # Los primeros 15 elementos deben haber sido desalojados
    for i in range(15):
        assert cache.get(f"key_{i}") is None
    # Los últimos 10 elementos deben persistir
    for i in range(15, 25):
        assert cache.get(f"key_{i}") == [float(i)]


def test_bounded_ttl_cache_lru_touch_order():
    """Verifica que acceder a una entrada actualice su prioridad LRU para no ser desalojada."""
    cache = BoundedTTLCache(maxsize=3, ttl_seconds=3600.0, name="test_order")

    cache.set("a", 1)
    cache.set("b", 2)
    cache.set("c", 3)

    # Acceder a 'a' (la mueve al final como la más recientemente usada)
    val_a = cache.get("a")
    assert val_a == 1

    # Insertar 'd', debe desalojar 'b' (la más antigua no accedida)
    cache.set("d", 4)
    assert cache.get("b") is None
    assert cache.get("a") == 1
    assert cache.get("c") == 3
    assert cache.get("d") == 4


def test_bounded_ttl_cache_expiration():
    """Verifica que las entradas expiren y se descarten automáticamente tras su TTL."""
    cache = BoundedTTLCache(maxsize=10, ttl_seconds=0.1, name="test_ttl")
    cache.set("temp_key", [10.5, 20.5])

    # Inmediatamente debe existir
    assert "temp_key" in cache
    assert cache.get("temp_key") == [10.5, 20.5]

    # Esperar expiración
    time.sleep(0.15)
    assert "temp_key" not in cache
    assert cache.get("temp_key") is None
    assert cache.get_stats()["expirations"] >= 1


def test_bounded_ttl_cache_thread_safety():
    """Verifica la seguridad frente a concurrencia multihilo sin condiciones de carrera."""
    cache = BoundedTTLCache(maxsize=50, ttl_seconds=60.0, name="test_concurrency")
    errors: List[Exception] = []

    def worker(worker_id: int):
        try:
            for j in range(100):
                k = f"k_{worker_id}_{j % 20}"
                cache.set(k, [float(j)])
                _ = cache.get(k)
        except Exception as exc:
            errors.append(exc)

    threads = [threading.Thread(target=worker, args=(t,)) for t in range(8)]
    for th in threads:
        th.start()
    for th in threads:
        th.join()

    assert len(errors) == 0
    assert len(cache) <= 50
    stats = cache.get_stats()
    assert stats["hits"] > 0
    assert stats["current_size"] <= 50


def test_canopy_diagnostics_and_clear():
    """Verifica las funciones globales de diagnóstico e invalidación."""
    clear_canopy_and_buildings_cache()
    diag = get_canopy_cache_diagnostics()
    assert "canopy" in diag
    assert "buildings" in diag
    assert diag["canopy"]["current_size"] == 0
    assert diag["buildings"]["current_size"] == 0


# =============================================================================
# 2. PRUEBAS DE GENERACIÓN DE IMÁGENES Y GESTIÓN DE MEMORIA (PILLOW / REPORTLAB)
# =============================================================================

def _build_synthetic_profile(n_points: int = 100) -> List[ProfilePoint]:
    """Crea un perfil sintético realista para pruebas unitarias."""
    puntos = []
    for i in range(n_points):
        d_km = round(i * 0.12, 3)
        terr = 120.0 + (i % 8) * 3.5
        los = 150.0 + i * 0.2
        puntos.append(
            ProfilePoint(
                sample_index=i,
                distancia_km=d_km,
                lat=4.711 + i * 0.001,
                lon=-74.072 + i * 0.001,
                elevacion_terreno_m=terr,
                cota_los_m=los,
                cota_los_worst_m=los - 1.5,
                fresnel_superior_m=los + 6.0,
                fresnel_inferior_m=los - 6.0,
                altura_arbol_auto_m=12.0 if i % 4 == 0 else 0.0,
                altura_arbol_m=12.0 if i % 4 == 0 else 0.0,
                altura_edificio_auto_m=9.0 if i % 6 == 0 else 0.0,
                altura_edificio_m=9.0 if i % 6 == 0 else 0.0,
                presencia_edificio=0.85 if i % 6 == 0 else 0.0,
                tipo_estructura="Bodega" if i % 6 == 0 else None,
                margen_despeje_m=los - (terr + 12.0),
                status="🟢 Despejado",
            )
        )
    return puntos


def test_render_profile_chart_memory_stability():
    """Verifica que render_profile_chart_png libere recursos deterministamente y no fugue RAM."""
    puntos = _build_synthetic_profile(120)

    tracemalloc.start()
    mem_readings = []

    # Ejecutar 12 renderizados consecutivos de alta resolución (2200x840 px)
    for _ in range(12):
        png_bytes = render_profile_chart_png(
            puntos=puntos,
            site_a_name="Nodo Alfa",
            site_b_name="Repetidor Beta",
            height_a_m=35.0,
            height_b_m=30.0,
        )
        assert len(png_bytes) > 2048
        assert png_bytes[:8] == b"\x89PNG\r\n\x1a\n"  # Firma PNG estándar
        cur_mem, _ = tracemalloc.get_traced_memory()
        mem_readings.append(cur_mem)

    tracemalloc.stop()

    # La memoria retenida entre la iteración 2 y la 12 debe permanecer acotada
    delta = mem_readings[-1] - mem_readings[1]
    # No debe haber fuga descontrolada (crecimiento menor a 1.5 MB tras 10 iteraciones)
    assert delta < 1.5 * 1024 * 1024


def test_installation_report_pdf_generation():
    """Prueba la generación completa del Reporte PDF estilo LINKPlanner y cierre de streams."""
    puntos = _build_synthetic_profile(60)
    req = InstallationReportRequest(
        site_a_name="Torre Principal",
        site_b_name="Cliente Corporativo",
        lat_a=4.711,
        lon_a=-74.072,
        lat_b=4.780,
        lon_b=-74.010,
        height_a_m=30.0,
        height_b_m=25.0,
        frecuencia_ghz=5.8,
        ancho_canal_mhz=80,
        potencia_tx_dbm=24.0,
        perdidas_adicionales_db=2.0,
        margen_disponibilidad_min_db=28.0,
        factor_k=1.333,
        puntos=puntos,
        project_name="Enlace Troncal Bogotá-Norte",
        organization="ANSCOMUNICACIONES S.A.S",
    )

    budget_data = {
        "fspl_db": 128.5,
        "nivel_rx_dbm": -54.2,
        "fade_margin_db": 30.8,
        "margen_requerido_99_99_db": 28.0,
        "disponibilidad_estimada_pct": 99.9985,
        "tiempo_fuera_servicio_min_anual": 7.8,
        "modo_mcs_alcanzable": "1024-QAM 5/6",
        "modulacion_alcanzable": "1024-QAM",
        "capacidad_util_mbps": 240.0,
        "tabla_mcs": [],
    }

    pdf_bytes = generate_installation_report_pdf(
        request=req,
        radio_a=None,
        radio_b=None,
        antenna_a=None,
        antenna_b=None,
        budget_data=budget_data,
    )

    assert len(pdf_bytes) > 5000
    assert pdf_bytes.startswith(b"%PDF-")


def test_kmz_export_archive_integrity():
    """Prueba la generación y consistencia del archivo .kmz (ZIP con KML + perfil PNG)."""
    puntos = _build_synthetic_profile(50)
    req = InstallationReportRequest(
        site_a_name="Sitio Norte",
        site_b_name="Sitio Sur",
        lat_a=4.711,
        lon_a=-74.072,
        lat_b=4.750,
        lon_b=-74.030,
        height_a_m=30.0,
        height_b_m=30.0,
        frecuencia_ghz=5.8,
        ancho_canal_mhz=80,
        potencia_tx_dbm=24.0,
        perdidas_adicionales_db=2.0,
        puntos=puntos,
    )

    budget_data = {
        "fspl_db": 122.0,
        "nivel_rx_dbm": -50.0,
        "fade_margin_db": 34.0,
        "disponibilidad_estimada_pct": 99.999,
        "modo_mcs_alcanzable": "1024-QAM",
        "capacidad_util_mbps": 260.0,
    }

    kmz_bytes = generate_link_kmz_bytes(
        request=req,
        radio_a=None,
        radio_b=None,
        antenna_a=None,
        antenna_b=None,
        budget_data=budget_data,
    )

    assert len(kmz_bytes) > 1024
    with zipfile.ZipFile(io.BytesIO(kmz_bytes)) as zf:
        namelist = zf.namelist()
        assert "doc.kml" in namelist
        assert "files/profile_chart.png" in namelist

        kml_text = zf.read("doc.kml").decode("utf-8")
        assert "<kml" in kml_text
        assert "Zona de Fresnel 60% F1" in kml_text


# =============================================================================
# 3. PRUEBAS DE VALIDACIÓN Y SEGURIDAD DE DATASHEETS PDF
# =============================================================================

def test_validate_pdf_bytes_rules():
    """Verifica el rechazo estricto de archivos vacíos, sin firma o sobredimensionados."""
    # 1. Vacío
    with pytest.raises(ValueError, match="está vacío"):
        validate_pdf_bytes(b"")

    # 2. Sin cabecera %PDF-
    with pytest.raises(ValueError, match="cabecera PDF válida"):
        validate_pdf_bytes(b"Este no es un archivo PDF de telecomunicaciones")

    # 3. Límite de tamaño excedido
    fake_huge_pdf = b"%PDF-1.4 " + (b"0" * (2 * 1024 * 1024))
    with pytest.raises(ValueError, match="excede el tamaño máximo"):
        validate_pdf_bytes(fake_huge_pdf, max_size_mb=1)


# =============================================================================
# 4. PRUEBAS DE BASE DE DATOS Y NORMALIZACIÓN DE MOTOR MYSQL
# =============================================================================

def test_database_engine_args_normalization():
    """Verifica que get_engine_args configure exclusivamente el motor MySQL con su connection pooling."""
    active_url, kwargs = get_engine_args()

    # Debe ser dialecto MySQL con driver pymysql sobre el esquema aislado ans_radio
    assert active_url.startswith("mysql+pymysql://")
    assert "ans_radio" in active_url

    # En MySQL debe configurar el pool de alto rendimiento
    assert "pool_size" in kwargs
    assert kwargs["pool_size"] >= 5
    assert "max_overflow" in kwargs
    assert kwargs["max_overflow"] >= 10
    assert "pool_recycle" in kwargs
    assert kwargs["pool_recycle"] >= 300
    assert kwargs.get("pool_pre_ping") is True


# =============================================================================
# 5. PRESERVACIÓN DE FÓRMULAS TÉCNICAS Y EXACTITUD MATEMÁTICA
# =============================================================================

def test_rf_formulas_exactness():
    """Garantiza que las fórmulas de telecomunicaciones se preserven con total exactitud."""
    # FSPL = 92.45 + 20*log10(d) + 20*log10(f)
    fspl = free_space_path_loss(10.0, 5.8)
    expected_fspl = 92.45 + 20.0 * 1.0 + 20.0 * 0.76342799356
    assert abs(fspl - expected_fspl) < 0.05

    # Radio de Fresnel F1: r = 17.32 * sqrt((d1*d2)/(f*D))
    r_mid = fresnel_zone_radius(5.0, 5.0, 5.8, n=1)
    assert 10.0 < r_mid < 13.0

    # Coordenadas cardinales y DMS
    dms_lat = format_dms(4.711, is_lat=True)
    assert "N" in dms_lat
    dec_lat = format_decimal_cardinal(4.711, is_lat=True)
    assert dec_lat.endswith("N")


def test_conditional_thread_pool_skips_threads_on_warm_cache_and_uses_on_cold(monkeypatch):
    """Multi-Hop y PMP deben evitar ThreadPoolExecutor en caché caliente y usarlo solo si hay >= 2 tramos fríos."""
    from concurrent.futures import ThreadPoolExecutor as RealThreadPoolExecutor
    from unittest.mock import patch

    import numpy as np
    from fastapi.testclient import TestClient

    from app.api.v1.schemas.profile import ChainHopPairSchema, ChainProfileRequest, SiteNodeSchema
    from app.api.v1.schemas.rf import PmpApInput, PmpBudgetRequest, PmpCpeInput
    from app.core.responses import ORJSONResponse
    from app.domain.interfaces import ElevationProviderPort
    from app.infrastructure.elevation.flyweight_cache import FlyweightElevationAdapter
    from app.use_cases.elevation_profile.elevation_profile_facade import ElevationProfileFacade
    from app.use_cases.rf_calculation.link_budget_facade import LinkBudgetFacade

    class _ConfigurableProvider(ElevationProviderPort):
        def __init__(self, warm: bool) -> None:
            self.warm = warm

        def is_profile_cached(self, *_args, **_kwargs) -> bool:
            return self.warm

        def fetch_profile(
            self,
            lat_a: float,
            lon_a: float,
            lat_b: float,
            lon_b: float,
            samples: int = 20,
            smooth: bool = True,
        ):
            return [
                {
                    "distancia_km": round(i * 0.5, 4),
                    "lat": lat_a + i * 0.001,
                    "lon": lon_a + i * 0.001,
                    "elevacion_m": 2200.0 + (i % 3) * 2.0,
                }
                for i in range(max(2, samples))
            ]

    sites_3 = [
        SiteNodeSchema(name="A", lat=4.60, lon=-74.10, height_m=20.0),
        SiteNodeSchema(name="B", lat=4.65, lon=-74.05, height_m=25.0),
        SiteNodeSchema(name="C", lat=4.70, lon=-74.00, height_m=20.0),
    ]
    chain_req = ChainProfileRequest(
        sites=sites_3,
        hops=[
            ChainHopPairSchema(hop_index=0, site_from=sites_3[0], site_to=sites_3[1]),
            ChainHopPairSchema(hop_index=1, site_from=sites_3[1], site_to=sites_3[2]),
        ],
        samples_per_hop=12,
    )
    pmp_req = PmpBudgetRequest(
        ap=PmpApInput(name="AP", lat=4.60, lon=-74.10, height_m=30.0),
        cpes=[
            PmpCpeInput(cpe_id="c1", name="CPE1", lat=4.63, lon=-74.08),
            PmpCpeInput(cpe_id="c2", name="CPE2", lat=4.66, lon=-74.05),
        ],
        samples_per_cpe=12,
    )

    # 1. Warm PMP -> no debe abrir ThreadPoolExecutor
    pmp_warm_facade = LinkBudgetFacade(elevation_provider=_ConfigurableProvider(warm=True))
    with patch(
        "app.use_cases.rf_calculation.link_budget_facade.ThreadPoolExecutor",
        side_effect=AssertionError("No debe abrir hilos si el caché está caliente"),
    ):
        pmp_res = pmp_warm_facade.execute_pmp(pmp_req)
        assert pmp_res.total_cpes == 2

    # 2. Cold PMP (>= 2 CPEs fríos) -> sí debe abrir ThreadPoolExecutor
    pmp_cold_facade = LinkBudgetFacade(elevation_provider=_ConfigurableProvider(warm=False))
    pool_calls = {"pmp": 0, "chain": 0}

    def _counting_pool(*args, **kwargs):
        pool_calls["pmp"] += 1
        return RealThreadPoolExecutor(*args, **kwargs)

    with patch("app.use_cases.rf_calculation.link_budget_facade.ThreadPoolExecutor", side_effect=_counting_pool):
        pmp_cold_facade.execute_pmp(pmp_req)
    assert pool_calls["pmp"] == 1

    # 3. Warm Multi-Hop vs Cold Multi-Hop
    stub = _ConfigurableProvider(warm=True)
    monkeypatch.setattr(FlyweightElevationAdapter, "fetch_profile", lambda _s, **kw: stub.fetch_profile(**kw))
    monkeypatch.setattr(FlyweightElevationAdapter, "is_profile_cached", lambda _s, **kw: stub.warm)

    elev_facade = ElevationProfileFacade()
    with patch(
        "app.use_cases.elevation_profile.elevation_profile_facade.ThreadPoolExecutor",
        side_effect=AssertionError("No debe abrir hilos si Multi-Hop ya está en caché"),
    ):
        chain_res = elev_facade.execute_chain_profile(chain_req)
        assert chain_res.total_hops == 2

    stub.warm = False

    def _counting_chain_pool(*args, **kwargs):
        pool_calls["chain"] += 1
        return RealThreadPoolExecutor(*args, **kwargs)

    with patch(
        "app.use_cases.elevation_profile.elevation_profile_facade.ThreadPoolExecutor",
        side_effect=_counting_chain_pool,
    ):
        elev_facade.execute_chain_profile(chain_req)
    assert pool_calls["chain"] == 1

    # 4. ORJSONResponse soporta claves int, numpy y FastAPI /ping
    raw_bytes = ORJSONResponse({1: np.float64(12.5), "arr": np.array([1, 2])}).body
    assert b'"1":12.5' in raw_bytes and b'"arr":[1,2]' in raw_bytes

    from app.main import app

    assert app.router.default_response_class is ORJSONResponse
    with TestClient(app) as client:
        ping_res = client.get("/ping")
        assert ping_res.status_code == 200
        assert ping_res.json()["status"] == "ok"
