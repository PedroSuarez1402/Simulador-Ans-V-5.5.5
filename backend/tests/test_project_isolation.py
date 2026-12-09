"""Pruebas de aislamiento estricto multiusuario para proyectos y cachés SSO."""

from contextlib import contextmanager
import sys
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
    get_sso_jwt_verifier,
    get_sso_permission_resolver,
    reset_sso_security_caches,
)
from app.domain.permissions import RADIO_MODULE_ACCESS, ResolvedCoreAccess
from app.infrastructure.database.models.project import Project
from app.infrastructure.database.models.user import User
from app.infrastructure.security.core_permission_resolver import CorePermissionResolver
from app.main import app
from tests.sso_test_helpers import (
    generate_test_rsa_keypair,
    make_test_claims,
    sign_test_rs256_token,
)

ISO_EMAIL_A = "iso-user-a@anscomunicaciones.com.co"
ISO_EMAIL_B = "iso-user-b@anscomunicaciones.com.co"
ISO_PREFIX = "[ISO-TEST]"


def _purge_isolation_records() -> None:
    with Session(engine) as session:
        user_ids = [
            u.id
            for u in session.exec(
                select(User).where(User.email.in_([ISO_EMAIL_A, ISO_EMAIL_B]))
            ).all()
            if u.id is not None
        ]
        for proj in session.exec(select(Project)).all():
            is_test_name = (proj.nombre or "").startswith(ISO_PREFIX)
            is_test_owner = proj.user_id in user_ids
            if is_test_name or is_test_owner:
                session.delete(proj)
        session.commit()

        for email in (ISO_EMAIL_A, ISO_EMAIL_B):
            user = session.exec(select(User).where(User.email == email)).first()
            if user is not None:
                session.delete(user)
        session.commit()


@pytest.fixture
def isolated_test_accounts():
    """Prepara dos cuentas SSO distintas y limpia todo proyecto/usuario residual."""
    reset_sso_security_caches()
    _purge_isolation_records()
    yield
    reset_sso_security_caches()
    _purge_isolation_records()


@contextmanager
def _dual_user_sso():
    reset_sso_security_caches()
    private_key, public_pem = generate_test_rsa_keypair()
    verifier = get_sso_jwt_verifier()
    resolver = get_sso_permission_resolver()
    verifier.set_public_key_for_testing(public_pem, issuer="ans-core")
    resolver.set_test_resolver(
        lambda claims, _token: ResolvedCoreAccess(
            permissions=(RADIO_MODULE_ACCESS,),
            user_status=True,
            full_name=f"Usuario {claims.sub}",
            avatar_url=None,
        )
    )
    token_a = sign_test_rs256_token(
        private_key,
        sub="iso-core-a",
        email=ISO_EMAIL_A,
        role_id=2,
        permissions=[RADIO_MODULE_ACCESS],
    )
    token_b = sign_test_rs256_token(
        private_key,
        sub="iso-core-b",
        email=ISO_EMAIL_B,
        role_id=2,
        permissions=[RADIO_MODULE_ACCESS],
    )
    try:
        yield token_a, token_b
    finally:
        reset_sso_security_caches()


def _project_payload(nombre: str, **extra) -> dict:
    base = {
        "nombre": nombre,
        "descripcion": "Enlace prueba aislamiento",
        "sitio_a_nombre": "Sitio Norte",
        "lat_a": 4.91714,
        "lon_a": -73.94213,
        "altura_a": 24.0,
        "sitio_b_nombre": "Sitio Sur",
        "lat_b": 5.03668,
        "lon_b": -73.98858,
        "altura_b": 30.0,
        "capacidad_mbps": 500.0,
        "frecuencia_ghz": 5.8,
    }
    base.update(extra)
    return base


