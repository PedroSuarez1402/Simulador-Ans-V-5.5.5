"""Pruebas de persistencia híbrida Cloud-First: Multi-Hop, PMP, dos velocidades y bloqueo optimista."""

import sys
from pathlib import Path

backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlmodel import Session, select

from app.core.database import engine
from app.domain.permissions import RADIO_MODULE_ACCESS
from app.infrastructure.database.models.project import Project
from app.infrastructure.database.models.user import User
from app.main import app
from tests.sso_test_helpers import configure_test_sso

CLOUD_TEST_EMAIL = "cloud.persistence@anscomunicaciones.com.co"
CLOUD_TEST_SUB = "core-cloud-persist-1"
CLOUD_PREFIX = "[CLOUD-TEST]"


def _cleanup_cloud_records() -> None:
    with Session(engine) as session:
        user = session.exec(
            select(User).where(
                (User.email == CLOUD_TEST_EMAIL) | (User.core_user_id == CLOUD_TEST_SUB)
            )
        ).first()
        user_id = user.id if user is not None else None
        for proj in session.exec(select(Project)).all():
            if (proj.nombre or "").startswith(CLOUD_PREFIX) or (
                user_id is not None and proj.user_id == user_id
            ):
                session.delete(proj)
        session.commit()
        if user is not None:
            session.delete(user)
            session.commit()


@pytest.fixture
def cloud_headers():
    """Prepara usuario SSO limpio y cabeceras autorizadas."""
    _cleanup_cloud_records()
    with configure_test_sso(
        [RADIO_MODULE_ACCESS],
        email=CLOUD_TEST_EMAIL,
        sub=CLOUD_TEST_SUB,
        full_name="Ingeniero Cloud QA",
    ) as (token, _pk, _pub):
        yield {"Authorization": f"Bearer {token}"}
    _cleanup_cloud_records()


def _multihop_design_payload() -> dict:
    return {
        "topologyMode": "PTP_MULTIHOP",
        "siteA": {"name": "Bogotá", "lat": 4.65, "lon": -74.08, "height_m": 30.0},
        "siteB": {"name": "Cerro", "lat": 4.72, "lon": -74.01, "height_m": 25.0},
        "sites": [
            {"name": "Bogotá", "lat": 4.65, "lon": -74.08, "height_m": 30.0},
            {"name": "Cerro", "lat": 4.72, "lon": -74.01, "height_m": 25.0},
            {"name": "Tunja", "lat": 4.82, "lon": -73.92, "height_m": 35.0},
        ],
        "nodes": [
            {"id": "n1", "name": "Bogotá", "lat": 4.65, "lon": -74.08, "height_m": 30.0},
            {"id": "n2", "name": "Cerro", "lat": 4.72, "lon": -74.01, "height_m": 25.0},
            {"id": "n3", "name": "Tunja", "lat": 4.82, "lon": -73.92, "height_m": 35.0},
        ],
        "hops": [
            {"id": "h1", "fromNodeId": "n1", "toNodeId": "n2", "fromHeightM": 30.0, "toHeightM": 25.0},
            {"id": "h2", "fromNodeId": "n2", "toNodeId": "n3", "fromHeightM": 25.0, "toHeightM": 35.0},
        ],
        "activeHopIndex": 0,
        "freqGhz": 6.2,
        "factorK": 1.333,
        "samples": 256,
        "smoothing": True,
        "selectedRadioAId": 1,
        "selectedRadioBId": 1,
        "selectedAntennaAId": 2,
        "selectedAntennaBId": 2,
        "equipmentSnapshots": {
            "radioA": {"fabricante": "Mimosa", "modelo": "B6x"},
            "antennaA": {"fabricante": "UBNT", "modelo": "RD-5G30"},
        },
        "symmetricEquipment": True,
        "hopEquipmentByIndex": {
            "0": {"radioAId": 1, "radioBId": 1, "symmetric": True, "freqGhz": 6.2},
            "1": {"radioAId": 1, "radioBId": 1, "symmetric": True, "freqGhz": 5.8},
        },
        "hopObstaclesByIndex": {
            "0": {
                "obstacles": [
                    {
                        "id": "obs-1",
                        "distancia_km": 3.2,
                        "altura_m": 18.5,
                        "ancho_m": 25.0,
                        "nombre": "Torre Grúa",
                        "activo": True,
                    }
                ],
                "exclusionZones": [{"id": "ez-1", "inicio_km": 1.0, "fin_km": 1.8}],
                "pointTreeOverrides": {"12": 6.0},
                "pointBuildingOverrides": {"40": 12.0},
            }
        },
        "txPowerDbm": 27.0,
        "channelMhz": 80,
        "requiredCapacityMbps": 800.0,
        "additionalLossesDb": 2.5,
    }


