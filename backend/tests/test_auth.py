"""Pruebas integrales de SSO RS256 (`ans-core`), RBAC por permisos y JIT Shadow Sync.

Verifica:
1. Primitivos criptográficos locales (`scrypt`) y endpoint público `/api/v1/auth/config`.
2. Bloqueo HTTP 401 sin token, con token expirado, `iss != ans-core`, algoritmo `HS256` o firma inválida.
3. Autenticación válida vía cookie HttpOnly `ans_access_token` y `Authorization: Bearer <token>`.
4. Refresco automático de llave pública RSA ante rotación de `ans-core` (`/auth/public-key`).
5. Resolución de permisos con micro-caché de 5s + deduplicación single-flight y vía Redis (`rbac:role:{id}` + `ans:rbac:invalidated`).
6. JIT Shadow Sync por `email` preservando `id` histórico en MySQL `ans_radio.users`.
7. Control granular HTTP 403 por permiso (`radio.module.access`, `radio.catalog.manage`, `radio.reports.export`).
"""

from concurrent.futures import ThreadPoolExecutor
import json
import socket
import sys
import threading
import time
from pathlib import Path
from unittest.mock import MagicMock, patch

backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.core.database import engine
from app.core.security import (
    create_access_token,
    create_oauth_state_token,
    hash_password,
    reset_sso_security_caches,
    verify_oauth_state_token,
    verify_password,
)
from app.domain.permissions import (
    RADIO_CATALOG_MANAGE,
    RADIO_MODULE_ACCESS,
    RADIO_REPORTS_EXPORT,
)
from app.infrastructure.database.models.user import User
from app.infrastructure.security.core_jwt_verifier import CoreJwtVerificationError, CoreJwtVerifier
from app.infrastructure.security.core_permission_resolver import CorePermissionResolver
from app.main import app
from tests.sso_test_helpers import (
    configure_test_sso,
    generate_test_rsa_keypair,
    make_test_claims,
    sign_test_rs256_token,
)

TEST_EMAILS = [
    "ingeniero.prueba@anscomunicaciones.com.co",
    "jit.existente@anscomunicaciones.com.co",
    "jit.nuevo@ansenergia.com.co",
    "solo.lectura@anscomunicaciones.com.co",
    "sin.modulo@anscomunicaciones.com.co",
]


@pytest.fixture
def clean_test_users():
    """Garantiza limpieza previa y posterior de usuarios efímeros en MySQL."""
    reset_sso_security_caches()
    with Session(engine) as session:
        for email in TEST_EMAILS:
            existing = session.exec(select(User).where(User.email == email)).first()
            if existing:
                session.delete(existing)
        for core_id in ("core-existing-uuid", "core-new-uuid"):
            existing_core = session.exec(
                select(User).where(User.core_user_id == core_id)
            ).first()
            if existing_core:
                session.delete(existing_core)
        session.commit()

    yield

    reset_sso_security_caches()
    with Session(engine) as session:
        for email in TEST_EMAILS:
            existing = session.exec(select(User).where(User.email == email)).first()
            if existing:
                session.delete(existing)
        for core_id in ("core-existing-uuid", "core-new-uuid"):
            existing_core = session.exec(
                select(User).where(User.core_user_id == core_id)
            ).first()
            if existing_core:
                session.delete(existing_core)
        session.commit()


def test_password_scrypt_and_oauth_state_primitives():
    """Valida hashing scrypt en tiempo constante y firma anti-CSRF del parámetro state."""
    hashed = hash_password("AnsLinks#2026!")
    assert hashed.startswith("scrypt$")
    assert verify_password("AnsLinks#2026!", hashed) is True
    assert verify_password("ClaveIncorrecta99", hashed) is False

    state = create_oauth_state_token(frontend_origin="http://localhost:5173")
    decoded = verify_oauth_state_token(state)
    assert decoded["purpose"] == "google_oauth_state"
    assert decoded["origin"] == "http://localhost:5173"


