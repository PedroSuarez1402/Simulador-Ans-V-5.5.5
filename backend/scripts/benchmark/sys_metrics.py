"""Recolector de métricas de hardware, memoria RSS en Windows y percentiles de latencia."""

from __future__ import annotations

import ctypes
from ctypes import wintypes
import math
import os
import platform
import subprocess
import sys
from typing import Any, Dict, List, Optional


class _MEMORYSTATUSEX(ctypes.Structure):
    _fields_ = [
        ("dwLength", wintypes.DWORD),
        ("dwMemoryLoad", wintypes.DWORD),
        ("ullTotalPhys", ctypes.c_uint64),
        ("ullAvailPhys", ctypes.c_uint64),
        ("ullTotalPageFile", ctypes.c_uint64),
        ("ullAvailPageFile", ctypes.c_uint64),
        ("ullTotalVirtual", ctypes.c_uint64),
        ("ullAvailVirtual", ctypes.c_uint64),
        ("sullAvailExtendedVirtual", ctypes.c_uint64),
    ]


class _PROCESS_MEMORY_COUNTERS(ctypes.Structure):
    _fields_ = [
        ("cb", wintypes.DWORD),
        ("PageFaultCount", wintypes.DWORD),
        ("PeakWorkingSetSize", ctypes.c_size_t),
        ("WorkingSetSize", ctypes.c_size_t),
        ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
        ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
        ("PagefileUsage", ctypes.c_size_t),
        ("PeakPagefileUsage", ctypes.c_size_t),
    ]


def collect_hardware_info() -> Dict[str, Any]:
    """Obtiene información real de CPU, núcleos, RAM y entorno de ejecución."""
    cpu_name = platform.processor() or "Unknown CPU"
    if platform.system() == "Windows":
        try:
            import winreg

            with winreg.OpenKey(
                winreg.HKEY_LOCAL_MACHINE,
                r"HARDWARE\DESCRIPTION\System\CentralProcessor\0",
            ) as key:
                val, _ = winreg.QueryValueEx(key, "ProcessorNameString")
                if isinstance(val, str) and val.strip():
                    cpu_name = val.strip()
        except Exception:
            pass

    total_ram_gb = 0.0
    if platform.system() == "Windows":
        try:
            stat = _MEMORYSTATUSEX()
            stat.dwLength = ctypes.sizeof(_MEMORYSTATUSEX)
            if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat)):
                total_ram_gb = round(stat.ullTotalPhys / (1024 ** 3), 2)
        except Exception:
            pass

    return {
        "os": f"{platform.system()} {platform.release()}",
        "cpu_model": cpu_name,
        "logical_cores": os.cpu_count() or 1,
        "ram_total_gb": total_ram_gb,
        "python_version": sys.version.split()[0],
    }


def get_process_rss_mb(pid: Optional[int] = None) -> float:
    """Lee la memoria física residente (WorkingSet RSS en MB) de un PID en Windows."""
    target_pid = pid or os.getpid()
    if platform.system() != "Windows":
        return 0.0

    PROCESS_QUERY_INFORMATION = 0x0400
    PROCESS_VM_READ = 0x0010
    handle = ctypes.windll.kernel32.OpenProcess(
        PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, False, int(target_pid)
    )
    if not handle:
        return 0.0
    try:
        counters = _PROCESS_MEMORY_COUNTERS()
        counters.cb = ctypes.sizeof(_PROCESS_MEMORY_COUNTERS)
        ok = ctypes.windll.psapi.GetProcessMemoryInfo(
            handle, ctypes.byref(counters), counters.cb
        )
        if ok:
            return round(counters.WorkingSetSize / (1024 * 1024), 2)
        return 0.0
    finally:
        ctypes.windll.kernel32.CloseHandle(handle)


def _percentile(sorted_vals: List[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    k = (len(sorted_vals) - 1) * (pct / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return sorted_vals[int(k)]
    return sorted_vals[f] * (c - k) + sorted_vals[c] * (k - f)


def summarize_latencies(
    latencies_ms: List[float],
    ok_count: int,
    total_count: int,
    wall_seconds: float,
    raw_bytes: int = 0,
    wire_bytes: int = 0,
) -> Dict[str, Any]:
    """Calcula p50, p95, p99, media, RPS, tasa de éxito y compresión de transferencia."""
    ordered = sorted(latencies_ms)
    mean_ms = (sum(ordered) / len(ordered)) if ordered else 0.0
    rps = (total_count / wall_seconds) if wall_seconds > 0 else 0.0
    success_pct = (ok_count / total_count * 100.0) if total_count > 0 else 0.0
    savings_pct = (
        round((1.0 - (wire_bytes / raw_bytes)) * 100.0, 2)
        if raw_bytes > 0 and wire_bytes > 0
        else 0.0
    )

    return {
        "total_requests": total_count,
        "ok_requests": ok_count,
        "success_rate_pct": round(success_pct, 2),
        "wall_seconds": round(wall_seconds, 3),
        "rps": round(rps, 2),
        "mean_ms": round(mean_ms, 2),
        "p50_ms": round(_percentile(ordered, 50), 2),
        "p95_ms": round(_percentile(ordered, 95), 2),
        "p99_ms": round(_percentile(ordered, 99), 2),
        "min_ms": round(ordered[0], 2) if ordered else 0.0,
        "max_ms": round(ordered[-1], 2) if ordered else 0.0,
        "raw_bytes": raw_bytes,
        "wire_bytes": wire_bytes,
        "bandwidth_savings_pct": savings_pct,
    }
