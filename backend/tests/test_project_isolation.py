"""Pruebas de aislamiento estricto multiusuario (UUID), identidad inmutable `core_user_id` y cachés SSO."""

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
from app.domain.project_design import build_design_payload_from_legacy_fields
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
ISO_OLD_EMAIL = "legacy.engineer@anscomunicaciones.com.co"
ISO_NEW_EMAIL = "renamed.engineer@nuevo-dominio.com.co"
ISO_IMMUTABLE_SUB = "core-immutable-9001"
ISO_PREFIX = "[ISO-TEST]"


def _purge_isolation_records() -> None:
    with Session(engine) as session:
        users = session.exec(
            select(User).where(
                (User.email.in_([ISO_EMAIL_A, ISO_EMAIL_B, ISO_OLD_EMAIL, ISO_NEW_EMAIL]))
                | (User.core_user_id == ISO_IMMUTABLE_SUB)
            )
        ).all()
        user_ids = [u.id for u in users if u.id is not None]

        for proj in session.exec(select(Project)).all():
            is_test_name = (proj.nombre or "").startswith(ISO_PREFIX)
            is_test_owner = proj.user_id in user_ids
            if is_test_name or is_test_owner:
                session.delete(proj)
        session.commit()

        for u in users:
            session.delete(u)
        session.commit()


@pytest.fixture
def isolated_test_accounts():
    """Prepara cuentas SSO limpias antes y después de cada prueba."""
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
    """Valida aislamiento total CRUD por UUID entre cuentas A y B sin exponer IDs secuenciales."""
    with _dual_user_sso() as (token_a, token_b):
        headers_a = {"Authorization": f"Bearer {token_a}"}
        headers_b = {"Authorization": f"Bearer {token_b}"}

        with TestClient(app) as client:
            res_create_a = client.post(
                "/api/v1/projects/",
                json=_project_payload(f"{ISO_PREFIX} Enlace Troncal"),
                headers=headers_a,
            )
            assert res_create_a.status_code == 201
            proj_a = res_create_a.json()
            proj_a_uuid = proj_a["uuid"]
            assert "id" not in proj_a
            assert "user_id" not in proj_a
            assert proj_a["version"] == 1
            assert proj_a["distancia_total_km"] > 0

            res_list_b = client.get("/api/v1/projects/", headers=headers_b)
            assert res_list_b.status_code == 200
            assert res_list_b.json() == []

            # Cuenta B intenta acceder, reemplazar, parchear, duplicar o borrar el UUID de A -> 404
            assert client.get(f"/api/v1/projects/{proj_a_uuid}", headers=headers_b).status_code == 404
            assert (
                client.put(
                    f"/api/v1/projects/{proj_a_uuid}",
                    json=_project_payload(f"{ISO_PREFIX} Robado", expected_version=1),
                    headers=headers_b,
                ).status_code
                == 404
            )
            assert (
                client.patch(
                    f"/api/v1/projects/{proj_a_uuid}",
                    json={"sitio_a_nombre": "Hack", "expected_version": 1},
                    headers=headers_b,
                ).status_code
                == 404
            )
            assert (
                client.post(
                    f"/api/v1/projects/{proj_a_uuid}/duplicate",
                    headers=headers_b,
                ).status_code
                == 404
            )
            assert client.delete(f"/api/v1/projects/{proj_a_uuid}", headers=headers_b).status_code == 404

            # Proyecto de A intacto
            res_verify_a = client.get(f"/api/v1/projects/{proj_a_uuid}", headers=headers_a)
            assert res_verify_a.status_code == 200
            assert res_verify_a.json()["nombre"] == f"{ISO_PREFIX} Enlace Troncal"
            assert res_verify_a.json()["sitio_a_nombre"] == "Sitio Norte"

            # Cuenta B puede usar el mismo nombre e intento de spoof de user_id/organization_id es ignorado
            res_create_b = client.post(
                "/api/v1/projects/",
                json=_project_payload(
                    f"{ISO_PREFIX} Enlace Troncal",
                    user_id=1,
                    organization_id="spoof-org",
                ),
                headers=headers_b,
            )
            assert res_create_b.status_code == 201
            proj_b = res_create_b.json()
            assert proj_b["uuid"] != proj_a_uuid
            assert proj_b["organization_id"] is None

            # Duplicado dentro del mismo usuario -> 409 Conflict
            res_dup_b = client.post(
                "/api/v1/projects/",
                json=_project_payload(f"{ISO_PREFIX} Enlace Troncal"),
                headers=headers_b,
            )
            assert res_dup_b.status_code == 409

            list_a = client.get("/api/v1/projects/", headers=headers_a).json()
            list_b = client.get("/api/v1/projects/", headers=headers_b).json()
            assert [p["uuid"] for p in list_a] == [proj_a_uuid]
            assert [p["uuid"] for p in list_b] == [proj_b["uuid"]]
            assert "id" not in list_a[0]
            assert "design_payload" not in list_a[0]