def test_public_auth_config_endpoint():
    """Verifica que /api/v1/auth/config sea público y exponga los dominios corporativos."""
    with TestClient(app) as client:
        res = client.get("/api/v1/auth/config")
        assert res.status_code == 200
        body = res.json()
        assert "anscomunicaciones.com.co" in body["allowed_domains"]
        assert "ansenergia.com.co" in body["allowed_domains"]
        assert isinstance(body["google_enabled"], bool)


def test_endpoints_reject_missing_and_invalid_rs256_tokens_with_401():
    """Verifica rechazo HTTP 401 sin sesión, con HS256 legado, firma inválida, iss inválido o expirado."""
    priv_valid, pub_valid = generate_test_rsa_keypair()
    priv_other, _ = generate_test_rsa_keypair()

    with TestClient(app) as client:
        # 1. Sin token ni cookie
        assert client.get("/api/v1/auth/me").status_code == 401
        assert client.get("/api/v1/radios/").status_code == 401
        assert client.get("/api/v1/antennas/").status_code == 401
        assert client.get("/api/v1/canopy/cache/stats").status_code == 401
        assert (
            client.post(
                "/api/v1/rf/budget",
                json={
                    "distancia_km": 10.0,
                    "frecuencia_ghz": 5.8,
                    "potencia_tx_dbm": 24.0,
                    "ganancia_antena_a_dbi": 30.0,
                    "ganancia_antena_b_dbi": 30.0,
                    "perdidas_adicionales_db": 2.0,
                    "sensibilidad_rx_dbm": -85.0,
                },
            ).status_code
            == 401
        )

    with configure_test_sso([RADIO_MODULE_ACCESS]) as (_t, _pk, _pub):
        from app.core.security import get_sso_jwt_verifier

        get_sso_jwt_verifier().set_public_key_for_testing(pub_valid, issuer="ans-core")

        expired_token = sign_test_rs256_token(
            priv_valid, expires_in_seconds=-60, permissions=[RADIO_MODULE_ACCESS]
        )
        wrong_iss_token = sign_test_rs256_token(
            priv_valid, issuer="otro-emisor", permissions=[RADIO_MODULE_ACCESS]
        )
        wrong_sig_token = sign_test_rs256_token(
            priv_other, permissions=[RADIO_MODULE_ACCESS]
        )
        legacy_hs256_token = create_access_token(
            user_id=999, email="qa@anscomunicaciones.com.co"
        )

        with TestClient(app) as client:
            for bad_token in (expired_token, wrong_iss_token, wrong_sig_token, legacy_hs256_token):
                res = client.get(
                    "/api/v1/radios/",
                    headers={"Authorization": f"Bearer {bad_token}"},
                )
                assert res.status_code == 401


def test_core_jwt_verifier_refreshes_public_key_on_rotation():
    """Verifica cacheo y refresco automático de llave pública RSA al rotar `ans-core`."""
    priv_1, pub_1 = generate_test_rsa_keypair()
    priv_2, pub_2 = generate_test_rsa_keypair()

    token_1 = sign_test_rs256_token(priv_1, permissions=[RADIO_MODULE_ACCESS])
    token_2 = sign_test_rs256_token(priv_2, permissions=[RADIO_MODULE_ACCESS])

    responses = [
        MagicMock(status_code=200, json=lambda: {"publicKey": pub_1, "issuer": "ans-core"}),
        MagicMock(status_code=200, json=lambda: {"publicKey": pub_2, "issuer": "ans-core"}),
    ]

    verifier = CoreJwtVerifier(core_api_url="http://localhost:4100/api/core")
    with patch("app.infrastructure.security.core_jwt_verifier.httpx.Client") as mock_client_cls:
        mock_client = mock_client_cls.return_value.__enter__.return_value
        mock_client.get.side_effect = responses

        claims_1 = verifier.verify_access_token(token_1)
        assert claims_1.email == "qa.radio@anscomunicaciones.com.co"
        assert mock_client.get.call_count == 1

        # Token firmado con llave nueva fuerza refresco automático una sola vez
        claims_2 = verifier.verify_access_token(token_2)
        assert claims_2.email == "qa.radio@anscomunicaciones.com.co"
        assert mock_client.get.call_count == 2

    with pytest.raises(CoreJwtVerificationError):
        verifier.verify_access_token("not.a.jwt")


