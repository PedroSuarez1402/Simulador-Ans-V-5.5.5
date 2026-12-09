"""Escenario 4: Auditoría de tamaño de bundles Frontend (`tsc && vite build`)."""

from __future__ import annotations

import gzip
from pathlib import Path
import subprocess
import time
from typing import Any, Dict, List

ROOT_DIR = Path(__file__).resolve().parents[3]
FRONTEND_DIR = ROOT_DIR / "frontend"


def run_frontend_build_audit() -> Dict[str, Any]:
    """Ejecuta `npm run build` y mide el tamaño raw y gzip de todos los chunks JS/CSS."""
    t0 = time.perf_counter()
    proc = subprocess.run(
        ["cmd", "/c", "npm", "run", "build"],
        cwd=str(FRONTEND_DIR),
        capture_output=True,
        text=True,
        timeout=180,
    )
    build_seconds = round(time.perf_counter() - t0, 2)
    if proc.returncode != 0:
        raise RuntimeError(f"Frontend build falló ({proc.returncode}): {proc.stdout}\n{proc.stderr}")

    assets_dir = FRONTEND_DIR / "dist" / "assets"
    js_chunks: List[Dict[str, Any]] = []
    css_chunks: List[Dict[str, Any]] = []

    for f in sorted(assets_dir.glob("*")):
        if not f.is_file():
            continue
        raw = f.read_bytes()
        gz = gzip.compress(raw, compresslevel=9)
        entry = {
            "name": f.name,
            "raw_kb": round(len(raw) / 1024.0, 2),
            "gzip_kb": round(len(gz) / 1024.0, 2),
        }
        if f.suffix == ".js":
            js_chunks.append(entry)
        elif f.suffix == ".css":
            css_chunks.append(entry)

    js_chunks.sort(key=lambda c: c["raw_kb"], reverse=True)
    entry_chunk = next((c for c in js_chunks if c["name"].startswith("index-")), js_chunks[0] if js_chunks else None)

    return {
        "build_seconds": build_seconds,
        "entry_js_chunk": entry_chunk,
        "total_js_chunks": len(js_chunks),
        "total_js_raw_kb": round(sum(c["raw_kb"] for c in js_chunks), 2),
        "total_js_gzip_kb": round(sum(c["gzip_kb"] for c in js_chunks), 2),
        "total_css_raw_kb": round(sum(c["raw_kb"] for c in css_chunks), 2),
        "total_css_gzip_kb": round(sum(c["gzip_kb"] for c in css_chunks), 2),
        "top_js_chunks": js_chunks[:8],
    }
