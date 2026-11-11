"""Pruebas integrales de Autenticación Híbrida Corporativa (Google OIDC + Contraseña Local).

Verifica:
1. Bloqueo con HTTP 401 en todos los endpoints protegidos de la calculadora sin token JWT.
2. Consulta pública de dominios permitidos en /api/v1/auth/config.
3. Rechazo estricto de correos personales o externos (@gmail.com, @hotmail.com).
4. Aprovisionamiento automático (JIT) con Google OAuth para @anscomunicaciones.com.co y @ansenergia.com.co,
   enriquecimiento con directorio de Grupo ANS y entrega de JWT en fragmento #auth_token=.
5. Configuración de contraseña en el primer ingreso (POST /api/v1/auth/set-password).
6. Inicio de sesión tradicional con correo corporativo + contraseña (POST /api/v1/auth/login).
7. Cambio seguro de contraseña exigiendo current_password en sesiones tradicionales.
8. Consulta de perfil autenticado (GET /api/v1/auth/me) y verificación CSRF OAuth state.
"""

import sys
from pathlib import Path
from unittest.mock import patch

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
    decode_access_token,
    hash_password,
    verify_oauth_state_token,
    verify_password,
)
from app.main import app
from app.infrastructure.database.models.user import User
from app.use_cases.auth.auth_use_case import upsert_google_user, validate_corporate_domain


TEST_EMAILS = [
    "ingeniero.prueba@anscomunicaciones.com.co",
    "especialista.energia@ansenergia.com.co",
    "callback.oauth@anscomunicaciones.com.co",
]


@pytest.fixture
def clean_test_users():
    """Garantiza limpieza previa y posterior de usuarios efímeros en MySQL."""
    with Session(engine) as session:
        for email in TEST_EMAILS:
            existing = session.exec(select(User).where(User.email == email)).first()
            if existing:
                session.delete(existing)
        session.commit()

    yield

    with Session(engine) as session:
        for email in TEST_EMAILS:
            existing = session.exec(select(User).where(User.email == email)).first()
            if existing:
                session.delete(existing)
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


def test_calculator_endpoints_require_jwt_authentication():
    """Verifica que los endpoints de catálogo, dosel y RF rechacen peticiones anónimas con HTTP 401."""
    with TestClient(app) as client:
        assert client.get("/api/v1/radios/").status_code == 401
        assert client.get("/api/v1/antennas/").status_code == 401
        assert client.get("/api/v1/canopy/cache/stats").status_code == 401
        assert client.post(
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
        ).status_code == 401


def test_public_auth_config_endpoint():
    """Verifica que /api/v1/auth/config sea público y exponga los dominios corporativos."""
    with TestClient(app) as client:
        res = client.get("/api/v1/auth/config")
        assert res.status_code == 200
        body = res.json()
        assert "anscomunicaciones.com.co" in body["allowed_domains"]
        assert "ansenergia.com.co" in body["allowed_domains"]
        assert isinstance(body["google_enabled"], bool)


def test_personal_email_domains_are_strictly_rejected():
    """Asegura que cuentas externas como @gmail.com sean rechazadas en dominio, login y callback OAuth."""
    with pytest.raises(PermissionError, match="Acceso restringido"):
        validate_corporate_domain("usuario.personal@gmail.com")

    with TestClient(app) as client:
        # Intento de login tradicional con correo @gmail.com -> 403 Forbidden
        res_login = client.post(
            "/api/v1/auth/login",
            json={"email": "externo@gmail.com", "password": "Password123!"},
        )
        assert res_login.status_code == 403
        assert "restringido" in res_login.json()["detail"].lower()

        # Intento vía callback OAuth con cuenta personal @gmail.com -> Redirección con auth_error
        state = create_oauth_state_token(frontend_origin="http://localhost:5173")
        with patch(
            "app.api.v1.endpoints.auth.exchange_google_code_for_profile",
            return_value={
                "sub": "google-personal-999",
                "email": "intruso@gmail.com",
                "email_verified": True,
                "name": "Usuario Externo",
                "picture": "https://lh3.googleusercontent.com/a/fake",
            },
        ):
            res_cb = client.get(
                f"/api/v1/auth/google/callback?code=fake_code&state={state}",
                follow_redirects=False,
            )
            assert res_cb.status_code == 302
            location = res_cb.headers["location"]
            assert "auth_error=" in location
            assert "auth_token=" not in location