def test_sso_cookie_bearer_and_jit_shadow_sync_preserves_user_id(clean_test_users):
    """Valida cookie `ans_access_token`, Bearer, `/auth/me` y preservación de `user.id` en JIT sync."""
    existing_email = "jit.existente@anscomunicaciones.com.co"
    new_email = "jit.nuevo@ansenergia.com.co"

    with Session(engine) as session:
        preexisting = User(
            email=existing_email,
            nombre="Nombre Anterior",
            is_active=True,
        )
        session.add(preexisting)
        session.commit()
        session.refresh(preexisting)
        preserved_id = preexisting.id
        assert preserved_id is not None

    # 1. Cookie HttpOnly `ans_access_token` sincroniza sin cambiar el ID histórico
    with configure_test_sso(
        [RADIO_MODULE_ACCESS],
        email=existing_email,
        sub="core-existing-uuid",
        full_name="Nombre Actualizado Core",
    ) as (token, _pk, _pub):
        with TestClient(app) as client:
            client.cookies.set("ans_access_token", token)
            me_res = client.get("/api/v1/auth/me")
            assert me_res.status_code == 200
            body = me_res.json()
            assert body["id"] == preserved_id
            assert body["email"] == existing_email
            assert body["nombre"] == "Nombre Actualizado Core"
            assert body["permissions"] == [RADIO_MODULE_ACCESS]

        with Session(engine) as session:
            linked = session.get(User, preserved_id)
            assert linked is not None
            assert linked.core_user_id == "core-existing-uuid"

    # 2. Bearer para usuario nuevo en `ans-core` crea su registro espejo en `ans_radio.users`
    with configure_test_sso(
        [RADIO_MODULE_ACCESS, RADIO_REPORTS_EXPORT],
        email=new_email,
        sub="core-new-uuid",
        full_name="Nuevo Ingeniero Energía",
    ) as (token_new, _pk, _pub):
        with TestClient(app) as client:
            me_res = client.get(
                "/api/v1/auth/me",
                headers={"Authorization": f"Bearer {token_new}"},
            )
            assert me_res.status_code == 200
            assert me_res.json()["email"] == new_email

        with Session(engine) as session:
            synced = session.exec(select(User).where(User.email == new_email)).first()
            assert synced is not None
            assert synced.nombre == "Nuevo Ingeniero Energía"
            assert synced.core_user_id == "core-new-uuid"


