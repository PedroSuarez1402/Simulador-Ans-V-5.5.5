"""Gestor de servidores aislados para benchmark y limpieza garantizada en MySQL."""

from __future__ import annotations

from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import threading
import time
from typing import Any, Dict, Iterator, Tuple

import httpx
from sqlmodel import Session, text

BACKEND_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(BACKEND_DIR))

from app.core.database import engine
from app.domain.permissions import (
    RADIO_CATALOG_MANAGE,
    RADIO_MODULE_ACCESS,
    RADIO_REPORTS_EXPORT,
)
from tests.sso_test_helpers import generate_test_rsa_keypair, sign_test_rs256_token

BENCH_PERMS = (RADIO_MODULE_ACCESS, RADIO_CATALOG_MANAGE, RADIO_REPORTS_EXPORT)


def check_live_suite_services() -> Dict[str, Any]:
    """Verifica disponibilidad en vivo de ans-core (4100), radio API (8000) y MySQL (3306)."""
    status: Dict[str, Any] = {}
    for name, port in (("mysql_3306", 3306), ("ans_core_4100", 4100), ("radio_api_8000", 8000)):
        sock = socket.socket()
        sock.settimeout(1.0)
        is_open = sock.connect_ex(("127.0.0.1", port)) == 0
        sock.close()
        status[name] = is_open
    return status


def cleanup_perf_bench_records() -> Dict[str, int]:
    """Elimina el 100% de registros sintéticos perf-bench-* / [PERF-BENCH] en MySQL."""
    deleted = {"ans_radio_projects": 0, "ans_radio_users": 0, "ans_core_users": 0}
    with Session(engine) as session:
        res_p = session.exec(text("DELETE FROM projects WHERE nombre LIKE '[PERF-BENCH]%'"))
        deleted["ans_radio_projects"] = int(res_p.rowcount or 0)
        res_u = session.exec(text("DELETE FROM users WHERE email LIKE 'perf-bench-%@grupoans.local'"))
        deleted["ans_radio_users"] = int(res_u.rowcount or 0)
        try:
            res_c = session.exec(text("DELETE FROM ans_core.users WHERE email LIKE 'perf-bench-%@grupoans.local'"))
            deleted["ans_core_users"] = int(res_c.rowcount or 0)
        except Exception:
            pass
        session.commit()
    return deleted


def _start_mock_sso_server(public_pem: str, port: int = 4199) -> ThreadingHTTPServer:
    """Servidor SSO local RS256 compatible con /api/core/auth/public-key y /auth/me."""

    class _SsoHandler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802
            if self.path.startswith("/api/core/auth/public-key"):
                body = json.dumps({"algorithm": "RS256", "issuer": "ans-core", "publicKey": public_pem}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return

            if self.path.startswith("/api/core/auth/me"):
                auth = self.headers.get("Authorization", "")
                email = "perf-bench-001@grupoans.local"
                if auth.startswith("Bearer "):
                    try:
                        import base64

                        seg = auth.split(".", 2)[1]
                        seg += "=" * ((4 - len(seg) % 4) % 4)
                        payload = json.loads(base64.urlsafe_b64decode(seg).decode("utf-8"))
                        email = payload.get("email", email)
                    except Exception:
                        pass
                body = json.dumps(
                    {
                        "user": {
                            "id": email,
                            "email": email,
                            "fullName": f"Bot {email.split('@')[0]}",
                            "status": True,
                        },
                        "permissions": list(BENCH_PERMS),
                        "authMethod": "password",
                    }
                ).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return

            self.send_response(404)
            self.end_headers()

        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            return

    server = ThreadingHTTPServer(("127.0.0.1", port), _SsoHandler)
    th = threading.Thread(target=server.serve_forever, daemon=True)
    th.start()
    return server


@contextmanager
def launch_benchmark_api(port: int = 8010, sso_port: int = 4199) -> Iterator[Dict[str, Any]]:
    """Levanta Uvicorn en modo producción (--no-reload) con limpieza estricta en finally."""
    cleanup_perf_bench_records()
    priv_key, pub_pem = generate_test_rsa_keypair()
    sso_server = _start_mock_sso_server(pub_pem, port=sso_port)

    env = os.environ.copy()
    for proxy_var in ("HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy", "ALL_PROXY", "all_proxy"):
        env.pop(proxy_var, None)
    env["ANS_CORE_API_URL"] = f"http://127.0.0.1:{sso_port}/api/core"
    env["BENCH_API_PORT"] = str(port)
    env["PYTHONUNBUFFERED"] = "1"

    worker_script = str(Path(__file__).resolve().parent / "bench_uvicorn_worker.py")
    proc = subprocess.Popen(
        [sys.executable, worker_script],
        cwd=str(BACKEND_DIR),
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
    )

    base_url = f"http://127.0.0.1:{port}"
    try:
        deadline = time.monotonic() + 25.0
        ready = False
        while time.monotonic() < deadline:
            if proc.poll() is not None:
                err_txt = (proc.stderr.read() or b"").decode("utf-8", errors="ignore")
                raise RuntimeError(f"Uvicorn benchmark terminó prematuramente: {err_txt}")
            try:
                r = httpx.get(f"{base_url}/ping", timeout=1.0, trust_env=False)
                if r.status_code == 200:
                    ready = True
                    break
            except Exception:
                time.sleep(0.25)

        if not ready:
            raise RuntimeError("Timeout esperando /ping del servidor Uvicorn de benchmark.")

        tokens = [
            sign_test_rs256_token(
                priv_key,
                sub=f"perf-bench-{i:03d}",
                email=f"perf-bench-{i:03d}@grupoans.local",
                role_id=900,
                permissions=BENCH_PERMS,
            )
            for i in range(1, 201)
        ]

        yield {
            "base_url": base_url,
            "pid": proc.pid,
            "tokens": tokens,
        }
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
        sso_server.shutdown()
        sso_server.server_close()
        cleanup_perf_bench_records()