def test_legacy_unowned_projects_remain_inaccessible_and_unoverwritable(isolated_test_accounts):
    """Proyectos previos con user_id=NULL no son visibles ni editables por su UUID."""
    legacy_payload = build_design_payload_from_legacy_fields(
        {
            "sitio_a_nombre": "Legacy A",
            "lat_a": 4.6,
            "lon_a": -74.0,
            "altura_a": 20.0,
            "sitio_b_nombre": "Legacy B",
            "lat_b": 4.7,
            "lon_b": -74.1,
            "altura_b": 25.0,
            "capacidad_mbps": 300.0,
        }
    )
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
            design_payload=legacy_payload,
        )
        session.add(orphan)
        session.commit()
        session.refresh(orphan)
        orphan_id = int(orphan.id)
        orphan_uuid = orphan.uuid

    with _dual_user_sso() as (token_a, _token_b):
        headers_a = {"Authorization": f"Bearer {token_a}"}
        with TestClient(app) as client:
            assert client.get("/api/v1/projects/", headers=headers_a).json() == []
            assert client.get(f"/api/v1/projects/{orphan_uuid}", headers=headers_a).status_code == 404
            assert (
                client.patch(
                    f"/api/v1/projects/{orphan_uuid}",
                    json={"nombre": f"{ISO_PREFIX} Tomado", "expected_version": 1},
                    headers=headers_a,
                ).status_code
                == 404
            )
            assert client.delete(f"/api/v1/projects/{orphan_uuid}", headers=headers_a).status_code == 404

            res_new = client.post(
                "/api/v1/projects/",
                json=_project_payload(f"{ISO_PREFIX} Proyecto Huerfano"),
                headers=headers_a,
            )
            assert res_new.status_code == 201
            assert res_new.json()["uuid"] != orphan_uuid

    with Session(engine) as session:
        db_orphan = session.get(Project, orphan_id)
        assert db_orphan is not None
        assert db_orphan.user_id is None
        assert db_orphan.sitio_a_nombre == "Legacy A"