def test_rbac_permissions_403_and_200_matrix(clean_test_users):
    """Valida autorización estrictamente por permisos (`module.access`, `catalog.manage`, `reports.export`)."""
    report_payload = {
        "project_name": "Enlace RBAC Test",
        "site_a_name": "Sitio A",
        "lat_a": 4.91714,
        "lon_a": -73.94213,
        "height_a_m": 20.0,
        "site_b_name": "Sitio B",
        "lat_b": 5.03668,
        "lon_b": -73.98858,
        "height_b_m": 25.0,
        "frecuencia_ghz": 5.8,
        "ancho_canal_mhz": 20,
        "potencia_tx_dbm": 24.0,
        "perdidas_adicionales_db": 2.0,
        "puntos": [],
        "bom_items": [],
    }
    rf_payload = {
        "distancia_km": 12.0,
        "frecuencia_ghz": 5.8,
        "potencia_tx_dbm": 24.0,
        "ganancia_antena_a_dbi": 30.0,
        "ganancia_antena_b_dbi": 30.0,
        "perdidas_adicionales_db": 2.0,
        "sensibilidad_rx_dbm": -86.0,
    }

    # Caso A: Usuario autenticado SIN radio.module.access -> 403 en rutas operativas y lectura catálogo
    with configure_test_sso([], email="sin.modulo@anscomunicaciones.com.co") as (token, _pk, _pub):
        headers = {"Authorization": f"Bearer {token}"}
        with TestClient(app) as client:
            assert client.get("/api/v1/radios/", headers=headers).status_code == 403
            assert client.get("/api/v1/antennas/", headers=headers).status_code == 403
            assert client.post("/api/v1/rf/budget", json=rf_payload, headers=headers).status_code == 403
            assert client.post("/api/v1/report/installation-pdf", json=report_payload, headers=headers).status_code == 403

    # Caso B: Usuario solo con radio.module.access -> 200 lectura/cálculo, 403 catálogo manage y export
    with configure_test_sso(
        [RADIO_MODULE_ACCESS],
        email="solo.lectura@anscomunicaciones.com.co",
    ) as (token, _pk, _pub):
        headers = {"Authorization": f"Bearer {token}"}
        with TestClient(app) as client:
            assert client.get("/api/v1/radios/", headers=headers).status_code == 200
            assert client.get("/api/v1/antennas/", headers=headers).status_code == 200
            assert client.get("/api/v1/catalog/summary", headers=headers).status_code == 200
            assert client.post("/api/v1/rf/budget", json=rf_payload, headers=headers).status_code == 200

            # Bloqueo gestión catálogo
            assert (
                client.post(
                    "/api/v1/radios/",
                    json={"fabricante": "Test", "modelo": "Blocked-Radio"},
                    headers=headers,
                ).status_code
                == 403
            )
            assert client.put("/api/v1/radios/1", json={"tx_power_dbm": 25.0}, headers=headers).status_code == 403
            assert client.patch("/api/v1/radios/1", json={"tx_power_dbm": 25.0}, headers=headers).status_code == 403
            assert client.delete("/api/v1/radios/1", headers=headers).status_code == 403
            assert (
                client.post(
                    "/api/v1/antennas/",
                    json={"fabricante": "Test", "modelo": "Blocked-Ant", "ganancia_dbi": 30.0},
                    headers=headers,
                ).status_code
                == 403
            )
            assert client.post("/api/v1/catalog/seed", headers=headers).status_code == 403
            assert (
                client.post(
                    "/api/v1/catalog/parse-pdf?kind=radios",
                    files={"file": ("test.pdf", b"%PDF-1.4", "application/pdf")},
                    headers=headers,
                ).status_code
                == 403
            )

            # Bloqueo exportación PDF / KMZ
            assert client.post("/api/v1/report/installation-pdf", json=report_payload, headers=headers).status_code == 403
            assert client.post("/api/v1/report/kmz", json=report_payload, headers=headers).status_code == 403

    # Caso C: Usuario con radio.module.access + radio.reports.export -> 200 en PDF y KMZ
    with configure_test_sso(
        [RADIO_MODULE_ACCESS, RADIO_REPORTS_EXPORT],
        email="ingeniero.prueba@anscomunicaciones.com.co",
    ) as (token, _pk, _pub):
        headers = {"Authorization": f"Bearer {token}"}
        with TestClient(app) as client:
            pdf_res = client.post("/api/v1/report/installation-pdf", json=report_payload, headers=headers)
            assert pdf_res.status_code == 200
            assert pdf_res.content.startswith(b"%PDF-")

            kmz_res = client.post("/api/v1/report/kmz", json=report_payload, headers=headers)
            assert kmz_res.status_code == 200