def test_projects_strict_owner_isolation_and_cross_account_switch(isolated_test_accounts):
    """Valida aislamiento total CRUD al alternar cuentas A y B sin mezcla ni acceso cruzado."""
    with _dual_user_sso() as (token_a, token_b):
        headers_a = {"Authorization": f"Bearer {token_a}"}
        headers_b = {"Authorization": f"Bearer {token_b}"}

        with TestClient(app) as client:
            # 1. Cuenta A crea su proyecto
            res_create_a = client.post(
                "/api/v1/projects/",
                json=_project_payload(f"{ISO_PREFIX} Enlace Troncal"),
                headers=headers_a,
            )
            assert res_create_a.status_code == 201
            proj_a = res_create_a.json()
            proj_a_id = proj_a["id"]
            user_a_id = proj_a["user_id"]
            assert proj_a["distancia_km"] > 0

            # 2. Cuenta B lista proyectos: no ve nada de A
            res_list_b = client.get("/api/v1/projects/", headers=headers_b)
            assert res_list_b.status_code == 200
            assert res_list_b.json() == []

            # 3. Cuenta B intenta leer, reemplazar, parchear o borrar por ID de A -> 404
            assert client.get(f"/api/v1/projects/{proj_a_id}", headers=headers_b).status_code == 404
            assert (
                client.put(
                    f"/api/v1/projects/{proj_a_id}",
                    json=_project_payload(f"{ISO_PREFIX} Robado"),
                    headers=headers_b,
                ).status_code
                == 404
            )
            assert (
                client.patch(
                    f"/api/v1/projects/{proj_a_id}",
                    json={"sitio_a_nombre": "Hack"},
                    headers=headers_b,
                ).status_code
                == 404
            )
            assert client.delete(f"/api/v1/projects/{proj_a_id}", headers=headers_b).status_code == 404

            # Verificar que el proyecto de A sigue intacto
            res_verify_a = client.get(f"/api/v1/projects/{proj_a_id}", headers=headers_a)
            assert res_verify_a.status_code == 200
            assert res_verify_a.json()["nombre"] == f"{ISO_PREFIX} Enlace Troncal"
            assert res_verify_a.json()["sitio_a_nombre"] == "Sitio Norte"

            # 4. Cuenta B puede crear proyecto con el MISMO nombre que A y spoof de user_id es ignorado
            res_create_b = client.post(
                "/api/v1/projects/",
                json=_project_payload(f"{ISO_PREFIX} Enlace Troncal", user_id=user_a_id),
                headers=headers_b,
            )
            assert res_create_b.status_code == 201
            proj_b = res_create_b.json()
            assert proj_b["user_id"] != user_a_id
            assert proj_b["id"] != proj_a_id

            # 5. Duplicado dentro del MISMO usuario -> 409 Conflict
            res_dup_b = client.post(
                "/api/v1/projects/",
                json=_project_payload(f"{ISO_PREFIX} Enlace Troncal"),
                headers=headers_b,
            )
            assert res_dup_b.status_code == 409

            # 6. Listados separados muestran exactamente 1 por cuenta
            assert [p["id"] for p in client.get("/api/v1/projects/", headers=headers_a).json()] == [proj_a_id]
            assert [p["id"] for p in client.get("/api/v1/projects/", headers=headers_b).json()] == [proj_b["id"]]


def test_legacy_unowned_projects_remain_inaccessible_and_unoverwritable(isolated_test_accounts):
    """Proyectos previos con user_id=NULL no son visibles ni sobrescribibles por ningún usuario."""
    with Session(engine) as session:
        orphan = Project(
            nombre=f"{ISO_PREFIX} Proyecto Huerfano",
            sitio_a_nombre="Legacy A",
            lat_a=4.6,
            lon_a=-74.0,
            altura_a=20.0,
            sitio_b_nombre="Legacy B",
            lat_b=4.7,
            lon_b=-74.1,
            altura_b=25.0,
            capacidad_mbps=300.0,
            user_id=None,
        )
        session.add(orphan)
        session.commit()
        session.refresh(orphan)
        orphan_id = int(orphan.id)

    with _dual_user_sso() as (token_a, _token_b):
        headers_a = {"Authorization": f"Bearer {token_a}"}
        with TestClient(app) as client:
            assert client.get("/api/v1/projects/", headers=headers_a).json() == []
            assert client.get(f"/api/v1/projects/{orphan_id}", headers=headers_a).status_code == 404
            assert (
                client.patch(
                    f"/api/v1/projects/{orphan_id}",
                    json={"nombre": f"{ISO_PREFIX} Tomado"},
                    headers=headers_a,
                ).status_code
                == 404
            )
            assert client.delete(f"/api/v1/projects/{orphan_id}", headers=headers_a).status_code == 404

            # Crear proyecto propio con el mismo nombre no falla ni pisa al registro legado
            res_new = client.post(
                "/api/v1/projects/",
                json=_project_payload(f"{ISO_PREFIX} Proyecto Huerfano"),
                headers=headers_a,
            )
            assert res_new.status_code == 201
            assert res_new.json()["id"] != orphan_id

    with Session(engine) as session:
        db_orphan = session.get(Project, orphan_id)
        assert db_orphan is not None
        assert db_orphan.user_id is None
        assert db_orphan.sitio_a_nombre == "Legacy A"


def test_permission_resolver_isolates_micro_cache_by_token_and_role():
    """El caché 5s de /auth/me no debe reutilizar permisos si cambia token o role_id del usuario."""
    resolver = CorePermissionResolver(
        redis_url="",
        core_api_url="http://localhost:4100/api/core",
        http_cache_ttl_seconds=5.0,
    )
    claims_role_2 = make_test_claims(sub="same-sub", role_id=2, permissions=[RADIO_MODULE_ACCESS])
    claims_role_5 = make_test_claims(sub="same-sub", role_id=5, permissions=[])

    responses = iter(
        [
            MagicMock(
                status_code=200,
                json=lambda: {
                    "user": {"id": "same-sub", "fullName": "User", "status": True},
                    "permissions": [RADIO_MODULE_ACCESS],
                },
            ),
            MagicMock(
                status_code=200,
                json=lambda: {
                    "user": {"id": "same-sub", "fullName": "User", "status": True},
                    "permissions": [],
                },
            ),
        ]
    )

    with patch("app.infrastructure.security.core_permission_resolver.httpx.Client") as mock_cls:
        mock_cls.return_value.__enter__.return_value.get.side_effect = lambda *_a, **_kw: next(responses)

        acc_1 = resolver.resolve_access(claims_role_2, "token-session-1")
        acc_2 = resolver.resolve_access(claims_role_5, "token-session-2")

    assert acc_1.permissions == (RADIO_MODULE_ACCESS,)
    assert acc_2.permissions == ()