def test_shadow_sync_preserves_owner_and_projects_on_email_change(isolated_test_accounts):
    """Un usuario histórico auto-vincula su `core_user_id` y conserva proyectos si cambia su correo."""
    with Session(engine) as session:
        legacy_user = User(
            email=ISO_OLD_EMAIL,
            core_user_id=None,
            nombre="Ingeniero Histórico",
            is_active=True,
        )
        session.add(legacy_user)
        session.commit()
        session.refresh(legacy_user)
        original_user_id = int(legacy_user.id)

    private_key, public_pem = generate_test_rsa_keypair()
    reset_sso_security_caches()
    verifier = get_sso_jwt_verifier()
    resolver = get_sso_permission_resolver()
    verifier.set_public_key_for_testing(public_pem, issuer="ans-core")
    resolver.set_test_resolver(
        lambda claims, _token: ResolvedCoreAccess(
            permissions=(RADIO_MODULE_ACCESS,),
            user_status=True,
            full_name="Nombre Inicial Core" if claims.email == ISO_OLD_EMAIL else "Nombre Nuevo Corporativo",
            avatar_url=None,
        )
    )

    try:
        token_initial = sign_test_rs256_token(
            private_key,
            sub=ISO_IMMUTABLE_SUB,
            email=ISO_OLD_EMAIL,
            role_id=2,
            permissions=[RADIO_MODULE_ACCESS],
        )
        with TestClient(app) as client:
            me_1 = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token_initial}"})
            assert me_1.status_code == 200
            assert me_1.json()["id"] == original_user_id

            created = client.post(
                "/api/v1/projects/",
                json=_project_payload(f"{ISO_PREFIX} Proyecto Resiliente"),
                headers={"Authorization": f"Bearer {token_initial}"},
            )
            assert created.status_code == 201
            proj_uuid = created.json()["uuid"]

        with Session(engine) as session:
            linked_user = session.get(User, original_user_id)
            assert linked_user is not None
            assert linked_user.core_user_id == ISO_IMMUTABLE_SUB

        # Cambia correo y dominio en ans-core, conservando el mismo `sub` inmutable
        token_renamed = sign_test_rs256_token(
            private_key,
            sub=ISO_IMMUTABLE_SUB,
            email=ISO_NEW_EMAIL,
            role_id=2,
            permissions=[RADIO_MODULE_ACCESS],
        )
        with TestClient(app) as client:
            me_2 = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token_renamed}"})
            assert me_2.status_code == 200
            assert me_2.json()["id"] == original_user_id
            assert me_2.json()["email"] == ISO_NEW_EMAIL
            assert me_2.json()["nombre"] == "Nombre Nuevo Corporativo"

            summaries = client.get(
                "/api/v1/projects/",
                headers={"Authorization": f"Bearer {token_renamed}"},
            ).json()
            assert [s["uuid"] for s in summaries] == [proj_uuid]

            detail = client.get(
                f"/api/v1/projects/{proj_uuid}",
                headers={"Authorization": f"Bearer {token_renamed}"},
            )
            assert detail.status_code == 200
            assert detail.json()["nombre"] == f"{ISO_PREFIX} Proyecto Resiliente"

        with Session(engine) as session:
            users_with_sub = session.exec(
                select(User).where(User.core_user_id == ISO_IMMUTABLE_SUB)
            ).all()
            assert len(users_with_sub) == 1
            assert users_with_sub[0].id == original_user_id
            assert users_with_sub[0].email == ISO_NEW_EMAIL
    finally:
        reset_sso_security_caches()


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
    """Simula autenticación SSO real por cookie entre `aprendiz.innova` e `innova1` con UUID y versiones."""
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
            client.cookies.set(SSO_COOKIE_NAME, cookie_a)
            create_a = client.post(
                "/api/v1/projects/",
                json=_project_payload("Troncal Narino - Pasto", altura_a=28.0),
            )
            assert create_a.status_code == 201
            proj_a_uuid = create_a.json()["uuid"]

            patch_a = client.patch(
                f"/api/v1/projects/{proj_a_uuid}",
                json={
                    "expected_version": 1,
                    "sitio_a_nombre": "Nodo Aprendiz Original",
                    "capacidad_mbps": 750.0,
                },
            )
            assert patch_a.status_code == 200
            assert patch_a.json()["sitio_a_nombre"] == "Nodo Aprendiz Original"
            assert patch_a.json()["version"] == 2

            client.cookies.clear()
            client.cookies.set(SSO_COOKIE_NAME, cookie_b)

            assert client.get("/api/v1/projects/").json() == []
            assert client.get(f"/api/v1/projects/{proj_a_uuid}").status_code == 404
            assert (
                client.put(
                    f"/api/v1/projects/{proj_a_uuid}",
                    json=_project_payload("Troncal Sobrescrita", expected_version=2),
                ).status_code
                == 404
            )
            assert (
                client.patch(
                    f"/api/v1/projects/{proj_a_uuid}",
                    json={"sitio_a_nombre": "Sobrescrito por B", "expected_version": 2},
                ).status_code
                == 404
            )
            assert client.delete(f"/api/v1/projects/{proj_a_uuid}").status_code == 404

            create_b = client.post(
                "/api/v1/projects/",
                json=_project_payload("Troncal Narino - Pasto", altura_a=42.0),
            )
            assert create_b.status_code == 201
            proj_b_uuid = create_b.json()["uuid"]
            assert proj_b_uuid != proj_a_uuid
            assert (
                client.patch(
                    f"/api/v1/projects/{proj_b_uuid}",
                    json={"sitio_a_nombre": "Nodo Innova1", "expected_version": 1},
                ).status_code
                == 200
            )

            client.cookies.clear()
            client.cookies.set(SSO_COOKIE_NAME, cookie_a)
            list_a = client.get("/api/v1/projects/").json()
            assert [item["uuid"] for item in list_a] == [proj_a_uuid]
            assert list_a[0]["version"] == 2
            detail_a = client.get(f"/api/v1/projects/{proj_a_uuid}").json()
            assert detail_a["sitio_a_nombre"] == "Nodo Aprendiz Original"
            assert detail_a["design_payload"]["requiredCapacityMbps"] == 750.0
            assert detail_a["design_payload"]["siteA"]["height_m"] == 28.0
            assert client.get(f"/api/v1/projects/{proj_b_uuid}").status_code == 404
    finally:
        app.dependency_overrides.clear()
        reset_sso_security_caches()
        test_engine.dispose()
