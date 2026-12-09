"""Runner maestro del Benchmark de Rendimiento ANSLINKS (Paso 6 Suite ANS)."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
from typing import Any, Dict

BACKEND_DIR = Path(__file__).resolve().parents[2]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from scripts.benchmark.bench_api_load import run_api_load_benchmark
from scripts.benchmark.bench_elevation_canopy import run_elevation_canopy_benchmark
from scripts.benchmark.bench_frontend import run_frontend_build_audit
from scripts.benchmark.bench_math_engine import run_math_engine_benchmark
from scripts.benchmark.bench_server import check_live_suite_services, launch_benchmark_api
from scripts.benchmark.sys_metrics import collect_hardware_info


def main() -> None:
    parser = argparse.ArgumentParser(description="Benchmark de rendimiento ANSLINKS (Paso 6)")
    parser.add_argument("--phase", choices=["baseline", "optimized"], required=True)
    args = parser.parse_args()

    out_path = Path(__file__).resolve().parent / f"results_{args.phase}.json"

    print(f"[BENCH] Iniciando corrida fase={args.phase}...")
    hw = collect_hardware_info()
    live_services = check_live_suite_services()

    print("[BENCH] Escenario 1: Motor matematico de puntos y RF...")
    math_res = run_math_engine_benchmark()

    print("[BENCH] Escenario 2: Muestreo Elevacion/Canopy y deduplicacion...")
    elev_res = run_elevation_canopy_benchmark()

    print("[BENCH] Escenario 3: Estres REST 50/200 usuarios + rafaga PDF/KMZ...")
    with launch_benchmark_api(port=8010, sso_port=4199) as srv:
        api_res = run_api_load_benchmark(srv)

    print("[BENCH] Escenario 4: Auditar build Vite/TypeScript...")
    fe_res = run_frontend_build_audit()

    payload: Dict[str, Any] = {
        "phase": args.phase,
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "hardware": hw,
        "live_suite_services": live_services,
        "scenario_1_math_engine": math_res,
        "scenario_2_elevation_canopy": elev_res,
        "scenario_3_api_load": api_res,
        "scenario_4_frontend": fe_res,
    }

    out_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[BENCH] Resultados guardados en: {out_path}")


if __name__ == "__main__":
    main()