def test_aprendiz_innova_and_innova1_sso_cookie_isolation(monkeypatch):
    """Simula autenticación SSO real por cookie entre `aprendiz.innova` e `innova1` y verifica retorno intacto de A."""
    from sqlalchemy.pool import StaticPool
    from sqlmodel import SQLModel, create_engine

    import app.core.security as security_mod
    from app.core.database import get_session
    from app.infrastructure.security.core_jwt_verifier import SSO_COOKIE_NAME

    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(test_engine)

    def _override_session():
        with Session(test_engine) as session:
            yield session

    monkeypatch.setattr(security_mod, "engine", test_engine)
    app.dependency_overrides[get_session] = _override_session

    email_a = "aprendiz.innova@anscomunicaciones.com.co"
    email_b = "innova1@anscomunicaciones.com.co"
    private_key, public_pem = generate_test_rsa_keypair()
    reset_sso_security_caches()
    verifier = get_sso_jwt_verifier()
    resolver = get_sso_permission_resolver()
    verifier.set_public_key_for_testing(public_pem, issuer="ans-core")
    resolver.set_test_resolver(
        lambda claims, _token: ResolvedCoreAccess(
            permissions=(RADIO_MODULE_ACCESS,),
            user_status=True,
            full_name="Aprendiz Innova" if claims.email == email_a else "Innova 1",
            avatar_url=None,
        )
    )

    cookie_a = sign_test_rs256_token(
        private_key,
        sub="core-aprendiz-41",
        email=email_a,
        role_id=2,
        permissions=[RADIO_MODULE_ACCESS],
    )
    cookie_b = sign_test_rs256_token(
        private_key,
        sub="core-innova1-496",
        email=email_b,
        role_id=3,
        permissions=[RADIO_MODULE_ACCESS],
    )

    try:
        with TestClient(app) as client:
            # 1. Usuario A (aprendiz.innova) se autentica vía cookie SSO, crea y edita su proyecto
            client.cookies.set(SSO_COOKIE_NAME, cookie_a)
            create_a = client.post(
                "/api/v1/projects/",
                json=_project_payload("Troncal Narino - Pasto", altura_a=28.0),
            )
            assert create_a.status_code == 201
            proj_a_id = create_a.json()["id"]

            patch_a = client.patch(
                f"/api/v1/projects/{proj_a_id}",
                json={"sitio_a_nombre": "Nodo Aprendiz Original", "capacidad_mbps": 750.0},
            )
            assert patch_a.status_code == 200
            assert patch_a.json()["sitio_a_nombre"] == "Nodo Aprendiz Original"

            # 2. Usuario B (innova1) se autentica con su cookie SSO en el mismo cliente/navegador
            client.cookies.clear()
            client.cookies.set(SSO_COOKIE_NAME, cookie_b)

            # B no ve el proyecto de A ni puede leer, editar o eliminar por ID de A
            assert client.get("/api/v1/projects/").json() == []
            assert client.get(f"/api/v1/projects/{proj_a_id}").status_code == 404
            assert (
                client.put(
                    f"/api/v1/projects/{proj_a_id}",
                    json=_project_payload("Troncal Sobrescrita"),
                ).status_code
                == 404
            )
            assert (
                client.patch(
                    f"/api/v1/projects/{proj_a_id}",
                    json={"sitio_a_nombre": "Sobrescrito por B"},
                ).status_code
                == 404
            )
            assert client.delete(f"/api/v1/projects/{proj_a_id}").status_code == 404

            # B crea y edita su propio proyecto incluso con el mismo nombre
            create_b = client.post(
                "/api/v1/projects/",
                json=_project_payload("Troncal Narino - Pasto", altura_a=42.0),
            )
            assert create_b.status_code == 201
            proj_b_id = create_b.json()["id"]
            assert proj_b_id != proj_a_id
            assert (
                client.patch(
                    f"/api/v1/projects/{proj_b_id}",
                    json={"sitio_a_nombre": "Nodo Innova1"},
                ).status_code
                == 200
            )

            # 3. Vuelve Usuario A (aprendiz.innova): su proyecto y edición permanecen intactos y aislados de B
            client.cookies.clear()
            client.cookies.set(SSO_COOKIE_NAME, cookie_a)
            list_a = client.get("/api/v1/projects/").json()
            assert [item["id"] for item in list_a] == [proj_a_id]
            assert list_a[0]["sitio_a_nombre"] == "Nodo Aprendiz Original"
            assert list_a[0]["capacidad_mbps"] == 750.0
            assert list_a[0]["altura_a"] == 28.0
            assert client.get(f"/api/v1/projects/{proj_b_id}").status_code == 404
    finally:
        app.dependency_overrides.clear()
        reset_sso_security_caches()
        test_engine.dispose()