def test_hybrid_google_jit_first_time_password_and_traditional_login(clean_test_users):
    """Prueba de extremo a extremo el ciclo completo:
    1. Primer ingreso con Google (@anscomunicaciones.com.co y @ansenergia.com.co) -> has_password=False
    2. Enriquecimiento con Directorio Grupo ANS
    3. Creación de contraseña local en /api/v1/auth/set-password -> has_password=True
    4. Login directo tradicional con correo + contraseña en /api/v1/auth/login
    5. Uso del JWT resultante en endpoints protegidos de la calculadora
    """
    mock_dir_info = {
        "email": "ingeniero.prueba@anscomunicaciones.com.co",
        "nombre": "Ing. Carlos Andrés Gómez",
        "foto_url": "https://lh3.googleusercontent.com/a/carlos-ans",
        "cargo": "Ingeniero de Diseño RF",
        "suspended": False,
    }

    with patch("app.use_cases.auth.auth_use_case.fetch_directory_user_info", return_value=mock_dir_info):
        with Session(engine) as session:
            # 1A. Usuario de @anscomunicaciones.com.co
            user_com = upsert_google_user(
                session,
                {
                    "sub": "google-sub-ans-001",
                    "email": "ingeniero.prueba@anscomunicaciones.com.co",
                    "email_verified": True,
                    "name": "",
                    "picture": None,
                },
            )
            assert user_com.id is not None
            assert user_com.nombre == "Ing. Carlos Andrés Gómez"
            assert user_com.cargo == "Ingeniero de Diseño RF"
            assert user_com.password_hash is None
            google_jwt = create_access_token(
                user_id=user_com.id,
                email=user_com.email,
                auth_method="google",
            )

            # 1B. Usuario de @ansenergia.com.co
            user_ene = upsert_google_user(
                session,
                {
                    "sub": "google-sub-ans-002",
                    "email": "especialista.energia@ansenergia.com.co",
                    "email_verified": True,
                    "name": "Ing. Laura Martínez",
                    "picture": "https://lh3.googleusercontent.com/a/laura-ans",
                },
            )
            assert user_ene.id is not None
            assert user_ene.email == "especialista.energia@ansenergia.com.co"

    with TestClient(app) as client:
        # 2. Verificar /auth/me tras primer ingreso con Google (has_password debe ser False)
        me_before = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {google_jwt}"},
        )
        assert me_before.status_code == 200
        assert me_before.json()["has_password"] is False
        assert me_before.json()["auth_method"] == "google"

        # 3. Intentar login tradicional ANTES de crear contraseña -> 401
        login_before = client.post(
            "/api/v1/auth/login",
            json={
                "email": "ingeniero.prueba@anscomunicaciones.com.co",
                "password": "MiPasswordRF2026!",
            },
        )
        assert login_before.status_code == 401

        # 4. Configurar contraseña local por primera vez usando la sesión Google
        set_pw_res = client.post(
            "/api/v1/auth/set-password",
            headers={"Authorization": f"Bearer {google_jwt}"},
            json={
                "password": "MiPasswordRF2026!",
                "confirm_password": "MiPasswordRF2026!",
            },
        )
        assert set_pw_res.status_code == 200
        set_pw_data = set_pw_res.json()
        assert set_pw_data["requires_password_setup"] is False
        assert set_pw_data["user"]["has_password"] is True

        # 5. Iniciar sesión tradicional con contraseña incorrecta -> 401
        bad_login = client.post(
            "/api/v1/auth/login",
            json={
                "email": "ingeniero.prueba@anscomunicaciones.com.co",
                "password": "ClaveErronea999",
            },
        )
        assert bad_login.status_code == 401

        # 6. Iniciar sesión tradicional con contraseña correcta -> 200 + JWT propio
        good_login = client.post(
            "/api/v1/auth/login",
            json={
                "email": "ingeniero.prueba@anscomunicaciones.com.co",
                "password": "MiPasswordRF2026!",
            },
        )
        assert good_login.status_code == 200
        login_payload = good_login.json()
        pw_jwt = login_payload["access_token"]
        assert login_payload["auth_method"] == "password"
        assert login_payload["user"]["email"] == "ingeniero.prueba@anscomunicaciones.com.co"
        assert login_payload["user"]["has_password"] is True

        # 7. En sesión por contraseña, cambiar contraseña SIN current_password debe fallar con 400
        change_without_current = client.post(
            "/api/v1/auth/set-password",
            headers={"Authorization": f"Bearer {pw_jwt}"},
            json={
                "password": "NuevaPasswordRF2027!",
                "confirm_password": "NuevaPasswordRF2027!",
            },
        )
        assert change_without_current.status_code == 400

        # 8. Con current_password válido, actualiza exitosamente
        change_with_current = client.post(
            "/api/v1/auth/set-password",
            headers={"Authorization": f"Bearer {pw_jwt}"},
            json={
                "current_password": "MiPasswordRF2026!",
                "password": "NuevaPasswordRF2027!",
                "confirm_password": "NuevaPasswordRF2027!",
            },
        )
        assert change_with_current.status_code == 200
        final_jwt = change_with_current.json()["access_token"]

        # 9. Consultar endpoint protegido de la calculadora con el JWT emitido
        radios_res = client.get(
            "/api/v1/radios/",
            headers={"Authorization": f"Bearer {final_jwt}"},
        )
        assert radios_res.status_code == 200
        assert isinstance(radios_res.json(), list)