def _pmp_design_payload() -> dict:
    return {
        "topologyMode": "PMP",
        "pmpAp": {"name": "Torre AP Principal", "lat": 6.24, "lon": -75.57, "height_m": 40.0},
        "pmpCpes": [
            {
                "id": "cpe-1",
                "name": "Cliente Norte",
                "lat": 6.28,
                "lon": -75.55,
                "height_m": 12.0,
                "radio_id": 1,
                "antenna_id": 2,
                "radioSnapshot": {"fabricante": "Cambium", "modelo": "ePMP 4500C"},
            },
            {
                "id": "cpe-2",
                "name": "Cliente Sur",
                "lat": 6.20,
                "lon": -75.59,
                "height_m": 15.0,
                "radio_id": 1,
                "antenna_id": 2,
            },
        ],
        "activeCpeId": "cpe-1",
        "freqGhz": 5.4,
        "obstacles": [
            {
                "id": "obs-pmp",
                "distancia_km": 1.5,
                "altura_m": 14.0,
                "ancho_m": 10.0,
                "nombre": "Edificio Centro",
                "activo": True,
            }
        ],
    }


def test_multihop_and_pmp_roundtrip_plus_two_speed_listing(cloud_headers):
    """Valida guardado/lectura íntegra de Multi-Hop y PMP, y listado ligero sin `design_payload` en SQL."""
    with TestClient(app) as client:
        res_mh = client.post(
            "/api/v1/projects/",
            json={
                "nombre": f"{CLOUD_PREFIX} Red MultiHop Oriente",
                "descripcion": "Cadena 3 nodos",
                "design_payload": _multihop_design_payload(),
            },
            headers=cloud_headers,
        )
        assert res_mh.status_code == 201
        mh = res_mh.json()
        assert mh["topology_mode"] == "MULTIHOP"
        assert mh["site_count"] == 3
        assert mh["link_count"] == 2
        assert mh["frecuencia_ghz"] == 6.2
        assert mh["distancia_total_km"] > 20.0
        assert mh["version"] == 1
        assert len(mh["design_payload"]["nodes"]) == 3
        assert mh["design_payload"]["hopObstaclesByIndex"]["0"]["obstacles"][0]["nombre"] == "Torre Grúa"
        assert mh["design_payload"]["equipmentSnapshots"]["radioA"]["modelo"] == "B6x"

        res_pmp = client.post(
            "/api/v1/projects/",
            json={
                "nombre": f"{CLOUD_PREFIX} Sector PMP Medellín",
                "design_payload": _pmp_design_payload(),
            },
            headers=cloud_headers,
        )
        assert res_pmp.status_code == 201
        pmp = res_pmp.json()
        assert pmp["topology_mode"] == "PMP"
        assert pmp["site_count"] == 3
        assert pmp["link_count"] == 2
        assert pmp["distancia_total_km"] > 5.0
        assert len(pmp["design_payload"]["pmpCpes"]) == 2
        assert pmp["design_payload"]["pmpCpes"][0]["radioSnapshot"]["fabricante"] == "Cambium"

        # Verificar SQL de listado ligero: NO debe incluir `design_payload`
        executed_sql: list[str] = []

        def _capture_sql(_conn, _cursor, statement, _parameters, _context, _executemany):
            executed_sql.append(statement)

        event.listen(engine, "before_cursor_execute", _capture_sql)
        try:
            res_list = client.get(
                "/api/v1/projects/?sort_by=nombre&sort_order=asc",
                headers=cloud_headers,
            )
        finally:
            event.remove(engine, "before_cursor_execute", _capture_sql)

        assert res_list.status_code == 200
        items = res_list.json()
        assert len(items) == 2
        assert items[0]["nombre"] == f"{CLOUD_PREFIX} Red MultiHop Oriente"
        assert items[1]["nombre"] == f"{CLOUD_PREFIX} Sector PMP Medellín"
        for item in items:
            assert "design_payload" not in item
            assert "id" not in item

        project_selects = [s for s in executed_sql if "FROM projects" in s]
        assert project_selects
        assert all("design_payload" not in stmt for stmt in project_selects)

        # Filtros por modo y búsqueda por nombre
        filtered_pmp = client.get(
            "/api/v1/projects/?topology_mode=PMP",
            headers=cloud_headers,
        ).json()
        assert [p["uuid"] for p in filtered_pmp] == [pmp["uuid"]]

        searched_mh = client.get(
            "/api/v1/projects/?search=MultiHop",
            headers=cloud_headers,
        ).json()
        assert [p["uuid"] for p in searched_mh] == [mh["uuid"]]