def test_permission_resolver_single_flight_and_micro_cache():
    """Verifica micro-caché de 5s y deduplicación single-flight bajo concurrencia sin Redis."""
    resolver = CorePermissionResolver(
        redis_url="",
        core_api_url="http://localhost:4100/api/core",
        http_cache_ttl_seconds=5.0,
    )
    claims = make_test_claims(sub="concurrent-user-1", permissions=[RADIO_MODULE_ACCESS])

    call_count = 0
    call_lock = threading.Lock()

    def _fake_get(*_args, **_kwargs):
        nonlocal call_count
        with call_lock:
            call_count += 1
        time.sleep(0.05)
        return MagicMock(
            status_code=200,
            json=lambda: {
                "user": {"id": "concurrent-user-1", "fullName": "Tester", "status": True},
                "permissions": [RADIO_MODULE_ACCESS, RADIO_REPORTS_EXPORT],
            },
        )

    with patch("app.infrastructure.security.core_permission_resolver.httpx.Client") as mock_client_cls:
        mock_client_cls.return_value.__enter__.return_value.get.side_effect = _fake_get

        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(
                pool.map(lambda _: resolver.resolve_access(claims, "token-xyz"), range(8))
            )

        assert call_count == 1
        assert all(r.permissions == (RADIO_MODULE_ACCESS, RADIO_REPORTS_EXPORT) for r in results)

        # Nueva llamada dentro de los 5s reutiliza la micro-caché sin golpear a ans-core
        cached_res = resolver.resolve_access(claims, "token-xyz")
        assert call_count == 1
        assert RADIO_REPORTS_EXPORT in cached_res.permissions


def test_permission_resolver_redis_role_and_inactive_role():
    """Verifica lectura de `rbac:role:{id}` desde Redis y retorno `[]` si el rol está inactivo."""
    role_store = {
        "rbac:role:2": json.dumps({"status": True, "permissions": [RADIO_MODULE_ACCESS]}),
        "rbac:role:9": json.dumps({"status": False, "permissions": [RADIO_MODULE_ACCESS, RADIO_CATALOG_MANAGE]}),
    }
    server_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server_sock.bind(("127.0.0.1", 0))
    server_sock.listen(5)
    port = server_sock.getsockname()[1]
    stop_event = threading.Event()

    def _handle_conn(conn: socket.socket) -> None:
        with conn:
            buf = b""
            while not stop_event.is_set():
                try:
                    data = conn.recv(4096)
                except OSError:
                    break
                if not data:
                    break
                buf += data
                while b"\r\n" in buf:
                    if not buf.startswith(b"*"):
                        buf = b""
                        break
                    lines = buf.split(b"\r\n")
                    try:
                        argc = int(lines[0][1:])
                    except Exception:
                        break
                    if len(lines) < 1 + argc * 2 + 1:
                        break
                    cmd = lines[2].decode("utf-8").upper()
                    arg1 = lines[4].decode("utf-8") if argc >= 2 else ""
                    consumed = sum(len(x) + 2 for x in lines[: 1 + argc * 2])
                    buf = buf[consumed:]

                    if cmd == "PING":
                        conn.sendall(b"+PONG\r\n")
                    elif cmd == "SUBSCRIBE":
                        chan = arg1.encode("utf-8")
                        conn.sendall(
                            b"*3\r\n$9\r\nsubscribe\r\n$"
                            + str(len(chan)).encode("ascii")
                            + b"\r\n"
                            + chan
                            + b"\r\n:1\r\n"
                        )
                    elif cmd == "GET":
                        val = role_store.get(arg1)
                        if val is None:
                            conn.sendall(b"$-1\r\n")
                        else:
                            raw = val.encode("utf-8")
                            conn.sendall(b"$" + str(len(raw)).encode("ascii") + b"\r\n" + raw + b"\r\n")

    def _serve() -> None:
        server_sock.settimeout(0.2)
        while not stop_event.is_set():
            try:
                conn, _ = server_sock.accept()
                threading.Thread(target=_handle_conn, args=(conn,), daemon=True).start()
            except socket.timeout:
                continue
            except OSError:
                break

    thread = threading.Thread(target=_serve, daemon=True)
    thread.start()
    resolver = CorePermissionResolver(redis_url=f"redis://127.0.0.1:{port}/0")
    try:
        active_access = resolver.resolve_access(make_test_claims(role_id=2), "tok")
        assert active_access.permissions == (RADIO_MODULE_ACCESS,)

        inactive_access = resolver.resolve_access(make_test_claims(role_id=9), "tok")
        assert inactive_access.permissions == ()
    finally:
        resolver.close()
        stop_event.set()
        server_sock.close()