def test_google_oauth_callback_redirects_with_hash_token(clean_test_users):
    """Verifica que /api/v1/auth/google/callback entregue el JWT en #auth_token= tras validar cuenta corporativa."""
    state = create_oauth_state_token(frontend_origin="http://localhost:5173")

    with (
        patch(
            "app.api.v1.endpoints.auth.exchange_google_code_for_profile",
            return_value={
                "sub": "google-cb-777",
                "email": "callback.oauth@anscomunicaciones.com.co",
                "email_verified": True,
                "name": "Ing. Prueba Callback",
                "picture": "https://lh3.googleusercontent.com/a/cb",
            },
        ),
        patch("app.use_cases.auth.auth_use_case.fetch_directory_user_info", return_value={}),
    ):
        with TestClient(app) as client:
            res = client.get(
                f"/api/v1/auth/google/callback?code=valid_temp_code&state={state}",
                follow_redirects=False,
            )
            assert res.status_code == 302
            location = res.headers["location"]
            assert location.startswith("http://localhost:5173/#auth_token=")
            token = location.split("#auth_token=", 1)[1]
            claims = decode_access_token(token)
            assert claims["email"] == "callback.oauth@anscomunicaciones.com.co"
            assert claims["auth_method"] == "google"


def test_dynamic_redirect_uri_resolution_local_and_demo():
    """Verifica que /api/v1/auth/google/login adapte dinámicamente redirect_uri para local y demo."""
    with TestClient(app) as client:
        # Caso 1: Desarrollo local (localhost:5173)
        res_local = client.get(
            "/api/v1/auth/google/login?origin=http://localhost:5173",
            follow_redirects=False,
        )
        assert res_local.status_code == 302
        loc_local = res_local.headers["location"]
        assert "redirect_uri=http%3A%2F%2Flocalhost%3A8000%2Fapi%2Fv1%2Fauth%2Fgoogle%2Fcallback" in loc_local

        # Caso 2: Demo / Servidor de producción (demoradioenlace.grupoans.com.co)
        res_demo = client.get(
            "/api/v1/auth/google/login?origin=https://demoradioenlace.grupoans.com.co",
            headers={"host": "demoradioenlace.grupoans.com.co", "x-forwarded-proto": "https"},
            follow_redirects=False,
        )
        assert res_demo.status_code == 302
        loc_demo = res_demo.headers["location"]
        assert "redirect_uri=https%3A%2F%2Fdemoradioenlace.grupoans.com.co%2Fapi%2Fv1%2Fauth%2Fgoogle%2Fcallback" in loc_demo
