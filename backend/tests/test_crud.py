"""Pruebas de ciclo de vida CRUD para catálogo de Radios y Antenas con autenticación JWT."""

import sys
from pathlib import Path

backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.core.database import engine
from app.core.security import create_access_token
from app.main import app
from app.infrastructure.database.models.user import User


@pytest.fixture
def crud_auth_headers():
    """Provee cabeceras Authorization Bearer válidas y limpia el usuario efímero al finalizar."""
    test_email = "pytest.crud.qa@anscomunicaciones.com.co"
    with Session(engine) as session:
        user = session.exec(select(User).where(User.email == test_email)).first()
        if user is None:
            user = User(
                email=test_email,
                nombre="Ingeniero CRUD QA",
                is_active=True,
            )
            session.add(user)
            session.commit()
            session.refresh(user)
        user_id = user.id
        token = create_access_token(user_id=user_id, email=user.email, auth_method="password")

    yield {"Authorization": f"Bearer {token}"}

    with Session(engine) as session:
        cleanup = session.get(User, user_id)
        if cleanup:
            session.delete(cleanup)
            session.commit()


def test_catalog_radios_and_antennas_crud_lifecycle(crud_auth_headers):
    """Valida siembra inicial, creación, lectura, actualización y borrado de Radios y Antenas."""
    with TestClient(app) as client:
        # 1. Seed catalog
        res_seed = client.post("/api/v1/catalog/seed", headers=crud_auth_headers)
        assert res_seed.status_code == 200
        assert res_seed.json()["status"] == "ok"

        # 2. List Radios
        res_radios = client.get("/api/v1/radios/", headers=crud_auth_headers)
        assert res_radios.status_code == 200
        assert len(res_radios.json()) >= 4

        # 3. Create Radio
        new_radio = {
            "fabricante": "Ubiquiti",
            "modelo": "airFiber 5XHD",
            "frec_min_ghz": 4.8,
            "frec_max_ghz": 6.2,
            "tx_power_dbm": 29.0,
            "ganancia_integrada_dbi": 0.0,
            "throughput_gbps": 1.0,
            "anchos_banda_mhz": [20, 40, 50, 100],
            "mimo": "2x2",
            "modulacion": "4096-QAM",
            "notas": "Radio de alta eficiencia espectral",
        }
        res_create_radio = client.post(
            "/api/v1/radios/", json=new_radio, headers=crud_auth_headers
        )
        assert res_create_radio.status_code == 201
        radio_id = res_create_radio.json()["id"]

        # 4. Get Radio by ID
        res_get_radio = client.get(f"/api/v1/radios/{radio_id}", headers=crud_auth_headers)
        assert res_get_radio.status_code == 200
        assert res_get_radio.json()["modelo"] == "airFiber 5XHD"

        # 5. Update Radio
        update_radio = {"tx_power_dbm": 30.5, "notas": "Potencia actualizada en campo"}
        res_update_radio = client.put(
            f"/api/v1/radios/{radio_id}", json=update_radio, headers=crud_auth_headers
        )
        assert res_update_radio.status_code == 200
        assert res_update_radio.json()["tx_power_dbm"] == 30.5

        # 6. Delete Radio
        res_delete_radio = client.delete(
            f"/api/v1/radios/{radio_id}", headers=crud_auth_headers
        )
        assert res_delete_radio.status_code == 200

        # Verify 404 after delete
        res_get_deleted = client.get(
            f"/api/v1/radios/{radio_id}", headers=crud_auth_headers
        )
        assert res_get_deleted.status_code == 404

        # 7. List Antennas
        res_antennas = client.get("/api/v1/antennas/", headers=crud_auth_headers)
        assert res_antennas.status_code == 200
        assert len(res_antennas.json()) >= 9

        # 8. Create Antenna
        new_ant = {
            "fabricante": "Ubiquiti",
            "modelo": "RocketDish 5G30-S45",
            "ganancia_dbi": 30.0,
            "beamwidth_deg": 5.8,
            "diametro_m": 0.65,
            "frec_min_ghz": 5.1,
            "frec_max_ghz": 5.8,
            "polarizacion": "Dual-slant 45°",
        }
        res_create_ant = client.post(
            "/api/v1/antennas/", json=new_ant, headers=crud_auth_headers
        )
        assert res_create_ant.status_code == 201
        ant_id = res_create_ant.json()["id"]

        # 9. Get Antenna by ID
        res_get_ant = client.get(f"/api/v1/antennas/{ant_id}", headers=crud_auth_headers)
        assert res_get_ant.status_code == 200
        assert res_get_ant.json()["modelo"] == "RocketDish 5G30-S45"

        # 10. Update Antenna
        update_ant = {"ganancia_dbi": 31.0}
        res_update_ant = client.put(
            f"/api/v1/antennas/{ant_id}", json=update_ant, headers=crud_auth_headers
        )
        assert res_update_ant.status_code == 200
        assert res_update_ant.json()["ganancia_dbi"] == 31.0

        # 11. Delete Antenna
        res_delete_ant = client.delete(
            f"/api/v1/antennas/{ant_id}", headers=crud_auth_headers
        )
        assert res_delete_ant.status_code == 200

        # Verify 404 after delete
        res_get_deleted_ant = client.get(
            f"/api/v1/antennas/{ant_id}", headers=crud_auth_headers
        )
        assert res_get_deleted_ant.status_code == 404

        # 12. Catalog Summary
        res_summary = client.get("/api/v1/catalog/summary", headers=crud_auth_headers)
        assert res_summary.status_code == 200
