"""Escenario 3: Estrés concurrente 50/200 usuarios (SSO RS256, GZip, catálogo, RF, PDF/KMZ)."""

from __future__ import annotations

import asyncio
import time
from typing import Any, Dict, List, Tuple

import httpx

from app.core.config import settings
from scripts.benchmark.sys_metrics import get_process_rss_mb, summarize_latencies


async def _measure_concurrent_batch(
    client: httpx.AsyncClient,
    coros: List[Any],
) -> Dict[str, Any]:
    raw_bytes = 0
    wire_bytes = 0
    latencies: List[float] = []
    ok = 0

    t0 = time.perf_counter()
    results = await asyncio.gather(*coros, return_exceptions=True)
    wall = time.perf_counter() - t0

    for item in results:
        if isinstance(item, Exception):
            continue
        elapsed_ms, status_ok, r_bytes, w_bytes = item
        latencies.append(elapsed_ms)
        if status_ok:
            ok += 1
            raw_bytes += r_bytes
            wire_bytes += w_bytes

    return summarize_latencies(
        latencies_ms=latencies,
        ok_count=ok,
        total_count=len(coros),
        wall_seconds=wall,
        raw_bytes=raw_bytes,
        wire_bytes=wire_bytes,
    )


async def _timed_req(
    client: httpx.AsyncClient,
    method: str,
    url: str,
    token: str,
    json_body: Any = None,
    measure_wire: bool = False,
) -> Tuple[float, bool, int, int]:
    headers = {"Authorization": f"Bearer {token}", "Accept-Encoding": "gzip"}
    t0 = time.perf_counter()
    resp = await client.request(method, url, headers=headers, json=json_body)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    if resp.status_code != 200:
        return elapsed_ms, False, 0, 0

    decoded_len = len(resp.content)
    wire_len = decoded_len
    if measure_wire:
        enc = resp.headers.get("content-encoding", "")
        clen = resp.headers.get("content-length")
        if "gzip" in enc and clen and clen.isdigit():
            wire_len = int(clen)
    return elapsed_ms, True, decoded_len, wire_len


def _build_report_payload() -> Dict[str, Any]:
    pts = [
        {
            "sample_index": i,
            "distancia_km": round(i * 0.15, 3),
            "lat": round(1.200 + i * 0.001, 6),
            "lon": round(-77.267 - i * 0.001, 6),
            "elevacion_terreno_m": 2200.0 + (i % 8) * 6.0,
            "cota_los_m": 2245.0 + i * 0.12,
            "cota_los_worst_m": 2240.0 + i * 0.12,
            "fresnel_superior_m": 2253.0 + i * 0.12,
            "fresnel_inferior_m": 2237.0 + i * 0.12,
            "altura_arbol_auto_m": 8.0 if i % 4 == 0 else 0.0,
            "altura_arbol_m": 8.0 if i % 4 == 0 else 0.0,
            "altura_edificio_auto_m": 0.0,
            "altura_edificio_m": 0.0,
            "margen_despeje_m": 12.0,
            "status": "🟢 Despejado",
        }
        for i in range(150)
    ]
    return {
        "project_name": "[PERF-BENCH] Enlace Demo Nariño",
        "site_a_name": "Sitio Alfa",
        "lat_a": 1.200,
        "lon_a": -77.267,
        "height_a_m": 30.0,
        "site_b_name": "Sitio Beta",
        "lat_b": 1.350,
        "lon_b": -77.417,
        "height_b_m": 28.0,
        "frecuencia_ghz": 5.8,
        "ancho_canal_mhz": 80,
        "potencia_tx_dbm": 24.0,
        "perdidas_adicionales_db": 2.0,
        "margen_disponibilidad_min_db": 28.0,
        "factor_k": 1.333,
        "include_fresnel_focus_chart": False,
        "include_geographic_map": False,
        "puntos": pts,
        "bom_items": [],
    }


