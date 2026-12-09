"""Escenario 1: Micro-benchmark CPU del motor matemático de puntos, geodesia y Link Budget."""

from __future__ import annotations

import math
import time
from typing import Any, Callable, Dict, List

from app.api.v1.schemas.profile import (
    ChainHopPairSchema,
    ChainProfileRequest,
    ProfileRequest,
    SiteNodeSchema,
)
from app.api.v1.schemas.rf import (
    ChainRFBudgetRequest,
    HopRFBudgetInput,
    PmpApInput,
    PmpBudgetRequest,
    PmpCpeInput,
    RFBudgetRequest,
)
from app.domain.constants import DEFAULT_K_FACTOR, EARTH_RADIUS_KM
from app.domain.geodesy import geodesic_wgs84_direct, geodesic_wgs84_inverse
from app.domain.interfaces import ElevationProviderPort
from app.domain.itu_multipath import calculate_itu_p530_multipath
from app.domain.link_budget import evaluate_rf_budget
from app.domain.propagation import (
    calculate_profile_geometry,
    earth_curvature_bulge,
    fresnel_zone_radius,
)
from app.infrastructure.canopy.canopy_profile import compute_combined_canopy_profile
from app.use_cases.elevation_profile.elevation_profile_facade import ElevationProfileFacade
from app.use_cases.rf_calculation.link_budget_facade import LinkBudgetFacade


class DeterministicElevationStub(ElevationProviderPort):
    """Proveedor topográfico determinista en RAM (cero red) para aislar CPU del motor RF."""

    def is_profile_cached(
        self,
        lat_a: float,
        lon_a: float,
        lat_b: float,
        lon_b: float,
        samples: int = 100,
        smooth: bool = True,
    ) -> bool:
        return True

    def fetch_profile(
        self,
        lat_a: float,
        lon_a: float,
        lat_b: float,
        lon_b: float,
        samples: int = 100,
        smooth: bool = True,
    ) -> List[Dict[str, float]]:
        dist_km, _, _ = geodesic_wgs84_inverse(lat_a, lon_a, lat_b, lon_b)
        n = max(2, samples)
        step_d = dist_km / (n - 1)
        step_lat = (lat_b - lat_a) / (n - 1)
        step_lon = (lon_b - lon_a) / (n - 1)
        return [
            {
                "distancia_km": round(i * step_d, 4),
                "lat": round(lat_a + i * step_lat, 6),
                "lon": round(lon_a + i * step_lon, 6),
                "elevacion_m": round(2100.0 + 180.0 * math.sin(i * 0.17) + (i % 7) * 3.0, 2),
            }
            for i in range(n)
        ]


def _measure_ms(fn: Callable[[], Any], iterations: int) -> float:
    fn()
    t0 = time.perf_counter()
    for _ in range(iterations):
        fn()
    return round(((time.perf_counter() - t0) * 1000.0) / iterations, 4)


def _build_synthetic_inputs(n_points: int, dist_km: float) -> Dict[str, Any]:
    step = dist_km / max(1, n_points - 1)
    dists = [round(i * step, 4) for i in range(n_points)]
    elevs = [round(1800.0 + 160.0 * math.sin(i * 0.11) + (i % 5) * 4.0, 2) for i in range(n_points)]
    trees = [12.0 if i % 4 == 0 else 0.0 for i in range(n_points)]
    bldgs = [9.5 if i % 11 == 0 else 0.0 for i in range(n_points)]

    pts_dicts = []
    for i in range(n_points):
        pts_dicts.append(
            {
                "sample_index": i,
                "distancia_km": dists[i],
                "lat": 1.2 + i * 0.0005,
                "lon": -77.26 + i * 0.0005,
                "elevacion_terreno_m": elevs[i],
                "altura_arbol_auto_m": trees[i],
                "altura_edificio_auto_m": bldgs[i],
                "presencia_edificio": 0.8 if bldgs[i] > 0 else 0.0,
                "cota_los_m": elevs[0] + 35.0 + (elevs[-1] + 25.0 - elevs[0] - 35.0) * (dists[i] / dist_km),
                "fresnel_inferior_m": elevs[0] + 35.0 + (elevs[-1] + 25.0 - elevs[0] - 35.0) * (dists[i] / dist_km) - 8.0,
            }
        )

    return {
        "dists": dists,
        "elevs": elevs,
        "obs_heights": [max(t, b) for t, b in zip(trees, bldgs)],
        "points_dicts": pts_dicts,
        "obstacles": [{"distancia_km": dist_km * 0.52, "altura_m": 18.0, "ancho_m": 25.0, "nombre": "Torre"}] if n_points >= 500 else [],
    }