def test_design_payload_rejects_heavy_derived_data_and_images(cloud_headers):
    """La regla de ligereza rechaza con 422 perfiles DEM, resultados calculados o imágenes base64."""
    with TestClient(app) as client:
        bad_profile = _multihop_design_payload()
        bad_profile["profile"] = {"distancia_total_km": 10.0, "puntos": []}
        res_1 = client.post(
            "/api/v1/projects/",
            json={"nombre": f"{CLOUD_PREFIX} Pesado Profile", "design_payload": bad_profile},
            headers=cloud_headers,
        )
        assert res_1.status_code == 422

        bad_img = _multihop_design_payload()
        bad_img["eeProject"] = "data:image/png;base64,AAAA"
        res_2 = client.post(
            "/api/v1/projects/",
            json={"nombre": f"{CLOUD_PREFIX} Pesado Imagen", "design_payload": bad_img},
            headers=cloud_headers,
        )
        assert res_2.status_code == 422


def test_optimistic_concurrency_control_and_duplicate(cloud_headers):
    """Valida incremento atómico de `version`, `409 Conflict` ante versión vieja y duplicación."""
    with TestClient(app) as client:
        created = client.post(
            "/api/v1/projects/",
            json={
                "nombre": f"{CLOUD_PREFIX} Proyecto Versionado",
                "design_payload": _multihop_design_payload(),
            },
            headers=cloud_headers,
        )
        assert created.status_code == 201
        proj = created.json()
        uuid = proj["uuid"]
        assert proj["version"] == 1

        # Actualización válida con expected_version=1 -> version=2
        upd_1 = client.patch(
            f"/api/v1/projects/{uuid}",
            json={"expected_version": 1, "descripcion": "Revisión 2"},
            headers=cloud_headers,
        )
        assert upd_1.status_code == 200
        assert upd_1.json()["version"] == 2
        assert upd_1.json()["descripcion"] == "Revisión 2"

        # Intento obsoleto con expected_version=1 -> 409 VERSION_CONFLICT sin sobrescribir
        stale = client.put(
            f"/api/v1/projects/{uuid}",
            json={
                "expected_version": 1,
                "nombre": f"{CLOUD_PREFIX} Sobrescrito Viejo",
                "descripcion": "Trabajo obsoleto",
                "design_payload": _pmp_design_payload(),
            },
            headers=cloud_headers,
        )
        assert stale.status_code == 409
        detail = stale.json()["detail"]
        assert detail["code"] == "VERSION_CONFLICT"
        assert detail["current_version"] == 2
        assert detail["expected_version"] == 1

        # Confirmar que no se perdió la revisión 2
        current = client.get(f"/api/v1/projects/{uuid}", headers=cloud_headers).json()
        assert current["version"] == 2
        assert current["descripcion"] == "Revisión 2"
        assert current["topology_mode"] == "MULTIHOP"

        # Guardar ahora con expected_version=2 -> version=3
        upd_2 = client.patch(
            f"/api/v1/projects/{uuid}",
            json={"expected_version": 2, "descripcion": "Revisión 3"},
            headers=cloud_headers,
        )
        assert upd_2.status_code == 200
        assert upd_2.json()["version"] == 3

        # Duplicar proyecto -> nuevo UUID, versión 1, nombre "(Copia)"
        dup_auto = client.post(f"/api/v1/projects/{uuid}/duplicate", headers=cloud_headers)
        assert dup_auto.status_code == 201
        copy_1 = dup_auto.json()
        assert copy_1["uuid"] != uuid
        assert copy_1["version"] == 1
        assert copy_1["nombre"] == f"{CLOUD_PREFIX} Proyecto Versionado (Copia)"
        assert copy_1["topology_mode"] == "MULTIHOP"

        # Duplicar con nombre explícito
        dup_custom = client.post(
            f"/api/v1/projects/{uuid}/duplicate",
            json={"nombre": f"{CLOUD_PREFIX} Clon Personalizado"},
            headers=cloud_headers,
        )
        assert dup_custom.status_code == 201
        assert dup_custom.json()["nombre"] == f"{CLOUD_PREFIX} Clon Personalizado"