async def _run_load_suite(base_url: str, pid: int, tokens: List[str]) -> Dict[str, Any]:
    api_prefix = settings.API_V1_STR
    limits = httpx.Limits(max_connections=250, max_keepalive_connections=120)
    rss_initial = get_process_rss_mb(pid)

    rf_payload = {
        "distancia_km": 28.4,
        "frecuencia_ghz": 5.8,
        "ancho_canal_mhz": 80,
        "potencia_tx_dbm": 27.0,
        "ganancia_antena_a_dbi": 31.5,
        "ganancia_antena_b_dbi": 31.5,
        "perdidas_adicionales_db": 2.0,
        "altitud_a_m": 2650.0,
        "altitud_b_m": 2150.0,
        "sensibilidad_rx_dbm": -89.0,
    }

    async with httpx.AsyncClient(base_url=base_url, limits=limits, timeout=45.0, trust_env=False) as client:
        # Calentamiento mínimo (1 usuario) para llenar caché pública RS256
        await client.get(
            f"{api_prefix}/radios/",
            headers={"Authorization": f"Bearer {tokens[0]}"},
        )

        levels: Dict[str, Any] = {}
        for conc in (50, 200):
            # A. Carga inicial catálogo (Radios + Antenas)
            cat_tasks = [
                _timed_req(
                    client,
                    "GET",
                    f"{api_prefix}/radios/" if idx % 2 == 0 else f"{api_prefix}/antennas/",
                    tokens[idx % conc],
                    measure_wire=True,
                )
                for idx in range(conc * 2)
            ]
            cat_stats = await _measure_concurrent_batch(client, cat_tasks)

            # B. Cálculos RF concurrentes
            rf_tasks = [
                _timed_req(
                    client,
                    "POST",
                    f"{api_prefix}/rf/budget",
                    tokens[idx % conc],
                    json_body=rf_payload,
                    measure_wire=True,
                )
                for idx in range(conc)
            ]
            rf_stats = await _measure_concurrent_batch(client, rf_tasks)

            # C. Cálculos de perfil topográfico (500 puntos sobre 20 tramos precalentados)
            prof_tasks = []
            for idx in range(conc):
                tr_i = idx % 20
                prof_payload = {
                    "lat_a": round(1.20000 + tr_i * 0.002, 5),
                    "lon_a": round(-77.26700 - tr_i * 0.002, 5),
                    "altura_a_m": 30.0,
                    "lat_b": round(1.43000 + tr_i * 0.002, 5),
                    "lon_b": round(-77.52000 - tr_i * 0.002, 5),
                    "altura_b_m": 25.0,
                    "frecuencia_ghz": 5.8,
                    "factor_k": 1.333,
                    "samples": 500,
                    "suavizado": True,
                }
                prof_tasks.append(
                    _timed_req(
                        client,
                        "POST",
                        f"{api_prefix}/elevation/profile",
                        tokens[idx % conc],
                        json_body=prof_payload,
                        measure_wire=True,
                    )
                )
            prof_stats = await _measure_concurrent_batch(client, prof_tasks)

            levels[f"users_{conc}"] = {
                "catalog_load": cat_stats,
                "rf_budget": rf_stats,
                "elevation_profile_500pts": prof_stats,
                "server_rss_mb": get_process_rss_mb(pid),
            }

        # D. Ráfaga de 10 exportaciones simultáneas (5 PDF + 5 KMZ) + sondeo Event Loop (/ping)
        rep_payload = _build_report_payload()
        ping_latencies: List[float] = []
        stop_ping = asyncio.Event()

        async def _ping_probe() -> None:
            while not stop_ping.is_set():
                t0 = time.perf_counter()
                try:
                    r = await client.get("/ping")
                    if r.status_code == 200:
                        ping_latencies.append((time.perf_counter() - t0) * 1000.0)
                except Exception:
                    pass
                await asyncio.sleep(0.08)

        probe_task = asyncio.create_task(_ping_probe())
        export_tasks = [
            _timed_req(
                client,
                "POST",
                f"{api_prefix}/report/installation-pdf" if idx < 5 else f"{api_prefix}/report/kmz",
                tokens[idx],
                json_body=rep_payload,
            )
            for idx in range(10)
        ]
        export_stats = await _measure_concurrent_batch(client, export_tasks)
        stop_ping.set()
        await probe_task

        ping_stats = summarize_latencies(
            latencies_ms=ping_latencies,
            ok_count=len(ping_latencies),
            total_count=len(ping_latencies),
            wall_seconds=export_stats["wall_seconds"],
        )

    return {
        "rss_initial_mb": rss_initial,
        "rss_final_mb": get_process_rss_mb(pid),
        "concurrency_levels": levels,
        "export_burst_10": {
            "exports": export_stats,
            "event_loop_ping_during_burst": ping_stats,
        },
    }


def run_api_load_benchmark(server_ctx: Dict[str, Any]) -> Dict[str, Any]:
    """Ejecuta el benchmark HTTP concurrente contra el Uvicorn de producción aislado."""
    return asyncio.run(
        _run_load_suite(
            base_url=server_ctx["base_url"],
            pid=server_ctx["pid"],
            tokens=server_ctx["tokens"],
        )
    )