def _evaluate_diffraction_and_dominant(
    elevs: List[float],
    dists: List[float],
    obs_heights: List[float],
    freq_ghz: float,
    height_a_m: float = 35.0,
    height_b_m: float = 25.0,
) -> Dict[str, float]:
    """Ejecuta geometría + búsqueda de obstáculo dominante y pérdida difracción."""
    try:
        from app.domain.propagation import analyze_profile_diffraction  # type: ignore

        geom = calculate_profile_geometry(elevs, dists, height_a_m, height_b_m, freq_ghz, DEFAULT_K_FACTOR)
        return analyze_profile_diffraction(
            dists,
            geom["terrain_curved_m"],
            obs_heights,
            geom["los_m"],
            geom["fresnel_1_m"],
            freq_ghz,
        )
    except ImportError:
        geom = calculate_profile_geometry(elevs, dists, height_a_m, height_b_m, freq_ghz, DEFAULT_K_FACTOR)
        total_d = dists[-1]
        worst_clr = float("inf")
        max_loss_db = 0.0
        for i in range(1, len(dists) - 1):
            d1 = dists[i]
            d2 = max(total_d - d1, 0.0)
            r1 = fresnel_zone_radius(d1, d2, freq_ghz, n=1)
            bulge = earth_curvature_bulge(d1, d2, DEFAULT_K_FACTOR)
            obs_top = elevs[i] + bulge + obs_heights[i]
            los_h = float(geom["los_m"][i])
            clr = (los_h - 0.6 * r1) - obs_top
            if clr < worst_clr:
                worst_clr = clr
            if r1 > 0.01:
                v = math.sqrt(2.0) * (obs_top - los_h) / r1
                if v > -0.78:
                    loss = 6.9 + 20.0 * math.log10(math.sqrt((v - 0.1) ** 2 + 1.0) + v - 0.1)
                    if loss > max_loss_db:
                        max_loss_db = loss
        return {"min_clearance_m": round(worst_clr, 3), "max_diffraction_loss_db": round(max_loss_db, 3)}


def run_math_engine_benchmark() -> Dict[str, Any]:
    """Ejecuta Scenario 1 completo y devuelve métricas en ms + checksums RF."""
    geodesy_ms = _measure_ms(
        lambda: (
            geodesic_wgs84_inverse(1.2000, -77.2670, 1.6102, -78.7205),
            geodesic_wgs84_direct(1.2000, -77.2670, 32.9, 45.0),
        ),
        iterations=400,
    )

    itu_ms = _measure_ms(
        lambda: calculate_itu_p530_multipath(
            fade_margin_db=34.5,
            distancia_km=30.0,
            frecuencia_ghz=5.8,
            altitud_a_m=2650.0,
            altitud_b_m=1850.0,
            has_explicit_heights=True,
        ),
        iterations=1000,
    )

    rf_req = RFBudgetRequest(
        distancia_km=30.0,
        frecuencia_ghz=5.8,
        ancho_canal_mhz=80,
        potencia_tx_dbm=27.0,
        ganancia_antena_a_dbi=31.5,
        ganancia_antena_b_dbi=31.5,
        perdidas_adicionales_db=2.0,
        altitud_a_m=2650.0,
        altitud_b_m=1850.0,
        sensibilidad_rx_dbm=-89.0,
    )
    rf_sample = evaluate_rf_budget(rf_req)
    link_budget_ms = _measure_ms(lambda: evaluate_rf_budget(rf_req), iterations=300)

    scenarios: Dict[str, Any] = {}
    checksums: Dict[str, Any] = {
        "fspl_db": rf_sample.fspl_db,
        "nivel_rx_dbm": rf_sample.nivel_rx_dbm,
        "disponibilidad_estimada_pct": rf_sample.disponibilidad_estimada_pct,
        "capacidad_util_mbps": rf_sample.capacidad_util_mbps,
    }

    for label, n_pts, dist_km, iters in [
        ("ptp_short_150", 150, 5.0, 120),
        ("ptp_medium_500", 500, 30.0, 60),
        ("ptp_long_1500", 1500, 80.0, 25),
    ]:
        data = _build_synthetic_inputs(n_pts, dist_km)
        prop_ms = _measure_ms(
            lambda d=data, dk=dist_km: _evaluate_diffraction_and_dominant(
                d["elevs"], d["dists"], d["obs_heights"], 5.8
            ),
            iterations=iters,
        )
        canopy_ms = _measure_ms(
            lambda d=data: compute_combined_canopy_profile(
                d["points_dicts"], manual_obstacles=d["obstacles"]
            ),
            iterations=max(10, iters // 2),
        )
        diff_check = _evaluate_diffraction_and_dominant(data["elevs"], data["dists"], data["obs_heights"], 5.8)
        checksums[f"{label}_min_clearance_m"] = diff_check["min_clearance_m"]
        checksums[f"{label}_diff_loss_db"] = diff_check["max_diffraction_loss_db"]
        scenarios[label] = {
            "points": n_pts,
            "distance_km": dist_km,
            "propagation_diffraction_ms": prop_ms,
            "canopy_combined_ms": canopy_ms,
            "geodesy_pair_ms": geodesy_ms,
            "itu_multipath_ms": itu_ms,
            "link_budget_mcs_ms": link_budget_ms,
            "total_cpu_ms": round(geodesy_ms + prop_ms + canopy_ms + itu_ms + link_budget_ms, 3),
        }

    # Multi-Hop 5 saltos
    stub = DeterministicElevationStub()
    facade = LinkBudgetFacade(session=None, elevation_provider=stub)
    elev_facade = ElevationProfileFacade()

    sites_6 = [
        SiteNodeSchema(name=f"Nodo {i}", lat=1.15 + i * 0.08, lon=-77.30 + i * 0.09, height_m=25.0)
        for i in range(6)
    ]
    chain_prof_req = ChainProfileRequest(
        sites=sites_6,
        hops=[
            ChainHopPairSchema(hop_index=i, site_from=sites_6[i], site_to=sites_6[i + 1])
            for i in range(5)
        ],
        frecuencia_ghz=5.8,
        factor_k=1.333,
        samples_per_hop=200,
    )
    chain_rf_req = ChainRFBudgetRequest(
        hops=[
            HopRFBudgetInput(
                hop_index=i,
                site_from_name=f"Nodo {i}",
                site_to_name=f"Nodo {i+1}",
                distancia_km=13.5,
                frecuencia_ghz=5.8,
                potencia_tx_dbm=27.0,
                ganancia_antena_a_dbi=31.0,
                ganancia_antena_b_dbi=31.0,
                perdidas_adicionales_db=2.0,
                altitud_a_m=2400.0,
                altitud_b_m=2100.0,
                sensibilidad_rx_dbm=-89.0,
            )
            for i in range(5)
        ]
    )

    from app.infrastructure.elevation.flyweight_cache import FlyweightElevationAdapter
    orig_fetch = FlyweightElevationAdapter.fetch_profile
    orig_cached = FlyweightElevationAdapter.is_profile_cached
    FlyweightElevationAdapter.fetch_profile = lambda self, **kw: stub.fetch_profile(**{k: kw[k] for k in ("lat_a", "lon_a", "lat_b", "lon_b", "samples", "smooth")})
    FlyweightElevationAdapter.is_profile_cached = lambda self, **kw: True
    try:
        multihop_profile_ms = _measure_ms(lambda: elev_facade.execute_chain_profile(chain_prof_req), iterations=20)
        multihop_chain_rf_ms = _measure_ms(lambda: facade.execute_chain(chain_rf_req), iterations=30)

        pmp_req = PmpBudgetRequest(
            ap=PmpApInput(
                name="AP Central",
                lat=1.20,
                lon=-77.26,
                height_m=30.0,
                antenna_gain_dbi=17.0,
                potencia_tx_dbm=27.0,
                frecuencia_ghz=5.8,
                ancho_canal_mhz=40,
            ),
            cpes=[
                PmpCpeInput(
                    cpe_id=f"cpe-{i}",
                    name=f"CPE {i}",
                    lat=1.22 + (i % 5) * 0.015,
                    lon=-77.24 + (i // 5) * 0.02,
                    height_m=15.0,
                    antenna_gain_dbi=25.0,
                )
                for i in range(15)
            ],
            samples_per_cpe=150,
        )
        pmp_ms = _measure_ms(lambda: facade.execute_pmp(pmp_req), iterations=10)
        pmp_sample = facade.execute_pmp(pmp_req)
        checksums["pmp_avg_cap_mbps"] = pmp_sample.capacidad_promedio_mbps
    finally:
        FlyweightElevationAdapter.fetch_profile = orig_fetch
        FlyweightElevationAdapter.is_profile_cached = orig_cached

    return {
        "primitives_ms": {
            "geodesy_pair_ms": geodesy_ms,
            "itu_multipath_ms": itu_ms,
            "link_budget_mcs_ms": link_budget_ms,
        },
        "ptp_profiles": scenarios,
        "complex_topologies_ms": {
            "multihop_5hops_profile_ms": multihop_profile_ms,
            "multihop_5hops_rf_ms": multihop_chain_rf_ms,
            "multihop_5hops_total_ms": round(multihop_profile_ms + multihop_chain_rf_ms, 3),
            "pmp_15cpes_total_ms": pmp_ms,
        },
        "checksums": checksums,
    }
